import {Fragment,useLayoutEffect,useMemo,useRef,useState,type KeyboardEvent} from 'react';
import {t,getLocale} from '../../../i18n/index';
import type {LiveTx} from '../../../chain-explorer';
import type {LiveBlock} from '../../../live-history';
import {formatPercent} from '../../../number-format';
import {useHold} from './useHold';
import {PHONE,useMedia} from './useMedia';

const MOST=12;
const clock=(timestamp:string|null)=>timestamp?new Date(timestamp).toLocaleTimeString('tr-TR',{hour12:false}):'—';
/** The newest blocks, newest first: a box for each block, a square for each transaction, a fill for the gas it used. */
export function BlockRail({blocks:live,txs:known,head,selected,onSelect}:{blocks:LiveBlock[];txs:LiveTx[];head:number;selected:number|null;onSelect(block:LiveBlock):void}){
  const size=useMedia(PHONE)?16:18,chain=useRef<HTMLDivElement>(null),before=useRef<number|null>(null),[focused,setFocused]=useState<number|null>(null);
  // Everything drawn is held together; the history lets old blocks go while the reader looks at them.
  const {shown:{blocks,txs,top},held,area}=useHold({blocks:live,txs:known,top:head});
  const shown=blocks.filter(block=>block.number<=top).slice(0,size),fullest=Math.max(.01,...shown.map(block=>block.gasPercent||0));
  const loaded=useMemo(()=>{const map=new Map<number,LiveTx[]>();for(const tx of txs){const row=map.get(tx.block);if(row)row.unshift(tx);else map.set(tx.block,[tx]);}return map;},[txs]);
  const entry=[focused,selected].find(number=>shown.some(block=>block.number===number))??shown[0]?.number;
  useLayoutEffect(()=>{
    const old=before.current,row=chain.current;before.current=top;
    if(old===null||!row||top<=old||row.scrollLeft>0||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const step=(row.querySelector<HTMLElement>('.tl-block')?.offsetWidth||0)+7;
    row.animate([{transform:`translateX(${-step*Math.min(top-old,size)}px)`},{transform:'none'}],{duration:380,easing:'cubic-bezier(.2,.7,.2,1)'});
  },[top,size]);
  const walk=(event:KeyboardEvent<HTMLDivElement>)=>{
    const at=shown.findIndex(block=>String(block.number)===(event.target as HTMLElement).dataset.block);
    const next=event.key==='ArrowRight'?at+1:event.key==='ArrowLeft'?at-1:event.key==='Home'?0:event.key==='End'?shown.length-1:null;
    if(at<0||next===null||!shown[next])return;
    event.preventDefault();setFocused(shown[next].number);chain.current?.querySelector<HTMLElement>(`[data-block="${shown[next].number}"]`)?.focus();
  };
  return <section className="tl-rail" {...area}>
    <header>
      <h2>{t('Blok zinciri')}</h2>
      <span className="tl-hint">{held&&head>top?t('Şerit sabit, {0} yeni blok var',[head-top]):t('Bir bloğa bas, işlemleri aşağıda açılsın')}</span>
      <span className="tl-key"><i className="tl-sq"/>{t('İşlem')}</span><span className="tl-key"><i className="tl-sq is-failed"/>{t('Başarısız')}</span><span className="tl-key"><i className="tl-level"/>{t('Gas doluluğu')}</span>
    </header>
    <div className="tl-chain" ref={chain} role="group" aria-label={t('Blok zinciri')} onKeyDown={walk}>{shown.map((block,index)=>{
      const own=loaded.get(block.number)||[],total=Math.max(block.count,own.length),squares=own.slice(0,MOST),open=Math.min(MOST,total)-squares.length,failed=own.filter(tx=>tx.ok===false).length;
      const gap=index?shown[index-1].number-block.number-1:0,number=block.number.toLocaleString(getLocale());
      return <Fragment key={block.number}>
        {gap>0?<span className="tl-gap">{t('{0} blok yüklenmedi',[gap.toLocaleString(getLocale())])}</span>:index>0&&<span className="tl-link" aria-hidden="true"/>}
        <button type="button" className={`tl-block${index?'':' is-new'}`} data-block={block.number} aria-pressed={selected===block.number} tabIndex={block.number===entry?0:-1}
          aria-label={t('Blok {0}, {1} işlem, {2} başarısız',[number,total,failed])+(total>own.length?t(', {0} işlemin ayrıntısı yüklenmedi',[total-own.length]):'')}
          title={`${t('Blok')} ${number}\n${t('{0} işlem',[total])}\nGas ${block.gasPercent===null?'—':formatPercent(block.gasPercent,getLocale())}\n${clock(block.timestamp)}`}
          onFocus={()=>setFocused(block.number)} onClick={()=>onSelect(block)}>
          {!!block.gasPercent&&<i className="tl-fill" style={{height:`${Math.max(3,block.gasPercent/fullest*42)}%`}}/>}
          <b>{number.slice(-3)}</b>
          <span>{squares.map(tx=><i key={tx.hash} className={`tl-sq${tx.ok===false?' is-failed':''}`}/>)}{Array.from({length:Math.max(0,open)},(_,n)=><i key={n} className="tl-sq is-open"/>)}{total>MOST&&<small>+{total-MOST}</small>}</span>
        </button>
      </Fragment>;
    })}</div>
  </section>;
}
