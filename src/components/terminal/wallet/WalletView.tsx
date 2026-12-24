import {useMemo,useRef,useState,type ReactNode} from 'react';
import {CircleCheck} from 'lucide-react';
import {Link} from 'react-router-dom';
import {api} from '../../../api';
import {ARC_USDC} from '../../../arc-wallet';
import {partyNames} from '../../../entity-data';
import {addressUrl} from '../../../entity-routes';
import {useWalletLink} from '../../../hooks/useWalletLink';
import {getLocale,t} from '../../../i18n/index';
import {shortAddress} from '../../../tx-sentence';
import type {User} from '../../../types';
import {addressNames,balanceText,newSince,walletLines,type ChosenWallet} from '../../../wallet-page';
import {useSignIn} from '../AddressTools';
import {NameForm} from '../entity/AddressHead';
import {Head,ReadNotes,RefreshButton,Strip,type Fact} from '../entity/frame';
import {shortTime,whole} from '../entity/format';
import {isStored,useRead} from '../entity/reads';
import {NO_FILTER,useTransfers} from '../entity/transfers';
import {useVisit} from './useWallet';
import {OtherTokens,WalletAlerts,WalletPartners} from './WalletAside';
import {WalletLines} from './WalletLines';

const Notice=({children,action,onAction}:{children:ReactNode;action?:string;onAction?():void})=><p className="tl-note" role="status">{children}{action&&<> <button type="button" onClick={onAction}>{action}</button></>}</p>;

/** For what takes the place of a pressed button. */
const takeFocus=(element:HTMLElement|null)=>element?.focus();
/** The browser's wallet is open while the account has none: one press, one free message. */
function LinkNotice({onLinked}:{onLinked():void}){
  const {busy,error,link}=useWalletLink();
  return <div className="tl-note"><p>{t('Bu cüzdan hesabına bağlı değil. Bağlarsan telefonunda da kendiliğinden açılır. Bunun için ücretsiz bir mesaj imzalarsın. İşlem değildir, para ya da izin vermez.')} <button type="button" disabled={busy} onClick={()=>void link().then(done=>{if(done)onLinked();})}>{busy?t('Cüzdan doğrulanıyor…'):t('Hesabına bağla')}</button></p>
    {error&&<p role="alert" className="tl-bad">{/reject|denied/i.test(error)?t('Mesaj imzalanmadı, cüzdan bağlanmadı.'):error}</p>}</div>;
}

