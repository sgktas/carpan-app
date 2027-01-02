import {expect,test,type Page} from '@playwright/test';
import {GUEST,type CityChange,type CityGuest} from '../src/city/contract';
import {countLine,nameOf,words} from '../src/city/words';
import {MEMBER,Refusal,mockApi,openAs,type Call} from './support/api';
import {laterFiles} from './support/built';
import {RECORDED,T,live,openCity,type Hook as CityHook} from './support/city';

// nginx gives this file for the plain address (server/releaseNginx.test.ts); here it is opened by its own name.
const HOME='/welcome.html',NOW=1_798_470_000,ANSWER={buildings:[],counted:null,head:{block:1,at:NOW},age:0,events:[{hash:'0x'+'a'.repeat(64),at:NOW-21,block:1,say:'sent',coin:'USDC',units:5_000_000_000,to:null}]};
const hero=(page:Page)=>page.locator('#hero'),asks=(page:Page)=>{const list:string[]=[];page.on('request',request=>{const url=new URL(request.url());if(url.pathname==='/api/arc/city')list.push(url.search);});return list;};
const hold=async(page:Page)=>{const held=laterFiles('city.html').filter(name=>name.endsWith('.js'));await page.route(url=>held.some(name=>url.pathname.endsWith(name)),()=>{});};

test('a first visitor reads what this is and can go on before the 3D code came',async({page})=>{
  await hold(page);await mockApi(page,{'/arc/city':ANSWER});await openAs(page,HOME,{language:'tr'});
  await expect(page.getByRole('heading',{level:1})).toHaveCount(1);await expect(page.getByRole('heading',{level:1})).toHaveText(/Arc ağında\sşu\san ne\soluyor\?/);await expect(page).toHaveTitle('Carpan — Arc Finance, Terminal & Ecosystem');
  await expect(page.getByRole('link',{name:'Terminal’i aç'})).toHaveAttribute('href','/arc');await expect(page.getByRole('link',{name:'Giriş yap'})).toHaveAttribute('href','/?login=1');
  await expect(page.getByText("Çarpan'ın bağımsız projesidir. Arc ya da Circle'ın resmi ürünü değildir.")).toBeVisible();await expect(page.locator('#pace')).toHaveText('Canlı, yaklaşık 20 saniye geriden');
  // Google's review of the sign-in asks for the privacy page on the home page.
  for(const [name,path] of [['Hakkında','/about'],['Gizlilik','/privacy'],['Şartlar','/terms']])await expect(page.locator('#links').getByRole('link',{name})).toHaveAttribute('href',path);
  await expect(page.locator('#changes')).toBeHidden();
  for(const hidden of ['#legend','#all','#time','#latest'])await expect(page.locator(hidden)).toBeHidden();
  await page.getByRole('button',{name:'EN'}).click();await expect(page.getByRole('heading',{level:1})).toHaveText('What is happening on Arc right now?');await expect(page.getByRole('link',{name:'Open the Terminal'})).toBeVisible();
});

test('exploring keeps the page, counts one opening and the back button returns',async({page})=>{
  await hold(page);const list=asks(page);await mockApi(page,{'/arc/city':ANSWER});await openAs(page,HOME,{language:'en'});await expect.poll(()=>list[0]).toBe('?open=0');expect(list).not.toContain('?open=1');
  await page.evaluate(()=>{(window as unknown as {same:boolean}).same=true;});const link=page.getByRole('link',{name:'Explore the city'});await link.focus();await page.keyboard.press('Enter');
  await expect(hero(page)).toBeHidden();await expect(page.getByRole('heading',{level:1,name:'Carpan City'})).toBeVisible();await expect(page.locator('#legend')).toBeVisible();await expect(page.locator('#pace')).toBeVisible();await expect(page.locator('#caption')).toBeFocused();
  expect(new URL(page.url()).pathname).toBe('/city');await expect(page).toHaveTitle('Carpan City — The Arc network, live as a city');await expect.poll(()=>list.filter(search=>search==='?open=1').length,{timeout:3000}).toBe(1);
  await page.goBack();await expect(hero(page)).toBeVisible();await expect(link).toBeFocused();await expect(page).toHaveTitle('Carpan — Arc Finance, Terminal & Ecosystem');expect(await page.evaluate(()=>(window as unknown as {same?:boolean}).same)).toBe(true);
  // Forward again, and exploring once more, is the same visitor.
  await page.goForward();await expect(hero(page)).toBeHidden();await page.goBack();const before=list.length;await link.click();await expect(hero(page)).toBeHidden();await expect.poll(()=>list.length,{timeout:15_000}).toBeGreaterThan(before);expect(list.filter(search=>search==='?open=1')).toHaveLength(1);expect(list.filter(search=>search==='?open=0')).toHaveLength(1);
});

