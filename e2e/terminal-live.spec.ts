import {expect,test,type Page} from '@playwright/test';
import {mockApi,openAs,Refusal,type Answer} from './support/api';
import {FIRST,inBlock,liveAnswer,txRow,type LiveOptions} from './support/live-fixture';

const LIVE='/onchain/networks/5042/live';
/** Opens the screen on a recorded head; `state` moves it on. */
async function openLive(page:Page,{head=FIRST+30,path='/',options={} as LiveOptions,routes={} as Record<string,Answer>,view={} as Parameters<typeof openAs>[2]}={}){
  const state={head,options,answer:null as unknown};
  const {calls}=await mockApi(page,{[LIVE]:()=>state.answer||liveAnswer(state.head,state.options),...routes});
  await openAs(page,path,view);
  await expect(page.locator('.tl-block').first()).toBeVisible();
  return {state,calls,asked:(text:string)=>calls.filter(call=>call.path.includes(text)).length};
}
const block=(page:Page,number:number)=>page.locator(`.tl-block[data-block="${number}"]`);
const rows=(page:Page)=>page.locator('.tl-tx');
const spaced=(number:number)=>number.toLocaleString('tr-TR');

test('the strip names the last full day instead of an unfinished today',async({page})=>{
  await openLive(page);
  const strip=page.getByRole('group',{name:'Ağ durumu'});
  await expect(strip).toContainText('22 Aralık işlemi');await expect(strip).toContainText('264.566');await expect(strip).not.toContainText('Bugünkü');
  await expect(strip).toContainText(spaced(FIRST+30));await expect(strip).toContainText('0,5 sn');await expect(strip).toContainText('%1,8');
});

test('a missing figure is a dash',async({page})=>{
  const answer={...liveAnswer(FIRST+30),stats:null};
  await openLive(page,{routes:{[LIVE]:answer,'/onchain/networks/5042/data?kind=txChart':new Refusal(503,'x')}});
  await expect(page.getByRole('group',{name:'Ağ durumu'}).getByText('—').first()).toBeVisible();
  await expect(page.getByRole('group',{name:'Ağ durumu'})).not.toContainText('NaN');
});

for(const [device,width,count] of [['desktop',1440,18],['phone',375,16]] as const)test(`the rail shows ${count} blocks on a ${device}, one square for each transaction`,async({page})=>{
  await page.setViewportSize({width,height:900});await openLive(page);
  await expect(page.locator('.tl-block')).toHaveCount(count);
  const busy=FIRST+30;// eight transactions
  await expect(block(page,busy).locator('.tl-sq')).toHaveCount(inBlock(busy).length);
  const failed=inBlock(busy).filter(tx=>tx.ok===false).length;
  await expect(block(page,busy)).toHaveAccessibleName(`Blok ${spaced(busy)}, ${inBlock(busy).length} işlem, ${failed} başarısız`);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
});

test('pressing a block opens its transactions, pressing again returns to the stream',async({page})=>{
  await openLive(page);const busy=FIRST+30;
  await block(page,busy).click();
  await expect(block(page,busy)).toHaveAttribute('aria-pressed','true');
  await expect(rows(page)).toHaveCount(inBlock(busy).length);
  await page.getByRole('button',{name:'Canlı akışa dön'}).click();
  await expect(block(page,busy)).toHaveAttribute('aria-pressed','false');
  expect(await rows(page).count()).toBeGreaterThan(inBlock(busy).length);
});

test('a chosen block stays after the chain has moved past it',async({page})=>{
  const {state}=await openLive(page);const busy=FIRST+30;
  await block(page,busy).click();await page.mouse.move(0,0);
  for(const head of [FIRST+50,FIRST+70,FIRST+90,FIRST+110]){state.head=head;await expect(block(page,head)).toBeVisible();}
  await expect(page.locator('.tl-pick')).toContainText(spaced(busy));await expect(rows(page)).toHaveCount(inBlock(busy).length);
});

test('an empty block says why it is empty and asks nothing',async({page})=>{
  const {asked}=await openLive(page);const empty=FIRST+29;
  await block(page,empty).click();
  await expect(page.getByText('Bu blok boş, içinde işlem yok. Arc işlem gelmese de blok üretir.')).toBeVisible();
  expect(asked('blockTransactions')).toBe(0);
});

test('a block whose transactions are not loaded asks for them once, and again only on request',async({page})=>{
  const busy=FIRST+30;let refuse=true;
  const {asked}=await openLive(page,{options:{drop:tx=>tx.block===busy&&(tx.position||0)>1},routes:{'/onchain/networks/5042/data':()=>refuse?new Refusal(503,'Kaynak yanıt vermiyor.'):{...liveAnswer(busy),kind:'blockTransactions',items:inBlock(busy).map(txRow),detail:null,nextCursor:null}}});
  await expect(block(page,busy).locator('.tl-sq.is-open')).toHaveCount(inBlock(busy).filter(tx=>(tx.position||0)>1).length);
  await block(page,busy).click();
  await expect(page.getByRole('button',{name:'Yeniden dene'})).toBeVisible();expect(asked('blockTransactions')).toBe(1);
  refuse=false;await page.getByRole('button',{name:'Yeniden dene'}).click();
  await expect(rows(page)).toHaveCount(inBlock(busy).length);expect(asked('blockTransactions')).toBe(2);
});

