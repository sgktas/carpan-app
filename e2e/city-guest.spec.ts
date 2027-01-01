import {expect,test,type Page} from '@playwright/test';
import {GUEST,type CityGuest} from '../src/city/contract';
import {Refusal} from './support/api';
import {live,openCity,RECORDED,T,type Hook} from './support/city';

test.setTimeout(120_000);
const X='0x'+'a207'.repeat(10),Y='0x'+'b318'.repeat(10);
const GUEST_X:CityGuest={address:X,name:null,level:'address',source:null,count:2,counted:{from:T-86400,to:T}};
const quiet=()=>({buildings:RECORDED.buildings,counted:RECORDED.counted,head:{block:1,at:T},age:0,events:[]});
const seen=(page:Page)=>page.evaluate(()=>{const {vehicles,...rest}=(window as unknown as Hook).__city.city!.inspect();return {...rest,slots:vehicles.map(car=>car.slot),cars:vehicles.length};});
const stand=(page:Page,next:CityGuest|null)=>page.evaluate(guest=>(window as unknown as Hook).__city.city!.guest(guest),next);
const guestAt=(page:Page)=>page.evaluate(()=>(window as unknown as Hook).__city.city!.inspect().guest);
const pay=(page:Page,to:string,from:number)=>page.evaluate(({to,from,at})=>{const {city}=(window as unknown as Hook).__city;for(let n=from;n<from+6;n++)city!.spawn({hash:'0x'+n.toString(16).padStart(64,'0'),block:1,at,say:'sent',coin:'USDC',units:5_000_000*n,to});},{to,from,at:T});

/* The number was taken before a guest could stand in the city. It may only change together with the city itself. */
for(const [what,width,height,walls] of [['a computer',1280,800,4164072965],['a phone',390,844,3062260874]] as const)test(`the city without a guest is the same city on ${what}`,async({page})=>{
  await page.setViewportSize({width,height});await openCity(page,quiet);expect((await seen(page)).walls).toBe(walls);
});

test('a guest comes and goes without a new city',async({page})=>{
  // The detailed trees come a little later and would be counted as if the guest had left them.
  const errors=await openCity(page,quiet);await page.evaluate(async()=>{const {city}=(window as unknown as Hook).__city;(window as unknown as {first:unknown}).first=city;await (city as unknown as {detailed:Promise<void>}).detailed;});await page.waitForTimeout(500);await pay(page,RECORDED.buildings[12].address,1);const before=await seen(page);expect(before.guest).toBeNull();expect(before.cars).toBeGreaterThan(2);
  await stand(page,GUEST_X);await page.waitForTimeout(300);const there=await seen(page);expect(there.guest).not.toBeNull();expect([there.walls,there.badNumbers,there.cars]).toEqual([before.walls,0,before.cars]);
  // Another address takes the same place, and nothing of the first one is kept.
  await stand(page,{...GUEST_X,address:Y,count:null,counted:null});await stand(page,GUEST_X);await page.waitForTimeout(300);expect((await seen(page)).geometries).toBe(there.geometries);
  await stand(page,null);await page.waitForTimeout(300);const after=await seen(page);expect([after.guest,after.walls,after.badNumbers,after.cars]).toEqual([null,before.walls,0,before.cars]);expect(after.signs.some(sign=>sign.slot===GUEST)).toBe(false);
  expect(after.geometries).toBeLessThan(there.geometries);expect(after.textures).toBeLessThanOrEqual(before.textures);
  expect(await page.evaluate(()=>(window as unknown as {first:unknown}).first===(window as unknown as Hook).__city.city)).toBe(true);expect(errors).toEqual([]);
});

test('transactions of the guest drive to it, and never to the next one in its place',async({page})=>{
  await openCity(page,quiet);await pay(page,X,1);expect((await seen(page)).slots).not.toContain(GUEST);
  await stand(page,GUEST_X);await pay(page,X,20);expect((await seen(page)).slots.filter(slot=>slot===GUEST).length).toBeGreaterThan(2);
  await stand(page,{...GUEST_X,address:Y});expect((await seen(page)).slots).not.toContain(GUEST);await pay(page,Y,40);expect((await seen(page)).slots).toContain(GUEST);await stand(page,null);expect((await seen(page)).slots).not.toContain(GUEST);
});

