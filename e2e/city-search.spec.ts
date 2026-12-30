import {expect,test,type Page} from '@playwright/test';
import {HOUSE,type CityAnswer} from '../src/city/contract';
import {words} from '../src/city/words';
import {MEMBER,Refusal} from './support/api';
import {laterFiles} from './support/built';
import {live,moving,openCity,RECORDED,type Hook} from './support/city';

test.setTimeout(120_000);
const MINE='0x'+'a1'.repeat(20),AWAY='0x'+'b2'.repeat(20),TX='0x'+'c3'.repeat(32),GATEWAY=RECORDED.buildings.find(building=>building.name==='Circle Gateway')!;
const box=(page:Page)=>page.getByRole('searchbox'),search=async(page:Page,text:string)=>{await box(page).fill(text);await box(page).press('Enter');};
const camera=(page:Page)=>page.evaluate(()=>(window as unknown as Hook).__city.city!.inspect().camera),same=(page:Page)=>page.evaluate(()=>{(window as unknown as {same:boolean}).same=true;}),still=(page:Page)=>page.evaluate(()=>(window as unknown as {same?:boolean}).same===true);

test('a searched building is visited, by its name or by its address',async({page})=>{
  const errors=await openCity(page,live()),before=await camera(page);await same(page);await search(page,'uniswap');
  await expect(page.locator('#say')).toHaveText('Uniswap');await expect(page.locator('html')).toHaveClass(/held/);await expect(page.locator('#caption')).toBeFocused();
  await expect.poll(async()=>{const now=await camera(page);return Math.hypot(...now.map((value,k)=>value-before[k]));}).toBeGreaterThan(10);
  await search(page,` ${GATEWAY.address.toUpperCase().replace('0X','0x')} `);await expect(page.locator('#say')).toHaveText('Circle Gateway');
  // What was searched for stands in the address of the page, until the way back.
  expect(new URL(page.url()).pathname+new URL(page.url()).search).toBe(`/city?building=${GATEWAY.address.toLowerCase()}`);expect(await still(page)).toBe(true);
  // The way back empties the box and returns the keyboard to it.
  await page.getByRole('button',{name:'Back to the city'}).click();await expect(box(page)).toBeFocused();await expect(box(page)).toHaveValue('');expect(new URL(page.url()).search).toBe('');expect(errors).toEqual([]);
});

test('a search before the city was drawn still moves the camera',async({page})=>{
  let ready=()=>{};const held=new Promise<void>(done=>{ready=done;}),code=laterFiles('city.html');await page.route(url=>code.some(name=>url.pathname.endsWith(name)),async route=>{await held;await route.continue();});
  await openCity(page,live(),{early:true});await search(page,'uniswap');await expect(page.locator('#say')).toHaveText('Uniswap');await expect(page.locator('html')).not.toHaveClass(/moving/);ready();await moving(page);const first=await camera(page);
  await search(page,'uniswap');await page.waitForTimeout(1500);const now=await camera(page);expect(Math.hypot(...now.map((value,k)=>value-first[k]))).toBeLessThan(1);
});
test('the box does not name a building that is no longer the open one',async({page})=>{
  await openCity(page,live(),{flat:true});await search(page,'uniswap');await expect(page.locator('#say')).toHaveText('Uniswap');await page.locator('#all').click();await page.locator('#buildings button').filter({hasText:'Circle Gateway'}).click();
  await expect(page.locator('#say')).toHaveText('Circle Gateway');await expect(box(page)).toHaveValue('');
});

