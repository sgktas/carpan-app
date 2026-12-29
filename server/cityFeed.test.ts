import {afterEach,beforeEach,expect,jest,setSystemTime,test} from 'bun:test';
import type {CityAnswer,CityEvent} from '../src/city/contract';
import {createFeed,modeOf,type Feed} from '../src/city/feed';

const T0=1_800_000_000,event=(n:number,at:number):CityEvent=>({hash:`0x${String(n).padStart(64,'0')}`,block:n,at,say:'moved',coin:'USDC',units:1e6,to:null});
const BUILDINGS:CityAnswer['buildings']=[{slot:0,address:'0x1',name:'One',level:'verified',source:null,count:5}];
const answer=(age:number|null,events:CityEvent[]=[],more:Partial<CityAnswer>={}):CityAnswer=>({buildings:BUILDINGS,counted:null,head:age===null?null:{block:1,at:T0},age,events,...more});
const recorded:CityAnswer={buildings:[{...BUILDINGS[0],name:'Recorded'}],counted:null,head:{block:9,at:5099},age:0,events:Array.from({length:100},(_,i)=>event(9000+i,5000+i))};

/** A world with its own clock: `server(second)` is what the server would say after that many seconds. */
function world(server:(second:number)=>CityAnswer|Error){
  let ms=0;const asked:{at:number;open:boolean}[]=[],feed:Feed=createFeed({now:()=>ms,recording:async()=>recorded,ask:async open=>{asked.push({at:ms/1000,open});const said=server(ms/1000);if(said instanceof Error)throw said;return said;}});
  const states:string[]=[];feed.onChange(state=>{if(states.at(-1)!==state.mode)states.push(state.mode);});
  const settle=async()=>{for(let k=0;k<10;k++)await Promise.resolve();};
  /** Lets time pass and tells what came out, with the second it came out at. */
  const pass=async(seconds:number)=>{const out:{n:number;at:number;late:number}[]=[];for(let k=0;k<seconds*4;k++){ms+=250;jest.advanceTimersByTime(250);await settle();for(const {event:e,late} of feed.take())out.push({n:e.block,at:ms/1000,late});}return out;};
  return {feed,asked,states,pass,now:()=>feed.take().map(({event:e,late})=>({n:e.block,late})),start:async()=>{const started=feed.start();await settle();await started;},sleep:(seconds:number)=>{ms+=seconds*1000;jest.advanceTimersByTime(seconds*1000);},settle};
}
/** A healthy server: the newest block is `age` seconds old and the last minute of `all` is told. */
const healthy=(all:CityEvent[],age=2)=>(second:number):CityAnswer=>{const at=T0+Math.floor(second)-age;return answer(age,all.filter(e=>e.at<=at&&e.at>at-60),{head:{block:1,at}});};
beforeEach(()=>{jest.useFakeTimers();});
afterEach(()=>{jest.useRealTimers();setSystemTime();});

