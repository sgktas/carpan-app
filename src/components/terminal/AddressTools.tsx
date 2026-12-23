import {useState,type FormEvent,type ReactNode} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {toast} from 'sonner';
import {api} from '../../api';
import {ARC_USDC} from '../../arc-wallet';
import type {TxMovement} from '../../chain-explorer';
import {useAuth} from '../../hooks/useAuth';
import {t,getLocale} from '../../i18n/index';
import {readAmount} from '../../number-format';
import {shortAddress,tokenLabel} from '../../tx-sentence';

const USDC=ARC_USDC.toLowerCase();
export type Watching={addresses:Set<string>;busy:boolean;toggle(address:string):void;
  /** What a watched address did since the reader last looked. */news(address:string):{unread:number;lastSeen:number|null}|null;markSeen(address:string):void};
export type TokenChoice={token:string;label:string};
/** USDC first, then the tokens that moved here. */
export const tokenChoices=(movements:TxMovement[]):TokenChoice[]=>[...new Map([[USDC,'USDC'],...movements.filter(item=>item.nftId===null&&item.decimals!==null&&item.token!==USDC).map(item=>[item.token,tokenLabel(item)] as const)])].map(([token,label])=>({token,label}));
export function useSignIn(){const navigate=useNavigate(),{pathname,search}=useLocation();return (next=pathname+search)=>navigate(`/?login=1&next=${encodeURIComponent(next)}`);}

/** What the reader can do with one address: watch it, set an alert, see its flow. */
export function AddressTools({address,tokens,flowToken=tokens[1]?.token||tokens[0].token,watching,children}:{address:string;tokens:TokenChoice[];flowToken?:string;watching:Watching;children?:ReactNode}){
  const {user}=useAuth(),signIn=useSignIn(),[alarm,setAlarm]=useState(false),watched=watching.addresses.has(address);
  return <>
    <div className="tl-buttons">
      <button type="button" className="tl-button is-main" aria-pressed={watched} disabled={watching.busy} onClick={()=>user?watching.toggle(address):signIn()}>{watched?t('İzleniyor'):t('İzle')}</button>
      <button type="button" className="tl-button" aria-expanded={alarm} onClick={()=>user?setAlarm(!alarm):signIn()}>{t('Alarm kur')}</button>
      <Link className="tl-button" to={`/arc?view=flow&address=${address}&token=${flowToken}`}>{t('Akışını gör')}</Link>
      {children}
    </div>
    {alarm&&user&&<AlertForm key={address} address={address} tokens={tokens} onDone={()=>setAlarm(false)}/>}
  </>;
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
