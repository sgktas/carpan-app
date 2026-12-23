import {useCallback,useMemo,useState} from 'react';
import {Pause,Play} from 'lucide-react';
import {useLocation} from 'react-router-dom';
import {t,getLocale} from '../../../i18n/index';
import {useLiveHistory} from '../../../hooks/useLiveHistory';
import type {LiveBlock} from '../../../live-history';
import {formatPercent} from '../../../number-format';
import {ArcBridgeActivity} from '../../ArcBridgeActivity';
import {DiscoveryTransfers} from '../../DiscoveryTransfers';
import {SiteHeader} from '../../SiteHeader';
import {BlockRail} from './BlockRail';
import {BlockTable} from './BlockTable';
import {BridgeFlowPanel} from './BridgeFlowPanel';
import {ContractsPanel,type ContractLists} from './ContractsPanel';
import {DailyPanel} from './DailyPanel';
import {LiveTabs,readTab,saveTab,type LiveTab} from './LiveTabs';
import {MostCalled} from './MostCalled';
import {NetworkStrip} from './NetworkStrip';
import {SiteLine} from './SiteLine';
import {TokensPanel} from './TokensPanel';
import {TransactionTable} from './TransactionTable';
import {useBlockTransactions} from './useBlockTransactions';
import {useDailyTransactions} from './useDailyTransactions';
import {PHONE,useMedia} from './useMedia';
import {useWatching} from './useWatching';
import './terminal-live.css';

const TABS:LiveTab[]=['tx','blocks','transfers','bridge'],PHONE_TABS:LiveTab[]=['tx','blocks','contracts','transfers','tokens','bridge'];
const ignore=()=>{};

