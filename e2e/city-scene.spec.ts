import {expect,test,type Page} from '@playwright/test';
import {mockApi,openAs} from './support/api';

/* These run one after another at the lowest quality, so the speed of the computer decides nothing. */
test.describe.configure({mode:'serial'});
const FIXED=[...Array(10)].map((_,slot)=>({slot,address:`0x${String(slot+1).padStart(40,'0')}`,name:`Known ${slot}`,level:'listed',source:null,count:null}));
type Hook={city:{detailed:Promise<void>;inspect():{vehicles:readonly {state:string}[];trains:number;badNumbers:number;geometries:number;textures:number};spawn(event:object):boolean;warm(seconds:number):void;level():number};open():Promise<void>;close():{geometries:number;textures:number}};
const hook=(page:Page)=>page.waitForFunction(()=>document.documentElement.classList.contains('moving')&&(window as unknown as {__city?:Hook}).__city,null,{timeout:90_000});

async function openCity(page:Page){
  const errors:string[]=[];page.on('pageerror',error=>errors.push(String(error)));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.addInitScript(()=>{(window as unknown as {__cityTest:object}).__cityTest={level:3};});
  await mockApi(page,{'/arc/city':{buildings:FIXED,counted:null,head:{block:1,at:1_798_470_000},age:0,events:[]}});
  await openAs(page,'/city',{language:'en'});await hook(page);return errors;
}

test('a city with only the ten fixed buildings draws',async({page})=>{
  test.setTimeout(150_000);const errors=await openCity(page);
  const seen=await page.evaluate(()=>{const {city}=(window as unknown as {__city:Hook}).__city;
    for(let n=0;n<12;n++)city.spawn({hash:`0x${String(n).padStart(64,'0')}`,block:1,at:0,say:n%4?'moved':'failed',coin:'USDC',units:10**(6+n%6),to:n%3?`0x${String(n%10+1).padStart(40,'0')}`:null});
    city.warm(6);const {vehicles,...rest}=city.inspect();return {...rest,cars:vehicles.length,level:city.level()};});
  expect(seen).toMatchObject({badNumbers:0,trains:0,level:3});expect(seen.cars).toBeGreaterThan(5);expect(seen.geometries).toBeGreaterThan(20);
  // Something is really on the canvas: the picture is not one colour.
  const colours=await page.evaluate(()=>new Promise<number>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const c=document.createElement('canvas');c.width=64;c.height=36;const g=c.getContext('2d')!;(window as unknown as {__city:{draw():void}}).__city.draw();g.drawImage(document.querySelector<HTMLCanvasElement>('#city')!,0,0,64,36);const d=g.getImageData(0,0,64,36).data,set=new Set<number>();for(let i=0;i<d.length;i+=4)set.add((d[i]>>4)*256+(d[i+1]>>4)*16+(d[i+2]>>4));done(set.size);}))));
  expect(colours).toBeGreaterThan(20);expect(errors).toEqual([]);
});

test('opening and closing the city five times leaves nothing behind',async({page})=>{
  test.setTimeout(300_000);const errors=await openCity(page);
  const left=await page.evaluate(async()=>{const it=(window as unknown as {__city:Hook}).__city,list=[];for(let k=0;k<5;k++){if(k)await it.open();await it.city.detailed;list.push(it.close());}return list;});
  expect(left.length).toBe(5);expect(left[0].geometries).toBe(0);// three.js keeps one small table of its own.
  expect(left[0].textures).toBeLessThanOrEqual(1);for(const item of left)expect(item).toEqual(left[0]);expect(errors).toEqual([]);
});
