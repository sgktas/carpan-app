import type {Database} from 'bun:sqlite';
import type {CityChange,Counted} from '../src/city/contract';
import {FIXED} from './cityNames';

const DAY=86400,/** A day may miss its first minutes and still count as whole. */SLACK=600;
/** After its own midnight a day is told until the next one is counted, which takes some minutes. */const TOLD=2*DAY+3600;
/** How many addresses of a day are remembered, the busiest first. */
export const KEPT_COUNTS=5000;
type Place={slot:number;address:string};
type Row={from_at:number;to_at:number;counts:string;places:string;paid:string|null};
const midnight=(at:number)=>Math.floor(at/DAY)*DAY,whole=({from_at,to_at}:Row)=>from_at-midnight(from_at)<=SLACK&&to_at===midnight(from_at)+DAY;

/** The last two days side by side. The record itself forgets after a day, so what is compared is written down here. */
export function createCityChanges(db:Database){
  db.run('CREATE TABLE IF NOT EXISTS city_days(day TEXT PRIMARY KEY,from_at INTEGER NOT NULL,to_at INTEGER NOT NULL,counts TEXT NOT NULL,places TEXT NOT NULL,paid TEXT)');
  /** Read once for each counted day, however often the city is asked for. */
  let known:{key:string;change:CityChange|null}|null=null;
  function compare(places:readonly (Place&{count:number|null})[]):CityChange|null{
    const [now,then]=db.query('SELECT from_at,to_at,counts,places,paid FROM city_days ORDER BY day DESC LIMIT 2').all() as Row[];
    if(!now||!then||!whole(now)||!whole(then)||midnight(now.from_at)-midnight(then.from_at)!==DAY)return null;
    const counts=JSON.parse(then.counts) as Record<string,number>,full=Object.keys(counts).length<KEPT_COUNTS,stood=new Set(JSON.parse(then.places) as string[]);
    const all=places.map(({slot,address,count})=>({slot,count:count??0,was:counts[address]??(full?0:null),fresh:slot>=FIXED.length&&!stood.has(address)}));
    const fresh=all.filter(item=>item.fresh).sort((a,b)=>b.count-a.count||a.slot-b.slot)[0];
    const grown=all.flatMap(({slot,count,was,fresh:isNew})=>isNew||was===null||count<=was?[]:[{slot,was,by:count-was}]).sort((a,b)=>b.by-a.by||a.slot-b.slot)[0];
    const paid=now.paid?JSON.parse(now.paid) as CityChange['paid']:null;
    return fresh||grown||paid?{day:midnight(now.from_at),fresh:fresh?{slot:fresh.slot,was:fresh.was}:null,grown:grown?{slot:grown.slot,was:grown.was}:null,paid}:null;
  }
  return {
    keep(day:string,{from,to}:Counted,counts:ReadonlyMap<string,number>,places:readonly Place[],paid:CityChange['paid']){
      const busiest=[...counts].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:1)).slice(0,KEPT_COUNTS);
      db.query('INSERT OR REPLACE INTO city_days(day,from_at,to_at,counts,places,paid) VALUES(?,?,?,?,?,?)').run(day,from,to,JSON.stringify(Object.fromEntries(busiest)),JSON.stringify(places.map(item=>item.address)),paid&&JSON.stringify(paid));
      db.run('DELETE FROM city_days WHERE day NOT IN (SELECT day FROM city_days ORDER BY day DESC LIMIT 2)');known=null;
    },
    /** `now` in Unix seconds: when the record stood still, an old day is not told as yesterday. */
    current(places:readonly (Place&{count:number|null})[],now:number):CityChange|null{
      const key=JSON.stringify(places);if(known?.key!==key)known={key,change:compare(places)};return known.change&&now<known.change.day+TOLD?known.change:null;
    },
  };
}
