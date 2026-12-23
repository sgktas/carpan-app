import {CircleCheck,CircleHelp,CircleX} from 'lucide-react';
import {t,getLocale} from '../../../i18n/index';
import type {LiveTx} from '../../../chain-explorer';
import {amountText,describeTransaction} from '../../../tx-sentence';
import {SentenceText} from './SentenceText';

const RESULT={true:['Başarılı',CircleCheck],false:['Başarısız',CircleX],null:['Durum bilinmiyor',CircleHelp]} as const;
const feeText=(fee:string|null)=>amountText({raw:fee,decimals:18,symbol:''},getLocale());

export function TransactionTable({txs,names}:{txs:LiveTx[];names:Record<string,string>}){
  return <div className="tl-rows tl-txs">
    <div className="tl-row tl-head" aria-hidden="true"><span/><span>{t('Saat')}</span><span>{t('Ne oldu')}</span><span>{t('Yöntem')}</span><span>{t('Blok')}</span><span>{t('Ücret, USDC')}</span></div>
    {txs.map(tx=>{const [label,Icon]=RESULT[`${tx.ok}`];return <div key={tx.hash} className={`tl-row tl-tx${tx.ok===false?' is-failed':''}`}>
      <span className="tl-st"><Icon size={16} role="img" aria-label={t(label)}/></span>
      <time className="tl-t">{tx.timestamp?new Date(tx.timestamp).toLocaleTimeString('tr-TR',{hour12:false}):'—'}</time>
      <span className="tl-w"><SentenceText sentence={describeTransaction(tx)} names={names}/></span>
      <span className="tl-a"><span className="tl-tag">{tx.method||tx.selector||t('Düz transfer')}</span></span>
      <span className="tl-k">{tx.block.toLocaleString(getLocale())}</span>
      <span className="tl-e">{feeText(tx.fee)}</span>
    </div>;})}
  </div>;
}
