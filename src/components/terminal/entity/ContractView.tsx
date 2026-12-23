import type {ReactNode} from 'react';
import {api} from '../../../api';
import {ARC_USDC} from '../../../arc-wallet';
import {callSummary,canChange,partyNames,type ReadAddress} from '../../../entity-data';
import {t} from '../../../i18n/index';
import {shortAddress} from '../../../tx-sentence';
import type {ArcContractProfile} from '../../../types';
import {AddressHead,type Subject} from './AddressHead';
import {CodeSection} from './CodeSection';
import {AddressLink,Box,Facts,RawRecord,ReadNotes,SourceLine,Strip,TxLink,type Fact} from './frame';
import {fullTime,shortTime,usdc,whole} from './format';
import {isStored,useAfterAddress,useData,useRead,useRows,type Read} from './reads';
import {Assets,Callers,Deployed,Events,Internals,Nfts,Projects,readTransactions} from './sections';
import {EntityTabs} from './tabs';
import {TransferPanel} from './TransferPanel';
import {useTokenChoices,useTransferFilters} from './transfers';

export const sourceState=(verified:boolean|null|undefined)=>verified===true?t('Kaynak kodu doğrulandı'):verified===false?t('Kaynak kodu doğrulanmadı'):t('Bilinmiyor');
/** A proxy passes its calls to other code; that code is what really runs. */
export function proxyLead(proxy:ReadAddress['proxy']|undefined):ReactNode{
  if(!proxy)return null;
  const names=Object.fromEntries(proxy.targets.flatMap(target=>target.name?[[target.address,target.name]]:[])),open=canChange(proxy.type);
  return <>{t('Vekil kontrat: çağrıları başka bir adresteki koda iletir. Kod adresi:')} {proxy.targets.map((target,index)=><span key={target.address}>{index?', ':''}<AddressLink address={target.address} names={names}/></span>)}.{open!==null&&<> {open?t('Bu türde kod sonradan değiştirilebilir.'):t('Bu türde kod adresi sabittir.')}</>}</>;
}
export const useProfile=(address:string)=>useRead(`profile:${address}`,useAfterAddress(address)(()=>api.arcContractProfile(address)));
/** What contracts and tokens have in common. Our own profile fills only its own lines; when it is silent they are dashes. */
export function contractFacts({read,answer,overview}:Subject,profile:Read<ArcContractProfile>):Fact[]{
  const own=profile.data,creator=read?.creator||own?.deployerAddress?.toLowerCase(),made=read?.creationTx||own?.deploymentTransactionHash,wait=profile.loading&&!own?'…':null,detail=answer.data?.detail,native=detail?.coin_balance,balance=overview.data?.balance;
  return [[t('Kuran'),creator?<AddressLink key="creator" address={creator} names={partyNames([])}/>:wait||'—'],[t('Kurulum işlemi'),made?<TxLink key="made" hash={made}/>:wait||'—'],[t('Kurulum zamanı'),wait||fullTime(own?.deployedAt)],
    [t('USDC bakiyesi'),typeof native==='string'?usdc(native):usdc(balance?.raw,6),typeof native==='string'?(!!answer.error||isStored(answer.data?.source))&&t('kaynağın kaydı, {0}',[shortTime(answer.data?.fetchedAt)]):balance&&t('blok {0}',[whole(balance.block)])],[t('Kaynak kodu'),sourceState(read?.verified??own?.sourceVerified),t('Doğrulama, güvenli demek değildir.')],[t('Vekil türü'),read?.proxy?.type||(typeof detail?.proxy_type==='string'?detail.proxy_type:read?t('Vekil değil'):'—')],[t('Takipçi'),wait||whole(own?.followerCount)]];
}
export const Footer=({answer}:Subject)=><>{answer.data?.detail&&<RawRecord value={answer.data.detail}/>}{answer.data&&<SourceLine source={answer.data.source} fetchedAt={answer.data.fetchedAt} failed={!!answer.error}/>}</>;

