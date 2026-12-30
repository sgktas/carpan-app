import recordingUrl from './assets/recording.json?url';
import {BUILD_MS,HOUSE,type CityAnswer,type CityBuilding,type CityEvent,type CityFollowing,type CityHome,type CityOwn} from './contract';
import {createFeed,type FeedState} from './feed';
import {cityLanguage} from './language';
import {createPage} from './page';
import {createGovernor} from './quality';
import type {CityScene} from './scene';
import {findNamed,readSearch,terminalUrl} from './search';
import {catchUp,createDispatcher,markOwn} from './traffic';
import {amount,ownLabel,signOf} from './words';

const STORED='carpan-language',root=document.documentElement,mark=(name:string)=>performance.mark(`city:${name}`);
// An address with a # belongs to the Terminal; a server never sees that part.
if(root.classList.contains('welcome')&&location.hash)location.replace(`/arc${location.hash}`);
let stored:unknown=null;try{stored=localStorage.getItem(STORED);}catch{/* Private browsing */}
/** `frame` replaces the time between frames, so the speed of a test computer decides nothing. */
type Test={level?:number;frame?:number};
const local=['127.0.0.1','localhost'].includes(location.hostname),test:Test=local?(window as unknown as {__cityTest?:Test}).__cityTest??{}:{};
const canvas=document.getElementById('city') as HTMLCanvasElement,labels=document.getElementById('labels')!,balloon=document.getElementById('away')!;
let /** Grows with every search, and when the reader goes on to something else. */searches=0,city:CityScene|null=null,dispatcher:ReturnType<typeof createDispatcher>|null=null,lost=false,level=test.level??0;

const page=createPage(cityLanguage(new URLSearchParams(location.search).get('lang'),stored,navigator.languages),{
  search:text=>void search(text),calm:()=>{searches++;},visit:slot=>visit(slot),home:()=>city?.home(),hour:value=>city?.setHour(value),
  async share(building,language){const {shareCard}=await code;return city&&wanted?shareCard(city,building,wanted.counted,language):null;},
  language(next){try{localStorage.setItem(STORED,next);}catch{/* Private browsing */}city?.rename();},
});
function visit(slot:number){city?.visit(slot,slot===HOUSE&&page.tall());}
// The picture and the words stand on their own: a city that cannot be drawn leaves them in place.
void document.querySelector<HTMLImageElement>('#still img')!.decode().catch(()=>{}).then(()=>requestAnimationFrame(()=>mark('picture')));

const read=async(url:string)=>{const reply=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(8000)});if(!reply.ok)throw Object.assign(Error(String(reply.status)),{status:reply.status});return await reply.json() as CityAnswer;};
/** The welcome page is not an opening of the city; exploring from there is, once. */
let opened=!root.classList.contains('welcome');
const feed=createFeed({now:()=>performance.now(),ask:open=>read(`/api/arc/city${open&&opened?'?open=1':''}`),recording:()=>read(recordingUrl)});

/* ---------- The buildings that the reader follows ---------- */
let followed:ReadonlySet<string>=new Set(),turn=0;const follows=(building:CityBuilding)=>followed.has(building.address.toLowerCase());
/** Apart from the feed, which never says who asks. Without an answer the city stays as it is. */
async function askFollowed(){
  const mine=++turn;
  try{
    const reply=await fetch('/api/arc/city/following',{credentials:'same-origin',signal:AbortSignal.timeout(8000)});if(!reply.ok)return;
    const next=new Set((await reply.json() as CityFollowing).addresses.map(address=>address.toLowerCase()));if(mine!==turn||next.size===followed.size&&[...next].every(address=>followed.has(address)))return;
    followed=next;page.follows(next);city?.flag(next);
  }catch{/* Asked for again when the page is seen again. */}
}

/** Only whether somebody is signed in. */
async function askMember(){
  try{const reply=await fetch('/api/auth/status',{credentials:'same-origin',signal:AbortSignal.timeout(8000)});if(reply.ok)page.signedIn((await reply.json() as {authenticated?:unknown}).authenticated===true);}catch{/* The way to sign in stays. */}
}

