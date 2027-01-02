import recordingUrl from './assets/recording.json?url';
import {BUILD_MS,GUEST,HOUSE,type CityAnswer,type CityBuilding,type CityEvent,type CityFollowing,type CityHome,type CityOwn} from './contract';
import {createFeed,type FeedState} from './feed';
import {addressIn,cityPath,guestOf,placeFor,type Guest} from './guest';
import {cityLanguage} from './language';
import {createPage} from './page';
import type {createDispatcher} from './dispatcher';
import type {CityScene} from './scene';
import {findNamed,readSearch,terminalUrl} from './search';
import {markOwn} from './traffic';
import {amount} from './words';

const STORED='carpan-language',root=document.documentElement,mark=(name:string)=>performance.mark(`city:${name}`);
// An address with a # belongs to the Terminal; a server never sees that part.
if(root.classList.contains('welcome')&&location.hash)location.replace(`/arc${location.hash}`);
let stored:unknown=null;try{stored=localStorage.getItem(STORED);}catch{/* Private browsing */}
/** `frame` replaces the time between frames, so the speed of a test computer decides nothing. */
type Test={level?:number;frame?:number};
const local=['127.0.0.1','localhost'].includes(location.hostname),test:Test=local?(window as unknown as {__cityTest?:Test}).__cityTest??{}:{};
const canvas=document.getElementById('city') as HTMLCanvasElement,labels=document.getElementById('labels')!,balloon=document.getElementById('away')!;
let /** Grows with every search, and when the reader goes on to something else. */searches=0,city:CityScene|null=null,dispatcher:ReturnType<typeof createDispatcher>|null=null,/** For what piled up while nobody looked. */behind=(_:{event:CityEvent;late:number}[])=>{},lost=false,level=test.level??0,/** The building that the welcome names. */greeted:number|null=null,/** The card of the address of the page is not open yet, and the reader did not go on. */due=false;

const page=createPage(cityLanguage(new URLSearchParams(location.search).get('lang'),stored,navigator.languages),{
  search:text=>void search(text),calm:()=>{searches++;due=false;},visit:slot=>visit(slot),home:()=>city?.home(),leave:()=>leave(),follow:address=>void follow(address),hour:value=>city?.setHour(value),
  share:building=>void code.then(({openCard})=>{if(city&&wanted)return openCard(city,building,wanted.counted,page.language());}).catch(()=>{}),
  greet:slot=>{greeted=slot;city?.greet(slot);},open:address=>{searched=address;explore(cityPath(location.search,address));void openSearched();},
  language(next){try{localStorage.setItem(STORED,next);}catch{/* Private browsing */}city?.rename();},
});
function visit(slot:number){city?.visit(slot,slot===HOUSE&&page.tall());}
// The picture and the words stand on their own: a city that cannot be drawn leaves them in place.
void document.querySelector<HTMLImageElement>('#still img')!.decode().catch(()=>{}).then(()=>requestAnimationFrame(()=>mark('picture')));

const read=async(url:string)=>{const reply=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(8000)});if(!reply.ok)throw Object.assign(Error(String(reply.status)),{status:reply.status});return await reply.json() as CityAnswer;};
/** What belongs to the reader; everything else is asked without saying who asks. */
const ofReader=(url:string,more?:RequestInit)=>fetch(url,{credentials:'same-origin',signal:AbortSignal.timeout(8000),...more});
/** The welcome page is counted apart (`open=0`); exploring from there opens the city, once (`open=1`). */
let opened=!root.classList.contains('welcome');
const feed=createFeed({now:()=>performance.now(),ask:open=>read(`/api/arc/city${open?'?open='+ +opened:''}`),recording:()=>read(recordingUrl)});

