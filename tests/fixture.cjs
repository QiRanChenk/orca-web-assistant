'use strict';
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Files } = require('../service/lib/files.cjs');
const { Pairing } = require('../service/lib/pairing.cjs');
const { serve } = require('../service/lib/http.cjs');
const { token } = require('../service/lib/base.cjs');

function sandbox() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'web-assistant-test-')));
  const base = path.join(home, 'state');
  fs.mkdirSync(base, { mode: 0o700 });
  return { home, base, dispose: () => fs.rmSync(home, { recursive: true, force: true }) };
}

class FakeBridge {
  bot = { id: randomUUID(), name: '示例助手', icon: 1 };
  home = { id: randomUUID(), title: '示例对话', home: true, closed: false };
  roster = [this.bot];
  chatsList = [this.home];
  actor = { kind: 'bot', botId: this.bot.id, chatId: this.home.id };
  question = { text: '标题用哪种配色？', eventId: randomUUID() };
  item = {
    uid: randomUUID(), number: 1, version: 1, title: '选择标题样式', status: 'needs_you',
    owner: { botId: this.bot.id }, chat: { id: this.home.id, kind: 'home' },
    question: this.question, lastEventId: this.question.eventId, updatedAt: Date.now()
  };
  work = { ...this.item, uid: randomUUID(), number: 2, status: 'working', question: null, title: '整理样稿' };
  sent = [];
  pending = false;
  async status() {}
  async bots() { return this.roster; }
  async chats() { return this.chatsList; }
  async items() { return [this.item, this.work]; }
  async detail(item) {
    const events = item.question ? [{
      kind: 'commented', actor: this.actor, id: this.question.eventId,
      at: item.updatedAt, data: { text: this.question.text }
    }] : [];
    return { item, events };
  }
  async read(c) {
    return { orcaSessionId: c.id, epoch: 'sample', items: [
      { itemId: 'sample', body: { kind: 'message', role: 'assistant', text: '这是**示例内容**。' } },
      { itemId: 'note', body: { kind: 'bot-item-note', entries: [this.item] } }
    ] };
  }
  async channel(c) { return { id: c.id, epoch: 'sample', place: 'here', pending: this.pending }; }
  async create() {
    const id = randomUUID();
    this.chatsList.push({ id, title: '新对话' });
    return { sessionId: id };
  }
  async send(c, text, id) { this.sent.push({ chat: c.id, text, id }); return 'accepted'; }
  async wait() { return { status: 'done', outcome: 'success' }; }
}

async function start() {
  const box = sandbox();
  const files = new Files(box), identity = new Pairing(box.base), bridge = new FakeBridge();
  const server = serve({ bridge, files, identity });
  const port = await server.start(), origin = 'http://127.0.0.1:' + port;
  const proof = token();
  let cookie = '';
  async function request(action, values = {}, headers = {}) {
    const response = await fetch(origin + '/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-orca-tab': proof, origin, cookie, ...headers },
      body: JSON.stringify({ action, ...values })
    });
    return { status: response.status, headers: response.headers, body: await response.json() };
  }
  async function signIn() {
    const r = await request('verify', { code: identity.issue() });
    if (!r.body.ok) throw new Error('Pairing failed');
    cookie = r.headers.get('set-cookie').split(';')[0];
    return r;
  }
  async function grant() {
    const catalog = await request('catalog');
    const access = await request('grantBots', { save: true, keys: [catalog.body.bots[0].key] });
    const b = access.body.bots[0];
    return { bot: b.key, chat: b.chats[0].key, epoch: access.body.epoch, item: b.items.find(i => i.pending).key };
  }
  return {
    ...box, files, bridge, server, origin, request, signIn, grant, identity,
    dispose() { server.shutdown(); box.dispose(); }
  };
}
module.exports = { start, FakeBridge, sandbox };
