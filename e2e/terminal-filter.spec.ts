import {expect,test,type Page} from '@playwright/test';
import {GUEST,MEMBER,mockApi,openAs,Refusal,type Answer} from './support/api';
import {FIRST,LAST,inBlock,liveAnswer} from './support/live-fixture';
import {recordAnswer,recorded} from './support/record-fixture';
import {EMPTY_FILTER,matchesFilter,type Filter} from '../src/tx-filter';

const LIVE='/onchain/networks/5042/live',RECORD='/arc/transactions',EURC='0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1';
const count=(part:Partial<Filter>)=>recorded.filter(tx=>matchesFilter(tx,{...EMPTY_FILTER,...part},null)).length;
async function open(page:Page,{path='/arc',record=recordAnswer(LAST) as Answer,routes={} as Record<string,Answer>,view={} as Parameters<typeof openAs>[2],phone=false}={}){
  if(phone)await page.setViewportSize({width:375,height:812});
  const mock=await mockApi(page,{[LIVE]:liveAnswer(LAST,{liveMs:60_000}),[RECORD]:record,...routes});await openAs(page,path,view);
  await expect(page.locator('.tl-block').first()).toBeVisible();return {...mock,asked:()=>mock.calls.filter(call=>call.path.startsWith(RECORD))};
}
const rows=(page:Page)=>page.locator('.tl-tx'),said=(page:Page)=>page.locator('.tf-said'),filterButton=(page:Page)=>page.getByRole('button',{name:/^(Filtre|Filter)( \(\d+\))?$/});
const group=(page:Page,name:string)=>page.locator('.tf-panel').getByRole('group',{name,exact:true}),chip=(page:Page,where:string,name:string|RegExp)=>group(page,where).getByRole('button',{name});
const plain=async(page:Page)=>{const toggle=page.getByRole('button',{name:'Tekrarları topla'});await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','false');};
/** No sideways scroll and no text below 12 px. */
async function tidy(page:Page){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  expect(await page.evaluate(()=>[...document.querySelectorAll('.tl-bar *,.tf-panel,.tf-panel *,.tf-sum *,.tf-more *,.tl-none *')].filter(item=>item.checkVisibility()&&[...item.childNodes].some(node=>node.nodeType===3&&node.textContent!.trim())&&parseFloat(getComputedStyle(item).fontSize)<12).map(item=>item.textContent))).toEqual([]);
  const panel=page.locator('.tl-sheet');if(await panel.count())expect(await panel.evaluate(box=>box.scrollWidth-box.clientWidth)).toBe(0);
}

test('nothing is asked and nothing changes until a filter is wanted',async({page})=>{
  const {asked}=await open(page);await expect(filterButton(page)).toBeVisible();await expect(page.locator('.tf-sum')).toHaveCount(0);await page.waitForTimeout(400);expect(asked()).toHaveLength(0);
  await filterButton(page).click();await expect(page.locator('.tf-panel')).toContainText('Seçim yapmadın, bütün akış görünüyor');
  await expect(chip(page,'Tür',/^Takas/)).toContainText(String(count({kinds:['swap']})));await expect(page.locator('.tf-sum')).toHaveCount(0);
  expect((await page.evaluate(()=>location.search))).toBe('');
});

test('choices narrow the list at once, are written in the address and can be taken off one by one',async({page})=>{
  const {asked}=await open(page);await plain(page);await filterButton(page).click();
  await chip(page,'Sonuç','Başarılı').click();await chip(page,'Tür',/^Takas/).click();await chip(page,'Token','USDC').click();await chip(page,'En az tutar','100').click();
  const usdc='0x3600000000000000000000000000000000000000',wanted=count({result:'ok',kinds:['swap'],token:usdc,min:'100'});
  await expect(said(page)).toHaveText(`${wanted} işlem, son 24 saat`);await expect(rows(page)).toHaveCount(wanted);
  await expect(page).toHaveURL(/\/arc\?result=ok&type=swap&token=usdc&min=100$/);await expect(filterButton(page)).toHaveText('Filtre (4)');await tidy(page);
  await page.getByRole('button',{name:'en az 100 USDC filtresini kaldır'}).click();await expect(rows(page)).toHaveCount(count({result:'ok',kinds:['swap'],token:usdc}));
  await page.locator('.tf-sum').getByRole('button',{name:'Temizle'}).click();await expect(page).toHaveURL(/\/arc$/);await expect(page.locator('.tf-sum')).toHaveCount(0);await expect(rows(page)).toHaveCount(50);
  // Free for the reader and for us: only the record itself was read.
  expect(asked().length).toBeGreaterThan(0);
});

test('a link opens the same list, and no other view reads it',async({page})=>{
  const {asked}=await open(page,{path:`/arc?type=transfer&token=${EURC}`});
  await expect(said(page)).toHaveText(`${count({kinds:['transfer'],token:EURC})} işlem, son 24 saat`);await expect(page.locator('.tf-chosen')).toContainText('Transfer');await expect(page.locator('.tf-chosen')).toContainText('EURC');
  await page.goto('/arc?view=bogus&type=transfer');await expect(page.locator('.tl-block').first()).toBeVisible();const before=asked().length;await page.waitForTimeout(400);expect(asked().length).toBe(before);await expect(page.locator('.tf-sum')).toHaveCount(0);
});

test('a failed transaction moved no money, so those choices go away',async({page})=>{
  await open(page,{path:'/arc?type=swap&min=5'});await filterButton(page).click();await chip(page,'Sonuç','Başarısız').click();
  await expect(page.locator('.tf-panel')).toContainText('Başarısız işlemde para hareket etmez.');await expect(group(page,'Tür')).toHaveCount(0);await expect(group(page,'En az tutar')).toHaveCount(0);
  await expect(page).toHaveURL(/\?result=failed$/);await expect(said(page)).toHaveText(`${count({result:'failed'})} işlem, son 24 saat`);
});

test('an amount is typed the way the language writes it; a token by address has none',async({page})=>{
  await open(page);await filterButton(page).click();const amount=page.getByLabel('En az tutar',{exact:true}).last();
  await amount.fill('1.000,5');await expect(page).toHaveURL(/\?min=1000\.5$/);await expect(page.locator('.tf-chosen')).toContainText('en az 1.000,5 USDC');
  await amount.fill('abc');await expect(amount).toHaveAttribute('aria-invalid','true');await expect(page).toHaveURL(/\?min=1000\.5$/);await amount.blur();await expect(amount).toHaveValue('1.000,5');
  await chip(page,'Token','Adresle seç').click();await expect(group(page,'En az tutar')).toHaveCount(0);
  const field=page.getByLabel('Token kontrat adresi');await field.fill('0x12');await expect(page).toHaveURL(/\/arc$/);await field.fill(EURC.replace('0xb','0xB'));await expect(page.locator('.tf-panel')).toContainText('Geçerli bir adres değil.');
  const other=recorded.flatMap(tx=>tx.movements!).find(item=>!/^0x(36|bef5|171a)/.test(item.token))!.token;await field.fill(other);await expect(page).toHaveURL(new RegExp(`token=${other}$`));await expect(said(page)).toHaveText(`${count({token:other})} işlem, son 24 saat`);
});

test('a row without an amount in its sentence says which movement passed the filter',async({page})=>{
  await open(page,{path:'/arc?type=call&token=eurc&min=50'});await expect(rows(page).first()).toContainText('en büyüğü 89,94 EURC');
});

test('the search box and the filter work together',async({page})=>{
  const {asked}=await open(page,{path:'/arc?result=failed'});await page.getByRole('searchbox',{name:'Yüklü işlemlerde ara'}).fill('execute_route');
  const wanted=recorded.filter(tx=>tx.ok===false&&tx.method==='execute_route').length;await expect(said(page)).toHaveText(`${wanted} işlem, son 24 saat`);await expect(rows(page)).toHaveCount(Math.min(100,wanted));
  expect(asked().at(-1)!.path).toContain('q=execute_route');await expect(page).toHaveURL(/\?result=failed$/);
});

test('a guest is told what needs an account and the list stays; the link of a watchlist says the same',async({page})=>{
  await open(page);await filterButton(page).click();await chip(page,'Kimin','Takip listem').click();
  await expect(page.locator('.tf-panel')).toContainText('Cüzdanım ve Takip listem için giriş gerekir.');await expect(page).toHaveURL(/\/arc$/);await expect(page.locator('.tf-sum')).toHaveCount(0);
  await page.goto('/arc?who=watch');await expect(page.getByRole('tabpanel',{name:'İşlemler'}).locator('.tl-none')).toContainText('Cüzdanım ve Takip listem için giriş gerekir.');await expect(rows(page)).toHaveCount(0);
  await page.getByRole('tabpanel',{name:'İşlemler'}).locator('.tl-none').getByRole('button',{name:'Giriş yap'}).click();await expect(page).toHaveURL(/\/login\?next=%2Farc%3Fwho%3Dwatch$/);
});

test('my wallet, my watchlist and one address',async({page})=>{
  const wallet=recorded.find(tx=>tx.ok)!.from,watched=recorded.find(tx=>tx.ok&&tx.from!==wallet)!.to!,member={...MEMBER,user:{...MEMBER.user,walletAddress:wallet,walletVerifiedAt:'2026-12-01T00:00:00.000Z'}};
  const {asked}=await open(page,{record:recordAnswer(LAST,{watched:[watched]}),routes:{'/auth/status':member,'/arc/following':[{contractAddress:watched,unreadEvents:0,lastSeenBlock:null}]}});
  await filterButton(page).click();await chip(page,'Kimin','Cüzdanım').click();await expect(page).toHaveURL(/\?who=me$/);await expect(said(page)).toHaveText(`${count({who:wallet})} işlem, son 24 saat`);
  // The address stays out of the link; the server is asked for it.
  expect(asked().at(-1)!.path).toContain(`who=${wallet}`);
  await chip(page,'Kimin','Takip listem').click();await expect(said(page)).toHaveText(`${count({who:watched})} işlem, son 24 saat`);expect(asked().at(-1)!.path).toContain('who=watch');
  await chip(page,'Kimin','Bir adres').click();await page.getByLabel('Adres',{exact:true}).fill(watched);await expect(page).toHaveURL(new RegExp(`who=${watched}$`));
});

test('when the record cannot be read the filter looks at the screen and says so',async({page})=>{
  let refuse=true;const answer=recordAnswer(LAST,{hours:2.5});
  await open(page,{path:'/arc?result=failed',record:(call=>refuse?new Refusal(503,'x'):answer(call)) as Answer});
  await expect(page.locator('.tl-note[role=alert]')).toContainText('Geçmiş kaydı şu anda okunamadı. Filtre yalnız ekrandaki 50 işleme bakıyor.');await expect(said(page)).toContainText('ekrandaki son işlemler');
  refuse=false;await page.getByRole('button',{name:'Yeniden dene'}).click();await expect(said(page)).toHaveText(`${count({result:'failed'})} işlem, son 2 saat 30 dakika`);await expect(page.locator('.tl-note[role=alert]')).toHaveCount(0);
});

test('an empty answer names the time it covers and offers a way out',async({page})=>{
  await open(page,{path:'/arc?min=999999999999',record:recordAnswer(LAST,{hours:0.5})});
  await expect(page.getByRole('tabpanel',{name:'İşlemler'}).locator('.tl-none')).toContainText('Bu filtreye son 30 dakika içinde uyan işlem yok. Yeni gelen uyarsa burada belirir.');await page.getByRole('tabpanel',{name:'İşlemler'}).locator('.tl-none').getByRole('button',{name:'Filtreyi temizle'}).click();await expect(rows(page).first()).toBeVisible();
});

test('older rows come a hundred at a time, also while a row is open, and nothing twice',async({page})=>{
  const {asked}=await open(page,{path:'/arc?result=ok',record:recordAnswer(LAST,{copies:3})});await plain(page);const all=count({result:'ok'})*3;
  await expect(rows(page)).toHaveCount(100);await expect(page.locator('.tf-more')).toContainText(`${all} işlemden ilk 100`);await rows(page).first().click();
  await page.getByRole('button',{name:'Daha eskiler'}).click();await expect(rows(page)).toHaveCount(200);expect(asked().some(call=>call.path.includes('before=100'))).toBe(true);
  const hashes=await rows(page).evaluateAll(items=>items.map(item=>(item as HTMLElement).dataset.hash));expect(new Set(hashes).size).toBe(200);
});

test('what is newer than the record comes from the screen',async({page})=>{
  await open(page,{path:'/arc?result=failed',record:recordAnswer(LAST-20)});await plain(page);await expect(rows(page)).toHaveCount(count({result:'failed'}));await expect(said(page)).toContainText(`${count({result:'failed'})} işlem`);
});

test('a block can still be opened and the filter waits for the way back',async({page})=>{
  await open(page,{path:'/arc?result=failed'});await page.locator(`.tl-block[data-block="${LAST}"]`).click();await expect(rows(page)).toHaveCount(inBlock(LAST).length);await expect(page.locator('.tf-sum')).toHaveCount(0);
  await page.getByRole('button',{name:'Canlı akışa dön'}).click();await expect(said(page)).toHaveText(`${count({result:'failed'})} işlem, son 24 saat`);expect(FIRST).toBeLessThan(LAST);
});

test('on a phone the filter comes up from the bottom with the grouping switch inside',async({page})=>{
  await open(page,{phone:true});await expect(page.getByRole('button',{name:'Tekrarları topla'})).toHaveCount(0);await tidy(page);await filterButton(page).click();
  const sheet=page.getByRole('dialog',{name:'Filtre'});await expect(sheet).toBeVisible();await expect(sheet.getByRole('button',{name:'Tekrarları topla'})).toBeVisible();await tidy(page);
  await chip(page,'Tür',/^Transfer/).click();const wanted=count({kinds:['transfer']});await expect(sheet).toContainText(`${recorded.length} işlemden ${wanted} tanesi uyuyor`);await tidy(page);
  for(const box of await sheet.getByRole('button').all())expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  await sheet.getByRole('button',{name:`${wanted} işlemi göster`}).click();await expect(sheet).toHaveCount(0);await expect(said(page)).toHaveText(`${wanted} işlem, son 24 saat`);await tidy(page);
  await filterButton(page).click();await page.keyboard.press('Escape');await expect(sheet).toHaveCount(0);await expect(filterButton(page)).toBeFocused();
});

for(const phone of [false,true])test(`every state reads in English on a ${phone?'phone':'desktop'}`,async({page})=>{
  await open(page,{path:'/arc?type=mint,create&min=1000',phone,view:{language:'en'}});await expect(said(page)).toHaveText(/\d+ transactions, last 24 hours/);await expect(page.locator('.tf-chosen')).toContainText('at least 1,000 USDC');
  await filterButton(page).click();const panel=page.locator('.tf-panel');await expect(panel).toContainText('transactions match');await tidy(page);await panel.getByRole('button',{name:'My watchlist'}).click();await expect(panel).toContainText('need an account');
  await panel.getByRole('button',{name:'Failed',exact:true}).click();await expect(panel).toContainText('A failed transaction moves no money');
  expect((await panel.innerText())+(await page.locator('.tf-sum').innerText())).not.toMatch(/[çğıöşüÇĞİÖŞÜ]/);await tidy(page);void GUEST;
});
