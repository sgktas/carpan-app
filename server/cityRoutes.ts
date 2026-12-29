import type {Database} from 'bun:sqlite';
import {Router,type Request,type Response} from 'express';
import {BUILD_MS,WINDOW_S,type CityAnswer,type CityFollowing} from '../src/city/contract';
import {methodNames} from './arcMethodNames';
import {openRecordReader,recordPath,type RecordReader} from './arcRecord';
import {crawler} from './arcWalletRateLimit';
import {cityEvent} from './cityEvents';
import {createCityPlaces} from './cityPlaces';
import {safeError} from './safeLog';

const STALE_MS=600_000,REOPEN_MS=5000,DAY_MS=86_400_000,KEPT_DAYS=90;
const dayOf=(at:number)=>new Date(at).toISOString().slice(0,10);
/** How often the page was opened on a day: a number, and nothing about who opened it. */
const initOpens=(db:Database)=>{db.run('CREATE TABLE IF NOT EXISTS city_opens(day TEXT PRIMARY KEY,opens INTEGER NOT NULL)');};
export function cityOpens(db:Database,days:number,now=Date.now()):{day:string;opens:number}[]{
  initOpens(db);const list=Array.from({length:days},(_,i)=>dayOf(now-(days-1-i)*DAY_MS)),rows=db.query('SELECT day,opens FROM city_opens WHERE day>=?').all(list[0]) as {day:string;opens:number}[],known=new Map(rows.map(row=>[row.day,row.opens]));
  return list.map(day=>({day,opens:known.get(day)||0}));
}

type Options={/** The signed-in reader; asked only for the followed buildings. */userOf?(req:Request):string|null;file?:string;clock?:()=>number;read?:(file:string)=>RecordReader|null};
/** The city page's only source: one summary for everybody, made at most once in five seconds however many people watch. */
export function createCityRoutes(db:Database,{userOf=()=>null,file=recordPath(db.filename),clock=Date.now,read=openRecordReader}:Options={}):{router:Router;/** Chooses the buildings of a new day. */refresh():Promise<boolean>}{
  let reader:RecordReader|null=null,opened=-Infinity,summary:{made:number;/** Unix seconds of the newest block. */at:number|null;head:string;rest:string}|null=null;
  const close=()=>{try{reader?.close();}catch{/* It is gone either way. */}reader=null;};
  const open=()=>{if(!reader&&clock()-opened>=REOPEN_MS){opened=clock();reader=read(file);}return reader;};
  const failed=(error:unknown)=>{close();console.error('[Carpan City] The record could not be read:',safeError(error));};
  initOpens(db);
  const places=createCityPlaces(db,{open,clock});

  const build=()=>{
    let head:CityAnswer['head']=null,events:CityAnswer['events']=[];
    try{
      const own=open(),covered=own?.coverage();
      if(own&&covered){events=own.recent(WINDOW_S,methodNames).map(cityEvent);head={block:covered.to,at:covered.toAt};}
      // Let go of a record that stopped, so that a new file in its place is found.
      if(!covered||clock()-covered.toAt*1000>STALE_MS)close();
    }catch(error){failed(error);head=null;events=[];}
    const {buildings,counted,changed}=places.current();
    return {made:clock(),at:head&&head.at,head:JSON.stringify({buildings,counted,changed,head}).slice(0,-1),rest:`,"events":${JSON.stringify(events)}}`};
  };
  const count=()=>{
    try{
      const now=clock();db.run('INSERT INTO city_opens(day,opens) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET opens=opens+1',[dayOf(now)]);
      db.run('DELETE FROM city_opens WHERE day<?',[dayOf(now-(KEPT_DAYS-1)*DAY_MS)]);
    }catch{/* A number that is not written must not close the city. */}
  };

  const router=Router();
  router.get('/',(req:Request,res:Response)=>{
    res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex, nofollow');
    const asked=Object.keys(req.query),first=req.query.open==='1';
    if(asked.length>1||asked.length===1&&!first)return void res.status(400).json({error:'Şehir isteği okunamadı.',code:'invalid_query'});
    if(first&&req.method==='GET'&&!crawler.test(String(req.get('User-Agent')||'').slice(0,1000)))count();
    const now=clock();if(!summary||now-summary.made>=BUILD_MS||now<summary.made)summary=build();
    const age=summary.at===null?null:Math.max(0,Math.floor(now/1000)-summary.at);
    res.set('Content-Type','application/json; charset=utf-8').end(`${summary.head},"age":${age}${summary.rest}`);
  });
  /** Private, and apart from the answer above, which is the same for everybody. */
  router.get('/following',(req:Request,res:Response)=>{
    res.set('Cache-Control','private, no-store');res.set('X-Robots-Tag','noindex, nofollow');
    if(Object.keys(req.query).length)return void res.status(400).json({error:'Şehir isteği okunamadı.',code:'invalid_query'});
    const user=userOf(req),rows=user?db.query('SELECT contract_address AS address FROM arc_contract_watches WHERE user_id=? AND chain_id=5042 ORDER BY followed_at DESC').all(user) as {address:string}[]:[];
    res.json({addresses:rows.map(row=>row.address.toLowerCase())} satisfies CityFollowing);
  });
  return {router,refresh:()=>places.refresh().catch(error=>{failed(error);return false;})};
}
