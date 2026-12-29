import {afterAll,afterEach,expect,setDefaultTimeout,test} from 'bun:test';
import {spawnSync} from 'node:child_process';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {checkRelease,publishRelease,type ReleaseContext,type Run} from '../scripts/release';
import {parseReleaseArgs} from '../scripts/release-plan';

const folders:string[]=[];let template='';
const remove=(folder:string)=>{const target=resolve(folder);if(!target.startsWith(resolve(tmpdir())+sep))throw new Error('Unsafe test cleanup');rmSync(target,{recursive:true,force:true});};
afterEach(()=>{for(const folder of folders.splice(0))remove(folder);});afterAll(()=>{if(template)remove(template);});
// Each case starts real git processes, which are slow on Windows.
setDefaultTimeout(120_000);
const git=(cwd:string,...args:string[])=>{const result=spawnSync('git',['-c','user.name=Test','-c','user.email=test@example.org','-c','commit.gpgsign=false',...args],{cwd,encoding:'utf8'});if(result.status!==0)throw new Error(result.stderr);return result.stdout.trim();};
const put=(root:string,path:string,value:string)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),value);};

/** A real repository with real git; npm, bun, ssh and scp are recorded and never started. */
function project(options:{verify?:number;buildFile?:string;pages?:string[];bundle?:number;duringVerify?:(root:string)=>void;ssh?:(number|null)[];files?:Record<string,string>}={}){
  const root=mkdtempSync(join(tmpdir(),'carpan-release-'));folders.push(root);
  const lock={packages:{'':{},'node_modules/a':{version:'1.0.0',integrity:'x'}}};
  const base={'.gitignore':'node_modules/\ndist/\n.local/\n','package.json':'{}','package-lock.json':JSON.stringify(lock),'config/public-build.json':'{"VITE_A":"true"}','src/a.ts':'export const a=import.meta.env.VITE_A;\n','server/index.ts':'export {};\n','server/a.test.ts':'test\n','deploy/activate-release.sh':'#!/usr/bin/env bash\necho hi\n','docs/x.md':'x'};
  if(template)cpSync(template,root,{recursive:true});
  else{git(root,'init','-q','-b','main','--template=');for(const [path,value] of Object.entries(base))put(root,path,value);
    put(root,'node_modules/.package-lock.json',JSON.stringify({packages:{'node_modules/a':{version:'1.0.0',integrity:'x'}}}));
    git(root,'add','-A','-f',...Object.keys(base));git(root,'commit','-qm','first');template=mkdtempSync(join(tmpdir(),'carpan-release-'));cpSync(root,template,{recursive:true});}
  if(options.files){for(const [path,value] of Object.entries(options.files))put(root,path,value);git(root,'add','-f',...Object.keys(options.files));git(root,'commit','-qm','extra');}
  const calls:{program:string;args:string[];cwd:string;env?:NodeJS.ProcessEnv}[]=[],log:string[]=[],sshResults=[...(options.ssh??[])];
  const run:Run=(program,args,opts)=>{
    if(program==='git'){const result=spawnSync('git',args,{cwd:opts.cwd,input:opts.input,maxBuffer:1<<28});return {status:result.status,stdout:result.stdout};}
    calls.push({program,args,cwd:opts.cwd,env:opts.env});const done=(status:number|null)=>({status,stdout:Buffer.alloc(0)});
    if(/ss?h|scp/.test(program)&&program!=='node')return done(sshResults.length?sshResults.shift()!:0);
    if(args.includes('verify')){options.duringVerify?.(root);return done(options.verify??0);}
    if(args.includes('--outDir')&&program==='node'){const out=join(root,args[args.indexOf('--outDir')+1]);for(const page of options.pages??['index.html','city.html','welcome.html'])put(out,page,'<html></html>');put(out,options.buildFile??'assets/index-a1.js',`console.log("${opts.env?.VITE_RELEASE_COMMIT}")`);return done(0);}
    return done(options.bundle??0);
  };
  const context:ReleaseContext={root,run,npm:['node','npm-cli.js'],bun:'bun',nodeVersion:'v22.23.2',platform:'win32',env:{PATH:'x',VITE_PRIVATE:'leak'},now:()=>new Date('2026-12-22T10:05:09.000Z'),token:()=>'0a1b2c3d',log:line=>log.push(line)};
  return {root,context,calls,log,check:(...argv:string[])=>checkRelease(context,parseReleaseArgs(['check',...argv])),publish:(...argv:string[])=>publishRelease(context,parseReleaseArgs(['publish',...argv]))};
}
const packageFiles=(archive:string)=>Bun.spawnSync(['tar','-tzf','-'],{stdin:readFileSync(archive)}).stdout.toString().trim().split(/\r?\n/);

