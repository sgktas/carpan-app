import {readFileSync} from 'node:fs';
import {expect,test,type Page} from '@playwright/test';
import {HOUSE,type CityAnswer,type CityAway,type CityBuilding,type CityChange,type CityEvent,type CityHome,type CityOwn} from '../src/city/contract';
import {place,sentence} from '../src/city/words';
import {mockApi,openAs,Refusal} from './support/api';
import {laterFiles} from './support/built';

/* One after another at the lowest quality: these tests are about what is told, not about the speed of the computer. */
test.setTimeout(120_000);
const RECORDED=JSON.parse(readFileSync(new URL('../src/city/assets/recording.json',import.meta.url),'utf8')) as CityAnswer,T=RECORDED.events[0].at,known=new Map(RECORDED.events.map(event=>[event.hash,event]));
type Seen={hash:string;state:string;slot:number|null;y:number;event:CityEvent};
type Scene={inspect():{vehicles:(Seen&{event:CityEvent})[];trains:number;badNumbers:number;signs:{slot:number;box:number[]|null}[];flags:{slot:number;at:[number,number]}[];house:[number,number]|null};screenOf(hash:string):[number,number]|null;warm(seconds:number):void};
type Hook={__city:{city:Scene|null};__cityTest:object};
/** The recorded minutes told as if they happened now. */
const live=(more:Partial<CityAnswer>={})=>{const began=Date.now();return ():CityAnswer=>{const at=T+100+Math.floor((Date.now()-began)/1000);return {buildings:RECORDED.buildings,counted:RECORDED.counted,head:{block:1,at},age:1,events:RECORDED.events.filter(event=>event.at<=at&&event.at>at-60),...more};};};
const moving=(page:Page)=>page.waitForFunction(()=>document.documentElement.classList.contains('moving'),null,{timeout:60_000}),links=(page:Page,part:string)=>page.locator(`#acts a[href*="${part}"]`);
const zone=(page:Page)=>page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone);
const NO_HOUSE:CityHome={address:null,count:null,counted:null,events:[]};
async function openCity(page:Page,answer:()=>unknown,{language='en',flat=false,followed=()=>({addresses:[]}),house=()=>NO_HOUSE}:{language?:'tr'|'en';flat?:boolean;/** What the reader follows. */followed?:()=>unknown;/** The house of the reader. */house?:(call?:unknown)=>unknown}={}){
  const errors:string[]=[];page.on('pageerror',error=>errors.push(String(error)));
  await page.addInitScript(off=>{(window as unknown as Hook).__cityTest={level:3,frame:1/60};if(off)HTMLCanvasElement.prototype.getContext=()=>null;},flat);
  await mockApi(page,{'/arc/city':answer,'/arc/city/following':followed,'/arc/city/home':house});await openAs(page,'/city',{language});if(flat)await expect(page.locator('html')).toHaveClass(/still/);else await moving(page);return errors;
}

test('a vehicle opens its own transaction in the Terminal',async({page})=>{
  const errors=await openCity(page,live()),tz=await zone(page);let opened=0;
  for(let k=0;k<12&&opened<3;k++){
    // The nearest vehicle to the tap is the one that opens; in thick traffic that can be a neighbour, but never a mixture.
    const at=await page.evaluate(n=>{const {city}=(window as unknown as Hook).__city;const spots=city!.inspect().vehicles.map(car=>city!.screenOf(car.event.hash)).filter(p=>p&&p[0]>420&&p[0]<900&&p[1]>260&&p[1]<480);return spots[n%Math.max(1,spots.length)]??null;},k*7);
    if(!at)continue;await page.mouse.click(at[0],at[1]);const link=links(page,'/arc/tx/');if(!await link.count()){await page.keyboard.press('Escape');continue;}
    const hash=(await link.getAttribute('href'))!.split('/').pop()!,event=known.get(hash)!;expect(event).toBeDefined();
    await expect(page.locator('#say')).toHaveText(sentence(event,'en'));await expect(page.locator('#rows')).toContainText(place(event,RECORDED.buildings,'en',tz));opened++;await page.keyboard.press('Escape');await expect(link).toHaveCount(0);await page.waitForTimeout(2000);
  }
  expect(opened).toBe(3);expect(errors).toEqual([]);
});

test('a building tells its name level, count and covered time',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true});
  const open=async(name:string)=>{await page.getByRole('button',{name:'Binalar'}).click();await page.locator('#buildings').getByRole('button',{name}).click();};
  await open('Circle Gateway');await expect(page.locator('#rows')).toHaveText(/28 işlem, 28 Aralık 2026, 15\.12–15\.21 UTC.*Bu ad resmi kaynakta yazıyor\./s);await expect(page.getByRole('link',{name:'Adın kaynağı'})).toHaveAttribute('href','https://docs.arc.io/arc/references/contract-addresses');
  await open('PerpSettlement');await expect(page.locator('#rows')).toContainText('Kontratın adı. Projesi doğrulanmadı.');await expect(page.getByRole('link',{name:'Adın kaynağı'})).toHaveCount(0);
  await open('0x03a1…7b75');await expect(page.locator('#rows')).toContainText('Bu binanın sahibi bilinmiyor.');await expect(page.getByRole('link',{name:"Terminal'de aç"})).toHaveAttribute('href','/arc/addresses/0x03a13352ef67977d1601ec1276e9bc27c0ee7b75');
});

test('a new building list never mixes with the old one',async({page})=>{
  // Two of the busiest addresses change places in the second answer.
  const swapped:CityBuilding[]=RECORDED.buildings.map(b=>b.slot===10?{...RECORDED.buildings[11],slot:10}:b.slot===11?{...RECORDED.buildings[10],slot:11}:b),old=live(),fresh=live({buildings:swapped});let late=false;
  // The first city is seen before the new list comes, however slowly it opened.
  const errors=await openCity(page,()=>late?fresh():old());
  const wrong=(list:CityBuilding[])=>page.evaluate(homes=>{const cars=(window as unknown as Hook).__city.city!.inspect().vehicles.filter(car=>car.slot!==null);return {some:cars.length,wrong:cars.filter(car=>homes[car.slot!]!==car.event.to!.toLowerCase()).length};},list.map(b=>b.address.toLowerCase()));
  const before=await wrong(RECORDED.buildings);expect(before.some).toBeGreaterThan(10);expect(before.wrong).toBe(0);late=true;
  await page.waitForFunction(()=>!document.documentElement.classList.contains('moving'),null,{timeout:30_000});await expect(page.locator('#still img')).toBeVisible();await moving(page);
  await expect.poll(async()=>(await wrong(swapped)).some,{timeout:30_000}).toBeGreaterThan(0);expect((await wrong(swapped)).wrong).toBe(0);expect(errors).toEqual([]);
});

