import {useCallback,useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../../../api';
import {researchUrl} from '../../../chain-explorer';
import {useVisiblePolling} from '../../../hooks/useVisiblePolling';
import {t,getLocale} from '../../../i18n/index';
import {tokenList,type ListedToken} from '../../../live-panels';
import {tokenLabel} from '../../../tx-sentence';
import {TokenMark} from '../../TerminalVisuals';
import {NameWarning} from './SentenceText';

function money(price:number|null){
  if(price===null)return '—';
  const show=(value:number)=>`$${value.toLocaleString(getLocale(),{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  return price>0&&price<.01?`<${show(.01)}`:show(price);
}
/** The tokens most addresses hold, among those the explorer lists first. */
export function TokensPanel({limit}:{limit:number}){
  const [tokens,setTokens]=useState<ListedToken[]|null>(null),[failed,setFailed]=useState(false);
  const load=useCallback(()=>{api.explorerData('5042',{kind:'tokens'}).then(({items})=>{setTokens(tokenList(items));setFailed(false);}).catch(()=>setFailed(true));},[]);
  useEffect(load,[load]);useVisiblePolling(load,600_000);
  return <section className="tl-pane" aria-labelledby="tl-tokens-title">
    <h2 id="tl-tokens-title">{t('Tokenlar, sahip sayısına göre')}</h2>
    {failed&&<p className="tl-small" role="status">{t('Token listesi alınamadı.')} <button type="button" className="tl-again" onClick={load}>{t('Yeniden dene')}</button></p>}
    {tokens?<><ul className="tl-tokens">{tokens.slice(0,limit).map(token=><li key={token.address}><TokenMark symbol={token.symbol} icon={token.trusted?token.icon:undefined} size={18}/>
      <span className="tl-cut"><Link to={researchUrl('5042',token.address)}>{tokenLabel({...token,token:token.address})}</Link> {token.trusted?<span className="tl-mute">{token.name}</span>:<NameWarning movement={token}/>}</span>
      <span>{token.holders===null?'—':t('{0} sahip',[token.holders.toLocaleString(getLocale())])}</span><span>{money(token.price)}</span></li>)}</ul>
      <p className="tl-small">{t('Kaynağın ilk {0} tokenı içinden.',[tokens.length])}</p></>:!failed&&<p className="tl-none">{t('Yükleniyor…')}</p>}
  </section>;
}
