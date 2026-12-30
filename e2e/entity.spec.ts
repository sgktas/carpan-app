import {expect,test,type Page} from '@playwright/test';
import {MEMBER,mockApi,openAs,Refusal,type Answer,type Call} from './support/api';
import {AROUND,BLOCK,BLOCK_HASH,CONTRACT,DELEGATED,FAILED,TOKEN,TX,WALLET,addressRoutes,answerOf,around,contractKinds,dataRoute,empty,followed,kindsAsked,lentKinds,listOf,pathsAsked,recorded,row,tokenKinds,walletKinds,type Kinds} from './support/entity-fixture';

const tx=recorded.tx.detail,SENDER=String(tx.from.hash).toLowerCase(),TX_KINDS:Kinds={tx:recorded.tx,txLogs:recorded.txLogs,txInternals:recorded.txInternals,txTransfers:recorded.txTransfers};
async function open(page:Page,path:string,kinds:Kinds,{routes={} as Record<string,Answer>,view={} as Parameters<typeof openAs>[2]}={}){
  const mock=await mockApi(page,{...dataRoute(kinds),...routes});await openAs(page,path,view);return mock;
}
const first=MEMBER,OTHER_MEMBER={...MEMBER,user:{...MEMBER.user,id:'ikinci'}} as typeof MEMBER;
const heading=(page:Page)=>page.getByRole('heading',{level:1}),tab=(page:Page,name:string|RegExp)=>page.getByRole('tab',{name}),strip=(page:Page)=>page.locator('.en-strip');
const sideways=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);

test.describe('transaction page',()=>{
  test('tells what happened, who gave and who got, from a single paid read',async({page})=>{
    const {calls,unexpected}=await open(page,`/arc/tx/${TX}`,TX_KINDS);
    await expect(heading(page)).toContainText('0x9159…32a1');
    await expect(page.locator('.en-kind')).toContainText('Başarılı');
    await expect(strip(page)).toContainText('23 Aralık 2026 17:05:27');await expect(strip(page)).toContainText('0,010894 USDC');await expect(strip(page)).toContainText('transferAndMulticall');
    await expect(strip(page).getByRole('link',{name:BLOCK.toLocaleString('tr-TR')})).toHaveAttribute('href',`/arc/blocks/${BLOCK}`);
    const ledger=page.locator('.en-ledger tbody tr');
    await expect(ledger.first()).toContainText('İşlemi gönderen');await expect(ledger.first().getByRole('link').first()).toHaveAttribute('href',`/arc/addresses/${SENDER}`);
    await expect(tab(page,/Token hareketleri/)).toContainText('8');
    await expect(page.locator('#en-panel .en-row')).toHaveCount(8);
    expect(kindsAsked(calls)).toEqual(['tx']);expect(unexpected).toEqual([]);
  });

  test('a section is read when it is opened, once, and its address opens it again',async({page})=>{
    const {calls}=await open(page,`/arc/tx/${TX}`,TX_KINDS);
    await tab(page,/Olaylar/).click();
    await expect(page).toHaveURL(/\?tab=events$/);await expect(page.locator('#en-panel .en-row')).toHaveCount(recorded.txLogs.items.length);
    await tab(page,/Token hareketleri/).click();await expect(page).toHaveURL(new RegExp(`${TX}$`));
    await tab(page,/Olaylar/).click();await expect(page.locator('#en-panel .en-row').first()).toBeVisible();
    expect(kindsAsked(calls)).toEqual(['tx','txLogs']);
    await page.reload();await expect(tab(page,/Olaylar/)).toHaveAttribute('aria-selected','true');
    await page.getByRole('button',{name:'Yenile'}).click();
    await expect.poll(()=>kindsAsked(calls).filter(kind=>kind==='txLogs').length).toBe(3);
  });

  test('arrow keys move between the sections',async({page})=>{
    const {calls}=await open(page,`/arc/tx/${TX}`,TX_KINDS);
    await tab(page,/Token hareketleri/).focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');await expect(tab(page,/Olaylar/)).toBeFocused();
    // Walking past a section reads nothing.
    expect(kindsAsked(calls)).toEqual(['tx']);await expect(tab(page,/Token hareketleri/)).toHaveAttribute('aria-selected','true');
    await page.keyboard.press('ArrowLeft');await page.keyboard.press('Enter');await expect(tab(page,/İç çağrılar/)).toBeFocused();await expect(page.locator('#en-panel .en-row')).toHaveCount(recorded.txInternals.items.length);expect(kindsAsked(calls)).toEqual(['tx','txInternals']);
  });

  test('a failed transaction says why and what it cost, and claims no movement it did not read',async({page})=>{
    await open(page,`/arc/tx/${FAILED}`,{tx:recorded.txFail});
    await expect(page.locator('.en-kind')).toContainText('Başarısız');
    const box=page.locator('.en-fail');await expect(box.getByRole('heading')).toBeVisible();await expect(box).toContainText('ücret yine de ödendi');await expect(box).toContainText('Token hareketi olmadı');
    await expect(page.locator('.en-ledger')).toHaveCount(0);
  });
  test('a failed transaction without its movement list does not say there was none',async({page})=>{
    await open(page,`/arc/tx/${FAILED}`,{tx:answerOf('tx',{...recorded.txFail.detail,token_transfers:undefined})});
    await expect(page.locator('.en-fail')).toContainText('ücret yine de ödendi');await expect(page.locator('.en-fail')).not.toContainText('Token hareketi olmadı');
  });

  const SOON='Bu işlem henüz görünmüyor. Yeni gönderildiyse birazdan gelir; sayfa kendiliğinden yeniden bakıyor.',GONE='Bu işlem bulunamadı. Yeni gönderildiyse birkaç saniye sonra yeniden dene.';
  test('a transaction that is too new comes by itself',async({page})=>{
    let answer:Answer=new Refusal(404,'Kayıt bulunamadı.');await page.clock.install();const {calls}=await open(page,`/arc/tx/${TX}`,{tx:()=>answer});
    await expect(page.locator('.tl-none')).toHaveText(SOON);await expect(page.getByRole('alert')).toHaveCount(0);
    await page.clock.runFor(4000);await expect.poll(()=>kindsAsked(calls).length).toBe(2);await expect(page.locator('.tl-none')).toHaveText(SOON);
    answer=recorded.tx;await page.clock.runFor(8000);await expect(strip(page)).toContainText('transferAndMulticall');
    await page.clock.runFor(120_000);expect(kindsAsked(calls)).toEqual(['tx','tx','tx']);
    // What is on the screen stays, and a refresh that finds nothing is not repeated by itself.
    answer=new Refusal(404,'x');await page.getByRole('button',{name:'Yenile'}).click();await expect.poll(()=>kindsAsked(calls).length).toBe(4);await page.clock.runFor(120_000);expect(kindsAsked(calls)).toHaveLength(4);await expect(strip(page)).toContainText('transferAndMulticall');
  });
  test('a transaction the chain does not know is given up after a minute, a silent source at once',async({page})=>{
    let answer:Answer=new Refusal(404,'Kayıt bulunamadı.');await page.clock.install();const {calls}=await open(page,`/arc/tx/${TX}`,{tx:()=>answer});
    let asked=1;for(const seconds of [4,8,15,25]){await expect(page.locator('.tl-none')).toHaveText(SOON);await page.clock.runFor(seconds*1000);asked++;await expect.poll(()=>kindsAsked(calls).length).toBe(asked);}
    await expect(page.getByRole('alert')).toContainText(GONE);await page.clock.runFor(120_000);expect(kindsAsked(calls)).toHaveLength(5);
    // The button looks for another minute.
    await page.getByRole('button',{name:'Yeniden dene'}).click();await expect(page.locator('.tl-none')).toHaveText(SOON);
    answer=new Refusal(503,'x');await page.clock.runFor(4000);await expect(page.getByRole('alert')).toContainText('İşlem şu anda okunamadı. Bu, kayıt olmadığı anlamına gelmez.');
    await page.clock.runFor(120_000);expect(kindsAsked(calls)).toHaveLength(7);
    answer=recorded.tx;await page.getByRole('button',{name:'Yeniden dene'}).click();await expect(strip(page)).toContainText('transferAndMulticall');
  });
  test('nobody looks for a new transaction in a tab that is not seen',async({page})=>{
    const seen=(on:boolean)=>page.evaluate(on=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>!on});document.dispatchEvent(new Event('visibilitychange'));},on);
    await page.clock.install();const {calls}=await open(page,`/arc/tx/${TX}`,{tx:new Refusal(404,'x')});await expect(page.locator('.tl-none')).toHaveText(SOON);
    await seen(false);await page.clock.runFor(120_000);expect(kindsAsked(calls)).toEqual(['tx']);await seen(true);await expect.poll(()=>kindsAsked(calls).length).toBe(2);
  });

  test('one that waits for a block is neither missing nor failed',async({page})=>{
    await open(page,`/arc/tx/${TX}`,{tx:answerOf('tx',{...tx,block_number:null,status:null,result:'pending',timestamp:null,fee:{value:null},gas_used:null,position:null,token_transfers:[]})});
    await expect(page.locator('.en-kind')).toContainText('Bekliyor');await expect(page.locator('.en-ledger,.en-fail')).toHaveCount(0);
    await expect(strip(page)).toContainText('Henüz bloğa girmedi');
  });
  test('an amount that did not move and a fee that is not final are not told as paid',async({page})=>{
    await open(page,`/arc/tx/${FAILED}`,{tx:answerOf('tx',{...recorded.txFail.detail,value:'100000000000000000000'})});
    await expect(strip(page)).toContainText('Gönderilmek istenen tutar');await expect(strip(page)).toContainText('el değiştirmedi');await expect(strip(page)).not.toContainText('Gönderilen tutar');
    await page.unrouteAll();await open(page,`/arc/tx/${TX}`,{tx:answerOf('tx',{...tx,block_number:null,status:null,result:'pending',value:'1000000000000000000',fee:{type:'maximum',value:'9365000000000000'},token_transfers:[]})});
    await expect(strip(page)).toContainText('En çok ödenecek ücret');await expect(strip(page)).toContainText('İşlemdeki tutar');await expect(page.locator('main')).not.toContainText('Ödenen');
  });
  test('one that was dropped before a block cost nothing and is not waiting',async({page})=>{
    await open(page,`/arc/tx/${FAILED}`,{tx:answerOf('tx',{...recorded.txFail.detail,block_number:null,status:'error',result:'dropped/replaced',revert_reason:null,timestamp:null,gas_used:null,position:null,fee:{type:'maximum',value:'9365000000000000'},token_transfers:[]})});
    await expect(page.locator('.en-kind')).toContainText('Bloğa girmedi');await expect(page.locator('.en-kind')).not.toContainText('Bekliyor');
    await expect(page.locator('.en-fail')).toContainText('Ücret ödenmedi');await expect(page.locator('main')).not.toContainText('yine de ödendi');await expect(strip(page)).not.toContainText('Henüz');await expect(strip(page)).toContainText('Ödenmedi');
    await expect(page.locator('#en-panel')).not.toContainText('girince');await expect(page.locator('.en-ledger')).toHaveCount(0);
    // It never ran, so it called nothing and there is no fee to tell.
    await expect(heading(page)).toContainText('adresine bir işlem gönderdi');await expect(heading(page)).not.toContainText('çağırdı');const fee=page.locator('.en-box').filter({has:page.getByRole('heading',{name:'Ücret'})});await expect(fee).toContainText('Ödenmedi');await expect(fee).not.toContainText('0,009365');
  });
  test('a deployment has no method',async({page})=>{
    await open(page,`/arc/tx/${TX}`,{tx:answerOf('tx',{...tx,to:null,created_contract:{hash:CONTRACT},method:null,raw_input:'0x6080604052348015',token_transfers:[]})});
    await expect(strip(page)).toContainText('Kontrat kurulumu');await expect(strip(page)).not.toContainText('0x60806040');
  });

  test('a mistyped number is answered without a read',async({page})=>{
    const {calls}=await open(page,'/arc/tx/0x12',{});
    await expect(page.getByRole('alert')).toContainText('Geçerli bir işlem numarası değil');expect(kindsAsked(calls)).toEqual([]);
  });

  test('a long list of movements is read to its end before anyone is told what they got',async({page})=>{
    const all=recorded.txTransfers.items,overflow=answerOf('tx',{...tx,token_transfers:tx.token_transfers.slice(0,3),token_transfers_overflow:true});
    const pages:Answer=call=>call.path.includes('cursor=')?listOf('txTransfers',all.slice(4)):listOf('txTransfers',all.slice(0,4),'next');
    const {calls}=await open(page,`/arc/tx/${TX}`,{tx:overflow,txTransfers:pages});
    await expect(tab(page,/Token hareketleri/)).toContainText('8');await expect(page.locator('.en-ledger')).toBeVisible();
    expect(kindsAsked(calls)).toEqual(['tx','txTransfers','txTransfers']);
  });
  test('a list that cannot be read to its end is called incomplete',async({page})=>{
    await open(page,`/arc/tx/${TX}`,{tx:answerOf('tx',{...tx,token_transfers:tx.token_transfers.slice(0,3),token_transfers_overflow:true})});
    await expect(page.locator('.en-box').first()).toContainText('Hareketlerin tamamı okunamadı');await expect(page.locator('.en-ledger')).toHaveCount(0);
    await expect(page.locator('#en-panel')).toContainText('Eksik liste');
  });

  test('the payment analysis opens only for a reviewed wallet',async({page})=>{
    await open(page,`/arc/tx/${TX}?wallet=${SENDER}`,TX_KINDS);
    await expect(page.getByRole('heading',{name:'Bu işlemin işletme ödeme analizi'})).toBeVisible();
    await page.goto(`/arc/tx/${TX}?wallet=0x12`);await expect(heading(page)).toBeVisible();
    await expect(page.getByRole('heading',{name:'Bu işlemin işletme ödeme analizi'})).toHaveCount(0);
  });

  test('a token with a borrowed name is marked in the balance changes too',async({page})=>{
    const token={address_hash:'0x00000000000000000000000000000000000bad01',symbol:'USDC',decimals:'6',type:'ERC-20'},change=(id:string,given:unknown)=>row(id,{address:SENDER,symbol:'USDC',data:{type:'token',token:given,balance_before:'1000000',balance_after:'5000000'}});
    await open(page,`/arc/tx/${TX}?tab=state`,{...TX_KINDS,txState:listOf('txState',[change('fake',token),change('nameless',{symbol:'USDC',decimals:'6'})])});
    const rows=page.locator('#en-panel .en-row');
    await expect(rows.first().locator('.tl-warn').first()).toBeVisible();await expect(rows.first().locator('.en-value .en-token')).toHaveAttribute('href',`/arc/addresses/${token.address_hash}`);
    // Without its address a token cannot be told from a copy, so its name is not repeated.
    await expect(rows.nth(1).locator('.en-value')).toHaveText('Sonra: —');
  });
  test('a balance change without decimals has no amount; an NFT is counted',async({page})=>{
    const change=(id:string,type:string)=>row(id,{address:SENDER,data:{type:'token',token:{address_hash:TOKEN,symbol:'ABC',decimals:null,type},balance_before:'1000',balance_after:'5000000'}});
    await open(page,`/arc/tx/${TX}?tab=state`,{...TX_KINDS,txState:listOf('txState',[change('coin','ERC-20'),change('nft','ERC-721')])});
    const values=page.locator('#en-panel .en-row .en-value');await expect(values.nth(0)).toHaveText('Sonra: — ondalığı bilinmiyor');await expect(values.nth(1)).toHaveText('Sonra: 5.000.000');
  });
  test('state changes and the call trace show what the source gives and a dash for the rest',async({page})=>{
    const state=listOf('txState',[row('s1',{address:SENDER,data:{type:'coin',balance_before:'5000000000000000000',balance_after:'4000000000000000000'}}),row('s2',{address:SENDER,data:{}})]);
    const trace=listOf('txTrace',[row('t1',{from:SENDER,to:SENDER,data:{type:'call',traceAddress:[],action:{value:'0x0',callType:'CALL'},result:{gasUsed:'0x10'}}}),row('t2',{from:SENDER,to:SENDER,data:{type:'call',traceAddress:[0],action:{value:'0xde0b6b3a7640000'},error:'execution reverted'}})]);
    await open(page,`/arc/tx/${TX}?tab=state`,{...TX_KINDS,txState:state,txTrace:trace});
    const list=page.locator('#en-panel .en-row');
    await expect(list.first()).toContainText('5 USDC');await expect(list.first()).toContainText('4 USDC');await expect(list.nth(1)).toContainText('—');
    await tab(page,/Yürütme izi/).click();await expect(list.nth(1).locator('.en-value')).toHaveText('USDC: 1');await expect(list.nth(1)).toContainText('execution reverted');
  });

  test('watching and alerts work for either address',async({page})=>{
    const followed:unknown[]=[];
    await open(page,`/arc/tx/${TX}`,TX_KINDS,{routes:{'/auth/status':MEMBER,'GET /arc/following':[],'POST /arc/following':call=>{followed.push(call.body);return {ok:true};}}});
    await page.getByRole('button',{name:/^Hedef/}).click();await page.getByRole('button',{name:'İzle',exact:true}).click();
    await expect(page.getByRole('button',{name:'İzleniyor'})).toBeVisible();expect(JSON.stringify(followed)).toContain(String(tx.to.hash).toLowerCase());
    await page.getByRole('button',{name:'Alarm kur'}).click();await expect(page.getByRole('button',{name:'Alarmı kaydet'})).toBeVisible();
  });
});