test('the latest sentence is there while the 3D code still loads',async({page})=>{
  const held=laterFiles('city.html').filter(name=>name.endsWith('.js'));await mockApi(page,{'/arc/city':live()});await page.route(url=>held.some(name=>url.pathname.endsWith(name)),()=>{});await openAs(page,'/city',{language:'en'});
  await expect(page.locator('#rows p')).toHaveText(/, \d\d:\d\d:\d\d$/);await expect(page.getByRole('status')).toHaveText('Live, about 20 seconds behind');await expect(page.locator('#legend b').first()).toHaveText(/\d/);
  await expect(page.locator('html')).not.toHaveClass(/moving/);
});

test('without the 3D view the ten newest transactions are listed live',async({page})=>{
  const errors=await openCity(page,live(),{flat:true}),tz=await zone(page),list=page.locator('#latest a');await expect(list).toHaveCount(10);
  const read=()=>list.evaluateAll(items=>items.map(item=>({hash:item.getAttribute('href')!.split('/').pop()!,href:item.getAttribute('href'),text:item.textContent}))),first=await read();
  for(const {hash,href,text} of first){const event=known.get(hash)!;expect(href).toBe(`/arc/tx/${hash}`);expect(text).toBe(sentence(event,'en')+place(event,RECORDED.buildings,'en',tz));}
  expect(new Set(first.map(item=>item.hash)).size).toBe(10);await expect.poll(async()=>(await read())[0].hash,{timeout:20_000}).not.toBe(first[0].hash);expect(errors).toEqual([]);
});

test('an outage says so and live returns by itself',async({page})=>{
  let down=true;const back=live(),status=page.getByRole('status');await openCity(page,()=>down?new Refusal(503,'closed'):back(),{language:'tr',flat:true});
  await expect(status).toHaveText('Canlı veri şu anda yok. 28 Aralık 2026 kaydı oynuyor.');await page.getByRole('button',{name:'EN'}).click();await expect(status).toHaveText('No live data right now. Playing a recording from December 28, 2026.');
  await expect(page.locator('#latest a')).toHaveCount(10);expect(await page.locator('body').innerText()).not.toMatch(/\bLive\b/);
  down=false;await expect(status).toHaveText('Live, about 20 seconds behind',{timeout:45_000});await page.getByRole('button',{name:'TR'}).click();await expect(status).toHaveText('Canlı, yaklaşık 20 saniye geriden');
});

test('money leaving Arc drives out over the bridge, only arrivals ride the train',async({page})=>{
  const money=(n:number,say:'in'|'out')=>({hash:`0x${String(n).padStart(64,'0')}`,block:n,at:T-25,say,coin:'USDC',units:5e10,to:RECORDED.buildings[2].address}),answer:CityAnswer={buildings:RECORDED.buildings,counted:null,head:{block:9,at:T},age:0,events:[money(1,'in'),money(2,'out')] as CityEvent[]};
  await openCity(page,()=>answer);
  const seen=await page.evaluate(()=>{const {city}=(window as unknown as Hook).__city,out={says:[] as string[],trains:0,high:0};for(let k=0;k<80;k++){const now=city!.inspect();out.trains=Math.max(out.trains,now.trains);for(const car of now.vehicles){out.says.push(car.event.say);out.high=Math.max(out.high,car.y);}city!.warm(.5);}return {...out,says:[...new Set(out.says)]};});
  expect(seen.says).toEqual(['out']);expect(seen.trains).toBe(1);expect(seen.high).toBeGreaterThan(4);
});

test('the keyboard reaches every building and Escape goes back',async({page})=>{
  await openCity(page,live(),{flat:true});const all=page.getByRole('button',{name:'Buildings'}),names=page.locator('#buildings button');
  await all.click();await expect(page.locator('#buildings p')).toHaveText('Transactions, December 28, 2026, 15:12–15:21 UTC');await expect(page.getByRole('button',{name:'Circle Gateway 28'})).toBeVisible();await all.click();
  await all.focus();await page.keyboard.press('Enter');await expect(all).toHaveAttribute('aria-expanded','true');await expect(names).toHaveCount(21);
  // The invitation to a house comes first.
  const reached:string[]=[];for(let k=0;k<30&&reached.length<22;k++){await page.keyboard.press('Tab');const text=await page.evaluate(()=>document.activeElement?.closest('#buildings')?document.activeElement.textContent:null);if(text)reached.push(text);}
  expect(new Set(reached).size).toBe(22);expect(reached[0]).toBe('Link your wallet');await page.keyboard.press('Enter');await expect(page.locator('#caption')).toBeFocused();await expect(page.locator('html')).toHaveClass(/held/);await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:/Open in Terminal|Source of the name/}).first()).toBeFocused();
  await page.keyboard.press('Escape');await expect(page.locator('html')).not.toHaveClass(/held/);await expect(all).toBeFocused();
  await page.keyboard.press('Enter');await page.keyboard.press('Escape');await expect(page.locator('#buildings')).toBeHidden();await expect(all).toBeFocused();
});

for(const language of ['tr','en'] as const)test(`390 px: no sideways scroll, nothing covers the caption (${language})`,async({page})=>{
  await page.setViewportSize({width:390,height:844});await openCity(page,()=>new Refusal(503,'closed'),{language});
  const check=async()=>{const seen=await page.evaluate(()=>{const box=(q:string)=>{const r=document.querySelector(q)!.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};};return {wide:document.documentElement.scrollWidth,caption:box('#caption'),aside:box('aside'),header:box('header'),langs:box('.langs'),title:box('h1')};});
    expect(seen.wide).toBeLessThanOrEqual(390);expect(seen.header.bottom).toBeLessThan(seen.caption.top);expect(seen.caption.bottom).toBeLessThanOrEqual(seen.aside.top);expect(seen.aside.bottom).toBeLessThanOrEqual(844);for(const item of [seen.caption,seen.aside,seen.header]){expect(item.left).toBeGreaterThanOrEqual(0);expect(item.right).toBeLessThanOrEqual(390);}
    // The middle of every word in the caption is really on top.
    expect(await page.evaluate(()=>[...document.querySelectorAll('#acts>*')].every(item=>{const r=item.getBoundingClientRect(),top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return item.contains(top);}))).toBe(true);};
  await check();await page.locator('#all').click();await page.locator('#buildings button').filter({hasText:'ERC-4337 EntryPoint'}).click();await expect(page.locator('#acts>*')).toHaveCount(4);await check();
});

