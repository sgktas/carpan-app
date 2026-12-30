import {Clock3} from 'lucide-react';
import {useSearchParams} from 'react-router-dom';
import type {ExplorerRow,LiveTx,TxMovement} from '../../../chain-explorer';
import {addressIn,movementOf,partyNames,tokenOf,transactionOf} from '../../../entity-data';
import {isAddress} from '../../../entity-routes';
import {getLocale,t} from '../../../i18n/index';
import {record,text,traceAmount} from '../../../explorer-presentation';
import {amountText,describeTransaction,failureReason,netResult,plainCall} from '../../../tx-sentence';
import {BridgeTransactionResearch} from '../../BridgeResearch';
import {TransactionPaymentAnalysis} from '../../TransactionPaymentAnalysis';
import {AddressSides} from '../live/AddressActions';
import {SentenceText} from '../live/SentenceText';
import {useWatching} from '../live/useWatching';
import {AddressLink,BlockLink,Box,Empty,Facts,Failed,Head,RawRecord,RefreshButton,SourceLine,Strip,Waiting,type Names} from './frame';
import {fullTime,usdc,whole} from './format';
import {readAll,useComing,useContextRefresh,useData,useRead,useRows} from './reads';
import {CallRows,EventRows,Label,MoveAmount,MovementRows,PagedList,Result,Rows,ZERO} from './rows';
import {EntityTabs} from './tabs';

/** 50 movements a page; a transaction with more than this is told as an incomplete list. */
const MOST_PAGES=6;

