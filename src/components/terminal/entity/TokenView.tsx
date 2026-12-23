import {ARC_USDC} from '../../../arc-wallet';
import {holderShares,longName,partyNames,tokenOf,type HolderShare} from '../../../entity-data';
import {getLocale,t} from '../../../i18n/index';
import {formatPercent} from '../../../number-format';
import {amountText,shortAddress,tokenLabel} from '../../../tx-sentence';
import {NameWarning} from '../live/SentenceText';
import {AddressHead,type Subject} from './AddressHead';
import {CodeSection} from './CodeSection';
import {contractFacts,Footer,proxyLead,useProfile} from './ContractView';
import {AddressLink,Box,Facts,ReadNotes,Strip,type Names} from './frame';
import {price,whole} from './format';
import {useData,useRows} from './reads';
import {Label,PagedList,Rows,type RowPages} from './rows';
import {Assets,Callers,Events,Internals,NftFinder,NftRows,Nfts,Projects,TokenTransferRows} from './sections';
import {EntityTabs} from './tabs';
import {TransferPanel} from './TransferPanel';
import {useTransferFilters} from './transfers';

const percent=(value:number,digits=1)=>value>0&&value<.01?`<${formatPercent(.01,getLocale(),2)}`:formatPercent(value,getLocale(),digits),TOP=10;
const readAt=(read:Subject['answer'])=>read.data?.fetchedAt||'';

/** Price, supply on Arc, and in how many hands it is. A token is a contract too, so its sections follow. */
export function TokenView({subject}:{subject:Subject}){
  const {address,read,answer,watching}=subject,{asked,filters,setFilters}=useTransferFilters(),own=useData({kind:'token',token:address}),counters=useData({kind:'tokenCounters',token:address}),profile=useProfile(address);
  // Both answers carry the token; the newer reading is shown, and only that one is told to be old.
  const given=answer.data?.detail?.token as Record<string,unknown>|null|undefined,newer=!!given&&readAt(answer)>readAt(own),shown=newer?answer:own,info:Record<string,unknown>=newer?{...own.data?.detail,...given}:{...given,...own.data?.detail},seen=watching.news(address)?.lastSeen,token=tokenOf({...info,address_hash:address})!,type=typeof info.type==='string'?info.type:read?.token?.type||'',nft=/^ERC-(721|1155)$/.test(type);
  const holders=useRows(nft?null:{kind:'holders',token:address}),transfers=useRows({kind:'transfers',token:address}),supply=typeof info.total_supply==='string'?info.total_supply:null,count=counters.data?.detail,many=count?.token_holders_count??info.holders_count,name=longName(address,info),wait=own.loading&&!own.data;
  const supplied=supply===null?wait?'…':'—':nft?whole(supply):token.decimals===null?'—':<>{amountText({raw:supply,decimals:token.decimals,symbol:''},getLocale())} {tokenLabel(token)}</>,shares=holders.data?holderShares(holders.data.items,supply):[],names=holders.data?partyNames(holders.data.items.map(row=>row.data.address)):{};
  return <>
    <AddressHead subject={subject} kind={type?t('Token, {0}',[type]):'Token'} title={<>{tokenLabel(token)}<NameWarning movement={token}/>{name&&<> <small>{name}</small></>}</>} tokens={[{token:ARC_USDC,label:'USDC'},...(!nft&&token.decimals!==null&&address!==ARC_USDC?[{token:address,label:tokenLabel(token)}]:[])]} flowToken={nft?ARC_USDC:address} lead={proxyLead(read?.proxy)}/>
    <Strip facts={[!nft&&[t('Fiyat'),price(info.exchange_rate)||(wait?'…':t('Fiyatı bilinmiyor'))],[t('Arc’taki arz'),supplied],[t('Sahip'),counters.loading&&!count&&many==null?'…':whole(many)],[t('Transfer'),counters.loading&&!count?'…':whole(count?.transfers_count)]]}/>
    <ReadNotes reads={[[count?.token_holders_count==null&&many!=null?t('Fiyat, arz ve sahip sayısı'):t('Fiyat ve arz'),shown],[count||many==null?t('Sahip ve transfer sayısı'):t('Transfer sayısı'),counters],!nft&&shares[0]?.percent!=null&&[t('Sahiplerin arzdaki payı'),holders]]}/>
    <div className="en-core"><div>
      {!nft&&<Concentration shares={shares} names={names} holders={many==null||Number(many)<shares.length?null:Number(many)} whole_={!!holders.data&&!holders.data.nextCursor}/>}
      <EntityTabs label={t('Tokenın bölümleri')} start={asked&&asked!==address?'held':'transfers'} tabs={[
        {key:'transfers',label:t('Transferler'),count:count?whole(count.transfers_count):null,body:()=><PagedList pages={transfers} what={t('Transferler')} none={t('Bu tokenın transferi yok.')}>{data=><TokenTransferRows rows={data.items} self={address} seen={seen}/>}</PagedList>},
        nft?{key:'instances',label:t('Kimlikler'),body:()=><Instances token={address}/>}:{key:'holders',label:t('Sahipler'),count:many==null?null:whole(many),body:()=><Holders pages={holders} supply={supply} decimals={token.decimals} names={names}/>},
        ...(nft?[{key:'holders',label:t('Sahipler'),count:many==null?null:whole(many),body:()=><NftHolders token={address}/>}]:[]),
        {key:'transactions',label:t('Kontrat işlemleri'),body:()=><ContractCalls address={address} seen={seen}/>},
        {key:'held',label:t('Kontratın hareketleri'),body:()=><TransferPanel address={address} filters={filters} onFilters={setFilters} seen={seen}/>},
        {key:'events',label:t('Olaylar'),body:()=><Events address={address} seen={seen}/>},
        {key:'assets',label:t('Varlıklar'),body:()=><Assets address={address} chart/>},
        {key:'nfts',label:t('NFT’ler'),body:()=><Nfts address={address}/>},
        {key:'internals',label:t('İç çağrılar'),body:()=><Internals address={address}/>},
        {key:'code',label:t('Kaynak kodu'),body:()=><CodeSection address={address} proxy={read?.proxy}/>},
      ]}/>
    </div><aside>
      <Projects address={address} profile={profile}/>
      <Box title={t('Künye')}><Facts facts={[!nft&&[t('Ondalık'),whole(token.decimals)],...contractFacts(subject,profile)]}/></Box>
    </aside></div>
    <Footer {...subject}/>
  </>;
}