test.describe('block page',()=>{
  const KINDS:Kinds={block:recorded.block,blockTransactions:recorded.blockTransactions,blockInternals:empty('blockInternals')},ROUTES={[AROUND]:around};
  test('shows the block, its neighbours and what each transaction did',async({page})=>{
    const {calls,unexpected}=await open(page,`/arc/blocks/${BLOCK}`,KINDS,{routes:ROUTES});
    await expect(heading(page)).toHaveText(BLOCK.toLocaleString('tr-TR'));
    await expect(strip(page)).toContainText('%2,39');await expect(strip(page)).toContainText('0,025021 USDC');
    await expect(page.locator('.en-rail a')).toHaveCount(13);await expect(page.locator('.en-rail [aria-current=page]')).toContainText(String(BLOCK).slice(-3));
    const rows=page.locator('#en-panel .en-row');await expect(rows).toHaveCount(2);
    await expect(rows.filter({has:page.locator(`a[href="/arc/tx/${TX}"]`)})).toHaveCount(1);
    await expect(page.getByRole('link',{name:'Önceki blok'})).toHaveAttribute('href',`/arc/blocks/${BLOCK-1}`);await expect(page.getByRole('link',{name:'Sonraki blok'})).toHaveAttribute('href',`/arc/blocks/${BLOCK+1}`);
    expect(kindsAsked(calls).sort()).toEqual(['block','blockTransactions']);expect(unexpected).toEqual([]);
  });
  test('opens by its hash too',async({page})=>{
    await open(page,`/arc/blocks/${BLOCK_HASH}`,KINDS,{routes:ROUTES});
    await expect(heading(page)).toHaveText(BLOCK.toLocaleString('tr-TR'));await expect(page.locator('.en-rail a')).toHaveCount(13);
  });
  test('stays without its neighbours and then tells only the call',async({page})=>{
    await open(page,`/arc/blocks/${BLOCK}`,KINDS,{routes:{[AROUND]:new Refusal(503,'x')}});
    await expect(page.getByText('Komşu bloklar okunamadı')).toBeVisible();
    await expect(page.locator('#en-panel .en-row').first()).toContainText('kontratını çağırdı');
  });
  test('the newest and the first block end the way',async({page})=>{
    const at=(number:number,head:number)=>({block:answerOf('block',{...recorded.block.detail,height:number,transactions_count:0}),blockTransactions:empty('blockTransactions'),head});
    const newest=at(BLOCK,BLOCK);await open(page,`/arc/blocks/${BLOCK}`,newest as unknown as Kinds,{routes:{[AROUND]:{head:BLOCK,movements:{},blocks:around.blocks.slice(6)}}});
    await expect(page.getByRole('link',{name:'Sonraki blok'})).toHaveCount(0);await expect(page.getByText('Bu blokta işlem yok')).toBeVisible();
    await page.unrouteAll();
    await mockApi(page,{...dataRoute(at(0,BLOCK) as unknown as Kinds),'/onchain/networks/5042/blocks/0/around':{head:BLOCK,movements:{},blocks:[{number:0,timestamp:null,count:0,gasPercent:null}]}});
    await page.goto('/arc/blocks/0');await expect(heading(page)).toHaveText('0');await expect(page.getByRole('link',{name:'Önceki blok'})).toHaveCount(0);
  });
  test('a block that does not exist, a silent source and a mistyped number differ',async({page})=>{
    let answer:Answer=new Refusal(404,'x');
    const {calls}=await open(page,`/arc/blocks/${BLOCK}`,{block:()=>answer},{routes:{[AROUND]:new Refusal(503,'x')}});
    await expect(page.getByRole('alert')).toContainText('Bu blok bulunamadı');
    answer=new Refusal(503,'x');await page.getByRole('button',{name:'Yeniden dene'}).click();await expect(page.getByRole('alert')).toContainText('Blok şu anda okunamadı');
    const before=calls.length;await page.goto('/arc/blocks/12x');await expect(page.getByRole('alert')).toContainText('Geçerli bir blok numarası değil');
    expect(calls.slice(before).filter(call=>call.path.includes('/onchain/'))).toEqual([]);
  });
});

