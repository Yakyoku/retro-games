import {execFileSync} from 'node:child_process';
execFileSync('python',['tools/shoot.py',...process.argv.slice(2)],{stdio:'inherit'});
