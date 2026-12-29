import {expect,test} from 'bun:test';
import {HOUSE,type CityBuilding,type CityChange,type CityEvent,type CityOwn} from '../src/city/contract';
import {markOwn} from '../src/city/traffic';
import {awayLine,cardOf,changeRows,grownLine,houseLine,nameOf,ownLabel,period,place,sentence,signOf,words} from '../src/city/words';
import {FIXED} from './cityNames';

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

test('two routers of one project are told apart, and a contract name carries its warning everywhere',()=>{
  const named=(slot:number)=>{const {address,name,source}=FIXED[slot];return {slot,address,name,source,level:'verified',count:3} as CityBuilding;},contract:CityBuilding={slot:12,address:'0xc1',name:'FundsManagement',level:'contract',source:null,count:3},counted={from:Date.UTC(2026,11,27)/1000,to:Date.UTC(2026,11,28)/1000};
  expect([nameOf(named(5),'tr'),nameOf(named(6),'tr'),nameOf(named(6),'en')]).toEqual(['Uniswap','Uniswap (önceki yönlendirici)','Uniswap (earlier router)']);
  expect(place({to:FIXED[6].address,at:0},[named(6)],'en','UTC')).toBe('Uniswap (earlier router), 00:00:00');
  expect(signOf(named(6),'en')).toEqual({name:'Uniswap (earlier router)',note:null});expect(signOf(contract,'tr')).toEqual({name:'FundsManagement',note:'Kontratın adı. Projesi doğrulanmadı.'});expect(signOf({...contract,name:null,level:'address'},'tr')).toBeNull();
  expect(cardOf(contract,counted,'en')).toEqual({name:'FundsManagement',lines:['3 transactions, December 27, 2026','Contract name. Project not verified.']});expect(cardOf(named(2),counted,'en').lines).toEqual(['3 transactions, December 27, 2026']);
});

test('what changed is told in three short rows, and the roofs carry the same marks',()=>{
  const day=Date.UTC(2026,11,29)/1000,one:CityBuilding={slot:10,address:'0x03a13352ef67977d1601ec1276e9bc27c0ee7b75',name:null,level:'address',source:null,count:34_701},two:CityBuilding={slot:11,address:'0xc1',name:'FundsManagement',level:'contract',source:null,count:665};
  const changed:CityChange={day,fresh:{slot:11,was:42},grown:{slot:10,was:16_412},paid:{hash:BASE.hash,at:day+8*3600+38*60+45,coin:'USDC',units:26_578_028_000_000}},list=[one,two];
  expect(changeRows(changed,list,'tr')).toEqual([
    {slot:11,title:'Yeni bina: FundsManagement',text:'665 işlem, önceki gün 42. Kontratın adı. Projesi doğrulanmadı.'},
    {slot:10,title:'En çok büyüyen: 0x03a1…7b75',text:'34.701 işlem, önceki gün 16.412'},
    {hash:BASE.hash,title:'En büyük transfer: 26.578.028 USDC',text:'29 Aralık 2026, 08.38 UTC'}]);
  expect(changeRows(changed,list,'en').map(row=>[row.title,row.text])).toEqual([
    ['New building: FundsManagement','665 transactions, 42 the day before. Contract name. Project not verified.'],['Grew the most: 0x03a1…7b75','34,701 transactions, 16,412 the day before'],['Largest transfer: 26,578,028 USDC','December 29, 2026, 08:38 UTC']]);
  // An unknown count is left out, and so is a building that is not in the list.
  expect(changeRows({...changed,fresh:{slot:11,was:null},grown:{slot:4,was:1},paid:null},list,'tr')).toEqual([{slot:11,title:'Yeni bina: FundsManagement',text:'665 işlem. Kontratın adı. Projesi doğrulanmadı.'}]);
  expect(signOf(one,'tr',changed)).toEqual({name:'0x03a1…7b75',note:'+%111'});expect(signOf(one,'en',changed)!.note).toBe('+111%');expect(signOf(one,'tr',null)).toBeNull();
  expect(signOf(two,'tr',changed)).toEqual({name:'FundsManagement',note:'Yeni bina. Kontratın adı. Projesi doğrulanmadı.'});
  // From nothing there is no percentage; the building is still marked.
  expect(signOf(one,'tr',{...changed,grown:{slot:10,was:0}})!.note).toBe('En çok büyüyen');
  expect([grownLine(one,changed,'tr'),grownLine(one,changed,'en'),grownLine(two,changed,'tr'),grownLine(one,null,'tr')]).toEqual(['Önceki güne göre 18.289 işlem fazla','18,289 transactions more than the day before',null,null]);
});

