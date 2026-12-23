import {expect,test} from '@playwright/test';
import {mockApi,openAs} from '../support/api';

test('email sign-in asks for one link and then waits',async({page})=>{
  const {unexpected,calls}=await mockApi(page,{'POST /auth/email/start':{ok:true,message:'sent'}});
  await openAs(page,'/?login=1');
  const dialog=page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('E-posta',{exact:true}).fill('test@example.org');
  const send=dialog.getByRole('button',{name:'Bağlantı gönder'});
  await send.click();
  await expect(send).toBeDisabled();
  const starts=calls.filter(call=>call.path.startsWith('/auth/email/start'));
  expect(starts).toHaveLength(1);
  expect(starts[0].body).toEqual({email:'test@example.org',redirect:'/'});
  expect(unexpected).toEqual([]);
});