/** How much of the supply the largest holders have. Drawn only when the supply and the holders were both read. */
function Concentration({shares,names,holders,whole_:complete}:{shares:HolderShare[];names:Names;/** null = not known */holders:number|null;whole_:boolean}){
  const first=shares[0],known=shares.slice(0,TOP);
  if(!first||known.some(share=>share.percent===null)||shares.length<TOP&&!complete)return null;
  const sum=known.reduce((total,share)=>total+share.percent!,0),next=Math.max(0,sum-first.percent!),rest=Math.max(0,100-sum),others=complete&&shares.length<=TOP?0:holders!==null&&Number.isFinite(holders)?Math.max(0,holders-known.length):null,who=names[first.address]||shortAddress(first.address),part=percent(first.percent!);
  return <Box title={first.contract===true?t('Arc’taki arzın {0} kadarı tek kontratta, {1}',[part,who]):first.contract===false?t('Arc’taki arzın {0} kadarı tek cüzdanda, {1}',[part,who]):t('Arc’taki arzın {0} kadarı tek adreste, {1}',[part,who])}>
    <div className="en-share" aria-hidden="true"><i style={{flexGrow:first.percent!}}/>{known.length>1&&<i style={{flexGrow:next}}/>}{others!==0&&<i style={{flexGrow:rest}}/>}</div>
    <div className="en-keys"><span><i/><AddressLink address={first.address} names={names}/> {part}</span>{known.length>1&&<span><i/>{t('Sonraki {0} adres',[whole(known.length-1)])} {percent(next)}</span>}{others!==0&&<span><i/>{others===null?t('Kalan adresler'):t('Kalan {0} adres',[whole(others)])} {percent(rest)}</span>}</div>
    {first.contract!==false&&<p className="en-note">{t('Bir kontrattaki miktar, onu kullanan çok sayıda kişiye ait olabilir.')}</p>}
  </Box>;
}

const Holders=({pages,supply,decimals,names}:{pages:RowPages;supply:string|null;decimals:number|null;names:Names})=><PagedList pages={pages} what={t('Sahipler')} none={t('Bu tokenın sahibi yok.')}>{data=><Rows cols="minmax(0,1fr) 100px 200px 90px" heads={[t('Adres'),t('Tür'),`>${t('Miktar')}`,`>${t('Pay')}`]}>
  {holderShares(data.items,supply).map(share=><li className="en-row" key={share.address}><span className="en-main"><AddressLink address={share.address} names={names}/></span><span className="en-wide en-quiet">{share.contract===null?'—':share.contract?t('Kontrat'):t('Cüzdan')}</span><b className="en-value">{decimals===null?'—':amountText({raw:share.raw,decimals,symbol:''},getLocale())}</b><span className="en-second en-number en-quiet">{share.percent===null?'—':percent(share.percent,2)}</span></li>)}
</Rows>}</PagedList>;
function NftHolders({token}:{token:string}){
  const pages=useRows({kind:'holders',token});
  return <PagedList pages={pages} what={t('Sahipler')} none={t('Bu tokenın sahibi yok.')}>{data=><Rows cols="minmax(0,1fr) 100px 140px" heads={[t('Adres'),t('Tür'),`>${t('Adet')}`]}>{holderShares(data.items,null).map((share,index)=><li className="en-row" key={`${share.address}:${index}`}><span className="en-main"><AddressLink address={share.address} names={partyNames(data.items.map(row=>row.data.address))}/></span><span className="en-second en-quiet">{share.contract===null?'—':share.contract?t('Kontrat'):t('Cüzdan')}</span><b className="en-value"><Label>{t('Adet')}</Label>{whole(share.raw)}</b></li>)}</Rows>}</PagedList>;
}
function Instances({token}:{token:string}){
  const pages=useRows({kind:'tokenInstances',token});
  return <><NftFinder token={token}/><PagedList pages={pages} what={t('Kimlikler')} none={t('Kaynak bu token için kimlik bildirmedi.')}>{data=><NftRows rows={data.items} collection={token}/>}</PagedList></>;
}
function ContractCalls({address,seen}:{address:string;seen?:number|null}){return <Callers pages={useRows({kind:'transactions',address})} seen={seen}/>;}
