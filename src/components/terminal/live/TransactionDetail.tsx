import {useState,type ReactNode} from 'react';
import {ArrowRight} from 'lucide-react';
import {t,getLocale} from '../../../i18n/index';
import type {LiveTx} from '../../../chain-explorer';
import {amountText,describeTransaction,movementText,plainCall} from '../../../tx-sentence';
import {AddressActions} from './AddressActions';
import type {Watching} from '../AddressTools';
import {NameWarning,SentenceText,Who} from './SentenceText';
import {useFailureReason} from './useFailureReason';

const ZERO='0x0000000000000000000000000000000000000000',FIRST_MOVES=5;
const whole=(value:string|number|null)=>value===null?'—':Number(value).toLocaleString(getLocale());
const usdc=(raw:string|null)=>raw===null?'—':`${amountText({raw,decimals:18,symbol:''},getLocale())} USDC`;
/** Everything the live record already knows about one transaction, then what to do with it. */
export function TransactionDetail({tx,names,watching}:{tx:LiveTx;names:Record<string,string>;watching:Watching}){
  const [all,setAll]=useState(false),reason=useFailureReason(tx.ok===false?tx.hash:null),moves=tx.movements||[],target=tx.to||tx.created;
  const line=(label:string,value:ReactNode,kind='')=><div className={kind}><dt>{label}</dt><dd>{value}</dd></div>;
  const gwei=tx.gasPrice===null?'—':`${amountText({raw:tx.gasPrice,decimals:9,symbol:''},getLocale())} Gwei`;
  return <>
    <p className="tl-say"><SentenceText sentence={describeTransaction(tx)} names={names}/></p>
    <dl>
      {line(t('İşlem no'),tx.hash,'is-wide')}
      {line(t('Durum'),tx.ok===null?t('Durum bilinmiyor'):tx.ok?t('Başarılı'):<span className="tl-bad">{t('Başarısız')}</span>)}
      {tx.ok===false&&line(t('Hata nedeni'),<span className="tl-bad">{reason}</span>)}
      {line(t('Yöntem'),<>{tx.method||tx.selector||t(plainCall(tx))}{tx.method&&tx.selector&&tx.method!==tx.selector?` (${tx.selector})`:''}{(tx.method||tx.selector||'').startsWith('0x')?`, ${t('adı bilinmiyor')}`:''}</>)}
      {line(t('Gönderen'),<>{names[tx.from]?`${names[tx.from]} `:''}{tx.from}</>)}
      {line(t('Hedef'),target?<>{names[target]?`${names[target]} `:''}{target}</>:'—')}
      {line(t('Blok'),tx.position===null?whole(tx.block):t('{0}, sıra {1}',[whole(tx.block),tx.position]))}
      {line(t('Zaman'),tx.timestamp?new Date(tx.timestamp).toLocaleString(getLocale()):'—')}
      {line(t('Ücret'),usdc(tx.fee))}
      {line('Gas',`${whole(tx.gasUsed)} / ${whole(tx.gasLimit)}, ${gwei}`)}
      {tx.value!=='0'&&line(t('Gönderilen tutar'),usdc(tx.value))}
      {line('Nonce',whole(tx.nonce))}
    </dl>
    {tx.movements===null&&tx.ok!==false&&<p className="tl-quiet">{t('Token hareketleri okunamadı.')}</p>}
    {moves.length>0&&<><h3>{t('Token hareketleri')}</h3><ul className="tl-moves">{moves.slice(0,all?undefined:FIRST_MOVES).map((item,index)=><li key={index}>
      <span>{item.from===ZERO?t('Yeni basım'):<Who address={item.from} names={names}/>}</span><ArrowRight size={14} aria-hidden="true"/><span>{item.to===ZERO?t('Yakım'):<Who address={item.to} names={names}/>}</span><span className="tl-much"><b>{movementText(item,getLocale())}</b> <NameWarning movement={item}/></span></li>)}</ul>
      {!all&&moves.length>FIRST_MOVES&&<button type="button" className="tl-again" onClick={()=>setAll(true)}>{t('{0} hareket daha',[moves.length-FIRST_MOVES])}</button>}</>}
    <AddressActions tx={tx} names={names} watching={watching}/>
  </>;
}
