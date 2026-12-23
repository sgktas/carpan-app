import {t,getLocale} from '../../../i18n/index';
import type {LiveBlock} from '../../../live-history';
import {formatPercent} from '../../../number-format';
import {useHold} from './useHold';

const number=(value:string|number|null)=>value===null?'—':Number(value).toLocaleString(getLocale());
export function BlockTable({blocks,head,onPick}:{blocks:LiveBlock[];head:number;onPick(block:LiveBlock):void}){
  const {shown,area}=useHold(blocks.filter(block=>block.number<=head)),fullest=Math.max(.01,...shown.map(block=>block.gasPercent||0));
  return <div className="tl-rows tl-blocks" {...area}>
    <div className="tl-row tl-head" aria-hidden="true"><span>{t('Blok')}</span><span>{t('Saat')}</span><span>{t('İşlem')}</span><span>{t('Gas doluluğu')}</span><span>Gas</span><span>{t('Boyut')}</span></div>
    {shown.map(block=>{const gas=block.gasPercent===null?'—':formatPercent(block.gasPercent,getLocale());return <button type="button" key={block.number} className="tl-row tl-blockrow" data-block={block.number} onClick={()=>onPick(block)}
      aria-label={`${t('Blok')} ${number(block.number)}, ${t('{0} işlem',[block.count])}, Gas ${gas}`}>
      <span className="tl-a tl-link-text">{number(block.number)}</span>
      <time className="tl-t">{block.timestamp?new Date(block.timestamp).toLocaleTimeString('tr-TR',{hour12:false}):'—'}</time>
      <span className="tl-w">{block.count||t('Boş')}</span>
      <span className="tl-k tl-meter"><i><i style={{width:`${(block.gasPercent||0)/fullest*100}%`}}/></i>{gas}</span>
      <span className="tl-k">{number(block.gasUsed)}</span>
      <span className="tl-e">{block.size===null?'—':`${number(block.size)} B`}</span>
    </button>;})}
  </div>;
}
