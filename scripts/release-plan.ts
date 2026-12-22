import {gzipSync} from 'node:zlib';

/** Release decisions without side effects; scripts/release.ts runs the commands. */
export class ReleaseRefused extends Error{}
const refuse=(message:string):never=>{throw new ReleaseRefused(message);};

const COMMIT=/^[0-9a-f]{40}$/,SHORT=/^[0-9a-f]{7}$/,SHA256=/^[0-9a-f]{64}$/,TOKEN=/^[0-9a-f]{8}$/,USER=/^[a-z_][a-z0-9_-]{0,31}$/,RELEASE=/^\d{8}-\d{6}-[0-9a-f]{7}$/;
const HOST=/^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;
const BRANCH=/^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;

export type ReleaseArgs={command:'check'|'publish';branch:string;host:string|null;user:string;confirm:string|null;dryRun:boolean};
export function parseReleaseArgs(argv:string[]):ReleaseArgs{
  const [command,...rest]=argv,values:Record<string,string>={};let forcedDryRun=false;
  if(command!=='check'&&command!=='publish')return refuse('Kullanım: npm run release:check [-- --branch AD] ya da npm run release -- --host SUNUCU --confirm KISA_COMMIT');
  const allowed=command==='check'?['--branch']:['--branch','--host','--user','--confirm'];
  for(let i=0;i<rest.length;i++){
    if(command==='publish'&&rest[i]==='--dry-run'){forcedDryRun=true;continue;}
    if(!allowed.includes(rest[i])||rest[i] in values||rest[i+1]===undefined)return refuse(`Geçersiz ya da eksik seçenek: ${rest[i]}`);
    values[rest[i]]=rest[++i];
  }
  const branch=values['--branch']??'main',host=values['--host']??null,user=values['--user']??'root',confirm=values['--confirm']??null;
  if(!BRANCH.test(branch))return refuse('Geçersiz dal adı.');
  if(host!==null&&!HOST.test(host))return refuse('Geçersiz sunucu adı. Yalnız alan adı ya da IPv4 yaz.');
  if(!USER.test(user))return refuse('Geçersiz kullanıcı adı.');
  if(confirm!==null&&!SHORT.test(confirm))return refuse('--confirm yedi haneli kısa commit ister.');
  if(confirm!==null&&host===null)return refuse('--confirm için --host da gerekir.');
  return {command,branch,host,user,confirm,dryRun:forcedDryRun||host===null||confirm===null};
}

export type TreeState={status:string;hidden:string;branch:string;expectedBranch:string;missingBases:string[];inProgress:string[]};
export function treeProblems(state:TreeState):string[]{
  const problems:string[]=[],changed=state.status.split('\n').filter(line=>line.trim());
  if(changed.length)problems.push(`Kaydedilmemiş ${changed.length} değişiklik var; önce commit et.`);
  // git ls-files -v marks assume-unchanged with a lower-case letter and skip-worktree with S; git status hides both.
  const hidden=state.hidden.split('\n').filter(line=>/^(?:[a-z]|S) /.test(line)).map(line=>line.slice(2));
  if(hidden.length)problems.push(`Git'in göz ardı ettiği değişiklik olabilir: ${hidden.slice(0,5).join(', ')}`);
  if(state.inProgress.length)problems.push(`Yarım kalmış git işlemi var: ${state.inProgress.join(', ')}`);
  if(!state.branch)problems.push('HEAD bir dalda değil (detached).');
  else if(state.branch!==state.expectedBranch)problems.push(`Şu anki dal ${state.branch}, beklenen dal ${state.expectedBranch}. Bilerek yapıyorsan --branch ${state.branch} yaz.`);
  if(state.missingBases.length)problems.push(`Bu dal şunların gerisinde: ${state.missingBases.join(', ')}. Yayın canlıdaki işi geri alabilir.`);
  return problems;
}

