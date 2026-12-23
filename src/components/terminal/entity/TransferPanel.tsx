import {ArrowDownLeft,ArrowUpRight,Repeat2} from 'lucide-react';
import {useRef,useState,type FormEvent} from 'react';
import {ARC_USDC,decimalRaw,displayRaw,summarizeTransfers,type WalletFilters,type WalletHistory} from '../../../arc-wallet';
import {historyMovement,partyNames} from '../../../entity-data';
import {isAddress} from '../../../entity-routes';
import {getLocale,t} from '../../../i18n/index';
import {readAmount} from '../../../number-format';
import {shortAddress} from '../../../tx-sentence';
import type {TokenChoice} from '../AddressTools';
import {shortTime,whole} from './format';
import type {Pages} from './reads';
import {Fresh,MoveAmount,OpenTx,PagedList,Party,Rows} from './rows';
import {NO_FILTER,isOpen,useTokenChoices,useTransfers} from './transfers';

/** The minimum as the reader's language writes it. */
const written=(minimum:string)=>displayRaw(String(decimalRaw(minimum,6)));
/** What came in and what went out, newest first. `all` is the unfiltered list when the page has read it already. */
export function TransferPanel({address,filters,onFilters,all,seen}:{address:string;seen?:number|null;filters:WalletFilters;onFilters(filters:WalletFilters):void;all?:Pages<WalletHistory>}){
  const shared=all&&isOpen(filters)?all:null,own=useTransfers(address,shared?null:filters),pages=shared||own,[open,setOpen]=useState(false),toggle=useRef<HTMLButtonElement>(null);
  const choices=useTokenChoices(address,[...all?.data?.items||[],...own.data?.items||[]],filters.token),narrowed=!isOpen({...filters,direction:'all'});
  const directions:[WalletFilters['direction'],string][]=[['all',t('Hepsi')],['in',t('Giriş')],['out',t('Çıkış')],['self',t('Kendine')]];
  const told=[filters.token!=='all'&&(choices.find(item=>item.token===filters.token)?.label||shortAddress(filters.token)),filters.minimum&&t('en az {0} USDC',[written(filters.minimum)]),filters.peer&&t('karşı adres {0}',[shortAddress(filters.peer)]),filters.from&&t('{0} gününden',[filters.from]),filters.to&&t('{0} gününe kadar',[filters.to])].filter(Boolean).join(', ');
  return <>
    <div className="en-tools"><div className="tl-seg" role="group" aria-label={t('Yön')}>{directions.map(([key,label])=><button key={key} type="button" aria-pressed={filters.direction===key} onClick={()=>onFilters({...filters,direction:key})}>{label}</button>)}</div>
      <button type="button" className="tl-button" ref={toggle} aria-expanded={open} onClick={()=>setOpen(!open)}>{t('Süzgeç')}</button>
      {narrowed&&<><span className="en-note">{t('Süzülen: {0}',[told])}</span><button type="button" className="tl-button" onClick={()=>{onFilters({...NO_FILTER,direction:filters.direction});toggle.current?.focus();}}>{t('Temizle')}</button></>}</div>
    {/* A new direction leaves what was typed; a new filter draws the form again, so the focus goes to its button. */}
    {open&&<FilterForm key={JSON.stringify({...filters,direction:''})} filters={filters} choices={choices} onApply={next=>{onFilters(next);toggle.current?.focus();}}/>}
    <PagedList pages={pages} what={t('Token hareketleri')} none={isOpen(filters)?t('Bu adreste token hareketi yok.'):t('Bu süzgece uyan hareket yok.')}>{data=><><Sum items={data.items}/><TransferRows address={address} items={data.items} seen={seen}/></>}</PagedList>
    <p className="en-scope">{!!pages.data?.skipped&&<>{t('{0} kayıt doğrulanamadığı için gösterilmedi.',[whole(pages.data.skipped)])} </>}{t('Yalnız token transferleri listelenir. İşlem ücretleri ve transfer kaydı bırakmayan hareketler burada yoktur.')}</p>
  </>;
}

function Sum({items}:{items:WalletHistory['items']}){
  if(!items.some(item=>item.token===ARC_USDC))return null;
  const {incoming,outgoing}=summarizeTransfers(items),net=incoming-outgoing,exact=(value:bigint)=>`${displayRaw(String(value))} USDC`;
  return <p className="en-sum">{t('Yüklenen {0} harekette USDC: giren {1}, çıkan {2}, net {3}',[whole(items.length),exact(incoming),exact(outgoing),`${net>0n?'+':''}${exact(net)}`])}</p>;
}

