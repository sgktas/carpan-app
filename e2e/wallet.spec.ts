import {expect,test,type Page} from '@playwright/test';
import {GUEST,MEMBER,mockApi,openAs,Refusal,type Answer,type Call} from './support/api';
import {readOnlyWallet,TEST_WALLET} from './support/wallet';

const ME=TEST_WALLET,HOME=`0x${'7'.repeat(40)}`,ANN=`0xa11ce${'0'.repeat(31)}a11c`,BEN=`0xb0b1${'2'.repeat(32)}4444`,TWIN=`0xb0b1${'9'.repeat(32)}4444`,POOL=`0x9001${'5'.repeat(32)}9001`,ZERO=`0x${'0'.repeat(40)}`;
const USDC='0x3600000000000000000000000000000000000000',EURC='0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1',CIRBTC='0x171a4217b86a807a64eb94757db6849fb4bdbaa0',FAKE=`0xfa4e${'e'.repeat(36)}`;
const READ_AT='2026-12-24T10:15:00.000Z',MARK=41_000_060;
let log=0;
const move=(self:string,tx:number,block:number,from:string,to:string,raw:string,token=USDC,symbol='USDC')=>({id:`${tx}:${++log}`,hash:`0x${String(tx).padStart(64,'0')}`,logIndex:log,block,timestamp:'2026-12-24T09:30:00.000Z',from,to,token,symbol,decimals:6,raw,direction:from===self?'out':'in'});
/** A payment and a swap after the last look, a forged one among them; older ones below. */
const movements=(self:string)=>[move(self,1,41_000_110,ANN,self,'25000000'),move(self,2,41_000_100,self,POOL,'10000000'),move(self,2,41_000_100,POOL,self,'9200000',EURC,'EURC'),
  move(self,3,41_000_095,self,TWIN,'25000000',FAKE,'USDC'),move(self,4,41_000_050,self,BEN,'2500000'),move(self,5,41_000_040,self,TWIN,'0'),move(self,6,41_000_010,ZERO,self,'50000000')];
type History={items:ReturnType<typeof move>[];nextCursor:string|null;scannedPages:number;skipped:number;fetchedAt:string;source:string;sources:string[];stale:boolean};
const history=(items:History['items'],extra:Partial<History>={}):History=>({items,nextCursor:null,scannedPages:1,skipped:0,fetchedAt:READ_AT,source:'Blockscout PRO',sources:['Blockscout PRO'],stale:false,...extra});
const balances=(address:string,raws:(string|null)[]=['1254300000','8000','0'])=>({address,block:41_000_120,timestamp:READ_AT,balances:[[USDC,'USDC',6],[EURC,'EURC',6],[CIRBTC,'cirBTC',8]].map(([token,symbol,decimals],index)=>({token,symbol,decimals,raw:raws[index]}))});
const LINKED={...MEMBER,user:{...MEMBER.user,walletAddress:HOME,walletVerifiedAt:'2026-12-01T00:00:00.000Z'}};
const rule={id:'r1',address:HOME,name:'Büyük giriş',kind:'token_transfer',direction:'in',minimum:'10',enabled:true,token:USDC,symbol:'USDC',decimals:6,createdAt:READ_AT,lastCheckedAt:READ_AT,error:null,skippedCount:0};
const dashboard={rules:[rule,{...rule,id:'r2',address:ANN}],notifications:[{id:'n1',ruleId:'r1',name:rule.name,address:HOME,kind:'token_transfer',hash:`0x${'1'.repeat(64)}`,block:41_000_110,timestamp:'2026-12-24T09:30:00.000Z',direction:'in',raw:'25000000',peer:ANN,readAt:null,token:USDC,symbol:'USDC',decimals:6}],unread:1};
const wallet=(address:string,own:Record<string,Answer>={}):Record<string,Answer>=>Object.fromEntries(Object.entries({'/balances':balances(address),'/transfers':history(movements(address)),'/label':{label:''},'/visit':{previous:{at:'2026-12-23T18:00:00.000Z',block:MARK}},...own}).map(([path,answer])=>[`${path==='/visit'?'POST ':''}/arc/wallets/${address}${path}`,answer]));
const account:Record<string,Answer>={'/arc/following':[],'/arc/alerts':dashboard};

