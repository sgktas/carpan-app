import {expect,test,type Page} from '@playwright/test';
import {GUEST as PLACE,type CityGuest} from '../src/city/contract';
import {words} from '../src/city/words';
import {GUEST,MEMBER,Refusal,type Call} from './support/api';
import {live,openCity,T,type Hook} from './support/city';

test.setTimeout(120_000);
const X='0x'+'a207'.repeat(10),Y='0x'+'b318'.repeat(10),SHORT='0xa207…a207',HERE=`/city?building=${X}`,LOGIN=`/login?next=${encodeURIComponent(HERE)}`,KEY='carpan-city-follow';
const GUEST_X:CityGuest={address:X,name:null,level:'address',source:null,count:2,counted:{from:T-86400,to:T}};
const say=(page:Page)=>page.locator('#say'),rows=(page:Page)=>page.locator('#rows>*'),where=(page:Page)=>{const {pathname,search}=new URL(page.url());return pathname+search;},waiting=(page:Page)=>page.evaluate(key=>sessionStorage.getItem(key),KEY);
/** A server that remembers who is signed in and what they follow. */
function account(signedIn:boolean,refuse:()=>Refusal|null=()=>null){
  const state={signedIn,list:[] as string[],posts:[] as unknown[]};
  return {state,followed:()=>({addresses:state.signedIn?state.list:[]}),more:{'/arc/city/building':(call:Call)=>({...GUEST_X,address:new URLSearchParams(call.path.split('?')[1]).get('address')!}),'/auth/status':()=>state.signedIn?MEMBER:GUEST,'POST /auth/email/complete':()=>{state.signedIn=true;return {user:MEMBER.user};},
    'POST /arc/following':(call:Call)=>{state.posts.push(call.body);const no=refuse()??(state.signedIn?null:new Refusal(401,'closed'));if(no)return no;const {contractAddress}=call.body as {contractAddress:string};state.list.unshift(contractAddress);return {following:true,contractAddress};}}};
}

for(const language of ['tr','en'] as const)test(`a member follows with one press (${language})`,async({page})=>{
  const {state,followed,more}=account(true),w=words(language),errors=await openCity(page,live(),{language,path:HERE,followed,more});await expect(say(page)).toHaveText(SHORT);await expect(page.locator('#enter')).toHaveText(w.account);
  const button=page.getByRole('button',{name:w.followIt,exact:true});await button.click();await expect(rows(page).first()).toHaveText(w.mine);await expect(button).toHaveCount(0);await expect(page.locator('#caption')).toBeFocused();
  await expect(page.locator('#rows')).not.toContainText(w.found);await expect.poll(()=>page.evaluate(()=>(window as unknown as Hook).__city.city!.inspect().flags.map(flag=>flag.slot))).toEqual([PLACE]);expect(state.posts).toEqual([{contractAddress:X}]);
  // Now it stays when the reader goes back to the city.
  await page.getByRole('button',{name:w.back}).click();await page.waitForTimeout(500);expect(where(page)).toBe('/city');expect(await page.evaluate(()=>(window as unknown as Hook).__city.city!.inspect().guest)).not.toBeNull();expect(errors).toEqual([]);
});

test('a guest signs in, returns to the same building and follows it once',async({page})=>{
  const {state,followed,more}=account(false);await openCity(page,live(),{language:'tr',flat:true,path:HERE,followed,more});await expect(say(page)).toHaveText(SHORT);await page.getByRole('button',{name:'Takip et',exact:true}).click();
  await page.waitForURL(url=>url.pathname+url.search===LOGIN);expect(await waiting(page)).toBe(X);expect(state.posts).toEqual([]);
  await page.goto(`${LOGIN}#email_token=${'t'.repeat(43)}`);await page.getByRole('button',{name:'E-posta girişini tamamla'}).click();
  await page.waitForURL(url=>url.pathname+url.search===HERE);await expect(rows(page).first()).toHaveText('Takip ediyorsun');expect(state.posts).toEqual([{contractAddress:X}]);expect(await waiting(page)).toBeNull();
  await page.reload();await expect(rows(page).first()).toHaveText('Takip ediyorsun');expect(state.posts).toHaveLength(1);
});
test('whoever is signed in already goes from the sign-in straight to the city',async({page})=>{
  const {followed,more}=account(true);await openCity(page,live(),{language:'tr',flat:true,path:`/?login=1&next=${encodeURIComponent(HERE)}`,followed,more,early:true});await page.waitForURL(url=>url.pathname+url.search===HERE);await expect(say(page)).toHaveText(SHORT);
});
test('the way through the wallet page ends in the city as well',async({page})=>{
  const {followed,more}=account(true);await openCity(page,live(),{language:'tr',flat:true,path:`/wallet/setup?continue=${encodeURIComponent(HERE)}`,followed,more,early:true});await page.getByRole('link',{name:/devam et/}).click();await expect(say(page)).toHaveText(SHORT);
});

