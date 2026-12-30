import {expect,test} from 'bun:test';
import type {CityEvent} from '../src/city/contract';
import {catchUp,createDispatcher} from '../src/city/dispatcher';
import {counters} from '../src/city/traffic';

const event=(n:number,more:Partial<CityEvent>={}):CityEvent=>({hash:`0x${String(n).padStart(64,'0')}`,block:n,at:1_800_000_000,say:'app',coin:null,units:0,to:null,...more});
const paid=(n:number,usdc:number,say:CityEvent['say']='moved')=>event(n,{say,coin:'USDC',units:usdc*1e6});
function road(){const out:number[]=[],trains:number[]=[];let free=0;return {out,trains,open(n:number){free=n;},scene:{spawn(e:CityEvent){if(!free)return false;free--;out.push(e.block);return true;},train(e:CityEvent){trains.push(e.block);}}};}

test('a full road lets bridges and large amounts in first',()=>{
  const r=road(),d=createDispatcher(r.scene);d.add([event(1),paid(2,50),paid(3,20_000),paid(4,10,'out'),paid(5,900),event(6,{say:'bridge'})]);expect(r.out).toEqual([]);
  r.open(6);d.step(.5);expect(r.out).toEqual([4,6,3,5,2,1]);
});
test('a vehicle that waited more than twenty seconds stays away',()=>{
  const r=road(),d=createDispatcher(r.scene);d.add([paid(1,50)]);d.step(10);d.add([paid(2,40)]);d.step(10.5);r.open(5);d.step(.5);expect(r.out).toEqual([2]);
});
test('a free road takes a transaction at once, and only arrivals ride the train',()=>{
  const r=road(),d=createDispatcher(r.scene);r.open(9);d.add([paid(1,5),paid(2,50_000,'in'),paid(3,50_000,'out')]);expect(r.out.sort()).toEqual([1,3]);expect(r.trains).toEqual([2]);
});
test('what piled up is spread over the streets at its real gaps',()=>{
  const log:(string|number)[]=[],scene={spawn(e:CityEvent){log.push(e.block);return true;},train(){},warm(seconds:number){log.push(`${seconds}s`);}},d=createDispatcher(scene);
  catchUp(scene,d,[{event:event(1),late:30},{event:event(2),late:30},{event:event(3),late:12},{event:event(4),late:0}]);expect(log).toEqual([1,2,'18s',3,'12s',4]);
});
test('the counters count every transaction, with or without a vehicle',()=>{
  const list=Array.from({length:500},(_,i)=>i%5===0?event(i,{say:'failed',coin:'USDC',units:5e10}):i%5===1?paid(i,150):i%5===2?paid(i,12_000):i%5===3?paid(i,12_000,'in'):event(i)),r=road(),d=createDispatcher(r.scene);d.add(list);d.step(1);
  expect(r.out).toEqual([]);expect(counters(list)).toEqual({car:100,van:100,truck:100,failed:100,train:100});
});

test('what still waits for a place on the road is dropped when the recording starts or ends',()=>{
  const sent:string[]=[];let room=false;const one=createDispatcher({spawn:item=>{if(room)sent.push(item.hash);return room;},train(){}} as Parameters<typeof createDispatcher>[0]);
  one.add([{hash:'0x1',block:1,at:1,say:'moved',coin:'USDC',units:1,to:null}]);one.clear();room=true;one.step(5);expect(sent).toEqual([]);
});