test('house and guest stand together',async({page})=>{
  await openCity(page,quiet);await page.evaluate(()=>(window as unknown as Hook).__city.city!.house(true));await stand(page,GUEST_X);await page.waitForTimeout(300);
  let now=await seen(page);expect(now.house).not.toBeNull();expect(now.guest).not.toBeNull();expect(Math.hypot(now.house![0]-now.guest![0],now.house![1]-now.guest![1])).toBeGreaterThan(40);
  await page.evaluate(()=>(window as unknown as Hook).__city.city!.house(false));now=await seen(page);expect([now.house,now.guest!==null]).toEqual([null,true]);
});

test('the name on the roof of the guest is its short address, and a tap on the building picks it',async({page})=>{
  await openCity(page,quiet);await stand(page,GUEST_X);await page.evaluate(slot=>(window as unknown as Hook).__city.city!.visit(slot),GUEST);
  // The camera has arrived, however slow the computer is.
  let last=[0,0];await expect.poll(async()=>{const at=(await guestAt(page))!,step=Math.hypot(at[0]-last[0],at[1]-last[1]);last=at;return step;},{intervals:[500],timeout:60_000}).toBeLessThan(.2);
  const now=await seen(page),sign=now.signs.find(item=>item.slot===GUEST);expect(sign?.box).toBeTruthy();
  await page.evaluate(()=>{const picks:unknown[]=[];Object.assign(window,{picks});(window as unknown as {__city:{city:{onPick(listener:(picked:unknown)=>void):void}}}).__city.city.onPick(picked=>picks.push(picked));});
  await page.mouse.click(now.guest![0],now.guest![1]+60);await expect.poll(()=>page.evaluate(()=>(window as unknown as {picks:unknown[]}).picks)).toEqual([{slot:GUEST}]);
});

test('a followed guest carries a flag, also when it came after the list',async({page})=>{
  await openCity(page,quiet,{followed:()=>({addresses:[X]})});const flags=async()=>(await seen(page)).flags.map(flag=>flag.slot);await stand(page,GUEST_X);await expect.poll(flags).toEqual([GUEST]);
  await stand(page,{...GUEST_X,address:Y});await expect.poll(flags).toEqual([]);await stand(page,GUEST_X);await expect.poll(flags).toEqual([GUEST]);await stand(page,null);await expect.poll(flags).toEqual([]);
});

test('no picture for a share card shows the guest',async({page})=>{
  await openCity(page,quiet,{followed:()=>({addresses:[X]})});await stand(page,GUEST_X);await page.waitForTimeout(1500);
  const differ=await page.evaluate(({slots,guest})=>{
    const {city}=(window as unknown as Hook).__city,shot=(slot:number)=>city!.photo(slot,600,315)!.getContext('2d')!.getImageData(0,0,600,315).data;
    if(city!.photo(guest,600,315))return ['the guest has a picture'];const withGuest=slots.map(shot);if(!city!.inspect().guest)return ['the guest did not come back'];city!.guest(null);return slots.map((slot,n)=>{const plain=shot(slot);return withGuest[n].reduce((sum,value,k)=>sum+Number(Math.abs(value-plain[k])>2),0);});
  },{slots:[0,2,3,10,12],guest:GUEST});expect(differ.filter(n=>typeof n!=='number'||n>60)).toEqual([]);
});

/* From the search to the building. */
const SHORT='0xa207…a207',ASK='/arc/city/building',PLACE=`/city?building=${X}`,box=(page:Page)=>page.getByRole('searchbox'),search=async(page:Page,text:string)=>{await box(page).fill(text);await box(page).press('Enter');};
const say=(page:Page)=>page.locator('#say'),rows=(page:Page)=>page.locator('#rows>*'),where=(page:Page)=>{const {pathname,search}=new URL(page.url());return pathname+search;};
/** Tells about every address that is asked for. */
const told=(more:Partial<CityGuest>={})=>({[ASK]:(call:{path:string})=>({...GUEST_X,address:new URLSearchParams(call.path.split('?')[1]).get('address')!,...more})});
const comeBack=(page:Page)=>page.evaluate(()=>{for(const hidden of [true,false]){Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});document.dispatchEvent(new Event('visibilitychange'));}});

