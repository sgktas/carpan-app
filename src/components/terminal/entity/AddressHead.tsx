import {useRef,useState,type FormEvent,type ReactNode} from 'react';
import {useSearchParams} from 'react-router-dom';
import {toast} from 'sonner';
import {api} from '../../../api';
import type {WalletOverview} from '../../../arc-wallet';
import type {ExplorerResult} from '../../../chain-explorer';
import type {ReadAddress} from '../../../entity-data';
import {useAuth} from '../../../hooks/useAuth';
import {t} from '../../../i18n/index';
import {AddressTools,useSignIn,type TokenChoice,type Watching} from '../AddressTools';
import {Head,RefreshButton} from './frame';
import {whole} from './format';
import {useContextRefresh,useRead,type Read} from './reads';

/** What the page knows about its address before it is drawn as a wallet, a contract or a token. */
export type Subject={address:string;/** null = no source could tell */kind:ReadAddress['kind']|null;read:ReadAddress|null;answer:Read<ExplorerResult>;overview:Read<WalletOverview>;watching:Watching};

/** Title and actions of an address: the reader's own name for it comes before the public one. */
export function AddressHead({subject,kind,title,lead,tokens,flowToken}:{subject:Subject;kind:string;title:ReactNode;lead?:ReactNode;tokens:TokenChoice[];flowToken:string}){
  const {address,watching,answer}=subject,{user}=useAuth(),signIn=useSignIn(),refresh=useContextRefresh(),[params]=useSearchParams(),[naming,setNaming]=useState(params.get('module')==='labels');
  const label=useRead(user?`label:${user.id}:${address}`:null,()=>api.arcWalletLabel(address)),name=user?label.data?.label??'':'',news=watching.news(address),/* It is always there, so the focus of a button that leaves goes to it. */nameButton=useRef<HTMLButtonElement>(null);
  return <>
    <Head kind={kind} title={name?<>{name} <small>{title}</small></>:title} id={address} explorer={`address/${address}`} lead={lead} actions={<>
      <AddressTools address={address} tokens={tokens} flowToken={flowToken} watching={watching}><button type="button" className="tl-button" ref={nameButton} aria-expanded={naming} onClick={()=>user?setNaming(!naming):signIn(`/arc/addresses/${address}?module=labels`)}>{name?t('Adını değiştir'):t('Ad ver')}</button><RefreshButton onClick={refresh} busy={answer.loading}/></AddressTools>
      {naming&&(user?/* Another account may sign in while the page stays open. */<NameForm key={`${user.id}:${name}`} address={address} name={name} read={label} onSaved={(value,here)=>{label.put({label:value});setNaming(false);if(here)nameButton.current?.focus();}}/>:<p className="en-note en-sign"><button type="button" className="tl-button" onClick={()=>signIn()}>{t('Giriş yap ve ad ver')}</button> {t('Verdiğin ad yalnız senin hesabında görünür.')}</p>)}
    </>}/>
    {!!news?.unread&&<p className="tl-note" role="status">{t('Son baktığından beri {0} yeni işlem var. Listelerde “yeni” diye işaretli.',[whole(news.unread)])} <button type="button" onClick={()=>{watching.markSeen(address);nameButton.current?.focus();}}>{t('Yenileri gördüm')}</button></p>}
  </>;
}

export function NameForm({address,name,read,onSaved}:{address:string;name:string;read:Read<{label:string}>;/** `here` = the focus is still in this form, or nowhere. */onSaved(name:string,here:boolean):void}){
  const [value,setValue]=useState(name),[saving,setSaving]=useState(false),[error,setError]=useState('');
  // An unread name must not be overwritten by an empty field.
  const unread=!read.data;
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(saving||unread)return;const form=event.currentTarget;setSaving(true);setError('');
    try{const {label}=await api.saveArcWalletLabel(address,value.trim());toast.success(label?t('Ad hesabına kaydedildi.'):t('Ad kaldırıldı.'));const at=document.activeElement;onSaved(label,!at||at===document.body||form.contains(at));}
    catch(problem){setError(problem instanceof Error?problem.message:t('Ad kaydedilemedi.'));setSaving(false);}
  }
  return <form className="tl-alert" onSubmit={save}>
    <label>{t('Bu adrese vereceğin isim')}<input className="is-long" maxLength={60} value={value} disabled={unread} onChange={event=>setValue(event.target.value)}/></label>
    <button type="submit" className="tl-button is-main" disabled={saving||unread}>{saving?t('Kaydediliyor…'):t('Kaydet')}</button>
    {(error||unread&&read.error)&&<p role="alert" className="tl-bad">{error||t('Verdiğin ad şu anda okunamadı.')}</p>}
    <p>{t('Verdiğin ad yalnız senin hesabında görünür. Kaldırmak için alanı boş bırakıp kaydet.')}</p>
  </form>;
}
