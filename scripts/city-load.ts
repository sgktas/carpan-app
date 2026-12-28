/** Proves the city under load: 1,000 people watching (100 questions a second) must not slow the Terminal down.
 *  bun scripts/city-load.ts [--seconds 30]
 * It makes its own 24-hour record in a temporary folder and starts the real routes in a process of their own on 127.0.0.1.
 * There is no way to name another address: this never runs against the live server. */
import {Database} from 'bun:sqlite';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const HOST='127.0.0.1',HOUR=7200,/** Two blocks a second, as on Arc. */STEP=.5,SPACE=100_000,FIRST=40_000_000;
const argument=(name:string)=>{const at=process.argv.indexOf(name);return at<0?null:process.argv[at+1];};

/* ---------- The server ---------- */
async function serve(folder:string){
  const [{default:express},{initArcMovements},{initMethodNames},{openRecordReader},{createArcRecordRoutes},{createPublicLiveGuard,createRecordGuard},{createCityRoutes},{createProductUsage},{initProjectAddresses}]=await Promise.all([import('express'),import('../server/arcMovements'),import('../server/arcMethodNames'),import('../server/arcRecord'),import('../server/arcRecordRoutes'),import('../server/arcWalletRateLimit'),import('../server/cityRoutes'),import('../server/productUsage'),import('../server/projectAddresses')]);
  const file=join(folder,'record.sqlite'),db=new Database(join(folder,'main.sqlite'),{create:true});db.exec('PRAGMA journal_mode=WAL');
  db.run('CREATE TABLE users(id TEXT PRIMARY KEY,is_demo INTEGER,merged_into TEXT)');db.run('CREATE TABLE projects(id TEXT,name TEXT,official_domain TEXT,status TEXT,is_demo INTEGER)');initProjectAddresses(db);initArcMovements(db);initMethodNames(db);
  let made=0,longest=0;
  const city=createCityRoutes(db,{file,read:path=>{const reader=openRecordReader(path);return reader&&{...reader,recent:(...args)=>{made++;const start=performance.now(),rows=reader.recent(...args);longest=Math.max(longest,performance.now()-start);return rows;}};}});
  const app=express();app.set('trust proxy',1);app.use(createProductUsage(db).middleware);app.use(createPublicLiveGuard());app.use(createRecordGuard());
  app.use('/arc/city',city.router);app.use('/arc/transactions',createArcRecordRoutes(db,{file,userOf:()=>null,rpc:async()=>[]}));
  app.get('/made',(_request,response)=>{response.json({made,longest});});
  const start=performance.now(),counted=await city.refresh(),took=performance.now()-start;
  const server=app.listen(0,HOST,()=>{process.send!({port:(server.address() as {port:number}).port,counted,took});});
}

/* ---------- The record: real transactions, repeated until the day is full ---------- */
async function fill(folder:string){
  const [{openRecord},{default:live}]=await Promise.all([import('../server/arcRecord'),import('../server/fixtures/arc-live-20261222.json')]);
  const real=(live as unknown as {transactions:(import('../src/chain-explorer').LiveTx)[]}).transactions.filter(tx=>tx.ok!==null),file=join(folder,'record.sqlite'),store=openRecord(file);
  let used=0;const zero='0x'+'0'.repeat(40);
  const block=(number:number,at:number)=>({number,at,txs:Array.from({length:[0,1,2,1,3,2,1,5][number%8]},()=>{const tx=real[used++%real.length];return {hash:`0x${used.toString(16).padStart(64,'0')}`,from:tx.from||zero,to:tx.to,created:tx.created,ok:tx.ok,selector:tx.selector,value:tx.value,gasUsed:tx.gasUsed||'1',gasLimit:tx.gasLimit||'1',gasPrice:tx.gasPrice||'1',nonce:used,movements:tx.movements||[]};})});
  const last=FIRST+24*HOUR-1,now=Math.floor(Date.now()/1000),timeOf=(number:number)=>Math.floor(now-(last-number)*STEP);
  // The newest hour is written like the indexer writes it, the 23 before it are copies of it.
  for(let number=last-HOUR+1;number<=last;number++)store.add(block(number,timeOf(number)),{});
  const db=new Database(file);
  db.transaction(()=>{for(let k=1;k<24;k++){
    const back=k*HOUR,ids=back*SPACE;db.run('INSERT INTO blocks SELECT number-?1,at-?2,0 FROM blocks WHERE number>?3',[back,back*STEP,last-HOUR]);
    db.run('INSERT INTO tx SELECT id-?1,ok,kind,coins,usdc,eurc,btc,sel FROM tx WHERE id>?2',[ids,(last-HOUR+1)*SPACE-1]);db.run('INSERT INTO detail SELECT id-?1,hash,sender,target,created,value,gas_used,gas_limit,gas_price,nonce,moves FROM detail WHERE id>?2',[ids,(last-HOUR+1)*SPACE-1]);
    db.run('INSERT INTO marks SELECT who,role,id-?1 FROM marks WHERE id>?2',[ids,(last-HOUR+1)*SPACE-1]);
    // One unbroken run: without this the day would begin where the writing did.
  }db.run('UPDATE blocks SET starts=0');})();
  const {n}=db.query('SELECT count(*) AS n FROM tx').get() as {n:number};db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close();
  let next=last+1;/** Keeps writing while the questions come, as the indexer does. */
  const writer=setInterval(()=>{const due=last+Math.floor((Date.now()/1000-now)/STEP);while(next<=due){store.add(block(next,Math.floor(now+(next-last)*STEP)),{});next++;}},250);
  return {transactions:n,size:statSync(file).size,stop(){clearInterval(writer);store.close();}};
}

