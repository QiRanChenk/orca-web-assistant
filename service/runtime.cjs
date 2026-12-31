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
  const identity = new Identity({
    provider: new OIDC(cfg),
    policy: profile.external ? require('./lib/policy.cjs').checkPolicy : undefined
  });
  secureDir(PRIVATE);
  const machine = serve({bridge, identity, files:new Files({home:profile.home})});
  await machine.start(socket);
  return {machine, bridge, checkBinding};
}
module.exports = {start};
