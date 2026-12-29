'use strict';
// Test-only child of MenuTests. It has no access to an actual desktop client.
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
if (process.cwd() !== path.join(fs.realpathSync(process.env.HOME), 'Library/Application Support/WebAssistantCommunity') ||
    !fs.fstatSync(3).isSocket()) process.exit(1);
const { run } = require('../service/service.cjs');
const { FakeBridge } = require('./fixture.cjs');

const control = new net.Socket({ fd: 3, readable: true, writable: true });
run(control, new FakeBridge(), process.cwd()).catch(() => process.exit(1));
