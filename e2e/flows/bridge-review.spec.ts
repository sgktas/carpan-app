import {expect,test} from '@playwright/test';
import {mockApi,openAs} from '../support/api';
import {TEST_WALLET,readOnlyWallet} from '../support/wallet';

test('the bridge shows a review and cannot send before a checked quote is accepted',async({page})=>{
  const {unexpected}=await mockApi(page),wallet=await readOnlyWallet(page);
  await openAs(page,'/bridge');
  await expect(page.getByRole('heading',{name:'Transfer özeti'})).toBeVisible();
  await expect(page.locator('.ab-wallet strong')).toContainText(TEST_WALLET.slice(0,6));
  await page.getByLabel('Köprü USDC miktarı').fill('25');
  await page.getByRole('button',{name:'Ücretleri hesapla'}).click();
  await expect(page.locator('.ab-form [role=alert]')).toBeVisible();
  await expect(page.getByRole('button',{name:'Gerçek USDC köprüle'})).toHaveCount(0);
  expect(await wallet.signRequests()).toEqual([]);
  expect(unexpected).toEqual([]);
});
