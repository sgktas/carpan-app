import {useId,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react';
import type {WalletOverview} from '../../../arc-wallet';
import {balancePoints} from '../../../entity-data';
import {t} from '../../../i18n/index';
import {Box,Failed,SourceLine,Waiting} from './frame';
import {dayOnly,fullDay,fullTime,usdc,whole} from './format';
import {isStored,useData,type Read} from './reads';

type Point={at:number;raw:string};
const DAY=86_400_000,amount=(raw:string)=>usdc(raw,6);

/** The USDC balance over time. Without a history of changes our own hourly readings are drawn, and said to be so. */
export function BalanceBox({address,overview}:{address:string;overview?:Read<WalletOverview>}){
  const [daily,setDaily]=useState(false),[days,setDays]=useState(0),changes=useData({kind:'balanceHistory',address}),byDay=useData(daily?{kind:'balanceByDay',address}:null),answer=daily?byDay:changes;
  const read=answer.data?balancePoints(answer.data.items):[],ours=!daily&&read.length<2?(overview?.data?.snapshots||[]).map(item=>({at:Date.parse(item.timestamp),raw:item.raw})).sort((a,b)=>a.at-b.at):[],hourly=ours.length>1,known=hourly?ours:read;
  const waiting=!known.length&&(answer.loading||!daily&&!!overview?.loading),silent=!hourly&&!answer.data&&answer.error&&answer.error.status!==404,/* Daily records are whole UTC days, so they are counted in whole UTC days too. */start=days?(daily?Math.floor(Date.now()/DAY)*DAY:Date.now())-days*DAY:0;
  const before=!daily&&!hourly?known.filter(point=>point.at<start).at(-1):undefined,shown=[...(before?[{at:start,raw:before.raw}]:[]),...known.filter(point=>point.at>=start)],first=known[0],balance=overview?.data?.balance;
  // Only a reading of this moment is told as "now".
  const now=balance?overview.error?undefined:balance.raw:hourly||answer.error||isStored(answer.data?.source)?undefined:known.at(-1)?.raw;
  return <Box title={known.length>1&&now!==undefined&&!daily?t('Bakiye {0} günü {1} idi, şimdi {2}',[dayOnly(first.at),amount(first.raw),amount(now)]):t('USDC bakiyesi')} note={known.length>1&&(hourly?t('Çarpan’ın saatlik okumaları, {0} kayıt',[whole(known.length)]):daily?t('Gün gün, {0} kayıt',[whole(known.length)]):t('Zincirdeki son {0} değişiklik',[whole(known.length)]))}>
    <div className="en-tools is-chart"><div className="tl-seg" role="group" aria-label={t('Grafik türü')}><button type="button" aria-pressed={!daily} onClick={()=>setDaily(false)}>{t('Son değişiklikler')}</button><button type="button" aria-pressed={daily} onClick={()=>{setDaily(true);if(days===1)setDays(7);}}>{t('Günlük')}</button></div>
      <div className="tl-seg" role="group" aria-label={t('Süre')}>{(daily?[7,30,0]:[1,7,30,0]).map(length=><button key={length} type="button" aria-pressed={days===length} onClick={()=>setDays(length)}>{length===1?t('24 saat'):length?t('{0} gün',[length]):t('Yüklenen')}</button>)}</div></div>
    {waiting?<Waiting lines={4}/>:silent?<Failed what={t('Bakiye geçmişi')} error={answer.error!} onRetry={answer.retry}/>:
      shown.length<2?<p className="en-note">{known.length<2?t('Grafik için en az iki bakiye kaydı gerekir.'):t('Bu sürede en az iki bakiye kaydı yok.')}</p>:<Chart key={`${daily}:${days}:${shown.length}`} points={shown} daily={daily}/>}
    {!hourly&&answer.data&&<SourceLine source={answer.data.source} fetchedAt={answer.data.fetchedAt} failed={!!answer.error}/>}
  </Box>;
}

const WIDTH=1000,HEIGHT=170;
/** A balance holds until its next change, so the line goes in steps. Arrow keys walk the points; the table has them all. */
function Chart({points,daily}:{points:Point[];daily:boolean}){
  const when=daily?fullDay:fullTime,day=(at:number)=>dayOnly(at,daily),id=useId(),area=useRef<HTMLDivElement>(null),[index,setIndex]=useState(points.length-1),[active,setActive]=useState(false);
  const from=points[0].at,span=Math.max(1,points.at(-1)!.at-from),highest=points.reduce((best,point)=>BigInt(point.raw)>BigInt(best.raw)?point:best),top=Math.max(1,Number(highest.raw)*1.08),x=(at:number)=>(at-from)/span*WIDTH,y=(raw:string)=>HEIGHT-1-Number(raw)/top*(HEIGHT-18);
  const line=points.slice(1).reduce((path,point)=>`${path}H${x(point.at).toFixed(1)}V${y(point.raw).toFixed(1)}`,`M0 ${y(points[0].raw).toFixed(1)}`),point=points[index],text=`${when(point.at)}: ${amount(point.raw)}`;
  const move=(event:PointerEvent)=>{const box=area.current!.getBoundingClientRect(),at=from+Math.max(0,Math.min(1,(event.clientX-box.left)/box.width))*span;setIndex(Math.max(0,points.filter(item=>item.at<=at).length-1));setActive(true);};
  const keys=(event:KeyboardEvent)=>{
    const next=({ArrowLeft:index-1,ArrowDown:index-1,ArrowRight:index+1,ArrowUp:index+1,Home:0,End:points.length-1} as Record<string,number>)[event.key];if(next===undefined)return;
    event.preventDefault();setIndex(Math.max(0,Math.min(points.length-1,next)));setActive(true);
  };
  return <><div className="en-chart" ref={area} role="slider" tabIndex={0} aria-label={t('Bakiye grafiği, ok tuşlarıyla gezilir')} aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={index+1} aria-valuetext={text} aria-describedby={id} onKeyDown={keys} onFocus={()=>setActive(true)} onBlur={()=>setActive(false)} onPointerMove={move} onPointerDown={move} onPointerLeave={()=>setActive(false)}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true"><line className="en-floor" x1="0" x2={WIDTH} y1={HEIGHT-1} y2={HEIGHT-1}/><path className="en-under" d={`${line}V${HEIGHT-1}H0Z`}/><path className="en-line" d={line}/>{active&&<line className="en-cursor" x1={x(point.at)} x2={x(point.at)} y1="0" y2={HEIGHT}/>}</svg>
      {active&&<span className="en-tip" style={{left:`clamp(0px, calc(${x(point.at)/WIDTH*100}% - 110px), calc(100% - 220px))`}}>{text}</span>}
    </div>
    <p className="en-axis" id={id}><span>{day(points[0].at)}: {amount(points[0].raw)}</span><span>{t('en yüksek {0}',[amount(highest.raw)])}</span><span>{day(points.at(-1)!.at)}: {amount(points.at(-1)!.raw)}</span></p>
    <details className="en-raw en-table"><summary>{t('Tablo olarak göster')}</summary><div tabIndex={0} role="region" aria-label={t('Bakiye tablosu')}><table><thead><tr><th scope="col">{t('Zaman')}</th><th scope="col">{t('Bakiye')}</th></tr></thead><tbody>{[...points].reverse().map((item,row)=><tr key={row}><td>{when(item.at)}</td><td>{amount(item.raw)}</td></tr>)}</tbody></table></div></details></>;
}