test('the city page itself has no welcome and counts its opening at once',async({page})=>{
  await hold(page);const list=asks(page);await mockApi(page,{'/arc/city':ANSWER});await openAs(page,'/city',{language:'en'});await expect.poll(()=>list[0]).toBe('?open=1');await expect(hero(page)).toBeHidden();await expect(page.locator('#links')).toBeHidden();await expect(page.getByRole('heading',{level:1})).toHaveCount(1);expect(list).not.toContain('?open=0');
});

test('whoever gives up signing in returns to the page they came from, and it is not remembered',async({page})=>{
  // What nginx does: the plain address is this page, one with a task is the app.
  await hold(page);await mockApi(page,{'/arc/city':ANSWER});await page.route(url=>url.pathname==='/'&&!url.search,route=>route.fulfill({path:'.local/e2e-dist/welcome.html',contentType:'text/html'}));
  await openAs(page,'/',{language:'tr'});await page.getByRole('link',{name:'Giriş yap'}).click();await page.waitForURL(url=>url.pathname==='/login');await page.getByRole('button',{name:'Ana sayfa'}).click();await expect(hero(page)).toBeVisible();expect(new URL(page.url()).pathname).toBe('/');
  await page.getByRole('link',{name:'Giriş yap'}).click();await page.waitForURL(url=>url.pathname==='/login');await page.keyboard.press('Escape');await expect(hero(page)).toBeVisible();
  // From inside the app the same button leads to the Terminal, and the next sign-in does not end on the page that was given up.
  await page.goto('/projects');await page.waitForURL(url=>url.pathname==='/login'&&url.search==='?next=%2Fprojects');await page.getByRole('button',{name:'Ana sayfa'}).click();await page.waitForURL(url=>url.pathname==='/arc');
  await page.goto('/?login=1');await page.waitForURL(url=>url.pathname==='/login');expect(new URL(page.url()).search).toBe('?next=%2F');
});

test('an old link with a # goes to the Terminal',async({page})=>{
  await mockApi(page);await openAs(page,`${HOME}#account`,{language:'en'});await page.waitForURL(url=>url.pathname==='/arc'&&url.hash==='#account');
});

test('without 3D the picture, the words and the buttons stay',async({page})=>{
  await page.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});await mockApi(page,{'/arc/city':ANSWER});await openAs(page,HOME,{language:'en'});await expect(page.locator('html')).toHaveClass(/still/);
  await expect(hero(page)).toBeVisible();await expect(page.locator('#still img')).toBeVisible();await expect(page.locator('#latest')).toBeHidden();await expect(page.locator('#say')).toBeVisible();
  await page.getByRole('link',{name:'Explore the city'}).click();await expect(page.locator('#latest')).toBeVisible();await expect(page.locator('#all')).toBeFocused();
});