/** The home of the Terminal: what is happening on Arc right now, block by block. */
export function TerminalLive(lists:ContractLists){
  const {history,head,snapshot,error,loading,paused,setPaused,reload}=useLiveHistory(),{days,failed}=useDailyTransactions(),phone=useMedia(PHONE),{pathname}=useLocation(),tabs=phone?PHONE_TABS:TABS;
  const [stored,setStored]=useState<LiveTab>(readTab),tab=tabs.includes(stored)?stored:'tx';
  const picked=useBlockTransactions(history,snapshot),watching=useWatching(),[query,setQuery]=useState(''),[together,setTogether]=useState(true);
  const open=useCallback((next:LiveTab)=>{setStored(next);saveTab(next);},[]);
  const change=(next:LiveTab)=>{picked.pick(null);open(next);};
  const search=(text:string)=>{setQuery(text);if(text.trim()){picked.pick(null);open('tx');}};
  const pick=(block:LiveBlock)=>{setQuery('');picked.pick(picked.block?.number===block.number?null:block);open('tx');};
  const state=paused?t('Duraklatıldı'):snapshot?.mode==='cached'?t('Kayıtlı veri'):snapshot?.mode==='saving'?t('Tasarruf modu'):t('Canlı');
  const status=<><span className={`tl-state${paused?' is-paused':''}`}><i/>{state}</span>
    <button type="button" className="sh-icon" aria-pressed={paused} aria-label={paused?t('Canlı akışı sürdür'):t('Canlı akışı duraklat')} onClick={()=>setPaused(!paused)}>{paused?<Play size={16}/>:<Pause size={16}/>}</button></>;
  const {block}=picked,txs=history?.txs,live=useMemo(()=>(txs||[]).filter(tx=>head===null||tx.block<=head),[txs,head]),rows=block?picked.txs:live;
  const names=history?.names||{},hot=<MostCalled txs={live} names={names} query={query} onPick={search}/>;
  const searching=!!query.trim(),group=!block&&!searching;
  return <>
    <SiteHeader active="overview" status={status} filter={{value:query,onChange:search}}/>
    <main className="tl">
      <h1 className="tl-hidden">{t('Canlı Arc ağı')}</h1>
      {error&&<div className="tl-error" role="alert"><span>{error}{history?t(' Son başarılı görüntü korunuyor.'):''}</span>{!history&&<button type="button" onClick={reload}>{t('Yeniden dene')}</button>}</div>}
      {!!snapshot?.failed.length&&<div className="tl-error" role="status">{snapshot.failed.map(item=>`${item.section}: ${item.error}`).join(', ')}</div>}
      <NetworkStrip snapshot={snapshot} head={head} days={days}/>
      {history&&head!==null?<BlockRail blocks={history.blocks} txs={history.txs} head={head} selected={block?.number??null} onSelect={pick}/>:loading&&<p className="tl-none" role="status">{t('Bloklar yükleniyor…')}</p>}
      <div className="tl-core"><section className="tl-main" aria-label={t('Canlı Arc ağı')}>
        <div className="tl-bar"><LiveTabs tabs={tabs} active={tab} onChange={change}/>{tab==='tx'&&group&&<button type="button" className="tl-toggle" aria-pressed={together} onClick={()=>setTogether(!together)}><i/>{t('Tekrarları topla')}</button>}</div>
        <div className="tl-scroll" role="tabpanel" id="tl-panel" tabIndex={-1} aria-labelledby={`tl-tab-${tab}`}>
          {tab==='tx'&&<>
            {block&&<div className="tl-pick"><b>{t('Blok')} {block.number.toLocaleString(getLocale())}</b><span>{block.timestamp?new Date(block.timestamp).toLocaleTimeString('tr-TR',{hour12:false}):'—'}</span><span>{t('{0} işlem',[block.count])}</span><span>Gas {block.gasPercent===null?'—':formatPercent(block.gasPercent,getLocale())}</span><button type="button" onClick={()=>picked.pick(null)}>{t('Canlı akışa dön')}</button></div>}
            {block&&picked.loading&&<p className="tl-note" role="status">{t('Bloğun diğer işlemleri yükleniyor…')}</p>}
            {block&&picked.error&&<p className="tl-note is-bad" role="alert">{t('Bloğun bütün işlemleri alınamadı.')} {picked.error} <button type="button" onClick={picked.retry}>{t('Yeniden dene')}</button></p>}
            {block&&!picked.loading&&!picked.error&&rows.length>0&&rows.length<block.count&&<p className="tl-note">{t('{0} işlemden {1} tanesi yüklendi.',[block.count,rows.length])}</p>}
            {block&&!block.count&&!rows.length?<p className="tl-none">{t('Bu blok boş, içinde işlem yok. Arc işlem gelmese de blok üretir.')}</p>:rows.length>0&&<TransactionTable key={block?.number??'live'} txs={rows} names={block?picked.names:names} query={query} grouped={group&&together} fixed={!!block} watching={watching}
              onEmpty={<div className="tl-none"><p>{t('Eşleşen işlem yok. Aramayı değiştir.')}</p><button type="submit" form="sh-find" className="tl-button">{t('Bütün zincirde ara')}</button></div>}/>}
          </>}
          {tab==='blocks'&&history&&head!==null&&<BlockTable blocks={history.blocks} head={head} onPick={pick}/>}
          {tab==='contracts'&&<>{hot}<ContractsPanel {...lists}/></>}
          {tab==='tokens'&&<TokensPanel limit={12}/>}
          {tab==='transfers'&&<div className="tl-older"><DiscoveryTransfers onPage={ignore}/></div>}
          {tab==='bridge'&&<div className="tl-older"><ArcBridgeActivity/></div>}
        </div>
      </section>{!phone&&<aside className="tl-side">{hot}<ContractsPanel {...lists}/></aside>}</div>
      <div className="tl-low">{!phone&&<TokensPanel limit={7}/>}<BridgeFlowPanel/><DailyPanel days={days} failed={failed}/></div>
      {pathname==='/'&&<SiteLine/>}
    </main>
  </>;
}
