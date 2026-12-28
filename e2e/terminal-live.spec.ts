import {readFileSync} from 'node:fs';
import {expect,test,type Page} from '@playwright/test';
import {MEMBER,mockApi,openAs,Refusal,type Answer} from './support/api';
import {FIRST,LAST,inBlock,liveAnswer,sample,txRow,type LiveOptions} from './support/live-fixture';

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

for(const [language,label,width] of [['tr','Şehir olarak izle',1440],['en','Watch as a city',375]] as const)test(`one plain link leads from the Terminal to the city (${language}, ${width} px)`,async({page})=>{
  await page.setViewportSize({width,height:900});await openLive(page,{view:{language}});
  const link=page.locator('a[href="/city"]');await expect(link).toHaveCount(1);await expect(link).toBeVisible();await expect(link).toHaveText(label);
  // The app sends an address it does not know to its own first page, so the browser itself has to leave.
  await page.evaluate(()=>{(window as unknown as {stayed:boolean}).stayed=true;});await link.click();await expect(page.getByRole('heading',{name:'Carpan City'})).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/city');expect(await page.evaluate(()=>(window as unknown as {stayed?:boolean}).stayed)).toBeUndefined();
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
  await page.getByRole('tab',{name:'Köprü'}).click();await expect(page.getByRole('tabpanel',{name:'Köprü'})).toContainText('Arc');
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

const list=(page:Page)=>page.locator('.tl-txs'),toggle=(page:Page)=>page.getByRole('button',{name:'Tekrarları topla'});
/** On a phone the switch is inside the filter. */
const ungroupOnPhone=async(page:Page)=>{await page.getByRole('button',{name:'Filtre',exact:true}).click();await toggle(page).click();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);};
const search=(page:Page)=>page.getByRole('searchbox',{name:'Yüklü işlemlerde ara'});
const at=(hash:string)=>`.tl-tx[data-hash="${hash}"]`;

test('live rows read as sentences and equal calls share a row until the switch is off',async({page})=>{
  await openLive(page,{head:LAST,options:{liveMs:60_000}});
  await expect(rows(page).filter({hasText:'0xbcc4…fbf5, PerpSettlement adresine 99,84 USDC gönderdi'})).toHaveCount(1);
  const group=rows(page).filter({hasText:'0xb747…e77c, 0xcea0…019c kontratını 15 kez çağırdı, hepsi başarısız'});
  await expect(group).toHaveCount(1);const grouped=await rows(page).count();
  await toggle(page).click();await expect(toggle(page)).toHaveAttribute('aria-pressed','false');
  await expect(rows(page)).toHaveCount(50);expect(grouped).toBeLessThan(40);
});

test('an opened group shows its span, its total fee and each transaction; the reason is asked once and named',async({page})=>{
  const {asked}=await openLive(page,{head:LAST,options:{liveMs:700},routes:{'/onchain/networks/5042/data':{items:[],detail:{revert_reason:'succeeded to fail'},nextCursor:null}}});
  const group=rows(page).filter({hasText:'hepsi başarısız'}).first();expect(asked('kind=tx&')).toBe(0);
  await group.click();
  const info=page.locator('.tl-group');await expect(info).toContainText('Toplam ücret');await expect(info).toContainText('Son işlemin hata nedeni: “succeeded to fail”');
  await expect(page.locator('.tl-tx.is-part')).toHaveCount(15);await page.waitForTimeout(1500);expect(asked('kind=tx&')).toBe(1);
});

test('search looks in every loaded transaction, leaves the chosen block and offers the whole chain',async({page})=>{
  await openLive(page,{head:LAST});await block(page,LAST).click();await expect(page.locator('.tl-pick')).toBeVisible();
  await search(page).fill('EURC');await expect(page.locator('.tl-pick')).toHaveCount(0);await expect(toggle(page)).toHaveCount(0);
  await search(page).fill('execute_route');const failed=sample.transactions.slice().sort((a,b)=>b.block-a.block||(b.position||0)-(a.position||0)).slice(0,50).filter(tx=>tx.method==='execute_route').length;
  await expect(rows(page)).toHaveCount(failed);
  await search(page).fill('böyle bir şey yok');await expect(page.getByText('Eşleşen işlem yok. Aramayı değiştir.')).toBeVisible();
  await page.getByRole('button',{name:'Bütün zincirde ara'}).click();
  await expect(page.getByRole('combobox',{name:'Terminal araması'})).toHaveValue('böyle bir şey yok');
});

const plain=sample.transactions.find(tx=>tx.block>FIRST+100&&tx.ok&&tx.method==='deposit')!,broken=sample.transactions.find(tx=>tx.block>FIRST+100&&tx.ok===false)!;
test('a row opens at once from what is loaded; the failure reason follows and can be asked again',async({page})=>{
  let refuse=true;
  const {asked}=await openLive(page,{head:LAST,routes:{'/onchain/networks/5042/data':()=>refuse?new Refusal(503,'x'):{items:[],detail:{revert_reason:'0x5cd5d233'},nextCursor:null}}});
  await toggle(page).click();
  await page.locator(at(plain.hash)).click();const detail=page.getByRole('region',{name:'İşlem ayrıntısı'});
  await expect(detail).toContainText(plain.hash);await expect(detail).toContainText('Başarılı');await expect(detail).toContainText(plain.from);await expect(detail.locator('.tl-moves li').first()).toContainText('AERO-CL #54322');expect(asked('kind=tx&')).toBe(0);
  await page.locator(at(broken.hash)).click();await expect(detail).toHaveCount(1);await expect(detail).toContainText('Alınamadı');
  refuse=false;await detail.getByRole('button',{name:'Yeniden dene'}).click();await expect(detail).toContainText('Kontratın kendi hata kodu 0x5cd5d233');
});

test('an unknown result is called unknown, an unread movement is not called absent',async({page})=>{
  await openLive(page,{head:LAST,options:{withoutMovements:true,change:tx=>tx.hash===plain.hash?{...tx,ok:null}:tx}});
  await toggle(page).click();const row=page.locator(at(plain.hash));
  await expect(row.getByRole('img',{name:'Durum bilinmiyor'})).toBeVisible();await expect(row).toContainText('kontratını çağırdı');
  await row.click();const detail=page.getByRole('region',{name:'İşlem ayrıntısı'});await expect(detail).toContainText('Durum bilinmiyor');await expect(detail).toContainText('Token hareketleri okunamadı.');
});

test('a false USDC is written with its address and a warning',async({page})=>{
  const token='0x12ab000000000000000000000000000000cdef12';
  await openLive(page,{head:LAST,options:{movements:{[plain.hash]:[{from:plain.from,to:plain.to!,token,symbol:'USDC',decimals:18,raw:'5000000000000000000',nftId:null,trusted:false}]}}});
  await toggle(page).click();const row=page.locator(at(plain.hash));
  await expect(row).toContainText('5,00 USDC (0x12ab…ef12)');await expect(row).toContainText('Bilinen USDC değil');
});

test('an open row keeps its place, the focus and the scroll while new blocks arrive',async({page})=>{
  const {state,asked}=await openLive(page,{head:FIRST+90});await toggle(page).click();
  const chosen=rows(page).nth(20);await chosen.scrollIntoViewIfNeeded();await chosen.click();await page.mouse.move(0,0);
  const hash=await chosen.getAttribute('data-hash'),panel=page.locator('#tl-panel'),top=await panel.evaluate(node=>node.scrollTop),before=asked(LIVE);expect(top).toBeGreaterThan(0);
  for(const step of [100,110,119]){state.head=FIRST+step;await expect(block(page,FIRST+step)).toBeVisible();}
  expect(asked(LIVE)).toBeGreaterThan(before+2);
  expect(await panel.evaluate(node=>node.scrollTop)).toBe(top);await expect(rows(page).nth(20)).toHaveAttribute('data-hash',hash!);await expect(page.locator(at(hash!))).toBeFocused();
  await page.getByRole('button',{name:/yeni işlem$/}).click();await expect(rows(page).first()).toContainText(spaced(LAST));await expect(page.getByRole('region',{name:'İşlem ayrıntısı'})).toHaveCount(0);
});

test('watching without an account leads to the sign-in and back',async({page})=>{
  await openLive(page,{head:LAST,path:'/arc'});await toggle(page).click();await page.locator(at(plain.hash)).click();
  await page.getByRole('button',{name:'İzle',exact:true}).click();
  await expect(page.getByRole('dialog',{name:/Giriş|Carpan/}).first()).toBeVisible();
});

test('with an account the watch, the alert and the flow carry the chosen address',async({page})=>{
  const {calls}=await openLive(page,{head:LAST,routes:{'/auth/status':MEMBER,'/arc/views':[],'/arc/following':[],'POST /arc/following':{ok:true},'POST /arc/alerts':{id:'1'}}});
  await toggle(page).click();await page.locator(at(plain.hash)).click();const detail=page.getByRole('region',{name:'İşlem ayrıntısı'});
  await detail.getByRole('button',{name:'İzle',exact:true}).click();
  await expect.poll(()=>calls.filter(call=>call.method==='POST'&&call.path.startsWith('/arc/following')).map(call=>call.body)).toEqual([{contractAddress:plain.from}]);
  await detail.getByRole('button',{name:/^Hedef/}).click();
  await expect(detail.getByRole('link',{name:'Akışını gör'})).toHaveAttribute('href',new RegExp(`view=flow&address=${plain.to}&token=0x3600000000000000000000000000000000000000`));
  await detail.getByRole('button',{name:'Alarm kur'}).click();await expect(detail).toContainText('Bildirim şimdilik yalnız Çarpan içinde görünür.');
  await detail.getByLabel('Yön').selectOption('in');await detail.getByLabel('En az').fill('1.500,5');await detail.getByRole('button',{name:'Alarmı kaydet'}).click();
  await expect.poll(()=>calls.filter(call=>call.path==='/arc/alerts'&&call.method==='POST').map(call=>call.body)).toEqual([{address:plain.to,name:expect.stringContaining('alarmı'),kind:'token_transfer',direction:'in',minimum:'1500.5',token:'0x3600000000000000000000000000000000000000'}]);
});

test('on a phone the detail is a window that closes three ways and gives the focus back',async({page})=>{
  await page.setViewportSize({width:375,height:812});await openLive(page,{head:LAST});
  const row=page.locator(at(plain.hash)),sheet=page.getByRole('dialog',{name:'İşlem ayrıntısı'});
  for(const close of [()=>page.keyboard.press('Escape'),()=>page.mouse.click(180,20),()=>sheet.getByRole('button',{name:'Kapat'}).click()]){
    await row.click();await expect(sheet).toBeVisible();await expect(sheet).toContainText(plain.hash);await close();await expect(sheet).toHaveCount(0);await expect(row).toBeFocused();
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
});

test('the most called addresses come from the last hundred transactions and filter the list',async({page})=>{
  await openLive(page,{head:LAST,options:{liveMs:60_000}});
  const panel=page.getByRole('region',{name:'En çok çağrılan adresler'});await expect(panel).toContainText('son 50 işlem');
  const first=panel.getByRole('listitem').first();await expect(first).toContainText('0xcea0…019c');await expect(first).toContainText('15 çağrı');await expect(first).toContainText('hepsi başarısız');
  await first.getByRole('button').click();await expect(rows(page)).toHaveCount(15);await expect(search(page)).toHaveValue(/^0xcea0/);
  await first.getByRole('button').click();await expect(search(page)).toHaveValue('');
});

test('new and verified contracts open their own pages and an index that is behind says so',async({page})=>{
  await openLive(page,{routes:{'/arc/status':{chainId:5042,network:'Arc Mainnet',lastProcessedBlock:1,lastObservedHead:1501,lagBlocks:1500,deploymentCount:1,live:true}}});
  const panel=page.getByRole('region',{name:'Kontratlar'});
  await expect(panel.getByRole('listitem').first().getByRole('link')).toHaveAttribute('href',/^\/arc\/addresses\/0x[0-9a-f]{40}$/);
  await expect(panel).toContainText('Kontrat indeksi 1.500 blok geride.');await expect(panel.getByRole('link',{name:'Tümü'})).toHaveAttribute('href','/arc?view=contracts');
  await panel.getByRole('tab',{name:'Kodu doğrulananlar'}).click();await expect(panel).toContainText('Storage');await expect(panel.getByRole('link',{name:'Tümü'})).toHaveAttribute('href','/arc?view=verified');
});

const TOKENS='/onchain/networks/5042/data?kind=tokens';
test('tokens are listed by holders with two-digit prices, and a refused list can be asked again',async({page})=>{
  let refuse=true;const recorded=JSON.parse(readFileSync(new URL('./fixtures/public.json',import.meta.url),'utf8')).answers[TOKENS];
  await openLive(page,{routes:{[TOKENS]:()=>refuse?new Refusal(503,'x'):recorded}});
  const panel=page.getByRole('region',{name:'Tokenlar, sahip sayısına göre'});await expect(panel).toContainText('Token listesi alınamadı.');
  refuse=false;await panel.getByRole('button',{name:'Yeniden dene'}).click();
  await expect(panel.getByRole('listitem')).toHaveCount(7);await expect(panel.getByRole('listitem').nth(0)).toContainText('1.360.914 sahip');await expect(panel.getByRole('listitem').nth(1)).toContainText('$1,07');
  await expect(panel).toContainText('Kaynağın ilk 12 tokenı içinden.');
});

test('the bridge panel states its hours and count, and says when the source networks are missing',async({page})=>{
  const recorded=JSON.parse(readFileSync(new URL('./fixtures/public.json',import.meta.url),'utf8')).answers['/onchain/bridge/live'];
  const {calls}=await openLive(page,{routes:{'/onchain/bridge/live':{...recorded,failed:[{section:'transmitter',error:'x'}]}}});
  const panel=page.getByRole('region',{name:'Köprüden Arc’a giren ve çıkan USDC'});
  await expect(panel.getByRole('listitem').first()).toContainText('Polygon');await expect(panel).toContainText('99.909');
  await expect(panel).toContainText(/Son \d+ köprü hareketi, 23 Aralık 07:46 ile 23 Aralık 07:57 arası\./);await expect(panel).toContainText('Bazı transferlerin geldiği ağ okunamadı.');
  expect(calls.filter(call=>call.path.startsWith('/onchain/bridge/live')).every(call=>call.path.endsWith('?pace=calm'))).toBe(true);
});

test('the daily chart can be read with the keyboard and as a table',async({page})=>{
  await openLive(page);const panel=page.getByRole('region',{name:/^Günlük işlem/});
  await expect(panel.locator('.tl-days i')).toHaveCount(31);
  await panel.getByRole('slider').focus();await page.keyboard.press('End');await expect(panel.getByRole('slider')).toHaveAttribute('aria-valuetext','22 Aralık: 264.566 işlem');
  await page.keyboard.press('ArrowLeft');await expect(panel.getByRole('slider')).toHaveAttribute('aria-valuetext',/^21 Aralık: /);
  await panel.getByRole('button',{name:'Tablo'}).click();await expect(panel.getByRole('row')).toHaveCount(32);
});

test('the front page says in one line what Carpan is; /arc does not repeat it',async({page})=>{
  await openLive(page);const line=page.locator('.tl-site');
  await expect(line).toContainText('Arc zincir verisini araştırır');await expect(line.getByRole('link',{name:'Hakkında'})).toHaveAttribute('href','/about');await expect(line.getByRole('link',{name:'Gizlilik'})).toHaveAttribute('href','/privacy');
  await page.getByRole('link',{name:'Canlı',exact:true}).click();await page.goto('/arc');await expect(page.locator('.tl-block').first()).toBeVisible();await expect(page.locator('.tl-site')).toHaveCount(0);
});

test('on a phone the side sections become tabs',async({page})=>{
  await page.setViewportSize({width:375,height:812});await openLive(page,{head:LAST});
  await expect(page.locator('.tl-bar [role=tab]')).toHaveText(['İşlemler','Bloklar','Kontratlar','Token transferleri','Tokenlar','Köprü']);
  await page.getByRole('tab',{name:'Tokenlar'}).click();await expect(page.getByRole('region',{name:'Tokenlar, sahip sayısına göre'}).getByRole('listitem')).toHaveCount(12);
  await page.getByRole('tab',{name:'Kontratlar'}).click();await page.getByRole('region',{name:'En çok çağrılan adresler'}).getByRole('listitem').first().getByRole('button').click();
  await expect(page.getByRole('tab',{name:'İşlemler'})).toHaveAttribute('aria-selected','true');await expect(rows(page)).toHaveCount(15);await expect(search(page)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
});

test('the chain stays whole however long the pointer rests on it',async({page})=>{
  const {state}=await openLive(page);await block(page,FIRST+28).hover();
  for(const more of [20,40,60,80]){state.head=FIRST+30+more;await expect(page.getByText(`Şerit sabit, ${more} yeni blok var`)).toBeVisible();}
  await expect(page.locator('.tl-block')).toHaveCount(18);await expect(block(page,FIRST+30).locator('.tl-sq')).toHaveCount(inBlock(FIRST+30).length);
});

test('an open row found by a name stays when the name has left the stream',async({page})=>{
  const {state}=await openLive(page);await search(page).fill('RampV2');await expect(rows(page)).toHaveCount(1);
  await rows(page).first().click();await page.mouse.move(0,0);
  for(const more of [50,70,90,110,119]){state.head=FIRST+more;await expect(block(page,FIRST+more)).toBeVisible();}
  await expect(rows(page)).toHaveCount(1);await expect(rows(page).first()).toContainText('RampV2');await expect(page.getByRole('region',{name:'İşlem ayrıntısı'})).toBeVisible();
});

test('a chosen block keeps its names, and its late rows are not called new',async({page})=>{
  const chosen=FIRST+13,count=inBlock(chosen).length;
  const {state}=await openLive(page);
  await expect(block(page,chosen)).toBeVisible();await block(page,chosen).click();await expect(page.locator('.tl-txs')).toContainText('RampV2');await expect(rows(page)).toHaveCount(count);
  await page.mouse.move(0,0);for(const more of [50,70,90,110,119]){state.head=FIRST+more;await expect(block(page,FIRST+more)).toBeVisible();}
  await expect(page.locator('.tl-txs')).toContainText('RampV2');
});

test('the rest of a chosen block appears although the pointer is on the list',async({page})=>{
  const busy=FIRST+30;let answer=()=>{};const gate=new Promise<void>(resolve=>{answer=resolve;});
  await openLive(page,{options:{drop:tx=>tx.block===busy&&(tx.position||0)>1},routes:{'/onchain/networks/5042/data':async()=>{await gate;return {network:{id:'5042'},kind:'blockTransactions',items:inBlock(busy).map(txRow),detail:null,nextCursor:null};}}});
  await block(page,busy).click();await rows(page).first().hover();answer();
  await expect(rows(page)).toHaveCount(inBlock(busy).length);await expect(page.getByRole('button',{name:/yeni işlem$/})).toHaveCount(0);
});

test('on a phone a touched list holds still until its button is pressed',async({page})=>{
  await page.setViewportSize({width:375,height:812});const {state}=await openLive(page,{head:FIRST+60});await ungroupOnPhone(page);await expect(page.locator('.tl-tx.is-group')).toHaveCount(0);
  const first=await rows(page).first().getAttribute('data-hash');
  await list(page).dispatchEvent('pointerdown',{pointerType:'touch',bubbles:true});await list(page).dispatchEvent('pointercancel',{pointerType:'touch',bubbles:true});await page.evaluate(()=>scrollTo(0,900));
  for(const more of [75,90]){state.head=FIRST+more;await expect(page.locator('.tl-block').first()).toHaveAttribute('data-block',String(FIRST+more));}
  await expect(rows(page).first()).toHaveAttribute('data-hash',first!);
  // As a finger does it: a touch, then a click, no mouse left behind.
  const fresh=page.getByRole('button',{name:/yeni işlem$/});await expect(fresh).toBeInViewport();await fresh.dispatchEvent('pointerdown',{pointerType:'touch',bubbles:true});await fresh.dispatchEvent('click');
  await expect(rows(page).first()).not.toHaveAttribute('data-hash',first!);await expect(rows(page).first()).toBeInViewport();
  const newest=await rows(page).first().getAttribute('data-hash');state.head=LAST;await expect(rows(page).first()).not.toHaveAttribute('data-hash',newest!);
});

test('on a phone the list flows again after a detail was closed and the button pressed',async({page})=>{
  await page.setViewportSize({width:375,height:812});const {state}=await openLive(page,{head:FIRST+60});await ungroupOnPhone(page);await expect(page.locator('.tl-tx.is-group')).toHaveCount(0);
  // The row is opened without taking the focus, as some phones do; the window closes with the system's back gesture.
  await rows(page).first().dispatchEvent('pointerdown',{pointerType:'touch',bubbles:true});await rows(page).first().dispatchEvent('click');
  await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
  state.head=FIRST+75;const fresh=page.getByRole('button',{name:/yeni işlem$/});await expect(fresh).toBeVisible();
  await fresh.dispatchEvent('pointerdown',{pointerType:'touch',bubbles:true});await fresh.dispatchEvent('click');await expect(fresh).toHaveCount(0);
  const newest=await rows(page).first().getAttribute('data-hash');state.head=FIRST+90;await expect(rows(page).first()).not.toHaveAttribute('data-hash',newest!);
});
