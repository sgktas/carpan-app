import {expect,test} from '@playwright/test';
import {mockApi,openAs} from '../support/api';
import {readOnlyWallet} from '../support/wallet';

const recipient='0x2222222222222222222222222222222222222222';
const request={reference:'CRP-TEST-1',recipient,expectedRaw6:'125500000',remainingRaw18:'125500000000000000000',paymentState:'open',chainId:5042,token:'0x3600000000000000000000000000000000000000',decimals:6};

test('the payment page shows the requested amount and recipient and never asks for a signature',async({page})=>{
  const {unexpected}=await mockApi(page,{'/finance/pay/test-token':request}),wallet=await readOnlyWallet(page);
  await openAs(page,'/pay/test-token');
  await expect(page.getByLabel('Ödeme alıcısı')).toHaveValue(recipient);
  await expect(page.locator('.cc-amount strong')).toHaveText('125.5 USDC');
  await expect(page.getByText('CRP-TEST-1')).toBeVisible();
  // The network is cut, so the review stops before any quote and no pay button appears.
  await page.getByRole('button',{name:'Ödemeyi ve ücreti incele'}).click();
  await expect(page.locator('.cc-checkout [role=alert]').first()).toBeVisible();
  await expect(page.locator('.cc-checkout-review')).toHaveCount(0);
  expect(await wallet.signRequests()).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('a settled request offers no payment',async({page})=>{
  const {unexpected}=await mockApi(page,{'/finance/pay/test-token':{...request,paymentState:'settled',remainingRaw18:'0'}});
  await openAs(page,'/pay/test-token');
  await expect(page.getByText('Bu talebin tutarı karşılanmış. Yeniden ödeme yapma.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Ödemeyi ve ücreti incele'})).toHaveCount(0);
  expect(unexpected).toEqual([]);
});
