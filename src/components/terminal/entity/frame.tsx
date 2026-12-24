import {useId,type ReactNode} from 'react';
import {Copy,ExternalLink,RefreshCw} from 'lucide-react';
import {Link} from 'react-router-dom';
import {toast} from 'sonner';
import type {ApiError} from '../../../api';
import {addressUrl,blockUrl,txUrl} from '../../../entity-routes';
import {t} from '../../../i18n/index';
import {shortAddress} from '../../../tx-sentence';
import {ArcTerminalHeader} from '../../ArcTerminalHeader';
import {fullTime,whole} from './format';
import {isStored,PageMemory,usePageMemory} from './reads';
import '../live/terminal-live.css';
import './entity.css';

/** The frame every detail page shares: menu, one column of facts and sections, and the page's own memory. */
export function EntityPage({children,active='explorer'}:{children:ReactNode;/** The menu item it belongs to. */active?:string}){
  const memory=usePageMemory();
  return <PageMemory.Provider value={memory}><div className="tm"><ArcTerminalHeader active={active}/><main className="tl en">{children}</main></div></PageMemory.Provider>;
}

export type Names=Record<string,string>;
/** An address by its name, or in short. The page's own address is not a link to itself. */
export function AddressLink({address,names={},self}:{address:string;names?:Names;self?:string}){
  const text=names[address]||shortAddress(address);
  return address===self?<b className="en-self" title={address}>{text}</b>:<Link className="en-link" to={addressUrl(address)} title={address}>{text}</Link>;
}
export const TxLink=({hash,wallet,children}:{hash:string;wallet?:string;children?:ReactNode})=><Link className="en-link" to={txUrl(hash,{wallet})} title={hash}>{children||shortAddress(hash)}</Link>;
export const BlockLink=({number}:{number:number})=><Link className="en-link" to={blockUrl(number)}>{whole(number)}</Link>;

function CopyButton({value}:{value:string}){
  const copy=()=>{void Promise.resolve().then(()=>navigator.clipboard.writeText(value)).then(()=>toast.success(t('Kopyalandı')),()=>toast.error(t('Kopyalanamadı. Metni elle seçebilirsin.')));};
  return <button type="button" className="en-icon" aria-label={t('Kopyala')} onClick={copy}><Copy size={16} aria-hidden="true"/></button>;
}
export function Head({kind,title,id,explorer,lead,actions}:{kind:ReactNode;title:ReactNode;/** The full address, hash or number to copy. */id?:string|null;explorer?:string;lead?:ReactNode;actions?:ReactNode}){
  return <header className="en-head"><div>
    <div className="en-kind">{kind}</div><h1>{title}</h1>
    {id&&<div className="en-id"><span>{id}</span><CopyButton value={id}/>{explorer&&<a className="en-icon" href={`https://explorer.arc.io/${explorer}`} target="_blank" rel="noopener noreferrer" aria-label={t('Arc Explorer’da aç')}><ExternalLink size={16} aria-hidden="true"/></a>}</div>}
    {lead&&<div className="en-lead">{lead}</div>}
  </div>{actions&&<div className="en-acts">{actions}</div>}</header>;
}
export type Fact=[label:string,value:ReactNode,note?:ReactNode]|null|false|undefined;
const kept=(facts:Fact[])=>facts.filter((fact):fact is [string,ReactNode,ReactNode?]=>!!fact);
export const Strip=({facts}:{facts:Fact[]})=><div className="tl-strip en-strip">{kept(facts).map(([label,value,note])=><div key={label}><small>{label}</small><b>{value}</b>{note&&<i> {note}</i>}</div>)}</div>;
export const Facts=({facts}:{facts:Fact[]})=><dl className="en-facts">{kept(facts).map(([label,value,note])=><div key={label}><dt>{label}</dt><dd>{value}{note&&<> <i>{note}</i></>}</dd></div>)}</dl>;
export function Box({title,note,children}:{title:ReactNode;note?:ReactNode;children:ReactNode}){const id=useId();return <section className="en-box" aria-labelledby={id}><header><h2 id={id}>{title}</h2>{note&&<span className="en-note">{note}</span>}</header>{children}</section>;}

