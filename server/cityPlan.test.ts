import {expect,test} from 'bun:test';
import recording from '../src/city/assets/recording.json';
import {GUEST,type CityEvent} from '../src/city/contract';
import {HOUSE,HOUSES,TOWERS,cellOf,createTraffic,heightOf,towerOf,warp,type Vehicle} from '../src/city/scene/plan';

const BASE:CityEvent={hash:`0x${'a'.repeat(64)}`,block:1,at:0,say:'moved',coin:'USDC',units:1_000_000,to:`0x${'b'.repeat(40)}`};
const event=(n:number,part:Partial<CityEvent>={}):CityEvent=>({...BASE,hash:`0x${n.toString(16).padStart(64,'0')}`,...part});
/** One vehicle alone on the road, step by step until it is gone. */
function alone(part:Partial<CityEvent>,slot:number|null,n=1,from:number|null=null){
  const traffic=createTraffic({phone:false,seed:1}),seen:Vehicle[]=[];expect(traffic.spawn(event(n,part),slot,from)).toBe(true);
  for(let k=0;k<6000&&traffic.vehicles().length;k++){traffic.step(.05);const [car]=traffic.vehicles();if(car)seen.push({...car});}
  expect(traffic.vehicles().length).toBe(0);return {seen,states:[...new Set(seen.map(car=>car.state))]};
}

test('each slot has one tower, busy and known ones side by side',()=>{
  expect([3,4,5,6,7,8,9].map(towerOf)).toEqual([1,3,5,7,9,11,13]);
  expect([10,11,12,13,14,15,16,17,18,19,20].map(towerOf)).toEqual([0,2,4,6,8,10,12,14,15,16,17]);
});
test('height follows the rate, so a full day looks like nine minutes',()=>{
  expect(heightOf(306,{from:0,to:562})).toBeCloseTo(9+4.9*Math.log(306),6);
  expect(heightOf(306*10,{from:0,to:5620})).toBeCloseTo(heightOf(306,{from:0,to:562}),6);
  for(const [count,span] of [[null,null],[0,{from:0,to:562}],[1,{from:0,to:86400}],[5,{from:7,to:7}]] as const)expect(heightOf(count,span)).toBe(9);
});
test('vehicle size follows the amount',()=>{
  const kind=(units:number,coin:'USDC'|'EURC'|null='USDC')=>{const traffic=createTraffic({phone:false,seed:1});traffic.spawn(event(7,{units,coin}),null);return traffic.vehicles()[0].kind;};
  for(const coin of ['USDC','EURC'] as const)expect([99_999_999,100_000_000,9_999_990_000,10_000_000_000].map(units=>kind(units,coin))).toEqual(['car','van','van','truck']);
  expect(kind(0,null)).toBe('car');
});
/* The seeds where two merging vehicles once waited for each other for ever and a pile grew behind them. */
for(const [phone,seed] of [[false,1],[false,6],[true,1],[true,2],[true,5]] as const)test(`nine recorded minutes drive with almost no overlap (${phone?'phone':'computer'}, seed ${seed})`,()=>{
  const traffic=createTraffic({phone,seed}),events=recording.events as CityEvent[],slots=new Map(recording.buildings.map(b=>[b.address,b.slot])),start=events[0].at;
  let waiting:CityEvent[]=[],next=0,moving=0,overlap=0,bad=0,placed=0,most=0;
  for(let step=0;step*.05<events.at(-1)!.at-start+60;step++){
    while(next<events.length&&events[next].at-start<=step*.05)waiting.push(events[next++]);
    if(step%8===0)waiting=waiting.filter(item=>{const ok=traffic.spawn(item,item.to===null?null:slots.get(item.to)??null);if(ok)placed++;return !ok;});
    traffic.step(.05);if(step%20)continue;most=Math.max(most,waiting.length);
    const all=traffic.vehicles();for(const car of all)if(!Number.isFinite(car.x+car.z+car.angle))bad++;
    const run=all.filter(car=>car.state==='moving');moving+=run.length;
    for(let a=0;a<run.length;a++)for(let b=a+1;b<run.length;b++)if((run[a].x-run[b].x)**2+(run[a].z-run[b].z)**2<.5)overlap++;
  }
  expect(bad).toBe(0);expect(placed).toBeGreaterThan(events.length*.97);expect(moving).toBeGreaterThan(20_000);expect(most).toBeLessThan(40);expect(overlap/moving).toBeLessThanOrEqual(.002);
},30_000);
test('a failed vehicle stops on the way, one without a building passes through',()=>{
  for(const slot of [0,1,2,3,10,20])expect(alone({},slot).states).toEqual(['moving','parked','leaving']);
  for(let n=1;n<9;n++){expect(alone({},null,n).states).toEqual(['moving','leaving']);expect(alone({say:'failed'},n%2?null:5,n).states).toEqual(['moving','stopped','leaving']);}
  // A result that could not be read is not a failure.
  expect(alone({say:'unread'},5).states).toEqual(['moving','parked','leaving']);
});
test('money that leaves Arc drives out over the water, whatever its building is',()=>{
  const {seen,states}=alone({say:'out',units:50_000_000_000},1);expect(states).toEqual(['moving','leaving']);expect(seen[0].kind).toBe('truck');
  expect(Math.max(...seen.map(car=>car.y))).toBeGreaterThan(5);expect(seen.at(-1)!.x).toBeLessThan(-250);
  for(let k=1;k<seen.length;k++)expect(Math.abs(seen[k].y-seen[k-1].y)).toBeLessThan(.25);
});
test('the same transactions always drive the same way',()=>{
  const run=()=>{const traffic=createTraffic({phone:false,seed:3});for(let n=1;n<30;n++){traffic.spawn(event(n*977),n%21);for(let k=0;k<20;k++)traffic.step(.05);}return traffic.vehicles().map(({x,z})=>[x,z]);};
  expect(run()).toEqual(run());
});