export function TransactionView({hash}:{hash:string}){
  const answer=useData({kind:'tx',hash}),{coming,again}=useComing(hash,answer),refresh=useContextRefresh(),watching=useWatching(),[params]=useSearchParams(),reviewed=params.get('wallet')||'';
  const read=answer.data?.detail?transactionOf(answer.data.detail,answer.data.methods):null,partial=!!read&&read.block!==null&&read.tx.ok!==false&&!read.complete;
  const rest=useRead(partial?`all:${hash}`:null,()=>readAll({kind:'txTransfers',hash},MOST_PAGES));
  if(!read)return coming?<><Head kind={t('İşlem')} title={t('İşlem')} id={hash} explorer={`tx/${hash}`}/><div className="tl-none" role="status">{t('Bu işlem henüz görünmüyor. Yeni gönderildiyse birazdan gelir; sayfa kendiliğinden yeniden bakıyor.')}</div></>:answer.loading?<><Head kind={t('İşlem')} title={t('İşlem')} id={hash} explorer={`tx/${hash}`}/><Waiting lines={8}/></>:
    <><Head kind={t('İşlem')} title={t('İşlem')} id={hash} explorer={`tx/${hash}`}/>{answer.error?<Failed what={t('İşlem')} error={answer.error} missing={t('Bu işlem bulunamadı. Yeni gönderildiyse birkaç saniye sonra yeniden dene.')} onRetry={again}/>:<Empty>{t('Kaynağın yanıtı bu işlemi anlatmaya yetmiyor.')}</Empty>}</>;
  const {block}=read,detail=answer.data!.detail!,later=rest.data?.items.map(item=>movementOf(item.data)),whole_=read.complete||!!rest.data?.whole&&!!later?.every(Boolean);
  const listed=later&&later.length>=(read.tx.movements?.length||0)?later.filter((item):item is TxMovement=>!!item):read.tx.movements;
  // A sentence or a result built from half of the movements would be wrong, so without all of them only the call is told.
  const tx:LiveTx={...read.tx,movements:whole_?listed:null},names={...read.names,...partyNames((rest.data?.items||[]).flatMap(item=>[item.data.from,item.data.to]))};
  const target=tx.to||tx.created,failed=tx.ok===false,/* It left the queue without ever being in a block. */dropped=failed&&block===null,waiting=block===null&&!dropped;
  const status=waiting?<span className="en-state"><Clock3 size={16} aria-hidden="true"/>{t('Bekliyor')}</span>:<span className={`en-state${failed?' is-bad':tx.ok?' is-good':''}`}><Result ok={tx.ok}/>{tx.ok===null?t('Durum bilinmiyor'):dropped?t('Bloğa girmedi'):failed?t('Başarısız'):t('Başarılı')}</span>;
  const unnamed=(tx.method||tx.selector||'').startsWith('0x');
  return <>
    <Head kind={<>{t('İşlem')} {status}</>} title={<SentenceText sentence={describeTransaction(dropped?{...tx,ok:null,method:null,selector:null}:tx)} names={names} who={address=><AddressLink address={address} names={names}/>}/>} id={hash} explorer={`tx/${hash}`} actions={<RefreshButton onClick={refresh} busy={answer.loading}/>}/>
    <Strip facts={[[t('Zaman'),fullTime(tx.timestamp)],[t('Blok'),block===null?waiting?t('Henüz bloğa girmedi'):t('Bloğa girmedi'):<BlockLink key="block" number={block}/>,tx.position!==null&&block!==null&&t('sıra {0}',[tx.position])],dropped?[t('Ücret'),t('Ödenmedi')]:[read.feePaid?t('Ücret'):t('En çok ödenecek ücret'),usdc(tx.fee)],[t('Yöntem'),unnamed?t('Ad yok'):tx.method||t(plainCall(tx)),unnamed&&(tx.method||tx.selector)],tx.value!=='0'&&[tx.ok?t('Gönderilen tutar'):failed?t('Gönderilmek istenen tutar'):t('İşlemdeki tutar'),usdc(tx.value),failed&&t('el değiştirmedi')]]}/>
    {dropped?<section className="en-fail"><h2>{t('İşlem hiçbir bloğa girmedi')}</h2><p>{t('Ağ işlemi sıradan çıkardı ya da aynı sıra numaralı başka bir işlem onun yerine geçti. Ücret ödenmedi, token el değiştirmedi.')}</p></section>:failed&&<Failure tx={tx} detail={detail} feePaid={read.feePaid}/>}
    <div className="en-core"><div>
      {!failed&&!waiting&&<Ledger tx={tx} names={names} loading={partial&&rest.loading}/>}
      <div className="en-older"><BridgeTransactionResearch chain="5042" hash={hash}/>{isAddress(reviewed)&&<TransactionPaymentAnalysis chain="5042" hash={hash} wallet={reviewed.toLowerCase()}/>}</div>
      <EntityTabs label={t('İşlemin bölümleri')} tabs={[
        {key:'transfers',label:t('Token hareketleri'),count:whole_&&listed?whole(listed.length):null,body:()=>partial&&rest.loading?<Waiting/>:listed===null?<Empty>{dropped?t('Başarısız işlemde token el değiştirmez.'):waiting?t('Hareketler işlem bloğa girince belli olur.'):t('Token hareketleri okunamadı.')}</Empty>:<>{!whole_&&<p className="tl-note is-bad">{t('Eksik liste: hareketlerin tamamı okunamadı.')}</p>}{listed.length?<MovementRows movements={listed} names={names}/>:<Empty>{failed?t('Başarısız işlemde token el değiştirmez.'):t('Bu işlemde token hareketi yok.')}</Empty>}</>},
        {key:'internals',label:t('İç çağrılar'),body:()=><Calls hash={hash}/>},
        {key:'events',label:t('Olaylar'),body:()=><Events hash={hash}/>},
        {key:'state',label:t('Durum değişiklikleri'),body:()=><StateChanges hash={hash}/>},
        {key:'trace',label:t('Yürütme izi'),body:()=><Trace hash={hash}/>},
      ]}/>
    </div><aside>
      <Box title={t('Bu işlemdeki adresle')}><AddressSides tx={tx} names={names} watching={watching}/></Box>
      <Box title={t('Künye')}><Facts facts={[
        [t('Gönderen'),<AddressLink key="from" address={tx.from} names={names}/>],
        [tx.to?t('Hedef'):t('Kurulan kontrat'),target?<AddressLink key="to" address={target} names={names}/>:'—'],
        [t('Yöntem'),tx.method||tx.selector||t(plainCall(tx)),tx.method&&tx.selector&&tx.method!==tx.selector?tx.selector:unnamed?t('adı bilinmiyor'):null],
        ['Nonce',whole(tx.nonce)]]}/></Box>
      <Box title={t('Ücret')}><Facts facts={[dropped?[t('Ödenen'),t('Ödenmedi')]:[read.feePaid?t('Ödenen'):t('En çok'),usdc(tx.fee)],!dropped&&[t('Yakılan'),usdc(read.burnt)],!dropped&&[t('Blok üretene'),usdc(read.tip)],['Gas',`${whole(tx.gasUsed)} / ${whole(tx.gasLimit)}`],[t('Gas fiyatı'),tx.gasPrice?`${amountText({raw:tx.gasPrice,decimals:9,symbol:''},getLocale())} Gwei`:'—']]}/></Box>
    </aside></div>
    <RawRecord value={detail}/>
    <SourceLine source={answer.data!.source} fetchedAt={answer.data!.fetchedAt} failed={!!answer.error}/>
  </>;
}

