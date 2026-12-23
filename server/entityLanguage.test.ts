import {expect,test} from 'bun:test';
import {readFileSync,readdirSync} from 'node:fs';

const root=new URL('../src/',import.meta.url),read=(path:string)=>readFileSync(new URL(path,root),'utf8');
const files=[...readdirSync(new URL('components/terminal/entity/',root)).filter(name=>/\.tsx?$/.test(name)).map(name=>`components/terminal/entity/${name}`),'pages/EntityPages.tsx','components/terminal/AddressTools.tsx','components/terminal/live/AddressActions.tsx'];
// Merged in the order the app merges them, so a later file's word wins here too.
const shared:Record<string,string>=Object.assign({},...[...read('i18n/index.tsx').matchAll(/from '\.\/([\w-]+\.json)'/g)].map(match=>JSON.parse(read(`i18n/${match[1]}`))));
const own:Record<string,string>=JSON.parse(read('i18n/entity-en.json')),dictionary:Record<string,string>={...own,...shared};
const texts=(source:string)=>[...source.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map(match=>match[1].replace(/\\'/g,"'"));
const holes=(text:string)=>(text.match(/\{\d\}/g)||[]).sort().join();

test('every text of the detail pages has an English one with the same blanks',()=>{
  const all=[...new Set(files.flatMap(file=>texts(read(file))))];expect(all.length).toBeGreaterThan(60);
  expect(all.filter(text=>!dictionary[text])).toEqual([]);
  expect(all.filter(text=>holes(dictionary[text])!==holes(text))).toEqual([]);
});
test('a text used by other screens stays in the shared dictionary, and none is written twice',()=>{
  expect(Object.keys(own).filter(text=>text in shared)).toEqual([]);
  const here=new Set(files.filter(name=>name.includes('/entity/')||name.includes('EntityPages')).flatMap(file=>texts(read(file))));
  expect(Object.keys(own).filter(text=>!here.has(text))).toEqual([]);
  expect([...new Set(files.filter(name=>!name.includes('/entity/')&&!name.includes('EntityPages')).flatMap(file=>texts(read(file))))].filter(text=>!shared[text])).toEqual([]);
});
test('the pages draw with their own classes and never shout',()=>{
  for(const file of files.filter(name=>name.includes('/entity/')))expect(read(file)).not.toMatch(/className=["'`{][^>]*\b(aw|cx|at)-/);
  const css=read('components/terminal/entity/entity.css');expect(css).not.toMatch(/!important|text-transform/);
  expect([...css.matchAll(/font-size:(\d+)px|font:(?:\d+ )?(\d+)px/g)].filter(match=>Number(match[1]||match[2])<12)).toEqual([]);
});
