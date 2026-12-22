import {describe,expect,test} from 'bun:test';
import {gunzipSync} from 'node:zlib';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {activationResult,contentProblem,createPackage,dependencyDrift,parseReleaseArgs,pathProblem,publicBuildEnv,releaseName,remoteSteps,shipsFromCommit,treeProblems} from '../scripts/release-plan';
import {repositoryFiles} from '../scripts/repository-files.mjs';

const commit='0123456789abcdef0123456789abcdef01234567',root=join(import.meta.dir,'..');
const clean={status:'',hidden:'',branch:'main',expectedBranch:'main',missingBases:[] as string[],inProgress:[] as string[]};

describe('release arguments',()=>{
  test('publishing is a dry run until a host and a confirmation are both given',()=>{
    expect(parseReleaseArgs(['check'])).toMatchObject({command:'check',branch:'main'});
    expect(parseReleaseArgs(['publish'])).toMatchObject({command:'publish',dryRun:true,host:null,user:'root'});
    expect(parseReleaseArgs(['publish','--host','203.0.113.9'])).toMatchObject({dryRun:true,host:'203.0.113.9'});
    expect(parseReleaseArgs(['publish','--host','vps.example.org','--user','deploy','--confirm','0123456','--branch','paket-1'])).toEqual({command:'publish',branch:'paket-1',host:'vps.example.org',user:'deploy',confirm:'0123456',dryRun:false});
    expect(parseReleaseArgs(['publish','--host','vps.example.org','--confirm','0123456','--dry-run'])).toMatchObject({dryRun:true});
    expect(()=>parseReleaseArgs(['publish','--confirm','0123456'])).toThrow('--host');
  });
  test('anything a shell or ssh could read as more than a name is refused',()=>{
    for(const host of ['-oProxyCommand=calc','a b','a;id','$(id)','`id`','root@vps','vps:22','vps\nid','','.','a..b','-vps','vps-','[::1]','x'.repeat(254)])expect(()=>parseReleaseArgs(['publish','--host',host])).toThrow();
    for(const user of ['-l','a b','a;id','Root','a@b','','x'.repeat(33)])expect(()=>parseReleaseArgs(['publish','--host','vps.example.org','--user',user])).toThrow();
    for(const confirm of ['012345','ABCDEF0','0123456;id','yes'])expect(()=>parseReleaseArgs(['publish','--host','vps.example.org','--confirm',confirm])).toThrow();
    for(const branch of ['--all','a b','a;b','../x'])expect(()=>parseReleaseArgs(['check','--branch',branch])).toThrow();
    for(const argv of [[],['deploy'],['publish','--host'],['publish','--force'],['publish','extra'],['publish','--host','a.example','--host','b.example']])expect(()=>parseReleaseArgs(argv)).toThrow();
  });
});

test('a dirty, hidden, mid-merge, detached, unexpected or outdated tree is refused',()=>{
  expect(treeProblems(clean)).toEqual([]);
  expect(treeProblems({...clean,status:' M src/App.tsx\n?? new.ts\n'})[0]).toContain('2');
  expect(treeProblems({...clean,hidden:'h src/App.tsx\nS server/db.ts\n'})[0]).toContain('src/App.tsx');
  expect(treeProblems({...clean,hidden:'H src/App.tsx\n'})).toEqual([]);
  expect(treeProblems({...clean,inProgress:['MERGE_HEAD']})[0]).toContain('MERGE_HEAD');
  expect(treeProblems({...clean,branch:''})[0]).toContain('detached');
  expect(treeProblems({...clean,branch:'kopru-eurc'})[0]).toContain('kopru-eurc');
  expect(treeProblems({...clean,missingBases:['origin/main']})[0]).toContain('origin/main');
});

