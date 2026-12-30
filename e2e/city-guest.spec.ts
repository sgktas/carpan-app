import {expect,test,type Page} from '@playwright/test';
import {GUEST,type CityGuest} from '../src/city/contract';
import {openCity,RECORDED,T,type Hook} from './support/city';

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
