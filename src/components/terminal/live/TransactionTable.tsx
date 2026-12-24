import {Fragment,useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {CircleCheck,CircleHelp,CircleX} from 'lucide-react';
import {t,getLocale} from '../../../i18n/index';
import type {LiveTx} from '../../../chain-explorer';
import {matchesSearch} from '../../../live-search';
import {amountText,describeTransaction,groupRepeats,groupSentence,plainCall} from '../../../tx-sentence';
import {toldAmounts,type Coin} from '../../../tx-filter';
import type {Watching} from '../AddressTools';
import {SentenceText} from './SentenceText';
import {Sheet} from './Sheet';
import {TransactionDetail} from './TransactionDetail';
import {useFailureReason} from './useFailureReason';
import {useHold} from './useHold';
import {PHONE,useMedia} from './useMedia';

const MOST=100;
const RESULT={true:['Başarılı',CircleCheck],false:['Başarısız',CircleX],null:['Durum bilinmiyor',CircleHelp]} as const;
const feeText=(fee:string|null)=>amountText({raw:fee,decimals:18,symbol:''},getLocale());
const clock=(timestamp:string|null)=>timestamp?new Date(timestamp).toLocaleTimeString('tr-TR',{hour12:false}):'—';
const feeOf=(items:LiveTx[])=>items.some(tx=>tx.fee===null)?null:items.reduce((sum,tx)=>sum+BigInt(tx.fee!),0n).toString();

/** Why a row without an amount in its sentence passed a filter by amount. */
function Largest({tx,coin}:{tx:LiveTx;coin:Coin}){
  const told=toldAmounts(tx);
  return told.largest&&told[coin.key]>0?<span className="tf-why"> {t('en büyüğü {0} {1}',[amountText({raw:String(told[coin.key]),decimals:coin.places,symbol:coin.symbol},getLocale()),coin.symbol])}</span>:null;
}

type Props={txs:LiveTx[];names:Record<string,string>;query:string;grouped:boolean;/** The rows of one block: finished, so nothing in it is new. */fixed:boolean;watching:Watching;onEmpty:ReactNode;/** Every row is wanted, not only the newest hundred. */whole?:boolean;/** The token whose amount the list was narrowed by. */least?:Coin|null};
/** The live list. While a row is open, or the reader is on the list, nothing moves; what arrives is counted on a button. */
export function TransactionTable({txs,names:known,query,grouped,fixed,watching,onEmpty,whole=false,least=null}:Props){
  const phone=useMedia(PHONE),[open,setOpen]=useState<string|null>(null),[spread,setSpread]=useState<string|null>(null),top=useRef<HTMLDivElement>(null),toTop=useRef(false);
  const {shown:{txs:shown,names},release,area}=useHold({txs,names:known},{also:open!==null||spread!==null,touch:true,off:fixed});
  useEffect(()=>{setOpen(null);setSpread(null);},[query,grouped]);
  const rows=useMemo(()=>{
    // Older pages come in below while the list is held; only what would move the rows waits.
    const last=shown.at(-1),older=whole&&shown!==txs&&last?txs.slice(txs.findIndex(tx=>tx.hash===last.hash)+1||txs.length):[];
    const found=[...shown,...older].filter(tx=>matchesSearch(tx,names,query));return whole?found:found.slice(0,MOST);
  },[shown,txs,names,query,whole]);
  const groups=useMemo(()=>grouped?groupRepeats(rows):rows.map(tx=>({key:tx.hash,items:[tx]})),[rows,grouped]);
  const waiting=useMemo(()=>{if(shown===txs)return 0;const old=new Set([...shown,...rows].map(tx=>tx.hash));return txs.filter(tx=>!old.has(tx.hash)&&matchesSearch(tx,known,query)).length;},[shown,rows,txs,known,query]);
  const current=open?rows.find(tx=>tx.hash===open)||shown.find(tx=>tx.hash===open):undefined;
  const showNew=()=>{setOpen(null);setSpread(null);release();const panel=top.current?.closest<HTMLElement>('[role=tabpanel]');panel?.focus({preventScroll:true});panel?.scrollTo({top:0});toTop.current=true;};
  // On a phone the page scrolls, not the list. After the new rows are in place, because the browser moves the page by their height.
  useLayoutEffect(()=>{if(!toTop.current)return;toTop.current=false;if(top.current&&top.current.getBoundingClientRect().top<0)top.current.scrollIntoView({block:'start'});});
  const cells=(tx:LiveTx,what:ReactNode,fee:string|null)=>{const [label,Icon]=RESULT[`${tx.ok}`];return <>
    <span className="tl-st"><Icon size={16} role="img" aria-label={t(label)}/></span><time className="tl-t">{clock(tx.timestamp)}</time><span className="tl-w">{what}</span>
    <span className="tl-a"><span className="tl-tag" title={(tx.method||tx.selector||'').startsWith('0x')?t('Bu yöntemin adı yayımlanmamış'):undefined}>{tx.method||tx.selector||t(plainCall(tx))}</span></span>
    <span className="tl-k">{tx.block.toLocaleString(getLocale())}</span><span className="tl-e">{feeText(fee)}</span></>;};
  const single=(tx:LiveTx,what:ReactNode,kind='')=><Fragment key={tx.hash}>
    <button type="button" className={`tl-row tl-tx${tx.ok===false?' is-failed':''}${kind}`} data-hash={tx.hash} aria-expanded={open===tx.hash} onClick={()=>setOpen(open===tx.hash?null:tx.hash)}>{cells(tx,what,tx.fee)}</button>
    {!phone&&open===tx.hash&&<section className="tl-detail" aria-label={t('İşlem ayrıntısı')}><TransactionDetail key={tx.hash} tx={tx} names={names} watching={watching}/></section>}
  </Fragment>;
  return <div className="tl-rows tl-txs" ref={top} {...area}>
    {waiting>0&&<button type="button" className="tl-new" onClick={showNew}>{t('{0} yeni işlem',[waiting])}</button>}
    {!rows.length&&onEmpty}
    {rows.length>0&&<div className="tl-row tl-head" aria-hidden="true"><span/><span>{t('Saat')}</span><span>{t('Ne oldu')}</span><span>{t('Yöntem')}</span><span>{t('Blok')}</span><span>{t('Ücret, USDC')}</span></div>}
    {groups.map(({key,items})=>{const [tx]=items;
      if(items.length<2)return single(tx,<><SentenceText sentence={describeTransaction(tx)} names={names}/>{least&&<Largest tx={tx} coin={least}/>}</>);
      return <Fragment key={key}>
        <button type="button" className={`tl-row tl-tx is-group${tx.ok===false?' is-failed':''}`} aria-expanded={spread===key} onClick={()=>{setSpread(spread===key?null:key);setOpen(null);}}>{cells(tx,<SentenceText sentence={groupSentence(items)} names={names}/>,feeOf(items))}</button>
        {spread===key&&<><GroupFacts items={items}/>{items.map(item=>single(item,<span className="tl-link-text">{item.hash.slice(0,14)}…{item.hash.slice(-6)}</span>,' is-part'))}</>}
      </Fragment>;})}
    {phone&&current&&<Sheet title={t('İşlem ayrıntısı')} onClose={()=>setOpen(null)}><div className="tl-detail"><TransactionDetail key={current.hash} tx={current} names={names} watching={watching}/></div></Sheet>}
  </div>;
}

function GroupFacts({items}:{items:LiveTx[]}){
  const [newest]=items,reason=useFailureReason(newest.ok===false?newest.hash:null);
  return <div className="tl-group"><span>{clock(items.at(-1)!.timestamp)} – {clock(newest.timestamp)}</span><span>{t('Toplam ücret')} {feeText(feeOf(items))} USDC</span>{newest.ok===false&&<span>{t('Son işlemin hata nedeni')}: {reason}</span>}</div>;
}

