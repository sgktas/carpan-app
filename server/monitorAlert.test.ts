import {expect,test} from 'bun:test';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {notifyOperations} from '../deploy/operations-alert';
import {createOperationsReport,offsiteStatus,publishOperationsStatus,type MonitorFacts} from '../deploy/monitor';

const env={OPERATIONS_ALERT_EMAIL:'owner@example.org',RESEND_API_KEY:'fixture-key',RESEND_FROM_EMAIL:'Carpan <login@example.org>'},start=Date.parse('2026-12-22T10:00:00.000Z');
async function isolated(action:(folder:string)=>Promise<void>){const folder=mkdtempSync(join(tmpdir(),'carpan-alert-')),target=resolve(folder);if(!target.startsWith(resolve(tmpdir())+sep))throw new Error('Unsafe test cleanup');try{await action(folder);}finally{rmSync(target,{recursive:true,force:true});}}
const report=(...issues:string[])=>({ok:issues.length===0,issues});
function mailbox(answer:()=>Response|Promise<Response>=()=>new Response('{}')){const sent:{url:string;headers:Record<string,string>;body:{from:string;to:string[];subject:string;text:string}}[]=[];return {sent,fetch:(async(url:string,init:RequestInit)=>{sent.push({url,headers:init.headers as Record<string,string>,body:JSON.parse(String(init.body))});return answer();}) as unknown as typeof fetch};}

test('sends one email for each state change and none while the state stays the same',()=>isolated(async root=>{
  const mail=mailbox(),notify=(...issues:string[])=>notifyOperations(root,report(...issues),env,mail.fetch);
  expect(await notify()).toBe('unchanged');expect(mail.sent).toHaveLength(0);
  expect(await notify('api_unhealthy')).toBe('sent');expect(await notify('api_unhealthy')).toBe('unchanged');expect(mail.sent).toHaveLength(1);
  expect(await notify('disk_space_low','api_unhealthy')).toBe('sent');expect(await notify('api_unhealthy','disk_space_low')).toBe('unchanged');
  expect(await notify()).toBe('sent');expect(await notify()).toBe('unchanged');expect(await notify('api_unhealthy')).toBe('sent');expect(mail.sent).toHaveLength(4);
  expect(mail.sent[0].url).toBe('https://api.resend.com/emails');expect(mail.sent[0].body).toMatchObject({from:env.RESEND_FROM_EMAIL,to:['owner@example.org']});expect(mail.sent[0].body.text).toContain('API yanıt vermiyor');
  expect(mail.sent[2].body.subject).toContain('düzeldi');expect(new Set(mail.sent.map(item=>item.headers['Idempotency-Key'])).size).toBe(4);
}));

test('a first run that is already unhealthy reports it at once',()=>isolated(async root=>{const mail=mailbox();expect(await notifyOperations(root,report('backup_stale'),env,mail.fetch)).toBe('sent');}));

test('a failed send is retried with the same content and is recorded only after success',()=>isolated(async root=>{
  let attempt=0;const mail=mailbox(()=>{attempt++;if(attempt===1)throw new Error('network fixture-key');return new Response('{}',{status:attempt===2?500:200});});
  for(const expected of ['failed','failed','sent','unchanged'] as const)expect(await notifyOperations(root,report('api_unhealthy'),env,mail.fetch)).toBe(expected);
  expect(mail.sent).toHaveLength(3);expect(new Set(mail.sent.map(item=>item.headers['Idempotency-Key']+JSON.stringify(item.body))).size).toBe(1);
}));

test('a problem that ends before its email was sent needs no email',()=>isolated(async root=>{
  const mail=mailbox(()=>new Response('',{status:500}));await notifyOperations(root,report(),env,mail.fetch);await notifyOperations(root,report('api_unhealthy'),env,mail.fetch);
  expect(await notifyOperations(root,report(),env,mail.fetch)).toBe('unchanged');expect(mail.sent).toHaveLength(1);
}));

