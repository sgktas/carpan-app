import {expect,type Page} from '@playwright/test';
import {EMPTY_FILTER,matchesFilter,type Filter} from '../../src/tx-filter';
import {mockApi,openAs,type Answer} from './api';
import {LAST,liveAnswer} from './live-fixture';
import {recordAnswer,recorded} from './record-fixture';

const LIVE='/onchain/networks/5042/live',RECORD='/arc/transactions';
export const count=(part:Partial<Filter>)=>recorded.filter(tx=>matchesFilter(tx,{...EMPTY_FILTER,...part},null)).length;
export async function open(page:Page,{path='/arc',record=recordAnswer(LAST) as Answer,routes={} as Record<string,Answer>,view={} as Parameters<typeof openAs>[2],phone=false}={}){
  if(phone)await page.setViewportSize({width:375,height:812});
  const mock=await mockApi(page,{[LIVE]:liveAnswer(LAST,{liveMs:60_000}),[RECORD]:record,...routes});await openAs(page,path,view);
  await expect(page.locator('.tl-block').first()).toBeVisible();return {...mock,asked:()=>mock.calls.filter(call=>call.path.startsWith(RECORD))};
}
export const rows=(page:Page)=>page.locator('.tl-tx'),said=(page:Page)=>page.locator('.tf-said'),filterButton=(page:Page)=>page.getByRole('button',{name:/^(Filtre|Filter)( \(\d+\))?$/});
export const group=(page:Page,name:string)=>page.locator('.tf-panel').getByRole('group',{name,exact:true}),chip=(page:Page,where:string,name:string|RegExp)=>group(page,where).getByRole('button',{name});
export const plain=async(page:Page)=>{const toggle=page.getByRole('button',{name:'Tekrarları topla'});await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','false');};
/** No sideways scroll and no text below 12 px. */
export async function tidy(page:Page){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  expect(await page.evaluate(()=>[...document.querySelectorAll('.tl-bar *,.tv-bar *,.tl-note,.tl-note *,.tf-panel,.tf-panel *,.tf-sum *,.tf-more *,.tl-none *')].filter(item=>item.checkVisibility()&&[...item.childNodes].some(node=>node.nodeType===3&&node.textContent!.trim())&&parseFloat(getComputedStyle(item).fontSize)<12).map(item=>item.textContent))).toEqual([]);
  const panel=page.locator('.tl-sheet');if(await panel.count())expect(await panel.evaluate(box=>box.scrollWidth-box.clientWidth)).toBe(0);
}