type Scene={routes:Record<string,Answer>;connected?:boolean;remembered?:string;then?(page:Page):Promise<void>;tr:string;en:string};
async function show(page:Page,{routes,connected,remembered}:Pick<Scene,'routes'|'connected'|'remembered'>,view:Parameters<typeof openAs>[2]={}){
  const signer=connected?await readOnlyWallet(page):null;
  if(remembered)await page.addInitScript(address=>{if(!sessionStorage.getItem('look')){sessionStorage.setItem('look','1');localStorage.setItem('carpan.wallet-look',address);}},remembered);
  const mock=await mockApi(page,routes);await openAs(page,'/arc?view=wallet',view);
  return {...mock,signRequests:async()=>signer?signer.signRequests():[]};
}
const main=(page:Page)=>page.locator('main'),rows=(page:Page)=>page.locator('.wa-row'),strip=(page:Page)=>page.locator('.en-strip');
const cell=(page:Page,name:string)=>strip(page).locator('div').filter({has:page.locator('small',{hasText:new RegExp(`^${name}$`)})});
const asked=(calls:Call[],part:string)=>calls.filter(call=>call.path.includes(part));
const until=()=>{let open=()=>{};const wait=new Promise<void>(resolve=>{open=resolve;});return {wait,open:()=>open()};};
/** Answers once as `first`, then as `rest`. */
const once=(first:unknown,rest:unknown)=>{let count=0;return ()=>count++?rest:first;};
const refresh=(page:Page)=>page.locator('.en-refresh').click();