for(const [name,path,kinds,routes] of [['transaction',`/arc/tx/${TX}`,TX_KINDS,{}],['failed transaction',`/arc/tx/${FAILED}`,{tx:recorded.txFail},{}],['block',`/arc/blocks/${BLOCK}`,{block:recorded.block,blockTransactions:recorded.blockTransactions},{[AROUND]:around}]] as [string,string,Kinds,Record<string,Answer>][])
  test(`the ${name} page fits a phone, in both languages`,async({page})=>{
    await page.setViewportSize({width:375,height:812});const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    await open(page,path,kinds,{routes,view:{language:'en',theme:'light'}});
    await expect(strip(page)).toBeVisible();expect(await sideways(page)).toBe(0);
    await expect(page.locator('main')).not.toContainText(/[ğşıİĞŞ]/);
    // A control is finger-sized; a name inside a sentence or a row keeps the 24 px a link in text needs.
    const small=await page.locator('main').evaluate(main=>[...main.querySelectorAll<HTMLElement>('button,.en-open,.en-acts a,.en-block,[role=tab],.en-row .en-link,.en-row .en-token')].filter(item=>item.offsetParent&&item.getBoundingClientRect().height<(item.matches('.en-link,.en-token')?24:43.5)).map(item=>`${item.className} ${item.textContent} ${item.getBoundingClientRect().height}`));
    expect(small).toEqual([]);expect(errors).toEqual([]);
  });

