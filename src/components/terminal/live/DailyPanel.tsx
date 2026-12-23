import {useMemo,useState,type KeyboardEvent} from 'react';
import {t,getLocale} from '../../../i18n/index';
import {dailyPanel,type Day} from '../../../live-panels';
import {dayName} from './NetworkStrip';

const count=(value:number)=>value.toLocaleString(getLocale());
/** Transactions of each finished day. Mouse, keyboard and table all give the exact figures. */
export function DailyPanel({days,failed}:{days:Day[]|null;failed:boolean}){
  const panel=useMemo(()=>dailyPanel(days||[],new Date()),[days]),[picked,setPicked]=useState<number|null>(null),[table,setTable]=useState(false);
  if(!panel)return <section className="tl-pane" aria-labelledby="tl-days-title"><h2 id="tl-days-title">{t('Günlük işlem')}</h2><p className="tl-none">{failed?t('Günlük sayılar alınamadı.'):days?t('Kayıt yok.'):t('Yükleniyor…')}</p></section>;
  const {days:list,last,peak}=panel,end=list.length-1,at=picked===null?end:Math.min(picked,end),shown=list[at],text=(day:Day)=>`${dayName(day.date)}: ${t('{0} işlem',[count(day.value)])}`;
  const key=(event:KeyboardEvent)=>{const next=event.key==='ArrowLeft'?at-1:event.key==='ArrowRight'?at+1:event.key==='Home'?0:event.key==='End'?end:null;if(next===null)return;event.preventDefault();setPicked(Math.max(0,Math.min(end,next)));};
  return <section className="tl-pane" aria-labelledby="tl-days-title">
    <header><h2 id="tl-days-title">{last===peak?t('Günlük işlem {0} günün zirvesinde: {1}',[list.length,count(last.value)]):t('Günlük işlem {0} zirvesinden sonra {1} düzeyine indi',[dayName(peak.date),count(last.value)])}</h2>
      <button type="button" className="tl-again" aria-pressed={table} onClick={()=>setTable(!table)}>{t('Tablo')}</button></header>
    {table?<div className="tl-table"><table><thead><tr><th scope="col">{t('Gün')}</th><th scope="col">{t('İşlem')}</th></tr></thead><tbody>{[...list].reverse().map(day=><tr key={day.date}><th scope="row">{dayName(day.date)}</th><td>{count(day.value)}</td></tr>)}</tbody></table></div>
      :<><p className="tl-small" aria-hidden="true">{text(shown)}</p>
        <div className="tl-days" role="slider" tabIndex={0} aria-label={t('Günlük işlem, gün seç')} aria-valuemin={0} aria-valuemax={end} aria-valuenow={at} aria-valuetext={text(shown)} onKeyDown={key} onPointerLeave={()=>setPicked(null)} onBlur={()=>setPicked(null)}>
          {list.map((day,index)=><span key={day.date} onPointerEnter={()=>setPicked(index)} onPointerDown={()=>setPicked(index)}><i className={index===at?'is-on':day===peak||day===last?'is-key':''} style={{height:`${day.value/peak.value*100}%`}}/></span>)}</div>
        <div className="tl-axis" aria-hidden="true"><span>{dayName(list[0].date)}</span><span>{t('Zirve')} {count(peak.value)}</span><span>{dayName(last.date)}</span></div></>}
  </section>;
}
