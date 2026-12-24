import {expect,test} from 'bun:test';
import {readFileSync,readdirSync} from 'node:fs';

const root=new URL('../src/',import.meta.url),read=(path:string)=>readFileSync(new URL(path,root),'utf8');
const json=(name:string)=>JSON.parse(read(`i18n/${name}`)) as Record<string,string>;
const folder='components/terminal/wallet/',files=readdirSync(new URL(folder,root)).filter(name=>/\.tsx?$/.test(name)).map(name=>folder+name);
const shared:Record<string,string>=Object.assign({},...[...read('i18n/index.tsx').matchAll(/from '\.\/([\w-]+\.json)'/g)].map(match=>json(match[1])));
const own=json('wallet-en.json'),pages=json('entity-en.json'),dictionary:Record<string,string>={...own,...pages,...shared};
const quoted=(source:string,form:RegExp)=>[...source.matchAll(form)].map(match=>match[1].replace(/\\'/g,"'"));
const holes=(text:string)=>(text.match(/\{\d\}/g)||[]).sort().join();
/** The sentences of the list are chosen by name and translated where they are drawn. */
const sentences=quoted(read('wallet-page.ts').split('export function lineSentence')[1],/'([^'\n]*\{0\}[^'\n]*)'/g);
const all=[...new Set([...files.flatMap(file=>quoted(read(file),/\bt\('((?:[^'\\]|\\.)*)'/g)),...sentences])];

test('every text of the wallet page has an English one with the same blanks',()=>{
  expect(all.length).toBeGreaterThan(50);expect(sentences.length).toBeGreaterThan(10);
  expect(all.filter(text=>!dictionary[text])).toEqual([]);
  expect(all.filter(text=>holes(dictionary[text])!==holes(text))).toEqual([]);
});
test('no text is written in two dictionaries, and none is left over',()=>{
  expect(Object.keys(own).filter(text=>text in shared||text in pages)).toEqual([]);
  expect(Object.keys(own).filter(text=>!all.includes(text))).toEqual([]);
});
test('the page brings the English of the parts it shares with the detail pages',()=>{
  expect(read(`${folder}WalletPage.tsx`)).toMatch(/addEnglish\(entityTexts\)/);expect(read(`${folder}WalletPage.tsx`)).toMatch(/addEnglish\(walletTexts\)/);
});
test('no small print, and nothing that signs by itself',()=>{
  const css=read(`${folder}wallet.css`);expect(css).not.toMatch(/!important|text-transform/);
  expect([...css.matchAll(/font-size:(\d+)px|font:(?:\d+ )?(\d+)px/g)].filter(match=>Number(match[1]||match[2])<12)).toEqual([]);
  for(const file of files)expect(read(file)).not.toMatch(/useSignMessage|signMessage|sendTransaction|writeContract/);
});