/* The news of yesterday: the largest payment, until the server no longer tells it. */
const PAID={hash:'0x'+'9'.repeat(64),at:Date.UTC(2026,11,31,13,23,12)/1000,coin:'USDC' as const,units:56_270_000_000_000},CHANGED:CityChange={day:Date.UTC(2026,11,31)/1000,fresh:null,grown:null,paid:PAID},news=(page:Page)=>page.locator('#news'),/** The feed tells the change only with the list it belongs to. */TOLD={...ANSWER,buildings:RECORDED.buildings,counted:RECORDED.counted,changed:CHANGED};
test('the home page tells the largest payment of yesterday and leads to it',async({page})=>{
  await hold(page);await mockApi(page,{'/arc/city':TOLD});await openAs(page,HOME,{language:'tr'});
  await expect(news(page)).toBeVisible();await expect(news(page).locator('small').first()).toHaveText('Dünün en büyük transferi');await expect(news(page).locator('b')).toHaveText('56.270.000 USDC');await expect(news(page).locator('small').last()).toHaveText('31 Aralık, 13.23 UTC. Terminal’de gör');await expect(news(page)).toHaveAttribute('href',`/arc/tx/${PAID.hash}`);
  const y=async(name:string)=>(await page.locator(name).boundingBox())!.y;expect(await y('#hero h1')).toBeLessThan(await y('#news'));expect(await y('#news')).toBeLessThan(await y('#hero>p'));expect(await y('#hero>p')).toBeLessThan(await y('#find'));
  await page.getByRole('button',{name:'EN'}).click();await expect(news(page).locator('small').first()).toHaveText('Yesterday’s largest transfer');await expect(news(page).locator('b')).toHaveText('56,270,000 USDC');await expect(news(page).locator('small').last()).toHaveText('December 31, 13:23 UTC. See it in the Terminal');
  // Inside the city the three lines tell it.
  await page.getByRole('link',{name:'Explore the city'}).click();await expect(news(page)).toBeHidden();await page.goBack();await expect(news(page)).toBeVisible();
  await news(page).click();await page.waitForURL(url=>url.pathname===`/arc/tx/${PAID.hash}`);
});
for(const [language,width] of [['tr',1280],['en',390],['en',320]] as const)test(`the words do not move when the news comes (${language}, ${width})`,async({page})=>{
  await page.setViewportSize({width,height:800});let tell=()=>{};const told=new Promise<void>(done=>{tell=done;});await hold(page);await mockApi(page,{'/arc/city':async()=>{await told;return TOLD;}});await openAs(page,HOME,{language});
  const top=()=>page.locator('#hero h1').evaluate(item=>item.getBoundingClientRect().top);await expect(page.getByRole('heading',{level:1})).toHaveText(words(language).ask);await page.evaluate(()=>document.fonts.ready);await expect(news(page)).toBeHidden();const before=await top();
  tell();await expect(news(page)).toBeVisible();expect(Math.abs(await top()-before)).toBeLessThan(1);
});
for(const [name,answer] of [['a day without a payment',()=>({...TOLD,changed:{...CHANGED,paid:null}})],['no second day yet',()=>({...TOLD,changed:null})],['no answer',()=>new Refusal(503,'closed')],['an outage',()=>({...TOLD,head:null,age:null,events:[]})]] as const)test(`${name}: no news and no empty place for it`,async({page})=>{
  await hold(page);await mockApi(page,{'/arc/city':answer});await openAs(page,HOME,{language:'tr'});await expect.poll(()=>news(page).evaluate(item=>item.getClientRects().length),{timeout:30_000}).toBe(0);await expect(about(page)).toBeVisible();
});

for(const [name,width,height] of [['an old small phone',320,568],['a small phone',360,560],['a phone on its side',667,375],['iPhone 15 on its side',852,340],['a laptop at 200 %',720,400],['iPhone 15 in Safari',393,660],['a phone',390,844],['a tablet',820,1180],['a low laptop',1280,620]] as const)test(`nothing covers anything on ${name}`,async({page})=>{
  await page.setViewportSize({width,height});await hold(page);await mockApi(page,{'/arc/city':TOLD});
  for(const language of ['tr','en'] as const){
    await openAs(page,HOME,{language});await expect(page.locator('#pace')).not.toBeEmpty();
    const seen=await page.evaluate(()=>{const boxes=['#site','.tools','#hero','#caption','#notes'].map(name=>{const {left,top,right,bottom}=document.querySelector(name)!.getBoundingClientRect();return {name,left,top,right,bottom};}),bad:string[]=[];
      for(const box of boxes)if(box.left<0||box.top<0||box.right>innerWidth+.5||box.bottom>innerHeight+.5)bad.push(`${box.name} leaves the screen`);
      boxes.forEach((a,k)=>{for(const b of boxes.slice(k+1))if(a.left<b.right-.5&&b.left<a.right-.5&&a.top<b.bottom-.5&&b.top<a.bottom-.5)bad.push(`${a.name} and ${b.name}`);});if(innerWidth<760&&innerHeight>520)for(const box of boxes)if(!['.tools'].includes(box.name)&&Math.abs(box.left-boxes[0].left)>1)bad.push(`${box.name} starts elsewhere`);if(document.getElementById('hint')!.offsetHeight)bad.push('an empty hint takes room');return bad;});
    expect([language,seen]).toEqual([language,[]]);
  }
});