/* ---------- The buildings that the reader follows ---------- */
let followed:ReadonlySet<string>=new Set(),turn=0;const follows=(building:CityBuilding)=>followed.has(building.address.toLowerCase());
/** Apart from the feed, which never says who asks. Without an answer the city stays as it is. */
async function askFollowed(){
  const mine=++turn;
  try{
    const reply=await ofReader('/api/arc/city/following');if(!reply.ok)return;
    const next=new Set((await reply.json() as CityFollowing).addresses.map(address=>address.toLowerCase()));if(mine!==turn||next.size===followed.size&&[...next].every(address=>followed.has(address)))return;
    followed=next;page.follows(next);city?.flag(next);void seat();
  }catch{/* Asked for again when the page is seen again. */}
}

/** Only whether somebody is signed in; null until it is known. */
let member:boolean|null=null;
async function askMember(){
  try{const reply=await ofReader('/api/auth/status');if(reply.ok)page.signedIn(member=(await reply.json() as {authenticated?:unknown}).authenticated===true);}catch{/* The way to sign in stays. */}
}

/** Waits in this tab only while somebody goes to sign in. It is taken out before it is used, and a link cannot put it there. */
const WISH='carpan-city-follow';
function takeWish():string|null{try{const wish=sessionStorage.getItem(WISH);sessionStorage.removeItem(WISH);return wish;}catch{/* Private browsing */return null;}}
/** The reader may look at something else by the time of an answer. */
function signIn(address:string){page.asking(address,null);if(page.slot()!==GUEST||guest?.address!==address)return;try{sessionStorage.setItem(WISH,address);}catch{/* Private browsing: one more press after the sign-in. */}location.assign(`/login?next=${encodeURIComponent(cityPath(location.search,address))}`);}
async function follow(address:string){
  page.asking(address,'busy');if(member===false)await askMember();if(member===false)return signIn(address);let status=0;
  try{status=(await ofReader('/api/arc/following',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contractAddress:address})})).status;}catch{/* Said below. */}
  if(status===401)return signIn(address);
  // The address was read whole before, so the only thing that can be wrong is a full list.
  if(status!==200)return page.asking(address,status===400?'followFull':'followFailed');await askFollowed();page.asking(address,null);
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
    const reply=await ofReader(`/api/arc/city/home${asked?`?since=${asked.at}`:''}`);if(!reply.ok)return;const next=await reply.json() as CityHome;if(mine!==look)return;
    // Somebody else looked last on this device.
    if(asked?.who&&next.address&&!next.address.endsWith(asked.who)){owed=NEVER;return await askHouse();}
    const moved=next.address!==address,held=holding();if(moved){owns.clear();early=early.map(({event:{own:_,...event},moment})=>({event,moment}));city?.house(false);dispatcher?.forget();address=next.address;}
    for(const item of next.events){owns.delete(item.hash);owns.set(item.hash,item);}for(const hash of owns.keys()){if(owns.size<=2000)break;owns.delete(hash);}
    if(next.counted){record={at:next.counted.to,clock:performance.now()};owed=null;}if(asked&&next.away?.in.count){told=asked;glances=0;}
    city?.house(!!address);page.house(next);if(moved)settle(held);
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
  if((taken[0]?.late??0)>3)behind(taken);else dispatcher.add(taken.map(item=>item.event));dispatcher.step(dt);
}
function driveEarly(){const now=performance.now(),list=early;early=[];if(city&&dispatcher)behind(list.map(({event,moment})=>({event,late:(now-moment)/1000})));}
// Without a moving city the words go on by themselves.
let moving=false;setInterval(()=>{if(!moving&&!document.hidden)tick(.25);},250);

/* ---------- The welcome in front of the city ---------- */
function explore(path='/city'){if(!root.classList.contains('welcome'))return false;history.pushState(null,'',path);page.welcome(false);if(!opened){opened=true;feed.open();}return true;}
document.getElementById('explore')!.addEventListener('click',event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();explore();});
addEventListener('popstate',()=>{const home=!location.pathname.startsWith('/city');if(home!==root.classList.contains('welcome'))page.welcome(home);turnTo(home?null:addressIn(location.search));});