test('a building can be shared as a picture, and the page credits its models',async({page})=>{
  const errors=await openCity(page,live(),{language:'tr'});await page.getByRole('button',{name:'Binalar'}).click();await page.locator('#buildings button').filter({hasText:'Circle Gateway'}).click();
  await page.getByRole('button',{name:'Paylaşım kartı'}).click();const card=page.getByRole('dialog');await expect(card).toBeVisible();
  const picture=await card.locator('img').evaluate(async(image:HTMLImageElement)=>{await image.decode();const blob=await(await fetch(image.src)).blob();return {width:image.naturalWidth,height:image.naturalHeight,type:blob.type,size:blob.size};});
  expect(picture).toMatchObject({width:1200,height:630,type:'image/jpeg'});expect(picture.size).toBeGreaterThan(20_000);await expect(card.locator('img')).toHaveAttribute('alt',/Circle Gateway, 28 işlem, 28 Aralık 2026/);
  await expect(card.getByRole('link',{name:'Resmi indir'})).toHaveAttribute('download','carpan-city-circle-gateway.jpg');await page.keyboard.press('Escape');await expect(card).toBeHidden();await expect(page.locator('#say')).toHaveText('Circle Gateway');
  await expect(page.locator('#notes')).toContainText("Çarpan'ın bağımsız projesidir. Arc ya da Circle'ın resmi ürünü değildir.");await expect(page.locator('#notes')).toContainText('değiştirildi');expect(await page.locator('#notes a').count()).toBeGreaterThanOrEqual(4);expect(errors).toEqual([]);
});

test('without the 3D view an open building stays open after the list has changed',async({page})=>{
  let asked=0;const back=live({counted:{from:T-7200,to:T}});await openCity(page,()=>asked++?back():new Refusal(503,'closed'),{language:'en',flat:true});
  await expect(page.getByRole('status')).toHaveText('Live, about 20 seconds behind',{timeout:45_000});
  await page.getByRole('button',{name:'Buildings'}).click();await page.locator('#buildings button').filter({hasText:'Circle Gateway'}).click();
  const before=asked;await expect.poll(()=>asked,{timeout:40_000}).toBeGreaterThan(before+1);await page.waitForTimeout(500);await expect(page.locator('#say')).toHaveText('Circle Gateway');
});

test('the camera goes home when the recording starts while a building is open',async({page})=>{
  let down=false;const good=live({changed:CHANGED});await openCity(page,()=>down?{...good(),head:null,age:null,events:[]}:good());await expect(changes(page)).toBeVisible();
  const eye=()=>page.evaluate(()=>((window as unknown as {__city:{city:{inspect():{camera:number[]}}}}).__city.city.inspect().camera)),home=await eye();
  await page.getByRole('button',{name:'Buildings'}).click();await page.locator('#buildings button').filter({hasText:'Circle Gateway'}).click();
  const away=async()=>{const now=await eye();return Math.hypot(...now.map((v,k)=>v-home[k]));};await expect.poll(away).toBeGreaterThan(20);
  down=true;await expect(page.getByRole('status')).toContainText('No live data right now.',{timeout:30_000});await expect.poll(away,{timeout:20_000}).toBeLessThan(6);await expect(changes(page)).toBeHidden();await expect(page.locator('#caption')).toBeVisible();
});

test('a page opened in a background tab asks once and not again until it is seen',async({page})=>{
  let asked=0;const good=live();await page.addInitScript(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>!(window as unknown as {seen?:boolean}).seen});HTMLCanvasElement.prototype.getContext=()=>null;});
  await mockApi(page,{'/arc/city':()=>{asked++;return good();}});await openAs(page,'/city',{language:'en'});await page.waitForTimeout(13_000);expect(asked).toBe(1);
  await page.evaluate(()=>{(window as unknown as {seen:boolean}).seen=true;document.dispatchEvent(new Event('visibilitychange'));});await expect.poll(()=>asked).toBe(2);
});

const GROWN=RECORDED.buildings.find(b=>b.address.startsWith('0x03a1'))!;
const CHANGED:CityChange={day:Date.UTC(2026,11,29)/1000,fresh:{slot:14,was:1},grown:{slot:GROWN.slot,was:GROWN.count!-5},paid:{hash:`0x${'9'.repeat(64)}`,at:Date.UTC(2026,11,29,8,38)/1000,coin:'USDC',units:26_578_028_000_000}};
const changes=(page:Page)=>page.locator('#changes');

test('what changed since yesterday leads to the building and to the payment, and can be closed',async({page})=>{
  const errors=await openCity(page,live({changed:CHANGED}),{language:'tr'}),rows=changes(page).locator('li>*');
  await expect(changes(page).getByRole('heading')).toHaveText('Dünden beri ne değişti');await expect(rows).toHaveCount(3);await expect(changes(page).locator('p')).toHaveText('29 Aralık 2026 (UTC), bir önceki günle karşılaştırıldı.');await expect(page.locator('#caption')).toBeHidden();
  await expect(rows.nth(2)).toHaveAttribute('href',`/arc/tx/${CHANGED.paid!.hash}`);
  await rows.nth(1).focus();await page.keyboard.press('Enter');await expect(page.locator('#say')).toHaveText('0x03a1…7b75');await expect(page.locator('#rows')).toContainText('Önceki güne göre 5 işlem fazla');await expect(changes(page)).toBeHidden();
  await page.keyboard.press('Escape');await expect(changes(page)).toBeVisible();await expect(rows.nth(1)).toBeFocused();
  await page.getByRole('button',{name:'EN',exact:true}).click();await expect(changes(page).getByRole('heading')).toHaveText('What changed since yesterday');await expect(rows.first()).toContainText('New building:');
  await changes(page).getByRole('button',{name:'Close'}).click();await expect(changes(page)).toBeHidden();await expect(page.locator('#caption')).toBeVisible();await expect(page.locator('#caption')).toBeFocused();
  // The next answers tell the same day, which stays closed.
  await page.waitForTimeout(11_000);await expect(changes(page)).toBeHidden();expect(errors).toEqual([]);
});

