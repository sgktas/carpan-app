import {expect,test} from 'bun:test';
import {readFileSync,readdirSync} from 'node:fs';
import {READY_VIEWS} from '../src/saved-views';
import {KIND_GROUPS,spanOf} from '../src/tx-filter';

const root=new URL('../src/',import.meta.url),read=(path:string)=>readFileSync(new URL(path,root),'utf8'),folder='components/terminal/live/';
const dictionary:Record<string,string>=Object.assign({},...[...read('i18n/index.tsx').matchAll(/from '\.\/([\w-]+\.json)'/g)].map(match=>JSON.parse(read(`i18n/${match[1]}`))));
const holes=(text:string)=>(text.match(/\{\d\}/g)||[]).sort().join();
const written=readdirSync(new URL(folder,root)).filter(name=>/\.tsx?$/.test(name)).flatMap(name=>[...read(folder+name).matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map(match=>match[1].replace(/\\'/g,"'")));
const refusals=['arcRecordRoutes.ts','arcViews.ts'].flatMap(name=>[...readFileSync(new URL(name,import.meta.url),'utf8').matchAll(/refuse\(\d+,'([^']+)'/g)].map(match=>match[1]));
const at=(minutes:number)=>new Date(Date.UTC(2026,11,24)+minutes*60_000).toISOString();
const spans=[0,5,60,150,1440].map(minutes=>spanOf({from:1,to:2,fromAt:at(0),toAt:at(minutes)})).map(span=>span.text);

test('every text of the live screen and the filter has an English one with the same blanks',()=>{
  const all=[...new Set([...written,...refusals,...spans,...KIND_GROUPS.map(group=>group.label),...READY_VIEWS.map(view=>view.label)])];
  expect(all.length).toBeGreaterThan(100);expect(refusals).toHaveLength(7);expect(new Set(spans).size).toBe(5);
  expect(all.filter(text=>!dictionary[text])).toEqual([]);expect(all.filter(text=>holes(dictionary[text])!==holes(text))).toEqual([]);
});
test('no small print in the filter',()=>{
  const css=read(`${folder}terminal-filter.css`);expect(css).not.toMatch(/!important/);
  expect([...css.matchAll(/font-size:(\d+)px/g)].filter(match=>Number(match[1])<12)).toEqual([]);
});
