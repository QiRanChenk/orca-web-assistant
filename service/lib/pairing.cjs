'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { token, equal, check, secureDir, readPrivate } = require('./base.cjs');

const codeLifetime = 3 * 60 * 1000;
const sessionLifetime = 12 * 60 * 60 * 1000;

// The local key authenticates assistant preferences. It cannot sign in to the website.
function selectionKey(dir) {
  secureDir(dir);
  const file = path.join(dir, 'selection.key');
  try {
    fs.writeFileSync(file, token(), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const key = readPrivate(file);
  if (!/^[\w-]{43}$/.test(key)) throw new Error('Invalid selection key');
  return key;
}

class Pairing {
  #pending;
  #generation = 0;
  constructor(dir) {
    this.binding = selectionKey(dir);
  }
  // Only available over the inherited Unix socket. Never returned by HTTP.
  issue() {
    const code = randomBytes(6).toString('hex').toUpperCase();
    this.#pending = { code, expires: Date.now() + codeLifetime, attempts: 5 };
    return code;
  }
  revoke() {
    this.#pending = undefined;
    this.#generation++;
  }
  sweep() {
    if (this.#pending && this.#pending.expires <= Date.now()) this.#pending = undefined;
  }
  async verify(input, bridge) {
    this.sweep();
    const current = this.#pending;
    const code = typeof input === 'string' ? input.trim().toUpperCase() : '';
    if (current && --current.attempts <= 0) this.#pending = undefined;
    check(current && equal(code, current.code), 401, 'pair', '登录码无效或已过期，请从菜单栏重新获取。');
    this.revoke();
    const generation = this.#generation;
    await bridge.status();
    check(generation === this.#generation, 401, 'expired', '请重新登录。');
    return Date.now() + sessionLifetime;
  }
}
module.exports = { Pairing, codeLifetime, sessionLifetime };
