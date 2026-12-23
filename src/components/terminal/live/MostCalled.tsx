import {useMemo} from 'react';
import {t,getLocale} from '../../../i18n/index';
import type {LiveTx} from '../../../chain-explorer';
import {mostCalled} from '../../../live-panels';
import {shortAddress} from '../../../tx-sentence';
import {useHold} from './useHold';

const RECENT=100;
/** Where the last hundred transactions went. A press shows only that address in the list, a second press shows everything. */
export function MostCalled({txs,names,query,onPick}:{txs:LiveTx[];names:Record<string,string>;query:string;onPick(address:string):void}){
  const {shown,area}=useHold(txs),recent=useMemo(()=>shown.slice(0,RECENT),[shown]),rows=useMemo(()=>mostCalled(recent,5),[recent]),max=rows[0]?.calls||1;
  return <section className="tl-hot" aria-labelledby="tl-hot-title" {...area}>
    <header className="tl-sec"><h2 id="tl-hot-title">{t('En çok çağrılan adresler')}</h2><span>{t('son {0} işlem',[recent.length])}</span></header>
    {rows.length?<ul>{rows.map(({address,calls,failed})=><li key={address}><button type="button" title={address} aria-pressed={query===address} onClick={()=>onPick(query===address?'':address)}>
      <span className="tl-cut">{names[address]||shortAddress(address)}</span>
      <span>{t('{0} çağrı',[calls.toLocaleString(getLocale())])}{failed>0&&<span className="tl-bad">, {failed===calls?t('hepsi başarısız'):t('{0} başarısız',[failed.toLocaleString(getLocale())])}</span>}</span>
      <u aria-hidden="true"><i style={{width:`${(calls-failed)/max*100}%`}}/><i className="is-failed" style={{width:`${failed/max*100}%`}}/></u>
    </button></li>)}</ul>:<p className="tl-none">{t('Yüklenen işlem yok.')}</p>}
  </section>;
}
