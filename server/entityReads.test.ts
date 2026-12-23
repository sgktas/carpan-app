import {expect,test} from 'bun:test';
import {isStored,joinPages,readAll} from '../src/components/terminal/entity/reads';
import type {ExplorerResult,ExplorerRow} from '../src/chain-explorer';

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
