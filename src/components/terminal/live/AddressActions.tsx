import {useState,type ReactNode} from 'react';
import {Link} from 'react-router-dom';
import type {LiveTx} from '../../../chain-explorer';
import {txUrl} from '../../../entity-routes';
import {t} from '../../../i18n/index';
import {shortAddress} from '../../../tx-sentence';
import {AddressTools,tokenChoices,type Watching} from '../AddressTools';

/** The two addresses of a transaction, and what the reader can do next with one of them. */
export function AddressSides({tx,names,watching,children}:{tx:LiveTx;names:Record<string,string>;watching:Watching;children?:ReactNode}){
  const other=tx.to||tx.created,[side,setSide]=useState<'from'|'to'>('from'),address=side==='to'&&other?other:tx.from;
  const choice=(key:'from'|'to',label:string,value:string)=><button type="button" aria-pressed={side===key} onClick={()=>setSide(key)}>{t(label)} <b>{names[value]||shortAddress(value)}</b></button>;
  return <>
    <div className="tl-choose"><span>{t('Hangi adres?')}</span><span className="tl-seg">{choice('from','Gönderen',tx.from)}{other&&choice('to','Hedef',other)}</span></div>
    <AddressTools address={address} tokens={tokenChoices(tx.movements||[])} watching={watching}>{children}</AddressTools>
  </>;
}
export const AddressActions=({tx,names,watching}:{tx:LiveTx;names:Record<string,string>;watching:Watching})=><div className="tl-actions"><AddressSides tx={tx} names={names} watching={watching}>
  <Link className="tl-button" to={txUrl(tx.hash)}>{t('Tam sayfayı aç')}</Link>
  <a className="tl-button" href={`https://explorer.arc.io/tx/${tx.hash}`} target="_blank" rel="noopener noreferrer">{t('Arc Explorer’da aç')}</a>
</AddressSides></div>;
