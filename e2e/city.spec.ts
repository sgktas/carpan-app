import {expect,test} from '@playwright/test';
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

test('the Terminal does not carry the city',()=>{
  const files=staticFiles('index.html');for(const [name,{text}] of files)expect([name,text.includes('WebGLRenderer')]).toEqual([name,false]);
  expect(sum(files,'.js')+sum(files,'.css')).toBeLessThanOrEqual(TERMINAL_BYTES+600);
});
