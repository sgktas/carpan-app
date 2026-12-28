/** Turns a saved list of transactions into the recording that the city plays when there is no live data.
 * bun scripts/city-recording.ts <file with {all: LiveTx[]}> — nothing is corrected by hand. */
import {Database} from 'bun:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import type {LiveTx} from '../src/chain-explorer';
import type {CityAnswer} from '../src/city/contract';
import {cityEvent} from '../server/cityEvents';
import {FIXED,nameFor} from '../server/cityNames';
import {pickPlaces} from '../server/cityPlaces';
import {initProjectAddresses} from '../server/projectAddresses';

const [source]=process.argv.slice(2);if(!source)throw new Error('Name the file with the saved transactions.');
const all=(JSON.parse(readFileSync(source,'utf8')) as {all:LiveTx[]}).all.sort((a,b)=>a.block-b.block||(a.position??0)-(b.position??0)),events=all.map(cityEvent);
// No project has approved an address here, so only the names of the repository are told.
const db=new Database(':memory:');db.run('CREATE TABLE projects(id TEXT,name TEXT,official_domain TEXT,status TEXT,is_demo INTEGER)');initProjectAddresses(db);
const counts=new Map<string,number>();for(const tx of all)if(tx.to)counts.set(tx.to,(counts.get(tx.to)||0)+1);
const places=[...FIXED,...pickPlaces([],[...counts].map(([address,count])=>({address,count})))],last=events.at(-1)!;
const answer:CityAnswer={buildings:places.map(({slot,address})=>({slot,address,...nameFor(db,address),count:counts.get(address)||0})),counted:{from:events[0].at,to:last.at},head:{block:last.block,at:last.at},age:null,events};
const target=new URL('../src/city/assets/recording.json',import.meta.url);
writeFileSync(target,JSON.stringify(answer)+'\n');console.log(`${events.length} transactions, ${answer.buildings.length} buildings`);
