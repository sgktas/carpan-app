import {readFileSync} from 'node:fs';
import {expect,test,type Page} from '@playwright/test';
import {mockApi,openAs} from './support/api';
import {laterFiles,staticFiles} from './support/built';

/** Static JS and CSS of index.html before the city existed (29 December 2026). */
const TERMINAL_BYTES=2_075_798;
const sum=(files:Map<string,{bytes:number;text:string}>,kind:string)=>[...files].filter(([name])=>name.endsWith(kind)).reduce((total,[,{bytes}])=>total+bytes,0);

test('the picture and the words come before the 3D code',async({page})=>{
  const held=laterFiles('city.html');expect(held.length).toBeGreaterThan(0);
  await mockApi(page);let asked=0;
  await page.route(url=>held.some(name=>url.pathname.endsWith(name)),()=>{asked++;});
  await openAs(page,'/city',{language:'tr'});
  await expect(page.getByRole('heading',{level:1,name:'Carpan City'})).toBeVisible();
  await expect(page.getByText('Arc ağı, canlı bir şehir olarak')).toBeVisible();
  await expect(page.getByText("Çarpan'ın bağımsız projesidir. Arc ya da Circle'ın resmi ürünü değildir.")).toBeVisible();
  const still=page.locator('#still img');await expect(still).toBeVisible();expect(await still.evaluate((image:HTMLImageElement)=>image.decode().then(()=>image.naturalWidth))).toBeGreaterThan(900);
  await expect.poll(()=>asked).toBeGreaterThan(0);
  await expect(page).toHaveTitle('Carpan City — Arc ağı, canlı bir şehir olarak');
});

test('the address opens the city, in the language of the link, and asks nobody else',async({page})=>{
  const others:string[]=[];page.on('request',request=>{const url=new URL(request.url());if(!['127.0.0.1','localhost'].includes(url.hostname)&&/^http/.test(url.protocol))others.push(url.href);});
  await mockApi(page);await openAs(page,'/city?lang=en',{language:'tr'});
  await expect(page.getByText('The Arc network, live as a city')).toBeVisible();await expect(page.locator('html')).toHaveAttribute('lang','en');
  await page.getByRole('button',{name:'TR'}).click();await expect(page.getByText('Arc ağı, canlı bir şehir olarak')).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('carpan-language'))).toBe('tr');expect(others).toEqual([]);
});

test('the first code of the city stays small',()=>{
  const files=staticFiles('city.html');expect(sum(files,'.js')).toBeGreaterThan(0);expect(sum(files,'.js')).toBeLessThanOrEqual(40*1024);
  for(const [name,{text}] of files)expect([name,/react\.element|__reactFiber|Buffer\.from|WebGLRenderer/.exec(text)?.[0]??null]).toEqual([name,null]);
});

test('both city pages announce the 3D code and the models, the Terminal does not',()=>{
  const told=(page:string)=>[...readFileSync(new URL(`../.local/e2e-dist/${page}`,import.meta.url),'utf8').matchAll(/<link[^>]*data-later[^>]*href="\/(assets\/[^"]+)"[^>]*>/g)].map(match=>match[1]);
  for(const page of ['city.html','welcome.html']){const [code,models,...more]=told(page);expect(laterFiles(page)).toContain(code);expect(models).toMatch(/^assets\/models-[\w-]+\.bin$/);expect(more).toEqual([]);}
  expect(told('index.html')).toEqual([]);
});

test('the Terminal does not carry the city',()=>{
  const files=staticFiles('index.html');for(const [name,{text}] of files)expect([name,text.includes('WebGLRenderer')]).toEqual([name,false]);
  expect(sum(files,'.js')+sum(files,'.css')).toBeLessThanOrEqual(TERMINAL_BYTES+600);
});

type Seen={__city:{city:{level():number;inspect():{camera:number[]}}|null};__cityTest:{level?:number;frame?:number}};
const ANSWER={buildings:[],counted:null,head:{block:1,at:1_798_470_000},age:0,events:[]},shown=(page:Page)=>page.waitForFunction(()=>document.documentElement.classList.contains('moving'),null,{timeout:60_000});

test('without WebGL, or on a device that is too slow, the picture stays',async({page,context})=>{
  test.setTimeout(120_000);const errors:string[]=[];page.on('pageerror',error=>errors.push(String(error)));
  await page.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});await mockApi(page,{'/arc/city':ANSWER});await openAs(page,'/city',{language:'en'});
  await expect(page.locator('html')).toHaveClass(/still/);await expect(page.locator('html')).not.toHaveClass(/moving/);await expect(page.getByRole('heading',{level:1,name:'Carpan City'})).toBeVisible();await expect(page.locator('#still img')).toBeVisible();
  // A device with 19 frames a second: the first steps lower the quality, then the city closes.
  const slow=await context.newPage();slow.on('pageerror',error=>errors.push(String(error)));await slow.addInitScript(()=>{(window as unknown as Seen).__cityTest={level:2,frame:1/60};});await mockApi(slow,{'/arc/city':ANSWER});await openAs(slow,'/city',{language:'en'});await shown(slow);
  expect(await slow.evaluate(()=>(window as unknown as Seen).__city.city?.level())).toBe(2);await slow.evaluate(()=>{(window as unknown as Seen).__cityTest.frame=1/19;});
  await slow.waitForFunction(()=>(window as unknown as Seen).__city.city?.level()===3,null,{timeout:60_000});await expect(slow.locator('html')).toHaveClass(/still/,{timeout:60_000});await expect(slow.locator('html')).not.toHaveClass(/moving/);
  expect(await slow.evaluate(()=>(window as unknown as Seen).__city.city)).toBeNull();await expect(slow.locator('#still img')).toBeVisible();expect(errors).toEqual([]);
});

test('with reduced motion the camera stays still',async({page})=>{
  test.setTimeout(120_000);await page.emulateMedia({reducedMotion:'reduce'});await page.addInitScript(()=>{(window as unknown as Seen).__cityTest={level:3,frame:1/60};});
  await mockApi(page,{'/arc/city':ANSWER});await openAs(page,'/city',{language:'en'});await shown(page);
  const camera=()=>page.evaluate(()=>(window as unknown as Seen).__city.city!.inspect().camera),first=await camera();await page.waitForTimeout(2000);const later=await camera();
  expect(first).toHaveLength(3);later.forEach((value,k)=>expect(value).toBeCloseTo(first[k],3));
});
