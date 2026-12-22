import {Database} from 'bun:sqlite';
import {describe,expect,test} from 'bun:test';
import {createHash,randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,truncateSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve,sep} from 'node:path';
import {checkBackupRestore,createConsistentBackup} from '../deploy/backup-tools';
import {generateBackupKeys,openBackup,sealBackup} from '../deploy/offsite-crypto';
import {runOffsiteBackup,type OffsiteClient} from '../deploy/offsite-backup';
import {offsiteStatus} from '../deploy/monitor';
import {runOffsiteRestore} from '../deploy/offsite-restore';

const webhookKey='3'.repeat(64),date=new Date('2026-12-22T00:30:00.000Z'),now=Date.parse('2026-12-22T01:30:00.000Z'),keys=generateBackupKeys(),suffix='.finance-webhooks.key';
const settings={OFFSITE_BACKUP_PUBLIC_KEY:keys.publicKey,OFFSITE_BACKUP_S3_ENDPOINT:'https://storage.example.org',OFFSITE_BACKUP_S3_BUCKET:'fixture-bucket',OFFSITE_BACKUP_S3_ACCESS_KEY_ID:'fixture-id',OFFSITE_BACKUP_S3_SECRET_ACCESS_KEY:'fixture-secret'};
async function isolated(action:(folder:string)=>void|Promise<void>){const folder=mkdtempSync(join(tmpdir(),'carpan-offsite-')),target=resolve(folder);if(!target.startsWith(resolve(tmpdir())+sep))throw new Error('Unsafe test cleanup');try{await action(folder);}finally{rmSync(target,{recursive:true,force:true});}}
function snapshot(root:string,options:{endpoint?:boolean;bytes?:number;at?:Date}={}){
  const file=join(root,`live-${randomBytes(4).toString('hex')}.sqlite`),db=new Database(file);
  try{db.exec('CREATE TABLE users(id TEXT,data BLOB);CREATE TABLE sessions(token TEXT);CREATE TABLE arc_indexer_state(chain_id INTEGER);CREATE TABLE finance_webhook_endpoints(id TEXT,key_id TEXT)');db.run('INSERT INTO users VALUES(?,?)',['private-customer',randomBytes(options.bytes??10)]);
    if(options.endpoint!==false)db.run('INSERT INTO finance_webhook_endpoints VALUES(?,?)',['endpoint',createHash('sha256').update(Buffer.from(webhookKey,'hex')).digest('hex').slice(0,16)]);}finally{db.close();}
  return createConsistentBackup(file,join(root,'backups'),options.at??date,options.endpoint===false?{webhookEncryptionKeyFile:''}:{webhookEncryptionKey:webhookKey});
}
function storage(overrides:Partial<OffsiteClient>={}){const objects=new Map<string,Buffer>();const client:OffsiteClient={write:async(key,file)=>{objects.set(key,Buffer.from(await file.arrayBuffer()));return file.size;},stat:async key=>{const item=objects.get(key);if(!item)throw new Error('missing');return {size:item.length};},...overrides};return {objects,client};}
const leftovers=(root:string)=>readdirSync(join(root,'backups')).filter(name=>name.startsWith('.'));

