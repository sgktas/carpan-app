import type {ReactNode} from 'react';
import {t,getLocale} from '../../../i18n/index';
import type {LiveSnapshot} from '../../../chain-explorer';
import {formatPercent,lastFullDay} from '../../../number-format';
import type {Day} from './useDailyTransactions';

const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'?value as Record<string,unknown>:{};
const amount=(value:unknown):number|null=>{const number=typeof value==='number'||typeof value==='string'&&value!==''?Number(value):NaN;return Number.isFinite(number)&&number>=0?number:null;};
const show=(value:number|null,digits=0)=>value===null?'—':value.toLocaleString(getLocale(),{maximumFractionDigits:digits});
export const dayName=(date:string)=>new Date(`${date}T00:00:00Z`).toLocaleDateString(getLocale(),{day:'numeric',month:'long',timeZone:'UTC'});

/** The network's own figures. One the source did not give is a dash. */
export function NetworkStrip({snapshot,head,days}:{snapshot:LiveSnapshot|null;head:number|null;days:Day[]|null}){
  const stats=record(snapshot?.stats),gas=record(stats.gas_prices),blockTime=amount(stats.average_block_time),use=amount(stats.network_utilization_percentage),day=lastFullDay(days||[],new Date());
  const cell=(label:string,value:ReactNode,kind='')=><div className={kind}><small>{label}</small><b>{value}</b></div>;
  return <section className="tl-strip" role="group" aria-label={t('Ağ durumu')}>
    <div className="tl-net"><img src="/images/networks/arc-network.svg" alt="" width="30" height="30"/><span>Arc<small>Mainnet</small></span></div>
    {cell(t('Son blok'),show(head),'tl-now')}
    {cell(t('Blok süresi'),blockTime===null?'—':t('{0} sn',[show(blockTime/1000,2)]))}
    <div className="tl-gas"><small>Gas, Gwei</small><span>{([['Yavaş',gas.slow],['Normal',gas.average],['Hızlı',gas.fast]] as const).map(([label,value])=><span key={label}>{t(label)} <b>{show(amount(value),2)}</b></span>)}</span></div>
    {cell('Gas',amount(gas.average)===null?'—':`${show(amount(gas.average))} Gwei`,'tl-gas-short')}
    {cell(t('Ağ kullanımı'),use===null?'—':formatPercent(use,getLocale(),1),'tl-wide')}
    {cell(day?t('{0} işlemi',[dayName(day.date)]):t('Son tam günün işlemi'),show(day?day.value:null),'tl-wide')}
    {cell(t('Toplam işlem'),show(amount(stats.total_transactions)),'tl-wide')}
    {cell(t('Toplam adres'),show(amount(stats.total_addresses)),'tl-wide')}
    {/* A page of its own, outside the router. */}
    <a className="tl-city" href="/city">{t('Şehir olarak izle')}</a>
  </section>;
}