test.describe('wallet page',()=>{
  const PATH=`/arc/addresses/${WALLET}`,HISTORY=`/arc/wallets/${WALLET}/transfers`,USDC='0x3600000000000000000000000000000000000000',PEER='0x0729e2a4716d9f7dd17858d5d504426d228697f7',items=recorded.wallet.history.items;
  const show=(page:Page,path=PATH,{kinds=walletKinds,routes={},view={}}:{kinds?:Kinds;routes?:Record<string,Answer>;view?:Parameters<typeof openAs>[2]}={})=>open(page,path,kinds,{routes:addressRoutes(WALLET,routes),view});
  const rows=(page:Page)=>page.locator('#en-panel .en-row'),box=(page:Page,name:string|RegExp)=>page.locator('.en-box').filter({has:page.getByRole('heading',{name})});
  const history=(extra:Record<string,unknown>)=>({...recorded.wallet.history,...extra});

  test('answers what it holds and whom it deals with, and reads nothing it does not show',async({page})=>{
    const {calls,unexpected}=await show(page,`/arc/addresses/${WALLET.toUpperCase().replace('0X','0x')}`);
    await expect(heading(page)).toHaveText('0x9159…32a1');await expect(page.locator('.en-kind')).toHaveText('Cüzdan');
    await expect(strip(page)).toContainText('5,71833 USDC');await expect(strip(page)).toContainText('blok 37.904.935');await expect(strip(page)).toContainText('87');
    // The source counts what the wallet received as well, so the figure must not be called "sent".
    await expect(strip(page)).toContainText(/İşlemler\s*54/);
    await expect(rows(page)).toHaveCount(items.length);await expect(box(page,'En çok kiminle').getByRole('link').first()).toBeVisible();await expect(page.getByRole('slider')).toBeVisible();
    expect([...new Set(kindsAsked(calls))].sort()).toEqual(['address','balanceHistory','counters']);
    expect([...new Set(pathsAsked(calls,WALLET))].sort()).toEqual([`/arc/addresses/${WALLET}/projects`,`/arc/wallets/${WALLET}`,HISTORY]);expect(unexpected).toEqual([]);
  });
  test('a movement tells its direction, its sum comes from the loaded rows, and it opens the transaction for this wallet',async({page})=>{
    const self={...items[0],id:'self',from:WALLET,to:WALLET,direction:'self',raw:'9000000'};
    await show(page,PATH,{routes:{[HISTORY]:history({items:[items[0],items[1],self],nextCursor:null,skipped:2})}});
    await expect(rows(page).nth(0).locator('.en-value')).toHaveText('+5,531679 USDC');await expect(rows(page).nth(1).locator('.en-value')).toHaveText('−5,54 USDC');
    await expect(rows(page).nth(2)).toContainText('Kendine');await expect(rows(page).nth(2).locator('.en-value')).toHaveText('9 USDC');
    await expect(rows(page).nth(0).getByRole('link',{name:'İşlemi aç'})).toHaveAttribute('href',`/arc/tx/${items[0].hash}?wallet=${WALLET}`);
    const sum=page.locator('.en-sum');await expect(sum).toContainText('3');await expect(sum).toContainText('5,531679 USDC');await expect(sum).toContainText('5,54 USDC');await expect(sum).toContainText('−0,008321 USDC');
    await expect(page.locator('#en-panel')).toContainText('2 kayıt doğrulanamadığı için gösterilmedi');
  });
  test('the filter asks the source, says when it found nothing yet, and leaves the partners alone',async({page})=>{
    const asked:URLSearchParams[]=[];
    await show(page,PATH,{routes:{[HISTORY]:(call:Call)=>{const query=new URLSearchParams(call.path.split('?')[1]);asked.push(query);return query.get('minimum')?history({items:[]}):recorded.wallet.history;}}});
    await expect(rows(page)).toHaveCount(items.length);expect(asked[0].get('token')).toBe('all');
    const partners=await box(page,'En çok kiminle').innerText();
    await page.getByRole('button',{name:'Süzgeç'}).click();
    const form=page.getByRole('form',{name:'Hareket süzgeci'}),least=form.getByLabel('En az (USDC)');
    await expect(least).toBeDisabled();await form.getByRole('combobox').selectOption({label:'USDC'});await least.fill('1.234,567891');await form.getByLabel('Karşı adres').fill('0x12');
    await form.getByRole('button',{name:'Uygula'}).click();await expect(form.getByRole('alert')).toContainText('Karşı adres');
    await form.getByLabel('Karşı adres').fill(PEER.toUpperCase().replace('0X','0x'));await form.getByLabel('İlk gün').fill('2026-12-01');await form.getByRole('button',{name:'Uygula'}).click();
    await expect(page.locator('#en-panel')).toContainText('Taranan kayıtlarda yok');
    expect(Object.fromEntries(asked.at(-1)!)).toMatchObject({token:USDC,minimum:'1234.567891',peer:PEER,from:'2026-12-01',direction:'all'});
    await expect(page.getByRole('button',{name:'Süzgeç'})).toBeFocused();
    // A direction does not throw away what is being typed.
    await form.getByLabel('Son gün').fill('2026-12-05');await page.getByRole('button',{name:'Giriş',exact:true}).click();await expect(form.getByLabel('Son gün')).toHaveValue('2026-12-05');await page.getByRole('button',{name:'Hepsi'}).click();
    await expect(least).toHaveValue('1.234,567891');expect(await box(page,'En çok kiminle').innerText()).toBe(partners);
    await page.getByRole('button',{name:'Temizle'}).click();await expect(rows(page)).toHaveCount(items.length);await expect(page.getByRole('button',{name:'Süzgeç'})).toBeFocused();
    // An error is gone once the filter is right, also when it changes nothing.
    await form.getByLabel('Karşı adres').fill('0x12');await form.getByRole('button',{name:'Uygula'}).click();await expect(form.getByRole('alert')).toBeVisible();await form.getByLabel('Karşı adres').fill('');await form.getByRole('button',{name:'Uygula'}).click();await expect(form.getByRole('alert')).toHaveCount(0);
    await page.getByRole('button',{name:'Çıkış'}).click();await expect.poll(()=>asked.at(-1)!.get('direction')).toBe('out');
  });
  test('a partner can be shown alone, and a token in the address opens filtered',async({page})=>{
    const asked:URLSearchParams[]=[],route={[HISTORY]:(call:Call)=>{asked.push(new URLSearchParams(call.path.split('?')[1]));return recorded.wallet.history;}},eurc=recorded.wallet.balances.items[1].token;
    await show(page,`${PATH}?token=${eurc}&tab=assets`,{routes:route});
    await expect(rows(page).first()).toContainText('USDC');
    await box(page,'En çok kiminle').getByRole('button',{name:/Yalnız bunu göster/}).first().click();
    await expect(tab(page,/Hareketler/)).toHaveAttribute('aria-selected','true');await expect(tab(page,/Hareketler/)).toBeFocused();
    await expect(box(page,'En çok kiminle').getByRole('button',{name:/Yalnız bunu göster/}).first()).toHaveAttribute('aria-pressed','true');
    await expect.poll(()=>asked.at(-1)!.get('peer')).toMatch(/^0x[0-9a-f]{40}$/);expect(asked.at(-1)!.get('token')).toBe(eurc);
  });

  test('a wallet that lent its address to a program is still a wallet and names the program',async({page})=>{
    const overview={...recorded.delegated.overview,accountType:'delegated_wallet',delegationAddress:CONTRACT};
    await open(page,`/arc/addresses/${DELEGATED}`,lentKinds,{routes:addressRoutes(DELEGATED,{[`/arc/wallets/${DELEGATED}`]:overview})});
    await expect(page.locator('.en-kind')).toHaveText('Kod yetkisi vermiş cüzdan');await expect(heading(page)).not.toContainText('DeleGator');await expect(page.locator('.en-lead').getByRole('link')).toHaveAttribute('href',`/arc/addresses/${CONTRACT}`);
    await expect(tab(page,/Hareketler/)).toBeVisible();
  });
  test('an address without records still shows what the node knows',async({page})=>{
    await show(page,PATH,{kinds:{...walletKinds,address:new Refusal(404,'x'),counters:new Refusal(404,'x'),balanceHistory:new Refusal(404,'x')},routes:{[HISTORY]:history({items:[],nextCursor:null})}});
    await expect(page.locator('.en-lead')).toContainText('Bu adreste henüz işlem yok');await expect(strip(page)).toContainText('5,71833 USDC');await expect(page.locator('#en-panel')).toContainText('Bu adreste token hareketi yok');
  });
  test('when no source tells the kind, the page does not guess it',async({page})=>{
    await show(page,PATH,{kinds:{},routes:{[`/arc/wallets/${WALLET}`]:new Refusal(503,'x')}});
    await expect(page.locator('.en-kind')).toHaveText('Adres');await expect(strip(page)).not.toContainText('0 USDC');await expect(rows(page)).toHaveCount(items.length);
    await expect(box(page,/USDC bakiyesi/)).toContainText('okunamadı');
  });

  test('the balance is read with the arrow keys, by day, or as a table',async({page})=>{
    const {calls}=await show(page,PATH,{kinds:{...walletKinds,balanceByDay:listOf('balanceByDay',[row('d1',{raw:'2000000000000000000',timestamp:'2026-12-20'}),row('d2',{raw:'3500000000000000000',timestamp:'2026-12-21'})])}});
    const chart=page.getByRole('slider');await expect(chart).toHaveAttribute('aria-valuetext',/5,71833 USDC/);
    await chart.focus();await page.keyboard.press('Home');await expect(chart).toHaveAttribute('aria-valuetext',/121,843381 USDC/);await page.keyboard.press('ArrowRight');await expect(chart).toHaveAttribute('aria-valuetext',/107,081927 USDC/);await expect(page.getByRole('button',{name:'24 saat'})).toBeVisible();
    await page.getByText('Tablo olarak göster').click();await expect(page.locator('.en-table tbody tr')).toHaveCount(50);
    expect(kindsAsked(calls)).not.toContain('balanceByDay');
    await page.getByRole('button',{name:'Günlük'}).click();await expect(chart).toHaveAttribute('aria-valuetext','21 Aralık 2026: 3,5 USDC');await expect(page.getByRole('button',{name:'24 saat'})).toHaveCount(0);
  });
  test('without a balance history the hourly readings are drawn; one reading is not a chart',async({page})=>{
    const overview=recorded.wallet.overview,two={...overview,snapshots:[{raw:'1000000',block:1,timestamp:'2026-12-22T10:00:00.000Z'},...overview.snapshots]};
    let answer=two;await show(page,PATH,{kinds:{...walletKinds,balanceHistory:empty('balanceHistory')},routes:{[`/arc/wallets/${WALLET}`]:()=>answer}});
    await expect(box(page,/bakiye/i)).toContainText('saatlik');await expect(page.getByRole('slider')).toBeVisible();
    answer=overview;await page.getByRole('button',{name:'Yenile'}).click();await expect(page.getByRole('slider')).toHaveCount(0);await expect(box(page,/bakiye/i)).toContainText('en az iki');
  });

  test('the name you gave is the title; new events are cleared only by you',async({page})=>{
    const {calls}=await show(page,PATH,{routes:{'/auth/status':MEMBER,[`/arc/wallets/${WALLET}/label`]:{label:'Hazinem'},[`PUT /arc/wallets/${WALLET}/label`]:(call:Call)=>({label:(call.body as {label:string}).label}),'/arc/following':followed(WALLET,{unreadEvents:3,lastSeenBlock:5,latestActivityBlock:9}),[`POST /arc/following/${WALLET}/seen`]:{ok:true}}});
    await expect(heading(page)).toHaveText('Hazinem 0x9159…32a1');await expect(page.getByRole('button',{name:'İzleniyor'})).toBeVisible();
    expect(calls.some(call=>call.path.endsWith('/seen'))).toBe(false);
    await page.getByRole('button',{name:'Yenileri gördüm'}).click();await expect(page.getByRole('button',{name:'Yenileri gördüm'})).toHaveCount(0);expect(calls.some(call=>call.path.endsWith('/seen'))).toBe(true);await expect(page.getByRole('button',{name:'Adını değiştir'})).toBeFocused();
    await page.getByRole('button',{name:'Adını değiştir'}).click();await page.getByLabel('Bu adrese vereceğin isim').fill('Kasa');await page.getByRole('button',{name:'Kaydet',exact:true}).click();await expect(heading(page)).toHaveText('Kasa 0x9159…32a1');await expect(page.getByRole('button',{name:'Adını değiştir'})).toBeFocused();
  });
  test('what came since your last look is marked in the lists',async({page})=>{
    const seen=items[1].block;
    await show(page,PATH,{routes:{'/auth/status':MEMBER,'/arc/following':followed(WALLET,{unreadEvents:1,lastSeenBlock:seen,latestActivityBlock:seen+1}),[HISTORY]:history({items:[{...items[0],block:seen+2},items[1]]}),[`POST /arc/following/${WALLET}/seen`]:{ok:true}}});
    await expect(page.locator('.tl-note')).toContainText('1 yeni işlem');await expect(rows(page).nth(0).locator('.en-new')).toHaveText('yeni');await expect(rows(page).nth(1).locator('.en-new')).toHaveCount(0);
    // Our own index may be behind the list: what it has not counted yet was on the screen too.
    await page.getByRole('button',{name:'Yenileri gördüm'}).click();await expect(page.getByRole('button',{name:'Yenileri gördüm'})).toHaveCount(0);await expect(page.locator('.en-new')).toHaveCount(0);
  });
  test('a name given in one account is not shown to the next one',async({page})=>{
    let user=first;await show(page,PATH,{routes:{'/auth/status':()=>user,[`/arc/wallets/${WALLET}/label`]:()=>({label:user===first?'':'İkincinin adı'}),[`PUT /arc/wallets/${WALLET}/label`]:{label:'Ahmet borç'}}});
    await page.getByRole('button',{name:'Ad ver'}).click();await page.getByLabel('Bu adrese vereceğin isim').fill('Ahmet borç');await page.getByRole('button',{name:'Kaydet',exact:true}).click();await expect(heading(page)).toContainText('Ahmet borç');
    user=OTHER_MEMBER;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(heading(page)).toContainText('İkincinin adı');await expect(heading(page)).not.toContainText('Ahmet');
  });
  test('a name changed elsewhere is shown after a refresh, and what is being typed stays',async({page})=>{
    let label='';await show(page,PATH,{routes:{'/auth/status':MEMBER,[`/arc/wallets/${WALLET}/label`]:()=>({label}),[`PUT /arc/wallets/${WALLET}/label`]:(call:Call)=>{label=(call.body as {label:string}).label;return {label};}}});
    const field=page.getByLabel('Bu adrese vereceğin isim'),again=async()=>{const answer=page.waitForResponse(response=>response.url().endsWith('/label'));await page.getByRole('button',{name:'Yenile'}).click();await answer;};
    await page.getByRole('button',{name:'Ad ver'}).click();await field.fill('Yarım');await again();await expect(field).toHaveValue('Yarım');
    await field.fill('Kasa');await page.getByRole('button',{name:'Kaydet',exact:true}).click();await expect(heading(page)).toContainText('Kasa');
    const change=page.getByRole('button',{name:'Adını değiştir'});await change.click();await field.fill('Kasa 2026');await again();await expect(field).toHaveValue('Kasa 2026');await change.click();
    label='Hazine';await again();await expect(heading(page)).toContainText('Hazine');
  });
  test('a name that was saved is not called unread because an earlier refresh failed',async({page})=>{
    let down=false;await show(page,PATH,{routes:{'/auth/status':MEMBER,[`/arc/wallets/${WALLET}/label`]:()=>down?new Refusal(503,'x'):{label:'Kasa'},[`PUT /arc/wallets/${WALLET}/label`]:(call:Call)=>({label:(call.body as {label:string}).label})}});
    const field=page.getByLabel('Bu adrese vereceğin isim'),change=page.getByRole('button',{name:'Adını değiştir'});await expect(heading(page)).toContainText('Kasa');
    down=true;const answer=page.waitForResponse(response=>response.url().endsWith('/label'));await page.getByRole('button',{name:'Yenile'}).click();await answer;
    await change.click();await field.fill('Hazine');await page.getByRole('button',{name:'Kaydet',exact:true}).click();await expect(heading(page)).toContainText('Hazine');
    await change.click();await expect(field).toHaveValue('Hazine');await expect(field).toBeEnabled();await expect(page.locator('form.tl-alert').getByRole('alert')).toHaveCount(0);
  });
  test('a shared reading of a few minutes is not an outage, and a real one is',async({page})=>{
    let answer=history({stale:true,source:'Blockscout PRO'});await show(page,PATH,{routes:{[HISTORY]:()=>answer}});
    await expect(page.locator('#en-panel .en-source')).toContainText('Kaynak: Blockscout PRO');
    answer=history({stale:true,source:'Blockscout PRO · kayıtlı veri (kaynak hatası)'});await page.getByRole('button',{name:'Yenile'}).click();await expect(page.locator('#en-panel .en-source')).toContainText('Kaynak yanıt vermiyor');
  });
  test('after a failed refresh the older rows can still be added',async({page})=>{
    let down=false;await show(page,PATH,{routes:{[HISTORY]:(call:Call)=>call.path.includes('cursor=c')?history({items:[{...items[0],id:'older'}],nextCursor:null}):down?new Refusal(503,'x'):history({items:items.slice(0,2),nextCursor:'c'})}});
    await expect(rows(page)).toHaveCount(2);down=true;await page.getByRole('button',{name:'Yenile'}).click();await expect(page.locator('#en-panel .en-source')).toContainText('Yenilenemedi');
    await page.getByRole('button',{name:'Daha eskiler'}).click();await expect(rows(page)).toHaveCount(3);
  });
  test('older rows that arrive under another filter do not lock the button',async({page})=>{
    let go=()=>{};const wait=new Promise<void>(resolve=>{go=resolve;});
    await show(page,PATH,{routes:{[HISTORY]:async(call:Call)=>{if(call.path.includes('cursor=c')){await wait;return history({items:[{...items[0],id:'older'}],nextCursor:null});}return history({items:items.slice(0,2),nextCursor:call.path.includes('direction=in')?'c':null});}}});
    // The list of everything stays open with the page; the narrowed ones take turns.
    const way=(name:string)=>page.getByRole('button',{name,exact:true}).click();
    await way('Giriş');await page.getByRole('button',{name:'Daha eskiler'}).click();await way('Çıkış');await expect(page.getByRole('button',{name:/Daha eskiler|Yükleniyor/})).toHaveCount(0);
    const answer=page.waitForResponse(response=>response.url().includes('cursor=c'));go();await answer;
    await way('Giriş');await expect(rows(page)).toHaveCount(3);await expect(page.getByRole('button',{name:/Yükleniyor/})).toHaveCount(0);
  });
  test('a refresh takes away the message about older rows',async({page})=>{
    await show(page,PATH,{routes:{[HISTORY]:(call:Call)=>call.path.includes('cursor=c')?new Refusal(400,'x'):history({items:items.slice(0,2),nextCursor:'c'})}});
    await page.getByRole('button',{name:'Daha eskiler'}).click();await expect(page.locator('#en-panel')).toContainText('süresi doldu');
    await page.getByRole('button',{name:'Yenile'}).first().click();await expect(page.locator('#en-panel')).not.toContainText('süresi doldu');await expect(page.getByRole('button',{name:'Daha eskiler'})).toBeEnabled();
  });
  test('a refresh keeps the page of an address no source could tell about',async({page})=>{
    let wait:Promise<void>=Promise.resolve(),go=()=>{};
    await show(page,PATH,{kinds:{},routes:{[`/arc/wallets/${WALLET}`]:async()=>{await wait;return new Refusal(503,'x');}}});await expect(rows(page)).toHaveCount(items.length);
    await page.getByRole('button',{name:'Süzgeç'}).click();await page.getByLabel('Karşı adres').fill('0x77');wait=new Promise(resolve=>{go=resolve;});
    const asked=page.waitForRequest(request=>request.url().endsWith(`/arc/wallets/${WALLET}`));await page.getByRole('button',{name:'Yenile'}).first().click();await asked;
    await expect(page.getByLabel('Karşı adres')).toHaveValue('0x77');go();await expect(rows(page)).toHaveCount(items.length);await expect(page.getByLabel('Karşı adres')).toHaveValue('0x77');
  });
  test('a refresh keeps the page of an address without a record, and what was typed in it',async({page})=>{
    let wait:Promise<void>=Promise.resolve(),go=()=>{};
    await show(page,PATH,{kinds:{...walletKinds,address:async()=>{await wait;return new Refusal(404,'x');}}});await expect(rows(page)).toHaveCount(items.length);
    await page.getByRole('button',{name:'Süzgeç'}).click();await page.getByLabel('Karşı adres').fill('0x77');wait=new Promise(resolve=>{go=resolve;});await page.getByRole('button',{name:'Yenile'}).click();
    await expect(page.getByLabel('Karşı adres')).toHaveValue('0x77');await expect(strip(page)).toContainText('5,71833 USDC');go();await expect(page.locator('.en-lead')).toContainText('henüz işlem yok');await expect(page.getByLabel('Karşı adres')).toHaveValue('0x77');
  });
  test('our own read waits for the explorer record on a refresh too',async({page})=>{
    const order:string[]=[];await show(page,PATH,{kinds:{...walletKinds,address:async()=>{order.push('record');await new Promise(resolve=>setTimeout(resolve,150));order.push('answered');return walletKinds.address;}},routes:{[`/arc/wallets/${WALLET}`]:()=>{order.push('own');return recorded.wallet.overview;}}});
    await expect(strip(page)).toContainText('5,71833 USDC');order.length=0;await page.getByRole('button',{name:'Yenile'}).click();await expect.poll(()=>order).toEqual(['record','answered','own']);
  });
  test('numbers that could not be read say so instead of a bare dash',async({page})=>{
    await show(page,PATH,{kinds:{...walletKinds,counters:new Refusal(503,'x')},routes:{[`/arc/wallets/${WALLET}`]:{...recorded.wallet.overview,balance:null}}});
    await expect(page.locator('.tl-note')).toContainText('İşlem sayıları şu anda okunamadı');await expect(strip(page)).toContainText('kaynağın kaydı');
    await page.unrouteAll();await show(page,PATH,{kinds:{...walletKinds,counters:{...recorded.wallet.counters,source:'Blockscout PRO · kayıtlı veri (kaynak hatası)'}}});await expect(page.locator('.tl-note')).toContainText('İşlem sayıları: kaynak yanıt vermiyor');
  });
  test('a balance that could not be refreshed says from when it is',async({page})=>{
    let down=false,held:Promise<void>|null=null;await show(page,PATH,{kinds:{...walletKinds,counters:()=>down?new Refusal(429,'x'):recorded.wallet.counters},routes:{[`/arc/wallets/${WALLET}`]:async()=>{await held;return down?new Refusal(503,'x'):recorded.wallet.overview;}}});
    await expect(strip(page)).toContainText('5,71833 USDC');await expect(page.locator('.tl-note')).toHaveCount(0);await expect(box(page,/bakiye/i)).toContainText('şimdi 5,71833 USDC');down=true;await page.getByRole('button',{name:'Yenile'}).click();
    // Which source failed is not known here, so none is blamed.
    await expect(page.locator('.tl-note').filter({hasText:'USDC bakiyesi'})).toContainText('yenilenemedi, 23 Aralık 2026');await expect(page.locator('.tl-note').filter({hasText:'İşlem sayıları'})).toContainText('yenilenemedi');await expect(strip(page)).toContainText('5,71833 USDC');await expect(box(page,/bakiye/i)).toBeVisible();await expect(page.locator('main')).not.toContainText('şimdi 5,7');
    // The button leaves with its sentence; the reader's place does not.
    let answer=()=>{};held=new Promise(done=>{answer=done;});const old=page.locator('.tl-note').filter({hasText:'USDC bakiyesi'});
    await old.getByRole('button',{name:'Yeniden dene'}).click();await expect(page.locator('.en-notes')).toBeFocused();
    // Until the new answer is there, the balance on the screen is still the old one.
    await expect(old.getByRole('button',{name:'Yükleniyor…'})).toBeDisabled();await expect(old).toContainText('yenilenemedi, 23 Aralık 2026');await expect(page.locator('main')).not.toContainText('şimdi 5,7');
    down=false;answer();await expect(old).toHaveCount(0);await expect(box(page,/bakiye/i)).toContainText('şimdi 5,71833 USDC');
  });
  test('a mint comes from no one, and a token without decimals has no amount',async({page})=>{
    const mint={...items[0],id:'mint',from:`0x${'0'.repeat(40)}`,to:WALLET,direction:'in'},asset=recorded.wallet.balances.items[1];
    await show(page,PATH,{kinds:{...walletKinds,balances:listOf('balances',[{...asset,raw:'5000000000000000000',data:{...asset.data,token:{...asset.data.token,decimals:null}}}])},routes:{[HISTORY]:history({items:[mint]})}});
    await expect(rows(page).first()).toContainText('Yeni basım');await expect(box(page,'En çok kiminle')).toHaveCount(0);
    await tab(page,/Varlıklar/).click();await expect(rows(page).first().locator('.en-value')).toContainText('ondalığı bilinmiyor');await expect(rows(page).first()).not.toContainText('5.000.000');
  });
  test('a public name that borrows a known one never becomes the title',async({page})=>{
    await show(page,PATH,{routes:{[`/arc/wallets/${WALLET}`]:{...recorded.wallet.overview,name:'Circle USDC Treasury'}}});await expect(rows(page).first()).toBeVisible();await expect(heading(page)).toHaveText('0x9159…32a1');
  });
  test('the naming link opens the form, and asks a guest to sign in',async({page})=>{
    await show(page,`${PATH}?module=labels`,{routes:{'/auth/status':MEMBER}});await expect(page.getByLabel('Bu adrese vereceğin isim')).toBeVisible();
    await page.unrouteAll();await show(page,`${PATH}?module=labels`);await expect(page.getByLabel('Bu adrese vereceğin isim')).toHaveCount(0);
    await page.getByRole('button',{name:'Giriş yap ve ad ver'}).click();await expect(page).toHaveURL(/login=1&next=/);
  });
  test('an old transaction link opens the transaction for this wallet; a broken one is ignored',async({page})=>{
    await show(page,`${PATH}?tx=${TX}`,{kinds:{...walletKinds,...TX_KINDS}});await expect(page).toHaveURL(new RegExp(`/arc/tx/${TX}\\?wallet=${WALLET}$`));
    await page.goto(`${PATH}?tx=0x12`);await expect(heading(page)).toHaveText('0x9159…32a1');
  });
  test('a mistyped address asks nothing',async({page})=>{
    const {calls}=await open(page,'/arc/addresses/0x12',{});await expect(page.getByRole('alert')).toContainText('Geçerli bir adres değil');expect(kindsAsked(calls)).toEqual([]);
  });

  test('transactions, assets, calls and events are read when opened',async({page})=>{
    const {calls}=await show(page,PATH,{kinds:{...walletKinds,internals:listOf('internals',[row('i1',{from:CONTRACT,to:WALLET,raw:'1000000000000000000',hash:TX,data:{type:'call',success:true}})]),logs:empty('logs')}});
    await tab(page,/İşlemler/).click();await expect(rows(page)).toHaveCount(recorded.wallet.transactions.items.length);await expect(rows(page).first().getByRole('link',{name:'İşlemi aç'})).toHaveAttribute('href',/\?wallet=0x9159/);
    await tab(page,/Varlıklar/).click();await expect(rows(page).filter({hasText:'EURC'})).toContainText('$1,07');await expect(rows(page).filter({hasText:'SHIIT'})).toContainText('Fiyatı bilinmiyor');await expect(page.locator('#en-panel')).toContainText('toplam değer yazmıyoruz');
    await tab(page,/İç çağrılar/).click();await expect(rows(page)).toHaveCount(1);await tab(page,/Olaylar/).click();await expect(page.locator('#en-panel')).toContainText('Bu adresin yazdığı olay yok');
    expect(kindsAsked(calls).filter(kind=>kind==='balances')).toHaveLength(1);
  });
  test('NFTs are read one kind at a time and open on their own',async({page})=>{
    const NFT='0x00000000000000000000000000000000000000f1',{calls}=await show(page,`${PATH}?tab=nfts`,{kinds:{...walletKinds,nfts:listOf('nfts',[row('n1',{title:'Kedi',token:NFT,nftId:'7',data:{token:{address_hash:NFT,symbol:'CAT',type:'ERC-721'},metadata:{name:'Kedi #7'}}})]),nftCollections:listOf('nftCollections',[row('c1',{title:'Kediler',token:NFT,symbol:'CAT',data:{amount:'3',token:{address_hash:NFT,symbol:'CAT',name:'Kediler'},token_instances:[]}})])}});
    await expect(rows(page).first().getByRole('link',{name:/7/})).toHaveAttribute('href',new RegExp(`token=${NFT}&tokenId=7`));expect(kindsAsked(calls)).not.toContain('nftCollections');
    await page.getByRole('button',{name:'Koleksiyonlar'}).click();await expect(rows(page).first()).toContainText('3');await expect(rows(page).first().getByRole('link')).toHaveAttribute('href',`/arc/addresses/${NFT}`);
  });
  test('contracts it created come from our own scan, only its own',async({page})=>{
    const made=(address:string,deployer:string,kind:string)=>({chainId:5042,contractAddress:address,deployerAddress:deployer,transactionHash:TX,blockNumber:BLOCK,deployedAt:'2026-12-20T10:00:00.000Z',deploymentKind:kind,followerCount:0,isFollowing:false});
    await show(page,`${PATH}?tab=deployed`,{routes:{'/arc/deployments':[made(CONTRACT,WALLET,'trace'),made(WALLET,CONTRACT,'direct')]}});
    await expect(rows(page)).toHaveCount(1);await expect(rows(page).first().getByRole('link').first()).toHaveAttribute('href',`/arc/addresses/${CONTRACT}`);await expect(rows(page).first()).toContainText('Başka bir kontrat eliyle');
  });
  test('a related project is shown with its source',async({page})=>{
    await show(page,PATH,{routes:{[`/arc/addresses/${WALLET}/projects`]:[{id:'p1',name:'Örnek',officialDomain:'ornek.example',label:'Hazine',role:'treasury',sourceUrl:'https://ornek.example/a',sourceNote:'Kaynakta yazıyor.',reviewedAt:'2026-12-01T00:00:00.000Z'}]}});
    await expect(box(page,'İlişkili projeler').getByRole('link',{name:/Örnek/})).toHaveAttribute('href','/ecosystem/p1');await expect(box(page,'İlişkili projeler')).toContainText('Kaynakta yazıyor.');
  });
  for(const [language,theme] of [['tr','dark'],['en','light']] as const)test(`the wallet page fits a phone in ${language}`,async({page})=>{
    await page.setViewportSize({width:375,height:800});await show(page,PATH,{view:{language,theme}});await expect(rows(page)).toHaveCount(items.length);await page.locator('.en-tools button').last().click();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    const small=await page.locator('main :is(button,input,select)').evaluateAll(all=>all.filter(item=>{const box=item.getBoundingClientRect();return box.width&&box.height<43.5;}).map(item=>item.outerHTML.slice(0,120)));expect(small).toEqual([]);
  });
});

