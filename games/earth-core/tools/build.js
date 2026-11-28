import {cpSync,existsSync,mkdirSync,readdirSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
execFileSync(process.execPath,['tools/build-progress.js'],{stdio:'inherit'});
const three=existsSync('node_modules/three')?'node_modules/three':process.env.THREE_DIR || '../../node_modules/three';
rmSync('dist',{recursive:true,force:true});
mkdirSync('dist/tools',{recursive:true});
for(const name of [...readdirSync('.').filter(p=>p.endsWith('.html')),'shared','assets','docs','progress','experiments','netlify-site.json','tools/preview-xr.html','tools/preview-facts.html']){
 if(existsSync(name))cpSync(name,'dist/'+name,{recursive:true});
}
mkdirSync('dist/vendor',{recursive:true});
for(const f of ['three.module.js','three.core.js'])cpSync(three+'/build/'+f,'dist/vendor/'+f);
cpSync(three+'/examples/jsm','dist/vendor/addons',{recursive:true});
cpSync(three+'/LICENSE','dist/vendor/LICENSE');
