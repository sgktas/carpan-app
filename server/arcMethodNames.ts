import type {Database} from 'bun:sqlite';
import {liveIntervalMs} from './explorerBudget';

/** Names of contract functions by their four-byte code. The explorer is asked once per code; the answer is kept. */
const SELECTOR=/^0x[0-9a-f]{8}$/,NAME=/^[A-Za-z_$][\w$]{0,79}$/;
const DAY_MS=86400000,RECHECK_MS=7*DAY_MS,DAILY_LOOKUPS=60;
let store:Database|null=null,clock:()=>number=Date.now,busyUntil=0;

export function initMethodNames(db:Database,now:()=>number=Date.now):void{
  db.exec(`CREATE TABLE IF NOT EXISTS arc_method_names(selector TEXT PRIMARY KEY,name TEXT,checked_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS arc_method_lookups(day TEXT PRIMARY KEY,count INTEGER NOT NULL);`);
  store=db;clock=now;busyUntil=0;
}
const saved=(selector:string)=>store?.query('SELECT name,checked_at AS checkedAt FROM arc_method_names WHERE selector=?').get(selector) as {name:string|null;checkedAt:number}|null|undefined;
const settled=(selector:string)=>{const row=saved(selector);return !!row&&(row.name!==null||row.checkedAt>clock()-RECHECK_MS);};

export function methodNames(selectors:string[]):Record<string,string>{
  const out:Record<string,string>={};
  for(const selector of new Set(selectors)){const name=SELECTOR.test(selector)?saved(selector)?.name:null;if(name)out[selector]=name;}
  return out;
}

/** The unknown code that most rows would gain from, or null. */
export function nextLookup(candidates:{selector:string;hash:string}[]):{selector:string;hash:string}|null{
  const counts=new Map<string,{selector:string;hash:string;count:number}>();
  for(const {selector,hash} of candidates){const seen=counts.get(selector);if(seen)seen.count++;else counts.set(selector,{selector,hash,count:1});}
  const best=[...counts.values()].sort((a,b)=>b.count-a.count).find(({selector})=>SELECTOR.test(selector)&&!settled(selector));
  return best?{selector:best.selector,hash:best.hash}:null;
}

/** Asks for one name. At most one question per live refresh and sixty per day, whatever the number of viewers. */
export async function lookupMethod(selector:string,hash:string,load:(hash:string)=>Promise<string|null>):Promise<void>{
  const now=clock();
  if(!store||!SELECTOR.test(selector)||now<busyUntil||settled(selector))return;
  const db=store,day=new Date(now).toISOString().slice(0,10),used=(db.query('SELECT count FROM arc_method_lookups WHERE day=?').get(day) as {count:number}|null)?.count||0;
  if(used>=DAILY_LOOKUPS)return;
  busyUntil=now+liveIntervalMs();
  db.query('INSERT INTO arc_method_lookups(day,count) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET count=count+1').run(day);
  try{
    const name=await load(hash);
    db.query('INSERT OR REPLACE INTO arc_method_names(selector,name,checked_at) VALUES(?,?,?)').run(selector,name&&NAME.test(name)?name:null,clock());
  }catch{/* A failing source says nothing about the code; it may be asked again. */}
}
