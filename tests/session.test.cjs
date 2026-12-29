'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./fixture.cjs');
const { token } = require('../service/lib/base.cjs');
const { codeLifetime, sessionLifetime } = require('../service/lib/pairing.cjs');

async function setup(t) {
  const f = await start();
  t.after(() => f.dispose());
  return f;
}

test('回环端口、静态资源白名单、跨站与转发限制', async t => {
  const f = await setup(t);
  assert.equal(f.server.address().address, '127.0.0.1');
  const landing = await fetch(f.origin);
  assert.equal(landing.status, 200);
  assert.match(landing.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(landing.headers.get('cache-control'), /no-store/);
  for (const file of ['app.js', 'layout.css', 'safe-url.js', 'icons.js'])
    assert.equal((await fetch(f.origin + '/' + file)).status, 200);
  for (const file of ['lib/base.cjs', 'selection.key', 'homepage.json', 'api'])
    assert.equal((await fetch(f.origin + '/' + file)).status, 404);
  for (const h of [{ origin: 'https://example.org' }, { 'x-forwarded-host': 'example.org' }, { 'sec-fetch-site': 'cross-site' }])
    assert.equal((await f.request('hello', {}, h)).status, 403);
  assert.equal((await f.request('verify', { code: 'x'.repeat(5000) })).status, 413);
});

test('未配对时所有业务接口关闭，登录码限次、限时且禁止重放', async t => {
  const f = await setup(t);
  for (const a of ['catalog','snapshot','grantBots','chat','file','chatFile','new','send','item','prepare','deliverReply','logout'])
    assert.equal((await f.request(a)).status, 401);
  assert.equal((await f.request('verify', {})).status, 401);
  const old = f.identity.issue();
  for (let n = 0; n < 5; n++) assert.equal((await f.request('verify', { code: 'invalid' })).status, 401);
  assert.equal((await f.request('verify', { code: old })).status, 401);
  const clock = t.mock.method(Date, 'now', () => 100000);
  const code = f.identity.issue();
  clock.mock.mockImplementation(() => 100000 + codeLifetime);
  assert.equal((await f.request('verify', { code })).status, 401);
  const current = f.identity.issue();
  assert.equal((await f.request('verify', { code: current })).status, 200);
  assert.equal((await f.request('verify', { code: current })).status, 401);
  assert.equal(f.bridge.sent.length, 0);
});

test('无操作两小时仍可访问，凭证到期、手动退出、切换窗口均生效', async t => {
  const f = await setup(t);
  const epoch = Date.now();
  const clock = t.mock.method(Date, 'now', () => epoch);
  const signed = await f.signIn();
  const header = signed.headers.get('set-cookie');
  assert.match(header, /HttpOnly; SameSite=Strict; Path=\/api/);
  assert.equal((await f.request('snapshot', {}, { 'x-orca-tab': token() })).status, 401);
  assert.equal((await f.request('snapshot', {}, { cookie: '' })).status, 401);
  clock.mock.mockImplementation(() => epoch + 2 * 60 * 60 * 1000);
  assert.equal((await f.request('snapshot')).status, 200);
  clock.mock.mockImplementation(() => epoch + sessionLifetime);
  assert.equal((await f.request('snapshot')).status, 401);
  const again = await f.signIn();
  await f.signIn();
  assert.equal((await f.request('snapshot', {}, { cookie: again.headers.get('set-cookie').split(';')[0] })).status, 401);
  const logout = await f.request('logout');
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0;.*Path=\/api/);
  assert.equal((await f.request('hello')).body.active, false);
  assert.equal((await f.request('snapshot')).status, 401);
});

test('首次授权、偏好恢复、撤权和损坏的偏好文件均按当前权限执行', async t => {
  const f = await setup(t);
  await f.signIn();
  assert.deepEqual((await f.request('snapshot')).body.bots, []);
  const ctx = await f.grant();
  const file = path.join(f.base, 'assistant-selection.json');
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const contents = fs.readFileSync(file, 'utf8');
  assert.ok(!contents.includes(f.bridge.bot.id) && !contents.includes(f.bridge.bot.name));
  assert.equal((await f.request('chat', ctx)).status, 200);
  await f.request('grantBots', { keys: [], save: true });
  assert.equal((await f.request('chat', ctx)).status, 409);
  await f.signIn();
  assert.deepEqual((await f.request('snapshot')).body.bots, []);
  await f.grant();
  await f.signIn();
  assert.equal((await f.request('snapshot')).body.bots.length, 1);
  const previous = f.bridge.bot.id;
  f.bridge.bot.id = randomUUID();
  await f.signIn();
  assert.deepEqual((await f.request('snapshot')).body.bots, []);
  f.bridge.bot.id = previous;
  await f.grant();
  fs.writeFileSync(file, '{}');
  await f.signIn();
  assert.deepEqual((await f.request('snapshot')).body.bots, []);
});

test('新会话、聊天、事项、引用、去重和授权变化', async t => {
  const f = await setup(t);
  await f.signIn();
  const ctx = await f.grant();
  const snap = (await f.request('snapshot')).body;
  assert.ok(snap.bots[0].items.some(i => i.working));
  const entries = (await f.request('chat', ctx)).body.entries;
  assert.equal(entries[1].type, 'notice');
  const quoted = { key: entries[0].key, file: '', text: '示例内容' };
  const args = { ...ctx, id: randomUUID(), text: '合成文本', quote: quoted, files: [] };
  assert.equal((await f.request('send', args)).body.status, 'accepted');
  await f.request('send', args);
  assert.equal(f.bridge.sent.length, 1);
  assert.ok(f.bridge.sent[0].text.includes(quoted.text));
  const created = await f.request('new', { ...ctx, id: randomUUID() });
  assert.ok(created.body.key && created.body.key !== ctx.chat);
  f.bridge.roster = [];
  assert.equal((await f.request('send', { ...args, id: randomUUID() })).status, 403);
  assert.equal(f.bridge.sent.length, 1);
});

test('事项答复先预览，原生请求阻止发送，明确确认后同题只投递一次', async t => {
  const f = await setup(t);
  await f.signIn();
  const ctx = await f.grant();
  const { stamp } = (await f.request('item', ctx)).body;
  const input = { ...ctx, stamp, answers: [], note: '蓝色', id: randomUUID() };
  f.bridge.pending = true;
  assert.equal((await f.request('prepare', input)).body.canSend, false);
  f.bridge.pending = false;
  const id = randomUUID();
  const preview = (await f.request('prepare', { ...input, id })).body;
  assert.equal(preview.canSend, true);
  const packet = { ...ctx, stamp, id, text: preview.text, confirmation: preview.confirmation, intent: 'send-to-original-chat' };
  assert.equal((await f.request('deliverReply', packet)).status, 403);
  assert.equal(f.bridge.sent.length, 0);
  packet.human = true;
  assert.equal((await f.request('deliverReply', packet)).body.delivery, 'accepted');
  assert.equal((await f.request('deliverReply', packet)).status, 409);
  assert.equal(f.bridge.sent.length, 1);
  assert.equal(f.bridge.sent[0].chat, f.bridge.home.id);
});