test('without a comparison, or without the 3D view, the page is as before',async({page,context})=>{
  await openCity(page,live({changed:null}));await expect(changes(page)).toBeHidden();await expect(page.locator('#caption')).toBeVisible();
  const flat=await context.newPage();await openCity(flat,live({changed:CHANGED}),{flat:true});await expect(flat.locator('#latest')).toBeVisible();await expect(changes(flat)).toBeHidden();
});

for(const [width,height] of [[390,844],[375,660],[844,390],[768,1024],[1024,768],[1440,860]] as const)test(`what changed fits ${width} by ${height}`,async({page})=>{
  await page.setViewportSize({width,height});await openCity(page,live({changed:CHANGED}),{language:'tr'});await page.waitForTimeout(1500);
  const seen=await page.evaluate(()=>{const box=(q:string)=>{const r=document.querySelector(q)!.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,shown:r.width>0};};return {wide:document.documentElement.scrollWidth,changes:box('#changes'),caption:box('#caption'),aside:box('aside'),header:box('header'),views:box('.views'),covered:[...document.querySelectorAll('#changes li>*,#changes>button')].filter(item=>{const r=item.getBoundingClientRect();return r.width>0&&!item.contains(document.elementFromPoint(r.left+20,r.top+r.height/2));}).length};});
  expect(seen.wide).toBeLessThanOrEqual(width);expect(seen.changes.shown).toBe(height>500);expect(seen.caption.shown).toBe(height<=500);if(!seen.changes.shown)return;
  expect(seen.covered).toBe(0);expect(seen.changes.top).toBeGreaterThan(Math.max(seen.header.bottom,width<760?seen.views.bottom:0));expect(seen.changes.bottom).toBeLessThanOrEqual(height);
  if(width<760)expect(seen.changes.bottom).toBeLessThanOrEqual(seen.aside.top);else expect(seen.changes.right).toBeLessThanOrEqual(seen.aside.left);
});

for(const [width,height,fresh] of [[1440,860,14],[393,660,12]] as const)test(`the roofs of both buildings say so in the first view, ${width} by ${height}`,async({page})=>{
  await page.setViewportSize({width,height});await openCity(page,live({changed:{...CHANGED,fresh:{slot:fresh,was:1}}}),{language:'tr'});
  // After the first flight, both stand free of the words on the page and of each other.
  await expect.poll(()=>page.evaluate(slots=>{
    const boxes=(window as unknown as Hook).__city.city!.inspect().signs.filter(sign=>slots.includes(sign.slot)).map(sign=>sign.box),words=[...document.querySelectorAll('header>:not(.views),.views,#changes li>*,#changes h2')].map(item=>item.getBoundingClientRect()).map(r=>[r.left,r.top,r.right,r.bottom]);
    const apart=(a:number[],b:number[])=>a[0]>=b[2]||a[2]<=b[0]||a[1]>=b[3]||a[3]<=b[1];return boxes.length===2&&boxes.every((box,n)=>!!box&&box[0]>=0&&box[2]<=innerWidth&&words.every(word=>apart(box,word))&&(n===0||apart(box,boxes[0]!)));
  },[fresh,GROWN.slot]),{timeout:20_000}).toBe(true);
});

/* An address without a name, a contract that only names itself, and one that has no building. */
const NAMELESS=GROWN,CONTRACT=RECORDED.buildings.find(b=>b.level==='contract')!,NOWHERE=`0x${'e5'.repeat(20)}`,mine=(page:Page)=>page.locator('#mine');
const flags=(page:Page)=>page.evaluate(()=>(window as unknown as Hook).__city.city!.inspect().flags.map(flag=>flag.slot).sort((a,b)=>a-b));
const bothSlots=[NAMELESS.slot,CONTRACT.slot].sort((a,b)=>a-b);

test('followed buildings carry a flag, lead the list and say so on their card',async({page})=>{
  const errors=await openCity(page,live(),{language:'tr',followed:()=>({addresses:[NOWHERE,NAMELESS.address,CONTRACT.address]})});await expect.poll(()=>flags(page)).toEqual(bothSlots);
  // The address without a name has a sign only because it is followed, and it is read in the first view.
  await expect.poll(()=>page.evaluate(slot=>!!(window as unknown as Hook).__city.city!.inspect().signs.find(sign=>sign.slot===slot)?.box,NAMELESS.slot)).toBe(true);
  await page.getByRole('button',{name:'Binalar'}).click();await expect(mine(page).getByRole('heading')).toHaveText('Takip ettiklerin');await expect(mine(page).locator('li')).toHaveCount(2);await expect(page.locator('#buildings li')).toHaveCount(21);
  const away=mine(page).getByRole('link');await expect(away).toHaveText('Takip ettiğin 1 adresin şehirde binası yok. Terminal’de gör');await expect(away).toHaveAttribute('href','/arc?view=following');
  await mine(page).getByRole('button',{name:CONTRACT.name!}).click();await expect(page.locator('#rows p').first()).toHaveText('Takip ediyorsun');await expect(page.locator('#rows')).toContainText('Kontratın adı. Projesi doğrulanmadı.');
  await page.getByRole('button',{name:'EN',exact:true}).click();await expect(page.locator('#rows p').first()).toHaveText('You follow this building');await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Buildings'}).click();await expect(mine(page).getByRole('heading')).toHaveText('You follow');await expect(away).toHaveText('1 address you follow has no building here. See it in the Terminal');
  await page.locator('#buildings>ol button').first().click();await expect(page.locator('#rows')).not.toContainText('You follow');expect(errors).toEqual([]);
});

test('whoever follows nothing, or cannot be told, sees the city as it was',async({page,context})=>{
  const plain=async(tab:Page,followed:()=>unknown)=>{const errors=await openCity(tab,live(),{followed});await tab.getByRole('button',{name:'Buildings'}).click();await expect(tab.locator('#buildings>ol li')).toHaveCount(21);await expect(mine(tab)).toBeHidden();expect(await flags(tab)).toEqual([]);expect(errors).toEqual([]);};
  await plain(page,()=>({addresses:[]}));await plain(await context.newPage(),()=>new Refusal(503,'closed'));
});