const lasted=(seconds:number)=>seconds<120?t('{0} saniyede',[whole(Math.round(seconds))]):seconds<7200?t('{0} dakikada',[whole(Math.round(seconds/60))]):seconds<172_800?t('{0} saatte',[whole(Math.round(seconds/3600))]):t('{0} günde',[whole(Math.round(seconds/86_400))]);

/** Who calls a contract, and what for. */
export function ContractView({subject}:{subject:Subject}){
  const {address,read,watching,answer,overview}=subject,/* Used only where the explorer gives no balance. */balance=typeof answer.data?.detail?.coin_balance==='string'?null:overview.data?.balance,{asked,filters,setFilters}=useTransferFilters(),pages=useRows({kind:'transactions',address}),counters=useData({kind:'counters',address}),profile=useProfile(address),tokens=useTokenChoices(address,[],'all');
  const seen=watching.news(address)?.lastSeen,count=counters.data?.detail,known=(value:unknown)=>counters.loading&&!counters.data?'…':whole(value),{txs}=pages.data?readTransactions(pages.data):{txs:[]},calls=callSummary(txs),most=calls.methods[0]?.[1]||1;
  return <>
    <AddressHead subject={subject} kind={t('Kontrat')} title={read?.name||shortAddress(address)} tokens={tokens} flowToken={ARC_USDC} lead={proxyLead(read?.proxy)}/>
    <Strip facts={[[t('Aldığı işlem'),known(count?.transactions_count)],[t('Token hareketi'),known(count?.token_transfers_count)],[t('Kaynak kodu'),sourceState(read?.verified??profile.data?.sourceVerified)],
      !!txs.length&&[t('Son {0} çağrı',[whole(txs.length)]),calls.seconds===null?t('{0} ayrı adresten',[whole(calls.callers)]):lasted(calls.seconds),calls.seconds!==null&&t('{0} ayrı adresten',[whole(calls.callers)])]]}/>
    <ReadNotes reads={[!!balance&&!!overview.error&&[t('USDC bakiyesi'),{data:{fetchedAt:balance.timestamp},error:overview.error,loading:overview.loading,retry:overview.retry}],[t('İşlem sayıları'),counters]]}/>
    <div className="en-core"><div><EntityTabs label={t('Adresin bölümleri')} start={asked?'transfers':'transactions'} tabs={[
      {key:'transactions',label:t('İşlemler'),count:count?whole(count.transactions_count):null,body:()=><Callers pages={pages} seen={seen}/>},
      {key:'transfers',also:'held',label:t('Token hareketleri'),count:count?whole(count.token_transfers_count):null,body:()=><TransferPanel address={address} filters={filters} onFilters={setFilters} seen={seen}/>},
      {key:'events',label:t('Olaylar'),body:()=><Events address={address} seen={seen}/>},
      {key:'assets',label:t('Varlıklar'),body:()=><Assets address={address} chart/>},
      {key:'nfts',label:t('NFT’ler'),body:()=><Nfts address={address}/>},
      {key:'internals',label:t('İç çağrılar'),body:()=><Internals address={address}/>},
      {key:'deployed',label:t('Kurduğu kontratlar'),body:()=><Deployed address={address}/>},
      {key:'code',label:t('Kaynak kodu'),body:()=><CodeSection address={address} proxy={read?.proxy}/>},
    ]}/></div><aside>
      {!!txs.length&&<Box title={t('Ne için çağrılıyor')}><ul className="en-bars">{calls.methods.slice(0,8).map(([method,times])=><li key={method}><b>{method||(method===null?t('Düz transfer'):t('Kontrat kurulumu'))}</b><span>{t('{0} çağrı',[whole(times)])}</span><u aria-hidden="true"><i style={{width:`${times/most*100}%`}}/></u></li>)}</ul><p className="en-note">{t('Son {0} işlem.',[whole(txs.length)])} {calls.failed?t('Başarısız olan: {0}.',[whole(calls.failed)]):t('Hiçbiri başarısız değil.')}</p></Box>}
      <Box title={t('Künye')}><Facts facts={contractFacts(subject,profile)}/></Box>
      <Projects address={address} profile={profile}/>
    </aside></div>
    <Footer {...subject}/>
  </>;
}