/* ---------- The search ---------- */
/** The buildings and the reader's house, or what is known of them after a few seconds. */
let arrived=()=>{};const listed=new Promise<void>(done=>{arrived=done;}),PATIENCE=4000,/** An answer that is at hand says nothing in between. */QUIET=300;
const known=()=>Promise.race([Promise.all([listed,housed]),new Promise(done=>setTimeout(done,PATIENCE))]);
async function search(text:string){
  const mine=++searches,asked=readSearch(text);if(asked.kind==='empty')return page.puzzled();
  if(asked.kind==='address'||asked.kind==='name'){
    const slow=setTimeout(()=>{if(mine===searches)page.searching(true);},QUIET);await known();
    const named=asked.kind==='name'?findNamed(asked.value,wanted?.buildings??[]):null,place=asked.kind==='address'?await lookUp(asked.value):named;clearTimeout(slow);if(mine!==searches)return;page.searching(false);
    if(place){
      // What is open stands in the address of the page, but never the reader's own house.
      searched='guest' in place?place.guest.address:wanted!.buildings.find(item=>item.slot===place.slot)?.address.toLowerCase()??null;const path=cityPath(location.search,searched);if(!explore(path)&&location.pathname+location.search!==path)history.pushState(null,'',path);
      arriveAt(place);if('slot' in place)void seat();return;
    }
  }
  const url=terminalUrl(asked);if(url)location.assign(url);else page.puzzled();
}

/* ---------- The building of an address without a place in the list ---------- */
let /** It stands in the address of the page. */searched=addressIn(location.search),guest:Guest|null=null,/** Who stands there or is on the way. */seated:string|null=null,/** The first answers are in, or late. */ready=false;
/** Says nothing about who asks. */
async function readGuest(address:string):Promise<Guest>{
  try{const reply=await fetch(`/api/arc/city/building?address=${address}`,{credentials:'omit',signal:AbortSignal.timeout(PATIENCE)});if(reply.ok)return {...await reply.json() as Guest,address};}catch{/* The card says so. */}
  return {address,name:null,level:'address',source:null,count:null,counted:null,unread:true};
}
/** The last 24 hours went on while nobody looked. */
async function refreshGuest(){const old=guest;if(!old)return;const next=await readGuest(old.address);if(guest===old&&!next.unread)stand(next);}
function stand(next:Guest|null){guest=next;seated=next?.address??null;city?.guest(next);page.guest(next);}
/** The place of an address, once the list of buildings is known. */
const spot=(value:string)=>placeFor(value,wanted!.buildings,address);
/** Gives the place to whom it belongs now. */
async function seat(){
  if(!ready||!wanted)return;const next=guestOf(searched,[...followed],wanted.buildings,address);if(next===seated&&!guest?.unread)return;
  // Whoever has a place of their own by now does not wait for the next one.
  if(!next||guest&&'slot' in spot(guest.address))stand(null);if(!next)return;seated=next;const told=await readGuest(next);if(seated===next)stand(told);
}
/** What stands at an address; null while the list of buildings is not known. */
async function lookUp(value:string):Promise<{slot:number}|{guest:Guest}|null>{
  if(!wanted)return null;const now=spot(value);if('slot' in now)return now;
  // The list or the house may have changed in the meantime.
  const told=guest?.address===value&&!guest.unread?guest:await readGuest(value),place=spot(value);return 'slot' in place?place:{guest:told};
}
function arriveAt(place:{slot:number}|{guest:Guest}){if('guest' in place)stand(place.guest);page.found('slot' in place?place.slot:GUEST);}
/** Opens the card of the building that the address of the page names. */
async function openSearched(){const mine=++searches,value=searched;if(!value)return;due=true;if(!ready)await known();const place=await lookUp(value);if(mine===searches&&place)arriveAt(place);}
/** The back and forward buttons. */
function turnTo(next:string|null){if(next===searched)return;searches++;due=false;searched=next;if(next)return void openSearched();if(page.slot()!==null){page.choose(null);city?.home();}void seat();}
/** Back to the whole city: what was only searched for goes. */
function leave(){city?.home();if(!searched)return;searched=null;if(addressIn(location.search))history.pushState(null,'',cityPath(location.search,null));void seat();}
/** The address whose card is open, when that is the guest's or the one in the address of the page. */
function holding():string|null{const slot=page.slot();if(slot===GUEST)return guest?.address??null;return slot!==null&&searched&&wanted&&(spot(searched) as {slot?:number}).slot===slot?searched:null;}
/** After the list or the house changed: an open card goes with its address to the place that it has now. */
function settle(held:string|null){
  if(held&&wanted){const place=spot(held);if('slot' in place){if(place.slot!==page.slot()){page.choose(place);visit(place.slot);}}else if(page.slot()!==GUEST){page.choose(null);void openSearched();}}void seat();
}