for(const language of ['tr','en'] as const)test(`a searched address gets its building and its card (${language})`,async({page})=>{
  const errors=await openCity(page,live(),{language,more:told()});await page.evaluate(()=>{(window as unknown as {first:unknown}).first=(window as unknown as Hook).__city.city;});expect(await guestAt(page)).toBeNull();
  await search(page,` ${X.toUpperCase().replace('0X','0x')} `);await expect(say(page)).toHaveText(SHORT);
  await expect(rows(page)).toHaveText(language==='tr'?['Son 24 saatte 2 işlem','Bu binanın sahibi bilinmiyor.','Bu bina, aradığın için burada. Takip edersen her gelişinde burada durur.']:['2 transactions in the last 24 hours','The owner of this building is unknown.','This building is here because you searched for it. Follow it and it stays here every time you come back.']);
  await expect(page.locator('#caption')).toBeFocused();expect(where(page)).toBe(PLACE);expect(await guestAt(page)).not.toBeNull();await expect(page.locator('#acts a')).toHaveAttribute('href',`/arc/addresses/${X}`);
  // A picture for others never shows what stands here for one reader, and the list of the day stays as it is.
  await expect(page.getByRole('button',{name:language==='tr'?'Paylaşım kartı':'Share card'})).toHaveCount(0);await page.locator('#all').click();await expect(page.locator('#buildings>ol li')).toHaveCount(21);await expect(page.locator('#mine')).toBeHidden();
  expect(await page.evaluate(()=>(window as unknown as {first:unknown}).first===(window as unknown as Hook).__city.city)).toBe(true);expect(errors).toEqual([]);
});

test('reload, a shared link and the back button keep the building',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true,more:told()});await search(page,X);await expect(say(page)).toHaveText(SHORT);await search(page,Y);await expect(say(page)).toHaveText('0xb318…b318');
  await page.goBack();await expect(say(page)).toHaveText(SHORT);expect(where(page)).toBe(PLACE);await page.reload();await expect(say(page)).toHaveText(SHORT);
  await page.goBack();await expect(page.locator('html')).not.toHaveClass(/held/);expect(where(page)).toBe('/city');await page.goForward();await expect(say(page)).toHaveText(SHORT);
});
test('a link to a building opens in the moving city and keeps its language',async({page})=>{
  await openCity(page,live(),{path:`/city?lang=tr&building=${X}`,more:told()});await expect(say(page)).toHaveText(SHORT);await expect(rows(page).first()).toHaveText('Son 24 saatte 2 işlem');await expect.poll(()=>guestAt(page)).not.toBeNull();
  await page.getByRole('button',{name:'Şehre dön'}).click();expect(where(page)).toBe('/city?lang=tr');
});
test('a link to one of the 21 buildings opens that one',async({page})=>{
  const usdc=RECORDED.buildings.find(building=>building.name==='USDC')!;await openCity(page,live(),{path:`/city?building=${usdc.address}`,flat:true});await expect(say(page)).toHaveText('USDC');
});

test('back to the city takes the searched building away',async({page})=>{
  await openCity(page,live(),{more:told()});await search(page,X);await expect(say(page)).toHaveText(SHORT);await page.getByRole('button',{name:'Back to the city'}).click();
  await expect(page.locator('html')).not.toHaveClass(/held/);await expect.poll(()=>guestAt(page)).toBeNull();expect(where(page)).toBe('/city');await expect(box(page)).toHaveValue('');
});
test('a followed building stands there at every visit, and comes back after a search',async({page})=>{
  await openCity(page,live(),{language:'tr',followed:()=>({addresses:[RECORDED.buildings[4].address,X,Y]}),more:told()});await expect.poll(()=>guestAt(page)).not.toBeNull();await expect(page.locator('html')).not.toHaveClass(/held/);
  await page.locator('#all').click();const mine=page.locator('#mine');await expect(mine.locator('li')).toHaveCount(2);await expect(mine.locator('a')).toHaveText('Takip ettiğin 1 adresin şehirde binası yok. Terminal’de gör');await expect(page.locator('#buildings>ol li')).toHaveCount(20);
  await mine.getByRole('button',{name:SHORT}).click();await expect(rows(page)).toHaveText(['Takip ediyorsun','Son 24 saatte 2 işlem','Bu binanın sahibi bilinmiyor.']);expect(where(page)).toBe('/city');
  const other='0x'+'c429'.repeat(10);await search(page,other);await expect(say(page)).toHaveText('0xc429…c429');await page.getByRole('button',{name:'Şehre dön'}).click();
  await page.locator('#all').click();await expect(mine.getByRole('button',{name:SHORT})).toBeVisible();expect((await seen(page)).flags.map(flag=>flag.slot)).toContain(GUEST);
});
test('the own address gets no second building when the house comes later than the link',async({page})=>{
  let ready=()=>{};const held=new Promise<void>(done=>{ready=done;});await openCity(page,live(),{language:'tr',path:PLACE,early:true,flat:true,more:told(),house:async()=>{await held;return {address:X,count:1,counted:{from:T-86400,to:T},events:[]};}});
  await expect(say(page)).toHaveText(SHORT,{timeout:7000});ready();await expect(say(page)).toHaveText('Evin');
});