const scenes:Record<string,Scene>={
  'signed out':{routes:{},tr:'Cüzdanın tek ekranda',en:'Your wallet on one screen'},
  'account without a wallet':{routes:{'/auth/status':MEMBER,...account},tr:'Yalnız bir adrese bak',en:'Just look at an address'},
  'connected in this browser':{connected:true,routes:wallet(ME),tr:'Bu cüzdan yalnız bu tarayıcıda açık.',en:'This wallet is open in this browser only.'},
  'connected but not linked':{connected:true,routes:{'/auth/status':MEMBER,...account,...wallet(ME)},tr:'Bu cüzdan hesabına bağlı değil.',en:'This wallet is not linked to your account.'},
  'linked to the account':{routes:{'/auth/status':LINKED,...account,...wallet(HOME)},tr:'Hesabına bağlı',en:'Linked to your account'},
  'another wallet in the browser':{connected:true,routes:{'/auth/status':LINKED,...account,...wallet(HOME)},tr:'Tarayıcında başka bir cüzdan bağlı: 0x1111…1111.',en:'Another wallet is connected in this browser: 0x1111…1111.'},
  'only looked at':{remembered:ANN,routes:wallet(ANN),tr:'Bu adrese yalnız bakıyorsun.',en:'You are only looking at this address.'},
  'empty':{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':history([]),'/balances':balances(HOME,['0','0','0']),'/visit':{previous:null}})},tr:'Bu cüzdanda henüz Arc hareketi yok.',en:'No Arc movement in this wallet yet.'},
  'waiting':{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':()=>new Promise(()=>{}),'/balances':()=>new Promise(()=>{})})},tr:'Son hareketler',en:'Recent activity'},
  'not read':{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':new Refusal(503,'x')})},tr:'Hareketler şu anda okunamadı. Bu, hareket olmadığı anlamına gelmez.',en:'Movements could not be read right now. That does not mean there are none.'},
  'limit reached':{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':once(history(movements(HOME)),new Refusal(429,'x'))})},then:refresh,tr:'Bir dakikada en çok 60 ücretli okuma yapılabiliyor, sınır doldu. Liste 24 Ara 10:15 kaydından gösteriliyor.',en:'The limit of 60 paid reads a minute is reached. The list shows the Dec 24, 10:15 record.'},
  'limit reached before the first read':{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':new Refusal(429,'x')})},tr:'sınır doldu. Bir dakika sonra yeniden dene.',en:'Try again in a minute.'},
};
for(const [name,scene] of Object.entries(scenes))for(const language of ['tr','en'] as const)test(`${name}, in ${language}: readable on a computer and a phone, and signs nothing`,async({page})=>{
  const {unexpected,signRequests}=await show(page,scene,{language});
  await expect(main(page)).toBeVisible();await scene.then?.(page);
  await expect(main(page)).toContainText(scene[language]);
  for(const size of [{width:1440,height:900},{width:375,height:812}]){
    await page.setViewportSize(size);await expect(main(page)).toContainText(scene[language]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    const small=await main(page).evaluate(root=>[...root.querySelectorAll<HTMLElement>('*')].filter(item=>[...item.childNodes].some(node=>node.nodeType===3&&node.textContent!.trim())&&Number.parseFloat(getComputedStyle(item).fontSize)<12).map(item=>item.textContent));
    expect(small).toEqual([]);
    if(size.width===375)expect(await main(page).evaluate(root=>[...root.querySelectorAll<HTMLElement>('button,input,.tl-button')].filter(item=>item.offsetParent&&item.getBoundingClientRect().height<44).map(item=>item.outerHTML.slice(0,120)))).toEqual([]);
  }
  if(language==='en')expect((await main(page).innerText()).match(/\S*[ğĞşŞıİçÇöÖüÜ]\S*/g)||[]).toEqual([]);
  expect(await signRequests()).toEqual([]);expect(unexpected).toEqual([]);
});

test.describe('what the page reads',()=>{
  test('opening costs one paid read; the look is written after the list came',async({page})=>{
    const gate=until(),{calls}=await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':async()=>{await gate.wait;return history(movements(HOME));}})}});
    await expect(cell(page,'USDC')).toContainText('1.254,30');await expect(cell(page,'EURC')).toContainText('<0,01');
    await expect(cell(page,'Son bakışından beri')).not.toContainText(/\d/);expect(asked(calls,'/visit')).toEqual([]);
    gate.open();await expect(rows(page)).toHaveCount(6);
    await expect.poll(()=>asked(calls,'/visit').map(call=>[call.method,call.body])).toContainEqual(['POST',{block:41_000_110}]);
    const lists=asked(calls,'/transfers').map(call=>new URL(call.path,'http://x').searchParams);expect(lists).toHaveLength(1);
    // Without this the server would answer with USDC alone, and forged tokens would never be seen.
    expect(lists[0].get('token')).toBe('all');expect(lists[0].get('cursor')).toBe('');
    // Neither the 20-credit reading of an address nor the explorer's lists.
    expect(calls.filter(call=>call.path===`/arc/wallets/${HOME}`||call.path.includes('/onchain/')||call.path.includes('/research'))).toEqual([]);
  });
  test('the direction buttons sort what is loaded; other tokens are read when asked, once',async({page})=>{
    const others={kind:'balances',items:[
      {id:'a',token:`0x${'d'.repeat(40)}`,raw:'5000000',data:{token:{address_hash:`0x${'d'.repeat(40)}`,symbol:'ARCX',decimals:'6'}}},{id:'b',token:USDC,raw:'1',data:{token:{address_hash:USDC,symbol:'USDC',decimals:'6'}}},{id:'c',token:FAKE,raw:'9000000',data:{token:{address_hash:FAKE,symbol:'USDC',decimals:'6',exchange_rate:'1'}}}],nextCursor:null,source:'Blockscout PRO',fetchedAt:READ_AT};
    const {calls}=await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME),'/onchain/networks/5042/data':others}});
    await expect(rows(page)).toHaveCount(6);
    const press=(name:string)=>page.getByRole('group',{name:'Yön'}).getByRole('button',{name}).click();
    await press('Takas');await expect(rows(page)).toHaveCount(1);await expect(rows(page)).toContainText('10,00 USDC verip 9,20 EURC aldın');
    await press('Gelen');await expect(rows(page)).toHaveCount(2);await press('Giden');await expect(rows(page)).toHaveCount(3);await press('Hepsi');
    expect(asked(calls,'/transfers')).toHaveLength(1);expect(asked(calls,'/onchain/')).toHaveLength(0);
    await page.getByRole('button',{name:'Diğer tokenları oku'}).click();
    const box=page.locator('.en-box').filter({has:page.getByRole('heading',{name:'Diğer tokenlar'})});
    await expect(box.locator('li')).toHaveCount(2);await expect(box).toContainText('5 ARCX');await expect(box).toContainText('fiyatı yok');await expect(box).toContainText('Bilinen USDC değil');await expect(box).not.toContainText('$');
    expect(asked(calls,'/onchain/').map(call=>new URLSearchParams(call.path.split('?')[1]).get('kind'))).toEqual(['balances']);
  });
  test('older records are read on request and the look is not written again',async({page})=>{
    const older=history([move(HOME,9,40_000_000,HOME,BEN,'1000000')]),{calls}=await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':(call:Call)=>call.path.includes('cursor=next')?older:history(movements(HOME),{nextCursor:'next'})})}});
    await expect(main(page)).toContainText('Son 7 token hareketi, 6 işlemde toplandı.');
    const looks=()=>asked(calls,'/visit').length;await expect.poll(looks).toBeGreaterThan(0);const before=looks();
    await page.getByRole('button',{name:'Daha eskiler'}).click();await expect(rows(page)).toHaveCount(7);expect(looks()).toBe(before);
  });
  test('a list that could not be read writes no look',async({page})=>{
    const {calls}=await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':new Refusal(503,'x')})}});
    await expect(cell(page,'Son bakışından beri')).toContainText('okunamadı');await expect(cell(page,'Son hareket')).toContainText('okunamadı');await expect(cell(page,'USDC')).toContainText('1.254,30');
    await expect(main(page)).toContainText('Bakiyeler ayrı kaynaktan geldi ve günceldir.');expect(asked(calls,'/visit')).toEqual([]);
  });
  test('a remembered address is not paid for while the browser wallet is still coming',async({page})=>{
    const {calls}=await show(page,{connected:true,remembered:ANN,routes:{...wallet(ME),...wallet(ANN)}});
    await expect(page.getByRole('heading',{level:1})).toHaveText('0x1111…1111');await expect(rows(page)).toHaveCount(6);
    expect(asked(calls,ANN)).toEqual([]);
  });
});

test.describe('what the list says',()=>{
  test('new ones stand above a line; forged ones are shown, warned about and not counted',async({page})=>{
    await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME)}});
    await expect(cell(page,'Son bakışından beri')).toContainText('2 yeni');await expect(cell(page,'Son bakışından beri')).toContainText('1 uyarılı kayıt ayrı');
    await expect(page.locator('.wa-row.is-new')).toHaveCount(3);await expect(page.locator('.wa-cut')).toHaveText('Buradan yukarısı son bakışından sonra geldi');
    const forged=rows(page).nth(2);
    await expect(forged).toContainText('Bilinen USDC değil');await expect(forged).toContainText('25,00 USDC (0xfa4e…eeee) gitmiş görünüyor');await expect(forged).toContainText('sen göndermişsin gibi kayıt yazabilir. Bu adresi kopyalama.');
    await expect(forged).not.toContainText('gönderdin');await expect(forged.locator('.wa-what a')).toHaveCount(0);
    // The forger's address copies both ends of a real one, so both are written longer.
    await expect(forged).toContainText('0xb0b19999…4444');await expect(rows(page).nth(3)).toContainText('0xb0b12222…4444 adresine 2,50 USDC gönderdin');
    await expect(rows(page).nth(4)).toContainText('Sıfır tutarlı kayıt');
    await expect(rows(page).nth(5)).toContainText('50,00 USDC basıldı');
    const partners=page.locator('.en-box').filter({has:page.getByRole('heading',{name:'En çok kiminle, USDC'})});
    await expect(partners.locator('li')).toHaveCount(3);await expect(partners).not.toContainText('0xb0b19999');
  });
  test('when everything loaded is new the count is a lower bound; the first look has none',async({page})=>{
    await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':history(movements(HOME),{nextCursor:'next'}),'/visit':{previous:{at:READ_AT,block:5}}})}});
    await expect(cell(page,'Son bakışından beri')).toContainText('4+ yeni');await expect(page.locator('.wa-cut')).toHaveCount(0);
    await page.unrouteAll();await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/visit':{previous:null}})}});
    await expect(cell(page,'Son bakışından beri')).toContainText('ilk bakış');await expect(page.locator('.is-new')).toHaveCount(0);
  });
  test('an address that is only looked at is never called "you"',async({page})=>{
    await show(page,{remembered:ANN,routes:wallet(ANN,{'/transfers':history([move(ANN,4,41_000_050,ANN,BEN,'2500000')])})});
    await expect(rows(page)).toContainText('adresine 2,50 USDC gönderdi');await expect(rows(page)).not.toContainText('gönderdin');
    await expect(strip(page)).not.toContainText('Son bakışından beri');await expect(page.getByRole('button',{name:'Ad ver'})).toHaveCount(0);
  });
  test('a balance that was not read is not a zero',async({page})=>{
    await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/balances':balances(HOME,['1000000',null,'0'])})}});
    await expect(cell(page,'USDC')).toContainText('1,00');await expect(cell(page,'EURC')).toContainText('okunamadı');await expect(cell(page,'cirBTC')).toContainText('0');
  });
  test('only the alerts of this wallet are listed',async({page})=>{
    await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME)}});
    const box=page.locator('.en-box').filter({has:page.getByRole('heading',{name:'Bu cüzdandaki alarmlar'})});
    await expect(box.locator('li')).toHaveCount(1);await expect(box).toContainText('10 USDC ve üstü giriş');await expect(box).toContainText('Son yakaladığı: 24 Ara 09:30');
    await expect(box.getByRole('link',{name:'Alarm ekle'})).toHaveAttribute('href',`/arc?view=alerts&address=${HOME}&token=${USDC}`);
  });
});

