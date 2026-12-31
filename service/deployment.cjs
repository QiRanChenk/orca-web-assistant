'use strict';
// The signed entry point binds the process exactly once, before the server
// modules load. No request, proxy header, cookie, environment or saved UI state
// participates. An unconfigured process must not acquire local privileges.
const path = require('node:path');
const home = require('node:os').homedir();
const appSupport = path.join(home, 'Library', 'Application Support');
const release = Object.freeze(require('./release.json'));
let profile;
function bind(role) {
  if (profile || !['menu', 'connector'].includes(role)) throw Error('invalid launch role');
  const external = role === 'connector';
  const local = path.join(appSupport, release.storage);
  const remote = path.join(appSupport, '__OWA_STORAGE_EXTERNAL__');
  const localState = path.join(local, '本机资料');
  const remoteState = path.join(remote, 'state');
  const loopback = 'http://127.0.0.1:' + release.port;
  const origin = external ? release.publicOrigin : loopback;
  profile = Object.freeze({
    external, home, origin, loopback, version:release.version, host:new URL(origin).host,
    directOrigin: external ? release.directOrigin || '' : '',
    support: external ? remote : local,
    state: external ? remoteState : localState,
    peer: external ? localState : remoteState,
    shared: path.join(appSupport, '__OWA_STORAGE_RECEIPTS__'),
    port: external ? undefined : release.port,
    selectionContext: external ? 'Orca 126 / bot selection / v1' : 'Orca local / bot selection / v1',
    cookies: Object.freeze(external ? ['__Host-o132-start','__Host-o132-check','__Host-o132-live']
                                    : ['orchal','orcaverify','orcalocal']),
    legacyVersions: Object.freeze(external ? [] : [__OWA_LEGACY_VERSIONS__]),
    previous: external ? undefined : version => path.join(home, __OWA_LEGACY_ROOT__,version,'.local')
  });
  return profile;
}
function current() {
  if (!profile) throw Error('missing launch role');
  return profile;
}
module.exports = Object.freeze({bind, current});