test('a quick second search wins over a slow first one',async({page})=>{
  let ready=()=>{};const held=new Promise<void>(done=>{ready=done;}),answer=told()[ASK];await openCity(page,live(),{flat:true,more:{[ASK]:async(call:{path:string})=>{if(call.path.includes(X))await held;return answer(call);}}});
  await search(page,X);await expect(page.getByRole('alert')).toHaveText('Searching…');await search(page,Y);await expect(say(page)).toHaveText('0xb318…b318');ready();await page.waitForTimeout(700);await expect(say(page)).toHaveText('0xb318…b318');expect(where(page)).toBe(`/city?building=${Y}`);
});
for(const [language,text] of [['tr','Bu adresin bilgisi şu an alınamadı.'],['en','The details of this address could not be read right now.']] as const)test(`an answer that fails says so and leads to the Terminal (${language})`,async({page})=>{
  let broken=true;await openCity(page,live(),{language,flat:true,more:{[ASK]:()=>broken?new Refusal(503,'closed'):GUEST_X}});await search(page,X);await expect(say(page)).toHaveText(SHORT);await expect(rows(page)).toHaveText([text]);await expect(page.locator('#acts a')).toHaveAttribute('href',`/arc/addresses/${X}`);
  // It is asked again when the reader comes back.
  broken=false;await comeBack(page);await expect(rows(page).first()).toHaveText(language==='tr'?'Son 24 saatte 2 işlem':'2 transactions in the last 24 hours');
});
test('an address without transactions stands with zero',async({page})=>{
  await openCity(page,live(),{language:'tr',more:told({count:0})});await search(page,X);await expect(rows(page).first()).toHaveText('Son 24 saatte 0 işlem');expect(await guestAt(page)).not.toBeNull();
});
test('without a record the building stands without a number',async({page})=>{
  await openCity(page,live(),{language:'tr',flat:true,more:told({count:null,counted:null})});await search(page,X);await expect(rows(page).first()).toHaveText('Bu binanın sahibi bilinmiyor.');await expect(page.locator('#rows')).not.toContainText('işlem');
});
test('while the recording plays the guest tells no number',async({page})=>{
  await openCity(page,()=>new Refusal(503,'closed'),{language:'tr',flat:true,more:told()});await search(page,X);await expect(say(page)).toHaveText(SHORT);await expect(rows(page).first()).toHaveText('Bu binanın sahibi bilinmiyor.');await expect(page.locator('#rows')).not.toContainText('24 saatte');
});

test('a guest that enters the list of the day is shown once',async({page})=>{
  const now=live();let fresh=false;await openCity(page,()=>{const answer=now();return fresh?{...answer,buildings:answer.buildings.map(building=>building.slot===12?{...building,address:X,name:'Orden',level:'verified',source:null}:building)}:answer;},{more:told()});
  await search(page,X);await expect(say(page)).toHaveText(SHORT);fresh=true;await expect(say(page)).toHaveText('Orden',{timeout:25_000});await expect(page.locator('html')).toHaveClass(/held/);
  await expect(page.locator('html')).toHaveClass(/moving/,{timeout:60_000});await expect.poll(()=>guestAt(page)).toBeNull();expect(where(page)).toBe(PLACE);await page.locator('#all').click();await expect(page.locator('#buildings>ol li')).toHaveCount(21);
});
test('a new list keeps the guest and its open card',async({page})=>{
  const now=live();let fresh=false;await openCity(page,()=>{const answer=now();return fresh?{...answer,buildings:answer.buildings.map(building=>building.slot===20?{...building,address:Y,name:null}:building)}:answer;},{more:told()});
  await search(page,X);await expect(say(page)).toHaveText(SHORT);const first=await page.evaluateHandle(()=>(window as unknown as Hook).__city.city);fresh=true;await page.waitForFunction(old=>{const {city}=(window as unknown as Hook).__city;return !!city&&city!==old&&document.documentElement.classList.contains('moving');},first,{timeout:60_000});
  await expect(say(page)).toHaveText(SHORT);expect(await guestAt(page)).not.toBeNull();
});
test('a search from the welcome page goes to the new building',async({page})=>{
  await openCity(page,live(),{flat:true,path:'/welcome.html',more:told()});await search(page,X);await expect(page.locator('#hero')).toBeHidden();await expect(say(page)).toHaveText(SHORT);expect(where(page)).toBe(PLACE);
  await page.goBack();await expect(page.locator('#hero')).toBeVisible();await expect(box(page)).toHaveValue('');
});