test('a clean verified commit becomes one package with its checksum list and release record',()=>{
  const p=project(),manifest=p.check(),commit=git(p.root,'rev-parse','HEAD'),folder=join(p.root,'.local/releases',commit.slice(0,7)),archive=readFileSync(join(folder,'package.tar.gz'));
  expect(manifest).toMatchObject({commit,shortCommit:commit.slice(0,7),builtAt:'2026-12-22T10:05:09.000Z',release:`20261222-100509-${commit.slice(0,7)}`,branch:'main',sha256:createHash('sha256').update(archive).digest('hex')});
  expect(packageFiles(join(folder,'package.tar.gz')).sort()).toEqual(['config/public-build.json','deploy/activate-release.sh','dist/assets/index-a1.js','dist/city.html','dist/index.html','dist/welcome.html','package-lock.json','package.json','release.json','server/index.ts','src/a.ts']);
  const record=Bun.spawnSync(['tar','-xzOf','-','release.json'],{stdin:archive});expect(JSON.parse(record.stdout.toString())).toEqual({commit,shortCommit:commit.slice(0,7),builtAt:'2026-12-22T10:05:09.000Z'});
  expect(manifest.files['server/index.ts']).toBe(createHash('sha256').update('export {};\n').digest('hex'));expect(readFileSync(join(folder,'activate-release.sh'),'utf8')).toBe('#!/usr/bin/env bash\necho hi\n');
  const build=p.calls.find(call=>call.args.includes('--outDir'))!;expect(build.env).toMatchObject({VITE_A:'true',VITE_RELEASE_COMMIT:commit,VITE_RELEASE_BUILT_AT:'2026-12-22T10:05:09.000Z'});expect(build.env).not.toHaveProperty('VITE_PRIVATE');
  expect(p.calls.some(call=>/ssh|scp/.test(call.program))).toBe(false);expect(git(p.root,'status','--porcelain')).toBe('');
});

test('nothing is verified or packaged from a dirty tree, an unexpected branch or a branch behind main',()=>{
  const dirty=project();writeFileSync(join(dirty.root,'new.ts'),'x');expect(()=>dirty.check()).toThrow('Kaydedilmemiş');expect(dirty.calls).toEqual([]);
  const hidden=project();git(hidden.root,'update-index','--assume-unchanged','src/a.ts');writeFileSync(join(hidden.root,'src/a.ts'),'changed');expect(()=>hidden.check()).toThrow('src/a.ts');
  const branch=project();git(branch.root,'switch','-qc','kopru-eurc');expect(()=>branch.check()).toThrow('kopru-eurc');expect(branch.check('--branch','kopru-eurc').branch).toBe('kopru-eurc');
  const behind=project();git(behind.root,'switch','-qc','old');git(behind.root,'switch','-q','main');put(behind.root,'src/b.ts','b');git(behind.root,'add','-A');git(behind.root,'commit','-qm','second');git(behind.root,'switch','-q','old');expect(()=>behind.check('--branch','old')).toThrow('main');
  const detached=project();git(detached.root,'checkout','-q','--detach');expect(()=>detached.check()).toThrow('detached');
});

