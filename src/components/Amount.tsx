import {getLocale} from '../i18n/index';
import {compactAmount} from '../display-amount';

/** A table amount: short to read, exact in the title. */
export function Amount({raw,decimals}:{raw:string;decimals:number}){
  const {short,full}=compactAmount(raw,decimals,getLocale());
  return <span data-amount title={full}>{short}</span>;
}