const rowsOf=(page:Page)=>page.locator('#en-panel .en-row'),boxOf=(page:Page,name:string|RegExp)=>page.locator('.en-box').filter({has:page.getByRole('heading',{name})});
test.describe('contract page',()=>{
  const PATH=`/arc/addresses/${CONTRACT}`,calls_=recorded.contract.transactions.items;
  const show=(page:Page,path=PATH,{kinds=contractKinds,routes={},view={}}:{kinds?:Kinds;routes?:Record<string,Answer>;view?:Parameters<typeof openAs>[2]}={})=>open(page,path,kinds,{routes:addressRoutes(CONTRACT,routes),view});

  test('says what it is, who calls it and what for',async({page})=>{
    const {calls,unexpected}=await show(page);
    // The recorded name only tells that it is a proxy, so the address is the title.
    await expect(page.locator('.en-kind')).toHaveText('Kontrat');await expect(heading(page)).toHaveText('0x03a1…7b75');
    await expect(page.locator('.en-lead')).toContainText('Vekil kontrat');await expect(page.locator('.en-lead')).toContainText('değiştirilebilir');await expect(page.locator('.en-lead').getByRole('link')).toHaveAttribute('href','/arc/addresses/0xb460c6cbe9011555ed11b629cfe7512830196113');
    await expect(strip(page)).toContainText('9.179.303');await expect(strip(page)).toContainText('Kaynak kodu doğrulandı');await expect(strip(page)).toContainText(`Son ${calls_.length} çağrı`);await expect(strip(page)).toContainText('ayrı adresten');
    await expect(rowsOf(page)).toHaveCount(calls_.length);await expect(boxOf(page,'Ne için çağrılıyor')).toContainText(`Son ${calls_.length} işlem`);
    const facts=boxOf(page,'Künye');await expect(facts.getByRole('link',{name:'0x4e59…956c'})).toBeVisible();await expect(facts.getByRole('link',{name:'0xba44…3239'})).toHaveAttribute('href',/\/arc\/tx\/0xba44/);await expect(facts).toContainText('Takipçi');
    await expect(page.locator('main')).toContainText('güvenli demek değildir');await expect(boxOf(page,'Proje').getByRole('link',{name:'Proje öner'})).toHaveAttribute('href','/projects');
    expect([...new Set(kindsAsked(calls))].sort()).toEqual(['address','counters','transactions']);
    expect([...new Set(pathsAsked(calls,CONTRACT))].sort()).toEqual([`/arc/addresses/${CONTRACT}/projects`,`/arc/contracts/${CONTRACT}`]);expect(unexpected).toEqual([]);
  });
  test('the source state has three answers and one call has no duration',async({page})=>{
    const detail=recorded.contract.address.detail;let verified:unknown=false;
    await show(page,PATH,{kinds:{...contractKinds,address:()=>answerOf('address',{...detail,is_verified:verified}),transactions:{...recorded.contract.transactions,items:calls_.slice(0,1)}},routes:{[`/arc/contracts/${CONTRACT}`]:{...recorded.contract.profile,sourceVerified:null}}});
    await expect(strip(page)).toContainText('Kaynak kodu doğrulanmadı');await expect(strip(page)).toContainText('Son 1 çağrı');await expect(strip(page)).not.toContainText(/saniyede|dakikada|saatte|günde/);
    verified=null;await page.getByRole('button',{name:'Yenile'}).click();await expect(strip(page)).toContainText('Bilinmiyor');
  });
  test('when our own profile is silent only its lines are',async({page})=>{
    await show(page,PATH,{routes:{[`/arc/contracts/${CONTRACT}`]:new Refusal(503,'x')}});
    await expect(boxOf(page,'Künye').locator('div').filter({hasText:/^Takipçi/})).toContainText('—');await expect(rowsOf(page)).toHaveCount(calls_.length);await expect(page.getByRole('link',{name:'Proje öner'})).toHaveCount(0);
  });
  test('a balance from a stored record says so beside the number',async({page})=>{
    const {address}=recorded.contract;await show(page,PATH,{kinds:{...contractKinds,address:{...address,source:'Blockscout PRO · kayıtlı veri (kaynak hatası)',detail:{...address.detail,coin_balance:'2000000000000000000'}}}});
    await expect(boxOf(page,'Künye').locator('div').filter({hasText:/^USDC bakiyesi/})).toContainText('kaynağın kaydı');
  });
  test('a contract balance that could not be refreshed says from when it is',async({page})=>{
    const {address}=recorded.contract,record={...address,detail:{...address.detail,coin_balance:'2000000000000000000'}},line=boxOf(page,'Künye').locator('div').filter({hasText:/^USDC bakiyesi/});
    let down=false;await show(page,PATH,{kinds:{...contractKinds,address:()=>down?new Refusal(429,'x'):record}});await expect(line).toHaveText('USDC bakiyesi2 USDC');
    down=true;await page.getByRole('button',{name:'Yenile'}).click();await expect(line).toContainText('kaynağın kaydı');
    // The same where only our own reading knows the address.
    down=false;await page.unrouteAll();await show(page,PATH,{kinds:{transactions:recorded.contract.transactions,counters:recorded.contract.counters},routes:{[`/arc/wallets/${CONTRACT}`]:()=>down?new Refusal(503,'x'):{...recorded.wallet.overview,address:CONTRACT,isContract:true,accountType:'contract'}}});
    await expect(line).toContainText('blok 37.904.935');await expect(page.locator('.tl-note')).toHaveCount(0);down=true;await page.getByRole('button',{name:'Yenile'}).click();await expect(page.locator('.tl-note')).toContainText('USDC bakiyesi: yenilenemedi, 23 Aralık 2026');
  });
  test('the token being chosen in the filter outlives a list that does not have it',async({page})=>{
    const item={...recorded.wallet.history.items[0],token:TOKEN,symbol:'cirBTC',decimals:8};
    await show(page,`${PATH}?tab=transfers`,{routes:{[`/arc/wallets/${CONTRACT}/transfers`]:(call:Call)=>({...recorded.wallet.history,items:call.path.includes('direction=in')?[]:[item],nextCursor:null})}});
    await expect(rowsOf(page)).toHaveCount(1);await page.getByRole('button',{name:'Süzgeç'}).click();const choice=page.getByRole('form',{name:'Hareket süzgeci'}).getByRole('combobox');
    await choice.selectOption({label:'cirBTC'});await page.getByRole('button',{name:'Giriş',exact:true}).click();await expect(rowsOf(page)).toHaveCount(0);await expect(choice).toHaveValue(TOKEN);await expect(choice.locator('option:checked')).toHaveText('cirBTC');
  });
  test('a token in the address opens the movements filtered',async({page})=>{
    const asked:URLSearchParams[]=[];await show(page,`${PATH}?token=${TOKEN}`,{routes:{[`/arc/wallets/${CONTRACT}/transfers`]:(call:Call)=>{asked.push(new URLSearchParams(call.path.split('?')[1]));return recorded.wallet.history;}}});
    await expect(tab(page,/Token hareketleri/)).toHaveAttribute('aria-selected','true');await expect.poll(()=>asked.map(query=>query.get('token'))).toEqual([TOKEN]);
    await tab(page,/İşlemler/).click();await expect(rowsOf(page)).toHaveCount(calls_.length);
  });
  test('events after your last look are marked, the assets offer the balance history',async({page})=>{
    const log=(id:string,block:number)=>row(id,{address:CONTRACT,block,hash:TX,data:{decoded:{method_call:`Transfer${id}()`}}});
    const {calls}=await show(page,`${PATH}?tab=events`,{kinds:{...contractKinds,logs:listOf('logs',[log('A',10),log('B',5)]),balances:recorded.wallet.balances,balanceHistory:walletKinds.balanceHistory},routes:{'/auth/status':MEMBER,'/arc/following':followed(CONTRACT,{unreadEvents:1,lastSeenBlock:7,latestActivityBlock:10})}});
    await expect(rowsOf(page).nth(0)).toContainText('yeni');await expect(rowsOf(page).nth(1)).not.toContainText('yeni');
    await tab(page,/Varlıklar/).click();await expect(rowsOf(page).first()).toBeVisible();expect(kindsAsked(calls)).not.toContain('balanceHistory');
    await page.getByRole('button',{name:'USDC bakiye geçmişini göster'}).click();await expect(page.getByRole('slider')).toBeVisible();
  });
  test('the code section shows files, methods and reports, or says the code was not published',async({page})=>{
    let code:Answer=answerOf('contract',{is_verified:true,name:'Kasa',compiler_version:'v0.8.24',language:'solidity',optimization_enabled:true,file_path:'Kasa.sol',source_code:'contract Kasa {}',additional_sources:[{file_path:'Ek.sol',source_code:'library Ek {}'}],abi:[{type:'function',name:'yatir',inputs:[{type:'uint256'}],stateMutability:'nonpayable'}]});
    await show(page,`${PATH}?tab=code`,{kinds:{...contractKinds,contract:()=>code,audits:listOf('audits',[row('r1',{data:{audit_company_name:'Örnek Denetim',audit_report_url:'https://denetim.example/r.pdf'}})])}});
    const panel=page.locator('#en-panel');await expect(panel).toContainText('v0.8.24');await panel.getByText('Yöntemler ve olaylar').click();await expect(panel).toContainText('yatir(uint256)');await panel.getByText('Ek.sol').click();await expect(panel).toContainText('library Ek {}');
    await panel.getByRole('button',{name:'Denetim raporlarını oku'}).click();await expect(panel.getByRole('link',{name:/denetim\.example/})).toHaveAttribute('href','https://denetim.example/r.pdf');
    code=new Refusal(404,'x');await page.getByRole('button',{name:'Yenile'}).click();await page.reload();await expect(panel).toContainText('Kaynak kodu yayımlanmamış');
  });
  test('an address the explorer is silent about is still told as a contract',async({page})=>{
    await show(page,PATH,{kinds:{transactions:recorded.contract.transactions},routes:{[`/arc/wallets/${CONTRACT}`]:{...recorded.wallet.overview,address:CONTRACT,isContract:true,accountType:'contract'}}});
    await expect(page.locator('.en-kind')).toHaveText('Kontrat');await expect(rowsOf(page)).toHaveCount(calls_.length);await expect(boxOf(page,'Künye')).toContainText('5,71833 USDC');
  });
  test('the lists keep room for the addresses at every width',async({page})=>{
    await show(page);await expect(rowsOf(page)).toHaveCount(calls_.length);
    for(const width of [1440,1200,1181,1100,1024,960,861,800,761]){await page.setViewportSize({width,height:800});
      const found=await page.locator('#en-panel .en-row').first().evaluate(row=>({room:row.querySelector('.en-main')!.getBoundingClientRect().width,over:row.scrollWidth-row.clientWidth}));expect([width,found.room>=95,found.over<=0]).toEqual([width,true,true]);}
  });
  test('the name a contract gives itself is told as such in the code section',async({page})=>{
    await show(page,`${PATH}?tab=code`,{kinds:{...contractKinds,contract:answerOf('contract',{name:'USDC',optimization_enabled:true,source_code:'contract USDC {}',abi:[]})},view:{language:'en'}});
    await expect(page.locator('#en-panel')).toContainText('The author of the contract chose this name');await expect(page.locator('#en-panel')).toContainText('On');await expect(page.locator('#en-panel')).not.toContainText('Open');
  });
  test('the contract page fits a phone',async({page})=>{await page.setViewportSize({width:375,height:800});await show(page);await expect(rowsOf(page)).toHaveCount(calls_.length);expect(await sideways(page)).toBeLessThanOrEqual(0);
    // Without column heads a number says what it is, and the time is still there.
    await expect(rowsOf(page).first().locator('.en-label')).toBeVisible();await expect(rowsOf(page).first().locator('.en-label')).toHaveText('Ücret:');await expect(rowsOf(page).first().locator('.en-phone')).toBeVisible();});
});

