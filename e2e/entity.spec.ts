import {expect,test,type Page} from '@playwright/test';
import {MEMBER,mockApi,openAs,Refusal,type Answer} from './support/api';
import {AROUND,BLOCK,BLOCK_HASH,FAILED,TX,answerOf,around,dataRoute,empty,kindsAsked,listOf,recorded,row,type Kinds} from './support/entity-fixture';

const tx=recorded.tx.detail,SENDER=String(tx.from.hash).toLowerCase(),TX_KINDS:Kinds={tx:recorded.tx,txLogs:recorded.txLogs,txInternals:recorded.txInternals,txTransfers:recorded.txTransfers};
async function open(page:Page,path:string,kinds:Kinds,{routes={} as Record<string,Answer>,view={} as Parameters<typeof openAs>[2]}={}){
  const mock=await mockApi(page,{...dataRoute(kinds),...routes});await openAs(page,path,view);return mock;
}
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
    await open(page,`/arc/tx/${TX}`,TX_KINDS);
    await tab(page,/Token hareketleri/).focus();await page.keyboard.press('ArrowRight');
    await expect(tab(page,/İç çağrılar/)).toBeFocused();await expect(page.locator('#en-panel .en-row')).toHaveCount(recorded.txInternals.items.length);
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

  test('a transaction the chain does not know and a silent source are told apart',async({page})=>{
    let answer:Answer=new Refusal(404,'Kayıt bulunamadı.');
    await open(page,`/arc/tx/${TX}`,{tx:()=>answer});
    await expect(page.getByRole('alert')).toContainText('Bu işlem bulunamadı. Yeni gönderildiyse birkaç saniye sonra yeniden dene.');
    answer=new Refusal(503,'x');await page.getByRole('button',{name:'Yeniden dene'}).click();
    await expect(page.getByRole('alert')).toContainText('İşlem şu anda okunamadı. Bu, kayıt olmadığı anlamına gelmez.');
    answer=recorded.tx;await page.getByRole('button',{name:'Yeniden dene'}).click();
    await expect(strip(page)).toContainText('transferAndMulticall');
  });

  test('one that waits for a block is neither missing nor failed',async({page})=>{
    await open(page,`/arc/tx/${TX}`,{tx:answerOf('tx',{...tx,block_number:null,status:null,result:'pending',timestamp:null,fee:{value:null},gas_used:null,position:null,token_transfers:[]})});
    await expect(page.locator('.en-kind')).toContainText('Bekliyor');await expect(page.locator('.en-ledger,.en-fail')).toHaveCount(0);
    await expect(strip(page)).toContainText('Henüz bloğa girmedi');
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

  test('state changes and the call trace show what the source gives and a dash for the rest',async({page})=>{
    const state=listOf('txState',[row('s1',{address:SENDER,data:{type:'coin',balance_before:'5000000000000000000',balance_after:'4000000000000000000'}}),row('s2',{address:SENDER,data:{}})]);
    const trace=listOf('txTrace',[row('t1',{from:SENDER,to:SENDER,data:{type:'call',traceAddress:[],action:{value:'0x0',callType:'CALL'},result:{gasUsed:'0x10'}}}),row('t2',{from:SENDER,to:SENDER,data:{type:'call',traceAddress:[0],action:{value:'0xde0b6b3a7640000'},error:'execution reverted'}})]);
    await open(page,`/arc/tx/${TX}?tab=state`,{...TX_KINDS,txState:state,txTrace:trace});
    const list=page.locator('#en-panel .en-row');
    await expect(list.first()).toContainText('5 USDC');await expect(list.first()).toContainText('4 USDC');await expect(list.nth(1)).toContainText('—');
    await tab(page,/Yürütme izi/).click();await expect(list.nth(1)).toContainText('1 USDC');await expect(list.nth(1)).toContainText('execution reverted');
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