test('a building followed in another tab gets its flag on return, and signing out takes it away',async({page})=>{
  let list:string[]=[],asked=0;const errors=await openCity(page,live(),{language:'tr',followed:()=>{asked++;return {addresses:list};}}),back=()=>page.evaluate(()=>{for(const hidden of [true,false]){Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});document.dispatchEvent(new Event('visibilitychange'));}});
  await page.evaluate(()=>{(window as unknown as {first:unknown}).first=(window as unknown as Hook).__city.city;});expect(await flags(page)).toEqual([]);
  list=[NAMELESS.address,CONTRACT.address];await back();await expect.poll(()=>flags(page)).toEqual(bothSlots);const sign=()=>page.evaluate(slot=>!!(window as unknown as Hook).__city.city!.inspect().signs.find(item=>item.slot===slot)?.box,NAMELESS.slot);await expect.poll(sign).toBe(true);
  list=[];await back();await expect.poll(()=>flags(page)).toEqual([]);await expect.poll(sign).toBe(false);
  // The city was not built again for it, and nothing asks while nobody comes and goes.
  expect(await page.evaluate(()=>(window as unknown as {first:unknown}).first===(window as unknown as Hook).__city.city)).toBe(true);expect(asked).toBe(3);expect(errors).toEqual([]);
});

test('without the 3D view the followed buildings lead the list and say so',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true,followed:()=>({addresses:[NAMELESS.address]})});await page.getByRole('button',{name:'Binalar'}).click();
  await expect(mine(page).locator('li')).toHaveCount(1);await expect(mine(page).getByRole('link')).toBeHidden();await mine(page).getByRole('button').click();await expect(page.locator('#rows p').first()).toHaveText('Takip ediyorsun');
});

test('a tap on the flag opens its building',async({page})=>{
  await openCity(page,live(),{followed:()=>({addresses:[NAMELESS.address]})});await expect.poll(()=>flags(page)).toEqual([NAMELESS.slot]);await page.waitForTimeout(1500);
  const [x,y]=await page.evaluate(()=>(window as unknown as Hook).__city.city!.inspect().flags[0].at);await page.mouse.click(x,y);await expect(page.locator('#say')).toHaveText('0x03a1…7b75');
});

/** The arch, the domed hall, and two towers. */
const PICTURED=RECORDED.buildings.filter(b=>[0,2,5,11].includes(b.slot));
test('no picture for a share card shows a flag',async({page})=>{
  await openCity(page,live(),{language:'tr',followed:()=>({addresses:PICTURED.map(b=>b.address)})});await expect.poll(async()=>(await flags(page)).length).toBe(PICTURED.length);await page.waitForTimeout(1500);
  // The blue of the cloth is nowhere else in the evening light; with the flags left in, every one of these pictures shows hundreds of such dots.
  const blue=await page.evaluate(()=>{
    const city=(window as unknown as {__city:{city:{inspect():{flags:{slot:number}[]};photo(slot:number,w:number,h:number):HTMLCanvasElement}}}).__city.city;
    return city.inspect().flags.map(({slot})=>{const d=city.photo(slot,1200,630).getContext('2d')!.getImageData(0,0,1200,630).data;let n=0;for(let k=0;k<d.length;k+=4)if(d[k+2]>200&&d[k+2]-d[k]>110)n++;return n;});
  });
  expect(blue).toEqual(PICTURED.map(()=>0));
  await page.getByRole('button',{name:'Binalar'}).click();await mine(page).getByRole('button',{name:'Circle Gateway'}).click();await page.getByRole('button',{name:'Paylaşım kartı'}).click();const image=page.getByRole('dialog').locator('img');await expect(image).toBeVisible();
  expect(await image.getAttribute('alt')).not.toContain('Takip');await page.keyboard.press('Escape');expect(await flags(page)).toHaveLength(PICTURED.length);
});

for(const [width,height] of [[1440,860],[390,844]] as const)test(`the flag and its name stand clear of each other, ${width} by ${height}`,async({page})=>{
  await page.setViewportSize({width,height});await openCity(page,live(),{language:'tr',followed:()=>({addresses:[NAMELESS.address,NOWHERE]})});
  await expect.poll(()=>page.evaluate(slot=>{const seen=(window as unknown as Hook).__city.city!.inspect(),box=seen.signs.find(sign=>sign.slot===slot)?.box,at=seen.flags[0]?.at;return !!box&&!!at&&at[0]>0&&at[0]<innerWidth&&(at[1]>box[3]||at[0]<box[0]||at[0]>box[2]||at[1]<box[1]);},NAMELESS.slot),{timeout:20_000}).toBe(true);
  await page.locator('#all').click();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);const box=(await page.locator('#buildings').boundingBox())!;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);
});

test('only the private questions say who asks',async({page,context,baseURL})=>{
  await context.addCookies([{name:'who',value:'reader',url:baseURL!,httpOnly:true,sameSite:'Lax'}]);const told=new Map<string,Promise<string|null>>();
  page.on('request',request=>{const {pathname}=new URL(request.url());if(pathname.startsWith('/api/arc/city')&&!told.has(pathname))told.set(pathname,request.headerValue('cookie'));});
  await openCity(page,live(),{flat:true});await expect.poll(()=>told.size).toBe(3);for(const path of ['following','home'])expect(await told.get(`/api/arc/city/${path}`)).toContain('who=reader');expect(await told.get('/api/arc/city')).toBeNull();
});

/* The reader's own house. */
const WALLET=`0x${'c4'.repeat(20)}`,PAYER=`0x${'d5'.repeat(20)}`,own=(page:Page)=>page.locator('#own'),houseAt=(page:Page)=>page.evaluate(()=>(window as unknown as Hook).__city.city!.inspect().house);
const HOME:CityHome={address:WALLET,count:3,counted:{from:T-86_400,to:T},events:[]};
const comeBack=(page:Page)=>page.evaluate(()=>{for(const hidden of [true,false]){Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});document.dispatchEvent(new Event('visibilitychange'));}});
/** One payment of the reader among nothing else, told by both answers. */
function payment(way:'in'|'out',to:string){
  const hash=`0x${'7'.repeat(64)}`,event:CityEvent={hash,block:1,at:T-19,say:'moved',coin:'USDC',units:9e9,to},mark:CityOwn={hash,way,coin:'USDC',units:250e6,other:PAYER};
  return {hash,answer:():CityAnswer=>({buildings:RECORDED.buildings,counted:null,head:{block:1,at:T},age:0,events:[event]}),house:():CityHome=>({...HOME,events:[mark]})};
}