type Hook={__cityTest:object;__city:{city:{inspect():{vehicles:readonly {event:{hash:string}}[]};screenOf(hash:string):number[]|null}|null}};
test('in the moving city the words stay free, and only a vehicle or a building leads on',async({page})=>{
  test.setTimeout(120_000);await page.setViewportSize({width:1280,height:800});await page.addInitScript(()=>{(window as unknown as Hook).__cityTest={level:3,frame:1/60};});
  const events=Array.from({length:240},(_,k)=>({...ANSWER.events[0],hash:'0x'+k.toString(16).padStart(64,'0'),at:NOW-59+Math.floor(k/4)}));
  await mockApi(page,{'/arc/city':{...TOLD,events}});await openAs(page,HOME,{language:'en'});await page.waitForFunction(()=>document.documentElement.classList.contains('moving'),null,{timeout:60_000});
  const covered=await page.evaluate(async()=>{const bad=new Set<string>();for(let k=0;k<40;k++){await new Promise(done=>setTimeout(done,100));const words=[...document.querySelectorAll('#hero>*,#site>*')].map(item=>item.getBoundingClientRect());
    for(const label of document.querySelectorAll<HTMLElement>('#labels>*')){if(getComputedStyle(label).visibility==='hidden'||+getComputedStyle(label).opacity<.05)continue;const range=document.createRange();range.selectNodeContents(label);const a=range.getBoundingClientRect();if(words.some(b=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom))bad.add(label.textContent!);}}return [...bad];});
  expect(covered).toEqual([]);
  await page.getByRole('heading',{level:1}).click({position:{x:30,y:20}});await expect(hero(page)).toBeVisible();
  await expect(async()=>{const at=await page.evaluate(()=>{const {city}=(window as unknown as Hook).__city;return city!.inspect().vehicles.map(car=>city!.screenOf(car.event.hash)).find(p=>p&&p[0]>760&&p[0]<1200&&p[1]>200&&p[1]<560)??null;});expect(at).not.toBeNull();await page.mouse.click(at![0],at![1]);await expect(hero(page)).toBeHidden({timeout:500});}).toPass({timeout:40_000});
  expect(new URL(page.url()).pathname).toBe('/city');await expect(page.locator('#acts>*').first()).toBeVisible();
  await page.goBack();await expect(hero(page)).toBeVisible();await expect(page.locator('#acts')).toBeHidden();
});

/* Whoever follows a building finds it on the welcome page. */
const X='0x'+'a207'.repeat(10),SHORT='0xa207…a207',GUEST_X:CityGuest={address:X,name:null,level:'address',source:null,count:2,counted:{from:T-86400,to:T}};
const back=(page:Page)=>page.locator('#back'),about=(page:Page)=>page.locator('#hero>p'),mine=(more:Record<string,unknown>={})=>({'/auth/status':MEMBER,'/arc/city/building':(call:Call)=>({...GUEST_X,address:new URLSearchParams(call.path.split('?')[1]).get('address')!}),...more});
const where=(page:Page)=>{const {pathname,search}=new URL(page.url());return pathname+search;};

for(const [language,line] of [['tr','Takip ediyorsun. Son 24 saatte 2 işlem'],['en','Following. 2 transactions in the last 24 hours']] as const)test(`whoever follows a building finds it on the welcome page (${language})`,async({page})=>{
  test.setTimeout(120_000);const errors=await openCity(page,live(),{language,path:HOME,followed:()=>({addresses:[X]}),more:mine()}),w=words(language);
  await expect(back(page).locator('b')).toHaveText(SHORT);await expect(back(page).locator('small')).toHaveText(line);await expect(about(page)).toBeHidden();await expect(page.locator('#enter')).toHaveText(w.account);
  // It stands above the box, as the draft shows.
  expect((await back(page).boundingBox())!.y).toBeLessThan((await page.locator('#find').boundingBox())!.y);
  await expect.poll(()=>page.evaluate(()=>(window as unknown as CityHook).__city.city!.inspect().flags.map(flag=>flag.slot))).toEqual([GUEST]);
  await expect(back(page)).toHaveAttribute('href',`/city?building=${X}`);await back(page).click();await expect(hero(page)).toBeHidden();await expect(page.locator('#say')).toHaveText(SHORT);await expect(page.locator('#rows p').first()).toHaveText(w.mine);expect(where(page)).toBe(`/city?building=${X}`);
  // One press on the back button is enough.
  await page.goBack();await expect(hero(page)).toBeVisible();await expect(back(page)).toBeVisible();expect(where(page)).toBe(HOME);expect(errors).toEqual([]);
});

