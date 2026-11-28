import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,statSync} from 'node:fs';
execFileSync(process.execPath,['--test'],{stdio:'inherit'});
execFileSync(process.execPath,['tools/build.js'],{stdio:'inherit'});
function check(dir){for(const n of readdirSync(dir)){const p=dir+'/'+n;if(statSync(p).isDirectory())check(p);else if(p.endsWith('.html')&&!readFileSync(p,'utf8').includes('content="OpenAI Codex"'))throw Error('generator: '+p);}}
check('dist');