test('the reader finds the own house in the city, first in the list, and only the reader is told',async({page})=>{
  const errors=await openCity(page,live(),{language:'tr',house:()=>HOME});await expect.poll(()=>houseAt(page)).not.toBeNull();
  await expect.poll(()=>page.evaluate(slot=>!!(window as unknown as Hook).__city.city!.inspect().signs.find(sign=>sign.slot===slot)?.box,HOUSE)).toBe(true);
  await page.getByRole('button',{name:'Binalar'}).click();await expect(own(page).getByRole('button')).toHaveText('Evin 0xc4c4…c4c4');await expect(page.locator('#buildings li')).toHaveCount(21);await own(page).getByRole('button').click();
  await expect(page.locator('#say')).toHaveText('Evin');await expect(page.locator('#rows p')).toHaveText(['0xc4c4…c4c4','Son 24 saatte 3 işlem','Bu evi yalnız sen görüyorsun.']);
  await expect(links(page,'/arc/addresses/')).toHaveAttribute('href',`/arc/addresses/${WALLET}`);await expect(page.getByRole('button',{name:'Paylaşım kartı'})).toHaveCount(0);
  await page.getByRole('button',{name:'EN',exact:true}).click();await expect(page.locator('#rows p')).toHaveText(['0xc4c4…c4c4','3 transactions in the last 24 hours','Only you can see this house.']);
  await page.keyboard.press('Escape');await expect(page.locator('html')).not.toHaveClass(/held/);
  // A tap on the house itself opens it too, unless a vehicle passes right there.
  await page.waitForTimeout(2500);await expect.poll(async()=>{await page.keyboard.press('Escape');const [x,y]=(await houseAt(page))!;await page.mouse.click(x,y);return page.locator('#say').textContent();},{timeout:30_000}).toBe('Your house');expect(errors).toEqual([]);
});

test('money for the reader comes to the house and says so',async({page})=>{
  const {hash,answer,house}=payment('in',RECORDED.buildings[0].address);await openCity(page,answer,{language:'tr',house});
  await expect(page.locator('#labels .own')).toHaveText('Sana 250 USDC');await expect(page.locator('#labels .own')).toBeVisible();await expect(page.locator('#say')).toHaveText('Sana 250 USDC geldi');await expect(page.locator('#rows p')).toHaveText(/^Gönderen 0xd5d5…d5d5, /);
  const near=await page.evaluate(id=>{const {city}=(window as unknown as Hook).__city;for(let k=0;k<300;k++){const car=city!.inspect().vehicles.find(one=>one.event.hash===id);if(!car)return null;if(car.state==='parked')return car.slot;city!.warm(.5);}return null;},hash);expect(near).toBe(HOUSE);
});

test('what the reader sends leaves from the house',async({page})=>{
  const {hash,answer,house}=payment('out',RECORDED.buildings[0].address);await openCity(page,answer,{house});
  await expect(page.locator('#say')).toHaveText('250 USDC left your wallet');await expect(page.locator('#rows p')).toHaveText(/^To 0xd5d5…d5d5, /);await expect(page.locator('#labels .own')).toHaveText('From you: 250 USDC');
  const slot=await page.evaluate(id=>(window as unknown as Hook).__city.city!.inspect().vehicles.find(car=>car.event.hash===id)?.slot,hash);expect(slot).toBe(RECORDED.buildings[0].slot);
});

test('whoever has no wallet is invited, and an answer that fails says nothing',async({page,context})=>{
  await openCity(page,live(),{language:'tr'});expect(await houseAt(page)).toBeNull();await page.getByRole('button',{name:'Binalar'}).click();
  await expect(own(page).getByRole('heading')).toHaveText('Şehirde senin de evin olsun');await expect(own(page).getByRole('link',{name:'Cüzdanını bağla'})).toHaveAttribute('href','/settings?tab=security#account');
  const tab=await context.newPage(),errors=await openCity(tab,live(),{house:()=>new Refusal(503,'closed')});await tab.getByRole('button',{name:'Buildings'}).click();await expect(tab.locator('#buildings>ol li')).toHaveCount(21);await expect(own(tab)).toBeHidden();expect(errors).toEqual([]);
});

test('signing out takes the house, its card and its words away, and signing in brings it without a new city',async({page})=>{
  const paid=payment('in',RECORDED.buildings[0].address);let now:CityHome=paid.house();const errors=await openCity(page,paid.answer,{language:'tr',house:()=>now});
  await page.evaluate(()=>{(window as unknown as {first:unknown}).first=(window as unknown as Hook).__city.city;});await expect(page.locator('#labels .own')).toBeVisible();
  await page.getByRole('button',{name:'Binalar'}).click();await own(page).getByRole('button').click();await expect(page.locator('#say')).toHaveText('Evin');
  now=NO_HOUSE;await comeBack(page);await expect.poll(()=>houseAt(page)).toBeNull();await expect(page.locator('html')).not.toHaveClass(/held/);await expect(page.locator('#labels .own')).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toMatch(/Evin\b|Sana 250|0xc4c4|0xd5d5/);expect(await page.evaluate(()=>(window as unknown as Hook).__city.city!.inspect().vehicles.some(car=>!!car.event.own))).toBe(false);
  now=HOME;await comeBack(page);await expect.poll(()=>houseAt(page)).not.toBeNull();expect(await page.evaluate(()=>(window as unknown as {first:unknown}).first===(window as unknown as Hook).__city.city)).toBe(true);expect(errors).toEqual([]);
});

test('without the 3D view the house leads the list and opens its card',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true,house:()=>HOME});await page.getByRole('button',{name:'Binalar'}).click();await own(page).getByRole('button').click();await expect(page.locator('#say')).toHaveText('Evin');
  await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Binalar'})).toBeFocused();
});

