import {typedAddress} from './wallet-page';

/** The address a reader chose to look at, remembered in this browser only. */
const KEY='carpan.wallet-look';
export function readLook():string|null{try{return typedAddress(localStorage.getItem(KEY)||'');}catch{return null;/* Private browsing */}}
export function saveLook(address:string|null){try{if(address)localStorage.setItem(KEY,address);else localStorage.removeItem(KEY);}catch{/* It is shown now, only not remembered. */}}
