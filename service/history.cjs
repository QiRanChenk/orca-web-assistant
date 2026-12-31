'use strict';
// Read-only fallback. Read only a checked, named preference or receipt after authentication.
const fs = require('node:fs');
const path = require('node:path');
const {previous, legacyVersions} = require('./deployment.cjs').current();

function readPrevious(base, receipt) {
  const {PRIVATE, check, readPrivate} = require('./lib/base.cjs');
  if (base !== PRIVATE) return null;
  if (receipt !== undefined) check(typeof receipt === 'string' && /^[\w-]{43}$/.test(receipt));
  for (const version of legacyVersions) {
    const root = previous(version);
    const dirs = receipt === undefined ? [root] : [root, path.join(root, '答复回执')];
    let missing = false;
    for (const dir of dirs) {
      const st = fs.lstatSync(dir, {throwIfNoEntry: false});
      if (!st) { missing = true; break; }
      check(st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077) && fs.realpathSync(dir) === dir);
    }
    if (missing) continue;
    const file = path.join(dirs.at(-1), receipt ?? 'assistant-selection.json');
    const st = fs.lstatSync(file, {throwIfNoEntry: false});
    if (!st) continue;
    check(st.isFile() && (st.mode & 0o777) === 0o600);
    return readPrivate(file);
  }
  return null;
}
module.exports = {readPrevious};