describe('backup encryption',()=>{
  test('a snapshot larger than one block restores byte for byte together with its webhook key',()=>isolated(root=>{
    const backup=snapshot(root,{bytes:3_500_000}),sealed=join(root,'sealed.enc'),result=sealBackup(backup,keys.publicKey,sealed);expect(result.bytes).toBe(statSync(sealed).size);
    const raw=readFileSync(sealed);for(const secret of ['private-customer','SQLite format 3',webhookKey,basename(backup)])expect(raw.includes(Buffer.from(secret))).toBe(false);expect(raw.includes(Buffer.from(webhookKey,'hex'))).toBe(false);
    const target=join(root,'restored'),restored=openBackup(sealed,keys.secretKey,target);expect(basename(restored)).toBe(basename(backup));expect(readFileSync(restored).equals(readFileSync(backup))).toBe(true);
    expect(readFileSync(restored+suffix,'utf8').trim()).toBe(webhookKey);expect(checkBackupRestore(restored,target).ok).toBe(true);expect(readdirSync(target).sort()).toEqual([basename(backup),basename(backup)+suffix].sort());
    expect(()=>openBackup(sealed,keys.secretKey,target)).toThrow('already');
  }));
  test('block borders are handled exactly',()=>isolated(root=>{
    mkdirSync(join(root,'edge'));const meta=(size:number)=>4+Buffer.byteLength(JSON.stringify({v:1,name:basename(file),databaseBytes:size,webhookKey:null}));const file=join(root,'edge','refbridge-2026-12-22T00-30-00-000Z.db');
    for(const size of [0,1,(1<<20)-meta(1<<20)-1,(1<<20)-meta(1<<20)+1,(1<<20)-meta(1<<20),(2<<20)-meta(2<<20)]){const data=randomBytes(size);writeFileSync(file,data);const sealed=join(root,`edge-${size}.enc`);sealBackup(file,keys.publicKey,sealed);expect(readFileSync(openBackup(sealed,keys.secretKey,join(root,`out-${size}`))).equals(data)).toBe(true);}
  }));
  test('each file has its own key, so equal snapshots give unrelated ciphertext',()=>isolated(root=>{
    const backup=snapshot(root);sealBackup(backup,keys.publicKey,join(root,'a'));sealBackup(backup,keys.publicKey,join(root,'b'));const a=readFileSync(join(root,'a')),b=readFileSync(join(root,'b'));expect(a.length).toBe(b.length);expect(a.subarray(64).equals(b.subarray(64))).toBe(false);
  }));
  test('a wrong or mistyped key and any change to the file are refused without leaving output',()=>isolated(root=>{
    const sealed=join(root,'sealed.enc');sealBackup(snapshot(root,{bytes:2_500_000}),keys.publicKey,sealed);const good=readFileSync(sealed),attempt=(data:Buffer,key=keys.secretKey)=>{const file=join(root,'changed.enc'),out=join(root,'out');writeFileSync(file,data);try{return openBackup(file,key,out);}finally{expect(existsSync(out)?readdirSync(out):[]).toEqual([]);}};
    expect(()=>attempt(good,generateBackupKeys().secretKey)).toThrow('key');for(const key of ['',keys.publicKey,keys.secretKey.slice(0,-1),keys.secretKey+'A'])expect(()=>attempt(good,key)).toThrow('key');
    const flip=(index:number)=>{const copy=Buffer.from(good);copy[index]^=1;return copy;},block=(1<<20)+16;
    for(const index of [0,8,9,12,16,40,64,64+block+5,good.length-1])expect(()=>attempt(flip(index))).toThrow();
    // Cut at a block border, a repeated block, swapped blocks, appended bytes.
    for(const data of [good.subarray(0,64+block),good.subarray(0,64+2*block),good.subarray(0,good.length-1),good.subarray(0,64),good.subarray(0,10),Buffer.concat([good.subarray(0,64+block),good.subarray(64,64+block),good.subarray(64+block)]),Buffer.concat([good.subarray(0,64),good.subarray(64+block,64+2*block),good.subarray(64,64+block),good.subarray(64+2*block)]),Buffer.concat([good,Buffer.from([0])])])expect(()=>attempt(Buffer.from(data))).toThrow();
  }));
  test('the server side accepts only a public key and never replaces a file',()=>isolated(root=>{
    const backup=snapshot(root),sealed=join(root,'x.enc');for(const key of ['',keys.secretKey,keys.publicKey+'A','carpan-backup-public-v1.'+'A'.repeat(43)])expect(()=>sealBackup(backup,key,sealed)).toThrow();expect(existsSync(sealed)).toBe(false);
    writeFileSync(sealed,'keep');expect(()=>sealBackup(backup,keys.publicKey,sealed)).toThrow();expect(readFileSync(sealed,'utf8')).toBe('keep');
  }));
});

