import {ListFilter} from 'lucide-react';
import {useSearchParams} from 'react-router-dom';
import {ARC_USDC} from '../../../arc-wallet';
import {ApiError} from '../../../api';
import {partyNames,usdcPeers} from '../../../entity-data';
import {t} from '../../../i18n/index';
import {partyName} from '../../../live-history';
import {shortAddress} from '../../../tx-sentence';
import {WalletBridgeResearch} from '../../BridgeResearch';
import {AddressHead,type Subject} from './AddressHead';
import {BalanceBox} from './BalanceChart';
import {AddressLink,Box,RawRecord,ReadNotes,SourceLine,Strip} from './frame';
import {shortTime,usdc,whole} from './format';
import {useContextRefresh,useData} from './reads';
import {Assets,Deployed,Events,Internals,Nfts,Projects,Transactions} from './sections';
import {EntityTabs} from './tabs';
import {TransferPanel} from './TransferPanel';
import {NO_FILTER,useTokenChoices,useTransferFilters,useTransfers} from './transfers';

const ratio=(part:bigint,all:bigint)=>all?Number(part*1000n/all)/10:0;

/** What a wallet holds, what moved and whom it deals with. */
export function WalletView({subject}:{subject:Subject}){
  const {address,read,answer,overview,watching}=subject,[,setParams]=useSearchParams(),{filters,setFilters}=useTransferFilters();
  const all=useTransfers(address,NO_FILTER),counters=useData({kind:'counters',address}),items=all.data?.items||[],tokens=useTokenChoices(address,items,'all'),names=partyNames([]),count=counters.data?.detail;
  const delegate=read?.delegate||overview.data?.delegationAddress||null,gone=!answer.data&&answer.error?.status===404,balance=overview.data?.balance,native=typeof answer.data?.detail?.coin_balance==='string'?answer.data.detail.coin_balance:null;
  const known=(value:unknown)=>counters.loading&&!counters.data?'…':whole(value),peers=usdcPeers(items),largest=peers.reduce((most,peer)=>{const sum=peer.incoming+peer.outgoing;return sum>most?sum:most;},0n);
  const seen=watching.news(address)?.lastSeen,refresh=useContextRefresh(),unread=!balance&&native===null&&!overview.loading;
  // On a phone the list stands far above this box, so the focus goes there.
  const only=(peer:string)=>{setFilters(old=>({...old,peer}));document.getElementById('en-tab-transfers')?.focus();setParams(old=>{const next=new URLSearchParams(old);next.delete('tab');return next;},{replace:true});};
  return <>
    <AddressHead subject={subject} kind={delegate?t('Kod yetkisi vermiş cüzdan'):subject.kind?t('Cüzdan'):t('Adres')} title={read?.name||partyName(address,overview.data)||shortAddress(address)} tokens={tokens} flowToken={ARC_USDC}
      lead={delegate?<>{t('Bu cüzdan, işlemlerini yürütmesi için bir programa yetki vermiş (EIP-7702). Program:')} <AddressLink address={delegate} names={names}/></>:gone?t('Bu adreste henüz işlem yok. Kaynakta kaydı bulunmuyor.'):null}/>
    <Strip facts={[[t('USDC bakiyesi'),balance?usdc(balance.raw,6):overview.loading?'…':usdc(native),balance?t('blok {0}',[whole(balance.block)]):native!==null&&!overview.loading&&t('kaynağın kaydı, {0}',[shortTime(answer.data?.fetchedAt)])],[t('Gönderdiği işlem'),known(count?.transactions_count)],[t('Token hareketi'),known(count?.token_transfers_count)],[t('Son hareket'),all.loading&&!all.data?'…':shortTime(items[0]?.timestamp)]]}/>
    <ReadNotes reads={[(unread||!!balance&&!!overview.error)&&[t('USDC bakiyesi'),{data:balance?{fetchedAt:balance.timestamp}:null,error:overview.error||new ApiError('',503),loading:overview.loading,retry:overview.error?overview.retry:refresh}],[t('İşlem sayıları'),counters]]}/>
    <div className="en-core"><div>
      <BalanceBox address={address} overview={overview}/>
      <div className="en-older"><WalletBridgeResearch address={address}/></div>
      <EntityTabs label={t('Adresin bölümleri')} tabs={[
        {key:'transfers',also:'held',label:t('Hareketler'),count:count?whole(count.token_transfers_count):null,body:()=><TransferPanel address={address} filters={filters} onFilters={setFilters} all={all} seen={seen}/>},
        {key:'transactions',label:t('İşlemler'),body:()=><Transactions address={address} seen={seen}/>},
        {key:'assets',label:t('Varlıklar'),body:()=><Assets address={address}/>},
        {key:'nfts',label:t('NFT’ler'),body:()=><Nfts address={address}/>},
        {key:'deployed',label:t('Kurduğu kontratlar'),body:()=><Deployed address={address}/>},
        {key:'internals',label:t('İç çağrılar'),body:()=><Internals address={address}/>},
        {key:'events',label:t('Olaylar'),body:()=><Events address={address} seen={seen}/>},
      ]}/>
    </div><aside>
      {!!peers.length&&<Box title={t('En çok kiminle')}><ul className="en-bars">{peers.map(peer=><li key={peer.address}><span><AddressLink address={peer.address} names={names}/></span><button type="button" className="en-icon" aria-pressed={filters.peer===peer.address} aria-label={t('Yalnız bunu göster: {0}',[shortAddress(peer.address)])} title={t('Yalnız bunu göster')} onClick={()=>only(filters.peer===peer.address?'':peer.address)}><ListFilter size={16} aria-hidden="true"/></button>
        <u aria-hidden="true"><i className="is-out" style={{width:`${ratio(peer.outgoing,largest)}%`}}/><i className="is-in" style={{width:`${ratio(peer.incoming,largest)}%`}}/></u><small>{[peer.outgoing&&t('{0} çıktı',[usdc(String(peer.outgoing),6)]),peer.incoming&&t('{0} girdi',[usdc(String(peer.incoming),6)])].filter(Boolean).join(', ')}</small></li>)}</ul>
        <p className="en-note">{t('Yüklenen {0} hareketteki USDC. Bir adresle işlem yapmak, sahibini göstermez.',[whole(items.length)])}</p></Box>}
      <Projects address={address}/>
    </aside></div>
    {answer.data?.detail&&<RawRecord value={answer.data.detail}/>}
    {answer.data&&<SourceLine source={answer.data.source} fetchedAt={answer.data.fetchedAt} failed={!!answer.error}/>}
  </>;
}