test.describe('which wallet is shown',()=>{
  test('an address can be looked at without signing in, is remembered here and can be changed',async({page})=>{
    const {calls}=await show(page,{routes:{...wallet(ANN),...wallet(BEN)}});
    const field=page.getByRole('textbox',{name:'Cüzdan adresi'}),look=page.getByRole('button',{name:'Bak',exact:true});
    await field.fill('0x12');await look.click();await expect(page.getByRole('alert')).toContainText('Geçerli bir adres değil.');expect(asked(calls,'/arc/wallets')).toEqual([]);
    await field.fill(ANN);await look.click();await expect(page.getByRole('heading',{level:1})).toContainText('0xa11c…a11c');await expect(rows(page)).toHaveCount(6);
    await page.reload();await expect(page.getByRole('heading',{level:1})).toContainText('0xa11c…a11c');
    await page.getByRole('button',{name:'Başka adres yaz'}).click();await expect(field).toHaveValue(ANN);await expect(field).toBeFocused();
    expect(await page.evaluate(()=>localStorage.getItem('carpan.wallet-look'))).toBeNull();expect(calls.filter(call=>call.method!=='GET')).toEqual([]);
  });
  test('the browser wallet can be looked at beside the one of the account, and back',async({page})=>{
    await show(page,{connected:true,routes:{'/auth/status':LINKED,...account,...wallet(HOME),...wallet(ME)}});
    const title=page.getByRole('heading',{level:1});await expect(title).toHaveText('0x7777…7777');
    await page.getByRole('button',{name:'Tarayıcıdakine bak'}).click();await expect(title).toHaveText('0x1111…1111');
    await page.getByRole('button',{name:'Hesabındakine dön'}).click();await expect(title).toHaveText('0x7777…7777');
  });
  test('linking asks for a signature only when its button is pressed, and a refusal is told',async({page})=>{
    const {signRequests}=await show(page,{connected:true,routes:{'/auth/status':MEMBER,...account,...wallet(ME),'POST /wallet/nonce':{nonce:'n',message:'Çarpan'}}});
    await expect(rows(page)).toHaveCount(6);expect(await signRequests()).toEqual([]);
    await page.getByRole('button',{name:'Hesabına bağla'}).click();await expect(page.getByRole('alert')).toBeVisible();expect(await signRequests()).toEqual(['personal_sign']);
  });
  test('sign-in comes back to this page',async({page})=>{
    await show(page,{routes:{}});await main(page).getByRole('button',{name:'Giriş yap'}).click();
    await expect(page).toHaveURL(/next=%2Farc%3Fview%3Dwallet|login=1/);
  });
  test('a name is given here and stays private',async({page})=>{
    const {calls}=await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME),[`PUT /arc/wallets/${HOME}/label`]:(call:Call)=>call.body}});
    await page.getByRole('button',{name:'Ad ver'}).click();await page.getByRole('textbox',{name:'Bu adrese vereceğin isim'}).fill('Kasam');await page.getByRole('button',{name:'Kaydet'}).click();
    await expect(page.getByRole('heading',{level:1})).toContainText('Kasam');expect(calls.some(call=>call.method==='PUT')).toBe(true);
  });
  test('an account without a wallet is told how to link one, and is not asked to sign in again',async({page})=>{
    await show(page,{routes:{'/auth/status':MEMBER,...account}});
    await expect(main(page)).toContainText('Cüzdanını hesabına bağla');await expect(main(page).getByRole('button',{name:'Cüzdan seç'})).toBeVisible();await expect(main(page).getByRole('button',{name:'Giriş yap'})).toHaveCount(0);
  });
  test('a phone without a wallet is not offered a connection that does not exist',async({page})=>{
    await page.setViewportSize({width:375,height:812});await show(page,{routes:{'/auth/status':GUEST}});
    await expect(main(page)).toContainText('Telefonda cüzdan bağlama');await expect(main(page).getByRole('button',{name:'Cüzdan seç'})).toHaveCount(0);
  });
});

