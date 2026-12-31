'use strict';
const profile = require('./deployment.cjs').current();
const {PRIVATE,secureDir,equal,digest,check} = require('./lib/base.cjs');
const {LocalOrca} = require('./lib/orca.cjs');
const {Identity,OIDC,getSettings} = require('./lib/identity.cjs');
const {Files} = require('./lib/files.cjs');
const {serve} = require('./lib/http.cjs');

async function start(socket) {
  const bridge = new LocalOrca();
  await bridge.status();
  let cfg;
  try { cfg = getSettings(); }
  catch { throw Object.assign(Error(), {code:'binding'}); }
  const seal = digest(JSON.stringify(cfg));
  function checkBinding() {
    check(equal(seal,digest(JSON.stringify(getSettings()))));
  }
  secureDir(PRIVATE);
  // There is only one upload quota and reservation table per storage root.
  const files = new Files({home:profile.home});
  const load = {requests:0};
  // Bind each origin before listening. Separate session, login and rate-limit
  // state prevents a cookie or a callback from crossing between the sockets.
  function entry(origin) {
    const identity = new Identity({
      provider: new OIDC(cfg, undefined, origin),
      policy: profile.external ? require('./lib/policy.cjs').checkPolicy : undefined
    });
    return serve({bridge, identity, origin, files, load});
  }
  const machine = entry(profile.origin);
  await machine.start(socket);
  if (profile.directOrigin) {
    const direct = entry(profile.directOrigin);
    try { await direct.start(require('node:path').join(profile.support, 'direct.sock')); }
    catch (error) { machine.shutdown(); throw error; }
    const close = machine.shutdown;
    machine.shutdown = () => { direct.shutdown(); close(); };
  }
  return {machine, bridge, checkBinding};
}
module.exports = {start};
