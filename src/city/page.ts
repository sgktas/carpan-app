import type {CityBuilding,CityEvent} from './contract';
import type {FeedState} from './feed';
import type {CityLanguage} from './language';
import {credits} from './credits';
import {counters,type Counters} from './traffic';
import {awayLine,cardOf,changeRows,countLine,dayOf,grownLine,nameOf,number,period,place,sentence,timeOf,words} from './words';

export type Choice={slot:number}|{event:CityEvent}|null;
type Actions={/** A building was chosen from the list. */visit(slot:number):void;home():void;/** The picture of a building; null when there is none. */share(building:CityBuilding,language:CityLanguage):Promise<Blob|null>;hour(value:number):void;language(next:CityLanguage):void};
const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T,KINDS=['car','van','truck','failed','train'] as const,NEWEST=10;
const make=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',more:Partial<HTMLElementTagNameMap[K]>={})=>Object.assign(document.createElement(tag),{textContent:text},more);
const link=(text:string,href:string)=>make('a',text,{href,target:'_blank',rel:'noreferrer'});
const big=(event:CityEvent)=>event.units>=1e9||['in','out','bridge'].includes(event.say);

/** All words on the page. It works the same with and without the 3D view. */
export function createPage(start:CityLanguage,act:Actions){
  let language=start,state:FeedState|null=null,choice:Choice=null,latest:CityEvent|null=null,newest:CityEvent[]=[],counts:Counters|null=null,told=-Infinity,listed=-Infinity,/** What the keyboard returns to. */from:'list'|'changes'|null=null,/** The day whose changes were closed. */closed:number|null=null,/** Addresses in small letters. */followed:ReadonlySet<string>=new Set();
  const root=document.documentElement,list=$('buildings'),mine=$('mine'),dialog=$<HTMLDialogElement>('share'),all=$<HTMLButtonElement>('all'),changes=$('changes'),time=$<HTMLInputElement>('time'),numbers=new Map<string,HTMLElement>(),W=()=>words(language),buildings=():readonly CityBuilding[]=>state?.buildings??[],/** An outage tells nothing about yesterday. */changedNow=()=>state&&state.mode!=='recording'?state.changed:null;

  const follows=(building:CityBuilding)=>followed.has(building.address.toLowerCase());
  function caption(title:string,rows:(string|null)[],actions:HTMLElement[]){
    $('say').textContent=title;$('rows').replaceChildren(...rows.filter(row=>row!==null&&row!=='').map(row=>make('p',row!)));$('acts').replaceChildren(...actions);root.classList.toggle('held',!!choice);
  }
  const back=()=>make('button',W().back,{type:'button',onclick:leave});
  function write(){
    const w=W();
    if(choice&&'slot' in choice){
      const {slot}=choice,building=buildings().find(item=>item.slot===slot);if(!building)return leave();
      caption(nameOf(building,language),[follows(building)?w.mine:null,countLine(building,state!.counted,language),grownLine(building,changedNow(),language),w[building.level]],[...(root.classList.contains('moving')?[make('button',w.share,{type:'button',onclick:()=>void share(building)})]:[]),...(building.source?[link(w.source,building.source)]:[]),link(w.open,`/arc/addresses/${building.address}`),back()]);
    }else if(choice)caption(sentence(choice.event,language),[place(choice.event,buildings(),language),w.follow],[link(w.open,`/arc/tx/${choice.event.hash}`),back()]);
    else if(latest)caption(sentence(latest,language),[place(latest,buildings(),language)],[]);
    else caption(w.every,[],[]);
  }
  function choose(next:Choice){choice=next;write();}
  async function share(building:CityBuilding){
    const picture=await act.share(building,language).catch(()=>null);if(!picture||dialog.open)return;const url=URL.createObjectURL(picture),image=dialog.querySelector('img')!,save=dialog.querySelector('a')!;
    image.src=url;const {name,lines}=cardOf(building,state?.counted??null,language);image.alt=[name,...lines].join(', ');save.href=url;save.download=`carpan-city-${(building.name?nameOf(building,'en'):building.address).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'')}.jpg`;
    dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});dialog.showModal();
  }
  /** Back to the whole city; the keyboard returns to where it came from. */
  function leave(){
    if(!choice)return;const row='slot' in choice?changes.querySelector<HTMLElement>(`[data-slot="${choice.slot}"]`):null;choose(null);act.home();
    if(from)(from==='changes'&&row?.getClientRects().length?row:all).focus();from=null;
  }
  function visit(slot:number,by:'list'|'changes'){unfold(false);from=by;choose({slot});act.visit(slot);$('caption').focus();}
  function unfold(open:boolean){list.hidden=!open;all.setAttribute('aria-expanded',String(open));}
  function writeList(){
    // The numbers never stand without the time they cover.
    list.querySelector('p')!.textContent=state?.counted?`${W().counts}, ${period(state.counted,language)}`:'';
    const sorted=[...buildings()].sort((a,b)=>(b.count??0)-(a.count??0)||a.slot-b.slot),own=sorted.filter(follows),row=(building:CityBuilding)=>{
      const item=make('li'),button=make('button','',{type:'button',onclick:()=>visit(building.slot,'list')});
      button.append(make('b',nameOf(building,language)),' ',make('span',building.count===null?'':number(building.count,language)));item.append(button);return item;};
    list.querySelector(':scope>ol')!.replaceChildren(...sorted.filter(building=>!follows(building)).map(row));mine.querySelector('ol')!.replaceChildren(...own.map(row));
    const more=mine.querySelector('a')!,line=awayLine(followed.size-own.length,language);more.hidden=!line;more.textContent=line;mine.hidden=!followed.size||!sorted.length;
  }
  /** Stands where the latest sentence would, until it is closed. */
  function writeChanges(){
    const changed=changedNow(),rows=changeRows(changed,buildings(),language),focused=changes.contains(document.activeElement)?(document.activeElement as HTMLElement).dataset.slot:undefined;changes.hidden=!rows.length||changed!.day===closed;
    changes.querySelector('p')!.textContent=changed?W().compared.replace('{day}',dayOf(changed.day,language)):'';
    changes.querySelector('ol')!.replaceChildren(...rows.map(row=>{
      const item=make('li'),lead=row.hash===undefined?make('button','',{type:'button',onclick:()=>visit(row.slot,'changes')}):link('',`/arc/tx/${row.hash}`);
      if(row.hash===undefined)lead.dataset.slot=String(row.slot);lead.append(make('b',row.title),' ',make('span',row.text));item.append(lead);return item;}));
    if(focused)changes.querySelector<HTMLElement>(`[data-slot="${focused}"]`)?.focus();
  }
  /** Shown only where the city cannot be. */
  function writeNewest(){
    if(!root.classList.contains('still'))return;
    $('latest').querySelector('ol')!.replaceChildren(...newest.map(event=>{const item=make('li'),a=link('',`/arc/tx/${event.hash}`);a.append(make('b',sentence(event,language)),make('span',place(event,buildings(),language)));item.append(a);return item;}));
  }
  function writeStatus(){
    const w=W(),text=!state?'':state.mode==='live'?w.live.replace('{n}',String(state.behind)):state.mode==='late'?`${w.late} ${timeOf(state.at!,language)}`:state.at===null?w.none:`${w.none} ${w.replay.replace('{day}',dayOf(state.at,language))}`;
    for(const id of ['status','pace'])if($(id).textContent!==text)$(id).textContent=text;
  }
  function writeCounts(){if(counts)for(const kind of KINDS)numbers.get(kind)!.textContent=number(counts[kind],language);}
  /** The welcome page keeps the title of the home address. */
  function writeTitle(){document.title=W()[root.classList.contains('welcome')?'home':'title'];}
  function writeAll(){
    const w=W();root.lang=language;writeTitle();for(const item of document.querySelectorAll<HTMLElement>('[data-word]'))item.textContent=w[item.dataset.word as keyof typeof w];
    for(const button of document.querySelectorAll<HTMLButtonElement>('[data-language]'))button.setAttribute('aria-pressed',String(button.dataset.language===language));
    time.setAttribute('aria-label',w.time);dialog.setAttribute('aria-label',w.share);$('credits').replaceChildren(...credits(language).map(({text,href})=>href?link(text,href):document.createTextNode(text)));const small=matchMedia('(max-width:759px)').matches;
    $('legend').replaceChildren(...KINDS.map((kind,k)=>{const item=make('li'),picture=make('i'),n=make('b');picture.style.backgroundPosition=`${-48*k}px 0`;numbers.set(kind,n);item.append(picture,make('span',small?w[`${kind}Short`]:w[kind]),n);return item;}),make('li',w.minute,{className:'foot'}));
    writeCounts();writeStatus();writeList();writeChanges();writeNewest();write();
  }

  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-language]'))button.onclick=()=>{language=button.dataset.language as CityLanguage;act.language(language);writeAll();};
  time.oninput=()=>{root.dataset.time=+time.value<.6?'day':'dark';act.hour(+time.value);};all.onclick=()=>unfold(list.hidden);dialog.querySelector('button')!.onclick=()=>dialog.close();
  changes.querySelector<HTMLButtonElement>(':scope>button')!.onclick=()=>{closed=state?.changed?.day??null;writeChanges();$('caption').focus();};
  addEventListener('keydown',event=>{if(event.key!=='Escape'||dialog.open)return;if(!list.hidden){unfold(false);all.focus();}else leave();});
  addEventListener('pointerdown',event=>{if(!list.hidden&&!(event.target as Element).closest('#buildings,#all'))unfold(false);});
  matchMedia('(max-width:759px)').addEventListener('change',writeAll);writeAll();

  return {
    language:()=>language,hour:()=>+time.value,
    /** The welcome gives way to the city, or comes back. */
    welcome(on:boolean){root.classList.toggle('welcome',on);unfold(false);writeTitle();
      if(!on){$($('caption').getClientRects().length?'caption':'all').focus();return;}
      if(dialog.open)dialog.close();if(choice)choose(null);from=null;act.home();$('explore').focus();
    },
    /** Something was chosen in the 3D view, or left it. */
    choose(next:Choice){from=null;choose(next);},
    state(next:FeedState){const told=(item:FeedState|null)=>JSON.stringify([item?.buildings,item?.counted,item?.changed,item?.mode==='recording']),changed=told(next)!==told(state);state=next;writeStatus();if(changed){writeList();writeChanges();if(choice)write();}},
    /** The addresses that the reader follows. */
    follows(next:ReadonlySet<string>){followed=next;writeList();if(choice)write();},
    /** The words follow the traffic: a large payment after three seconds, anything else after eight. */
    news(events:readonly CityEvent[],now:number){
      if(!events.length)return;newest=[...events.slice(-NEWEST).reverse(),...newest].slice(0,NEWEST);
      if(root.classList.contains('still')&&now-listed>3000&&!$('latest').matches(':hover,:focus-within')){listed=now;writeNewest();}
      const star=[...events].reverse().find(big);if(now-told<=(star?3000:8000))return;told=now;latest=star??events[events.length-1];if(choice)return;
      write();const say=$('say');say.classList.remove('in');void say.offsetWidth;say.classList.add('in');
    },
    /** The recording started or ended: what was said before belongs to the other time. */
    forget(){latest=null;newest=[];told=listed=-Infinity;if(choice){choice=null;from=null;act.home();}write();writeNewest();},
    count(recent:readonly CityEvent[]){counts=counters(recent);writeCounts();}
  };
}
