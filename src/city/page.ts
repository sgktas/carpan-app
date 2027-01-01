import {GUEST,HOUSE,type CityAway,type CityBuilding,type CityEvent,type CityHome} from './contract';
import type {FeedState} from './feed';
import type {CityLanguage} from './language';
import {credits} from './credits';
import {cityPath,type Guest} from './guest';
import {counters,type Counters} from './traffic';
import {awayLine,awayWords,changeRows,countLine,dayOf,grownLine,guestLine,houseLine,nameOf,newsOf,number,period,place,sentence,short,timeOf,words} from './words';

export type Choice={slot:number}|{event:CityEvent}|null;
type Asking='busy'|'followFull'|'followFailed';
type Actions={/** The reader wants to follow the guest. */follow(address:string):void;/** What was typed into the box, as it stands there. */search(text:string):void;/** The reader went on to something else. */calm():void;/** A building was chosen from the list. */visit(slot:number):void;/** The camera goes back to the whole city. */home():void;/** The same because the reader asked for it. */leave():void;/** Shows the picture of a building. */share(building:CityBuilding):void;/** The followed building that the welcome names, or none. */greet(slot:number|null):void;/** The reader went on to it. */open(address:string):void;hour(value:number):void;language(next:CityLanguage):void};
const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T,KINDS=['car','van','truck','failed','train'] as const,NEWEST=10;
const make=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',more:Partial<HTMLElementTagNameMap[K]>={})=>Object.assign(document.createElement(tag),{textContent:text},more);
const link=(text:string,href:string)=>make('a',text,{href,target:'_blank',rel:'noreferrer'});
const txPath=(hash:string)=>`/arc/tx/${hash}`,addressPath=(address:string|null)=>`/arc/addresses/${address}`;
const big=(event:CityEvent)=>event.units>=1e9||['in','out','bridge'].includes(event.say);