test('no picture for a share card shows the house',async({page})=>{
  await openCity(page,()=>({...live()(),events:[]}),{house:()=>HOME});await expect.poll(()=>houseAt(page)).not.toBeNull();await page.waitForTimeout(1500);
  // The same moment, with and without a house: only rounding may differ, a few of 756,000 values.
  const differ=await page.evaluate(({slots,house})=>{
    type Studio={photo(slot:number,w:number,h:number):HTMLCanvasElement|null;house(on:boolean):void};const city=(window as unknown as {__city:{city:Studio}}).__city.city,shot=(slot:number)=>city.photo(slot,600,315)!.getContext('2d')!.getImageData(0,0,600,315).data;
    if(city.photo(house,600,315))return ['the house has a picture'];const withHouse=slots.map(shot);city.house(false);return slots.map((slot,n)=>{const plain=shot(slot);return withHouse[n].reduce((sum,value,k)=>sum+Number(Math.abs(value-plain[k])>2),0);});
  },{slots:[0,2,3,4,6,10,12],house:HOUSE});expect(differ.filter(n=>typeof n!=='number'||n>60)).toEqual([]);
});

for(const [width,height] of [[1440,860],[390,844],[375,660]] as const)test(`the house and its name stand clear of the words, ${width} by ${height}`,async({page})=>{
  await page.setViewportSize({width,height});await openCity(page,live(),{language:'tr',house:()=>HOME});
  await expect.poll(()=>page.evaluate(slot=>{
    const seen=(window as unknown as Hook).__city.city!.inspect(),box=seen.signs.find(sign=>sign.slot===slot)?.box,at=seen.house;if(!box||!at||at[0]<0||at[0]>innerWidth)return false;
    return [...document.querySelectorAll('#caption,aside,header')].map(item=>item.getBoundingClientRect()).every(r=>at[0]<r.left||at[0]>r.right||at[1]<r.top||at[1]>r.bottom);
  },HOUSE),{timeout:25_000}).toBe(true);
  await page.locator('#all').click();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);await own(page).getByRole('button').click();await page.waitForTimeout(500);
  const [caption,aside]=[(await page.locator('#caption').boundingBox())!,(await page.locator('aside').boundingBox())!];if(width<760)expect(caption.y+caption.height).toBeLessThanOrEqual(aside.y);
});

test('on a phone the label of an own payment is never cut by the edge',async({page})=>{
  await page.setViewportSize({width:390,height:844});const {answer,house}=payment('in',RECORDED.buildings[0].address);await openCity(page,answer,{language:'tr',house});await expect(page.locator('#labels .own')).toBeVisible();
  // The whole way, looked at every frame while the label shows.
  const cut=await page.evaluate(async()=>{const bad:number[]=[];let seen=0;for(let k=0;k<400;k++){await new Promise(done=>requestAnimationFrame(done));const item=document.querySelector<HTMLElement>('#labels .own');if(!item||item.style.visibility==='hidden')continue;const r=item.getBoundingClientRect();if(!r.width)continue;seen++;if(r.left<0||r.right>innerWidth)bad.push(Math.round(r.left));}return {seen:seen>20,bad:bad.slice(0,5)};});
  expect(cut).toEqual({seen:true,bad:[]});
});

test('a reader whose address is one of the buildings has both, and the money goes to the house',async({page})=>{
  const mine=RECORDED.buildings[0],{hash,answer,house}=payment('in',mine.address);await openCity(page,answer,{language:'tr',house:()=>({...house(),address:mine.address.toLowerCase()})});await expect.poll(()=>houseAt(page)).not.toBeNull();
  expect(await page.evaluate(id=>(window as unknown as Hook).__city.city!.inspect().vehicles.find(car=>car.event.hash===id)?.slot,hash)).toBe(HOUSE);
  await page.getByRole('button',{name:'Binalar'}).click();await expect(own(page).getByRole('button')).toContainText('Evin');await expect(page.locator('#buildings>ol li')).toHaveCount(21);
});

test('a payment that comes while the city is open finds the house',async({page})=>{
  const {hash,answer,house}=payment('in',RECORDED.buildings[0].address);let opened=0;const later=()=>opened>0&&Date.now()-opened>4000;
  // Both answers learn of it after the page was opened, eight seconds before it is due to drive.
  await openCity(page,()=>later()?{...answer(),head:{block:2,at:T+10},events:[{...answer().events[0],block:2,at:T}]}:{...answer(),events:[]},{language:'tr',house:()=>later()?house():HOME});opened=Date.now();
  await expect(page.locator('#labels .own')).toHaveText('Sana 250 USDC',{timeout:35_000});await expect(page.locator('#say')).toHaveText('Sana 250 USDC geldi');expect(await page.evaluate(id=>(window as unknown as Hook).__city.city!.inspect().vehicles.find(car=>car.event.hash===id)?.slot,hash)).toBe(HOUSE);
});

test('the invitation leads a guest to a page that offers to sign in',async({page,context})=>{
  await openCity(page,live(),{language:'tr',flat:true});await page.getByRole('button',{name:'Binalar'}).click();const href=await own(page).getByRole('link',{name:'Cüzdanını bağla'}).getAttribute('href'),tab=await context.newPage();
  await mockApi(tab);await openAs(tab,href!,{language:'tr'});await expect(tab.getByText('Hesap ayarlarını görmek için giriş yap.')).toBeVisible();await expect(tab.locator('.carpan-settings-card').getByRole('button',{name:'Giriş yap'})).toBeVisible();
});

/* What came to the house while the reader was away. */
const balloon=(page:Page)=>page.locator('#away'),CAME:CityAway={since:T-8*3600,in:{count:4,usdc:480e6,eurc:0},out:{count:1,usdc:60e6,eurc:0},newest:[250e6,180e6,30e6].map((units,n)=>({hash:`0x${String(n+1).repeat(64)}`,coin:'USDC',units,other:PAYER,at:T-(n+1)*600}))};
/** Answers like the server: what came is told only to a reader who says when they last looked. */
const visitor=(away:CityAway|null=CAME)=>{const asked:(string|null)[]=[];return {asked,house:(call?:unknown)=>{const since=new URL((call as {path:string}).path,'http://x').searchParams.get('since');asked.push(since);return since===null?HOME:{...HOME,away};}};};
const look=(page:Page)=>page.evaluate(()=>localStorage.getItem('carpan-city-look'));

