import {build} from 'esbuild';
import fs from 'node:fs';
// Flat office only. The build fails if a 3-D library or context slips in.
const out=process.argv[2];
if(!out)throw Error('usage: node build.mjs <output file>');
const r=await build({entryPoints:['src/main.js'],bundle:true,format:'esm',minify:true,write:false,metafile:true,loader:{'.css':'text'},target:['safari16','chrome110']});
const text=r.outputFiles[0].text,inputs=Object.keys(r.metafile.inputs);
if(inputs.some(f=>f.includes('node_modules'))||/webgl|THREE|\bthree\b/i.test(text))throw Error('平面版不得包含三维依赖');
fs.writeFileSync(out,text,{mode:0o600});