test('a followed building of the 21 is shown as well',async({page})=>{
  const [older,newest]=RECORDED.buildings.filter(b=>b.name);let asked=0;await openCity(page,live(),{language:'tr',flat:true,path:HOME,followed:()=>({addresses:[newest.address,X,older.address]}),more:mine({'/arc/city/building':()=>{asked++;return GUEST_X;}})});
  // Yesterday is told as yesterday: the two ways of counting never mix.
  await expect(back(page).locator('b')).toHaveText(nameOf(newest,'tr'));await expect(back(page).locator('small')).toHaveText(`Takip ediyorsun. ${countLine(newest,RECORDED.counted,'tr')}`);expect(asked).toBe(1);
  await back(page).click();await expect(page.locator('#say')).toHaveText(nameOf(newest,'tr'));expect(where(page)).toBe(`/city?building=${newest.address.toLowerCase()}`);await page.reload();await expect(page.locator('#say')).toHaveText(nameOf(newest,'tr'));
});

test('a member without follows sees the first page with Account',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true,path:HOME,more:mine()});await expect(page.locator('#enter')).toHaveText('Hesabım');await expect(back(page)).toBeHidden();await expect(about(page)).toHaveText('Adresini ya da kontratını ara, şehirdeki binasını gör. Üyelik gerekmez.');
  await page.getByRole('button',{name:'EN'}).click();await expect(about(page)).toHaveText('Search for your address or contract and see its building. No account needed.');
});

test('without an answer the page is that of a first visit',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true,path:HOME,followed:()=>new Refusal(503,'closed'),more:{'/auth/status':()=>new Refusal(503,'closed')}});await page.waitForTimeout(700);
  await expect(back(page)).toBeHidden();await expect(about(page)).toBeVisible();await expect(page.locator('#enter')).toHaveText('Giriş yap');
});

test('an address that could not be read is shown without a number',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true,path:HOME,followed:()=>({addresses:[X]}),more:mine({'/arc/city/building':()=>new Refusal(503,'closed')})});await expect(back(page).locator('b')).toHaveText(SHORT);await expect(back(page).locator('small')).toHaveText('Takip ediyorsun');
});

for(const [width,height] of [[320,568],[360,560],[393,660],[390,844],[667,375],[852,340],[820,1180],[1280,620],[1440,860]] as const)test(`the row of the followed building covers nothing, ${width} by ${height}`,async({page})=>{
  await page.setViewportSize({width,height});await hold(page);await mockApi(page,{'/arc/city':live({changed:CHANGED}),'/arc/city/following':()=>({addresses:[X]}),'/arc/city/home':{address:null,count:null,counted:null,events:[]},...mine()});
  for(const language of ['tr','en'] as const){
    await openAs(page,HOME,{language});await expect(back(page)).toBeVisible();await expect(page.locator('#pace')).not.toBeEmpty();
    expect([language,await page.evaluate(()=>{const boxes=['#site','.tools','#hero','#caption','#notes'].map(name=>{const {left,top,right,bottom}=document.querySelector(name)!.getBoundingClientRect();return {name,left,top,right,bottom};}),bad:string[]=[];
      for(const box of boxes)if(box.left<0||box.top<0||box.right>innerWidth+.5||box.bottom>innerHeight+.5)bad.push(`${box.name} leaves the screen`);
      boxes.forEach((a,k)=>{for(const b of boxes.slice(k+1))if(a.left<b.right-.5&&b.left<a.right-.5&&a.top<b.bottom-.5&&b.top<a.bottom-.5)bad.push(`${a.name} and ${b.name}`);});return bad;})]).toEqual([language,[]]);
  }
});

/* Both stand together where there is room; on a low phone the news is one line, and on the lowest screens the building goes first. */
for(const [width,height,shown] of [[1440,860,'whole'],[390,780,'whole'],[393,660,'line'],[375,667,'line'],[360,640,'line'],[360,560,'none'],[667,375,'none']] as const)test(`the news beside a followed building, ${width} by ${height}: ${shown}`,async({page})=>{
  await page.setViewportSize({width,height});await hold(page);await mockApi(page,{'/arc/city':live({changed:CHANGED}),'/arc/city/following':()=>({addresses:[X]}),'/arc/city/home':{address:null,count:null,counted:null,events:[]},...mine()});
  for(const language of ['tr','en'] as const){await openAs(page,HOME,{language});await expect(back(page)).toBeVisible();await expect(news(page)).toHaveAttribute('href',`/arc/tx/${PAID.hash}`);
  await expect(news(page)).toBeVisible({visible:shown!=='none'});await expect(news(page).locator('small').last()).toBeVisible({visible:shown==='whole'});if(shown==='none')continue;
  const [row,line]=[(await back(page).boundingBox())!,(await news(page).boundingBox())!];expect(line.y).toBeGreaterThanOrEqual(row.y+row.height);if(shown==='line')expect([language,line.height<30]).toEqual([language,true]);}
});