function Failure({tx,detail,feePaid}:{tx:LiveTx;detail:Record<string,unknown>;feePaid:boolean}){
  const reason=failureReason(detail.revert_reason),said=text(detail.result);
  return <section className="en-fail">
    <h2>{reason.type==='text'?t('Kontrat işlemi “{0}” hatasıyla geri aldı',[reason.text]):reason.type==='code'?t('Kontrat işlemi kendi hata kodu {0} ile geri aldı',[reason.code]):t('İşlem başarısız oldu, kontrat nedenini bildirmedi')}</h2>
    <p>{tx.movements?.length===0&&<>{t('Token hareketi olmadı.')} </>}{feePaid&&tx.fee!==null&&t('{0} ücret yine de ödendi.',[usdc(tx.fee)])}{reason.type==='text'&&<> {t('Hata metnini kontratı yazan koyar.')}</>}{reason.type==='none'&&said&&said!=='success'&&<> {t('Kaynağın yazdığı sonuç: {0}',[said.slice(0,120)])}</>}</p>
  </section>;
}

function Ledger({tx,names,loading}:{tx:LiveTx;names:Names;loading:boolean}){
  const title=t('Kim ne verdi, ne aldı');
  if(tx.movements===null)return <Box title={title}>{loading?<Waiting lines={3}/>:<p>{t('Hareketlerin tamamı okunamadı, bu yüzden kimin ne aldığını söyleyemiyoruz.')}</p>}</Box>;
  const {lines,through}=netResult(tx.movements,tx.from);
  if(!lines.length)return <Box title={title}><p>{t('Bu işlemde token hareketi yok.')}</p></Box>;
  const amounts=(list:TxMovement[])=>list.length?list.map((movement,index)=><span key={index}><MoveAmount movement={movement}/></span>):'–';
  return <Box title={title} note={t('Bütün token hareketlerinin adres başına toplamı')}><table className="en-ledger"><thead><tr><th scope="col">{t('Adres')}</th><th scope="col">{t('Verdi')}</th><th scope="col">{t('Aldı')}</th></tr></thead><tbody>
    {lines.map((line,index)=><tr key={line.address} className={index?undefined:'is-sender'}><td>{line.address===ZERO?t('Yeni basım ve yakım'):<AddressLink address={line.address} names={names}/>}{!index&&<small>{t('İşlemi gönderen')}</small>}</td><td className="en-out">{amounts(line.gave)}</td><td className="en-in">{amounts(line.got)}</td></tr>)}
  </tbody></table>{!!through.length&&<p className="en-note">{t('Yalnız aktardı, elinde bir şey kalmadı:')} {through.map((address,index)=><span key={address}>{index?', ':''}<AddressLink address={address} names={names}/></span>)}</p>}</Box>;
}

