'use strict';
// Swift inherits a private socketpair. launchd's supervisor supplies only
// the path of its own Unix socket. Neither listener accepts a mode flag.
process.umask(0o077);
const fs = require('node:fs');
const path = require('node:path');
const fail = () => process.exit(1);
if (process.getuid() === 0 || process.ppid === 1 || process.versions.node.split('.')[0] !== '22') fail();
if (process.argv.length === 2 && fs.fstatSync(3).isSocket()) {
  const profile = require('./deployment.cjs').bind('menu');
  if (process.cwd() !== profile.support) fail();
  require('./menu.cjs');
} else if (process.argv.length === 3 && /^\/private\/tmp\/och126-[a-z0-9_]{8}\/web\.sock$/.test(process.argv[2])) {
  require('./deployment.cjs').bind('connector');
  const {secureDir} = require('./lib/base.cjs');
  const socket = process.argv[2], dir = path.dirname(socket);
  if (process.cwd() !== __dirname || !fs.existsSync(dir)) fail();
  secureDir(dir);
  require('./runtime.cjs').start(socket).then(({machine,checkBinding,bridge}) => {
    const end = () => { machine.shutdown(); fail(); };
    for(const sig of ['SIGTERM','SIGHUP','SIGINT'])process.once(sig,end);
    const supervisor=process.ppid;
    let testing=false;
    setInterval(async()=>{
      if(process.ppid!==supervisor)end();
      if(testing)return;
      testing=true;
      try{checkBinding();await bridge.status()}catch{end()}
      finally{testing=false}
    },12000);
  }).catch(e => process.exit(e?.code === 'version' ? 3 : 1));
} else fail();