function TransferRows({address,items,seen}:{address:string;items:WalletHistory['items'];seen?:number|null}){
  const names=partyNames([]);
  return <Rows cols="110px 92px minmax(0,1fr) minmax(0,220px) 32px" heads={[t('Zaman'),t('Yön'),t('Karşı taraf'),`>${t('Tutar')}`,'']}>{items.map(item=>{
    const {direction}=item,Icon=direction==='in'?ArrowDownLeft:direction==='out'?ArrowUpRight:Repeat2;
    return <li className="en-row" key={item.id}><span className="en-second en-quiet">{shortTime(item.timestamp)}</span><span className="en-wide en-way"><Icon size={14} aria-hidden="true"/>{direction==='in'?t('Giriş'):direction==='out'?t('Çıkış'):t('Kendine')}</span>
      <span className="en-main">{direction==='self'?t('Kendine transfer'):<Party address={direction==='in'?item.from:item.to} names={names} end={direction==='in'?'from':'to'}/>}<Fresh block={item.block} seen={seen}/></span>
      <b className={`en-value${direction==='self'?'':` en-${direction}`}`}>{direction==='in'?'+':direction==='out'?'−':''}<MoveAmount movement={historyMovement(item)} self={address} exact/></b><OpenTx hash={item.hash} wallet={address}/></li>;
  })}</Rows>;
}

const OTHER='other';
function FilterForm({filters,choices,onApply}:{filters:WalletFilters;choices:TokenChoice[];onApply(filters:WalletFilters):void}){
  const [token,setToken]=useState(filters.token),[picked,setPicked]=useState(''),[typed,setTyped]=useState(''),[minimum,setMinimum]=useState(filters.minimum&&written(filters.minimum)),[peer,setPeer]=useState(filters.peer),[from,setFrom]=useState(filters.from),[to,setTo]=useState(filters.to),[error,setError]=useState('');
  const isUsdc=token===ARC_USDC,/* The choices come from the loaded rows; what was chosen stays when those rows go. */options=token==='all'||token===OTHER||choices.some(item=>item.token===token)?choices:[...choices,{token,label:picked||shortAddress(token)}];
  function apply(event:FormEvent){
    event.preventDefault();
    const chosen=token===OTHER?typed.trim().toLowerCase():token,least=isUsdc&&minimum.trim()?readAmount(minimum,getLocale()):'',other=peer.trim().toLowerCase();
    if(chosen!=='all'&&!isAddress(chosen))return setError(t('Token adresi 0x ile başlayan 42 karakter olmalı.'));
    if(least===null||least&&(least.split('.')[1]||'').length>6)return setError(t('En az tutarı en çok 6 ondalıklı bir sayı olarak yaz.'));
    if(other&&!isAddress(other))return setError(t('Karşı adres 0x ile başlayan 42 karakter olmalı.'));
    if(from&&to&&from>to)return setError(t('İlk gün, son günden sonra olamaz.'));
    setError('');onApply({...filters,token:chosen,minimum:least,peer:other,from,to});
  }
  return <form className="tl-alert en-filter" aria-label={t('Hareket süzgeci')} noValidate onSubmit={apply}>
    <label>Token<select value={token} onChange={event=>{setToken(event.target.value);setPicked(event.target.selectedOptions[0].text);}}><option value="all">{t('Bütün tokenlar')}</option>{options.map(item=><option key={item.token} value={item.token}>{item.label}</option>)}<option value={OTHER}>{t('Başka bir token')}</option></select></label>
    {token===OTHER&&<label>{t('Token adresi')}<input className="is-long" value={typed} spellCheck={false} onChange={event=>setTyped(event.target.value)}/></label>}
    <label>{t('En az (USDC)')}<input inputMode="decimal" value={isUsdc?minimum:''} disabled={!isUsdc} onChange={event=>setMinimum(event.target.value)}/></label>
    <label>{t('Karşı adres')}<input className="is-long" value={peer} spellCheck={false} onChange={event=>setPeer(event.target.value)}/></label>
    <label>{t('İlk gün')}<input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></label>
    <label>{t('Son gün')}<input type="date" value={to} onChange={event=>setTo(event.target.value)}/></label>
    <button type="submit" className="tl-button is-main">{t('Uygula')}</button>
    {error&&<p role="alert" className="tl-bad">{error}</p>}
    <p>{t('En az tutar yalnız USDC seçiliyken çalışır. Günler UTC saatine göredir.')}</p>
  </form>;
}
