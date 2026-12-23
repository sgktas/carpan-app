import {api} from '../../../api';
import {addressOf} from '../../../entity-data';
import {t} from '../../../i18n/index';
import {shortAddress} from '../../../tx-sentence';
import {useWatching} from '../live/useWatching';
import type {Subject} from './AddressHead';
import {ContractView} from './ContractView';
import {Head,Waiting} from './frame';
import {useData,useRead} from './reads';
import {TokenView} from './TokenView';
import {WalletView} from './WalletView';

/** One page for every address. The explorer tells what it is; when it is silent, our own reading of the address code does. */
export function AddressView({address}:{address:string}){
  const answer=useData({kind:'address',address}),watching=useWatching(),read=answer.data?.detail?addressOf(answer.data.detail):null,settled=!!read||!!answer.data||!!answer.error;
  const overview=useRead(settled&&(!read||read.kind==='wallet')?`overview:${address}`:null,()=>api.arcWalletOverview(address)),type=overview.data?.accountType;
  const kind=read?.kind??(type==='contract'?'contract':type?'wallet':null);
  if(!settled||!read&&overview.loading&&!overview.data)return <><Head kind={t('Adres')} title={shortAddress(address)} id={address} explorer={`address/${address}`}/><Waiting lines={8}/></>;
  const subject:Subject={address,kind,read,answer,overview,watching};
  return kind==='token'?<TokenView subject={subject}/>:kind==='contract'?<ContractView subject={subject}/>:<WalletView subject={subject}/>;
}