test('a failed verification, a changed tree, stale packages or a private file stops the release without a package',()=>{
  const cases=[[project({verify:1}),'verify'],[project({duringVerify:root=>writeFileSync(join(root,'src/a.ts'),'edited')}),'Kaydedilmemiş'],[project({files:{'server/live.db':'x'}}),'server/live.db'],[project({files:{'server/k.ts':`const k="AKIA${'ABCDEFGHIJKLMNOP'}"`}}),'server/k.ts'],[project({buildFile:'.env.local'}),'.env.local'],[project({pages:['index.html','welcome.html']}),'city.html'],[project({pages:['city.html','welcome.html']}),'index.html'],[project({pages:['index.html','city.html']}),'welcome.html'],[project({bundle:1}),'eksik'],[project({files:{'src/a.ts':'import.meta.env.VITE_NEW'}}),'VITE_NEW'],[project({files:{'release.json':'{}'}}),'release.json']] as const;
  for(const [p,message] of cases){expect(()=>p.check()).toThrow(message);expect(existsSync(join(p.root,'.local/releases',git(p.root,'rev-parse','HEAD').slice(0,7),'package.tar.gz'))).toBe(false);}
  const stale=project();put(stale.root,'node_modules/.package-lock.json','{"packages":{}}');expect(()=>stale.check()).toThrow('node_modules/a');
});

test('publishing connects to nothing by default and refuses a missing, altered or outdated package',()=>{
  const p=project();expect(()=>p.publish()).toThrow('release:check');p.check();const short=git(p.root,'rev-parse','--short=7','HEAD'),remote=()=>p.calls.filter(call=>/ssh|scp/.test(call.program)),archive=join(p.root,'.local/releases',short,'package.tar.gz');
  expect(p.publish()).toBe(true);expect(p.publish('--host','vps.example.org')).toBe(true);expect(p.publish('--host','vps.example.org','--confirm',short,'--dry-run')).toBe(true);expect(remote()).toEqual([]);expect(p.log.join('\n')).toContain('DENEME');
  expect(()=>p.publish('--host','vps.example.org','--confirm','0000000')).toThrow('onay');
  const original=readFileSync(archive);writeFileSync(archive,Buffer.concat([original,Buffer.from('x')]));expect(()=>p.publish('--host','vps.example.org','--confirm',short)).toThrow('SHA-256');writeFileSync(archive,original);
  const installer=join(p.root,'.local/releases',short,'activate-release.sh'),script=readFileSync(installer);for(const changed of ['echo changed\n',script.toString().replaceAll('\n','\r\n')]){writeFileSync(installer,changed);for(const extra of [[],['--host','vps.example.org','--confirm',short]])expect(()=>p.publish(...extra)).toThrow('betiği');}writeFileSync(installer,script);
  const record=join(p.root,'.local/releases',short,'manifest.json'),saved=readFileSync(record,'utf8'),{files:_files,...rest}=JSON.parse(saved);writeFileSync(record,JSON.stringify({...rest,files:{}}));expect(()=>p.publish()).toThrow('betiği');writeFileSync(record,saved);
  writeFileSync(join(p.root,'src/a.ts'),'edited');expect(()=>p.publish('--host','vps.example.org','--confirm',short)).toThrow('Kaydedilmemiş');git(p.root,'commit','-qam','later');
  expect(()=>p.publish('--host','vps.example.org','--confirm',git(p.root,'rev-parse','--short=7','HEAD'))).toThrow('release:check');expect(remote()).toEqual([]);
});

test('a confirmed release runs the three remote steps in order and reports each outcome honestly',()=>{
  const ok=project();ok.check();const short=git(ok.root,'rev-parse','--short=7','HEAD'),live=['--host','vps.example.org','--confirm',short];ok.calls.length=0;
  expect(ok.publish(...live)).toBe(true);expect(ok.calls.map(call=>call.program.split('\\').at(-1))).toEqual(['ssh.exe','scp.exe','ssh.exe']);expect(ok.calls[1].cwd).toBe(join(ok.root,'.local','releases',short));expect(ok.calls[2].args.at(-1)).toContain(createHash('sha256').update('#!/usr/bin/env bash\necho hi\n').digest('hex'));
  for(const [results,count,message] of [[[255],1,'başlamadan'],[[0,1],2,'başlamadan'],[[0,0,20],3,'önceki sürüme dönüldü'],[[0,0,30],3,'GERİ DÖNÜŞ BAŞARISIZ'],[[0,0,255],3,'bilinmiyor']] as const){
    const p=project({ssh:[...results]});p.check();p.calls.length=0;expect(p.publish('--host','vps.example.org','--confirm',git(p.root,'rev-parse','--short=7','HEAD'))).toBe(false);expect(p.calls).toHaveLength(count);expect(p.log.at(-1)).toContain(message);
  }
});
