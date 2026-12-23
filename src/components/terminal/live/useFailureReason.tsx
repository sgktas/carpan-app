import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {api} from '../../../api';
import {t} from '../../../i18n/index';
import {failureReason} from '../../../tx-sentence';

const known=new Map<string,string>();
/** Why a transaction failed. The live answers do not say it, so it is asked only for a row the reader opened, once. */
export function useFailureReason(hash:string|null):ReactNode{
  const [,refresh]=useState(0),[failed,setFailed]=useState(''),alive=useRef(true),asked=useRef('');
  const load=useCallback((wanted:string)=>{
    asked.current=wanted;setFailed('');
    api.explorerData('5042',{kind:'tx',hash:wanted}).then(({detail})=>{
      const reason=failureReason(detail?.revert_reason);
      if(known.size>200)known.clear();
      known.set(wanted,reason.type==='none'?'':reason.type==='code'?`code:${reason.code}`:`text:${reason.text}`);
      if(alive.current)refresh(n=>n+1);
    }).catch(()=>{if(alive.current&&asked.current===wanted)setFailed(wanted);});
  },[]);
  useEffect(()=>{alive.current=true;if(hash&&!known.has(hash)&&asked.current!==hash)load(hash);return()=>{alive.current=false;};},[hash,load]);
  if(!hash)return null;
  if(failed===hash)return <>{t('Alınamadı')} <button type="button" className="tl-again" onClick={()=>load(hash)}>{t('Yeniden dene')}</button></>;
  const value=known.get(hash);
  if(value===undefined)return t('Yükleniyor…');
  return value===''?t('Kontrat neden bildirmedi'):value.startsWith('code:')?t('Kontratın kendi hata kodu {0}',[value.slice(5)]):`“${value.slice(5)}”`;
}