describe('package contents',()=>{
  test('only runtime sources ship from the commit',()=>{
    for(const path of ['server/index.ts','src/App.tsx','deploy/backup-db.ts','deploy/activate-release.sh','config/public-build.json','package.json','package-lock.json','tsconfig.json','.bun-version','.node-version'])expect(shipsFromCommit(path)).toBe(true);
    for(const path of ['server/index.test.ts','docs/release.md','env.example','deploy/production.env.example','.github/workflows/verify.yml','public/favicon.ico','contracts/X.sol','lib/forge-std/README.md','AGENTS.md'])expect(shipsFromCommit(path)).toBe(false);
  });
  test('private or runtime files are refused by path',()=>{
    for(const path of ['.env','server/.env.local','deploy/production.env','deploy/production.env.example','refbridge.db','server/x.db-wal','a/b.sqlite','a/b.sqlite-shm','a/b.sqlite3','x.pem','x.key','x.p12','.local/plan.md','server/.local/x','.git/config','.ssh/id','a/id_ed25519','x.tar.gz','x.log','../x','/etc/passwd','a\\b','C:/x','a/../b','a\nb'])expect(pathProblem(path)).toBeString();
    for(const path of ['server/sqliteDb.ts','src/vite-env.d.ts','dist/assets/index-a1b2.js','release.json','.bun-version','src/keyboard.ts','dist/images/networks/arc.svg'])expect(pathProblem(path)).toBeNull();
  });
  test('key material and credentials are refused by content, library code is not',()=>{
    const text=(value:string)=>contentProblem('dist/assets/a.js',Buffer.from(value)),pem=['-----BEGIN ','PRIVATE KEY-----'].join('');
    expect(text(`x="${pem}\\nMC4CAQAwBQYDK2VwBCIEIAAAAAAAAAAAAAAAAAAAAAAAAAAA"`)).toBeString();
    for(const value of ['re'+'_AbCdEfGh_1234567890abcdefghijkl','TEST_API'+'_KEY:0123456789abcdef0123456789abcdef:fedcba9876543210fedcba9876543210','https://arc-mainnet.g.alchemy.com/v2/'+'a1B2'.repeat(8),'gh'+'p_'+'a1B2'.repeat(9),'AKIA'+'ABCDEFGHIJKLMNOP'])expect(text(`const x="${value}"`)).toBeString();
    for(const value of ['"-----BEGIN "+o.label+"-----"',`if(value.includes("${pem}"))`,'https://arc-mainnet.g.alchemy.com/v2/${key}','https://worldchain-mainnet.g.alchemy.com/public','ask-the-user-about-anything-else-here'])expect(text(value)).toBeNull();
    // Images may hold any byte sequence.
    expect(contentProblem('dist/a.png',Buffer.concat([Buffer.from([0,1,2]),Buffer.from('AKIA'+'ABCDEFGHIJKLMNOP')]))).toBeNull();
  });
  test('text saved as UTF-16 or holding NUL bytes is scanned as well',()=>{
    const key='AKIA'+'ABCDEFGHIJKLMNOP',line=`const ı="${key}"\n`,le=Buffer.from(line,'utf16le'),be=Buffer.from(le).swap16(),pad='x'.repeat(9000);
    for(const data of [le,Buffer.concat([Buffer.from([255,254]),le]),be,Buffer.concat([Buffer.from([254,255]),be]),Buffer.from('ı'+key,'utf16le').swap16(),Buffer.from('\0'+line),Buffer.from(pad+'\0'+line),Buffer.from(pad+line,'utf16le')])expect(contentProblem('config/a.json',data)).toBe('erişim anahtarı');
    for(const data of [Buffer.from('const a=1;\n','utf16le'),Buffer.from('a\0b')])expect(contentProblem('src/a.ts',data)).toBeNull();
  });
  test('the package is a reproducible archive of plain files that tar can list',()=>{
    const long='src/'+'nested-directory/'.repeat(8)+'file.ts',files=[{path:'server/a.ts',data:Buffer.from('ı🙂')},{path:long,data:Buffer.alloc(1025,97)},{path:'empty',data:Buffer.alloc(0)}],when=new Date('2026-12-22T10:00:00.000Z');
    const archive=createPackage(files,when);expect(createPackage([...files].reverse(),when)).toEqual(archive);
    const tar=gunzipSync(archive);expect(tar.length%512).toBe(0);expect(tar.subarray(257,262).toString()).toBe('ustar');
    const listed=Bun.spawnSync(['tar','-tvzf','-'],{stdin:archive});expect(listed.exitCode).toBe(0);const lines=listed.stdout.toString().trim().split(/\r?\n/);
    expect(lines).toHaveLength(3);for(const line of lines)expect(line).toMatch(/^-rw-r--r--/);expect(listed.stdout.toString()).toContain(long);
    expect(()=>createPackage([files[0],files[0]],when)).toThrow('twice');expect(()=>createPackage([{path:'x'.repeat(101),data:Buffer.alloc(0)}],when)).toThrow('long');
  });
});