test.describe('token page',()=>{
  const PATH=`/arc/addresses/${TOKEN}`,detail=recorded.token.token.detail,holders=recorded.token.holders;
  const show=(page:Page,path=PATH,{kinds=tokenKinds,routes={},view={}}:{kinds?:Kinds;routes?:Record<string,Answer>;view?:Parameters<typeof openAs>[2]}={})=>open(page,path,kinds,{routes:addressRoutes(TOKEN,routes),view});
  const other=(extra:Record<string,unknown>):Kinds=>({...tokenKinds,address:answerOf('address',{...(tokenKinds.address as {detail:Record<string,unknown>}).detail,token:{...detail,...extra}}),token:answerOf('token',{...detail,...extra})});

  test('gives price, supply, holders and how concentrated it is',async({page})=>{
    const {calls,unexpected}=await show(page);
    await expect(page.locator('.en-kind')).toHaveText('Token, ERC-20');await expect(heading(page)).toHaveText('cirBTC Circle Wrapped Bitcoin');
    await expect(strip(page)).toContainText('$46.755');await expect(strip(page)).toContainText('3.497,38 cirBTC');await expect(strip(page)).toContainText('7.268');await expect(strip(page)).toContainText('3.424.047');
    const dense=boxOf(page,/Arc’taki arzın/);await expect(dense.getByRole('heading')).toContainText('%85,9');await expect(dense.getByRole('heading')).toContainText('tek kontratta');await expect(dense).toContainText('Sonraki 9 adres');await expect(dense).toContainText('Kalan 7.258 adres');
    await expect(rowsOf(page)).toHaveCount(recorded.token.transfers.items.length);await expect(rowsOf(page).first().getByRole('link',{name:'İşlemi aç'})).toHaveAttribute('href',/^\/arc\/tx\/0x[0-9a-f]{64}$/);
    await expect(boxOf(page,'İlişkili projeler').getByRole('link',{name:'Circle'})).toHaveAttribute('href','/ecosystem/eco_circle');await expect(boxOf(page,'Künye')).toContainText('Ondalık');
    await expect(page.locator('main')).not.toContainText('ütün ağlarda');
    expect([...new Set(kindsAsked(calls))].sort()).toEqual(['address','holders','token','tokenCounters','transfers']);expect(unexpected).toEqual([]);
    await tab(page,/Sahipler/).click();await expect(rowsOf(page)).toHaveCount(holders.items.length);await expect(rowsOf(page).first()).toContainText('%85,9');expect(kindsAsked(calls).filter(kind=>kind==='holders')).toHaveLength(1);
  });
  test('few holders are counted as they are; without the supply there is no concentration',async({page})=>{
    await show(page,PATH,{kinds:{...other({holders_count:'3'}),holders:{...holders,items:holders.items.slice(0,3),nextCursor:null},tokenCounters:answerOf('tokenCounters',{token_holders_count:'3',transfers_count:'9'})}});
    await expect(boxOf(page,/Arc’taki arzın/)).toContainText('Sonraki 2 adres');await expect(boxOf(page,/Arc’taki arzın/)).not.toContainText('Kalan');
    await page.unrouteAll();await show(page,PATH,{kinds:other({total_supply:null,exchange_rate:null})});await expect(strip(page)).toContainText('Fiyatı bilinmiyor');await expect(boxOf(page,/arzın/)).toHaveCount(0);
  });
  test('a borrowed name is marked in the title',async({page})=>{
    // cirBTC's own address is known to us, so the borrowed name is read at another address.
    const fake=`0x${'bad0'.repeat(10)}`;await open(page,`/arc/addresses/${fake}`,{...other({symbol:'USDC',name:'USD Coin',address_hash:fake}),transfers:empty('transfers')},{routes:addressRoutes(fake)});
    await expect(heading(page)).toContainText('USDC (0xbad0…bad0)');await expect(heading(page)).not.toContainText('USD Coin');
    // An honest symbol does not vouch for the long name.
    await page.unrouteAll();await open(page,`/arc/addresses/${fake}`,{...other({symbol:'GM',name:'Circle USDC official',address_hash:fake}),transfers:empty('transfers')},{routes:addressRoutes(fake)});
    await expect(heading(page)).toHaveText('GM');await page.unrouteAll();await open(page,`/arc/addresses/${fake}`,{...other({symbol:'USDC',name:'USD Coin',address_hash:fake}),transfers:empty('transfers')},{routes:addressRoutes(fake)});await expect(heading(page).locator('.tl-warn')).toBeVisible();
  });
  test('an NFT token lists its numbers instead of a supply share',async({page})=>{
    const {calls}=await show(page,`${PATH}?tab=instances`,{kinds:{...other({type:'ERC-721',decimals:null,exchange_rate:null,symbol:'CAT',name:'Kediler'}),tokenInstances:listOf('tokenInstances',[row('k1',{token:TOKEN,nftId:'7',data:{id:'7',owner:{hash:WALLET},metadata:{name:'Kedi 7'}}})])}});
    await expect(page.locator('.en-kind')).toHaveText('Token, ERC-721');await expect(boxOf(page,/arzın/)).toHaveCount(0);await expect(rowsOf(page).first().getByRole('link',{name:'#7'})).toHaveAttribute('href',new RegExp(`token=${TOKEN}&tokenId=7`));
    expect(kindsAsked(calls)).not.toContain('holders');
    await page.getByLabel('NFT kimliği').fill('0');await page.getByRole('button',{name:'Aç',exact:true}).click();await expect(page).toHaveURL(/tokenId=0/);
  });
  test('an old link to what a token contract moved or holds opens that, not everyone’s transfers',async({page})=>{
    for(const [data,name] of [['transfers',/Kontratın hareketleri/],['nfts',/NFT/]] as const){await page.unrouteAll();await show(page,`/arc?view=explorer&chain=5042&address=${TOKEN}&data=${data}`,{kinds:{...tokenKinds,nfts:empty('nfts')}});await expect(tab(page,name)).toHaveAttribute('aria-selected','true');}
  });
  test('an old price is told to be old, and the newer of two records wins',async({page})=>{
    const stored='Blockscout PRO · kayıtlı veri (kaynak hatası)';
    const old={...recorded.token.token,source:stored,fetchedAt:'2026-12-22T14:00:00.000Z',detail:{...detail,exchange_rate:'1'}},record=tokenKinds.address as object;
    // The numbers on the screen are the fresh ones, so nothing is old.
    await show(page,PATH,{kinds:{...tokenKinds,token:old}});await expect(strip(page)).toContainText('$46.755');await expect(rowsOf(page).first()).toBeVisible();await expect(page.locator('.tl-note')).toHaveCount(0);
    await page.unrouteAll();await show(page,PATH,{kinds:{...tokenKinds,token:old,address:{...record,source:stored,fetchedAt:'2026-12-21T14:00:00.000Z'}}});await expect(page.locator('.tl-note')).toContainText('Fiyat ve arz: kaynak yanıt vermiyor, 22 Aralık 2026');await expect(strip(page)).toContainText('$1');
    // A refresh that fails does not bring back an older price.
    let down=false;await page.unrouteAll();await show(page,PATH,{kinds:{...tokenKinds,token:old,address:()=>down?new Refusal(429,'x'):record}});await expect(strip(page)).toContainText('$46.755');
    down=true;await page.getByRole('button',{name:'Yenile'}).click();await expect(page.locator('.tl-note')).toContainText('Fiyat ve arz: yenilenemedi, 23 Aralık 2026');await expect(strip(page)).toContainText('$46.755');
  });
  test('only what is missing on the token page is told to be unread',async({page})=>{
    await show(page,PATH,{kinds:{...tokenKinds,token:new Refusal(503,'x'),tokenCounters:new Refusal(503,'x')}});
    await expect(strip(page)).toContainText('$46.755');await expect(strip(page)).toContainText('7.268');await expect(page.locator('.tl-note')).toHaveCount(1);await expect(page.locator('.tl-note')).toContainText(/^Transfer sayısı şu anda okunamadı/);
    // The number of holders is as old as the record it came with.
    await page.unrouteAll();await show(page,PATH,{kinds:{...tokenKinds,token:new Refusal(503,'x'),tokenCounters:new Refusal(503,'x'),address:{...(tokenKinds.address as object),source:'Blockscout PRO · kayıtlı veri (kaynak hatası)'}}});await expect(page.locator('.tl-note').first()).toContainText('Fiyat, arz ve sahip sayısı: kaynak yanıt vermiyor');
  });
  test('shares drawn from stored holders say so',async({page})=>{
    await show(page,PATH,{kinds:{...tokenKinds,holders:{...holders,source:'Blockscout PRO · kayıtlı veri (kaynak hatası)'}}});await expect(boxOf(page,/Arc’taki arzın/)).toBeVisible();await expect(page.locator('.tl-note')).toContainText('Sahiplerin arzdaki payı: kaynak yanıt vermiyor');
    // Without the supply no share is drawn, so there is nothing to be old.
    await page.unrouteAll();await show(page,PATH,{kinds:{...other({total_supply:null}),holders:{...holders,source:'Blockscout PRO · kayıtlı veri (kaynak hatası)'}}});await expect(rowsOf(page).first()).toBeVisible();await expect(page.locator('.tl-note')).toHaveCount(0);
  });
  test('asking again after older rows were added reads the list again, and until then it stays old',async({page})=>{
    let down=false,asked=0;const part=(from:number,to:number|undefined,nextCursor:string|null)=>({...holders,items:holders.items.slice(from,to),nextCursor});
    await show(page,`${PATH}?tab=holders`,{kinds:{...tokenKinds,holders:(call:Call)=>{if(call.path.includes('cursor=c'))return part(3,undefined,null);asked++;return down?new Refusal(429,'x'):part(0,3,'c');}}});
    const note=page.locator('.tl-note').filter({hasText:'Sahiplerin arzdaki payı'}),again=note.getByRole('button',{name:'Yeniden dene'});await expect(rowsOf(page)).toHaveCount(3);
    down=true;await page.getByRole('button',{name:'Yenile'}).click();await expect(note).toContainText('yenilenemedi');
    await page.getByRole('button',{name:'Daha eskiler'}).click();await expect(rowsOf(page)).toHaveCount(holders.items.length);await expect(note).toContainText('yenilenemedi');expect(asked).toBe(2);
    await again.click();await expect.poll(()=>asked).toBe(3);await expect(again).toBeEnabled();await expect(note).toContainText('yenilenemedi');
    down=false;await again.click();await expect(note).toHaveCount(0);expect(asked).toBe(4);
  });
  test('the list that opens first on a token page marks what is new',async({page})=>{
    const list=recorded.token.transfers.items;await show(page,PATH,{routes:{'/auth/status':MEMBER,'/arc/following':followed(TOKEN,{unreadEvents:1,lastSeenBlock:list[1].block,latestActivityBlock:list[0].block})}});
    await expect(rowsOf(page).nth(0).locator('.en-new')).toHaveText('yeni');await expect(rowsOf(page).nth(1).locator('.en-new')).toHaveCount(0);
  });
  test('a backup source is named in English on an English page',async({page})=>{
    await show(page,PATH,{kinds:{...tokenKinds,transfers:{...recorded.token.transfers,source:'Alchemy RPC (yedek)'}},view:{language:'en'}});await expect(page.locator('#en-panel .en-source')).toContainText('Alchemy RPC (backup)');
  });
  test('an unknown number of holders does not make ten of them the whole',async({page})=>{
    await show(page,PATH,{kinds:{...other({holders_count:null}),tokenCounters:new Refusal(503,'x')}});await expect(boxOf(page,/arzın/)).toContainText('Kalan adresler');
  });
  test('a token in the address opens what this contract itself moved',async({page})=>{
    await show(page,`${PATH}?token=0x3600000000000000000000000000000000000000`);await expect(tab(page,/Kontratın hareketleri/)).toHaveAttribute('aria-selected','true');await expect(rowsOf(page).first()).toBeVisible();
  });
  test('the token page fits a phone in English',async({page})=>{await page.setViewportSize({width:375,height:800});await show(page,PATH,{view:{language:'en',theme:'light'}});await expect(rowsOf(page).first()).toBeVisible();expect(await sideways(page)).toBeLessThanOrEqual(0);await expect(page.locator('main')).not.toContainText(/[ğşı]/);});
});