function Calls({hash}:{hash:string}){const pages=useRows({kind:'txInternals',hash});return <PagedList pages={pages} what={t('İç çağrılar')} none={t('Bu işlemde iç çağrı yok.')}>{data=><CallRows rows={data.items} own/>}</PagedList>;}
function Events({hash}:{hash:string}){const pages=useRows({kind:'txLogs',hash});return <PagedList pages={pages} what={t('Olaylar')} none={t('Bu işlem olay kaydı bırakmadı.')}>{data=><EventRows rows={data.items} own/>}</PagedList>;}

/** The source gives native balances in 18 decimals and token balances in the token's own. */
function StateChanges({hash}:{hash:string}){
  const pages=useRows({kind:'txState',hash}),names=(rows:ExplorerRow[])=>partyNames(rows.map(row=>row.data.address));
  const side=(row:ExplorerRow,value:unknown)=>{
    const raw=text(value);if(!/^\d+$/.test(raw))return '—';
    if(row.data.type==='coin')return usdc(raw);
    const token=tokenOf(row.data.token);if(!token)return '—';
    if(token.decimals!==null)return <MoveAmount movement={{...token,from:'',to:'',raw,nftId:null}}/>;
    return /^ERC-(721|1155)$/.test(text(record(row.data.token).type))?whole(raw):<>— <small>{t('ondalığı bilinmiyor')}</small></>;
  };
  return <PagedList pages={pages} what={t('Durum değişiklikleri')} none={t('Kaynak bu işlem için bakiye değişikliği bildirmedi.')}>{data=><Rows cols="minmax(0,1fr) 180px 180px 110px" heads={[t('Adres'),`>${t('Önce')}`,`>${t('Sonra')}`,'']}>
    {data.items.map(row=>{const address=row.address||addressIn(row.data.address);return <li className="en-row" key={row.id}><span className="en-main">{address?<AddressLink address={address} names={names(data.items)}/>:'—'}</span><span className="en-second en-number"><Label>{t('Önce')}</Label>{side(row,row.data.balance_before)}</span><b className="en-value"><Label>{t('Sonra')}</Label>{side(row,row.data.balance_after)}</b><RawRecord value={row.data}/></li>;})}
  </Rows>}</PagedList>;
}

function Trace({hash}:{hash:string}){
  const pages=useRows({kind:'txTrace',hash});
  return <PagedList pages={pages} what={t('Yürütme izi')} none={t('Kaynak bu işlem için iz bildirmedi.')}>{data=><Rows cols="100px minmax(0,1fr) 16px minmax(0,1fr) 130px 110px" heads={[t('Tür'),t('Çağıran'),'',t('Çağrılan'),`>${t('USDC, gas')}`,'']}>
    {data.items.map(row=>{const depth=Array.isArray(row.data.traceAddress)?row.data.traceAddress.length:0,value=traceAmount(record(row.data.action).value),gas=traceAmount(record(row.data.result).gasUsed),error=text(row.data.error);return <li className={`en-row${error?' is-failed':''}`} key={row.id}>
      <span className="en-wide" style={{paddingLeft:Math.min(depth,6)*8}}><span className="tl-tag">{text(record(row.data.action).callType)||text(row.data.type)||'call'}</span></span>
      <span className="en-main">{row.from?<AddressLink address={row.from}/>:'—'}</span><span className="en-arrow" aria-hidden="true">→</span><span className="en-second">{row.to?<AddressLink address={row.to}/>:'—'}{error&&<span className="tl-warn">{error.slice(0,80)}</span>}</span>
      <span className="en-value en-quiet"><Label>USDC</Label>{value&&value!=='0'?usdc(value).replace(' USDC',''):'–'}<small>{gas?`${whole(gas)} gas`:''}</small></span><RawRecord value={row.data}/></li>;})}
  </Rows>}</PagedList>;
}