export function WalletView({wallet:{address,source,other},user,onBrowser,onRetype}:{wallet:ChosenWallet;user:User|null;/** Turns to the browser's wallet, or back to the account's. */onBrowser(shown:boolean):void;onRetype():void}){
  const signIn=useSignIn(),mine=source!=='look',userId=user?.id??null;
  const balances=useRead(`balances:${address}`,()=>api.arcWalletBalances(address)),pages=useTransfers(address,NO_FILTER),{data,error,loading}=pages,visit=useVisit(address,userId,pages);
  const label=useRead(userId?`label:${userId}:${address}`:null,()=>api.arcWalletLabel(address)),name=label.data?.label||'',[naming,setNaming]=useState(false),[linkedNow,setLinkedNow]=useState(false),nameButton=useRef<HTMLButtonElement>(null);
  const items=data?.items,more=!!data?.nextCursor;
  const lines=useMemo(()=>walletLines(items||[],address,more),[items,address,more]);
  const names=useMemo(()=>({...partyNames([]),...addressNames([address,...(items||[]).flatMap(item=>[item.from,item.to])])}),[items,address]);
  const readAll=()=>{balances.retry();pages.restart();};

  const waiting=(read:{data:unknown;error:unknown})=>read.data?null:read.error?t('okunamadı'):'…';
  const amounts=['USDC','EURC','cirBTC'].map((symbol):Fact=>{const held=balances.data?.balances.find(item=>item.symbol===symbol);return [symbol,waiting(balances)||(held&&held.raw!==null?balanceText({...held,raw:held.raw},getLocale()):t('okunamadı'))];});
  const latest=lines.find(line=>!line.warning),news=newSince(lines,visit.previous,more);
  const since=():Fact=>visit.state==='waiting'?[t('Son bakışından beri'),'…']:visit.state==='failed'?[t('Son bakışından beri'),t('okunamadı')]:!news?[t('Son bakışından beri'),t('ilk bakış')]
    :[t('Son bakışından beri'),`${whole(news.count)}${news.atLeast?'+':''} ${t('yeni')}`,news.fake?t('{0} uyarılı kayıt ayrı',[whole(news.fake)]):null];
  const kind=source==='account'?<span className="en-state is-good"><CircleCheck size={15} aria-hidden="true"/>{t('Hesabına bağlı')}</span>:<span className="en-state">{mine?t('Bu tarayıcıda bağlı'):t('Yalnız bakılan adres')}</span>;
  const kept=data&&(error||isStored(data.source));

  return <>
    {source==='look'&&<Notice action={t('Başka adres yaz')} onAction={onRetype}>{t('Bu adrese yalnız bakıyorsun. Sana ait olduğu doğrulanmadı.')}</Notice>}
    {source==='browser'&&(other?<Notice action={t('Hesabındakine dön')} onAction={()=>onBrowser(false)}>{t('Tarayıcındaki cüzdana bakıyorsun. Hesabındaki cüzdan: {0}.',[shortAddress(other)])}</Notice>
      :!user?<Notice action={t('Giriş yap')} onAction={()=>signIn()}>{t('Bu cüzdan yalnız bu tarayıcıda açık. Giriş yaparsan yeni hareketlerin ve alarmların burada görünür.')}</Notice>
      :!user.walletAddress&&<LinkNotice onLinked={()=>setLinkedNow(true)}/>)}
    {linkedNow&&<p className="tl-note" role="status" tabIndex={-1} ref={takeFocus}>{t('Cüzdan bu Carpan hesabına bağlandı.')}</p>}
    {source==='account'&&other&&<Notice action={t('Tarayıcıdakine bak')} onAction={()=>onBrowser(true)}>{t('Tarayıcında başka bir cüzdan bağlı: {0}. Bu sayfa hesabındaki cüzdanı gösteriyor.',[shortAddress(other)])}</Notice>}
    {kept&&<Notice action={t('Yeniden dene')} onAction={pages.retry}>{error?.status===429?t('Bir dakikada en çok 60 ücretli okuma yapılabiliyor, sınır doldu. Liste {0} kaydından gösteriliyor.',[shortTime(data.fetchedAt)]):t('Hareketler yenilenemedi. Liste {0} kaydından gösteriliyor.',[shortTime(data.fetchedAt)])}</Notice>}
    <ReadNotes reads={[[t('Bakiyeler'),{...balances,data:balances.data&&{...balances.data,fetchedAt:balances.data.timestamp}}]]}/>
    <Head kind={<>{t('Cüzdanım')} {kind}</>} title={name?<>{name} <small>{shortAddress(address)}</small></>:shortAddress(address)} id={address} explorer={`address/${address}`} actions={<>
      <div className="tl-buttons"><Link className="tl-button is-main" to={addressUrl(address)}>{t('Bütün ayrıntılar')}</Link><Link className="tl-button" to={`/arc?view=flow&address=${address}&token=${ARC_USDC}`}>{t('Akışını gör')}</Link>
        {user&&<button type="button" className="tl-button" ref={nameButton} aria-expanded={naming} onClick={()=>setNaming(!naming)}>{name?t('Adını değiştir'):t('Ad ver')}</button>}<RefreshButton onClick={readAll} busy={loading||pages.busy}/></div>
      {naming&&user&&<NameForm key={name} address={address} name={name} read={label} onSaved={(value,here)=>{label.put({label:value});setNaming(false);if(here)nameButton.current?.focus();}}/>}
    </>}/>
    <Strip facts={[...amounts,[t('Son hareket'),waiting(pages)||(latest?shortTime(latest.timestamp):more||lines.length||data?.skipped?'—':t('yok'))],user&&since()]}/>
    <div className="en-core"><div><WalletLines pages={pages} lines={lines} names={names} mine={mine} mark={visit.previous} balancesCame={!!balances.data&&!balances.error} onRetry={pages.retry}/></div>
      <aside><WalletAlerts address={address} userId={userId}/>{!!items?.length&&<WalletPartners items={items} names={names}/>}<OtherTokens address={address}/></aside></div>
  </>;
}
