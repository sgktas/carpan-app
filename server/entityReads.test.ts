import {expect,test} from 'bun:test';
import {isStored,joinPages,readAll} from '../src/components/terminal/entity/reads';
import type {ExplorerResult,ExplorerRow} from '../src/chain-explorer';
import {normalizeExplorerPayload} from './chainExplorer';

const row=(id:string)=>({id}) as ExplorerRow,page=(ids:string[],nextCursor:string|null,extra:Partial<ExplorerResult>={})=>({items:ids.map(row),nextCursor,fetchedAt:'2026-12-23T10:00:00Z',...extra}) as ExplorerResult;

test('an older page is added below, a row that comes twice is shown once',()=>{
  const joined=joinPages(page(['a','b'],'x',{methods:{'0x1':'one'}}),page(['b','c'],null,{methods:{'0x2':'two'},fetchedAt:'2026-12-23T11:00:00Z'}));
  expect(joined.items.map(item=>item.id)).toEqual(['a','b','c']);expect(joined.nextCursor).toBeNull();
  expect(joined.methods).toEqual({'0x1':'one','0x2':'two'});
  // The list is only as fresh as its oldest part.
  expect(joined.fetchedAt).toBe('2026-12-23T10:00:00Z');
});
test('a list is read to its end, or says that it was not',async()=>{
  const asked:(string|undefined)[]=[],load=async(_:string,query:{cursor?:string})=>{asked.push(query.cursor);return page([`r${asked.length}`],asked.length<3?`c${asked.length}`:null);};
  expect(await readAll({kind:'txTransfers'},5,load)).toMatchObject({whole:true,items:[{id:'r1'},{id:'r2'},{id:'r3'}]});expect(asked).toEqual([undefined,'c1','c2']);
  asked.length=0;expect(await readAll({kind:'txTransfers'},2,load)).toMatchObject({whole:false,items:[{id:'r1'},{id:'r2'}]});
});
test('an answer from storage is recognised',()=>{expect(isStored('Blockscout PRO · Arc Mainnet · kayıtlı veri (kaynak hatası)')).toBe(true);expect(isStored('Blockscout PRO · Arc Mainnet')).toBe(false);expect(isStored(undefined)).toBe(false);});
test('one stored part makes the whole list stored, and skipped rows add up',()=>{
  const stored='Blockscout PRO · Arc Mainnet · kayıtlı veri (kaynak hatası)',fresh='Blockscout PRO · Arc Mainnet';
  expect(joinPages(page(['a'],'x',{source:stored}),page(['b'],null,{source:fresh})).source).toBe(stored);
  expect(joinPages(page(['a'],'x',{source:fresh}),page(['b'],null,{source:stored})).source).toBe(stored);
  const list=(id:string,skipped:number)=>({items:[{id}],nextCursor:null,fetchedAt:'2026-12-23T10:00:00Z',skipped});
  expect(joinPages(list('a',2),list('b',1)).skipped).toBe(3);
});
test('one address may have several balance changes in a transaction, and a holder has one place in the list',()=>{
  const address=(index:number)=>({hash:`0x${String(index).padStart(40,'0')}`}),token=(index:number)=>({address_hash:`0x${String(900+index).padStart(40,'0')}`,symbol:`T${index}`,decimals:'6'});
  const read=(kind:'txState'|'holders'|'nftHolders',items:unknown[])=>page([],null,{items:normalizeExplorerPayload({items},'5042',{kind}).items});
  const coins=Array.from({length:50},(_,index)=>({type:'coin',address:address(index),balance_after:'1'})),tokens=Array.from({length:50},(_,index)=>({type:'token',address:address(index),token:token(0),balance_after:'1'}));
  expect(joinPages(read('txState',coins),read('txState',tokens)).items).toHaveLength(100);
  const own=Array.from({length:60},(_,index)=>({type:'token',address:address(1),token:token(index),balance_after:'1'}));
  expect(joinPages(read('txState',own.slice(0,50)),read('txState',own.slice(50))).items).toHaveLength(60);
  // The order moves between two reads: the holder that slipped to the next page is not a second one.
  const holders=Array.from({length:4},(_,index)=>({address:address(index),value:String(9-index)}));
  expect(joinPages(read('holders',holders.slice(0,2)),read('holders',[holders[1],holders[2],holders[3]])).items).toHaveLength(4);
  const several=[{address:address(1),token_id:'1',value:'1'},{address:address(1),token_id:'2',value:'1'}];expect(joinPages(read('nftHolders',several.slice(0,1)),read('nftHolders',several.slice(1))).items).toHaveLength(2);
});
test('assets and collections have no hash of their own, and their second page is still added',()=>{
  for(const kind of ['balances','nftCollections'] as const){
    const items=(from:number)=>Array.from({length:50},(_,index)=>({token:{address_hash:`0x${String(from+index).padStart(40,'0')}`,symbol:`T${from+index}`,decimals:'6'},value:'1',amount:'1'}));
    const read=(from:number)=>page([],null,{items:normalizeExplorerPayload({items:items(from)},'5042',{kind}).items});
    expect(joinPages(read(0),read(50)).items).toHaveLength(100);
  }
  // Part of an asset was sent between two reads, so it slipped to the next page: it is still one asset.
  const asset=(index:number,value:string)=>({token:{address_hash:`0x${String(index).padStart(40,'0')}`,symbol:`T${index}`,decimals:'6'},value}),part=(items:unknown[])=>page([],null,{items:normalizeExplorerPayload({items},'5042',{kind:'balances'}).items});
  expect(joinPages(part([asset(0,'900'),asset(1,'800')]),part([asset(1,'650'),asset(2,'600')])).items.map(item=>item.raw)).toEqual(['900','800','600']);
});