export const Waiting=({lines=5}:{lines?:number})=><div className="en-wait" role="status" aria-label={t('Yükleniyor…')}>{Array.from({length:lines},(_,line)=><i key={line} style={{width:`${72-line*11%43}%`}}/>)}</div>;
export const Empty=({children}:{children:ReactNode})=><div className="tl-none">{children}</div>;
/** A failed read says so and never looks like an empty list. */
export function Failed({what,error,missing,onRetry}:{what:string;error:ApiError;/** What a record that does not exist is called. */missing?:string;onRetry():void}){
  const gone=error.status===404&&missing;
  return <div className="tl-none" role="alert"><p>{gone||t('{0} şu anda okunamadı. Bu, kayıt olmadığı anlamına gelmez.',[what])}</p>{error.status===429&&<p>{t('Kısa sürede çok fazla sayfa açıldı. Bir dakika bekleyip yeniden dene.')}</p>}<button type="button" className="tl-button" onClick={onRetry}>{t('Yeniden dene')}</button></div>;
}
/** Where a section came from and when. Stored data, or a refresh that failed, is said in words. */
export function SourceLine({source,fetchedAt,failed}:{source?:string;fetchedAt?:string|null;failed?:boolean}){
  if(!source&&!fetchedAt)return null;
  const name=(source||'').split(' · ')[0].replace('(yedek)',t('(yedek)')).replace('Çarpan',t('Çarpan'))||'Arc';
  return <p className={`en-source${isStored(source)||failed?' is-old':''}`}>{isStored(source)?t('Kaynak yanıt vermiyor. {0} tarihli kayıtlı veri gösteriliyor.',[fullTime(fetchedAt)]):failed?t('Yenilenemedi. {0} tarihli okuma gösteriliyor.',[fullTime(fetchedAt)]):t('Kaynak: {0}, {1} okundu.',[name,fullTime(fetchedAt)])}</p>;
}
type Told={data:unknown;error:ApiError|null;loading:boolean;retry():void};
/** Numbers under a title that are old or could not be read say so; a dash alone would look like "there is none". */
export const ReadNotes=({reads}:{reads:([what:string,read:Told]|null|false)[]})=><div className="en-notes" tabIndex={-1}>{reads.map(entry=>{
  if(!entry)return null;
  const [what,{data,error,loading,retry}]=entry,{source,fetchedAt}=(data||{}) as {source?:string;fetchedAt?:string};
  if(data?!error&&!isStored(source):!error||error.status===404)return null;
  return <p className="tl-note" role="status" key={what}>{data?isStored(source)?t('{0}: kaynak yanıt vermiyor, {1} tarihli okuma gösteriliyor.',[what,fullTime(fetchedAt)]):t('{0}: yenilenemedi, {1} tarihli okuma gösteriliyor.',[what,fullTime(fetchedAt)]):t('{0} şu anda okunamadı. Bu, kayıt olmadığı anlamına gelmez.',[what])}{error&&<> <button type="button" disabled={loading} onClick={event=>{/* The button leaves with its sentence; the reader's place must not. */event.currentTarget.closest<HTMLElement>('.en-notes')?.focus();retry();}}>{loading?t('Yükleniyor…'):t('Yeniden dene')}</button></>}</p>;
})}</div>;
export const RefreshButton=({onClick,busy}:{onClick():void;busy?:boolean})=><button type="button" className="tl-button en-refresh" disabled={busy} onClick={onClick}><RefreshCw size={15} aria-hidden="true"/>{t('Yenile')}</button>;
export function RawRecord({value}:{value:unknown}){
  const text=JSON.stringify(value,null,2)||'';
  return <details className="en-raw"><summary>{t('Ham kayıt')}</summary><pre tabIndex={0}>{text.slice(0,20000)}</pre>{text.length>20000&&<p className="en-note">{t('Ham kaydın ilk 20.000 karakteri gösteriliyor.')}</p>}</details>;
}