describe('public build values',()=>{
  test('every value the client reads is fixed by the tracked file, so a local env file cannot change a release',()=>{
    const source='import.meta.env.VITE_A==="true"; import.meta.env.VITE_RELEASE_COMMIT; import.meta.env.DEV';
    expect(publicBuildEnv({VITE_A:'true'},source)).toEqual({VITE_A:'true'});
    expect(()=>publicBuildEnv({},source)).toThrow('VITE_A');
    for(const config of [{VITE_A:true},{A:'x',VITE_A:''},{VITE_A:'',VITE_API_KEY:'x'},{VITE_A:'',VITE_RELEASE_COMMIT:'x'},{VITE_A:'https://user:pass@rpc.example'},{VITE_A:'https://arc-mainnet.g.alchemy.com/v2/'+'a1B2'.repeat(8)},[],null])expect(()=>publicBuildEnv(config,source)).toThrow();
  });
  test('an address is a bare https origin or a known keyless path, so no provider key can be built in',()=>{
    const id='0123abcd-0123-4567-89ab-0123456789ab',accept=(value:string)=>publicBuildEnv({VITE_RPC_URL:value},'');
    for(const value of ['','https://api.mainnet-beta.solana.com','https://api.mainnet-beta.solana.com/','https://rpc.example.org:8443','https://worldchain-mainnet.g.alchemy.com/public'])expect(accept(value)).toEqual({VITE_RPC_URL:value});
    for(const value of ['https://mainnet.helius-rpc.com/?api-key='+id,'https://x.solana-mainnet.quiknode.pro/'+'0a'.repeat(20)+'/','https://rpc.example.org/short','https://rpc.example.org/#k','https://rpc.example.org?k','https://k@rpc.example.org','http://rpc.example.org','wss://rpc.example.org','//rpc.example.org/k','rpc.example.org/?api-key='+id,'rpc.example.org',' https://rpc.example.org','https:\\\\rpc.example.org','https://'])expect(()=>accept(value)).toThrow('VITE_RPC_URL');
    // The name does not have to say that the value is an address.
    expect(()=>publicBuildEnv({VITE_A:'https://mainnet.helius-rpc.com/?api-key='+id},'')).toThrow('VITE_A');expect(()=>publicBuildEnv({VITE_A:'mainnet.helius-rpc.com/?api-key='+id},'')).toThrow('VITE_A');
  });
  test('the tracked file covers the current client',()=>{
    const read=(folder:string):string=>readdirSync(folder,{withFileTypes:true}).map(entry=>entry.isDirectory()?read(join(folder,entry.name)):/\.tsx?$/.test(entry.name)?readFileSync(join(folder,entry.name),'utf8'):'').join('\n');
    expect(publicBuildEnv(JSON.parse(readFileSync(join(root,'config/public-build.json'),'utf8')),read(join(root,'src')))).toHaveProperty('VITE_CIRCLE_WALLETS_ENABLED');
  });
});

