import {expect,test} from 'bun:test';
import {HOUSE,type CityBuilding} from '../src/city/contract';
import {addressIn,cityPath,guestOf,placeFor} from '../src/city/guest';

const USDC='0x3600000000000000000000000000000000000000',X='0x'+'a207'.repeat(10),Y='0x'+'b318'.repeat(10),MINE='0x'+'c4'.repeat(20);
const list:CityBuilding[]=[{slot:0,address:USDC,name:'USDC',level:'verified',source:null,count:9},{slot:3,address:'0x'+'D5'.repeat(20),name:null,level:'address',source:null,count:4}];

test('an address that already stands in the city gets no second building',()=>{
  expect(placeFor(USDC,list,null)).toEqual({slot:0});expect(placeFor(MINE,list,MINE)).toEqual({slot:HOUSE});expect(placeFor(X,list,MINE)).toEqual({guest:X});
  // Capital letters are the same address, on either side.
  expect(placeFor('0x'+'d5'.repeat(20),list,null)).toEqual({slot:3});expect(placeFor(MINE,list,MINE.replace('c4','C4'))).toEqual({slot:HOUSE});expect(placeFor(X.toUpperCase().replace('0X','0x'),list,null)).toEqual({guest:X});
});
test('the searched address comes first, then the newest followed one without a place',()=>{
  expect(guestOf(X,[Y],list,null)).toBe(X);expect(guestOf(null,[USDC,Y,X],list,null)).toBe(Y);
  expect(guestOf(USDC,[Y],list,null)).toBe(Y);expect(guestOf(null,[USDC,MINE],list,MINE)).toBeNull();expect(guestOf(null,[],list,null)).toBeNull();
});
test('only a whole address is read from the page address',()=>{
  expect(addressIn(`?lang=tr&building=${X.toUpperCase().replace('0X','0x')}`)).toBe(X);for(const bad of ['','?building=','?building=0x12','?building=javascript:1',`?building=${X}0`,`?address=${X}`])expect(addressIn(bad)).toBeNull();
});
test('the page address names the building and keeps the language of the link',()=>{
  expect([cityPath('',X),cityPath('',null),cityPath(`?lang=tr&building=${X}`,Y),cityPath(`?lang=tr&building=${X}&other=1`,null)]).toEqual([`/city?building=${X}`,'/city',`/city?lang=tr&building=${Y}`,'/city?lang=tr']);
});
