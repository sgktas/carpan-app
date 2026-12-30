import {GUEST,HOUSE,type CityAway,type CityBuilding,type CityChange,type CityEvent,type CityHome,type CitySum,type Counted} from './contract';
import type {CityLanguage} from './language';

const en={
  name:'Carpan City',
  title:'Carpan City — The Arc network, live as a city',
  tagline:'The Arc network, live as a city',
  home:'Carpan — Arc Finance, Terminal & Ecosystem',
  ask:'What is happening on Arc right now?',
  about:'Every vehicle in this city is a real transaction. Search transactions, addresses and contracts in the Terminal and open their details. No account needed to look.',
  enter:'Open the Terminal',explore:'Explore the city',signIn:'Sign in',account:'Account',finance:'Finance',bridge:'Bridge',
  searchBox:'Address or transaction',search:'Search',searching:'Searching…',searchHelp:'Type the whole address or transaction hash (it starts with 0x). You can also search by building name.',
  every:'Every vehicle is a real Arc transaction',
  independent:'An independent project by Carpan. Not an official Arc or Circle product.',
  live:'Live, about {n} seconds behind',late:'Latest data:',none:'No live data right now.',replay:'Playing a recording from {day}.',
  car:'Everything else',van:'100+ USDC or EURC',truck:'10,000+ USDC or EURC',failed:'Failed',train:'Money from the bridge',
  carShort:'Other',vanShort:'100+',truckShort:'10,000+',failedShort:'Failed',trainShort:'Bridge',minute:'last 60 seconds',
  buildings:'Buildings',time:'Time of day',day:'Day',night:'Night',latest:'Latest transactions',
  follow:'You are following this vehicle.',open:'Open in Terminal',back:'Back to the city',source:'Source of the name',
  verified:'The name is written in an official source.',contract:'Contract name. Project not verified.',address:'The owner of this building is unknown.',transactions:'transactions',one:'transaction',counts:'Transactions',earlier:'earlier router',
  changes:'What changed since yesterday',fresh:'New building',grown:'Grew the most',paid:'Largest transfer',before:'{n} the day before',more:'{n} transactions more than the day before',compared:'{day} (UTC), compared with the day before.',
  found:'This building is here because you searched for it. Follow it and it stays here every time you come back.',unread:'The details of this address could not be read right now.',followIt:'Follow',followFull:'Your list is full. Remove one in the Terminal to follow this building.',followFailed:'This could not be followed. Try again shortly.',
  mine:'You follow this building',mineList:'You follow',away:'{n} addresses you follow have no building here. See them in the Terminal',awayOne:'{n} address you follow has no building here. See it in the Terminal',
  house:'Your house',houseOnly:'Only you can see this house.',invite:'Get a house in the city',inviteText:'Link your wallet to your account and your house appears on the coast road. Only you will see it.',link:'Link your wallet',yours:'Your transaction',sender:'From',receiver:'To',recordStart:'The record does not go back further.',
  share:'Share card',save:'Download the picture',close:'Close',models:'3D models, modified:',cars:'cars',vans:'vans',trees:'trees',
};
export type CityWords=Record<keyof typeof en,string>;
const tr:CityWords={
  name:'Carpan City',
  title:'Carpan City — Arc ağı, canlı bir şehir olarak',
  tagline:'Arc ağı, canlı bir şehir olarak',
  home:'Carpan — Arc Finance, Terminal & Ecosystem',
  ask:'Arc ağında şu\u00a0an ne\u00a0oluyor?',
  about:'Bu şehirdeki her araç gerçek bir işlem. Terminal’de işlemleri, adresleri ve kontratları arayıp ayrıntısına bakabilirsin. Bakmak için üyelik gerekmez.',
  enter:'Terminal’i aç',explore:'Şehirde gez',signIn:'Giriş yap',account:'Hesabım',finance:'Finans',bridge:'Köprü',
  searchBox:'Adres, kontrat veya işlem ara',search:'Ara',searching:'Aranıyor…',searchHelp:'Adresin ya da işlemin tamamını yaz (0x ile başlar). Bina adıyla da arayabilirsin.',
  every:'Her araç gerçek bir Arc işlemi',
  independent:"Çarpan'ın bağımsız projesidir. Arc ya da Circle'ın resmi ürünü değildir.",
  live:'Canlı, yaklaşık {n} saniye geriden',late:'Son veri:',none:'Canlı veri şu anda yok.',replay:'{day} kaydı oynuyor.',
  car:'Diğer işlemler',van:'100+ USDC ya da EURC',truck:'10.000+ USDC ya da EURC',failed:'Başarısız',train:'Köprüden gelen para',
  carShort:'Diğer',vanShort:'100+',truckShort:'10.000+',failedShort:'Başarısız',trainShort:'Köprü',minute:'son 60 saniye',
  buildings:'Binalar',time:'Günün saati',day:'Gündüz',night:'Gece',latest:'Son işlemler',
  follow:'Bu aracı izliyorsun.',open:"Terminal'de aç",back:'Şehre dön',source:'Adın kaynağı',
  verified:'Bu ad resmi kaynakta yazıyor.',contract:'Kontratın adı. Projesi doğrulanmadı.',address:'Bu binanın sahibi bilinmiyor.',transactions:'işlem',one:'işlem',counts:'İşlem sayısı',earlier:'önceki yönlendirici',
  changes:'Dünden beri ne değişti',fresh:'Yeni bina',grown:'En çok büyüyen',paid:'En büyük transfer',before:'önceki gün {n}',more:'Önceki güne göre {n} işlem fazla',compared:'{day} (UTC), bir önceki günle karşılaştırıldı.',
  found:'Bu bina, aradığın için burada. Takip edersen her gelişinde burada durur.',unread:'Bu adresin bilgisi şu an alınamadı.',followIt:'Takip et',followFull:"Takip listen dolu. Yeni bir bina için Terminal'den birini çıkar.",followFailed:'Takip edilemedi. Biraz sonra yeniden dene.',
  mine:'Takip ediyorsun',mineList:'Takip ettiklerin',away:'Takip ettiğin {n} adresin şehirde binası yok. Terminal’de gör',awayOne:'Takip ettiğin {n} adresin şehirde binası yok. Terminal’de gör',
  house:'Evin',houseOnly:'Bu evi yalnız sen görüyorsun.',invite:'Şehirde senin de evin olsun',inviteText:'Cüzdanını hesabına bağla, evin sahil yolunda belirsin. Evini yalnız sen görürsün.',link:'Cüzdanını bağla',yours:'Senin işlemin',sender:'Gönderen',receiver:'Alan',recordStart:'Kayıtta daha eskisi yok.',
  share:'Paylaşım kartı',save:'Resmi indir',close:'Kapat',models:'3B modeller, değiştirildi:',cars:'araba',vans:'minibüs',trees:'ağaç',
};
export const words=(language:CityLanguage):CityWords=>language==='tr'?tr:en;

