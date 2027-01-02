import type {Database} from 'bun:sqlite';
import {Router,type NextFunction,type Request,type Response} from 'express';
import type {LiveTx} from '../src/chain-explorer';
import {BUILD_MS,DELAY_S,WINDOW_S,type CityAnswer,type CityAway,type CityFollowing,type CityGuest,type CityHome,type Counted} from '../src/city/contract';
import {methodNames} from './arcMethodNames';
import {openRecordReader,recordPath,type RecordReader} from './arcRecord';
import {crawler} from './arcWalletRateLimit';
import {cityAway,cityEvent,cityOwn} from './cityEvents';
import {nameFor,PROJECTS} from './cityNames';
import {createCityPlaces} from './cityPlaces';
import {safeError} from './safeLog';

const STALE_MS=600_000,REOPEN_MS=5000,DAY_MS=86_400_000,KEPT_DAYS=90,/** An address with more transactions than this in a day is a program; what came to it is not added up. */MOST_OWN=1000;
const dayOf=(at:number)=>new Date(at).toISOString().slice(0,10);
/** How often the city and the home page were opened on a day: two numbers, and nothing about who opened them. */
const OPENS={city:'city_opens',home:'city_home_opens'} as const,initOpens=(db:Database)=>{for(const table of Object.values(OPENS))db.run(`CREATE TABLE IF NOT EXISTS ${table}(day TEXT PRIMARY KEY,opens INTEGER NOT NULL)`);};
export function cityOpens(db:Database,days:number,now=Date.now()):{day:string;opens:number;home:number}[]{
  initOpens(db);const list=Array.from({length:days},(_,i)=>dayOf(now-(days-1-i)*DAY_MS)),known=(table:string)=>new Map((db.query(`SELECT day,opens FROM ${table} WHERE day>=?`).all(list[0]) as {day:string;opens:number}[]).map(row=>[row.day,row.opens])),city=known(OPENS.city),home=known(OPENS.home);
  return list.map(day=>({day,opens:city.get(day)||0,home:home.get(day)||0}));
}

