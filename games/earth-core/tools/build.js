import {cpSync,existsSync,mkdirSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
execFileSync(process.execPath,['tools/build-progress.js'],{stdio:'inherit'});
const pinned=JSON.parse(readFileSync('package-lock.json','utf8')).packages['node_modules/three'].version;
const candidates=['node_modules/three',process.env.THREE_DIR || '../../node_modules/three'];
let three=candidates.find(path=>existsSync(path+'/package.json') && JSON.parse(readFileSync(path+'/package.json','utf8')).version===pinned);
if(!three){
 execFileSync('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],{stdio:'inherit'});
 three='node_modules/three';
}
rmSync('dist',{recursive:true,force:true});
mkdirSync('dist/tools',{recursive:true});
for(const name of [...readdirSync('.').filter(p=>p.endsWith('.html')),'shared','assets','docs','progress','experiments','netlify-site.json','tools/preview-xr.html','tools/preview-facts.html']){
 if(existsSync(name))cpSync(name,'dist/'+name,{recursive:true});
}
mkdirSync('dist/vendor',{recursive:true});
for(const f of ['three.module.js','three.core.js'])cpSync(three+'/build/'+f,'dist/vendor/'+f);
mkdirSync('dist/vendor/addons/objects',{recursive:true});
cpSync(three+'/examples/jsm/objects/Reflector.js','dist/vendor/addons/objects/Reflector.js');
cpSync(three+'/LICENSE','dist/vendor/LICENSE');
