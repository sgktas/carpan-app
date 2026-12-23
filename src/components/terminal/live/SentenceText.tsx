import {Fragment,type ReactNode} from 'react';
import {t,getLocale} from '../../../i18n/index';
import {movementText,shortAddress,type SentencePart,type TxSentence} from '../../../tx-sentence';

function part(item:SentencePart,names:Record<string,string>):ReactNode{
  if(item.type==='address')return <b className="tl-who" title={item.address}>{names[item.address]||shortAddress(item.address)}</b>;
  if(item.type==='count')return <b>{item.value.toLocaleString(getLocale())}</b>;
  return <b>{movementText(item.movement,getLocale())}</b>;
}
/** A sentence with its addresses and amounts in place. */
export function SentenceText({sentence,names}:{sentence:TxSentence;names:Record<string,string>}){
  return <>{t(sentence.template).split(/\{(\d)\}/).map((piece,index)=><Fragment key={index}>{index%2?part(sentence.parts[Number(piece)],names):piece}</Fragment>)}</>;
}