test('the old contract address opens the same page with everything that followed it',async({page})=>{
  await open(page,`/arc/contracts/${CONTRACT.toUpperCase().replace('0X','0x')}?tab=events&lang=tr#main`,{...contractKinds,logs:empty('logs')},{routes:addressRoutes(CONTRACT)});
  await expect(tab(page,/Olaylar/)).toHaveAttribute('aria-selected','true');expect(new URL(page.url()).pathname+new URL(page.url()).search+new URL(page.url()).hash).toBe(`/arc/addresses/${CONTRACT}?tab=events&lang=tr#main`);
});
test('an address in a list of another network stays on that network',async({page})=>{
  const other=`0x${'c1'.repeat(20)}`,answer={...listOf('transactions',[row('b1',{hash:TX,address:other,from:other,to:WALLET,block:7,raw:'1'})]),network:{...recorded.txLogs.network,id:'8453',name:'Base'}};
  await mockApi(page,{'/onchain/networks':{networks:[answer.network]},'/onchain/networks/8453/data':answer});await openAs(page,'/arc?view=explorer&chain=8453&data=transactions');
  await expect(page.locator(`main a[title="${other}"]`).first()).toBeVisible();
  for(const link of await page.locator(`main a[title="${other}"]`).all())await expect(link).toHaveAttribute('href',`/arc?view=explorer&chain=8453&address=${other}`);
});
