import {spawnSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {activationResult,contentProblem,createPackage,dependencyDrift,parseReleaseArgs,pathProblem,publicBuildEnv,releaseName,ReleaseRefused,remoteSteps,shipsFromCommit,treeProblems,type PackageFile,type ReleaseArgs} from './release-plan';

export type Run=(program:string,args:string[],options:{cwd:string;env?:NodeJS.ProcessEnv;input?:Uint8Array;stream?:boolean})=>{status:number|null;stdout:Buffer};
export type ReleaseContext={root:string;run:Run;npm:[string,string];bun:string;nodeVersion:string;platform:NodeJS.Platform;env:NodeJS.ProcessEnv;now:()=>Date;token:()=>string;log:(line:string)=>void};
export type ReleaseManifest={commit:string;shortCommit:string;builtAt:string;release:string;branch:string;sha256:string;bytes:number;files:Record<string,string>};
const refuse=(message:string):never=>{throw new ReleaseRefused(message);},digest=(data:Uint8Array)=>createHash('sha256').update(data).digest('hex');
const folderOf=(shortCommit:string)=>['.local','releases',shortCommit].join('/');

function git(context:ReleaseContext,args:string[],input?:Uint8Array):Buffer{
  const result=context.run('git',args,{cwd:context.root,input});return result.status===0?result.stdout:refuse(`git ${args[0]} çalışmadı.`);
}
/** Runs before and after verification: a colleague or a test must not change what gets packaged. */
function requireCleanCommit(context:ReleaseContext,expectedBranch:string):string{
  const text=(args:string[])=>git(context,args).toString('utf8'),succeeds=(args:string[])=>context.run('git',args,{cwd:context.root}).status===0;
  const gitDir=resolve(context.root,text(['rev-parse','--git-dir']).trim());
  const problems=treeProblems({status:text(['status','--porcelain','--untracked-files=all']),hidden:text(['ls-files','-v']),branch:text(['branch','--show-current']).trim(),expectedBranch,
    missingBases:['main','origin/main'].filter(base=>succeeds(['rev-parse','--verify','--quiet',base+'^{commit}'])&&!succeeds(['merge-base','--is-ancestor',base,'HEAD'])),
    inProgress:['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply','BISECT_LOG'].filter(name=>existsSync(join(gitDir,name)))});
  if(problems.length)refuse(problems.join('\n'));
  return text(['rev-parse','HEAD']).trim();
}
/** Reads blobs, not the working tree: on Windows the checked-out scripts have CRLF line ends that bash rejects. */
function commitFiles(context:ReleaseContext,commit:string):PackageFile[]{
  const entries=git(context,['ls-tree','-r','-z','--full-tree',commit]).toString('utf8').split('\0').filter(Boolean).map(line=>{const match=/^(\d+) (\w+) ([0-9a-f]+)\t([\s\S]+)$/.exec(line)!;return {mode:match[1],id:match[3],path:match[4]};});
  if(entries.some(entry=>entry.path==='release.json'))refuse('release.json depoda izlenmemeli; yayın aracı üretir.');
  const shipped=entries.filter(entry=>shipsFromCommit(entry.path)),special=shipped.find(entry=>!/^100(?:644|755)$/.test(entry.mode));if(special)refuse(`Sembolik bağ ya da alt depo pakete giremez: ${special.path}`);
  const output=git(context,['cat-file','--batch'],Buffer.from(shipped.map(entry=>entry.id+'\n').join('')));let offset=0;
  return shipped.map(entry=>{
    const end=output.indexOf(10,offset),size=Number(/ blob (\d+)$/.exec(output.subarray(offset,end).toString('utf8'))?.[1]??NaN);if(!Number.isSafeInteger(size))return refuse(`Commit içinden okunamadı: ${entry.path}`);
    const data=output.subarray(end+1,end+1+size);offset=end+size+2;return {path:entry.path,data};
  });
}
function folderFiles(folder:string,prefix:string):PackageFile[]{
  return readdirSync(folder,{withFileTypes:true}).flatMap(entry=>{
    const path=join(folder,entry.name),name=`${prefix}/${entry.name}`;
    return entry.isDirectory()?folderFiles(path,name):entry.isFile()?[{path:name,data:readFileSync(path)}]:refuse(`Beklenmeyen dosya türü: ${name}`);
  });
}
function requireSafe(files:PackageFile[]){
  const problems=files.flatMap(file=>{const problem=pathProblem(file.path)??contentProblem(file.path,file.data);return problem?[`${file.path}: ${problem}`]:[];});
  if(problems.length)refuse(`Pakete girmemesi gereken içerik:\n${problems.join('\n')}`);
}
/** Resolves every import inside the package alone, because sources outside its folders are not shipped. */
function requireSelfContained(context:ReleaseContext,files:PackageFile[],folder:string){
  const stage=join(folder,'stage');
  try{
    for(const file of files){const target=join(stage,file.path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,file.data);}
    const entries=files.map(file=>file.path).filter(path=>/^(?:server\/(?:index|arcIndexer)|deploy\/[^/]+)\.ts$/.test(path));
    if(context.run(context.bun,['build',...entries,'--target=bun','--packages=external','--outdir',join(folder,'bundle')],{cwd:stage,env:context.env}).status!==0)refuse('Pakette sunucunun ihtiyaç duyduğu bir dosya eksik.');
  }finally{for(const name of ['stage','bundle'])rmSync(join(folder,name),{recursive:true,force:true});}
}

export function checkRelease(context:ReleaseContext,args:ReleaseArgs):ReleaseManifest{
  const commit=requireCleanCommit(context,args.branch),shortCommit=commit.slice(0,7),installed=join(context.root,'node_modules/.package-lock.json');
  const sources=commitFiles(context,commit);requireSafe(sources);
  const text=(path:string)=>Buffer.from(sources.find(file=>file.path===path)?.data??refuse(`Commit içinde eksik: ${path}`)).toString('utf8'),installer=text('deploy/activate-release.sh');
  const publicEnv=publicBuildEnv(JSON.parse(text('config/public-build.json')),sources.filter(file=>file.path.startsWith('src/')).map(file=>Buffer.from(file.data).toString('utf8')).join('\n'));
  if(!existsSync(installed))refuse('Paketler kurulu değil. Önce npm ci çalıştır.');
  const drift=dependencyDrift(JSON.parse(text('package-lock.json')),JSON.parse(readFileSync(installed,'utf8')));if(drift.length)refuse(`Kurulu paketler kilit dosyasından farklı (${drift.length}): ${drift.slice(0,5).join(', ')}. Önce npm ci çalıştır.`);
  if(!context.nodeVersion.startsWith('v22.'))context.log(`UYARI: Node ${context.nodeVersion} kullanılıyor; proje ve sunucu Node 22 ile doğrulanır.`);

  const [node,npmCli]=context.npm,env=Object.fromEntries(Object.entries(context.env).filter(([name])=>!name.startsWith('VITE_'))),relative=folderOf(shortCommit),folder=join(context.root,relative);
  rmSync(folder,{recursive:true,force:true});
  if(context.run(node,[npmCli,'run','verify'],{cwd:context.root,env,stream:true}).status!==0)refuse('npm run verify geçmedi.');
  const now=context.now(),builtAt=now.toISOString();mkdirSync(folder,{recursive:true});
  if(context.run(node,['node_modules/vite/bin/vite.js','build','--config','scripts/release.vite.config.ts','--outDir',`${relative}/dist`,'--emptyOutDir'],{cwd:context.root,env:{...env,...publicEnv,VITE_RELEASE_COMMIT:commit,VITE_RELEASE_BUILT_AT:builtAt},stream:true}).status!==0)refuse('Yayın derlemesi başarısız.');
  if(requireCleanCommit(context,args.branch)!==commit)refuse('Doğrulama sırasında commit değişti.');

  const files=[...sources,...folderFiles(join(folder,'dist'),'dist'),{path:'release.json',data:Buffer.from(JSON.stringify({commit,shortCommit,builtAt})+'\n')}];
  for(const page of ['index.html','city.html','welcome.html'])if(!files.some(file=>file.path===`dist/${page}`))refuse(`Derlemede ${page} yok.`);
  requireSafe(files);requireSelfContained(context,sources,folder);
  const archive=createPackage(files,now),manifest:ReleaseManifest={commit,shortCommit,builtAt,release:releaseName(now,commit),branch:args.branch,sha256:digest(archive),bytes:archive.length,files:Object.fromEntries(files.map(file=>[file.path,digest(file.data)]).sort())};
  writeFileSync(join(folder,'package.tar.gz'),archive);writeFileSync(join(folder,'activate-release.sh'),installer);
  // The manifest marks a finished check, so it appears last.
  writeFileSync(join(folder,'manifest.json.tmp'),JSON.stringify(manifest,null,2));renameSync(join(folder,'manifest.json.tmp'),join(folder,'manifest.json'));
  context.log(`Paket hazır: ${relative}/package.tar.gz (${files.length} dosya, ${archive.length} bayt)\nSHA-256 ${manifest.sha256}\nSonraki adım: npm run release -- --host SUNUCU${args.branch==='main'?'':` --branch ${args.branch}`} (deneme), gerçek yayın için ek olarak --confirm ${shortCommit}`);
  return manifest;
}

/** Returns false only after something was started on the server; refusals before that are thrown. */
export function publishRelease(context:ReleaseContext,args:ReleaseArgs):boolean{
  const commit=requireCleanCommit(context,args.branch),shortCommit=commit.slice(0,7),folder=join(context.root,'.local','releases',shortCommit);
  if(!existsSync(join(folder,'manifest.json')))refuse('Bu commit için paket yok. Önce npm run release:check çalıştır.');
  const manifest=JSON.parse(readFileSync(join(folder,'manifest.json'),'utf8')) as ReleaseManifest;
  if(manifest.commit!==commit)refuse('Paket başka bir commit için. Önce npm run release:check çalıştır.');
  if(digest(readFileSync(join(folder,'package.tar.gz')))!==manifest.sha256)refuse('Paketin SHA-256 değeri kayıtla uyuşmuyor. npm run release:check ile yeniden üret.');
  // The installer runs as root and is not covered by the checksum of the package.
  const installerSha256=manifest.files['deploy/activate-release.sh'];if(digest(readFileSync(join(folder,'activate-release.sh')))!==installerSha256)refuse('Kurulum betiği kayıtla uyuşmuyor. npm run release:check ile yeniden üret.');
  if(args.confirm!==null&&args.confirm!==shortCommit)refuse(`--confirm onay değeri bu commit ile uyuşmuyor; beklenen ${shortCommit}.`);
  const steps=remoteSteps({platform:context.platform,host:args.host??'SUNUCU',user:args.user,release:manifest.release,commit,sha256:manifest.sha256,installerSha256,token:context.token()});
  context.log(`Yayın ${manifest.release}\nCommit ${commit}\nPaket ${manifest.sha256} (${manifest.bytes} bayt)`);
  if(args.dryRun){
    steps.forEach((step,index)=>context.log(`${index+1}. ${step.title}\n   ${JSON.stringify([step.program,...step.args])}`));
    context.log(`DENEME: hiçbir yere bağlanılmadı. Gerçek yayın --host ve --confirm ${shortCommit} ister.`);return true;
  }
  for(const [index,step] of steps.entries()){
    context.log(`${index+1}. ${step.title}`);const {status}=context.run(step.program,step.args,{cwd:folder,env:context.env,stream:true});
    if(index<steps.length-1){if(status!==0){context.log(`Kurulum başlamadan durdu (${status??'çalıştırılamadı'}); canlı sürüm değişmedi. Sunucuda /var/tmp altında yarım yükleme kalmış olabilir.`);return false;}continue;}
    const result=activationResult(status);context.log(result.message);return result.ok;
  }
  return false;
}

if(import.meta.main){
  const npmCli=process.env.npm_execpath??'',root=resolve(import.meta.dir,'..'),node=process.env.npm_node_execpath??'node';
  const run:Run=(program,args,options)=>{const result=spawnSync(program,args,{cwd:options.cwd,env:options.env,input:options.input,stdio:options.stream?'inherit':['pipe','pipe','inherit'],maxBuffer:1<<29,windowsHide:true,shell:false});return {status:result.error?null:result.status,stdout:result.stdout??Buffer.alloc(0)};};
  try{
    if(basename(npmCli)!=='npm-cli.js')refuse('Bu aracı npm run release:check ya da npm run release ile çalıştır.');
    const args=parseReleaseArgs(process.argv.slice(2)),context:ReleaseContext={root,run,npm:[node,npmCli],bun:process.execPath,nodeVersion:run(node,['-v'],{cwd:root}).stdout.toString().trim(),platform:process.platform,env:process.env,now:()=>new Date(),token:()=>randomBytes(4).toString('hex'),log:line=>console.log(line)};
    if(args.command==='check')checkRelease(context,args);else if(!publishRelease(context,args))process.exitCode=1;
  }catch(error){
    if(!(error instanceof ReleaseRefused))throw error;
    console.error(`DURDU: ${error.message}`);process.exitCode=1;
  }
}