test('blocks that were never loaded leave a named gap',async({page})=>{
  const {state}=await openLive(page,{head:FIRST+30,options:{blocks:10}});
  state.head=FIRST+45;
  await expect(page.locator('.tl-gap')).toHaveText('5 blok yüklenmedi');
});

test('pause stops the reading, resume continues it',async({page})=>{
  const {state,asked}=await openLive(page);
  await page.getByRole('button',{name:'Canlı akışı duraklat'}).click();await expect(page.getByText('Duraklatıldı')).toBeVisible();
  const before=asked(LIVE);state.head=FIRST+40;await page.waitForTimeout(1800);
  expect(asked(LIVE)).toBeLessThanOrEqual(before+1);await expect(block(page,FIRST+40)).toHaveCount(0);
  await page.getByRole('button',{name:'Canlı akışı sürdür'}).click();await expect(block(page,FIRST+40)).toBeVisible();
});

test('an answer in the older form still opens the screen',async({page})=>{
  await mockApi(page);await openAs(page,'/');
  await expect(page.locator('.tl-block').first()).toBeVisible();expect(await rows(page).count()).toBeGreaterThan(5);
});

test('stored and saving answers are named',async({page})=>{
  const {state}=await openLive(page,{options:{mode:'cached'}});
  await expect(page.locator('.tl-state')).toContainText('Kayıtlı veri');
  state.options={mode:'saving'};await expect(page.locator('.tl-state')).toContainText('Tasarruf modu');
  state.options={};await expect(page.locator('.tl-state')).toContainText('Canlı');
});

test('when the source fails the last picture stays and the failure is said',async({page})=>{
  const {state}=await openLive(page);const count=await rows(page).count();
  state.answer=new Refusal(503,'Zincir verisi alınamadı.');
  await expect(page.getByRole('alert')).toContainText('Son başarılı görüntü korunuyor.');
  await expect(rows(page)).toHaveCount(count);await expect(page.locator('.tl-block')).toHaveCount(18);
  state.answer=null;await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a first load that fails offers a retry',async({page})=>{
  let refuse=true;await mockApi(page,{[LIVE]:()=>refuse?new Refusal(503,'Zincir verisi alınamadı.'):liveAnswer(FIRST+30,{liveMs:60_000})});await openAs(page,'/');
  await expect(page.getByRole('alert')).toBeVisible();refuse=false;await page.getByRole('button',{name:'Yeniden dene'}).click();
  await expect(page.locator('.tl-block').first()).toBeVisible();
});

test('tabs move with the arrow keys and the choice is remembered',async({page})=>{
  await openLive(page);const tabs=page.getByRole('tablist',{name:'Canlı Arc ağı'}).getByRole('tab');
  await expect(tabs).toHaveText(['İşlemler','Bloklar','Token transferleri','Köprü']);
  await tabs.first().focus();await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();await expect(tabs.nth(1)).toHaveAttribute('aria-selected','true');
  await page.reload();await expect(tabs.nth(1)).toHaveAttribute('aria-selected','true');
  await page.keyboard.press('Tab');
  await page.locator(`.tl-blockrow[data-block="${FIRST+30}"]`).click();
  await expect(tabs.first()).toHaveAttribute('aria-selected','true');await expect(rows(page)).toHaveCount(inBlock(FIRST+30).length);
});

test('transfers keep their filters and pages, bridge keeps its list',async({page})=>{
  await openLive(page);
  await page.getByRole('tab',{name:'Token transferleri'}).click();
  await expect(page.locator('.at-feed-table tbody tr').first()).toBeVisible();await expect(page.getByRole('button',{name:'Filtreler'})).toBeVisible();
  await page.getByRole('tab',{name:'Köprü'}).click();await expect(page.getByRole('tabpanel')).toContainText('Arc');
});

test('the chain holds still under the pointer and says what is waiting',async({page})=>{
  const {state}=await openLive(page);
  await block(page,FIRST+28).hover();state.head=FIRST+34;
  await expect(page.getByText('Şerit sabit, 4 yeni blok var')).toBeVisible();await expect(page.locator('.tl-block').first()).toHaveAttribute('data-block',String(FIRST+30));
  await page.mouse.move(0,0);await expect(page.locator('.tl-block').first()).toHaveAttribute('data-block',String(FIRST+34));
});

test('blocks are walked with the arrow keys',async({page})=>{
  await openLive(page);const newest=page.locator('.tl-block').first();
  await newest.focus();await page.keyboard.press('ArrowRight');await expect(page.locator('.tl-block').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');await expect(page.locator('.tl-block[aria-pressed=true]')).toHaveCount(1);
});