test('a followed building says so on its roof, before everything else, and never on its share card',()=>{
  const day=Date.UTC(2026,11,29)/1000,plain:CityBuilding={slot:10,address:'0x03a13352ef67977d1601ec1276e9bc27c0ee7b75',name:null,level:'address',source:null,count:200},contract:CityBuilding={slot:11,address:'0xc1',name:'FundsManagement',level:'contract',source:null,count:665},changed:CityChange={day,fresh:{slot:11,was:42},grown:{slot:10,was:100},paid:null};
  // An address without a name gets its sign because it is followed.
  expect([signOf(plain,'tr',null,true),signOf(plain,'en',null,true),signOf(plain,'tr',null,false)]).toEqual([{name:'0x03a1…7b75',note:'Takip ediyorsun'},{name:'0x03a1…7b75',note:'You follow this building'},null]);
  expect(signOf(plain,'tr',changed,true)!.note).toBe('Takip ediyorsun, +%100');expect(signOf(contract,'tr',null,true)!.note).toBe('Takip ediyorsun. Kontratın adı. Projesi doğrulanmadı.');
  const card=JSON.stringify([cardOf(plain,{from:day-86400,to:day},'tr'),cardOf(contract,{from:day-86400,to:day},'en')]);for(const language of ['tr','en'] as const)expect(card).not.toContain(words(language).mine);
});
test('followed addresses without a building are counted, one or many',()=>{
  expect([awayLine(0,'tr'),awayLine(1,'tr'),awayLine(2,'tr')]).toEqual([null,'Takip ettiğin 1 adresin şehirde binası yok. Terminal’de gör','Takip ettiğin 2 adresin şehirde binası yok. Terminal’de gör']);
  expect([awayLine(0,'en'),awayLine(1,'en'),awayLine(2,'en')]).toEqual([null,'1 address you follow has no building here. See it in the Terminal','2 addresses you follow have no building here. See them in the Terminal']);
});

const FAR=`0x${'c3'.repeat(20)}`,own=(event:Partial<CityEvent>,part:Partial<CityOwn>)=>markOwn({...BASE,...event},{hash:BASE.hash,way:'act',coin:null,units:0,other:null,...part});
const told=(event:CityEvent)=>(['tr','en'] as const).map(language=>[sentence(event,language),place(event,FIXED.map(b=>({...b,count:null})),language,'UTC'),ownLabel(event,language)]);
test('an own payment is told to its reader, with the other side',()=>{
  expect(told(own({say:'moved',coin:'USDC',units:9_000_000_000},{way:'in',coin:'USDC',units:250_000_000,other:FAR}))).toEqual([['Sana 250 USDC geldi','Gönderen 0xc3c3…c3c3, 14.32.05','Sana 250 USDC'],['You received 250 USDC','From 0xc3c3…c3c3, 14:32:05','To you: 250 USDC']]);
  expect(told(own({say:'sent',coin:'EURC',units:5_000_000},{way:'out',coin:'EURC',units:5_000_000,other:FAR}))).toEqual([['Cüzdanından 5 EURC çıktı','Alan 0xc3c3…c3c3, 14.32.05','Senden 5 EURC'],['5 EURC left your wallet','To 0xc3c3…c3c3, 14:32:05','From you: 5 EURC']]);
  expect(told(own({say:'in',coin:'USDC',units:50_000_000},{way:'in',coin:'USDC',units:50_000_000}))[0]).toEqual(['Sana 50 USDC geldi','Circle Gateway, 14.32.05','Sana 50 USDC']);
});
test('anything else that the reader did keeps its sentence and says whose it is',()=>{
  expect(told(own({say:'swap',coin:'USDC',units:9_000_000},{}))).toEqual([['Bir takas yapıldı','Senin işlemin, Circle Gateway, 14.32.05',null],['A swap went through','Your transaction, Circle Gateway, 14:32:05',null]]);
  expect(told(own({say:'failed'},{}))[0]).toEqual(['Bu işlem başarısız oldu','Senin işlemin, Circle Gateway, 14.32.05',null]);
  const plain={...BASE};expect(markOwn(plain,undefined)).toBe(plain);
});
test('the house is named in both languages and tells the time that was really counted',()=>{
  const sign={slot:HOUSE,address:'',name:null,level:'address',source:null,count:null} as const;expect([signOf(sign,'tr'),signOf(sign,'en')]).toEqual([{name:'Evin',note:null},{name:'Your house',note:null}]);
  const line=(count:number|null,seconds:number)=>(['tr','en'] as const).map(language=>houseLine({count,counted:{from:1000,to:1000+seconds}},language));
  expect(line(3,86_395)).toEqual(['Son 24 saatte 3 işlem','3 transactions in the last 24 hours']);expect(line(1,86_400)[1]).toBe('1 transaction in the last 24 hours');expect(line(0,86_400)[0]).toBe('Son 24 saatte 0 işlem');
  expect(line(1200,5*3600+1800)).toEqual(['Son 5 saatte 1.200 işlem','1,200 transactions in the last 5 hours']);expect(line(2,3700)[1]).toBe('2 transactions in the last hour');expect(line(2,600)).toEqual(['Son 10 dakikada 2 işlem','2 transactions in the last 10 minutes']);expect(line(2,20)).toEqual(['Son dakikada 2 işlem','2 transactions in the last minute']);
  expect(line(null,86_400)).toEqual([null,null]);expect(houseLine({count:3,counted:null},'tr')).toBeNull();
});
