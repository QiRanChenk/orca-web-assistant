'use strict';
// Optional browser smoke test. Uses Chrome's inherited pipe and a temporary profile.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: pause } = require('node:timers/promises');
const assert = require('node:assert/strict');
const path = require('node:path');
const { start } = require('./fixture.cjs');

async function browserTest() {
  const f = await start();
  const executable = process.argv[2] || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const child = spawn(executable, [
    '--headless=new', '--remote-debugging-pipe', '--no-first-run', '--disable-sync',
    '--disable-extensions', '--use-mock-keychain', '--password-store=basic', '--no-default-browser-check', '--disable-background-networking',
    '--disable-component-update', '--disable-default-apps', '--disable-breakpad',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--user-data-dir=' + path.join(f.home, 'browser'), 'about:blank'
  ], { stdio: ['ignore','ignore','ignore','pipe','pipe'], env: { HOME: f.home, TMPDIR: process.env.TMPDIR, PATH: '/usr/bin:/bin' } });
  const pending = new Map(), errors = [], requests = [];
  let seq = 0, buffer = '', sessionId;
  function fail() {
    for (const p of pending.values()) p.reject(new Error('Chrome unavailable during ' + p.method));
    pending.clear();
  }
  child.on('error', fail);
  child.on('exit', fail);
  child.stdio[3].on('error', fail);
  child.stdio[4].setEncoding('utf8').on('data', data => {
    buffer += data;
    const parts = buffer.split('\0');
    buffer = parts.pop();
    for (const part of parts) {
      const m = JSON.parse(part);
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.lineNumber);
      if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
      const p = pending.get(m.id);
      if (p) {
        pending.delete(m.id);
        if (m.error) p.reject(new Error('Chrome command failed'));
        else p.resolve(m.result);
      }
    }
  });
  function call(method, params = {}, target = sessionId) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { method, resolve, reject });
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId: target }) + '\0');
    });
  }
  async function evaluate(expression) {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw Error('Browser evaluation failed');
    return r.result.value;
  }
  async function waitFor(name, expression) {
    for (let i = 0; i < 120; i++) {
      if (await evaluate(expression)) return;
      await pause(50);
    }
    throw Error('Timed out at ' + name + ', script errors at lines ' + errors.join(','));
  }
  const watchdog = setTimeout(() => child.kill(), 30000);
  try {
    const page = await call('Target.createTarget', { url: 'about:blank' });
    ({ sessionId } = await call('Target.attachToTarget', { targetId: page.targetId, flatten: true }));
    await call('Runtime.enable');
    await call('Network.enable');
    await call('Page.navigate', { url: f.origin });
    await waitFor('login', "!!document.querySelector('#pair')");
    await evaluate(`document.querySelector('#pair').value=${JSON.stringify(f.identity.issue())};document.querySelector('[data-cmd=login]').click()`);
    await waitFor('choose', "!!document.querySelector('.botlist input')");
    await evaluate("document.querySelector('.botlist input').click();document.querySelector('[data-cmd=apply]').click()");
    await waitFor('chat', "document.querySelector('#feed').innerText.includes('示例内容')&&!!document.querySelector('.work-item')");
    await evaluate("const sampleNow=Date.now();Date.now=()=>sampleNow+7200000;privacyWatch()");
    assert.equal(await evaluate("!document.querySelector('#shell').hidden"), true);
    await evaluate("document.querySelector('[data-cmd=tasks]').click()");
    await waitFor('tasks', "document.querySelector('#feed').innerText.includes('选择标题样式')");
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await waitFor('mobile', 'innerWidth===390&&document.documentElement.scrollWidth<=innerWidth');
    await call('Emulation.clearDeviceMetricsOverride');
    await evaluate("document.querySelector('[data-cmd=manage]').click()");
    await waitFor('settings', "!!document.querySelector('.botlist input:checked')");
    await evaluate("document.querySelector('[data-cmd=unselect]').click();document.querySelector('[data-cmd=apply]').click()");
    await waitFor('revoke', "!document.querySelector('dialog').open&&!document.body.innerText.includes('示例内容')&&!document.body.innerText.includes('选择标题样式')");
    await evaluate("document.querySelector('[data-cmd=logout]').click()");
    await waitFor('logout', "!!document.querySelector('#pair')&&document.querySelector('#shell').hidden");
    assert.deepEqual(errors, []);
    assert.ok(requests.every(url => url.startsWith(f.origin + '/') || url.startsWith('data:')));
    assert.equal(f.bridge.sent.length, 0);
    console.log('浏览器登录、授权、会话、事项、窄屏、撤权与退出通过');
  } finally {
    clearTimeout(watchdog);
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    f.dispose();
  }
}
browserTest().catch(error => { console.error(error.message); process.exitCode = 1; });
