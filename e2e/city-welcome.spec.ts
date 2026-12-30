import {expect,test,type Page} from '@playwright/test';
import {mockApi,openAs} from './support/api';
import {laterFiles} from './support/built';

// nginx gives this file for the plain address on a first visit (server/releaseNginx.test.ts); here it is opened by its own name.
const HOME='/welcome.html',NOW=1_798_470_000,ANSWER={buildings:[],counted:null,head:{block:1,at:NOW},age:0,events:[{hash:'0x'+'a'.repeat(64),at:NOW-21,block:1,say:'sent',coin:'USDC',units:5_000_000_000,to:null}]};
const hero=(page:Page)=>page.locator('#hero'),asks=(page:Page)=>{const list:string[]=[];page.on('request',request=>{const url=new URL(request.url());if(url.pathname==='/api/arc/city')list.push(url.search);});return list;};
const hold=async(page:Page)=>{const held=laterFiles('city.html').filter(name=>name.endsWith('.js'));await page.route(url=>held.some(name=>url.pathname.endsWith(name)),()=>{});};

test('a first visitor reads what this is and can go on before the 3D code came',async({page})=>{
  await hold(page);await mockApi(page,{'/arc/city':ANSWER});await openAs(page,HOME,{language:'tr'});
  await expect(page.getByRole('heading',{level:1})).toHaveCount(1);await expect(page.getByRole('heading',{level:1})).toHaveText(/Arc ağında\sşu\san ne\soluyor\?/);await expect(page).toHaveTitle('Carpan — Arc Finance, Terminal & Ecosystem');
  await expect(page.getByRole('link',{name:'Terminal’i aç'})).toHaveAttribute('href','/arc');await expect(page.getByRole('link',{name:'Giriş yap'})).toHaveAttribute('href','/?login=1');
  await expect(page.getByText("Çarpan'ın bağımsız projesidir. Arc ya da Circle'ın resmi ürünü değildir.")).toBeVisible();await expect(page.locator('#pace')).toHaveText('Canlı, yaklaşık 20 saniye geriden');
  await expect(page.locator('#changes')).toBeHidden();
  for(const hidden of ['#legend','#all','#time','#latest'])await expect(page.locator(hidden)).toBeHidden();
  await page.getByRole('button',{name:'EN'}).click();await expect(page.getByRole('heading',{level:1})).toHaveText('What is happening on Arc right now?');await expect(page.getByRole('link',{name:'Open the Terminal'})).toBeVisible();
});

test('exploring keeps the page, counts one opening and the back button returns',async({page})=>{
  await hold(page);const list=asks(page);await mockApi(page,{'/arc/city':ANSWER});await openAs(page,HOME,{language:'en'});await expect.poll(()=>list.length).toBeGreaterThan(0);expect(list).not.toContain('?open=1');
  await page.evaluate(()=>{(window as unknown as {same:boolean}).same=true;});const link=page.getByRole('link',{name:'Explore the city'});await link.focus();await page.keyboard.press('Enter');
  await expect(hero(page)).toBeHidden();await expect(page.getByRole('heading',{level:1,name:'Carpan City'})).toBeVisible();await expect(page.locator('#legend')).toBeVisible();await expect(page.locator('#pace')).toBeVisible();await expect(page.locator('#caption')).toBeFocused();
  expect(new URL(page.url()).pathname).toBe('/city');await expect(page).toHaveTitle('Carpan City — The Arc network, live as a city');await expect.poll(()=>list.filter(search=>search==='?open=1').length,{timeout:3000}).toBe(1);
  await page.goBack();await expect(hero(page)).toBeVisible();await expect(link).toBeFocused();await expect(page).toHaveTitle('Carpan — Arc Finance, Terminal & Ecosystem');expect(await page.evaluate(()=>(window as unknown as {same?:boolean}).same)).toBe(true);
  // Forward again, and exploring once more, is the same visitor.
  await page.goForward();await expect(hero(page)).toBeHidden();await page.goBack();const before=list.length;await link.click();await expect(hero(page)).toBeHidden();await expect.poll(()=>list.length,{timeout:15_000}).toBeGreaterThan(before);expect(list.filter(search=>search==='?open=1')).toHaveLength(1);
});

test('the city page itself has no welcome and counts its opening at once',async({page})=>{
  await hold(page);const list=asks(page);await mockApi(page,{'/arc/city':ANSWER});await openAs(page,'/city',{language:'en'});await expect.poll(()=>list[0]).toBe('?open=1');await expect(hero(page)).toBeHidden();await expect(page.getByRole('heading',{level:1})).toHaveCount(1);
});

test('an old link with a # goes to the Terminal',async({page})=>{
  await mockApi(page);await openAs(page,`${HOME}#account`,{language:'en'});await page.waitForURL(url=>url.pathname==='/arc'&&url.hash==='#account');
});

test('without 3D the picture, the words and the buttons stay',async({page})=>{
  await page.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});await mockApi(page,{'/arc/city':ANSWER});await openAs(page,HOME,{language:'en'});await expect(page.locator('html')).toHaveClass(/still/);
  await expect(hero(page)).toBeVisible();await expect(page.locator('#still img')).toBeVisible();await expect(page.locator('#latest')).toBeHidden();await expect(page.locator('#say')).toBeVisible();
  await page.getByRole('link',{name:'Explore the city'}).click();await expect(page.locator('#latest')).toBeVisible();await expect(page.locator('#all')).toBeFocused();
});

for(const [name,width,height] of [['an old small phone',320,568],['a small phone',360,560],['a phone on its side',667,375],['iPhone 15 on its side',852,340],['a laptop at 200 %',720,400],['iPhone 15 in Safari',393,660],['a phone',390,844],['a tablet',820,1180],['a low laptop',1280,620]] as const)test(`nothing covers anything on ${name}`,async({page})=>{
  await page.setViewportSize({width,height});await hold(page);await mockApi(page,{'/arc/city':ANSWER});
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
  await mockApi(page,{'/arc/city':{...ANSWER,events}});await openAs(page,HOME,{language:'en'});await page.waitForFunction(()=>document.documentElement.classList.contains('moving'),null,{timeout:60_000});
  const covered=await page.evaluate(async()=>{const bad=new Set<string>();for(let k=0;k<40;k++){await new Promise(done=>setTimeout(done,100));const words=[...document.querySelectorAll('#hero>*,#site>*')].map(item=>item.getBoundingClientRect());
    for(const label of document.querySelectorAll<HTMLElement>('#labels>*')){if(getComputedStyle(label).visibility==='hidden'||+getComputedStyle(label).opacity<.05)continue;const range=document.createRange();range.selectNodeContents(label);const a=range.getBoundingClientRect();if(words.some(b=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom))bad.add(label.textContent!);}}return [...bad];});
  expect(covered).toEqual([]);
  await page.getByRole('heading',{level:1}).click({position:{x:30,y:20}});await expect(hero(page)).toBeVisible();
  await expect(async()=>{const at=await page.evaluate(()=>{const {city}=(window as unknown as Hook).__city;return city!.inspect().vehicles.map(car=>city!.screenOf(car.event.hash)).find(p=>p&&p[0]>760&&p[0]<1200&&p[1]>200&&p[1]<560)??null;});expect(at).not.toBeNull();await page.mouse.click(at![0],at![1]);await expect(hero(page)).toBeHidden({timeout:500});}).toPass({timeout:40_000});
  expect(new URL(page.url()).pathname).toBe('/city');await expect(page.locator('#acts>*').first()).toBeVisible();
  await page.goBack();await expect(hero(page)).toBeVisible();await expect(page.locator('#acts')).toBeHidden();
});
