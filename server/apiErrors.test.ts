import {afterAll,afterEach,beforeAll,beforeEach,expect,spyOn,test} from 'bun:test';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
const folder=mkdtempSync(join(tmpdir(),'carpan-api-errors-')),key='SeCrEtKeY123',rpc=`https://rpc.example/v2/${key}`,escrow='0x'+'e'.repeat(40);
process.env.REFBRIDGE_DB_PATH=join(folder,'test.db');process.env.REFVOX_AUTH_MODE='live';process.env.NODE_ENV='development';
process.env.X_CLIENT_ID='';process.env.X_CLIENT_SECRET='';process.env.VITE_APP_URL='http://127.0.0.1:5173';
process.env.VITE_ESCROW_ADDRESS=escrow;process.env.VITE_ARC_RPC=rpc;process.env.RPC_PROXY_BASE_URL='';process.env.ADMIN_USER_IDS='boss';
const {app}=await import('./index'),{db}=await import('./sqliteDb'),{createSession}=await import('./auth'),{apiErrorHandler}=await import('./safeLog');
const {TRUSTED_PROJECT_PROOF_METHODS}=await import('./project-validation');
const {t}=await import('../src/i18n/index');
const originalFetch=globalThis.fetch,json={'content-type':'application/json'};
let server:ReturnType<typeof app.listen>,base:string,logged:ReturnType<typeof spyOn>;
const log=()=>logged.mock.calls.map((call:unknown[])=>call.map(value=>value instanceof Error?`${value.stack}${value.message}`:String(value)).join(' ')).join('\n');
const listen=async(target:express.Express)=>{const listening=target.listen(0,'127.0.0.1');await new Promise<void>(resolve=>listening.once('listening',resolve));return {listening,url:`http://127.0.0.1:${(listening.address() as {port:number}).port}`};};
beforeAll(async()=>{
 (TRUSTED_PROJECT_PROOF_METHODS as Set<string>).add('test_proof');const now=new Date().toISOString();
 db.run("INSERT INTO users(id,x_id,x_handle,x_display_name,wallet_address,created_at) VALUES('boss','errors:boss','boss','Boss',?,?)",['0x'+'1'.repeat(40),now]);
 db.run("INSERT INTO projects(id,submitted_by,name,official_domain,referral_link_pattern,valid_participation_condition,validation_method,status,created_at) VALUES('p1','boss','P','p.example','https://p.example/{code}','x','test_proof','approved',?)",[now]);
 for(const id of ['pay_order','refund_order'])db.run("INSERT INTO orders(id,project_id,buyer_id,package_size,price_per_referral,platform_fee_bps,total_cost,status,onchain_confirmed,payer_address,created_at) VALUES(?,'p1','boss',10,1000000,500,10000000,'active',1,?,?)",[id,'0x'+'2'.repeat(40),now]);
 db.run("INSERT INTO participations(id,reservation_id,participant_id,referrer_id,project_id,referral_link_id,participation_type,order_id,status,created_at) VALUES('part1','r','boss','boss','p1','l','paid','pay_order','verified',?)",[now]);
 ({listening:server,url:base}=await listen(app));
});
beforeEach(()=>{logged=spyOn(console,'error').mockImplementation(()=>{});});
afterEach(()=>{logged.mockRestore();globalThis.fetch=originalFetch;});
afterAll(async()=>{(TRUSTED_PROJECT_PROOF_METHODS as Set<string>).delete('test_proof');delete process.env.ADMIN_USER_IDS;await new Promise<void>(resolve=>server.close(()=>resolve()));db.close();rmSync(folder,{recursive:true,force:true});});

test('an unexpected route error is answered in JSON and logged without the RPC key',async()=>{
 const query=spyOn(db,'query').mockImplementation(()=>{throw Object.assign(new Error(`HTTP request failed. URL: ${rpc}`),{status:429,cause:new Error(rpc)});});
 let response:Response;try{response=await fetch(base+'/discover/projects');}finally{query.mockRestore();}
 // The status of an upstream error is not the status of this answer.
 expect(response.status).toBe(500);expect(response.headers.get('content-type')).toContain('application/json');expect(response.headers.get('cache-control')).toBe('private, no-store');
 const body=await response.json() as {error:string};expect(body).toEqual({error:'Beklenmeyen bir sunucu hatası oluştu. Biraz sonra yeniden dene.'});expect(t(body.error)).not.toBe(body.error);
 expect(log()).toContain('rpc.example');expect(log()).toContain('GET /discover/projects');expect(log()).not.toContain(key);
});

