import {useState,type KeyboardEvent} from 'react';
import {Link} from 'react-router-dom';
import {t,getLocale} from '../../../i18n/index';
import {addressUrl} from '../../../entity-routes';
import type {ArcDeployment,ArcVerifiedContract} from '../../../types';
import {shortAddress} from '../../../tx-sentence';

export type ContractLists={deployments:ArcDeployment[];verified:ArcVerifiedContract[];deploymentLoading:boolean;deploymentError:string;verifiedLoading:boolean;verifiedError:string;lagBlocks:number};
const LIMIT=12,VIEWS=['new','verified'] as const;
function when(value:string|null){
  if(!value)return '—';
  const date=new Date(value),today=date.toDateString()===new Date().toDateString();
  return today?date.toLocaleTimeString('tr-TR',{hour12:false}):date.toLocaleDateString(getLocale(),{day:'numeric',month:'short'});
}
/** The newest contracts of the index, and those whose source code was published. */
export function ContractsPanel({deployments,verified,deploymentLoading,deploymentError,verifiedLoading,verifiedError,lagBlocks}:ContractLists){
  const [view,setView]=useState<typeof VIEWS[number]>('new'),fresh=view==='new';
  const rows=fresh?deployments.slice(0,LIMIT).map(item=>({address:item.contractAddress,title:shortAddress(item.contractAddress),time:when(item.deployedAt),note:`${t('Dağıtan')} ${shortAddress(item.deployerAddress)}`,end:item.blockNumber.toLocaleString(getLocale())}))
    :verified.slice(0,LIMIT).map(item=>({address:item.contractAddress,title:item.name||shortAddress(item.contractAddress),time:when(item.verifiedAt),note:shortAddress(item.contractAddress),end:''}));
  const error=fresh?deploymentError:verifiedError,loading=fresh?deploymentLoading:verifiedLoading;
  const move=(event:KeyboardEvent)=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();const next=fresh?'verified':'new';setView(next);document.getElementById(`tl-contracts-${next}`)?.focus();};
  return <section className="tl-contracts" aria-label={t('Kontratlar')}>
    <div className="tl-bar"><div className="tl-tabs" role="tablist" aria-label={t('Kontratlar')} onKeyDown={move}>{VIEWS.map(key=><button key={key} type="button" role="tab" id={`tl-contracts-${key}`} aria-controls="tl-contracts-list" aria-selected={view===key} tabIndex={view===key?0:-1} onClick={()=>setView(key)}>{key==='new'?t('Yeni kontratlar'):t('Kodu doğrulananlar')}</button>)}</div>
      <Link className="tl-all" to={fresh?'/arc?view=contracts':'/arc?view=verified'}>{t('Tümü')}</Link></div>
    <div className="tl-scroll" role="tabpanel" id="tl-contracts-list" aria-labelledby={`tl-contracts-${view}`}>
      {error&&<p className="tl-note is-bad" role="status">{error}</p>}
      {fresh&&lagBlocks>0&&<p className="tl-note">{t('Kontrat indeksi {0} blok geride.',[lagBlocks.toLocaleString(getLocale())])}</p>}
      {rows.length?<ul className="tl-mini">{rows.map(({address,title,time,note,end})=><li key={address}><Link to={addressUrl(address)}><span className="tl-link-text tl-cut">{title}</span><time>{time}</time><small>{note}</small><small>{end}</small></Link></li>)}</ul>
        :!error&&<p className="tl-none">{loading?t('Yükleniyor…'):t('Kayıt yok.')}</p>}
    </div>
  </section>;
}
