import {useEffect,useRef,type KeyboardEvent,type ReactNode} from 'react';
import {useSearchParams} from 'react-router-dom';

export type EntityTab={key:string;label:string;/** Only a number that is already known; a closed section is not read for it. */count?:string|null;/** Another key that opens it. */also?:string;body():ReactNode};
/** The open section lives in the address (`?tab=`), so a link opens the same view. Only the open one is drawn, and so read. */
export function EntityTabs({label,tabs,start=tabs[0].key}:{label:string;tabs:EntityTab[];/** The section that opens when the address names none. */start?:string}){
  const [params,setParams]=useSearchParams(),asked=params.get('tab'),active=tabs.find(tab=>asked!==null&&(tab.key===asked||tab.also===asked))||tabs.find(tab=>tab.key===start)||tabs[0],list=useRef<HTMLDivElement>(null);
  const open=(key:string)=>setParams(old=>{const next=new URLSearchParams(old);if(key===start)next.delete('tab');else next.set('tab',key);return next;},{replace:true});
  // On a phone the open tab may stand outside the visible part of the strip.
  useEffect(()=>{const strip=list.current,button=strip?.querySelector<HTMLElement>('[aria-selected=true]');if(strip&&button&&(button.offsetLeft<strip.scrollLeft||button.offsetLeft+button.offsetWidth>strip.scrollLeft+strip.clientWidth))strip.scrollLeft=button.offsetLeft-16;},[active.key]);
  // The arrows only walk: every section has a paid read, so it opens with Enter or Space.
  const move=(event:KeyboardEvent)=>{
    const at=tabs.findIndex(tab=>`en-tab-${tab.key}`===(event.target as HTMLElement).id),next=event.key==='ArrowRight'?at+1:event.key==='ArrowLeft'?at-1:event.key==='Home'?0:event.key==='End'?tabs.length-1:null;
    if(next===null)return;
    event.preventDefault();document.getElementById(`en-tab-${tabs[(next+tabs.length)%tabs.length].key}`)?.focus();
  };
  return <section className="en-tabbed">
    <div className="tl-tabs en-tabs" role="tablist" aria-label={label} ref={list} onKeyDown={move}>{tabs.map(tab=><button key={tab.key} type="button" role="tab" id={`en-tab-${tab.key}`} aria-controls="en-panel" aria-selected={tab===active} tabIndex={tab===active?0:-1} onClick={()=>open(tab.key)}>{tab.label}{tab.count&&<> <small>{tab.count}</small></>}</button>)}</div>
    <div role="tabpanel" id="en-panel" aria-labelledby={`en-tab-${active.key}`} key={active.key}>{active.body()}</div>
  </section>;
}