test('malformed, oversized and undecodable requests keep their 4xx status without filling the log',async()=>{
 const post=(body:string)=>fetch(base+'/auth/logout',{method:'POST',headers:json,body});
 for(const [response,status] of [[await post('{"a":'),400],[await post(JSON.stringify({a:'x'.repeat(1_100_000)})),413],[await fetch(base+'/discover/projects/%zz'),400]] as const){
  expect(response.status).toBe(status);const {error}=await response.json() as {error:string};expect(t(error)).not.toBe(error);
 }
 expect(log()).toBe('');
});

test('a reply that has already started is cut off without printing the raw error',async()=>{
 const partial=express();partial.get('/partial',(_req,res)=>{res.write('partial');throw new Error('stream '+rpc);});partial.use(apiErrorHandler);
 const {listening,url}=await listen(partial);
 try{const text=await fetch(url+'/partial').then(response=>response.text()).catch(()=>'cut');expect(text).not.toContain(key);expect(text).toBe('cut');expect(log()).toContain('rpc.example');expect(log()).not.toContain(key);}
 finally{listening.closeAllConnections();await new Promise<void>(resolve=>listening.close(()=>resolve()));}
});

test('payment and refund steps never return the RPC address to the administrator',async()=>{
 const headers={...json,cookie:`refbridge_session=${createSession('boss','wallet')}`},txHash='0x'+'a'.repeat(64);
 const steps=[['/payments/prepare',{participationId:'part1'}],['/payments/confirm',{participationId:'part1',txHash}],['/orders/refund_order/refund/prepare',{amount:1000000}],['/orders/refund_order/refund/confirm',{amount:1000000,txHash}]] as const;
 const failures=[()=>{throw new Error(`fetch failed for ${rpc}`);},()=>Response.json({jsonrpc:'2.0',id:1,error:{message:`bad key at rpc.example/v2/${key}`}})];
 for(const fail of failures)for(const [path,body] of steps){
  globalThis.fetch=(async(input:string|URL|Request,init?:RequestInit)=>String(input).startsWith(base)?originalFetch(input,init):fail()) as typeof fetch;
  const response=await fetch(base+path,{method:'POST',headers,body:JSON.stringify(body)}),text=await response.text();
  expect(response.status).toBe(400);expect(text).not.toContain(key);expect(text).not.toContain('rpc.example');expect(JSON.parse(text)).toEqual({error:'Arc Testnet verisi okunamadı. Biraz sonra yeniden dene.'});
 }
 expect(log()).toContain('fetch failed for');
 // Our own explanations still reach the administrator.
 const response=await originalFetch(base+'/payments/prepare',{method:'POST',headers,body:JSON.stringify({participationId:'missing'})});expect(await response.json()).toEqual({error:'Katılım bulunamadı'});
});

for(const [event,trigger] of [['unhandledRejection','void Promise.reject(error)'],['uncaughtException','throw error']])test(`${event} still stops the running server with code 1, without the RPC key`,async()=>{
 const preload=join(folder,event+'.ts');
 writeFileSync(preload,`const error=new Error('late '+process.env.TEST_RPC_URL),print=console.log;globalThis.fetch=(async()=>{throw new Error('offline');}) as any;
console.log=(...values:unknown[])=>{print(...values);if(String(values[0]).includes('Server on port'))setTimeout(()=>{${trigger};},20);};`);
 const child=Bun.spawn([process.execPath,'--no-env-file','--preload',preload,join(import.meta.dir,'index.ts')],{cwd:folder,stdout:'pipe',stderr:'pipe',
  env:{...process.env,TEST_RPC_URL:rpc,REFBRIDGE_DB_PATH:join(folder,event+'.db'),REFVOX_AUTH_MODE:'demo',NODE_ENV:'development',PORT:String(20000+Math.floor(Math.random()*20000)),HOST:'127.0.0.1'}});
 const guard=setTimeout(()=>child.kill(),20_000),[out,err,code]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);clearTimeout(guard);
 expect(out).toContain('Server on port');expect(code).toBe(1);expect(err).toContain('rpc.example');expect(out+err).not.toContain(key);
},30_000);