type Options={/** All transactions of an address; asked only for the projects that the city knows by name, so that no address a reader searches for is told to anybody. */totalOf?(address:string):Promise<number|null>;/** The signed-in reader; asked only for the followed buildings and the house. */userOf?(req:Request):string|null;file?:string;clock?:()=>number;read?:(file:string)=>RecordReader|null};
/** The city page's only source: one summary for everybody, made at most once in five seconds however many people watch. */
export function createCityRoutes(db:Database,{totalOf,userOf=()=>null,file=recordPath(db.filename),clock=Date.now,read=openRecordReader}:Options={}):{router:Router;/** Chooses the buildings of a new day. */refresh():Promise<boolean>}{
  let reader:RecordReader|null=null,opened=-Infinity,summary:{made:number;/** Unix seconds of the newest block. */at:number|null;head:string;rest:string;/** The same minute, for the houses of the readers. */txs:LiveTx[];covered:Counted|null;/** Transactions of each address that was asked for. */counts:Map<string,number>}|null=null;
  const close=()=>{try{reader?.close();}catch{/* It is gone either way. */}reader=null;};
  const open=()=>{if(!reader&&clock()-opened>=REOPEN_MS){opened=clock();reader=read(file);}return reader;};
  const failed=(error:unknown)=>{close();console.error('[Carpan City] The record could not be read:',safeError(error));};
  initOpens(db);
  const places=createCityPlaces(db,{open,clock});

  const build=()=>{
    let head:CityAnswer['head']=null,events:CityAnswer['events']=[],txs:LiveTx[]=[],span:Counted|null=null;
    try{
      const own=open(),covered=own?.coverage();
      if(own&&covered){txs=own.recent(WINDOW_S,methodNames);events=txs.map(cityEvent);head={block:covered.to,at:covered.toAt};}
      // Let go of a record that stopped, so that a new file in its place is found.
      if(!covered||clock()-covered.toAt*1000>STALE_MS)close();else span={from:covered.fromAt,to:covered.toAt};
    }catch(error){failed(error);head=null;events=[];txs=[];}
    const {buildings,counted,changed}=places.current();
    return {made:clock(),at:head&&head.at,head:JSON.stringify({buildings,counted,changed,head}).slice(0,-1),rest:`,"events":${JSON.stringify(events)}}`,txs:span?txs:[],covered:span,counts:new Map<string,number>()};
  };
  const fresh=()=>{const now=clock();if(!summary||now-summary.made>=BUILD_MS||now<summary.made)summary=build();return summary;};
  /** Transactions of one address and the time they cover; asked of the record at most once for each summary. */
  const countFor=(address:string):Pick<CityHome,'count'|'counted'>=>{
    const {covered,counts}=fresh();if(!covered)return {count:null,counted:null};let count=counts.get(address)??null;
    if(count===null)try{count=open()?.countOf(address)??null;if(count!==null)counts.set(address,count);}catch(error){failed(error);}
    return {count,counted:count===null?null:covered};
  };
  /** From what the city still had to show at the last look, up to the minute that it shows now. */
  const awayOf=(address:string,since:number,{from,to}:Counted):CityAway|null=>{
    const after=since-DELAY_S,whole=after>=from;
    try{const txs=open()?.ownOf(address,whole?after:from-1,to-WINDOW_S,MOST_OWN);return txs?cityAway(txs,address,whole?since:null):null;}catch(error){failed(error);return null;}
  };
  const count=(table:string)=>{
    try{
      const now=clock();db.run(`INSERT INTO ${table}(day,opens) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET opens=opens+1`,[dayOf(now)]);
      db.run(`DELETE FROM ${table} WHERE day<?`,[dayOf(now-(KEPT_DAYS-1)*DAY_MS)]);
    }catch{/* A number that is not written must not close the city. */}
  };

  const router=Router();
  router.get('/',(req:Request,res:Response)=>{
    res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow');
    const asked=Object.keys(req.query),opened=req.query.open==='1'?OPENS.city:req.query.open==='0'?OPENS.home:null;
    if(asked.length>1||asked.length===1&&!opened)return void res.status(400).json({error:'Şehir isteği okunamadı.',code:'invalid_query'});
    if(opened&&req.method==='GET'&&!crawler.test(String(req.get('User-Agent')||'').slice(0,1000)))count(opened);
    const summary=fresh(),age=summary.at===null?null:Math.max(0,Math.floor(clock()/1000)-summary.at);
    res.set('Content-Type','application/json; charset=utf-8').end(`${summary.head},"age":${age}${summary.rest}`);
  });
  /** Private, and apart from the answer above, which is the same for everybody. */
  router.get('/following',(req:Request,res:Response)=>{
    res.set('Cache-Control','private, no-store');res.set('X-Robots-Tag','noindex, nofollow');
    if(Object.keys(req.query).length)return void res.status(400).json({error:'Şehir isteği okunamadı.',code:'invalid_query'});
    const user=userOf(req),rows=user?db.query('SELECT contract_address AS address FROM arc_contract_watches WHERE user_id=? AND chain_id=5042 ORDER BY followed_at DESC').all(user) as {address:string}[]:[];
    res.json({addresses:rows.map(row=>row.address.toLowerCase())} satisfies CityFollowing);
  });
  /** The reader's own house: private like the list above. The minute was already read for everybody, so many houses cost no more than one. With `since`, the second of the last look, it also tells what came in the meantime. */
  router.get('/home',(req:Request,res:Response)=>{
    res.set('Cache-Control','private, no-store');res.set('X-Robots-Tag','noindex, nofollow');
    const asked=Object.keys(req.query),{since}=req.query;
    if(asked.length>1||asked.length===1&&!(typeof since==='string'&&/^\d{1,10}$/.test(since)))return void res.status(400).json({error:'Şehir isteği okunamadı.',code:'invalid_query'});
    const user=userOf(req),wallet=user?db.query('SELECT wallet_address AS address,wallet_verified_at AS proven FROM users WHERE id=?').get(user) as {address:string|null;proven:string|null}|null:null,address=wallet?.proven&&/^0x[0-9a-f]{40}$/i.test(wallet.address||'')?wallet.address!.toLowerCase():null;
    if(!address)return void res.json({address:null,count:null,counted:null,events:[]} satisfies CityHome);
    const {txs}=fresh(),{count,counted}=countFor(address);
    res.json({address,count,counted,events:txs.flatMap(tx=>cityOwn(tx,address)??[]),...(since===undefined?{}:{away:counted?awayOf(address,Number(since),counted):null})} satisfies CityHome);
  });
  /** The building of a searched address. Everybody may ask, so it says nothing about who does, and the address is not written down. */
  router.get('/building',(req:Request,res:Response,next:NextFunction)=>{
    res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow');
    const asked=Object.keys(req.query),value=req.query.address;
    if(asked.length!==1||typeof value!=='string'||!/^0x[0-9a-f]{40}$/i.test(value))return void res.status(400).json({error:'Şehir isteği okunamadı.',code:'invalid_query'});
    const address=value.toLowerCase(),guest:CityGuest={address,...nameFor(db,address),...countFor(address)};if(!totalOf||!Object.hasOwn(PROJECTS,address))return void res.json(guest);
    totalOf(address).catch(()=>null).then(total=>{res.json({...guest,total} satisfies CityGuest);}).catch(next);
  });
  return {router,refresh:()=>places.refresh().catch(error=>{failed(error);return false;})};
}
