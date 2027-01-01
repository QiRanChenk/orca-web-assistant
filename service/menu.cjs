'use strict';
// FD 3 is a private socket inherited from the only parent. No control API or key file.
process.umask(0o077);
const net = require('node:net');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const parent = process.ppid;
if (parent === 1 || process.getuid() === 0) process.exit(1);
const pipe = new net.Socket({fd: 3, readable: true, writable: true});
let machine, bridge, page, busy = false, closing = false;

function close(reason = '') {
  if (closing) return;
  closing = true;
  try { if (machine?.listening) machine.shutdown(); } catch {}
  const end = () => process.exit(reason ? 1 : 0);
  if (!reason || pipe.destroyed || !pipe.writable) end();
  pipe.end('FAIL ' + reason + '\n', end);
  setTimeout(end, 250).unref();
}
for (const event of ['close', 'end', 'error']) pipe.once(event, () => close());
for (const sig of ['SIGHUP','SIGTERM','SIGINT']) process.once(sig, () => close());
process.on('uncaughtException', () => close('failed'));
process.on('unhandledRejection', () => close('failed'));
setInterval(() => { if (process.ppid !== parent) close(); }, 2000).unref();
const {support} = require('./deployment.cjs').current();
const {ROOT, PORT, ORIGIN, secureDir, token} = require('./lib/base.cjs');
let checkBinding;
const {failure} = require('./lib/compat.cjs');
const classify = err => ['version','offline','runtime'].includes(err?.code) ? err.code : 'failed';

function exchange(route, payload) {
  // Never probe an occupied port. HTTP begins only after this exact server has bound it.
  const addr = machine?.address();
  if (!machine?.listening || addr?.address !== '127.0.0.1' || addr.port !== PORT) throw Error();
  return new Promise((resolve, reject) => {
    const opts = {
      host: '127.0.0.1', family: 4, port: PORT, agent: false, path: route,
      signal: AbortSignal.timeout(1800), method: payload ? 'POST' : 'GET',
      headers: payload ? {Origin: ORIGIN, 'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload), 'x-orca-tab': token()} : {}
    };
    const request = http.request(opts, res => {
      let size = 0;
      const chunks = [];
      res.on('error', reject);
      res.on('data', b => {
        size += b.length;
        if (size > Math.max(page.length, 512)) res.destroy(Error('size'));
        else chunks.push(b);
      });
      res.on('end', () => {
        if (res.statusCode !== 200 || res.headers['set-cookie'] || !res.complete) return reject(Error());
        resolve(Buffer.concat(chunks));
      });
    });
    request.on('error', reject);
    request.end(payload);
  });
}

async function health() {
  try {
    const html = await exchange('/');
    if (!html.equals(page)) return 'health';
    const hello = JSON.parse(await exchange('/api', '{"action":"hello"}'));
    if (hello.active !== false || hello.until !== 0) return 'health';
  } catch { return 'health'; }
  try { checkBinding(); await bridge.status(); } catch (error) { return classify(error); }
  return 'ok';
}

let buf = '';
pipe.setEncoding('utf8');
pipe.on('data', async part => {
  buf += part;
  if (buf.length > 64) return close('failed');
  const i = buf.indexOf('\n');
  if (i < 0) return;
  const line = buf.slice(0, i);
  buf = buf.slice(i+1);
  // Only the plugin asks this, after an Orca update. Fixed codes, no text from the desktop.
  const ask = /^ISSUES ([0-9]{1,18})$/.exec(line);
  if (ask && !busy && !buf && bridge) { pipe.write('ISSUES ' + ask[1] + ' ' + bridge.issues() + '\n'); return; }
  if (busy || buf || !/^CHECK [0-9]{1,18}$/.test(line)) return close('failed');
  busy = true;
  const state = await health();
  busy = false;
  if (!closing) pipe.write('STATUS ' + line.slice(6) + ' ' + state + '\n');
});

async function start() {
  if (process.versions.node.split('.')[0] !== '22') return close('node');
  if (process.cwd() !== support || !path.isAbsolute(support) || process.ppid !== parent) return close('private');
  try { secureDir(support); } catch { return close('private'); }
  page = fs.readFileSync(path.join(ROOT, 'web', 'index.html'));
  try { ({machine,bridge,checkBinding} = await require('./runtime.cjs').start()); }
  catch (e) {
    return close(e.code === 'EADDRINUSE' ? 'busy' : e.code === 'binding' ? 'binding' : (classify(e) + ' ' + failure(e)).trim());
  }
  machine.on('error', () => close('failed'));
  machine.on('close', () => { if (!closing) close('failed'); });
  const state = await health();
  if (state !== 'ok') return close(state);
  if (!closing) pipe.write('READY ' + PORT + '\n');
}
start().catch(() => close('failed'));
