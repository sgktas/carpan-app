import {expect,test} from 'bun:test';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {cityLanguage} from '../src/city/language';
import type {CityBuilding} from '../src/city/contract';
import {credits} from '../src/city/credits';
import {countLine,words} from '../src/city/words';

const root=join(import.meta.dir,'..'),read=(file:string)=>readFileSync(join(root,file),'utf8');
const sources=['city.html','welcome.html',...readdirSync(join(root,'src/city'),{recursive:true}).map(name=>`src/city/${String(name).replaceAll('\\','/')}`).filter(name=>/\.(ts|css|json|html)$/.test(name))];

test('language: link, then the site choice, then the browser, otherwise English',()=>{
  expect(cityLanguage('en','tr',['tr-TR'])).toBe('en');expect(cityLanguage(null,'tr',['de-DE'])).toBe('tr');
  expect(cityLanguage(null,null,['tr-TR','en'])).toBe('tr');expect(cityLanguage(null,null,['de-DE','tr'])).toBe('en');
  expect(cityLanguage('de','xx',[])).toBe('en');
});

test('both languages hold the same words and none is empty',()=>{
  const tr=words('tr') as Record<string,string>,en=words('en') as Record<string,string>;
  expect(Object.keys(tr).sort()).toEqual(Object.keys(en).sort());
  const holes=(text:string)=>(text.match(/\{\d\}/g)??[]).sort();
  for(const key of Object.keys(tr)){for(const text of [tr[key],en[key]])expect(text.trim()).not.toBe('');expect([key,holes(tr[key])]).toEqual([key,holes(en[key])]);}
  expect(tr.tagline).toBe('Arc ağı, canlı bir şehir olarak');expect(en.tagline).toBe('The Arc network, live as a city');
  expect(tr.independent).toBe("Çarpan'ın bağımsız projesidir. Arc ya da Circle'ın resmi ürünü değildir.");
  expect(en.independent).toBe('An independent project by Carpan. Not an official Arc or Circle product.');
});

test('the name never joins a Circle mark',()=>{
  expect(sources).toContain('src/city/words.ts');
  for(const name of sources)expect([name,/\b(arc|circle|usdc|eurc|cctp)[\s_-]?city\b/i.exec(read(name))?.[0]??null]).toEqual([name,null]);
  expect(words('en').name).toBe('Carpan City');expect(words('tr').name).toBe('Carpan City');
});

test('city.html carries its own share card and no inline script',()=>{
  const html=read('city.html'),meta=(name:string)=>new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)"`).exec(html)?.[1];
  expect(html).toContain('<title>Carpan City — The Arc network, live as a city</title>');
  expect(meta('description')).toBeTruthy();expect(meta('og:title')).toBe('Carpan City');expect(meta('og:description')).toBeTruthy();expect(meta('og:url')).toBe('https://carpan.app/city');
  expect(meta('og:image')).toBe('https://carpan.app/images/carpan-city-card-v1.jpg');expect([meta('og:image:width'),meta('og:image:height')]).toEqual(['1200','630']);expect(meta('twitter:card')).toBe('summary_large_image');
  expect(html).toContain('<link rel="canonical" href="https://carpan.app/city" />');
  expect([...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].map(match=>[/\bsrc="/.test(match[1]),match[2].trim()])).toEqual([[true,'']]);
  expect(html).not.toMatch(/\son[a-z]+="|https:\/\/fonts\./);
});

test('the welcome page is the city with the name of the home page, and is shared as the city',()=>{
  const page=read('welcome.html'),city=read('city.html'),index=read('index.html'),body=(html:string)=>/<body>[\s\S]*<\/body>/.exec(html)?.[0],title=(html:string)=>/<title>([^<]+)/.exec(html)?.[1],meta=(html:string,name:string)=>new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)"`).exec(html)?.[1];
  expect(body(page)).toBeTruthy();expect(body(page)).toBe(body(city));expect(page).toContain('<html lang="en" class="welcome">');expect(city).not.toContain('class="welcome"');
  expect(title(page)).toBe(title(index)!);expect(meta(page,'description')).toBe(meta(index,'description')!);
  for(const name of ['og:title','og:description','og:image','og:image:width','og:image:height','og:image:alt','twitter:card','twitter:image','twitter:image:alt'])expect([name,meta(page,name)]).toEqual([name,meta(city,name)!]);expect(meta(page,'og:url')).toBe('https://carpan.app/');
  const icons=(html:string)=>html.match(/<link rel="(?:icon|apple-touch-icon)"[^>]+>/g);expect(icons(page)).toEqual(icons(index));
  expect(page).toContain('<link rel="canonical" href="https://carpan.app/" />');expect(page).not.toMatch(/<script>|\son[a-z]+="|https:\/\/fonts\./);
  for(const word of ['ask','news','about','enter','explore','signIn','aboutUs','privacy','terms'] as const)expect(city).toContain(`data-word="${word}">${words('en')[word]}<`);
});

test('each still picture stays under 120 KB',()=>{for(const name of ['still-wide.webp','still-phone.webp'])expect(statSync(join(root,'src/city/assets',name)).size).toBeLessThanOrEqual(120*1024);});

test('the share picture is 1200 by 630 and under 300 KB',()=>{
  const bytes=readFileSync(join(root,'public/images/carpan-city-card-v1.jpg'));expect(bytes.length).toBeLessThan(300*1024);expect(bytes.length).toBeGreaterThan(40*1024);
  let at=2;while(at<bytes.length&&!(bytes[at+1]>=0xc0&&bytes[at+1]<=0xc2))at+=2+bytes.readUInt16BE(at+2);expect([bytes.readUInt16BE(at+7),bytes.readUInt16BE(at+5)]).toEqual([1200,630]);
});
test('the building card tells the count and its day',()=>{
  const building:CityBuilding={slot:2,address:'0x1',name:'One',level:'verified',source:null,count:12_345},at=(day:number,h=0,m=0)=>Date.UTC(2026,11,day,h,m)/1000;
  expect([countLine(building,{from:at(27),to:at(28)},'tr'),countLine(building,{from:at(27),to:at(28)},'en')]).toEqual(['12.345 işlem, 27 Aralık 2026','12,345 transactions, December 27, 2026']);
  expect(countLine(building,{from:at(28,9,6),to:at(28,14,49)},'tr')).toBe('12.345 işlem, 28 Aralık 2026, 09.06–14.49 UTC');expect(countLine({...building,count:1},{from:at(27),to:at(28)},'en')).toBe('1 transaction, December 27, 2026');
  expect(countLine({...building,count:null},{from:at(27),to:at(28)},'tr')).toBeNull();expect(countLine(building,null,'tr')).toBeNull();
});
test('the page credits every CC BY model with its author, source, licence and that it was changed',()=>{
  const {items}=JSON.parse(read('src/city/assets/SOURCES.json')) as {items:{author:string;url:string;license:string;licenseUrl:string;changed:boolean}[]},owed=items.filter(item=>item.license.startsWith('CC BY'));expect(owed.length).toBe(3);expect(owed.every(item=>item.changed)).toBe(true);
  for(const language of ['tr','en'] as const){const told=credits(language),text=told.map(part=>part.text).join(''),links=told.flatMap(part=>part.href??[]);for(const item of owed){expect(text).toContain(item.author);expect(links).toContain(item.url);expect(links).toContain(item.licenseUrl);}expect(text).toContain(language==='tr'?'değiştirildi':'modified');expect(text).toContain('CC BY 4.0');}
});