/** The API, workers and operations tools. The site itself ships as dist/, built from the same commit. */
export function shipsFromCommit(path:string):boolean{
  if(/\.test\.tsx?$/.test(path)||/\.env(?:\.|$)/.test(path))return false;
  return /^(?:server|src|deploy|config)\//.test(path)||['package.json','package-lock.json','tsconfig.json','.bun-version','.node-version'].includes(path);
}
export function pathProblem(path:string):string|null{
  if(!path||path.length>240||/[\\\x00-\x1f\x7f]/.test(path)||/^(?:\/|[A-Za-z]:)/.test(path)||path.split('/').some(part=>part===''||part==='.'||part==='..'))return 'güvensiz yol';
  if(/(?:^|\/)\.env|\.env(?:\.|$)/i.test(path))return 'ortam dosyası';
  if(/(?:^|\/)(?:\.local|\.git|\.ssh|\.aws|\.codex|\.agents|node_modules)(?:\/|$)/i.test(path))return 'özel klasör';
  if(/\.(?:db|sqlite3?)(?:[-.]|$)/i.test(path))return 'veritabanı';
  if(/\.(?:pem|key|p12|pfx|jks|keystore)$|(?:^|\/)id_(?:rsa|dsa|ecdsa|ed25519)/i.test(path))return 'anahtar dosyası';
  if(/\.(?:gz|tgz|zip|7z|log|jsonl)$/i.test(path))return 'arşiv ya da günlük';
  return null;
}
const credentials:[RegExp,string][]=[
  // A key needs a body after its header; crypto libraries mention the header alone.
  [/-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----(?:\\[nr]|\s)*[A-Za-z0-9+/=]{40}/,'özel anahtar'],
  [/\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{24,}|gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{25,}|AKIA[A-Z0-9]{16}|re_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,})\b/,'erişim anahtarı'],
  [/\b(?:TEST|LIVE)_API_KEY:[0-9a-f]{16,}:[0-9a-f]{16,}/i,'Circle anahtarı'],
  [/\.g\.alchemy\.com\/v2\/[A-Za-z0-9_-]{20,}/,'RPC anahtarı'],
  [/(?:PRIVATE_KEY|CLIENT_SECRET|RPC_PROXY_TOKEN|RESEND_API_KEY|BLOCKSCOUT_PRO_API_KEY|ENCRYPTION_KEY)\s*[:=]\s*["']?(?:0x[a-fA-F0-9]{64}|[A-Za-z0-9_-]{28,})/,'gizli değer ataması'],
];
const BINARY=/\.(?:png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|eot|wasm|mp4|webm|pdf)$/i;
export function contentProblem(path:string,data:Uint8Array):string|null{
  const bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength),readings=[bytes.toString('utf8')];
  if(bytes.includes(0)){
    if(BINARY.test(path))return null;
    // Text with NUL bytes is UTF-16 (either byte order) or holds stray NULs; a key must show up in one of the readings.
    const even=bytes.subarray(0,bytes.length&~1);readings.push(even.toString('utf16le'),Buffer.from(even).swap16().toString('utf16le'),bytes.toString('latin1').replaceAll('\0',''));
  }
  for(const [pattern,name] of credentials)if(readings.some(value=>pattern.test(value)))return name;return null;
}
/** Providers put keys in the path or query, so only an origin or a path known to be keyless is public. */
const KEYLESS_PATHS=['','/','/public'];
function publicAddress(value:string):boolean{
  try{const {protocol,origin}=new URL(value);return protocol==='https:'&&KEYLESS_PATHS.some(path=>value===origin+path);}catch{return false;}
}

