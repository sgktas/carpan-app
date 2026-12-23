import {Fragment,type ReactNode} from 'react';
import {t,getLocale} from '../../../i18n/index';
import type {TxMovement} from '../../../chain-explorer';
import {movementText,nameWarning,shortAddress,type SentencePart,type TxSentence} from '../../../tx-sentence';

export const Who=({address,names}:{address:string;names:Record<string,string>})=><b className="tl-who" title={address}>{names[address]||shortAddress(address)}</b>;
export function NameWarning({movement}:{movement:Pick<TxMovement,'symbol'|'trusted'>}){const warning=nameWarning(movement);return warning&&<span className="tl-warn">{t(warning.text,warning.values)}</span>;}

function part(item:SentencePart,names:Record<string,string>,who?:(address:string)=>ReactNode):ReactNode{
  if(item.type==='address')return who?who(item.address):<Who address={item.address} names={names}/>;
  if(item.type==='count')return <b>{item.value.toLocaleString(getLocale())}</b>;
  return <b>{movementText(item.movement,getLocale())}</b>;
}
/** A sentence with its addresses and amounts in place; a token with a doubtful name brings its warning.
 *  `who` draws the addresses another way: as links, where the sentence does not stand inside a button. */
export function SentenceText({sentence,names,who}:{sentence:TxSentence;names:Record<string,string>;who?(address:string):ReactNode}){
  const doubtful=sentence.parts.flatMap(item=>item.type==='amount'&&!item.movement.trusted?[item.movement]:[]);
  return <>{t(sentence.template).split(/\{(\d)\}/).map((piece,index)=><Fragment key={index}>{index%2?part(sentence.parts[Number(piece)],names,who):piece}</Fragment>)}{doubtful.map(item=><Fragment key={item.token}> <NameWarning movement={item}/></Fragment>)}</>;
}
