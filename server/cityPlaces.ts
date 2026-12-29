import type {Database} from 'bun:sqlite';
import {SLOTS,type CityBuilding,type CityChange,type Counted} from '../src/city/contract';
import type {RecordReader} from './arcRecord';
import {createCityChanges} from './cityChanges';
import {FIXED,nameFor} from './cityNames';

const HOUR=3600,DAY=24*HOUR,WHOLE=20*HOUR,FIRST=3*HOUR,/** How long a finished day waits for its last blocks. */PATIENCE=600;
const isFixed=new Set(FIXED.map(item=>item.address));
type Place={slot:number;address:string};

/** The busiest addresses without a place of their own take slots 10–20. One that stays keeps its slot; a new one fills a freed slot. */
export function pickPlaces(kept:readonly Place[],busiest:readonly {address:string;count:number}[]):Place[]{
  const top=busiest.filter(item=>!isFixed.has(item.address)).sort((a,b)=>b.count-a.count||(a.address<b.address?-1:1)).slice(0,SLOTS-FIXED.length).map(item=>item.address);
  const places=kept.filter(item=>top.includes(item.address)).map(({slot,address})=>({slot,address})),taken=new Set(places.map(item=>item.slot)),stay=new Set(places.map(item=>item.address));
  let slot=FIXED.length;
  for(const address of top)if(!stay.has(address)){while(taken.has(slot))slot++;places.push({slot,address});taken.add(slot);}
  return places.sort((a,b)=>a.slot-b.slot);
}

type Row={day:string;from_at:number;to_at:number;places:string};
/** The buildings of the day. They change once a day, so the city stays the one that people know. */
export function createCityPlaces(db:Database,{open,clock=Date.now}:{open():RecordReader|null;clock?:()=>number}):{/** True when a new list was stored. */refresh():Promise<boolean>;current():{buildings:CityBuilding[];counted:Counted|null;changed:CityChange|null}}{
  db.run('CREATE TABLE IF NOT EXISTS city_list(id INTEGER PRIMARY KEY CHECK(id=1),day TEXT NOT NULL,from_at INTEGER NOT NULL,to_at INTEGER NOT NULL,places TEXT NOT NULL)');
  const changes=createCityChanges(db);
  const stored=()=>db.query('SELECT day,from_at,to_at,places FROM city_list WHERE id=1').get() as Row|null;
  const read=(row:Row)=>JSON.parse(row.places) as (Place&{count:number})[];

  const count=async():Promise<boolean>=>{
    const now=Math.floor(clock()/1000),end=Math.floor(now/DAY)*DAY,start=end-DAY,day=new Date(start*1000).toISOString().slice(0,10),row=stored();
    if(row?.day===day)return false;
    const reader=open(),covered=reader?.coverage();if(!reader||!covered)return false;
    const from=Math.max(covered.fromAt,start),to=Math.min(covered.toAt,end);
    let span:Counted;
    if(to-from>=WHOLE){if(covered.toAt<end&&now-end<PATIENCE)return false;span={from,to};}
    else if(!row&&covered.toAt-covered.fromAt>=FIRST)span={from:covered.fromAt,to:covered.toAt};
    else return false;
    // Midnight belongs to the next day; any other end is a block that was counted.
    const until=span.to===end?end:span.to+1,found=await reader.targets(span.from,until),paid=await reader.largest(span.from,until).catch(error=>{console.error('[Carpan City] The largest payment could not be read:',error);return null;});
    const places=[...FIXED,...pickPlaces(row?read(row).filter(item=>item.slot>=FIXED.length):[],[...found].map(([address,n])=>({address,count:n})))].map(({slot,address})=>({slot,address,count:found.get(address)||0}));
    db.transaction(()=>{
      db.query('INSERT OR REPLACE INTO city_list(id,day,from_at,to_at,places) VALUES(1,?,?,?,?)').run(day,span.from,span.to,JSON.stringify(places));
      // The first short list may belong to two days, so it is no day to compare with.
      if(span.from>=start)changes.keep(day,span,found,places,paid);
    })();
    return true;
  };
  let running:Promise<boolean>|null=null;
  return {
    refresh:()=>running??=count().finally(()=>{running=null;}),
    current:()=>{
      const row=stored(),places=row?read(row):FIXED.map(({slot,address})=>({slot,address,count:null}));
      return {buildings:places.map(({slot,address,count})=>({slot,address,...nameFor(db,address),count})),counted:row&&{from:row.from_at,to:row.to_at},changed:changes.current(places,clock()/1000)};
    },
  };
}