/** Every build value the client reads must be named in the tracked file; scripts/release.vite.config.ts ignores .env files. */
export function publicBuildEnv(config:unknown,source:string):Record<string,string>{
  if(!config||typeof config!=='object'||Array.isArray(config))return refuse('config/public-build.json bir nesne olmalı.');
  const result:Record<string,string>={};
  for(const [name,value] of Object.entries(config)){
    if(!/^VITE_[A-Z0-9_]+$/.test(name)||name.startsWith('VITE_RELEASE_')||/KEY|SECRET|TOKEN|PASSWORD|PRIVATE/.test(name))return refuse(`config/public-build.json içinde izin verilmeyen ad: ${name}`);
    if(typeof value!=='string'||contentProblem(name,Buffer.from(value)))return refuse(`config/public-build.json içinde uygunsuz değer: ${name}`);
    if(value&&(/URL|RPC|ENDPOINT/.test(name)||/[/\\?#@]/.test(value))&&!publicAddress(value))return refuse(`config/public-build.json içindeki adres yalnız https://alan-adı olabilir, anahtar içerebilecek yol ya da sorgu olamaz: ${name}`);
    result[name]=value;
  }
  const missing=[...new Set([...source.matchAll(/\benv(?:\?\.|\.|\[['"])(VITE_[A-Z0-9_]+)/g)].map(match=>match[1]))].filter(name=>!name.startsWith('VITE_RELEASE_')&&!(name in result));
  if(missing.length)return refuse(`config/public-build.json içinde eksik: ${missing.join(', ')}`);
  return result;
}

type LockEntry={version?:string;integrity?:string;optional?:boolean;link?:boolean};
export function dependencyDrift(lock:{packages?:Record<string,LockEntry>},installed:{packages?:Record<string,LockEntry>}):string[]{
  const wanted=lock.packages??{},present=installed.packages??{};
  return [...new Set([...Object.keys(wanted),...Object.keys(present)])].filter(name=>{
    if(!name)return false;const a=wanted[name],b=present[name];
    // Optional entries are often builds for another operating system.
    if(!b)return !a.optional;return !a||a.version!==b.version||a.integrity!==b.integrity;
  }).sort();
}

export type PackageFile={path:string;data:Uint8Array};
function header(path:string,size:number,mtime:number):Buffer{
  let name=path,prefix='';
  if(Buffer.byteLength(name)>100){
    const cut=[...path.matchAll(/\//g)].map(match=>match.index).find(index=>Buffer.byteLength(path.slice(index+1))<=100&&Buffer.byteLength(path.slice(0,index))<=155);
    if(cut===undefined)return refuse(`Too long for the archive: ${path}`);prefix=path.slice(0,cut);name=path.slice(cut+1);
  }
  const block=Buffer.alloc(512),octal=(value:number,length:number)=>value.toString(8).padStart(length-1,'0')+'\0';
  block.write(name,0);block.write(octal(0o644,8),100);block.write(octal(0,8),108);block.write(octal(0,8),116);block.write(octal(size,12),124);block.write(octal(mtime,12),136);
  block.write(' '.repeat(8),148);block.write('0',156);block.write('ustar\0'+'00',257);block.write('root',265);block.write('root',297);block.write(prefix,345);
  block.write(block.reduce((sum,byte)=>sum+byte,0).toString(8).padStart(6,'0')+'\0 ',148);return block;
}
/** Plain files only, sorted, one timestamp: the same commit and build give the same bytes. */
export function createPackage(files:PackageFile[],when:Date):Buffer{
  const parts:Buffer[]=[],mtime=Math.floor(when.getTime()/1000);let previous='';
  for(const file of [...files].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)){
    if(file.path===previous)return refuse(`Listed twice: ${file.path}`);previous=file.path;
    parts.push(header(file.path,file.data.byteLength,mtime),Buffer.from(file.data),Buffer.alloc((512-file.data.byteLength%512)%512));
  }
  return gzipSync(Buffer.concat([...parts,Buffer.alloc(1024)]),{level:9});
}

export const releaseName=(builtAt:Date,commit:string)=>`${builtAt.toISOString().slice(0,19).replaceAll(/[-:]/g,'').replace('T','-')}-${commit.slice(0,7)}`;

export type RemoteStep={title:string;program:string;args:string[]};
export function remoteSteps(input:{platform:NodeJS.Platform;host:string;user:string;release:string;commit:string;sha256:string;installerSha256:string;token:string}):RemoteStep[]{
  const {host,user,release,commit,sha256,installerSha256,token}=input;
  // ssh joins its arguments into one remote command line, so nothing unchecked may reach it.
  if(!HOST.test(host)||!USER.test(user)||!RELEASE.test(release)||!COMMIT.test(commit)||!SHA256.test(sha256)||!SHA256.test(installerSha256)||!TOKEN.test(token)||!release.endsWith('-'+commit.slice(0,7)))return refuse('Sunucu adımları için geçersiz değer.');
  const [ssh,scp]=input.platform==='win32'?['ssh','scp'].map(name=>`C:\\Windows\\System32\\OpenSSH\\${name}.exe`):['ssh','scp'];
  const options=['BatchMode=yes','StrictHostKeyChecking=yes','ConnectTimeout=15','ServerAliveInterval=15','ServerAliveCountMax=8'].flatMap(option=>['-o',option]);
  const target=`${user}@${host}`,folder=`/var/tmp/carpan-release-${release}-${token}`,installer=`${folder}/activate-release.sh`;
  return [
    {title:'Özel yükleme klasörü aç',program:ssh,args:[...options,target,`mkdir -m 700 ${folder}`]},
    {title:'Paketi ve kurulum betiğini gönder',program:scp,args:[...options,'package.tar.gz','activate-release.sh',`${target}:${folder}/`]},
    {title:'Kur, yedekle, geçiş yap, sağlığı denetle',program:ssh,args:[...options,target,`echo '${installerSha256}  ${installer}' | sha256sum -c --status || { echo 'REFUSED: SHA-256 of the uploaded installer does not match'; exit 10; }; exec bash ${installer} ${release} ${commit} ${sha256}`]},
  ];
}

/** Exit codes are set by deploy/activate-release.sh. */
export function activationResult(code:number|null):{ok:boolean;message:string}{
  if(code===0)return {ok:true,message:'Yayın tamamlandı: sağlık ve sürüm doğrulandı.'};
  if(code===10)return {ok:false,message:'Yayın durduruldu; canlı sürüm değişmedi.'};
  if(code===20)return {ok:false,message:'Yeni sürüm sağlıklı açılmadı; önceki sürüme dönüldü ve sağlığı doğrulandı.'};
  if(code===30)return {ok:false,message:'GERİ DÖNÜŞ BAŞARISIZ: site kapalı olabilir. Sunucuda hemen elle bakılmalı (docs/release.md).'};
  return {ok:false,message:'Bağlantı koptu ya da beklenmedik çıkış oldu; sonuç bilinmiyor. Sunucudaki yayın günlüğüne ve /health yanıtına bak, yeniden denemeden önce sonucu doğrula.'};
}