/* ---------- When the reader last looked ---------- */
/** A second of the record, not of the visitor's calendar, and the end of the address that it belongs to. It stays on this device. */
type Look={at:number;who:string};
const LOOK='carpan-city-look',NEVER:Look={at:0,who:''},HEARD=3;
let looked=NEVER,/** Asked about with the next question. */owed:Look|null=lastLook(),/** What the balloon counts from. */told=NEVER,/** Looks at the balloon, one with every question. */glances=0,record:{at:number;clock:number}|null=null;
function lastLook():Look{
  let text:string|null=null;try{text=localStorage.getItem(LOOK);}catch{/* Private browsing */}
  const [,at,who]=/^(\d{1,10})\.([0-9a-f]{4})$/.exec(text??'')??[];return at?{at:+at,who}:looked;
}
/** Not while the house has something to say that was hardly seen: the next visit tells it again. */
function keepLook(){
  if(!address||!record||page.balloon()!=='none'&&glances<HEARD)return;
  looked={at:Math.floor(record.at+(performance.now()-record.clock)/1000),who:address.slice(-4)};try{localStorage.setItem(LOOK,`${looked.at}.${looked.who}`);}catch{/* Private browsing */}
}

/* ---------- The reader's own house ---------- */
let address:string|null=null,look=0;const owns=new Map<string,CityOwn>();
/** Private like the list above. It comes well before its transactions drive, because the city runs behind the network. */
async function askHouse():Promise<void>{
  const mine=++look,asked=owed;
  try{
    const reply=await fetch(`/api/arc/city/home${asked?`?since=${asked.at}`:''}`,{credentials:'same-origin',signal:AbortSignal.timeout(8000)});if(!reply.ok)return;const next=await reply.json() as CityHome;if(mine!==look)return;
    // Somebody else looked last on this device.
    if(asked?.who&&next.address&&!next.address.endsWith(asked.who)){owed=NEVER;return await askHouse();}
    if(next.address!==address){owns.clear();early=early.map(({event:{own:_,...event},moment})=>({event,moment}));city?.house(false);dispatcher?.forget();address=next.address;}
    for(const item of next.events){owns.delete(item.hash);owns.set(item.hash,item);}for(const hash of owns.keys()){if(owns.size<=2000)break;owns.delete(hash);}
    if(next.counted){record={at:next.counted.to,clock:performance.now()};owed=null;}if(asked&&next.away?.in.count){told=asked;glances=0;}
    city?.house(!!address);page.house(next);
  }catch{/* Asked for again soon, or when the page is seen again. */}
}
// As often as the server has something new: a payment that is told after its vehicle left would not find the house.
setInterval(()=>{if(!address||document.hidden)return;if(page.balloon()==='seen')glances++;keepLook();void askHouse();},BUILD_MS);

/* ---------- Transactions become words, numbers and vehicles ---------- */
/** What came while there was no city to drive in. */
let early:{event:CityEvent;moment:number}[]=[],counted=-Infinity;
function tick(dt:number){
  const now=performance.now(),taken=feed.take().map(({event,late})=>({event:markOwn(event,owns.get(event.hash)),late}));page.news(taken.map(item=>item.event),now);if(now-counted>500){counted=now;page.count(feed.recent());}
  if(!city||!dispatcher){for(const {event,late} of taken)early.push({event,moment:now-late*1000});if(early.length)early=early.filter(item=>now-item.moment<40_000);return;}
  if((taken[0]?.late??0)>3)catchUp(city,dispatcher,taken);else dispatcher.add(taken.map(item=>item.event));dispatcher.step(dt);
}
function driveEarly(){const now=performance.now(),list=early;early=[];if(city&&dispatcher)catchUp(city,dispatcher,list.map(({event,moment})=>({event,late:(now-moment)/1000})));}
// Without a moving city the words go on by themselves.
let moving=false;setInterval(()=>{if(!moving&&!document.hidden)tick(.25);},250);

/* ---------- The welcome in front of the city ---------- */
function explore(){if(!root.classList.contains('welcome'))return;history.pushState(null,'','/city');page.welcome(false);if(!opened){opened=true;feed.open();}}
document.getElementById('explore')!.addEventListener('click',event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();explore();});
addEventListener('popstate',()=>{const home=!location.pathname.startsWith('/city');if(home!==root.classList.contains('welcome'))page.welcome(home);});

/* ---------- The search ---------- */
/** The buildings and the reader's house, or what is known of them after a few seconds. */
let arrived=()=>{};const settled=new Promise<void>(done=>{arrived=done;}),PATIENCE=4000,/** An answer that is at hand says nothing in between. */QUIET=300;
async function search(text:string){
  const mine=++searches,asked=readSearch(text);if(asked.kind==='empty')return page.puzzled();
  if(asked.kind==='address'||asked.kind==='name'){
    const slow=setTimeout(()=>{if(mine===searches)page.searching(true);},QUIET);await Promise.race([Promise.all([settled,housed]),new Promise(done=>setTimeout(done,PATIENCE))]);clearTimeout(slow);if(mine!==searches)return;page.searching(false);
    const buildings=wanted?.buildings??[],slot=asked.kind==='name'?findNamed(asked.value,buildings)?.slot:asked.value===address?.toLowerCase()?HOUSE:buildings.find(building=>building.address.toLowerCase()===asked.value)?.slot;
    if(slot!==undefined){explore();return page.found(slot);}
  }
  const url=terminalUrl(asked);if(url)location.assign(url);else page.puzzled();
}