test('the own address leads to the own house',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true,house:()=>({address:MINE,count:1,counted:{from:1,to:2},events:[]})});await search(page,MINE);await expect(page.locator('#say')).toHaveText('Evin');
  await page.getByRole('button',{name:'Binalar'}).click();await expect(page.locator('#own button')).toBeVisible();expect(HOUSE).toBe(40);
});
test('the own house is found although somebody else looked last on this device',async({page})=>{
  await page.addInitScript(at=>localStorage.setItem('carpan-city-look',`${at}.ffff`),RECORDED.events[0].at);let calls=0;const mine={address:MINE,count:1,counted:{from:1,to:2},events:[]};
  await openCity(page,live(),{language:'tr',flat:true,early:true,house:async()=>{if(++calls>1)await new Promise(done=>setTimeout(done,1500));return mine;}});await search(page,MINE);await expect(page.locator('#say')).toHaveText('Evin');expect(calls).toBeGreaterThan(1);
});
/** A city whose last building changes as soon as `fresh` is set. */
const renewed=()=>{const now=live(),state={fresh:false,answer:()=>{const answer=now();return state.fresh?{...answer,buildings:answer.buildings.map((building,k)=>k===20?{...building,address:AWAY,name:null}:building)}:answer;}};return state;};
const listed=(page:Page)=>expect.poll(()=>page.evaluate(()=>document.querySelector('#buildings>ol')!.textContent!.includes('0xb2b2')),{timeout:25_000});
test('a new list of buildings closes the card that was chosen from the old one, and empties the box',async({page})=>{
  const state=renewed();await openCity(page,state.answer,{flat:true});await page.getByRole('button',{name:'Buildings'}).click();await page.locator('#buildings>ol button').filter({hasText:'Uniswap'}).first().click();await expect(page.locator('html')).toHaveClass(/held/);
  await box(page).fill('us');state.fresh=true;await expect(page.locator('html')).not.toHaveClass(/held/,{timeout:25_000});await expect(box(page)).toHaveValue('');
});
test('a new list of buildings keeps the card of a searched building that is still there',async({page})=>{
  const state=renewed();await openCity(page,state.answer,{flat:true});await search(page,'uniswap');await expect(page.locator('#say')).toHaveText('Uniswap');state.fresh=true;await listed(page).toBe(true);
  await expect(page.locator('html')).toHaveClass(/held/);await expect(page.locator('#say')).toHaveText('Uniswap');
});

for(const [what,text,path] of [['a transaction',`https://explorer.arc.io/tx/${TX}`,`/arc/tx/${TX}`],['a block','1234567','/arc/blocks/1234567']] as const)test(`${what} opens in the Terminal, in the same tab`,async({page,context})=>{
  await openCity(page,live(),{flat:true});await search(page,text);await page.waitForURL(url=>url.pathname===path);expect(context.pages()).toHaveLength(1);
});

for(const language of ['tr','en'] as const)test(`half an address explains what to type (${language})`,async({page})=>{
  await openCity(page,live(),{language,flat:true});const hint=page.getByRole('alert'),w=words(language);await expect(box(page)).toHaveAttribute('placeholder',w.searchBox);
  await search(page,MINE.slice(0,-1));await expect(hint).toHaveText(w.searchHelp);await expect(box(page)).toBeFocused();expect(new URL(page.url()).pathname).toBe('/city');
  // It follows the language, and goes as soon as the reader writes on.
  const other=language==='tr'?'en':'tr';await page.getByRole('button',{name:other.toUpperCase(),exact:true}).click();await expect(hint).toHaveText(words(other).searchHelp);
  await box(page).press('End');await box(page).press('Backspace');await expect(hint).toBeEmpty();await search(page,'');await expect(hint).toHaveText(words(other).searchHelp);
});

test('a search before the list of buildings came waits for it',async({page})=>{
  let ready=()=>{};const held=new Promise<void>(done=>{ready=done;}),answer=live();await openCity(page,async()=>{await held;return answer();},{flat:true,early:true});
  await search(page,GATEWAY.address);await page.waitForTimeout(700);expect(new URL(page.url()).pathname).toBe('/city');ready();await expect(page.locator('#say')).toHaveText('Circle Gateway');
});
test('without any answer an address still opens in the Terminal',async({page})=>{
  await openCity(page,()=>new Promise(()=>{}),{flat:true,early:true,house:()=>new Promise(()=>{})});await search(page,AWAY);await page.waitForURL(url=>url.pathname===`/arc/addresses/${AWAY}`,{timeout:7_000});
});

test('only the last of two searches counts',async({page})=>{
  let ready=()=>{};const held=new Promise<void>(done=>{ready=done;}),answer=live();await openCity(page,async()=>{await held;return answer();},{flat:true,early:true});
  await search(page,AWAY);await search(page,'usdc');ready();await expect(page.locator('#say')).toHaveText('USDC');await page.waitForTimeout(700);expect(new URL(page.url()).pathname).toBe('/city');
});

