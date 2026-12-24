import {useEffect,useRef,useState} from 'react';
import entityTexts from '../../../i18n/entity-en.json';
import {addEnglish,t} from '../../../i18n/index';
import walletTexts from '../../../i18n/wallet-en.json';
import {EntityPage,Waiting} from '../entity/frame';
import {useWallet} from './useWallet';
import {WalletStart} from './WalletStart';
import {WalletView} from './WalletView';
import './wallet.css';

addEnglish(entityTexts);
addEnglish(walletTexts);

/** "My wallet": the reader's own wallet without typing its address. It reads and never signs. */
export default function WalletPage(){
  const {waiting,unread,retry,wallet,user,look,setBrowser}=useWallet(),[retype,setRetype]=useState(''),top=useRef<HTMLDivElement>(null),moved=useRef(false);
  const subject=wallet?`${wallet.address}:${user?.id||''}`:'';
  // The button that changed the wallet leaves with it; the reader's place moves to the top of the new one.
  useEffect(()=>{if(moved.current){moved.current=false;if(subject)top.current?.focus();}},[subject]);
  const change=(action:()=>void)=>{moved.current=true;action();};
  return <EntityPage active="wallet"><div className="wa-top" ref={top} tabIndex={-1}>{waiting?<Waiting lines={8}/>:unread?<div className="tl-none" role="alert"><p>{t('Hesabın şu anda okunamadı. Bağlantın kopmuş ya da hesap servisi yanıt vermiyor olabilir.')}</p><button type="button" className="tl-button" onClick={()=>void retry()}>{t('Yeniden dene')}</button></div>:wallet
    ?<WalletView key={subject} wallet={wallet} user={user} onBrowser={shown=>change(()=>setBrowser(shown))} onRetype={()=>{setRetype(wallet.address);look(null);}}/>
    :<WalletStart signedIn={!!user} typed={retype} onLook={address=>change(()=>look(address))}/>}</div></EntityPage>;
}