/* ---------- The 3D view ---------- */
function close(){const old=city;city=null;dispatcher=null;moving=false;root.classList.remove('moving');old?.dispose();return old;}
/** No graphics card, a device that is too slow, or a failed download. */
function withoutScene(){lost=true;close();root.classList.add('still');}
canvas.addEventListener('webglcontextlost',withoutScene);
// The code and the models do not wait for the answer.
const code=import('./scene').then(scene=>{mark('code');const kit=scene.loadKit();kit.catch(()=>{});return {createCity:scene.createCity,shareCard:scene.shareCard,loadKit:scene.loadKit,kit:kit as typeof kit|null};});code.catch(()=>{});

let wanted:FeedState|null=null,shown='',opening:Promise<void>|null=null;
const key=(state:FeedState)=>JSON.stringify([state.buildings,state.counted,state.changed]);
async function build({buildings,counted,changed}:FeedState){
  const scene=await code,kit=scene.kit??scene.loadKit();scene.kit=null;const governor=createGovernor(level);
  const next=await scene.createCity(canvas,{buildings,counted,kit,level,labels,balloon,signOf:building=>signOf(building,page.language(),changed,follows(building)),followed,marked:[changed?.fresh?.slot,changed?.grown?.slot].filter(slot=>slot!==undefined),amountOf:event=>amount(event,page.language()),ownOf:event=>ownLabel(event,page.language()),phone:innerWidth<760,calm:matchMedia('(prefers-reduced-motion:reduce)').matches});
  if(lost)return next.dispose();city=next;next.flag(followed);next.house(!!address);dispatcher=createDispatcher(next);if(page.hour()!==1)next.setHour(page.hour());
  next.onPick(picked=>{if(picked)explore();page.choose(picked);if(!picked)return;if('slot' in picked)visit(picked.slot);else next.follow(picked.event.hash);});
  driveEarly();await next.ready;if(city!==next)return;mark('ready');
  // Opened from the search or the list before there was a camera.
  const slot=page.slot();if(slot!==null)visit(slot);
  let clock=0,first=()=>{};const drawn=new Promise<void>(done=>{first=done;});
  next.onFrame(raw=>{
    first();if(city!==next)return;const dt=test.frame??raw;tick(Math.min(raw,.06));
    // The first seconds still load and compile; they say nothing about the device.
    if((clock+=Math.min(dt,.1))<2)return;const verdict=governor.frame(dt);if(verdict==='lower'){next.lower();level=next.level();}else if(verdict==='give-up')withoutScene();
  });
  // The picture gives way only once the first frame is on the canvas.
  moving=true;next.start();await drawn;if(city!==next)return;mark('moving');root.classList.add('moving');
}
/** A new list of buildings is a new city: it is built again behind the picture, so no vehicle stands at a wrong address. */
const open=()=>opening??=(async()=>{try{do{const state=wanted!;shown=key(state);close();await build(state);}while(!lost&&key(wanted!)!==shown);}finally{opening=null;}})();

let replaying:boolean|null=null;
feed.onChange(state=>{
  const replay=state.mode==='recording';if(replaying!==null&&replay!==replaying){early=[];dispatcher?.clear();city?.clear();page.forget();}replaying=replay;
  wanted=state;arrived();const changed=key(state)!==shown;if(changed&&shown)page.choose(null);page.state(state);if(changed&&!lost&&!opening)void open().catch(withoutScene);
  // Without a city nothing is built again, so the list on the page is the one that is shown.
  if(lost)shown=key(state);
});
// Whoever comes back may have followed something in the Terminal, or signed out.
document.addEventListener('visibilitychange',()=>{feed.hidden(document.hidden);if(document.hidden)return keepLook();owed=page.balloon()==='none'?lastLook():told;void askFollowed();void askHouse();void askMember();});void feed.start();void askFollowed();const housed=askHouse();void askMember();
// A page opened in a background tab is never told that it is hidden.
feed.hidden(document.hidden);

// Read by the browser tests and the measurements, which run against the real build on this computer.
if(local)Object.assign(window,{__city:{get city(){return city;},open,draw:()=>city?.draw(),close(){const {geometries=0,textures=0}=close()?.inspect()??{};return {geometries,textures};}}});