test('a member finds the account where a guest finds the way to sign in',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true,more:{'/auth/status':MEMBER}});await expect(page.locator('#enter')).toHaveText('Hesabım');await expect(page.locator('#enter')).toHaveAttribute('href','/settings');
  await page.getByRole('button',{name:'EN',exact:true}).click();await expect(page.locator('#enter')).toHaveText('Account');
});
test('a guest can sign in from the city',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true});await expect(page.locator('#enter')).toBeVisible();await expect(page.locator('#enter')).toHaveText('Giriş yap');await expect(page.locator('#enter')).toHaveAttribute('href','/?login=1');
});

test('an old picture of the network is never told as now, whatever is open',async({page})=>{
  await openCity(page,()=>new Refusal(503,'closed'));const told=page.locator('.pace').filter({visible:true});await expect(told).toHaveText('No live data right now. Playing a recording from December 28, 2026.');
  await search(page,'usdc');await expect(page.locator('#say')).toHaveText('USDC');await expect(told).toHaveText('No live data right now. Playing a recording from December 28, 2026.');
});
for(const age of [1,90])test(`data ${age} seconds old says so where it has to`,async({page})=>{
  const day=RECORDED.counted!.from-RECORDED.counted!.from%86400,changed:CityAnswer['changed']={day,fresh:{slot:3,was:null},grown:null,paid:null},now=live({changed});
  await openCity(page,()=>({...now(),age}));const told=page.locator('.pace').filter({visible:true}),late=/^Latest data: \d\d:\d\d:\d\d/;await expect(page.locator('#changes')).toBeVisible();
  // Data from now is told under the sentence only; late data stands above an open card and with the changes too.
  if(age===1)await expect(told).toHaveCount(0);else await expect(told).toHaveText(late);
  await page.getByRole('button',{name:'Close'}).first().click();await expect(told).toHaveText(age===1?'Live, about 20 seconds behind':late);
  await search(page,'usdc');await expect(page.locator('#say')).toHaveText('USDC');if(age===1)await expect(told).toHaveCount(0);else await expect(told).toHaveText(late);
});

for(const [how,stop] of [['writing on',async(page:Page)=>box(page).press('End').then(()=>box(page).press('Backspace'))],['Escape',async(page:Page)=>page.keyboard.press('Escape')],['another choice',async(page:Page)=>{await page.locator('#all').click();await page.locator('#own button').click();}]] as const)test(`${how} calls a waiting search off`,async({page})=>{
  await openCity(page,()=>new Promise(()=>{}),{flat:true,early:true,house:()=>({address:MINE,count:1,counted:{from:1,to:2},events:[]})});await search(page,AWAY);
  await expect(page.getByRole('alert')).toHaveText('Searching…');await stop(page);await expect(page.getByRole('alert')).toBeEmpty();await page.waitForTimeout(4500);expect(new URL(page.url()).pathname).toBe('/city');
});
test('a search with an answer at hand never says that it is searching',async({page})=>{
  await openCity(page,live(),{flat:true});await page.evaluate(()=>{const seen:string[]=[];Object.assign(window,{seen});new MutationObserver(()=>seen.push(document.getElementById('hint')!.textContent!)).observe(document.getElementById('hint')!,{childList:true,subtree:true});});
  await search(page,'usdc');await expect(page.locator('#say')).toHaveText('USDC');await page.waitForTimeout(500);expect((await page.evaluate(()=>(window as unknown as {seen:string[]}).seen)).filter(Boolean)).toEqual([]);
});
test('the magnifier searches, for whoever pastes with the mouse',async({page})=>{
  await openCity(page,live(),{flat:true});await box(page).fill('usdc');await page.locator('#find svg').click();await expect(page.locator('#say')).toHaveText('USDC');
});
test('the keyboard goes from the menu to the box',async({page})=>{
  await openCity(page,live(),{flat:true});await page.locator('#site a').last().focus();await page.keyboard.press('Tab');await expect(box(page)).toBeFocused();
});