/* ---------- The 3D view ---------- */
function close(){const old=city;city=null;dispatcher=null;moving=false;root.classList.remove('moving');old?.dispose();return old;}
/** No graphics card, a device that is too slow, or a failed download. */
function withoutScene(){lost=true;close();root.classList.add('still');}
canvas.addEventListener('webglcontextlost',withoutScene);
// The code and the models do not wait for the answer.
const code=import('./scene').then(scene=>{mark('code');const kit=scene.loadKit();kit.catch(()=>{});return {...scene,kit:kit as typeof kit|null};});code.catch(()=>{});

let wanted:FeedState|null=null,shown='',opening:Promise<void>|null=null;
const key=(state:FeedState)=>JSON.stringify([state.buildings,state.counted,state.changed]);
async function build({buildings,counted,changed}:FeedState){
  const scene=await code,kit=scene.kit??scene.loadKit();scene.kit=null;const governor=scene.createGovernor(level);
  const next=await scene.createCity(canvas,{buildings,counted,kit,level,labels,balloon,signOf:building=>scene.signOf(building,page.language(),changed,follows(building)),followed,marked:[changed?.fresh?.slot,changed?.grown?.slot].filter(slot=>slot!==undefined),amountOf:event=>amount(event,page.language()),ownOf:event=>scene.ownLabel(event,page.language()),phone:innerWidth<760,calm:matchMedia('(prefers-reduced-motion:reduce)').matches});
  if(lost)return next.dispose();city=next;next.flag(followed);next.house(!!address);next.guest(guest);next.greet(greeted);const sent=dispatcher=scene.createDispatcher(next);behind=taken=>scene.catchUp(next,sent,taken);if(page.hour()!==1)next.setHour(page.hour());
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
  const held=holding();wanted=state;arrived();const changed=key(state)!==shown;if(changed&&shown&&!held)page.choose(null);page.state(state);settle(held);if(changed&&ready&&due)void openSearched();if(changed&&!lost&&!opening)void open().catch(withoutScene);
  // Without a city nothing is built again, so the list on the page is the one that is shown.
  if(lost)shown=key(state);
});
// Whoever comes back may have followed something in the Terminal, or signed out.
document.addEventListener('visibilitychange',()=>{feed.hidden(document.hidden);if(document.hidden)return keepLook();owed=page.balloon()==='none'?lastLook():told;void askFollowed();void askHouse();void askMember();void refreshGuest();});void feed.start();void askFollowed();const housed=askHouse(),wish=takeWish();void askMember().then(()=>{if(member&&wish&&wish===searched)void follow(wish);});
// The page may come back as it was left, on the way to the sign-in.
addEventListener('pageshow',event=>{if(event.persisted)takeWish();});
void known().then(()=>{ready=true;if(searched)void openSearched();else void seat();});
// A page opened in a background tab is never told that it is hidden.
feed.hidden(document.hidden);

// Read by the browser tests and the measurements, which run against the real build on this computer.
if(local)Object.assign(window,{__city:{get city(){return city;},open,draw:()=>city?.draw(),close(){const {geometries=0,textures=0}=close()?.inspect()??{};return {geometries,textures};}}});