test('a link flies to the building also where the city comes with its first flight',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});await page.setViewportSize({width:393,height:660});await openCity(page,live(),{path:PLACE,more:told()});await expect(say(page)).toHaveText(SHORT);
  const middle=()=>page.evaluate(()=>{const at=(window as unknown as Hook).__city.city!.inspect().guest!;return Math.abs(at[0]-innerWidth/2)<60&&at[1]>60&&at[1]<innerHeight*.7;});
  await expect.poll(middle,{timeout:20_000}).toBe(true);await page.waitForTimeout(3000);expect(await middle()).toBe(true);
});

for(const language of ['tr','en'] as const)test(`on a phone the words of the card leave the building in sight (${language})`,async({page})=>{
  await page.setViewportSize({width:393,height:660});await openCity(page,live(),{language,path:PLACE,more:told()});await expect(say(page)).toHaveText(SHORT);await page.waitForTimeout(800);
  // The roof and most of the walls stand between the bar and the words; the numbers of the last minute come back with the city.
  const [roof,words]=await page.evaluate(()=>[(window as unknown as Hook).__city.city!.inspect().guest![1],document.querySelector('#say')!.getBoundingClientRect().top]);expect(words-roof).toBeGreaterThan(150);
  await expect(page.locator('#legend')).toBeHidden();await page.locator('#acts button').last().click();await expect(page.locator('#legend')).toBeVisible();await expect(page.locator('#notes')).toBeVisible();
});

