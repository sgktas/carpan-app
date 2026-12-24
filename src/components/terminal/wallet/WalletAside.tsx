import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../../../api';
import type {ArcAlertRule} from '../../../arc-alerts';
import {ARC_USDC,type WalletTransfer} from '../../../arc-wallet';
import {ARC_ASSETS} from '../../../arc-asset-transfers';
import {tokenOf} from '../../../entity-data';
import {addressUrl} from '../../../entity-routes';
import {record} from '../../../explorer-presentation';
import {getLocale,t} from '../../../i18n/index';
import {amountText,shortAddress} from '../../../tx-sentence';
import {usdcPartners} from '../../../wallet-page';
import {useSignIn} from '../AddressTools';
import {AddressLink,Box,Failed,SourceLine,Waiting,type Names} from '../entity/frame';
import {price,shortTime,usdc,whole} from '../entity/format';
import {useRead,useRows} from '../entity/reads';
import {assetsQuery} from '../entity/transfers';
import {NameWarning} from '../live/SentenceText';

const KNOWN=new Set<string>([ARC_USDC,...ARC_ASSETS.map(asset=>asset.address)]);
const least=({minimum,symbol}:ArcAlertRule)=>[getLocale()==='tr-TR'?minimum.replace('.',','):minimum,symbol];
const ruleText=(rule:ArcAlertRule)=>rule.kind==='deployment'?t('Yeni doğrudan kontrat dağıtımı'):rule.direction==='in'?t('{0} {1} ve üstü giriş',least(rule)):rule.direction==='out'?t('{0} {1} ve üstü çıkış',least(rule)):t('{0} {1} ve üstü transfer',least(rule));

export function WalletAlerts({address,userId}:{address:string;userId:string|null}){
  const signIn=useSignIn(),read=useRead(userId?`alerts:${userId}`:null,()=>api.arcAlerts()),{data,error}=read;
  if(!userId)return <Box title={t('Bu cüzdandaki alarmlar')}><p className="en-note">{t('Alarm kurmak için giriş gerekir.')}</p><p className="wa-do"><button type="button" className="tl-button" onClick={()=>signIn()}>{t('Giriş yap')}</button></p></Box>;
  const rules=data?.rules.filter(rule=>rule.address.toLowerCase()===address)||[];
  const last=(id:string)=>data!.notifications.filter(item=>item.ruleId===id).map(item=>item.timestamp).sort().pop();
  return <Box title={t('Bu cüzdandaki alarmlar')}>{!data?error?<Failed what={t('Alarmlar')} error={error} onRetry={read.retry}/>:<Waiting lines={2}/>:<>
    {rules.length?<ul className="wa-rules">{rules.map(rule=>{const at=last(rule.id);return <li key={rule.id}><span>{ruleText(rule)}<small>{!rule.enabled?t('Duraklatıldı'):at?t('Son yakaladığı: {0}',[shortTime(at)]):t('Henüz bir şey yakalamadı')}</small></span><Link className="en-link" to="/arc?view=alerts">{t('Yönet')}</Link></li>;})}</ul>:<p className="en-note">{t('Bu cüzdana kurulmuş alarm yok.')}</p>}
    <p className="en-note">{t('Bildirim şimdilik yalnız Çarpan içinde görünür.')}</p>
    <p className="wa-do"><Link className="tl-button" to={`/arc?view=alerts&address=${address}&token=${ARC_USDC}`}>{t('Alarm ekle')}</Link></p></>}</Box>;
}

const share=(part:bigint,whole:bigint)=>whole?Number(part*1000n/whole)/10:0;
export function WalletPartners({items,names}:{items:WalletTransfer[];names:Names}){
  const partners=usdcPartners(items),largest=partners.length?partners[0].incoming+partners[0].outgoing:0n;
  if(!partners.length)return null;
  return <Box title={t('En çok kiminle, USDC')} note={t('son {0} harekette',[whole(items.length)])}><ul className="en-bars">{partners.map(({address,incoming,outgoing})=><li key={address}><span><AddressLink address={address} names={names}/></span><b>{usdc(String(incoming+outgoing),6)}</b>
    <u aria-hidden="true"><i className="is-out" style={{width:`${share(outgoing,largest)}%`}}/><i className="is-in" style={{width:`${share(incoming,largest)}%`}}/></u><small>{[outgoing&&t('{0} çıktı',[usdc(String(outgoing),6)]),incoming&&t('{0} girdi',[usdc(String(incoming),6)])].filter(Boolean).join(', ')}</small></li>)}</ul></Box>;
}

/** Tokens other than the three above cost another read, so they wait for the reader to ask. */
export function OtherTokens({address}:{address:string}){
  const [asked,setAsked]=useState(false),read=useRows(asked?assetsQuery(address):null),{data,error}=read,place=useRef<HTMLDivElement>(null);
  // The pressed button is gone; the focus waits where its answer comes.
  useEffect(()=>{if(asked)place.current?.focus();},[asked]);
  const tokens=data?.items.flatMap(row=>{const token=tokenOf(row.data.token);return token&&!KNOWN.has(token.token)?[{...token,raw:row.raw,rate:token.trusted?price(record(row.data.token).exchange_rate):null}]:[];})||[];
  return <Box title={t('Diğer tokenlar')}><div className="wa-place" ref={place} tabIndex={-1}>{!asked?<><p className="en-note">{t('Bu üçü dışındaki tokenlar istersen okunur.')}</p><p className="wa-do"><button type="button" className="tl-button" onClick={()=>setAsked(true)}>{t('Diğer tokenları oku')}</button></p></>
    :!data?error?<Failed what={t('Tokenlar')} error={error} onRetry={read.retry}/>:<Waiting lines={3}/>
    :<>{tokens.length?<ul className="wa-rules">{tokens.map(token=><li key={token.token}><span><b>{token.raw===null||token.decimals===null?'—':amountText({raw:token.raw,decimals:token.decimals,symbol:''},getLocale())} {token.symbol}</b><small>{shortAddress(token.token)}, {token.rate?t('birim fiyatı {0}',[token.rate]):t('fiyatı yok')}</small><NameWarning movement={token}/></span></li>)}</ul>:<p className="en-note">{data.nextCursor?t('Okunan ilk kayıtlarda başka token yok.'):t('Bu cüzdanda başka token yok.')}</p>}
      {data.nextCursor&&<p className="en-note">{t('İlk {0} kayıt gösteriliyor.',[whole(data.items.length)])} <Link className="en-link" to={`${addressUrl(address)}?tab=assets`}>{t('Hepsini gör')}</Link></p>}
      <SourceLine source={data.source} fetchedAt={data.fetchedAt} failed={!!error}/></>}</div></Box>;
}