describe('off-site upload',()=>{
  const run=(root:string,client:OffsiteClient,env:Record<string,string|undefined>=settings,at=now)=>runOffsiteBackup({root,backups:join(root,'backups'),env,client:()=>client,now:at});
  test('uploads the newest snapshot encrypted, verifies its size and reports it',()=>isolated(async root=>{
    snapshot(root,{at:new Date('2026-12-21T00:30:00.000Z')});const newest=snapshot(root),store=storage(),result=await run(root,store.client);
    expect(result).toMatchObject({state:'ok',object:`carpan/${basename(newest)}.enc`});expect([...store.objects.keys()]).toEqual([`carpan/${basename(newest)}.enc`]);expect(leftovers(root)).toEqual([]);
    const downloaded=join(root,'download.enc');writeFileSync(downloaded,[...store.objects.values()][0]);expect(checkBackupRestore(openBackup(downloaded,keys.secretKey,join(root,'restored')),root).ok).toBe(true);
    expect(offsiteStatus(root,settings,now)).toBe('ok');const marker=readFileSync(join(root,'offsite-backup.json'),'utf8');for(const hidden of ['fixture-secret','fixture-id',webhookKey,root])expect(marker+JSON.stringify(result)).not.toContain(hidden);
    let writes=0;expect(await run(root,{...store.client,write:async()=>{writes++;return 0;}})).toMatchObject({state:'ok'});expect(writes).toBe(0);
    store.objects.clear();expect(await run(root,store.client)).toMatchObject({state:'ok'});expect(store.objects.size).toBe(1);
  }));
  test('no settings means not configured: nothing is read, written or uploaded',()=>isolated(async root=>{
    const store=storage();expect(await run(root,store.client,{OFFSITE_BACKUP_PUBLIC_KEY:' ',OFFSITE_BACKUP_S3_REGION:'auto'})).toEqual({state:'not_configured'});expect(readdirSync(root)).toEqual([]);expect(offsiteStatus(root,{},now)).toBe('not_configured');
  }));
  test('partial or unsafe settings fail clearly and never fall back to a clear upload',()=>isolated(async root=>{
    snapshot(root);const store=storage();
    for(const change of [{OFFSITE_BACKUP_PUBLIC_KEY:''},{OFFSITE_BACKUP_PUBLIC_KEY:keys.secretKey},{OFFSITE_BACKUP_S3_BUCKET:''},{OFFSITE_BACKUP_S3_ENDPOINT:'http://storage.example.org'},{OFFSITE_BACKUP_S3_ENDPOINT:'https://a:b@storage.example.org'},{OFFSITE_BACKUP_S3_SECRET_ACCESS_KEY:''},{OFFSITE_BACKUP_S3_PREFIX:'../x'}])expect(await run(root,store.client,{...settings,...change})).toMatchObject({state:'failed',error:'configuration_invalid'});
    expect(store.objects.size).toBe(0);expect(offsiteStatus(root,settings,now)).toBe('failed');
  }));
  test('a failed upload, a wrong stored size, a missing or a broken snapshot is a failure that keeps the last good time',()=>isolated(async root=>{
    mkdirSync(join(root,'backups'));expect(await run(root,storage().client)).toMatchObject({state:'failed',error:'no_snapshot'});
    const first=snapshot(root,{at:new Date('2026-12-21T00:30:00.000Z')});await run(root,storage().client);snapshot(root);
    const denied=storage({write:async()=>{throw Object.assign(new Error('fixture-secret in url'),{code:'AccessDenied'});}});expect(await run(root,denied.client)).toMatchObject({state:'failed',error:'upload_failed',detail:'AccessDenied'});
    const marker=JSON.parse(readFileSync(join(root,'offsite-backup.json'),'utf8'));expect(marker).toMatchObject({ok:false,snapshotAt:'2026-12-21T00:30:00.000Z'});expect(JSON.stringify(marker)).not.toContain('fixture-secret');expect(basename(first)).toContain('2026-12-21');
    expect(await run(root,storage({stat:async()=>({size:1})}).client)).toMatchObject({state:'failed',error:'verification_failed'});expect(leftovers(root)).toEqual([]);
    const broken=snapshot(root,{at:new Date('2026-12-22T01:00:00.000Z')});truncateSync(broken,2000);const store=storage();expect(await run(root,store.client)).toMatchObject({state:'failed',error:'snapshot_invalid'});expect(store.objects.size).toBe(0);
  }));
});

describe('recovery program',()=>{
  test('makes a key pair, shows only the public half and opens a real backup',()=>isolated(root=>{
    const log:string[]=[],say=(line:string)=>{log.push(line);},keyFile=join(root,'backup.txt');runOffsiteRestore(['keygen','--out',keyFile],say);
    const secret=/^carpan-backup-secret-v1\.\S+$/m.exec(readFileSync(keyFile,'utf8'))![0],publicKey=/OFFSITE_BACKUP_PUBLIC_KEY=(\S+)/.exec(log.join('\n'))![1];expect(log.join('\n')).not.toContain(secret);expect(()=>runOffsiteRestore(['keygen','--out',keyFile],say)).toThrow('zaten');
    const backup=snapshot(root),sealed=join(root,'x.enc'),out=join(root,'out');sealBackup(backup,publicKey,sealed);runOffsiteRestore(['open','--in',sealed,'--key-file',keyFile,'--out',out],say);
    expect(readFileSync(join(out,basename(backup))).equals(readFileSync(backup))).toBe(true);expect(log.join('\n')).not.toContain(secret);expect(log.join('\n')).not.toContain(webhookKey);
  }));
  test('refuses unknown options and any output inside the public repository',()=>{
    const repository=resolve(import.meta.dir,'..');for(const argv of [[],['open'],['keygen','--out'],['open','--in','a','--out','b','--key','c'],['keygen','--out',join(repository,'x.txt')],['keygen','--out',join(repository,'..hidden')]])expect(()=>runOffsiteRestore(argv,()=>{})).toThrow();
    expect(existsSync(join(repository,'x.txt'))).toBe(false);expect(existsSync(join(repository,'..hidden'))).toBe(false);
  });
});