test('missing settings skip the email, and a damaged or unwritable state never breaks monitoring',()=>isolated(async root=>{
  const mail=mailbox();for(const name of Object.keys(env))expect(await notifyOperations(root,report('api_unhealthy'),{...env,[name]:' '},mail.fetch)).toBe('not_configured');
  expect(await notifyOperations(root,report('api_unhealthy'),{...env,OPERATIONS_ALERT_EMAIL:'not an address'},mail.fetch)).toBe('not_configured');expect(mail.sent).toHaveLength(0);
  writeFileSync(join(root,'operations-alert.json'),'{broken');expect(await notifyOperations(root,report('api_unhealthy'),env,mail.fetch)).toBe('sent');
  const blocked=join(root,'blocked');mkdirSync(join(blocked,'operations-alert.json','x'),{recursive:true});expect(await notifyOperations(blocked,report('api_unhealthy'),env,mail.fetch)).toBe('failed');
}));

test('neither the email nor the state file holds secrets, paths or unknown text',()=>isolated(async root=>{
  const mail=mailbox();await notifyOperations(root,{...report('api_unhealthy','/opt/private secret'),lag:77.5,database:'row'} as never,env,mail.fetch);
  const body=JSON.stringify(mail.sent[0].body),state=readFileSync(join(root,'operations-alert.json'),'utf8');
  for(const text of [body,state])for(const hidden of ['fixture-key','/opt/private','secret','database','77.5',root])expect(text).not.toContain(hidden);expect(body).toContain('Bilinmeyen sorun');expect(state).not.toContain('owner@example.org');
}));

const timeout=()=>{throw new Error('timeout');};
test('a delivered email whose answer was lost is corrected when the state flaps back, in both directions',()=>isolated(async root=>{
  let lost=false;const mail=mailbox(()=>lost?timeout():new Response('{}')),notify=(...issues:string[])=>notifyOperations(root,report(...issues),env,mail.fetch);
  expect(await notify('api_unhealthy')).toBe('sent');lost=true;expect(await notify()).toBe('failed');lost=false;
  expect(await notify('api_unhealthy')).toBe('sent');expect(mail.sent.at(-1)!.body.text).toContain('sorun var:\n\n- API yanıt vermiyor');
  for(let run=0;run<3;run++)expect(await notify('api_unhealthy')).toBe('unchanged');expect(mail.sent).toHaveLength(3);
  expect(await notify()).toBe('sent');lost=true;expect(await notify('api_unhealthy')).toBe('failed');lost=false;
  expect(await notify()).toBe('sent');expect(mail.sent.at(-1)!.body).toMatchObject({subject:'Carpan: sorunlar düzeldi'});expect(mail.sent.at(-1)!.body.text).toContain('API yanıt vermiyor');
  expect(await notify()).toBe('unchanged');expect(mail.sent).toHaveLength(6);expect(new Set(mail.sent.map(item=>item.headers['Idempotency-Key'])).size).toBe(6);
}));

test('a stable state after a lost answer repeats one email under one key, then stays silent',()=>isolated(async root=>{
  let attempt=0;const mail=mailbox(()=>++attempt<3?timeout():new Response('{}')),notify=()=>notifyOperations(root,report('api_unhealthy'),env,mail.fetch);
  for(const expected of ['failed','failed','sent','unchanged','unchanged'] as const)expect(await notify()).toBe(expected);
  expect(mail.sent).toHaveLength(3);expect(new Set(mail.sent.map(item=>item.headers['Idempotency-Key']+JSON.stringify(item.body))).size).toBe(1);
}));

test('a refusal after a lost answer does not make the lost email certain again',()=>isolated(async root=>{
  const answers:(()=>Response)[]=[timeout,()=>new Response('',{status:500}),()=>new Response('{}')],mail=mailbox(()=>answers.shift()!()),notify=(...issues:string[])=>notifyOperations(root,report(...issues),env,mail.fetch);
  expect(await notify('api_unhealthy')).toBe('failed');expect(await notify('disk_space_low')).toBe('failed');expect(await notify()).toBe('sent');
  expect(mail.sent.at(-1)!.body.text).toContain('API yanıt vermiyor');expect(await notify()).toBe('unchanged');expect(mail.sent).toHaveLength(3);
}));

test('a gateway timeout is a lost answer, not a refusal',()=>isolated(async root=>{
  let status=504;const mail=mailbox(()=>new Response('',{status}));expect(await notifyOperations(root,report('api_unhealthy'),env,mail.fetch)).toBe('failed');status=200;
  expect(await notifyOperations(root,report(),env,mail.fetch)).toBe('sent');
}));

test('the pending state is on disk before the provider is called',()=>isolated(async root=>{
  let seen='';const mail=mailbox(()=>{seen=readFileSync(join(root,'operations-alert.json'),'utf8');return new Response('{}');});await notifyOperations(root,report('api_unhealthy'),env,mail.fetch);expect(seen).toContain('api_unhealthy');
}));