/** All words on the page. It works the same with and without the 3D view. */
export function createPage(start:CityLanguage,act:Actions){
  let language=start,state:FeedState|null=null,choice:Choice=null,latest:CityEvent|null=null,newest:CityEvent[]=[],counts:Counters|null=null,told=-Infinity,listed=-Infinity,/** What the keyboard returns to. */from:'list'|'changes'|'away'|'find'|null=null,/** The day whose changes were closed. */closed:number|null=null,/** Addresses in small letters. */followed:ReadonlySet<string>=new Set(),/** Null until it is known whose house it is. */home:CityHome|null=null,/** The building of an address without a place in the list. */guest:Guest|null=null,/** What became of the wish to follow an address. */asking:{address:string;state:Asking|null}|null=null,/** What came to the house before this look, with the time that the record covered then. */away:(CityAway&Pick<CityHome,'counted'>)|null=null,/** The house has told it. */heard=false,/** The words of the caption, as they stand. */written='',/** What stands under the box. */hint:'searchHelp'|'searching'|null=null,member=false;
  const root=document.documentElement,list=$('buildings'),mine=$('mine'),own=$('own'),dialog=$<HTMLDialogElement>('share'),all=$<HTMLButtonElement>('all'),changes=$('changes'),balloon=$<HTMLButtonElement>('away'),greeting=$<HTMLAnchorElement>('back'),news=$<HTMLAnchorElement>('news'),time=$<HTMLInputElement>('time'),find=$<HTMLFormElement>('find'),asked=find.querySelector('input')!,numbers=new Map<string,HTMLElement>(),W=()=>words(language),buildings=():readonly CityBuilding[]=>state?.buildings??[],/** With the guest, for whatever names a building. */standing=():readonly CityBuilding[]=>guest?[...buildings(),{...guest,slot:GUEST}]:buildings(),/** An outage tells nothing about yesterday. */changedNow=()=>state&&state.mode!=='recording'?state.changed:null,awayNow=()=>state?.mode==='recording'?null:awayWords(away,away?.counted??null,language),small=()=>matchMedia('(max-width:759px)').matches;

  /** Whether the card of a building is open. */
  const shows=(slot:number)=>!!choice&&'slot' in choice&&choice.slot===slot;
  const follows=(building:CityBuilding)=>followed.has(building.address.toLowerCase());
  function caption(title:string,rows:(string|HTMLElement|null)[],actions:HTMLElement[]){
    // The house is asked every few seconds; words that stay the same keep the keyboard where it is.
    const next=JSON.stringify([title,...[...rows,...actions].map(item=>item instanceof HTMLElement?item.outerHTML:item)]);if(next===written)return;written=next;
    $('say').textContent=title;$('rows').replaceChildren(...rows.filter(row=>row!==null&&row!=='').map(row=>typeof row==='string'?make('p',row):row!));const held=$('acts').contains(document.activeElement);$('acts').replaceChildren(...actions);if(held)$('caption').focus();
  }
  const back=()=>make('button',W().back,{type:'button',onclick:leave});
  /** The payments that came, one by one, in the place of the usual words about the house. */
  function awayCard({head,sum,when,rows,more,out}:NonNullable<ReturnType<typeof awayWords>>){
    const w=W(),list=make('ol'),address=addressPath(home!.address),last=make('p'),only=make('p',w.houseOnly,{className:'only'});
    list.append(...rows.map(row=>{const item=make('li');item.append(link(row.sum,txPath(row.hash)),' ',make('span',row.text));return item;}));if(more)last.append(link(more,address));
    caption(head,[/[.]$/.test(when)?`${sum}. ${when}`:`${sum}. ${when}.`,list,more?last:null,out&&`${out}.`,only],[link(w.open,address),back()]);
  }
  function write(){
    const w=W(),told=shows(HOUSE)&&home?.address?awayNow():null;root.classList.toggle('held',!!choice);root.classList.toggle('heard',!!told);root.classList.toggle('found',shows(GUEST));if(told)return awayCard(told);
    if(choice&&'slot' in choice){
      const {slot}=choice;if(slot===HOUSE){if(!home?.address)return leave();return caption(w.house,[short(home.address),state?.mode==='recording'?null:houseLine(home,language),w.houseOnly],[link(w.open,addressPath(home.address)),back()]);}
      if(slot===GUEST&&guest){
        const mine=followed.has(guest.address),asked=asking?.address===guest.address?asking.state:null;return caption(nameOf({...guest,slot},language),[mine?make('p',w.mine,{role:'status'}):null,...(guest.unread?[w.unread]:[state?.mode==='recording'?null:guestLine(guest,language),w[guest.level],mine?null:w.found]),mine||!asked||asked==='busy'?null:make('p',w[asked],{role:'alert'})],[...(mine?[]:[make('button',w.followIt,{type:'button',className:'go',disabled:asked==='busy',onclick:()=>act.follow(guest!.address)})]),...(guest.source?[link(w.source,guest.source)]:[]),link(w.open,addressPath(guest.address)),back()]);
      }
      const building=buildings().find(item=>item.slot===slot);if(!building)return leave();
      caption(nameOf(building,language),[follows(building)?w.mine:null,countLine(building,state!.counted,language),grownLine(building,changedNow(),language),w[building.level]],[...(root.classList.contains('moving')?[make('button',w.share,{type:'button',onclick:()=>act.share(building)})]:[]),...(building.source?[link(w.source,building.source)]:[]),link(w.open,addressPath(building.address)),back()]);
    }else if(choice)caption(sentence(choice.event,language),[place(choice.event,standing(),language),w.follow],[link(w.open,txPath(choice.event.hash)),back()]);
    else if(latest)caption(sentence(latest,language),[place(latest,standing(),language)],[]);
    else caption(w.every,[],[]);
  }
  /** A search that still waits must not lead away from what came after it. */
  function calm(){act.calm();writeHint(null);}
  function choose(next:Choice){calm();choice=next;if(next&&'slot' in next&&next.slot===HOUSE){heard=true;writeAway();}write();}
  /** Back to the whole city; the keyboard returns to where it came from. */
  function leave(){
    if(!choice)return;asked.value='';const row='slot' in choice?changes.querySelector<HTMLElement>(`[data-slot="${choice.slot}"]`):null;choose(null);act.leave();
    if(from)(from==='changes'&&row?.getClientRects().length?row:/** On a phone the box would open the keyboard over the city. */from==='find'&&!matchMedia('(pointer:coarse)').matches?asked:all).focus();from=null;
  }
  function visit(slot:number,by:'list'|'changes'|'away'|'find'){unfold(false);if(by!=='find')asked.value='';from=by;choose({slot});act.visit(slot);$('caption').focus();}
  function unfold(open:boolean){list.hidden=!open;all.setAttribute('aria-expanded',String(open));}
  function writeList(){
    // The numbers never stand without the time they cover.
    list.querySelector(':scope>p')!.textContent=state?.counted?`${W().counts}, ${period(state.counted,language)}`:'';
    const sorted=[...buildings()].sort((a,b)=>(b.count??0)-(a.count??0)||a.slot-b.slot),own=[...sorted,...standing().slice(buildings().length)].filter(follows),row=(building:CityBuilding)=>{
      const item=make('li'),button=make('button','',{type:'button',onclick:()=>visit(building.slot,'list')});
      button.append(make('b',nameOf(building,language)),' ',make('span',building.count===null||building.slot===GUEST?'':number(building.count,language)));item.append(button);return item;};
    list.querySelector(':scope>ol')!.replaceChildren(...sorted.filter(building=>!follows(building)).map(row));mine.querySelector('ol')!.replaceChildren(...own.map(row));
    const more=mine.querySelector('a')!,line=awayLine(followed.size-own.length-Number(followed.has(home?.address??'')),language);more.hidden=!line;more.textContent=line;mine.hidden=!own.length&&!line||!sorted.length;writeGreeting();
  }
  /** Their own house is no news to them. */
  const firstFollowed=()=>[...followed].find(address=>address!==home?.address);
  /** Whoever comes back reads about the building that they followed last. */
  function writeGreeting(){
    const first=firstFollowed(),building=root.classList.contains('welcome')?standing().find(item=>item.address.toLowerCase()===first):undefined;greeting.hidden=!building;act.greet(building?.slot??null);if(!building)return;
    greeting.href=cityPath(location.search,first!);greeting.querySelector('b')!.textContent=nameOf(building,language);
    greeting.querySelector('small')!.textContent=[W().greeting,state!.mode==='recording'?null:building.slot===GUEST?houseLine(guest!,language):countLine(building,state!.counted,language)].filter(Boolean).join('. ');
  }
  /** Keeps its place, unseen, until the first answer tells whether there is any: the words above it must not jump. */
  function writeNews(){
    const told=newsOf(changedNow(),language),[,sum,when]=news.children;news.hidden=!!state&&!told;if(!told)return news.removeAttribute('href');
    news.href=txPath(told.hash);sum.textContent=told.sum;when.textContent=`${told.when}. ${W().newsOpen}`;
  }
  /** The reader's house leads the list; without a wallet an invitation stands there. */
  function writeHouse(){
    const w=W(),held=own.contains(document.activeElement);own.hidden=!home;own.classList.toggle('invite',!!home&&!home.address);if(!home)return own.replaceChildren();
    if(home.address){const button=make('button','',{type:'button',onclick:()=>visit(HOUSE,'list')});button.append(make('b',w.house),' ',make('span',short(home.address)));own.replaceChildren(button);}
    else own.replaceChildren(make('h2',w.invite),make('small',w.inviteText),link(w.link,'/settings?tab=security#account'));
    if(held)own.querySelector<HTMLElement>('button,a')!.focus();
  }
  /** What the house says to whoever comes back, until it is opened. */
  function writeAway(){
    const told=heard?null:awayNow();balloon.hidden=!told;balloon.querySelector('b')!.textContent=told?.head??'';balloon.querySelector('span')!.textContent=told?.sum??'';writeChanges();
  }
  /** Stands where the latest sentence would, until it is closed. On a phone it would hide the house, so it waits until the house was heard. */
  function writeChanges(){
    const changed=changedNow(),rows=changeRows(changed,buildings(),language),focused=changes.contains(document.activeElement)?(document.activeElement as HTMLElement).dataset.slot:undefined;changes.hidden=!rows.length||changed!.day===closed||!balloon.hidden&&small();
    changes.querySelector('p')!.textContent=changed?W().compared.replace('{day}',dayOf(changed.day,language)):'';
    changes.querySelector('ol')!.replaceChildren(...rows.map(row=>{
      const item=make('li'),lead=row.hash===undefined?make('button','',{type:'button',onclick:()=>visit(row.slot,'changes')}):link('',txPath(row.hash));
      if(row.hash===undefined)lead.dataset.slot=String(row.slot);lead.append(make('b',row.title),' ',make('span',row.text));item.append(lead);return item;}));
    if(focused)changes.querySelector<HTMLElement>(`[data-slot="${focused}"]`)?.focus();
  }
  /** Shown only where the city cannot be. */
  function writeNewest(){
    if(!root.classList.contains('still'))return;
    $('latest').querySelector('ol')!.replaceChildren(...newest.map(event=>{const item=make('li'),a=link('',txPath(event.hash));a.append(make('b',sentence(event,language)),make('span',place(event,standing(),language)));item.append(a);return item;}));
  }
  function writeStatus(){
    const w=W(),text=!state?'':state.mode==='live'?w.live.replace('{n}',String(state.behind)):state.mode==='late'?`${w.late} ${timeOf(state.at!,language)}`:state.at===null?w.none:`${w.none} ${w.replay.replace('{day}',dayOf(state.at,language))}`;
    for(const place of document.querySelectorAll('#status,.pace'))if(place.textContent!==text)place.textContent=text;root.classList.toggle('now',state?.mode==='live');
  }
  function writeHint(next:typeof hint){hint=next;const text=next?W()[next]:'';if($('hint').textContent!==text)$('hint').textContent=text;}
  function writeAccount(){const enter=$<HTMLAnchorElement>('enter');enter.textContent=W()[member?'account':'signIn'];enter.href=member?'/settings':'/?login=1';}
  /** The box belongs to the welcome, and to the bar above the city. */
  function placeFind(){if(root.classList.contains('welcome'))$('hero').lastElementChild!.before(find);else $('site').after(find);}
  function writeCounts(){if(counts)for(const kind of KINDS)numbers.get(kind)!.textContent=number(counts[kind],language);}
  /** The welcome page keeps the title of the home address. */
  function writeTitle(){document.title=W()[root.classList.contains('welcome')?'home':'title'];}
  function writeAll(){
    const w=W();root.lang=language;writeTitle();for(const item of document.querySelectorAll<HTMLElement>('[data-word]'))item.textContent=w[item.dataset.word as keyof typeof w];
    for(const button of document.querySelectorAll<HTMLButtonElement>('[data-language]'))button.setAttribute('aria-pressed',String(button.dataset.language===language));
    asked.placeholder=w.searchBox;asked.setAttribute('aria-label',w.searchBox);writeHint(hint);writeAccount();time.setAttribute('aria-label',w.time);dialog.setAttribute('aria-label',w.share);$('credits').replaceChildren(...credits(language).map(({text,href})=>href?link(text,href):document.createTextNode(text)));const narrow=small();
    $('legend').replaceChildren(...KINDS.map((kind,k)=>{const item=make('li'),picture=make('i'),n=make('b');picture.style.backgroundPosition=`${-48*k}px 0`;numbers.set(kind,n);item.append(picture,make('span',narrow?w[`${kind}Short`]:w[kind]),n);return item;}),make('li',w.minute,{className:'foot'}));
    writeCounts();writeStatus();writeNews();writeHouse();writeList();writeAway();writeNewest();write();
  }

  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-language]'))button.onclick=()=>{language=button.dataset.language as CityLanguage;act.language(language);writeAll();};
  time.oninput=()=>{root.dataset.time=+time.value<.6?'day':'dark';act.hour(+time.value);};all.onclick=()=>unfold(list.hidden);dialog.querySelector('button')!.onclick=()=>dialog.close();
  changes.querySelector<HTMLButtonElement>(':scope>button')!.onclick=()=>{closed=state?.changed?.day??null;writeChanges();$('caption').focus();};
  balloon.onclick=()=>visit(HOUSE,'away');greeting.onclick=event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();act.open(firstFollowed()!);};
  find.onsubmit=event=>{event.preventDefault();writeHint(null);act.search(asked.value);};asked.oninput=calm;find.querySelector('svg')!.onclick=()=>find.requestSubmit();
  addEventListener('keydown',event=>{if(event.key!=='Escape'||dialog.open)return;calm();if(!list.hidden){unfold(false);all.focus();}else leave();});
  addEventListener('pointerdown',event=>{if(!(event.target as Element).closest('#find,.langs')&&hint==='searchHelp')writeHint(null);if(!list.hidden&&!(event.target as Element).closest('#buildings,#all'))unfold(false);});
  matchMedia('(max-width:759px)').addEventListener('change',writeAll);placeFind();writeAll();

  return {
    language:()=>language,hour:()=>+time.value,
    /** The welcome gives way to the city, or comes back. */
    welcome(on:boolean){root.classList.toggle('welcome',on);placeFind();calm();unfold(false);writeTitle();
      if(!on){writeGreeting();$($('caption').getClientRects().length?'caption':'all').focus();return;}
      if(dialog.open)dialog.close();asked.value='';if(choice)choose(null);from=null;act.home();writeGreeting();$('explore').focus();
    },
    /** What was searched for stands in the city. */
    found(slot:number){visit(slot,'find');},
    /** Tells what can be typed. */
    puzzled(){writeHint('searchHelp');asked.focus();},
    searching(on:boolean){writeHint(on?'searching':null);},
    signedIn(on:boolean){member=on;writeAccount();},
    /** Something was chosen in the 3D view, or left it. */
    choose(next:Choice){if(!choice&&!next)return;from=null;asked.value='';choose(next);},
    /** The building whose card is open. */
    slot:()=>choice&&'slot' in choice?choice.slot:null,
    state(next:FeedState){const told=(item:FeedState|null)=>JSON.stringify([item?.buildings,item?.counted,item?.changed,item?.mode==='recording']),changed=!state||told(next)!==told(state);state=next;writeStatus();if(changed){writeNews();writeList();writeAway();if(choice)write();}},
    /** The addresses that the reader follows. */
    follows(next:ReadonlySet<string>){followed=next;writeList();if(choice)write();},
    /** Where the wish to follow stands. */
    asking(address:string,state:Asking|null){asking={address,state};if(choice)write();},
    /** The building of an address without a place, or none. Its open card does not pass to another address. */
    guest(next:Guest|null){
      const other=guest?.address!==next?.address,open=shows(GUEST);guest=next;writeList();if(open&&other){choice=null;from=null;act.home();}if(open)write();
    },
    /** The reader's house, or that they have none. What was theirs is not told to the next reader. */
    house(next:CityHome){
      const other=home?.address!==next.address,open=shows(HOUSE);home=next;if(other){away=null;newest=newest.map(({own:_,...event})=>event);if(latest?.own)latest=null;if(choice&&('slot' in choice?choice.slot===HOUSE:choice.event.own))leave();writeNewest();}
      if(next.away?.in.count){away={...next.away,counted:next.counted};heard=open&&!other;}if(other||next.away)writeAway();
      if(other){writeHouse();writeList();}if(!choice||shows(HOUSE))write();
    },
    /** Whether the house still has something to say, and whether that can be seen. */
    balloon:():'none'|'unseen'|'seen'=>balloon.hidden?'none':balloon.getClientRects().length&&getComputedStyle(balloon).visibility==='visible'?'seen':'unseen',
    /** The words about the house are long, so it has to stand higher. */
    tall:()=>!!awayNow(),
    /** The words follow the traffic: an own transaction at once, a large payment after three seconds, anything else after eight. */
    news(events:readonly CityEvent[],now:number){
      if(!events.length)return;newest=[...events.slice(-NEWEST).reverse(),...newest].slice(0,NEWEST);
      if(root.classList.contains('still')&&now-listed>3000&&!$('latest').matches(':hover,:focus-within')){listed=now;writeNewest();}
      const yours=[...events].reverse().find(event=>event.own),star=yours??[...events].reverse().find(big);if(!yours&&now-told<=(star&&!latest?.own?3000:8000))return;told=now;latest=star??events[events.length-1];if(choice)return;
      write();const say=$('say');say.classList.remove('in');void say.offsetWidth;say.classList.add('in');
    },
    /** The recording started or ended: what was said before belongs to the other time. */
    forget(){latest=null;newest=[];told=listed=-Infinity;if(choice&&!shows(GUEST)){choice=null;from=null;act.home();}write();writeNewest();},
    count(recent:readonly CityEvent[]){counts=counters(recent);writeCounts();}
  };
}