/* ---------- The visitors ---------- */
const at=(list:number[],part:number)=>[...list].sort((a,b)=>a-b)[Math.min(list.length-1,Math.floor(list.length*part))]??NaN;
let visitor=0;
/** Asks at a steady rate, whether or not the answers keep up. */
async function ask(base:string,rate:number,seconds:number,path:(k:number)=>string){
  const times:number[]=[],errors:string[]=[],open:Promise<void>[]=[],start=performance.now();
  for(let k=0;k<rate*seconds;k++){
    const due=start+k*1000/rate,wait=due-performance.now();if(wait>0)await Bun.sleep(wait);
    // Everyone has an address of their own; otherwise the limit for one address would answer.
    const who=visitor++%1000,from=`10.${path===terminal?1:0}.${who>>8}.${who&255}`;
    open.push(fetch(base+path(k),{headers:{'x-forwarded-for':from},signal:AbortSignal.timeout(10_000)}).then(async reply=>{const text=await reply.text();if(reply.status!==200||!text.startsWith('{'))throw Error(`${reply.status}`);times.push(performance.now()-due);}).catch(error=>{errors.push(String(error));}));
  }
  await Promise.all(open);return {times,errors};
}
/** The questions of the Terminal; the changing amount keeps an earlier answer from being given again. */
const terminal=(k:number)=>`/arc/transactions?${['',`token=usdc&min=${100+k}`,'result=failed',`token=usdc&min=${10_000+k}`,`token=eurc&min=${1+k}`][k%5]}`;

async function main(){
  const seconds=Number(argument('--seconds')??30);if(!(seconds>=5&&seconds<=300))throw Error('Between 5 and 300 seconds.');
  const folder=mkdtempSync(join(tmpdir(),'carpan-city-load-'));let child:ReturnType<typeof Bun.spawn>|null=null,record:Awaited<ReturnType<typeof fill>>|null=null;
  try{
    record=await fill(folder);console.log(`record: ${record.transactions.toLocaleString('en')} transactions in 24 hours, ${(record.size/1e6).toFixed(0)} MB`);
    const ready=Promise.withResolvers<{port:number;counted:boolean;took:number}>();
    // Its folder is the temporary one, so that no settings file of the project is read.
    child=Bun.spawn([process.execPath,import.meta.path,'--serve',folder],{cwd:folder,env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP},stdout:'inherit',stderr:'inherit',ipc:message=>ready.resolve(message),onExit:()=>ready.reject(Error('The server stopped.'))});
    const {port,counted,took}=await ready.promise,base=`http://${HOST}:${port}`;if(!counted)throw Error('The day is not whole: the buildings were not counted.');console.log(`buildings of the day: counted in ${took.toFixed(0)} ms`);
    const made=async()=>await (await fetch(`${base}/made`)).json() as {made:number;longest:number};
    await ask(base,5,3,terminal);const alone=await ask(base,5,seconds,terminal);
    const before=await made(),[city,beside]=await Promise.all([ask(base,100,seconds,()=>'/arc/city'),ask(base,5,seconds,terminal)]),after=await made();
    const quiet=at(alone.times,.95),busy=at(beside.times,.95),summaries=after.made-before.made,errors=[...alone.errors,...city.errors,...beside.errors];
    const size=(await (await fetch(`${base}/arc/city`,{headers:{'x-forwarded-for':'10.9.9.9'}})).arrayBuffer()).byteLength;
    console.log(`city: ${city.times.length} answers, half within ${at(city.times,.5).toFixed(1)} ms, 95% within ${at(city.times,.95).toFixed(1)} ms, ${(size/1000).toFixed(0)} kB each before compression`);
    console.log(`summaries made: ${summaries} in ${seconds} s, the slowest reading ${after.longest.toFixed(1)} ms`);
    console.log(`Terminal: 95% within ${quiet.toFixed(1)} ms alone, ${busy.toFixed(1)} ms beside the city (${beside.times.length} answers); half ${at(alone.times,.5).toFixed(1)} and ${at(beside.times,.5).toFixed(1)} ms`);
    console.log(`errors: ${errors.length}${errors.length?` (${[...new Set(errors)].slice(0,3).join('; ')})`:''}`);
    const checks:[string,boolean][]=[['no errors',!errors.length],['one summary in five seconds',summaries<=Math.ceil(seconds/5)+1],['the Terminal is not slowed down',busy<=Math.max(quiet*1.5,quiet+20)]];
    for(const [name,ok] of checks)console.log(`${ok?'ok  ':'FAIL'} ${name}`);if(!checks.every(([,ok])=>ok))process.exitCode=1;
  }finally{
    record?.stop();if(child){child.kill();await child.exited;}rmSync(folder,{recursive:true,force:true,maxRetries:10,retryDelay:200});
  }
}
const folder=argument('--serve');if(folder)await serve(folder);else await main();
