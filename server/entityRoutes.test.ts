import {expect,test} from 'bun:test';
import {readFileSync,readdirSync} from 'node:fs';
import {addressTransactionRedirect,addressUrl,blockUrl,contractRedirect,explorerRedirect,nftUrl,networkTxUrl,txUrl} from '../src/entity-routes';
import {entryRedirect} from '../src/home-entry';

const HASH='0x'+'ab'.repeat(32),A='0x'+'a1'.repeat(20),T='0x'+'c3'.repeat(20);
const go=(query:string,fragment='')=>explorerRedirect(new URLSearchParams(`view=explorer&${query}`),fragment);

test('every page has one address',()=>{
  expect(txUrl(HASH.toUpperCase().replace('0X','0x'))).toBe(`/arc/tx/${HASH}`);
  expect(txUrl(HASH,{wallet:A,tab:'events'})).toBe(`/arc/tx/${HASH}?wallet=${A}&tab=events`);
  expect(blockUrl(12)).toBe('/arc/blocks/12');expect(blockUrl(HASH,'internals')).toBe(`/arc/blocks/${HASH}?tab=internals`);
  expect(addressUrl(A.replace('a','A'))).toBe(`/arc/addresses/${A}`);
  expect(addressUrl(A,{tab:'transfers',token:T,label:true})).toBe(`/arc/addresses/${A}?tab=transfers&token=${T}&module=labels`);
  expect(nftUrl(T,'7')).toBe(`/arc?view=explorer&chain=5042&token=${T}&tokenId=7&data=nft`);
});

test('an old Arc link opens the page of its most exact subject',()=>{
  expect(go(`chain=5042&hash=${HASH}&data=tx`)).toBe(`/arc/tx/${HASH}`);
  expect(go(`hash=${HASH}&block=5&token=${T}&address=${A}`)).toBe(`/arc/tx/${HASH}?wallet=${A}`);
  expect(go(`block=5&token=${T}&address=${A}&data=block`)).toBe('/arc/blocks/5');
  expect(go(`chain=5042&block=${HASH}&data=blockInternals`)).toBe(`/arc/blocks/${HASH}?tab=internals`);
  // The token is the subject here, not a filter on its own transfers.
  expect(go(`token=${T}&address=${A}&data=token`)).toBe(`/arc/addresses/${T}`);
  expect(go(`chain=5042&address=${A.replace('a','A')}`)).toBe(`/arc/addresses/${A}`);
});

test('the open section, the language and the anchor survive',()=>{
  const tabs:Record<string,string>={txTransfers:'transfers',txInternals:'internals',txLogs:'events',txState:'state',txTrace:'trace'};
  for(const [data,tab] of Object.entries(tabs))expect(go(`hash=${HASH}&data=${data}`)).toBe(`/arc/tx/${HASH}?tab=${tab}`);
  for(const [data,tab] of Object.entries({transfers:'transfers',transactions:'transactions',balances:'assets',nfts:'nfts',nftCollections:'nfts',internals:'internals',logs:'events',contract:'code',audits:'code'}))expect(go(`address=${A}&data=${data}`)).toBe(`/arc/addresses/${A}?tab=${tab}`);
  for(const data of ['counters','balanceHistory','balanceByDay','address'])expect(go(`address=${A}&data=${data}`)).toBe(`/arc/addresses/${A}`);
  expect(go(`token=${T}&data=holders&lang=en`,'#main')).toBe(`/arc/addresses/${T}?tab=holders&lang=en#main`);
  expect(go(`token=${T}&data=tokenInstances`)).toBe(`/arc/addresses/${T}?tab=instances`);
  expect(go(`address=${A}&data=transfers&type=ERC-721`)).toBe(`/arc/addresses/${A}?tab=nfts`);
});

test('what only the old screen shows stays there',()=>{
  for(const query of [`chain=8453&hash=${HASH}`,`chain=42161&address=${A}`,`chain=1&block=5`,`token=${T}&tokenId=0&data=nft`,`token=${T}&data=nftHolders`,'data=blocks&lang=en','data=transactions','q=usdc&data=search',`q=usdc&address=${A}`,
    'hash=0x12','address=0x12','block=-1','block=01',`chain=&hash=zz&address=${A}`,''])expect(go(query)).toBeNull();
  for(const view of ['flow','alerts','following'])expect(explorerRedirect(new URLSearchParams(`view=${view}&address=${A}`),'')).toBeNull();
});

test('both doors of the Terminal follow the same rule, after bridge and payment links',()=>{
  expect(entryRedirect(`?view=explorer&chain=5042&hash=${HASH}&data=tx`,'#x',false)).toBe(`/arc/tx/${HASH}#x`);
  expect(entryRedirect(`?view=explorer&to=${A}&amount=1&address=${A}`,'',false)).toBe(`/arc/tools?view=explorer&to=${A}&amount=1&address=${A}`);
});

test('contract links and transactions opened on an address page move over',()=>{
  expect(contractRedirect(A.replace('a','A'),'?token=x&lang=en','#y')).toBe(`/arc/addresses/${A}?token=x&lang=en#y`);
  expect(addressTransactionRedirect(A,`?token=${T}&tx=${HASH}&lang=en`,'#e')).toBe(`/arc/tx/${HASH}?wallet=${A}&lang=en#e`);
  expect(addressTransactionRedirect(A,'?tx=0x12','')).toBeNull();expect(addressTransactionRedirect(A,'','')).toBeNull();
});

test('a transaction on another network keeps the explorer, one on Arc has its page',()=>{
  expect(networkTxUrl('5042',HASH,A)).toBe(`/arc/tx/${HASH}?wallet=${A}`);
  expect(networkTxUrl('8453',HASH,A)).toBe(`/arc?view=explorer&chain=8453&hash=${HASH}&address=${A}&data=tx`);
  expect(networkTxUrl('8453',HASH)).toBe(`/arc?view=explorer&chain=8453&hash=${HASH}&data=tx`);
});

test('no screen writes an old address for an Arc transaction or block',()=>{
  const root=new URL('../src/',import.meta.url),files=(readdirSync(root,{recursive:true}) as string[]).filter(name=>/\.tsx?$/.test(name)&&!name.endsWith('entity-routes.ts'));
  const old=files.filter(name=>/view=explorer&(chain=5042&|data=tx&)[^`']*(hash|block)=|\/arc\/addresses\/[^`']*[?&]tx=/.test(readFileSync(new URL(name.replaceAll('\\','/'),root),'utf8')));
  expect(old).toEqual([]);
});

test('no screen writes the old contract address, only the route that forwards it and our own API do',()=>{
  const root=new URL('../src/',import.meta.url),files=(readdirSync(root,{recursive:true}) as string[]).map(name=>name.replaceAll('\\','/')).filter(name=>/\.tsx?$/.test(name));
  expect(files.filter(name=>readFileSync(new URL(name,root),'utf8').includes('/arc/contracts/')).sort()).toEqual(['App.tsx','api.ts']);
});