const locale=(language:CityLanguage)=>language==='tr'?'tr-TR':'en-US';
export const number=(value:number,language:CityLanguage,digits=0)=>value.toLocaleString(locale(language),{maximumFractionDigits:digits});
/** An amount in USDC or EURC; null when there is none to tell. */
export function amount(event:Pick<CityEvent,'say'|'coin'|'units'>,language:CityLanguage):string|null{
  if(!event.coin||event.units<=0||event.say==='failed'||event.say==='unread')return null;
  const value=event.units/1e6;return `${number(value,language,value>=1000?0:value<.01?6:2)} ${event.coin}`;
}
export function sentence(event:CityEvent,language:CityLanguage):string{
  const turkish=language==='tr',sum=amount(event,language);
  if(event.own&&event.own.way!=='act'&&sum)return event.own.way==='in'?turkish?`Sana ${sum} geldi`:`You received ${sum}`:turkish?`Cüzdanından ${sum} çıktı`:`${sum} left your wallet`;
  switch(event.say){
    case 'failed':return turkish?'Bu işlem başarısız oldu':'This transaction failed';
    case 'unread':return turkish?'Bu işlemin sonucu okunamadı':'The result could not be read';
    case 'create':return turkish?'Yeni bir kontrat kuruldu':'A new contract was deployed';
    case 'swap':return turkish?'Bir takas yapıldı':'A swap went through';
    case 'approve':return turkish?'Harcama izni verildi':'Spending permission granted';
    case 'pool':return turkish?'Bir havuza para kondu ya da çekildi':'Funds moved in or out of a pool';
    case 'in':if(sum)return turkish?`${sum} Arc'a geldi`:`${sum} arrived on Arc`;break;
    case 'out':if(sum)return turkish?`${sum} Arc'tan ayrıldı`:`${sum} left Arc`;break;
    case 'sent':if(sum)return turkish?`${sum} gönderildi`:`${sum} sent`;break;
    case 'moved':if(sum)return turkish?`${sum} taşındı`:`${sum} moved`;break;
  }
  if(event.say==='in'||event.say==='out'||event.say==='bridge')return turkish?'Bir köprü işlemi yapıldı':'A bridge transaction went through';
  return turkish?'Bir uygulama kullanıldı':'An app was used';
}

/** What rides above the reader's own payment; null when no money came or left. */
export function ownLabel(event:CityEvent,language:CityLanguage):string|null{
  const sum=amount(event,language);if(!sum||!event.own||event.own.way==='act')return null;const turkish=language==='tr';return event.own.way==='in'?turkish?`Sana ${sum}`:`To you: ${sum}`:turkish?`Senden ${sum}`:`From you: ${sum}`;
}