test('a database or disk read failure keeps the measured API problem and carries unreadable problems forward',()=>isolated(async root=>{
  const mail=mailbox(),facts:MonitorFacts={apiHealthy:false,head:10,processed:10,observedAt:new Date(start).toISOString(),backupAt:start,restoreAt:start,diskFreeRatio:.1};
  const broken=(apiHealthy:boolean)=>createOperationsReport(()=>{throw new Error('/opt/private locked');},start,'not_configured',apiHealthy),notify=(value:{ok:boolean;issues:string[]})=>notifyOperations(root,value,env,mail.fetch),text=()=>mail.sent.at(-1)!.body.text;
  expect(broken(false).issues).toEqual(['api_unhealthy','monitor_read_failed']);expect(broken(true).issues).toEqual(['monitor_read_failed']);
  expect(await notify(createOperationsReport(()=>facts,start))).toBe('sent');
  expect(await notify(broken(false))).toBe('sent');expect(text()).not.toContain('Düzelenler');expect(text()).toContain('API yanıt vermiyor');expect(text()).toMatch(/şu an ölçülemiyor:\n\n- Sunucuda boş disk/);
  expect(await notify(broken(false))).toBe('unchanged');
  // The API is measured apart from the database, so its recovery is still reported.
  expect(await notify(broken(true))).toBe('sent');expect(text()).toMatch(/Düzelenler:\n\n- API yanıt vermiyor[^\n]*\n\nDurum/);expect(text()).toMatch(/ölçülemiyor:\n\n- Sunucuda boş disk/);
  expect(await notify(createOperationsReport(()=>({...facts,apiHealthy:true}),start))).toBe('sent');expect(text()).toMatch(/sorun var:\n\n- Sunucuda boş disk[^\n]*\n\nDüzelenler:\n\n- İzleme betiği/);
  expect(await notify(createOperationsReport(()=>({...facts,apiHealthy:true,diskFreeRatio:.5}),start))).toBe('sent');expect(text()).toMatch(/düzeldi:\n\n- Sunucuda boş disk/);expect(mail.sent).toHaveLength(5);
}));

test('the report shows the off-site backup and turns only a real problem into an issue',()=>isolated(async root=>{
  const facts:MonitorFacts={apiHealthy:true,head:10,processed:10,observedAt:new Date(start).toISOString(),backupAt:start,restoreAt:start,diskFreeRatio:.5},configured={OFFSITE_BACKUP_PUBLIC_KEY:'x'};
  const marker=(value:unknown)=>writeFileSync(join(root,'offsite-backup.json'),JSON.stringify(value)),state=()=>offsiteStatus(root,configured,start);
  expect(offsiteStatus(root,{},start)).toBe('not_configured');expect(state()).toBe('missing');
  marker({ok:true,snapshotAt:new Date(start-3_600_000).toISOString(),checkedAt:new Date(start-1000).toISOString()});expect(state()).toBe('ok');
  marker({ok:true,snapshotAt:new Date(start-40*3_600_000).toISOString(),checkedAt:new Date(start-1000).toISOString()});expect(state()).toBe('stale');
  marker({ok:false,error:'upload_failed',snapshotAt:new Date(start-3_600_000).toISOString(),checkedAt:new Date(start-1000).toISOString()});expect(state()).toBe('failed');
  expect(createOperationsReport(()=>facts,start)).toMatchObject({ok:true,offsiteBackup:'not_configured'});expect(createOperationsReport(()=>facts,start,'ok')).toMatchObject({ok:true,offsiteBackup:'ok'});
  for(const bad of ['stale','failed','missing'] as const)expect(createOperationsReport(()=>facts,start,bad)).toMatchObject({ok:false,issues:['offsite_backup_'+bad],offsiteBackup:bad});
  expect(createOperationsReport(()=>{throw new Error('x');},start,'failed')).toMatchObject({issues:['monitor_read_failed','offsite_backup_failed']});
  publishOperationsStatus(root,createOperationsReport(()=>facts,start,'stale'));expect(JSON.parse(readFileSync(join(root,'operations-status.json'),'utf8')).offsiteBackup).toBe('stale');expect(existsSync(join(root,'operations-status.json.tmp'))).toBe(false);
}));
