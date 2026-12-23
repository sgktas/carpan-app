import {expect,test} from '@playwright/test';
import {CAPTURED_AT,MEMBER,mockApi,openAs,type Call} from '../support/api';

const wallet='0x3333333333333333333333333333333333333333',payer='0x4444444444444444444444444444444444444444',hash='0x'+'ab'.repeat(32),id=`5042:${hash}:3`;
const root='/finance/operations/organizations/org-1',books=`${root}/wallets/wallet-1`;
const coverage={wallet,fromBlock:'100',toBlock:'200',toBlockHash:'0x'+'cd'.repeat(32),fetchedAt:CAPTURED_AT,checkedTransactions:1,candidateTransactions:1,failedTransactions:0,truncated:false,blockWindow:100,transactionLimit:100,eventLimit:100,complete:true,scope:'receipt_import',includesGas:true,includesGasOnlyTransactions:false};
const movement={id,chainId:5042,wallet,hash,logIndex:3,block:'150',blockHash:'0x'+'ef'.repeat(32),timestamp:'2026-12-20T10:00:00.000Z',from:payer,to:wallet,asset:'USDC',token:'0x3600000000000000000000000000000000000000',raw18:'40250000000000000000',decimals:18,direction:'in',emitter:'0xfffffffffffffffffffffffffffffffffffffffe',source:'arc_system_events',interface:'native',aliases:[]};

test('a movement under review is approved with the version that was on screen',async({page})=>{
  let decision={category:'collection',reference:'FTR-7',counterpartyId:null,status:'review',version:4,updatedAt:CAPTURED_AT};
  const state=()=>({scan:{wallet,movements:[movement],fees:[],unmappedAliases:[],warnings:[],coverage},decisions:{[id]:decision},exportBatches:[],loadedRanges:[coverage]});
  const {unexpected,calls}=await mockApi(page,{
    '/auth/status':MEMBER,
    '/finance/operations/organizations':[{id:'org-1',name:'Deneme İşletmesi',kind:'business',role:'owner'}],
    [`${root}/wallets`]:[{id:'wallet-1',address:wallet,label:'Kasa',registrationSource:'verified_wallet'}],
    [`${root}/counterparties`]:[],
    [`/arc/wallets/${wallet}`]:{address:wallet,balance:null,tokens:[],fetchedAt:CAPTURED_AT},
    [`${books}/movements`]:state,
    [`PUT ${books}/movements/${encodeURIComponent(id)}`]:(call:Call)=>decision={...decision,...(call.body as object),version:5},
  });
  await openAs(page,'/finance');
  await page.getByRole('button',{name:/FTR-7|0x4444/}).first().click();
  await page.getByRole('button',{name:'Kaydı onayla'}).click();
  await expect(page.locator('tbody tr').first()).toContainText('Onaylandı');
  const sent=calls.filter(call=>call.method==='PUT');
  expect(sent).toHaveLength(1);
  expect(sent[0].body).toMatchObject({status:'approved',expectedVersion:4,category:'collection',reference:'FTR-7'});
  expect(unexpected).toEqual([]);
});