/* From the review: slow answers, and an address that always says what is open. */
const USDC=RECORDED.buildings.find(b=>b.name==='USDC')!;
for(const [what,path,name] of [['a guest',PLACE,SHORT],['one of the 21',`/city?building=${USDC.address.toLowerCase()}`,'USDC']] as const)test(`a link to ${what} opens also when the city answers late`,async({page})=>{
  const answer=live(),began=Date.now();await openCity(page,async()=>{await new Promise(done=>setTimeout(done,Math.max(0,began+6500-Date.now())));return answer();},{flat:true,path,early:true,more:told()});await expect(say(page)).toHaveText(name,{timeout:15_000});expect(where(page)).toBe(path);
});
test('whoever went on is not called back by a late link',async({page})=>{
  const answer=live(),began=Date.now();await openCity(page,async()=>{await new Promise(done=>setTimeout(done,Math.max(0,began+6500-Date.now())));return answer();},{flat:true,path:PLACE,early:true,more:told()});await page.waitForTimeout(4500);await box(page).fill('us');await page.waitForTimeout(5000);await expect(page.locator('html')).not.toHaveClass(/held/);
});
test('a list that changes while the building is read does not close the way to it',async({page})=>{
  const began=Date.now();let slow=false,ready=()=>{};const held=new Promise<void>(done=>{ready=done;}),answer=told()[ASK],changed=()=>Date.now()-began>9000;
  await openCity(page,()=>live(changed()?{buildings:RECORDED.buildings.map(b=>b.slot===9?{...b,count:7_654_321}:b)}:{})(),{flat:true,path:PLACE,more:{[ASK]:async(call:{path:string})=>{if(slow)await held;return answer(call);}}});
  await expect(say(page)).toHaveText(SHORT);await page.getByRole('button',{name:'Back to the city'}).click();slow=true;await page.waitForTimeout(Math.max(0,8000-(Date.now()-began)));
  // The list is asked for every ten seconds, the building waits for four.
  await page.goBack();await expect.poll(()=>page.evaluate(()=>[...document.querySelectorAll('#buildings span')].some(item=>item.textContent==='7,654,321')),{intervals:[50],timeout:15_000}).toBe(true);ready();await expect(say(page)).toHaveText(SHORT);await expect(rows(page).first()).toHaveText('2 transactions in the last 24 hours');
});
test('after a guest a search for one of the 21 stands in the address as well',async({page})=>{
  await openCity(page,live(),{flat:true,more:told()});await search(page,X);await expect(say(page)).toHaveText(SHORT);await search(page,'usdc');await expect(say(page)).toHaveText('USDC');const path=`/city?building=${USDC.address.toLowerCase()}`;expect(where(page)).toBe(path);
  await page.reload();await expect(say(page)).toHaveText('USDC');await page.goBack();await expect(say(page)).toHaveText(SHORT);expect(where(page)).toBe(PLACE);
});
test('the own house never stands in the address, and following it is not counted as an address without a building',async({page})=>{
  await openCity(page,live(),{flat:true,followed:()=>({addresses:[Y]}),more:told(),house:()=>({address:Y,count:1,counted:{from:T-86400,to:T},events:[]})});await search(page,X);await expect(say(page)).toHaveText(SHORT);await search(page,Y);await expect(say(page)).toHaveText('Your house');expect(where(page)).toBe('/city');
  await page.getByRole('button',{name:'Buildings'}).click();await expect(page.locator('#own')).toBeVisible();await expect(page.locator('#mine')).toBeHidden();
});
test('two quick steps back do not open the building that was left',async({page})=>{
  let slow=false,ready=()=>{};const held=new Promise<void>(done=>{ready=done;}),answer=told()[ASK];await openCity(page,live(),{flat:true,more:{[ASK]:async(call:{path:string})=>{if(slow)await held;return answer(call);}}});
  await search(page,X);await expect(say(page)).toHaveText(SHORT);await page.getByRole('button',{name:'Back to the city'}).click();await expect(page.locator('html')).not.toHaveClass(/held/);expect(where(page)).toBe('/city');slow=true;
  await page.goBack();expect(where(page)).toBe(PLACE);await page.goBack();expect(where(page)).toBe('/city');
  // Not even for a moment: the next answer about the city would close it again.
  await page.evaluate(()=>{const seen=window as unknown as {opened:boolean};seen.opened=false;new MutationObserver(()=>{if(document.documentElement.classList.contains('held'))seen.opened=true;}).observe(document.documentElement,{attributeFilter:['class']});});
  ready();await page.waitForTimeout(800);expect(await page.evaluate(()=>(window as unknown as {opened:boolean}).opened)).toBe(false);
});
test('a followed address that got a building of the day is not listed twice while the next one is read',async({page})=>{
  const now=live();let fresh=false,ready=()=>{};const held=new Promise<void>(done=>{ready=done;}),answer=told()[ASK],listed=()=>page.evaluate(()=>document.querySelector('#buildings')!.textContent!);
  await openCity(page,()=>{const next=now();return fresh?{...next,buildings:next.buildings.map(building=>building.slot===12?{...building,address:X,name:'Orden',level:'verified',source:null}:building)}:next;},{flat:true,followed:()=>({addresses:[X,Y]}),more:{[ASK]:async(call:{path:string})=>{if(call.path.includes(Y))await held;return answer(call);}}});
  await expect.poll(listed).toContain(SHORT);fresh=true;await expect.poll(listed,{intervals:[50],timeout:25_000}).toContain('Orden');expect(await listed()).not.toContain(SHORT);ready();await expect.poll(listed).toContain('0xb318…b318');
});

for(const language of ['tr','en'] as const)test(`the owner of a quiet project finds its name and all its transactions (${language})`,async({page})=>{
  await openCity(page,live(),{language,path:`/city?building=${X}`,more:told({name:'SocialPay',level:'verified',source:'https://github.com/example/contracts',count:0,total:49})});await expect(say(page)).toHaveText('SocialPay');
  await expect(rows(page)).toHaveText(language==='tr'?['Toplam 49 işlem, son 24 saatte yok','Bu ad resmi kaynakta yazıyor.','Bu bina, aradığın için burada. Takip edersen her gelişinde burada durur.']:['49 transactions in total, none in the last 24 hours','The name is written in an official source.','This building is here because you searched for it. Follow it and it stays here every time you come back.']);
  await expect(page.locator('#acts a').first()).toHaveAttribute('href','https://github.com/example/contracts');
});
