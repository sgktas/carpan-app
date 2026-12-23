import type {KeyboardEvent} from 'react';
import {t} from '../../../i18n/index';

export type LiveTab='tx'|'blocks'|'contracts'|'transfers'|'tokens'|'bridge';
export const TAB_LABELS:Record<LiveTab,string>={tx:'İşlemler',blocks:'Bloklar',contracts:'Kontratlar',transfers:'Token transferleri',tokens:'Tokenlar',bridge:'Köprü'};
const KEY='carpan.terminal.home-tab.v2';
export const readTab=():LiveTab=>{try{const value=window.localStorage.getItem(KEY);return value&&Object.keys(TAB_LABELS).includes(value)?value as LiveTab:'tx';}catch{return 'tx';}};
export const saveTab=(tab:LiveTab)=>{try{window.localStorage.setItem(KEY,tab);}catch{/* Only a preference. */}};

export function LiveTabs({tabs,active,onChange}:{tabs:LiveTab[];active:LiveTab;onChange(tab:LiveTab):void}){
  const move=(event:KeyboardEvent)=>{
    const at=tabs.indexOf(active),next=event.key==='ArrowRight'?at+1:event.key==='ArrowLeft'?at-1:event.key==='Home'?0:event.key==='End'?tabs.length-1:null;
    if(next===null)return;
    event.preventDefault();const tab=tabs[(next+tabs.length)%tabs.length];onChange(tab);document.getElementById(`tl-tab-${tab}`)?.focus();
  };
  return <div className="tl-tabs" role="tablist" aria-label={t('Canlı Arc ağı')} onKeyDown={move}>{tabs.map(tab=><button key={tab} type="button" role="tab" id={`tl-tab-${tab}`} aria-controls="tl-panel" aria-selected={tab===active} tabIndex={tab===active?0:-1} onClick={()=>onChange(tab)}>{t(TAB_LABELS[tab])}</button>)}</div>;
}
