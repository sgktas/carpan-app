import {useEffect,useRef,type ReactNode} from 'react';
import {X} from 'lucide-react';
import {t} from '../../../i18n/index';

/** On a phone the detail comes up from the bottom. Escape, a press outside and the button close it; the browser gives the focus back to what opened it. */
export function Sheet({title,onClose,children}:{title:string;onClose():void;children:ReactNode}){
  const box=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=box.current!,back=document.activeElement as HTMLElement|null;dialog.showModal();return()=>{dialog.close();back?.focus({preventScroll:true});};},[]);
  return <dialog ref={box} className="tl-sheet" aria-label={title} onCancel={event=>{event.preventDefault();onClose();}} onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
    <div><header><b>{title}</b><button type="button" className="sh-icon" aria-label={t('Kapat')} onClick={onClose}><X size={20}/></button></header>{children}</div>
  </dialog>;
}
