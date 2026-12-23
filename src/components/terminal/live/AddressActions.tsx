import {useState,type FormEvent} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {toast} from 'sonner';
import {api} from '../../../api';
import {ARC_USDC} from '../../../arc-wallet';
import {useAuth} from '../../../hooks/useAuth';
import {t,getLocale} from '../../../i18n/index';
import type {LiveTx} from '../../../chain-explorer';
import {readAmount} from '../../../number-format';
import {shortAddress,tokenLabel} from '../../../tx-sentence';

const USDC=ARC_USDC.toLowerCase();
export type Watching={addresses:Set<string>;busy:boolean;toggle(address:string):void};
/** What the reader can do next with one of the transaction's two addresses. */
export function AddressActions({tx,names,watching}:{tx:LiveTx;names:Record<string,string>;watching:Watching}){
  const {user}=useAuth(),navigate=useNavigate(),{pathname,search}=useLocation(),other=tx.to||tx.created;
  const [side,setSide]=useState<'from'|'to'>('from'),[alarm,setAlarm]=useState(false),address=side==='to'&&other?other:tx.from,watched=watching.addresses.has(address);
  const signIn=()=>navigate(`/?login=1&next=${encodeURIComponent(pathname+search)}`);
  const tokens=[...new Map([[USDC,'USDC'],...(tx.movements||[]).filter(item=>item.nftId===null&&item.decimals!==null&&item.token!==USDC).map(item=>[item.token,tokenLabel(item)] as const)])].map(([token,label])=>({token,label}));
  const choice=(key:'from'|'to',label:string,value:string)=><button type="button" aria-pressed={side===key} onClick={()=>setSide(key)}>{t(label)} <b>{names[value]||shortAddress(value)}</b></button>;
  return <div className="tl-actions">
    <div className="tl-choose"><span>{t('Hangi adres?')}</span><span className="tl-seg">{choice('from','Gönderen',tx.from)}{other&&choice('to','Hedef',other)}</span></div>
    <div className="tl-buttons">
      <button type="button" className="tl-button is-main" aria-pressed={watched} disabled={watching.busy} onClick={()=>user?watching.toggle(address):signIn()}>{watched?t('İzleniyor'):t('İzle')}</button>
      <button type="button" className="tl-button" aria-expanded={alarm} onClick={()=>user?setAlarm(!alarm):signIn()}>{t('Alarm kur')}</button>
      <Link className="tl-button" to={`/arc?view=flow&address=${address}&token=${tokens[1]?.token||tokens[0].token}`}>{t('Akışını gör')}</Link>
      <a className="tl-button" href={`https://explorer.arc.io/tx/${tx.hash}`} target="_blank" rel="noopener noreferrer">{t('Arc Explorer’da aç')}</a>
    </div>
    {alarm&&user&&<AlertForm key={address} address={address} tokens={tokens} onDone={()=>setAlarm(false)}/>}
  </div>;
}

function AlertForm({address,tokens,onDone}:{address:string;tokens:{token:string;label:string}[];onDone():void}){
  const [kind,setKind]=useState<'token_transfer'|'deployment'>('token_transfer'),[direction,setDirection]=useState<'all'|'in'|'out'>('all'),[token,setToken]=useState(tokens[0].token),[minimum,setMinimum]=useState('1000'),[error,setError]=useState(''),[saving,setSaving]=useState(false);
  const transfer=kind==='token_transfer';
  async function save(event:FormEvent){
    event.preventDefault();if(saving)return;
    const least=transfer?readAmount(minimum,getLocale()):'0';if(least===null){setError(t('En az tutarı sayı olarak yaz.'));return;}
    setSaving(true);setError('');
    try{await api.createArcAlert({address,name:t('{0} alarmı',[shortAddress(address)]),kind,direction:transfer?direction:'all',minimum:least,token:transfer?token:tokens[0].token});toast.success(t('Alarm kaydedildi. İzleme bölümünde görünür.'));onDone();}
    catch(e){setError(e instanceof Error?e.message:t('Alarm kaydedilemedi.'));}finally{setSaving(false);}
  }
  return <form className="tl-alert" onSubmit={save}>
    <label>{t('Hareket')}<select value={kind} onChange={event=>setKind(event.target.value as typeof kind)}><option value="token_transfer">{t('Token transferi')}</option><option value="deployment">{t('Yeni kontrat dağıtımı')}</option></select></label>
    {transfer&&<><label>{t('Yön')}<select value={direction} onChange={event=>setDirection(event.target.value as typeof direction)}><option value="all">{t('Giriş ve çıkış')}</option><option value="in">{t('Giriş')}</option><option value="out">{t('Çıkış')}</option></select></label>
    <label>Token<select value={token} onChange={event=>setToken(event.target.value)}>{tokens.map(item=><option key={item.token} value={item.token}>{item.label}</option>)}</select></label>
    <label>{t('En az')}<input inputMode="decimal" required value={minimum} onChange={event=>setMinimum(event.target.value)}/></label></>}
    <button type="submit" className="tl-button is-main" disabled={saving}>{saving?t('Kaydediliyor…'):t('Alarmı kaydet')}</button>
    {error&&<p role="alert" className="tl-bad">{error}</p>}
    <p>{t('Bildirim şimdilik yalnız Çarpan içinde görünür.')}</p>
  </form>;
}