for(const [width,height] of [[1440,860],[390,844],[375,660]] as const)test(`the house tells what came while the reader was away, ${width} by ${height}`,async({page})=>{
  await page.setViewportSize({width,height});const errors=await openCity(page,live({changed:CHANGED}),{language:'tr',house:visitor().house}),phone=width<760;
  await expect(balloon(page)).toBeVisible({timeout:30_000});await expect(balloon(page)).toHaveText('Sen yokken 4 ödeme geldi Toplam 480 USDC');await page.waitForTimeout(2500);
  // On a phone what changed in the city would hide the house, so it waits.
  if(phone)await expect(changes(page)).toBeHidden();else await expect(changes(page)).toBeVisible();
  const [box,at]=[(await balloon(page).boundingBox())!,(await houseAt(page))!];expect(box.x).toBeGreaterThanOrEqual(8);expect(box.x+box.width).toBeLessThanOrEqual(width-8);expect(box.y+box.height).toBeLessThan(at[1]);expect(at[0]).toBeGreaterThan(box.x);expect(at[0]).toBeLessThan(box.x+box.width);
  const meets=await page.evaluate(()=>{const b=document.getElementById('away')!.getBoundingClientRect(),hits=(l:number,t:number,r:number,d:number)=>b.left<r&&b.right>l&&b.top<d&&b.bottom>t;return {words:[...document.querySelectorAll('header>*,.views,.tools,#caption,#changes li>*,aside')].map(item=>item.getBoundingClientRect()).filter(r=>r.width&&hits(r.left,r.top,r.right,r.bottom)).length,signs:(window as unknown as Hook).__city.city!.inspect().signs.filter(s=>s.box&&hits(s.box[0],s.box[1],s.box[2],s.box[3])).length};});expect(meets).toEqual({words:0,signs:0});
  await balloon(page).click();await expect(page.locator('#say')).toHaveText('Sen yokken 4 ödeme geldi');await expect(balloon(page)).toBeHidden();await expect(page.locator('#rows li')).toHaveCount(3);await expect(page.locator('#rows li').first()).toHaveText(/^250 USDC Gönderen 0xd5d5…d5d5, \d\d\.\d\d$/);
  await expect(page.locator('#rows li a').first()).toHaveAttribute('href',`/arc/tx/${CAME.newest[0].hash}`);await expect(page.locator('#rows')).toContainText('1 ödeme daha, Terminal’de gör');await expect(page.locator('#rows')).toContainText('1 ödeme de cüzdanından çıktı: 60 USDC.');
  await page.waitForTimeout(3000);const [caption,aside,house]=[(await page.locator('#caption').boundingBox())!,(await page.locator('aside').boundingBox())!,(await houseAt(page))!];
  if(phone){expect(caption.y+caption.height).toBeLessThanOrEqual(aside.y);expect(house[1]).toBeLessThan(caption.y);expect(caption.y).toBeGreaterThan(150);}else expect(caption.x+caption.width).toBeLessThan(aside.x);
  // The house is asked again every five seconds; that takes the keyboard from nothing.
  await page.locator('#rows li a').first().focus();await page.waitForTimeout(6000);await expect(page.locator('#rows li a').first()).toBeFocused();
  await page.getByRole('button',{name:'EN',exact:true}).click();await expect(page.locator('#say')).toHaveText('4 payments came while you were away');
  await page.keyboard.press('Escape');await expect(balloon(page)).toBeHidden();await expect(changes(page)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);expect(errors).toEqual([]);
});

test('the last look is kept on the device and asked about at the next visit',async({page})=>{
  const {asked,house}=visitor(null);await openCity(page,live(),{language:'tr',house});expect(asked[0]).toBe('0');await expect(balloon(page)).toBeHidden();
  await expect.poll(()=>look(page),{timeout:30_000}).toMatch(/^\d{10}\.c4c4$/);const kept=Number((await look(page))!.split('.')[0]);expect(kept).toBeGreaterThanOrEqual(T);expect(kept).toBeLessThan(T+120);expect(asked.slice(1).every(since=>since===null)).toBe(true);
  asked.length=0;await page.reload();await expect.poll(()=>Number(asked.find(since=>since!==null)??0),{timeout:30_000}).toBeGreaterThanOrEqual(T);
});

test('a look of somebody else on this device counts for nothing',async({page})=>{
  await page.addInitScript(at=>{localStorage.setItem('carpan-city-look',`${at}.ffff`);},T-500);const {asked,house}=visitor();await openCity(page,live(),{language:'tr',flat:true,house});
  await expect(balloon(page)).toBeVisible();expect(asked.slice(0,2)).toEqual([String(T-500),'0']);
});

test('a balloon that was hardly seen is told again, and one that was read is not',async({page})=>{
  const {asked,house}=visitor();await page.setViewportSize({width:390,height:660});await openCity(page,live(),{language:'tr',flat:true,house});await expect(balloon(page)).toBeVisible();
  await expect(page.locator('#latest li:visible')).toHaveCount(7);const [box,title]=[(await balloon(page).boundingBox())!,(await page.locator('#latest h2').boundingBox())!];expect(box.y+box.height).toBeLessThanOrEqual(title.y);await comeBack(page);await expect.poll(()=>asked.filter(since=>since!==null)).toEqual(['0','0']);expect(await look(page)).toBeNull();
  await balloon(page).click();await expect(page.locator('#say')).toHaveText('Sen yokken 4 ödeme geldi');await page.keyboard.press('Escape');await comeBack(page);await expect.poll(()=>look(page)).not.toBeNull();await expect.poll(()=>asked.filter(since=>since!==null).length).toBe(3);expect(Number(asked.filter(since=>since!==null)[2])).toBeGreaterThanOrEqual(T);
});

test('signing out takes the balloon away, and without a payment there is none',async({page,context})=>{
  let gone=false;const {house}=visitor(),errors=await openCity(page,live(),{language:'tr',house:call=>gone?NO_HOUSE:house(call)});await expect(balloon(page)).toBeVisible({timeout:30_000});gone=true;await comeBack(page);await expect(balloon(page)).toBeHidden();expect(await page.locator('#away').textContent()).toBe(' ');
  const tab=await context.newPage();await openCity(tab,live(),{language:'tr',flat:true,house:visitor({...CAME,in:{count:0,usdc:0,eurc:0},newest:[]}).house});await tab.getByRole('button',{name:'Binalar'}).click();await expect(own(tab)).toBeVisible();await expect(balloon(tab)).toBeHidden();
  await own(tab).getByRole('button').click();await expect(tab.locator('#say')).toHaveText('Evin');expect(errors).toEqual([]);
});
