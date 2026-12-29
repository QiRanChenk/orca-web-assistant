'use strict';
const net = require('node:net');
const fs = require('node:fs');
const { Pairing } = require('./lib/pairing.cjs');
const { Files } = require('./lib/files.cjs');
const { LocalOrca } = require('./lib/orca.cjs');
const { serve } = require('./lib/http.cjs');

const problem = error => ['offline', 'runtime', 'version'].includes(error?.code) ? error.code : 'failed';

// There is no HTTP management endpoint. The menu owns this full-duplex socket.
async function run(control, bridge, base) {
  let machine, closed = false;
  function stop(reason) {
    if (closed) return;
    closed = true;
    machine?.shutdown();
    if (!control.destroyed) control.end(reason ? 'FAIL ' + reason + '\n' : '');
  }
  control.on('error', () => stop());
  control.on('end', () => stop());
  control.on('close', () => stop());
  control.resume();
  try {
    await bridge.status();
    if (closed) return;
    const identity = new Pairing(base);
    machine = serve({ bridge, files: new Files({ base }), identity });
    const port = await machine.start();
    if (closed) { machine.shutdown(); return; }
    let buffer = '', checking = false;
    control.setEncoding('ascii');
    control.on('data', async chunk => {
      buffer += chunk;
      if (buffer.length > 48 || checking) return stop('failed');
      if (!buffer.includes('\n')) return;
      const request = /^(OPEN|CHECK) ([0-9]{1,12})\n$/.exec(buffer);
      if (!request) return stop('failed');
      checking = true;
      buffer = '';
      const prefix = 'STATUS ' + request[2] + ' ';
      try {
        await bridge.status();
        if (!machine.listening || machine.address()?.port !== port) return stop('health');
        if (!closed) control.write(prefix + 'ok' + (request[1] === 'OPEN' ? ' ' + identity.issue() : '') + '\n');
      } catch (error) {
        if (!closed) control.write(prefix + problem(error) + '\n');
      } finally { checking = false; }
    });
    control.write('READY ' + port + '\n');
    return stop;
  } catch (error) { stop(problem(error)); }
}

if (require.main === module) {
  process.umask(0o077);
  try {
    if (!process.getuid() || !fs.fstatSync(3).isSocket()) process.exit(1);
  } catch { process.exit(1); }
  const control = new net.Socket({ fd: 3, readable: true, writable: true });
  const exit = () => control.destroy();
  for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM']) process.once(signal, exit);
  control.on('error', exit);
  control.on('close', () => process.exit());
  if (![22, 24].includes(Number(process.versions.node.split('.')[0]))) control.end('FAIL node\n');
  else {
    try { run(control, new LocalOrca(), process.cwd()).catch(exit); }
    catch { control.end('FAIL orca\n'); }
  }
}
module.exports = { run };
