import {expect,test} from 'bun:test';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {cityLanguage} from '../src/city/language';
import {words} from '../src/city/words';

const root=join(import.meta.dir,'..'),read=(file:string)=>readFileSync(join(root,file),'utf8');
const sources=['city.html',...readdirSync(join(root,'src/city'),{recursive:true}).map(name=>`src/city/${String(name).replaceAll('\\','/')}`).filter(name=>/\.(ts|css|json|html)$/.test(name))];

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

test('each still picture stays under 120 KB',()=>{for(const name of ['still-wide.webp','still-phone.webp'])expect(statSync(join(root,'src/city/assets',name)).size).toBeLessThanOrEqual(120*1024);});