test.describe('what a review found',()=>{
  test('a plain-named token the wallet never sent is not told as sent, and its address leads nowhere',async({page})=>{
    await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':history([move(HOME,1,41_000_100,HOME,TWIN,'1000000000',FAKE,'ABC')])})}});
    const row=rows(page).first();await expect(row).toContainText('Bilinmeyen token');await expect(row).toContainText('sen göndermemiş olabilirsin');await expect(row).not.toContainText('gönderdin');
    await expect(row.locator('.wa-what a')).toHaveCount(0);await expect(cell(page,'Son bakışından beri')).toContainText('0 yeni');
  });
  test('an account that could not be read is not a signed-out reader, and pays for no remembered address',async({page})=>{
    const {calls}=await show(page,{remembered:ANN,routes:{'/auth/status':new Refusal(500,'x'),...wallet(ANN)}});
    await expect(main(page).getByRole('alert')).toContainText('Hesabın şu anda okunamadı.');await expect(main(page).getByRole('button',{name:'Yeniden dene'})).toBeVisible();
    await page.waitForTimeout(3500);expect(asked(calls,'/arc/wallets/')).toEqual([]);
  });
  test('a half-read list of tokens does not say there are no others; the focus stays in the box',async({page})=>{
    const some={kind:'balances',items:[],nextCursor:'next',fetchedAt:READ_AT,source:'Blockscout PRO',methods:{}};
    await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME),'/onchain/networks/5042/data':some}});
    await page.getByRole('button',{name:'Diğer tokenları oku'}).focus();await page.keyboard.press('Enter');
    const box=page.locator('.en-box').filter({hasText:'Diğer tokenlar'});await expect(box).toContainText('Okunan ilk kayıtlarda başka token yok.');await expect(box).not.toContainText('Bu cüzdanda başka token yok.');
    expect(await box.evaluate(element=>element.contains(document.activeElement))).toBe(true);
  });
  test('while older records come, the list cannot be refreshed over them',async({page})=>{
    const gate=until();await show(page,{routes:{'/auth/status':LINKED,...account,...wallet(HOME,{'/transfers':async(call:Call)=>{if(!call.path.includes('cursor=next'))return history(movements(HOME),{nextCursor:'next'});await gate.wait;return history([]);}})}});
    await page.getByRole('button',{name:'Daha eskiler'}).click();await expect(page.locator('.en-refresh')).toBeDisabled();gate.open();await expect(page.locator('.en-refresh')).toBeEnabled();
  });
});

test('the menu leads here from the watch group, which still opens the watchlist',async({page})=>{
  await mockApi(page);await openAs(page,'/arc?view=alerts');
  const menu=page.getByRole('navigation',{name:'Terminal modülleri'});
  await expect(menu.getByRole('link')).toHaveText(['Canlı','Keşfet','İzleme','Cüzdanım','Takip listem','Alarmlar','Etiketler']);
  await expect(menu.getByRole('link',{name:'İzleme'})).toHaveAttribute('href','/arc?view=following');
  await menu.getByRole('link',{name:'Cüzdanım'}).click();await expect(page).toHaveURL(/\/arc\?view=wallet$/);
  await expect(menu.locator('[aria-current=page]')).toHaveText('Cüzdanım');await expect(main(page)).toContainText('Cüzdanın tek ekranda');
});