test('59 s is live, 60 s and 120 s are late, 121 s plays the recording',()=>{
  expect([0,59,60,120,121].map(age=>modeOf(answer(age)))).toEqual(['live','live','late','late','recording']);
  expect(modeOf(null)).toBe('recording');expect(modeOf(answer(null))).toBe('recording');
});
test('an opening told later is asked for at once, and once',async()=>{
  const w=world(()=>answer(3));await w.start();await w.pass(2);w.feed.open();await w.settle();expect(w.asked.map(a=>a.open)).toEqual([true,true]);expect(w.asked[1].at).toBe(2);
  await w.pass(12);expect(w.asked.map(a=>a.open)).toEqual([true,true,false]);w.feed.stop();w.feed.open();await w.settle();expect(w.asked).toHaveLength(3);
});
test('a quiet minute stays live',async()=>{
  const w=world(()=>answer(3));await w.start();expect(w.states).toEqual(['live']);expect(w.now()).toEqual([]);expect(w.feed.recent()).toEqual([]);
});
test('a wrong visitor clock changes nothing',async()=>{
  const all=Array.from({length:60},(_,i)=>event(i,T0-40+i)),seen:unknown[]=[];
  for(const days of [0,2,-2]){setSystemTime(new Date(Date.UTC(2026,11,29)+days*864e5));const w=world(healthy(all));await w.start();seen.push([w.now(),await w.pass(30)]);w.feed.stop();}
  expect((seen[0] as unknown[][])[1].length).toBeGreaterThan(20);expect(seen[1]).toEqual(seen[0]);expect(seen[2]).toEqual(seen[0]);
});
test('each transaction leaves once, twenty seconds behind, with its real gaps',async()=>{
  const all=[event(1,T0+5),event(2,T0+12),event(3,T0+30),event(4,T0+30),event(5,T0+30),event(6,T0+30)],w=world(healthy(all));await w.start();
  const out=await w.pass(70);expect(out.map(item=>item.n)).toEqual([1,2,3,4,5,6]);
  expect(out[0].at).toBeGreaterThanOrEqual(25);expect(out[0].at).toBeLessThanOrEqual(26);expect(out[1].at-out[0].at).toBeCloseTo(7,0);
  // Four transactions of one second leave a quarter of a second apart.
  expect(out.slice(3).map((item,i)=>item.at-out[2+i].at)).toEqual([.25,.25,.25]);
});
test('events older than the delay in the first answer come out at once with their lateness',async()=>{
  const w=world(()=>answer(0,[event(1,T0-55),event(2,T0-30),event(3,T0-10)]));await w.start();
  expect(w.now()).toEqual([{n:1,late:35},{n:2,late:10}]);expect(w.feed.recent().map(e=>e.block)).toEqual([1,2,3]);expect((await w.pass(12)).map(item=>item.n)).toEqual([3]);
});
test('a hidden tab asks nothing and does not flood on return',async()=>{
  const all=Array.from({length:500},(_,i)=>event(i,T0-50+i)),w=world(healthy(all));await w.start();await w.pass(5);const before=w.asked.length;
  w.feed.hidden(true);w.sleep(300);await w.settle();expect(w.asked.length).toBe(before);
  w.feed.hidden(false);expect(w.asked.length).toBe(before+1);await w.settle();const back=w.now();
  expect(back.length).toBeGreaterThan(30);expect(back.length).toBeLessThanOrEqual(40);for(const {late} of back)expect(late).toBeLessThanOrEqual(40);
  // Looking away for a moment does not ask again.
  w.feed.hidden(true);w.feed.hidden(false);expect(w.asked.length).toBe(before+1);await w.pass(11);expect(w.asked.length).toBe(before+2);
});
test('an outage plays the recording and returns by itself',async()=>{
  let down=false;const all=Array.from({length:500},(_,i)=>event(i,T0-50+i)),w=world(second=>down?Error('gone'):healthy(all)(second));await w.start();await w.pass(1);
  down=true;await w.pass(20);expect(w.states).toEqual(['live']);await w.pass(10);expect(w.states).toEqual(['live','recording']);expect(w.asked.length).toBe(4);
  const played=await w.pass(35);expect(played.length).toBeGreaterThan(20);for(const {n} of played)expect(n).toBeGreaterThanOrEqual(9000);expect(w.feed.recent().length).toBeGreaterThan(30);
  const times=w.asked.map(item=>item.at);expect(times.at(-1)!-times.at(-2)!).toBe(30);
  down=false;await w.pass(30);expect(w.states).toEqual(['live','recording','live']);for(const {n} of await w.pass(10))expect(n).toBeLessThan(9000);
});
test('without a first answer the recording starts at once, with its own buildings',async()=>{
  const names:(string|null)[]=[],w=world(()=>Error('gone'));w.feed.onChange(state=>names.push(state.buildings[0]?.name??null));await w.start();
  expect(w.states).toEqual(['recording']);expect(names).toEqual(['Recorded']);expect(w.now().length).toBeGreaterThan(30);
});
test('a refused answer (429) waits thirty seconds',async()=>{
  let refuse=false;const w=world(()=>refuse?Object.assign(Error('429'),{status:429}):answer(1));await w.start();refuse=true;await w.pass(10);expect(w.asked.length).toBe(2);
  await w.pass(29);expect(w.asked.length).toBe(2);await w.pass(1);expect(w.asked.length).toBe(3);
});
test('only the first request says the page was opened',async()=>{
  const w=world(()=>answer(1));await w.start();await w.pass(35);expect(w.asked.map(item=>item.open)).toEqual([true,false,false,false]);
  w.feed.stop();await w.pass(60);expect(w.asked.length).toBe(4);
});
test('the recording starts again after its last event',async()=>{
  const w=world(()=>answer(null));await w.start();w.now();const out=(await w.pass(130)).map(item=>item.n);
  expect(out.filter(n=>n===9099).length).toBe(1);expect(out[out.indexOf(9099)+1]).toBe(9000);expect(out.filter(n=>n===9000).length).toBe(1);
  // The last minute reaches back over the seam.
  expect(w.feed.recent().length).toBe(60);
});

test('a record written in groups of blocks makes the city stay farther behind, and say so, instead of jumping',async()=>{
  // Following a contract makes the indexer read 32 blocks, sixteen seconds, together.
  const all=Array.from({length:400},(_,i)=>event(i,T0-60+i)),grouped=(second:number)=>{const now=T0+Math.floor(second),at=now-now%16-2;return answer(now-at,all.filter(e=>e.at<=at&&e.at>at-60),{head:{block:1,at}});};
  const w=world(grouped),said=new Set<number>();w.feed.onChange(state=>said.add(state.behind));await w.start();await w.pass(45);
  const later=await w.pass(180);expect(later.length).toBeGreaterThan(170);expect(Math.max(...later.map(item=>item.late))).toBeLessThan(3);expect([...said].at(-1)).toBe(35);
  const usual=world(healthy(all,5)),told=new Set<number>();usual.feed.onChange(state=>told.add(state.behind));await usual.start();await usual.pass(60);expect([...told]).toEqual([20]);
});
