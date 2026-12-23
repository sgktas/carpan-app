import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ArrowLeftRight,LayoutGrid,ReceiptText,Search,SquareTerminal} from 'lucide-react';
import {BRAND} from '../brand';
import {useI18n} from '../i18n';
import {NAV_GROUPS,activeGroup} from '../terminal-command';
import {CarpanEmblem} from './CarpanEmblem';
import {CarpanHeaderControls} from './CarpanHeaderControls';
import {CarpanHomeLink} from './CarpanHomeLink';
import {CommandPalette} from './terminal/CommandPalette';
import './terminal/terminal-layout.css';
import './terminal/type-scale.css';
import './site-header.css';

export type HeaderFilter={value:string;onChange(next:string):void};
type Section='terminal'|'finance'|'ecosystem'|'bridge';
const SECTIONS=[
  {key:'terminal',label:'Terminal',to:'/arc',Icon:SquareTerminal},
  {key:'finance',label:'Finans',to:'/finance',Icon:ReceiptText},
  {key:'ecosystem',label:'Ecosystem',to:'/ecosystem',Icon:LayoutGrid},
  {key:'bridge',label:'Köprü',to:'/bridge',Icon:ArrowLeftRight},
] as const;
const ECOSYSTEM=['/ecosystem','/onchain/projects','/projects','/referral-center','/my-links','/participations','/incoming'];

function sectionOf(active:string,pathname:string):Section|null{
  if(ECOSYSTEM.some(path=>pathname===path||pathname.startsWith(`${path}/`)))return 'ecosystem';
  if(active==='bridge')return 'bridge';
  if(['finance','collections','invoices'].includes(active))return 'finance';
  return ['about','api','account','dashboard','ecosystem'].includes(active)?null:'terminal';
}
type SubLink={to:string;label:string;current?:'page'|'true'};
function subLinks(section:Section|null,active:string,pathname:string):{name:string;links:SubLink[];pages:SubLink[]}|null{
  const at=(path:string)=>pathname===path?'page' as const:undefined;
  if(section==='terminal'){
    const group=NAV_GROUPS.find(item=>item.key===activeGroup(active));
    return {name:'Terminal modülleri',
      links:NAV_GROUPS.map(item=>({to:item.to,label:item.label,current:item!==group?undefined:item.items.some(page=>page.key===active)?'true':'page'})),
      pages:(group?.items||[]).map(item=>({to:item.to,label:item.label,current:item.key===active?'page':undefined}))};
  }
  if(section==='finance')return {name:'Finans modülleri',pages:[],links:[
    {to:'/finance',label:'Finans paneli',current:active==='finance'?'page':undefined},
    {to:'/finance/collections',label:'Tahsilatlar',current:active==='collections'||active==='invoices'?'page':undefined},
    {to:'/bridge',label:'USDC köprüsü'}]};
  if(section==='ecosystem')return {name:'Ekosistem modülleri',pages:[],links:[
    {to:'/ecosystem',label:'Ecosystem',current:pathname.startsWith('/ecosystem')||pathname.startsWith('/onchain/')?'page':undefined},
    {to:'/referral-center',label:'Referans merkezi',current:at('/referral-center')},
    {to:'/my-links',label:'Kartlarım',current:at('/my-links')},
    {to:'/projects',label:'Proje yönetimi',current:at('/projects')}]};
  return null;
}

/** One menu for every page: the four sections, the section's own links, search and account. On a phone the sections move to the bottom. */
export function SiteHeader({active,filter,status}:{active:string;filter?:HeaderFilter;status?:ReactNode}){
  const {t}=useI18n(),{pathname}=useLocation();
  const [palette,setPalette]=useState<string|null>(null),[searching,setSearching]=useState(false);
  const field=useRef<HTMLInputElement>(null);
  const section=sectionOf(active,pathname),sub=subLinks(section,active,pathname),paying=pathname.startsWith('/pay/');
  // "/" and Ctrl/Cmd+K open the search window from any page; typing in a field never triggers it.
  useEffect(()=>{
    const open=(event:KeyboardEvent)=>{
      const target=event.target as HTMLElement,typing=['INPUT','TEXTAREA','SELECT'].includes(target.tagName)||target.isContentEditable;
      const shortcut=(event.key==='k'||event.key==='K')&&(event.ctrlKey||event.metaKey),slash=event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!typing;
      if(shortcut||slash){event.preventDefault();setPalette('');}
    };
    window.addEventListener('keydown',open);return()=>window.removeEventListener('keydown',open);
  },[]);
  useEffect(()=>{if(searching)field.current?.focus();},[searching]);
  const sections=SECTIONS.map(({key,label,to,Icon})=>({key,to,Icon,label:t(label),current:key===section?'page' as const:undefined}));
  const search=(event:FormEvent)=>{event.preventDefault();setPalette(filter?.value.trim()||'');};
  const open=searching||!!filter?.value;// A list that is filtered always shows by what.
  const link=({to,label,current}:SubLink)=><Link key={to} to={to} aria-current={current}>{t(label)}</Link>;
  return <div className="sh">
    <header className="sh-top">
      <CarpanHomeLink className="sh-brand" aria-label={BRAND.name}><CarpanEmblem size={26}/><strong>{BRAND.wordmark}</strong></CarpanHomeLink>
      <nav className="sh-main" aria-label={t('Ana menü')}>{sections.map(item=><Link key={item.key} to={item.to} aria-current={item.current}>{item.label}</Link>)}</nav>
      {filter?<form className={`sh-find${open?' is-open':''}`} role="search" id="sh-find" onSubmit={search}>
        <Search size={16} aria-hidden="true"/>
        <input ref={field} type="search" aria-label={t('Yüklü işlemlerde ara')} placeholder={t('Adres, işlem, blok veya token ara')} value={filter.value} maxLength={200} autoComplete="off" spellCheck={false}
          onChange={event=>filter.onChange(event.target.value)} onKeyDown={event=>{if(event.key==='Escape'&&filter.value){event.preventDefault();filter.onChange('');}}}/>
        <kbd aria-hidden="true">/</kbd>
      </form>:<button type="button" className="sh-find" aria-haspopup="dialog" aria-label={t('Komut paleti')} onClick={()=>setPalette('')}><Search size={16} aria-hidden="true"/><span>{t('Adres, işlem, blok veya token ara')}</span><kbd aria-hidden="true">/</kbd></button>}
      {filter&&<button type="button" className="sh-icon sh-find-toggle" aria-label={t('Ara')} aria-expanded={open} onClick={()=>{if(open)filter.onChange('');setSearching(!open);}}><Search size={20} aria-hidden="true"/></button>}
      <CarpanHeaderControls/>
    </header>
    {sub&&<nav className="sh-sub" aria-label={t(sub.name)}>{sub.links.map(link)}{sub.pages.length>0&&<span className="sh-split" aria-hidden="true"/>}{sub.pages.map(link)}{status&&<span className="sh-status">{status}</span>}</nav>}
    {!paying&&<nav className="sh-bottom" aria-label={t('Ana menü')}>{sections.map(({key,to,label,current,Icon})=><Link key={key} to={to} aria-current={current}><Icon size={21} aria-hidden="true"/>{label}</Link>)}</nav>}
    <CommandPalette open={palette!==null} initial={palette||''} onClose={()=>setPalette(null)}/>
  </div>;
}
