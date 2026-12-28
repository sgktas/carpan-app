import {expect,test} from 'bun:test';
import type {CityBuilding,CityEvent} from '../src/city/contract';
import {period,place,sentence,words} from '../src/city/words';

const BASE:CityEvent={hash:`0x${'a'.repeat(64)}`,block:1,at:Date.UTC(2026,11,28,14,32,5)/1000,say:'app',coin:null,units:0,to:'0x77777777dcc4d5a8b6e418fd04d8997ef11000ee'};
const say=(event:Partial<CityEvent>)=>[sentence({...BASE,...event},'tr'),sentence({...BASE,...event},'en')];

test('every sentence is the approved one, in both languages',()=>{
  expect(say({say:'moved',coin:'USDC',units:1_729_000_000})).toEqual(['1.729 USDC taşındı','1,729 USDC moved']);
  expect(say({say:'sent',coin:'USDC',units:250_000_000})).toEqual(['250 USDC gönderildi','250 USDC sent']);
  expect(say({say:'in',coin:'USDC',units:50_000_000_000})).toEqual(["50.000 USDC Arc'a geldi",'50,000 USDC arrived on Arc']);
  expect(say({say:'out',coin:'EURC',units:50_000_000_000})).toEqual(["50.000 EURC Arc'tan ayrıldı",'50,000 EURC left Arc']);
  expect(say({say:'bridge'})).toEqual(['Bir köprü işlemi yapıldı','A bridge transaction went through']);
  expect(say({say:'swap'})).toEqual(['Bir takas yapıldı','A swap went through']);
  expect(say({say:'approve'})).toEqual(['Harcama izni verildi','Spending permission granted']);
  expect(say({say:'pool'})).toEqual(['Bir havuza para kondu ya da çekildi','Funds moved in or out of a pool']);
  expect(say({say:'app'})).toEqual(['Bir uygulama kullanıldı','An app was used']);
  expect(say({say:'create',to:null})).toEqual(['Yeni bir kontrat kuruldu','A new contract was deployed']);
  expect(say({say:'failed',coin:'USDC',units:5_000_000})).toEqual(['Bu işlem başarısız oldu','This transaction failed']);
  expect(say({say:'unread'})).toEqual(['Bu işlemin sonucu okunamadı','The result could not be read']);
});
test('a small amount is never written as zero',()=>{
  expect(say({say:'moved',coin:'USDC',units:1})).toEqual(['0,000001 USDC taşındı','0.000001 USDC moved']);
  expect(say({say:'moved',coin:'USDC',units:1_500_000})[0]).toBe('1,5 USDC taşındı');expect(say({say:'moved',coin:'EURC',units:12_345})[0]).toBe('0,01 EURC taşındı');
});
test('the small line names the place and the time',()=>{
  const buildings:CityBuilding[]=[{slot:2,address:BASE.to!.toUpperCase().replace('0X','0x'),name:'Circle Gateway',level:'verified',source:null,count:1}];
  expect([place(BASE,buildings,'tr','UTC'),place(BASE,buildings,'en','UTC')]).toEqual(['Circle Gateway, 14.32.05','Circle Gateway, 14:32:05']);
  expect(place(BASE,[],'en','UTC')).toBe('0x7777…00ee, 14:32:05');expect(place({...BASE,to:null},[],'tr','UTC')).toBe('14.32.05');
  // Without a zone it is the visitor's own.
  expect(place(BASE,[],'en')).toBe(place(BASE,[],'en',Intl.DateTimeFormat().resolvedOptions().timeZone));expect(place(BASE,[],'tr','Asia/Tokyo')).toBe('0x7777…00ee, 23.32.05');
});
test('the covered time is a day, or the part of a day that was counted',()=>{
  const at=(day:number,h=0,m=0,s=0)=>Date.UTC(2026,11,day,h,m,s)/1000;
  expect([period({from:at(27),to:at(28)},'tr'),period({from:at(27),to:at(28)},'en')]).toEqual(['27 Aralık 2026','December 27, 2026']);
  // A record that was opened a minute after midnight still covers the day.
  expect(period({from:at(27,0,0,58),to:at(28)},'tr')).toBe('27 Aralık 2026');
  expect([period({from:at(28,9,6,30),to:at(28,14,49)},'tr'),period({from:at(28,9,6,30),to:at(28,14,49)},'en')]).toEqual(['28 Aralık 2026, 09.06–14.49 UTC','December 28, 2026, 09:06–14:49 UTC']);
  expect(period({from:at(27,18,10),to:at(28,2)},'tr')).toBe('27 Aralık 2026, 18.10 – 28 Aralık 2026, 02.00 UTC');expect(period({from:at(27,4),to:at(28)},'tr')).toBe('27 Aralık 2026, 04.00–24.00 UTC');
  expect(period(null,'tr')).toBe('');
});
test('both languages have every word',()=>{const tr=words('tr'),en=words('en');expect(Object.keys(tr).sort()).toEqual(Object.keys(en).sort());for(const list of [tr,en])for(const value of Object.values(list))expect(value.length).toBeGreaterThan(0);});