const upper=(page:Page,slot:number)=>page.evaluate(slot=>{const seen=(window as unknown as CityHook).__city.city!.inspect(),box=seen.signs.find(sign=>sign.slot===slot)?.box,flag=seen.flags.find(item=>item.slot===slot)?.at,top=Math.max(...['#site','.tools'].map(name=>document.querySelector(name)!.getBoundingClientRect().bottom)),low=document.querySelector('#hero h1')!.getBoundingClientRect().top;
  return !!box&&!!flag&&box[0]>=0&&box[2]<=innerWidth&&box[1]>=top&&box[3]<=low&&flag[0]>0&&flag[0]<innerWidth&&flag[1]>top&&flag[1]<low;},slot);
for(const [width,height] of [[393,660],[375,667],[360,640],[360,560],[390,780]] as const)for(const language of ['tr','en'] as const)test(`on a phone the followed building and its name are on the screen, above the words (${width} by ${height}, ${language})`,async({page})=>{
  test.setTimeout(120_000);await page.setViewportSize({width,height});await openCity(page,live({changed:CHANGED}),{language,path:HOME,followed:()=>({addresses:[X]}),more:mine()});await expect.poll(()=>upper(page,GUEST),{timeout:20_000}).toBe(true);
  // The name does not come and go.
  await page.waitForTimeout(1500);expect(await upper(page,GUEST)).toBe(true);
});
test('on a phone every one of the 21 can be greeted',async({page})=>{
  test.setTimeout(240_000);await page.setViewportSize({width:393,height:660});let list=[RECORDED.buildings[0].address];await openCity(page,live({changed:CHANGED}),{language:'tr',path:HOME,followed:()=>({addresses:list}),more:mine()});const hidden:string[]=[];
  for(const building of RECORDED.buildings){
    list=[building.address];await page.evaluate(()=>{for(const hidden of [true,false]){Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});document.dispatchEvent(new Event('visibilitychange'));}});await expect(back(page).locator('b')).toHaveText(nameOf(building,'tr'));
    await expect.poll(()=>upper(page,building.slot),{timeout:8000}).toBe(true).catch(()=>{hidden.push(`${building.slot} ${nameOf(building,'tr')}`);});
  }
  expect(hidden).toEqual([]);
});
test('a computer keeps its view, and with reduced motion a phone does not fly',async({page,context})=>{
  test.setTimeout(120_000);const camera=(tab:Page)=>tab.evaluate(()=>(window as unknown as CityHook).__city.city!.inspect().camera);
  await page.setViewportSize({width:1280,height:800});await page.emulateMedia({reducedMotion:'reduce'});await openCity(page,live(),{path:HOME,more:mine()});await page.waitForTimeout(500);const usual=await camera(page);
  let list:string[]=[];const other=await context.newPage();await other.setViewportSize({width:1280,height:800});await other.emulateMedia({reducedMotion:'reduce'});await openCity(other,live(),{path:HOME,followed:()=>({addresses:[X]}),more:mine()});await expect(back(other)).toBeVisible();await other.waitForTimeout(500);expect((await camera(other)).every((n,k)=>Math.abs(n-usual[k])<.5)).toBe(true);await other.close();
  const phone=await context.newPage();await phone.setViewportSize({width:393,height:660});await phone.emulateMedia({reducedMotion:'reduce'});await openCity(phone,live(),{path:HOME,followed:()=>({addresses:list}),more:mine()});await phone.waitForTimeout(500);const before=await camera(phone);list=[X];
  // Every place that the camera takes until it stands at the building.
  const places=await phone.evaluate(async()=>{const city=(window as unknown as CityHook).__city.city!,seen=new Set([city.inspect().camera.map(Math.round).join()]);for(const hidden of [true,false]){Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});document.dispatchEvent(new Event('visibilitychange'));}const end=performance.now()+15_000;for(let left=30;left&&performance.now()<end;){await new Promise(requestAnimationFrame);seen.add(city.inspect().camera.map(Math.round).join());if(seen.size>1)left--;}return [...seen];});
  expect(places).toHaveLength(2);expect((await camera(phone)).some((n,k)=>Math.abs(n-before[k])>5)).toBe(true);
});