test('installed packages that differ from the lock file are reported',()=>{
  const lock={packages:{'':{},'node_modules/a':{version:'1.0.0',integrity:'x'},'node_modules/b':{version:'2.0.0',integrity:'y',optional:true}}};
  expect(dependencyDrift(lock,{packages:{'node_modules/a':{version:'1.0.0',integrity:'x'}}})).toEqual([]);
  expect(dependencyDrift(lock,{packages:{'node_modules/a':{version:'1.0.1',integrity:'z'}}})).toEqual(['node_modules/a']);
  expect(dependencyDrift(lock,{packages:{}})).toEqual(['node_modules/a']);
  expect(dependencyDrift(lock,{packages:{'node_modules/a':{version:'1.0.0',integrity:'x'},'node_modules/c':{version:'1.0.0'}}})).toEqual(['node_modules/c']);
});

test('remote steps are argument arrays built only from checked values',()=>{
  const release=releaseName(new Date('2026-12-22T10:05:09.000Z'),commit);expect(release).toBe('20261222-100509-0123456');
  const input={platform:'win32' as const,host:'vps.example.org',user:'root',release,commit,sha256:'a'.repeat(64),installerSha256:'b'.repeat(64),token:'0a1b2c3d'},steps=remoteSteps(input),folder=`/var/tmp/carpan-release-${release}-0a1b2c3d`;
  expect(steps.map(step=>step.program)).toEqual(['C:\\Windows\\System32\\OpenSSH\\ssh.exe','C:\\Windows\\System32\\OpenSSH\\scp.exe','C:\\Windows\\System32\\OpenSSH\\ssh.exe']);
  for(const step of steps){expect(step.args).toContain('BatchMode=yes');expect(step.args).toContain('StrictHostKeyChecking=yes');}
  expect(steps[0].args.slice(-2)).toEqual(['root@vps.example.org',`mkdir -m 700 ${folder}`]);
  expect(steps[1].args.slice(-3)).toEqual(['package.tar.gz','activate-release.sh',`root@vps.example.org:${folder}/`]);
  expect(steps[2].args.slice(-2)).toEqual(['root@vps.example.org',`echo '${'b'.repeat(64)}  ${folder}/activate-release.sh' | sha256sum -c --status || { echo 'REFUSED: SHA-256 of the uploaded installer does not match'; exit 10; }; exec bash ${folder}/activate-release.sh ${release} ${commit} ${'a'.repeat(64)}`]);
  expect(remoteSteps({...input,platform:'linux'}).map(step=>step.program)).toEqual(['ssh','scp','ssh']);
  for(const wrong of [{release:'x;id'},{commit:'0123'},{sha256:'zz'},{installerSha256:'zz'},{installerSha256:undefined as never},{token:'$(id)'},{host:'a b'},{user:'a;b'},{release:'20261222-100509-fffffff'}])expect(()=>remoteSteps({...input,...wrong})).toThrow();
});

test('the repository copy holds everything its own scripts, tests and release read',()=>{
  const exported=new Set(repositoryFiles(root)),scripts=Object.values((JSON.parse(readFileSync(join(root,'package.json'),'utf8')) as {scripts:Record<string,string>}).scripts).join(' ');
  const wanted=[...scripts.matchAll(/scripts\/[\w.-]+/g)].map(match=>match[0]);
  for(const name of readdirSync(join(root,'scripts')))wanted.push('scripts/'+name);
  for(const name of readdirSync(join(root,'server')).filter(file=>/\.tsx?$/.test(file)))for(const match of readFileSync(join(root,'server',name),'utf8').matchAll(/['"]\.\.\/((?:config|deploy|docs|scripts)\/[\w./-]+)['"]/g))wanted.push(match[1]);
  expect(wanted.filter(path=>![path,path+'.ts'].some(name=>exported.has(name)))).toEqual([]);
  for(const path of ['config/public-build.json','docs/release.md','AGENTS.md'])expect(exported.has(path)).toBe(true);
});

test('each activation outcome says whether the live version changed',()=>{
  expect(activationResult(0)).toMatchObject({ok:true});expect(activationResult(10).message).toContain('canlı sürüm değişmedi');
  expect(activationResult(20).message).toContain('önceki sürüme dönüldü');expect(activationResult(30).message).toContain('GERİ DÖNÜŞ BAŞARISIZ');
  for(const code of [255,null,1])expect(activationResult(code).message).toContain('bilinmiyor');
});
