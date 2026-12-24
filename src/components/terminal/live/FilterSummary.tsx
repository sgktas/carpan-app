import {useEffect,useRef,useState,type FormEvent} from 'react';
import {X} from 'lucide-react';
import {toast} from 'sonner';
import {t} from '../../../i18n/index';
import {LONGEST_NAME,MOST_VIEWS,viewName} from '../../../saved-views';
import {EMPTY_FILTER,KIND_GROUPS,coinOf,filterQuery,spanOf,type Filter} from '../../../tx-filter';
import {shortAddress} from '../../../tx-sentence';
import {useSignIn} from '../AddressTools';
import {countText,writtenAmount} from './FilterPanel';
import type {Filtering} from './useFilter';
import type {Views} from './useViews';

/** Each choice in words, with the filter that is left without it. */
function choices(filter:Filter):{key:string;label:string;without:Filter}[]{
  const coin=coinOf(filter.token);
  return [
    ...filter.result==='all'?[]:[{key:'result',label:filter.result==='ok'?t('Başarılı'):t('Başarısız'),without:{...filter,result:'all' as const}}],
    ...KIND_GROUPS.filter(({id})=>filter.kinds.includes(id)).map(({id,label})=>({key:id,label:t(label),without:{...filter,kinds:filter.kinds.filter(kind=>kind!==id)}})),
    ...filter.token?[{key:'token',label:coin?coin.symbol:shortAddress(filter.token),without:{...filter,token:'',min:''}}]:[],
    ...filter.min&&coin?[{key:'min',label:t('en az {0} {1}',[writtenAmount(filter.min),coin.symbol]),without:{...filter,min:''}}]:[],
    ...filter.who==='all'?[]:[{key:'who',label:filter.who==='me'?t('Cüzdanım'):filter.who==='watch'?t('Takip listem'):shortAddress(filter.who),without:{...filter,who:'all'}}],
  ];
}
export const spanText=(coverage:NonNullable<Filtering['coverage']>)=>{const {text,values}=spanOf(coverage);return t(text,values);};
export async function copyLink(link:string){try{await navigator.clipboard.writeText(link);toast.success(t('Bağlantı kopyalandı'));}catch{toast.error(t('Kopyalanamadı'));}}

/** Gives the filter on screen a name. It stays open, with what was typed, until the view is kept. */
function NameForm({views,onKept,onCancel}:{views:Views;onKept():void;onCancel():void}){
  const [name,setName]=useState(''),[wrong,setWrong]=useState(false),[busy,setBusy]=useState(false),field=useRef<HTMLInputElement>(null);
  useEffect(()=>field.current?.focus(),[]);
  async function save(event:FormEvent){
    event.preventDefault();if(busy)return;
    const clean=viewName(name);if(!clean){setWrong(true);field.current?.focus();return;}
    setBusy(true);if(await views.save(clean))onKept();else setBusy(false);
  }
  return <form className="tv-form" onSubmit={save} onKeyDown={event=>{if(event.key==='Escape')onCancel();}}>
    <input ref={field} aria-label={t('Görünüm adı')} placeholder={t('Görünüme bir ad ver')} aria-invalid={wrong} maxLength={LONGEST_NAME} autoComplete="off" value={name} onChange={event=>{setName(event.target.value);setWrong(false);}}/>
    <button type="submit" className="tl-button is-main" disabled={busy}>{t('Kaydet')}</button><button type="button" className="tf-link" onClick={onCancel}>{t('Vazgeç')}</button>
    {wrong&&<span className="tv-why" role="alert">{t('Görünüme bir ad ver.')}</span>}
  </form>;
}

/** Says what is filtered and which time the answer covers, and gives the filter a name. */
export function FilterSummary({filtering,views,onLand}:{filtering:Filtering;views:Views;/** Go to a filter and put the focus on its view, unless the reader has left `from`. */onLand(filter:Filter,from:string):void}){
  const {filter,set,matched,coverage,source,need,link}=filtering,query=filterQuery(filter),{now,state}=views,signIn=useSignIn();
  // A name is asked for one filter, so another filter closes the question.
  const [naming,setNaming]=useState(false),[asked,setAsked]=useState(query),[deleting,setDeleting]=useState(false),opener=useRef<HTMLButtonElement>(null),back=useRef(false);
  if(asked!==query){setAsked(query);setNaming(false);}
  useEffect(()=>{if(!naming&&back.current){back.current=false;opener.current?.focus();}},[naming]);
  const cancel=()=>{back.current=true;setNaming(false);},full=state==='ready'&&views.count>=MOST_VIEWS;
  const copy=<button type="button" className="tf-link" onClick={()=>void copyLink(link())}>{t('Bağlantıyı kopyala')}</button>;
  if(naming&&!now&&state==='guest')return <div className="tf-sum">
    <span className="tv-why" role="status">{t('Görünüm kaydetmek için giriş gerekir. Bağlantı girişsiz de aynı filtreyi açar.')}</span>
    <button type="button" className="tf-link" onClick={()=>signIn()}>{t('Giriş yap')}</button>{copy}<button type="button" className="tf-link" onClick={cancel}>{t('Vazgeç')}</button></div>;
  if(naming&&!now&&state==='ready'&&!full)return <div className="tf-sum"><NameForm views={views} onCancel={cancel} onKept={()=>{setNaming(false);onLand(filter,query);}}/></div>;
  const remove=async(id:string)=>{setDeleting(true);if(await views.remove(id))onLand(EMPTY_FILTER,query);setDeleting(false);};
  return <div className="tf-sum">
    {now&&<b className="tv-name">{now.name}</b>}
    <span className="tf-said" role="status">{need?null:source==='waiting'?t('Kayıt okunuyor…'):t('{0} işlem, {1}',[countText(matched),coverage?spanText(coverage):t('ekrandaki son işlemler')])}</span>
    {!now&&<span className="tf-chosen">{choices(filter).map(({key,label,without})=><button key={key} type="button" className="tf-chip" aria-label={t('{0} filtresini kaldır',[label])} onClick={()=>set(without)}>{label} <X size={13} aria-hidden="true"/></button>)}</span>}
    {!now&&full&&<span className="tv-why" id="tv-full">{t('En çok 20 görünüm saklanır. Yenisi için birini sil.')}</span>}
    {!now&&(state==='guest'||state==='ready')&&<button ref={opener} type="button" className="tf-link" disabled={full} aria-describedby={full?'tv-full':undefined} onClick={()=>setNaming(true)}>{t('Görünümü kaydet')}</button>}
    {now&&!now.ready&&<button type="button" className="tf-link" disabled={deleting} onClick={()=>void remove(now.id)}>{t('Görünümü sil')}</button>}
    {copy}
    <button type="button" className="tf-link" onClick={()=>set(EMPTY_FILTER)}>{t('Temizle')}</button>
  </div>;
}