/* The reader's own house. */
const far=(car:Vehicle,slot:number)=>{const c=cellOf(slot),[x,z]=warp(c.u,c.v);return Math.hypot(car.x-x,car.z-z);};
test('the house stands where an ordinary block would, away from every building',()=>{
  expect(HOUSES).toContain(cellOf(HOUSE));for(let slot=0;slot<21;slot++)expect(cellOf(slot)).not.toBe(cellOf(HOUSE));
});
test('money for the reader parks at the house',()=>{
  for(let n=1;n<12;n++){const {seen,states}=alone({say:'sent',units:n*30_000_000},HOUSE,n);expect(states).toEqual(['moving','parked','leaving']);expect(far(seen.at(-1)!,HOUSE)).toBeLessThan(8);expect(far(seen[0],HOUSE)).toBeGreaterThan(30);}
});
test('what the reader sends starts at the house and drives to its building or out of the city',()=>{
  for(const units of [1_000_000,20_000_000_000])for(let slot=0;slot<21;slot++)for(let n=1;n<5;n++){
    const {seen,states}=alone({say:'sent',units},slot,n*31+slot,HOUSE);expect(states).toEqual(['moving','parked','leaving']);expect(far(seen[0],HOUSE)).toBeLessThan(9);expect([slot,far(seen.at(-1)!,slot)<14]).toEqual([slot,true]);
    for(let k=1;k<seen.length;k++)expect(Math.hypot(seen[k].x-seen[k-1].x,seen[k].z-seen[k-1].z)).toBeLessThan(.6);
  }
  for(let n=1;n<12;n++){const {seen,states}=alone({say:'sent'},null,n,HOUSE);expect(states).toEqual(['moving','leaving']);expect(far(seen[0],HOUSE)).toBeLessThan(9);expect(far(seen.at(-1)!,HOUSE)).toBeGreaterThan(60);}
  expect(alone({say:'failed',units:0,coin:null},null,3,HOUSE).states).toEqual(['moving','stopped','leaving']);
  // Over the bridge there is one road, whoever sends.
  expect(Math.max(...alone({say:'out',units:50_000_000_000},1,1,HOUSE).seen.map(car=>car.y))).toBeGreaterThan(5);
});

/* The building of a searched or followed address. */
test('the guest stands where an ordinary block would, away from every other place',()=>{
  expect(HOUSES).toContain(cellOf(GUEST));expect(TOWERS).toHaveLength(18);
  for(const slot of [...Array(21).keys(),HOUSE])expect(cellOf(slot)).not.toBe(cellOf(GUEST));
});
test('a payment to the guest parks there',()=>{
  for(let n=1;n<12;n++){const {seen,states}=alone({say:'sent',units:n*30_000_000},GUEST,n);expect(states).toEqual(['moving','parked','leaving']);expect(far(seen.at(-1)!,GUEST)).toBeLessThan(14);expect(far(seen[0],GUEST)).toBeGreaterThan(30);}
});
