import {useCallback,useEffect,useMemo,useState} from 'react';
import {api} from '../../../api';
import type {BridgeFlowSnapshot} from '../../../bridge-flow';
import {useVisiblePolling} from '../../../hooks/useVisiblePolling';
import {t,getLocale} from '../../../i18n/index';
import {bridgePanel} from '../../../live-panels';

const whole=(value:number)=>value===0?'':value<1?'<1':Math.round(value).toLocaleString(getLocale());
const moment=(value:string)=>{const date=new Date(value);return `${date.toLocaleDateString(getLocale(),{day:'numeric',month:'long'})} ${date.toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit',hour12:false})}`;};
/** USDC over the bridge by network: in to the left of the line, out to the right, on one scale. */
export function BridgeFlowPanel(){
  const [data,setData]=useState<BridgeFlowSnapshot|null>(null),[failed,setFailed]=useState(false);
  const load=useCallback(()=>{api.bridgeFlow(true).then(value=>{setData(value);setFailed(false);}).catch(()=>setFailed(true));},[]);
  useEffect(load,[load]);useVisiblePolling(load,600_000);
  const panel=useMemo(()=>data&&bridgePanel(data),[data]),bar=(value:number)=>({width:`${panel&&panel.max?value/panel.max*50:0}%`});
  return <section className="tl-pane" aria-labelledby="tl-flow-title">
    <h2 id="tl-flow-title">{t('Köprüden Arc’a giren ve çıkan USDC')}</h2>
    {failed&&<p className="tl-small" role="status">{t('Köprü toplamları alınamadı.')} <button type="button" className="tl-again" onClick={load}>{t('Yeniden dene')}</button></p>}
    {panel?panel.rows.length?<>
      <div className="tl-flow-head" aria-hidden="true"><span/><span>{t('Giren')}</span><span>{t('Çıkan')}</span></div>
      <ul className="tl-flow">{panel.rows.map(row=>{const name=row.network||t('Bilinmeyen kaynak');return <li key={name}><span className="tl-cut">{name}</span>
        <span className="tl-in"><span className="tl-hidden">{t('Giren')} </span><small>{whole(row.in)||<span className="tl-hidden">0</span>}</small><i style={bar(row.in)}/></span><span className="tl-out"><i style={bar(row.out)}/><span className="tl-hidden">{t('Çıkan')} </span><small>{whole(row.out)||<span className="tl-hidden">0</span>}</small></span></li>;})}</ul>
      <p className="tl-small">{panel.from&&panel.to?t('Son {0} köprü hareketi, {1} ile {2} arası.',[panel.count.toLocaleString(getLocale()),moment(panel.from),moment(panel.to)]):t('Son {0} köprü hareketi.',[panel.count.toLocaleString(getLocale())])}{panel.partial?` ${t('Bazı transferlerin geldiği ağ okunamadı.')}`:''}</p>
    </>:<p className="tl-none">{t('Kayıt yok.')}</p>:!failed&&<p className="tl-none">{t('Yükleniyor…')}</p>}
  </section>;
}