for(const [width,height] of [[667,375],[740,360],[844,390],[852,340]] as const)for(const flat of [false,true])test(`a phone on its side keeps the bar free at ${width} by ${height}${flat?' without 3D':''}`,async({page})=>{
  await page.setViewportSize({width,height});const now=live();await openCity(page,()=>({...now(),age:90}),{language:'tr',flat});await expect(page.locator('.pace').filter({visible:true})).toBeVisible();
  const measure=()=>page.evaluate(()=>{const rect=(item:Element)=>item.getBoundingClientRect(),low=Math.max(...[...document.querySelectorAll('#site,#find,.views,.tools')].map(item=>rect(item).bottom)),boxes=[...document.querySelectorAll('#caption,#latest')].map(rect).filter(r=>r.width);return {bar:low<=60,free:boxes.length===1&&boxes[0].top>=low&&boxes[0].bottom<=innerHeight};});
  expect(await measure()).toEqual({bar:true,free:true});await search(page,'perpsettlement');await expect(page.locator('#say')).toHaveText('PerpSettlement');expect(await measure()).toEqual({bar:true,free:true});
});

test('a search from the welcome page goes into the city',async({page})=>{
  await openCity(page,live(),{flat:true,path:'/welcome.html'});await expect(page.locator('#hero')).toBeVisible();await expect(page.locator('#hero #find')).toBeVisible();await search(page,'usdc');
  await expect(page.locator('#hero')).toBeHidden();await expect(page.locator('#say')).toHaveText('USDC');await expect(box(page)).toBeVisible();expect(new URL(page.url()).pathname).toBe('/city');
  await page.goBack();await expect(page.locator('#hero #find')).toBeVisible();await expect(box(page)).toHaveValue('');
});

for(const [width,height,member] of [[320,568],[360,560],[393,660],[667,375],[740,360],[852,340],[768,1024],[1000,700],[1100,700],[1280,720],[1440,860],[320,568,true],[667,375,true],[852,340,true],[1000,700,true],[1280,720,true]] as const)test(`the bar never covers anything at ${width} by ${height}${member?' for a member':''}`,async({page})=>{
  await page.setViewportSize({width,height});
  for(const language of ['tr','en'] as const){
    // The balloon and the list have tests of their own.
    if(language==='tr')await openCity(page,live(),{language,more:member?{'/auth/status':MEMBER}:{}});else await page.getByRole('button',{name:'EN',exact:true}).click();await expect(page.locator('#pace')).not.toBeEmpty();await expect(page.locator('#enter')).toHaveText(member?words(language).account:words(language).signIn);
    const measure=()=>page.evaluate(()=>{const bad:string[]=[],boxes=['#site','#find',...(innerHeight>500?['.dial']:[]),'#all','.tools','#caption','aside'].map(name=>{const {left,top,right,bottom,width}=document.querySelector(name)!.getBoundingClientRect();return {name,left,top,right,bottom,width};});
      for(const item of boxes)if(!item.width)bad.push(`${item.name} is missing`);else if(item.left<0||item.top<0||item.right>innerWidth+.5||item.bottom>innerHeight+.5)bad.push(`${item.name} leaves the screen`);
      boxes.forEach((a,k)=>{for(const b of boxes.slice(k+1))if(a.left<b.right-.5&&b.left<a.right-.5&&a.top<b.bottom-.5&&b.top<a.bottom-.5)bad.push(`${a.name} and ${b.name}`);});
      const middle=(k:number)=>(boxes[k].top+boxes[k].bottom)/2;if(innerWidth>=1000&&Math.abs(middle(0)-middle(1))>3)bad.push('the box is not in line with the bar');
      const input=document.querySelector<HTMLInputElement>('#find input')!,pen=document.createElement('canvas').getContext('2d')!;pen.font=getComputedStyle(input).font;if(pen.measureText(input.placeholder).width>input.clientWidth)bad.push('the words in the box are cut');
      if(document.documentElement.scrollWidth>innerWidth)bad.push('scrolls sideways');return bad;});
    expect([language,await measure()]).toEqual([language,[]]);
  }
});

for(const [width,height] of [[320,568],[360,560],[393,660],[390,844],[820,1100],[1440,860]] as const)test(`without 3D the latest transactions stay below the bar at ${width} by ${height}`,async({page})=>{
  await page.setViewportSize({width,height});await openCity(page,live(),{language:'tr',flat:true});await expect(page.locator('#latest li').first()).toBeVisible();
  const [list,...bar]=await page.evaluate(()=>['#latest','#find','#all','.tools'].map(name=>{const {top,bottom}=document.querySelector(name)!.getBoundingClientRect();return {top,bottom};}));for(const item of bar)expect(item.bottom).toBeLessThanOrEqual(list.top);
});
