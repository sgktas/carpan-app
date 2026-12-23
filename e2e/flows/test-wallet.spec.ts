import {expect,test} from '@playwright/test';
import {mockApi,openAs} from '../support/api';
import {readOnlyWallet} from '../support/wallet';

// The other flows prove "nothing was signed" with this list, so it must really record a request.
test('the test wallet writes down and refuses a signature',async({page})=>{
  await mockApi(page);const wallet=await readOnlyWallet(page);await openAs(page,'/bridge');
  const refused=await page.evaluate(()=>(window as unknown as {ethereum:{request(v:object):Promise<unknown>}}).ethereum.request({method:'personal_sign',params:[]}).then(()=>false,()=>true));
  expect(refused).toBe(true);expect(await wallet.signRequests()).toEqual(['personal_sign']);
});
