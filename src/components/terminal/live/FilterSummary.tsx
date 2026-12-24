import {X} from 'lucide-react';
import {toast} from 'sonner';
import {t} from '../../../i18n/index';
import {EMPTY_FILTER,KIND_GROUPS,coinOf,spanOf,type Filter} from '../../../tx-filter';
import {shortAddress} from '../../../tx-sentence';
import {countText,writtenAmount} from './FilterPanel';
import type {Filtering} from './useFilter';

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

/** Says what is filtered and which time the answer covers. */
export function FilterSummary({filtering}:{filtering:Filtering}){
  const {filter,set,matched,coverage,source,need,link}=filtering;
  return <div className="tf-sum">
    <span className="tf-said" role="status">{need?null:source==='waiting'?t('Kayıt okunuyor…'):t('{0} işlem, {1}',[countText(matched),coverage?spanText(coverage):t('ekrandaki son işlemler')])}</span>
    <span className="tf-chosen">{choices(filter).map(({key,label,without})=><button key={key} type="button" className="tf-chip" aria-label={t('{0} filtresini kaldır',[label])} onClick={()=>set(without)}>{label} <X size={13} aria-hidden="true"/></button>)}</span>
    <button type="button" className="tf-link" onClick={()=>void copyLink(link())}>{t('Bağlantıyı kopyala')}</button>
    <button type="button" className="tf-link" onClick={()=>set(EMPTY_FILTER)}>{t('Temizle')}</button>
  </div>;
}