test('a link alone never makes anyone follow',async({page})=>{
  const {state,followed,more}=account(true);await openCity(page,live(),{language:'tr',flat:true,path:HERE,followed,more});await expect(say(page)).toHaveText(SHORT);await expect(page.locator('#enter')).toHaveText('Hesabım');await page.waitForTimeout(700);expect(state.posts).toEqual([]);
  // Not even when another building waits in this tab.
  await page.evaluate(([key,other])=>sessionStorage.setItem(key,other),[KEY,Y]);await page.reload();await expect(say(page)).toHaveText(SHORT);await expect(page.locator('#enter')).toHaveText('Hesabım');await page.waitForTimeout(700);expect(state.posts).toEqual([]);expect(await waiting(page)).toBeNull();
});
test('coming back without signing in follows nothing',async({page})=>{
  const {state,followed,more}=account(false);await openCity(page,live(),{language:'tr',flat:true,path:HERE,followed,more});await page.getByRole('button',{name:'Takip et',exact:true}).click();await page.waitForURL(url=>url.pathname==='/login');
  // Closing the sign-in leads to the building, not to the Terminal.
  await page.getByRole('button',{name:'Ana sayfa'}).click();await page.waitForURL(url=>url.pathname+url.search===HERE);await expect(say(page)).toHaveText(SHORT);expect(await waiting(page)).toBeNull();await expect(page.getByRole('button',{name:'Takip et',exact:true})).toBeEnabled();
  state.signedIn=true;await page.reload();await expect(page.locator('#enter')).toHaveText('Hesabım');await page.waitForTimeout(700);expect(state.posts).toEqual([]);
});
test('the back button of the browser forgets the wish as well',async({page})=>{
  const {followed,more}=account(false);await openCity(page,live(),{language:'tr',flat:true,path:HERE,followed,more});await expect(say(page)).toHaveText(SHORT);
  await page.evaluate(([key,address])=>{sessionStorage.setItem(key,address);dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));},[KEY,X]);expect(await waiting(page)).toBeNull();
});

for(const language of ['tr','en'] as const)for(const [status,key] of [[400,'followFull'],[503,'followFailed']] as const)test(`a refusal says so and can be tried again (${status}, ${language})`,async({page})=>{
  let refused=true;const {state,followed,more}=account(true,()=>refused?new Refusal(status,'closed'):null),w=words(language);await openCity(page,live(),{language,flat:true,path:HERE,followed,more});const button=page.getByRole('button',{name:w.followIt,exact:true});
  await button.click();await expect(page.locator('#rows')).toContainText(w[key]);await expect(button).toBeEnabled();expect(where(page)).toBe(HERE);refused=false;await button.click();await expect(rows(page).first()).toHaveText(w.mine);await expect(page.locator('#rows')).not.toContainText(w[key]);expect(state.posts).toHaveLength(2);
});
test('a session that has ended leads to the sign-in',async({page})=>{
  const {followed,more}=account(true,()=>new Refusal(401,'closed'));await openCity(page,live(),{language:'tr',flat:true,path:HERE,followed,more});await expect(page.locator('#enter')).toHaveText('Hesabım');await page.getByRole('button',{name:'Takip et',exact:true}).click();await page.waitForURL(url=>url.pathname+url.search===LOGIN);expect(await waiting(page)).toBe(X);
});
test('the button rests while the answer is on its way',async({page})=>{
  let ready=()=>{};const held=new Promise<void>(done=>{ready=done;}),{state,followed,more}=account(true),post=more['POST /arc/following'];await openCity(page,live(),{language:'tr',flat:true,path:HERE,followed,more:{...more,'POST /arc/following':async(call:Call)=>{await held;return post(call);}}});await expect(page.locator('#enter')).toHaveText('Hesabım');
  const button=page.getByRole('button',{name:'Takip et',exact:true});await button.click();await expect(button).toBeDisabled();ready();await expect(button).toHaveCount(0);expect(state.posts).toHaveLength(1);
});
test('whoever signed in in another tab meanwhile follows at once',async({page})=>{
  const {state,followed,more}=account(false);await openCity(page,live(),{language:'tr',flat:true,path:HERE,followed,more});await expect(say(page)).toHaveText(SHORT);await page.waitForTimeout(500);state.signedIn=true;
  await page.getByRole('button',{name:'Takip et',exact:true}).click();await expect(rows(page).first()).toHaveText('Takip ediyorsun');expect(where(page)).toBe(HERE);expect(state.posts).toHaveLength(1);await expect(page.locator('#enter')).toHaveText('Hesabım');
});

/* From the review: an answer belongs to the building that was asked about. */
test('a refusal that comes before the card is still told, aloud as well',async({page})=>{
  const {state,followed,more}=account(true,()=>new Refusal(400,'closed')),building=more['/arc/city/building'];
  await page.addInitScript(([key,address])=>sessionStorage.setItem(key,address),[KEY,X]);await openCity(page,live(),{language:'tr',flat:true,path:HERE,early:true,followed,more:{...more,'/arc/city/building':async(call:Call)=>{await new Promise(done=>setTimeout(done,1500));return building(call);}}});
  await expect(say(page)).toHaveText(SHORT);expect(state.posts).toHaveLength(1);await expect(page.locator('#rows').getByRole('alert')).toHaveText(words('tr').followFull);
});
for(const status of [503,401])test(`an answer about one building says nothing about the next (${status})`,async({page})=>{
  let ready=()=>{};const held=new Promise<void>(done=>{ready=done;}),{followed,more}=account(true);await openCity(page,live(),{language:'tr',flat:true,path:HERE,followed,more:{...more,'POST /arc/following':async()=>{await held;return new Refusal(status,'closed');}}});await expect(page.locator('#enter')).toHaveText('Hesabım');
  await page.getByRole('button',{name:'Takip et',exact:true}).click();await page.locator('#find input').fill(Y);await page.keyboard.press('Enter');await expect(say(page)).toHaveText('0xb318…b318');ready();await page.waitForTimeout(800);
  await expect(page.getByRole('button',{name:'Takip et',exact:true})).toBeEnabled();await expect(page.locator('#rows')).not.toContainText(words('tr').followFailed);expect(where(page)).toBe(`/city?building=${Y}`);expect(await waiting(page)).toBeNull();
});