export const short=(address:string)=>`${address.slice(0,6)}…${address.slice(-4)}`;
/** Uniswap has two routers in the city; the older one says so. */
const EARLIER='0x4fca4a51ab4f23a7447b3284fbd7d73289a89fb1';
export const nameOf=(building:CityBuilding,language:CityLanguage)=>building.name===null?short(building.address):building.address===EARLIER?`${building.name} (${words(language).earlier})`:building.name;
/** What a building's roof says about the last day; null when nothing stands out. */
function markOf({slot,count}:CityBuilding,changed:CityChange|null|undefined,language:CityLanguage):string|null{
  const w=words(language);if(changed?.fresh?.slot===slot)return w.fresh;if(changed?.grown?.slot!==slot)return null;
  const {was}=changed.grown,percent=was?Math.round(((count??0)/was-1)*100):0;return percent<1?w.grown:language==='tr'?`+%${number(percent,language)}`:`+${number(percent,language)}%`;
}
/** What stands on the roof. A name that only the contract gives itself never stands alone. The building that somebody searched for always says who it is. */
export function signOf(building:CityBuilding,language:CityLanguage,changed?:CityChange|null,/** The reader follows it. */mine=false):{name:string;note:string|null}|null{
  if(building.slot===HOUSE)return {name:words(language).house,note:null};
  const mark=[mine?words(language).mine:null,markOf(building,changed,language)].filter(Boolean).join(', ')||null,warning=building.level==='contract'?words(language).contract:null;
  return building.name===null&&!mark&&building.slot!==GUEST?null:{name:nameOf(building,language),note:mark&&warning?`${mark}. ${warning}`:mark??warning};
}
/** Followed addresses that are not among the buildings; null when there is none. */
export const awayLine=(n:number,language:CityLanguage):string|null=>n?words(language)[n===1?'awayOne':'away'].replace('{n}',number(n,language)):null;
const clock=(at:number,language:CityLanguage,zone:string|undefined,seconds:boolean)=>{
  const text=new Date(at*1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',...(seconds?{second:'2-digit'}:{}),timeZone:zone});return language==='tr'?text.replace(/:/g,'.'):text;};
/** The visitor's own time zone unless one is given. */
export const timeOf=(at:number,language:CityLanguage,zone?:string)=>clock(at,language,zone,true);
/** Where and when: "Circle Gateway, 14:32:05". */
export function place(event:Pick<CityEvent,'to'|'at'|'own'>,buildings:readonly CityBuilding[],language:CityLanguage,zone?:string):string{
  const to=event.to?.toLowerCase(),building=to&&buildings.find(item=>item.address.toLowerCase()===to),time=timeOf(event.at,language,zone),w=words(language),{own}=event;
  if(own?.other)return `${own.way==='in'?w.sender:w.receiver} ${short(own.other)}, ${time}`;
  const where=to?`${building?nameOf(building,language):short(to)}, ${time}`:time;return own?.way==='act'?`${w.yours}, ${where}`:where;
}
export const dayOf=(at:number,language:CityLanguage)=>new Date(at*1000).toLocaleDateString(locale(language),{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
/** The day that was counted, or the hours of it. A record may start up to two minutes after midnight and still cover the day. */
export function period(counted:Counted|null,language:CityLanguage):string{
  if(!counted)return '';const {from,to}=counted,DAY=86400,start=Math.floor(from/DAY)*DAY,end=(Math.ceil(to/DAY)-1)*DAY,minute=(at:number)=>clock(at,language,'UTC',false),day=(at:number)=>dayOf(at,language);
  if(start===end&&from-start<=120&&to===start+DAY)return day(from);
  const last=to%DAY===0?(language==='tr'?'24.00':'24:00'):minute(to);
  return start===end?`${day(from)}, ${minute(from)}–${last} UTC`:`${day(from)}, ${minute(from)} – ${day(end)}, ${last} UTC`;
}
/** "12,345 transactions, December 27, 2026"; null before the first count. */
export function countLine(building:CityBuilding,counted:Counted|null,language:CityLanguage):string|null{
  if(building.count===null||!counted)return null;const w=words(language);return `${number(building.count,language)} ${building.count===1?w.one:w.transactions}, ${period(counted,language)}`;
}
export type ChangeRow={title:string;text:string}&({slot:number;hash?:undefined}|{hash:string;slot?:undefined});
/** The new building, the one that grew most and the largest payment of the last whole day. */
export function changeRows(changed:CityChange|null,buildings:readonly CityBuilding[],language:CityLanguage):ChangeRow[]{
  if(!changed)return [];const w=words(language),{fresh,grown,paid}=changed,rows:ChangeRow[]=[];
  for(const [title,item] of [[w.fresh,fresh],[w.grown,grown]] as const){
    const building=item&&buildings.find(one=>one.slot===item.slot);if(!building||building.count===null)continue;
    const told=[`${number(building.count,language)} ${building.count===1?w.one:w.transactions}`,...(item.was===null?[]:[w.before.replace('{n}',number(item.was,language))])].join(', ');
    rows.push({slot:building.slot,title:`${title}: ${nameOf(building,language)}`,text:building.level==='contract'?`${told}. ${w.contract}`:told});
  }
  const sum=paid&&amount({...paid,say:'sent'},language);if(sum)rows.push({hash:paid.hash,title:`${w.paid}: ${sum}`,text:`${dayOf(paid.at,language)}, ${clock(paid.at,language,'UTC',false)} UTC`});
  return rows;
}
/** "18,289 transactions more than the day before", for the building that grew most. */
export const grownLine=({slot,count}:CityBuilding,changed:CityChange|null,language:CityLanguage)=>changed?.grown?.slot===slot&&count!==null?words(language).more.replace('{n}',number(count-changed.grown.was,language)):null;
/** The words of a building's share card. It leaves the page, so it says itself what is not proven. */
export function cardOf(building:CityBuilding,counted:Counted|null,language:CityLanguage):{name:string;lines:string[]}{
  return {name:nameOf(building,language),lines:[countLine(building,counted,language),building.level==='contract'?words(language).contract:null].filter(line=>line!==null)};
}

/** "in the last 24 hours": the time that was really counted, rounded down. */
function within({from,to}:Counted,language:CityLanguage):string{
  const minutes=Math.floor((to-from+10)/60),hours=Math.floor(minutes/60),n=hours||minutes;
  return language==='tr'?`Son ${n>1||hours?`${n} `:''}${hours?'saatte':'dakikada'}`:`in the last ${n>1?`${n} `:''}${hours?'hour':'minute'}${n>1?'s':''}`;
}
/** "3 transactions in the last 24 hours"; null while the record tells nothing. */
export function houseLine({count,counted}:Pick<CityHome,'count'|'counted'>,language:CityLanguage):string|null{
  if(count===null||!counted)return null;const w=words(language),span=within(counted,language),told=`${number(count,language)} ${count===1?w.one:w.transactions}`;
  return language==='tr'?`${span} ${told}`:`${told} ${span}`;
}

/** USDC and EURC stand side by side and are never one number. */
const sumOf=({usdc,eurc}:CitySum,language:CityLanguage)=>([['USDC',usdc],['EURC',eurc]] as const).flatMap(([coin,units])=>amount({say:'sent',coin,units},language)??[]).join(language==='tr'?' ve ':' and ');
export type AwayWords={head:string;sum:string;/** When the reader last looked, or that the record begins later. */when:string;rows:{hash:string;sum:string;text:string}[];more:string|null;out:string|null};
/** What the house tells whoever comes back; null when no payment came. "While you were away" is said only of a time that the record covers whole. */
export function awayWords(away:CityAway|null|undefined,counted:Counted|null,language:CityLanguage,zone?:string):AwayWords|null{
  if(!away?.in.count||!counted)return null;const w=words(language),turkish=language==='tr',{since,newest,out}=away,{count}=away.in,sum=sumOf(away.in,language),more=count-newest.length;
  const date=(at:number)=>new Date(at*1000).toLocaleDateString('en-CA',{timeZone:zone}),today=(at:number)=>date(at)===date(counted.to),time=(at:number)=>clock(at,language,zone,false),said=turkish?`${number(count,language)} ödeme geldi`:`${number(count,language)} ${count===1?'payment':'payments'} came`;
  return {
    head:since===null?turkish?`${within(counted,language)} ${said}`:`${said} ${within(counted,language)}`:turkish?`Sen yokken ${said}`:`${said} while you were away`,
    sum:count===1?sum:turkish?`Toplam ${sum}`:`${sum} in total`,
    when:since===null?w.recordStart:turkish?`Son bakışın ${today(since)?'bugün':'dün'} ${time(since)}`:`You last looked ${today(since)?'today':'yesterday'} at ${time(since)}`,
    rows:newest.map(({hash,coin,units,other,at})=>({hash,sum:amount({say:'sent',coin,units},language)!,text:[...(other?[`${w.sender} ${short(other)}`]:[]),today(at)?time(at):`${turkish?'dün':'yesterday'} ${time(at)}`].join(', ')})),
    more:more>0?(turkish?`${number(more,language)} ödeme daha, Terminal’de gör`:`${number(more,language)} more, see ${more===1?'it':'them'} in the Terminal`):null,
    out:out.count?turkish?`${number(out.count,language)} ödeme de cüzdanından çıktı: ${sumOf(out,language)}`:`${number(out.count,language)} ${out.count===1?'payment':'payments'} left your wallet: ${sumOf(out,language)}`:null,
  };
}
