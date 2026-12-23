import {expect,test,type Page} from '@playwright/test';
import {mockApi,openAs} from '../support/api';

/** Turkish capitals turn "Mainnet" into "MAİNNET", so no visible Terminal text may be capitalised by a style. */
const capitalised=(page:Page)=>page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('body *')]
  .filter(item=>getComputedStyle(item).textTransform==='uppercase'&&[...item.childNodes].some(node=>node.nodeType===3&&node.textContent?.trim()))
  .map(item=>item.innerText.slice(0,40)));

for(const path of ['/','/arc?view=explorer','/arc?view=flow','/bridge','/arc/addresses/0x3333333333333333333333333333333333333333'])test(`no label is capitalised by a style on ${path}`,async({page})=>{
  await mockApi(page);await openAs(page,path);
  await expect(page.locator('main').first()).toBeVisible();await page.waitForLoadState('networkidle');
  expect(await capitalised(page)).toEqual([]);
  expect(await page.evaluate(()=>document.body.innerText)).not.toContain('MAİNNET');
});

test('the search window keeps its group names as written',async({page})=>{
  await mockApi(page);await openAs(page,'/');
  await page.waitForLoadState('networkidle');await page.keyboard.press('/');
  await expect(page.locator('.cp-group').first()).toBeVisible();
  expect(await capitalised(page)).toEqual([]);
});

test('explorer tables shorten long amounts and keep the exact value in the title',async({page})=>{
  await mockApi(page);await openAs(page,'/arc?view=explorer&chain=5042&data=transfers');
  const cells=page.locator('.cx-table [data-amount]');
  await expect(cells.first()).toBeVisible();
  // After the decimal comma a table cell shows at most six digits.
  for(const text of await cells.allInnerTexts())expect((text.split(',')[1]||'').length).toBeLessThanOrEqual(6);
  await expect(cells.first()).toHaveAttribute('title',/\d/);
});
