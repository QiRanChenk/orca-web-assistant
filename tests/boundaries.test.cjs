'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { sandbox } = require('./fixture.cjs');
const { Files } = require('../service/lib/files.cjs');
const { Pairing } = require('../service/lib/pairing.cjs');
const { LocalOrca, VERSION } = require('../service/lib/orca.cjs');
const { clean } = require('../service/lib/base.cjs');
const { publicHref } = require('../service/web/safe-url.js');

test('附件须有匹配的结构来源，替换、符号链接及敏感文件拒读', t => {
  const box = sandbox();
  t.after(box.dispose);
  const files = new Files(box), b = { id: randomUUID() }, c = { id: randomUUID() };
  const file = path.join(box.home, 'Documents', 'exports', 'sample.txt');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'sample', { mode: 0o600 });
  const at = Date.now() + 10;
  const session = { key: () => randomUUID() };
  const evidence = [{ path: file, bytes: 6 }];
  assert.equal(files.history(session, b, c, 'sample', evidence, at - 10000).length, 0);
  const [ref] = files.history(session, b, c, 'sample', evidence, at);
  assert.equal(files.read(ref).data.toString(), 'sample');
  const link = path.join(path.dirname(file), 'other.txt');
  fs.symlinkSync(file, link);
  assert.equal(files.describe(link, 'document'), undefined);
  fs.writeFileSync(file, 'changed');
  assert.throws(() => files.read(ref));
  assert.equal(files.history(session, b, c, 'sample', evidence, at).length, 0);
  const bytes = Buffer.from('hello').toString('base64');
  for (const name of ['../sample.txt', '.hidden.txt', 'credentials.json', 'file.png', 'file.svg'])
    assert.throws(() => files.prepareUploads([{ name, bytes }]));
  const incoming = files.prepareUploads([{ name: 'input.txt', bytes }]);
  const body = 'test' + files.stage(incoming, b, c, 'test');
  assert.equal(files.uploadsIn(body, b, c).length, 1);
  assert.equal(files.uploadsIn(body, b, { id: randomUUID() }).length, 0);
});

test('不安全的目录和持久化密钥拒绝使用', t => {
  const box = sandbox();
  t.after(box.dispose);
  fs.chmodSync(box.base, 0o755);
  assert.throws(() => new Pairing(box.base));
  fs.chmodSync(box.base, 0o700);
  fs.symlinkSync('missing', path.join(box.base, 'selection.key'));
  assert.throws(() => new Pairing(box.base));
});

test('外链仅手动打开，过滤路径、身份参数、本机地址与脚本链接', () => {
  const safe = 'https://example.org/guide';
  assert.equal(publicHref(safe), safe);
  assert.equal(clean(safe), safe);
  for (const url of ['http://localhost/', 'http://127.0.0.1/', 'javascript:void(0)', safe + '?%73id=', 'https://@example.org/'])
    assert.equal(publicHref(url), '');
  assert.ok(!clean('file:///sample.txt').includes('sample.txt'));
});

test('仅列出本机唯一助手和私人会话，版本及运行实例变化时停止', async () => {
  const local = { name: '示例甲', id: randomUUID() };
  const remote = { name: '示例乙', id: randomUUID(), remote: true };
  const copy = { name: '示例丙', id: randomUUID() };
  const runtime = { runtimeId: randomUUID(), reachable: true, state: 'ready', appVersion: VERSION, capabilities: [] };
  const client = {
    async getCliStatus() {
      return { result: { runtime, target: { kind: 'local' }, app: { running: true, desktopWindowStatus: 'available', pid: 1 } } };
    },
    async call(method, args, options) {
      assert.equal(options.preflightRuntimeId, runtime.runtimeId);
      const result = method === 'bots.roster' ?
        { bots: [local, remote, copy, { ...copy, id: randomUUID() }] } :
        { bot: local.name, botId: args.botId, chats: [{ id: randomUUID() }, { id: randomUUID(), shared: true }, { id: randomUUID(), worker: true }] };
      return { ok: true, _meta: { runtimeId: runtime.runtimeId }, result };
    }
  };
  const bridge = new LocalOrca(client);
  assert.deepEqual((await bridge.bots()).map(b => b.id), [local.id]);
  assert.equal((await bridge.chats(local)).length, 1);
  runtime.appVersion = 'unknown';
  await assert.rejects(bridge.status(), { code: 'version' });
  runtime.appVersion = VERSION;
  runtime.runtimeId = randomUUID();
  await assert.rejects(bridge.status(), { code: 'runtime' });
});
