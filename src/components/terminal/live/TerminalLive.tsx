import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ListFilter,Pause,Play} from 'lucide-react';
import {Link,useLocation} from 'react-router-dom';
import {t,getLocale} from '../../../i18n/index';
import {useLiveHistory} from '../../../hooks/useLiveHistory';
import type {LiveBlock} from '../../../live-history';
import {formatPercent} from '../../../number-format';
import {EMPTY_FILTER,activeCount,coinOf,filterQuery,type Filter} from '../../../tx-filter';
import {useSignIn} from '../AddressTools';
import {ArcBridgeActivity} from '../../ArcBridgeActivity';
import {DiscoveryTransfers} from '../../DiscoveryTransfers';
import {SiteHeader} from '../../SiteHeader';
import {BlockRail} from './BlockRail';
import {BlockTable} from './BlockTable';
import {BridgeFlowPanel} from './BridgeFlowPanel';
import {ContractsPanel,type ContractLists} from './ContractsPanel';
import {DailyPanel} from './DailyPanel';
import {FilterPanel,NeedNote,countText} from './FilterPanel';
import {FilterSummary,copyLink,spanText} from './FilterSummary';
import {LiveTabs,readTab,saveTab,type LiveTab} from './LiveTabs';
import {MostCalled} from './MostCalled';
import {NetworkStrip} from './NetworkStrip';
import {Sheet} from './Sheet';
import {SiteLine} from './SiteLine';
import {TokensPanel} from './TokensPanel';
import {TransactionTable} from './TransactionTable';
import {ViewBar} from './ViewBar';
import {useBlockTransactions} from './useBlockTransactions';
import {useDailyTransactions} from './useDailyTransactions';
import {useFilter} from './useFilter';
import {PHONE,useMedia} from './useMedia';
import {useViews} from './useViews';
import {useWatching} from './useWatching';
import './terminal-live.css';
import './terminal-filter.css';
import './terminal-views.css';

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
  const searching=!!query.trim(),group=!block&&!searching,[panel,setPanel]=useState(false),signIn=useSignIn(),filterable=tab==='tx'&&!block;
  const filtering=useFilter({live,names,query,watched:watching.addresses,paused,shown:filterable,open:panel}),{filter,active,need,source,coverage}=filtering,filtered=filterable&&active,chosen=activeCount(filter);
  const asked=filterQuery(filter),views=useViews(asked),current=useRef(asked),due=useRef<{query:string;focus:boolean}|null>(null),[start,setStart]=useState(0),[land,setLand]=useState(0);current.current=asked;
  // The address changes a moment after the press. Then an open panel starts again from the filter of the view.
  useEffect(()=>{const next=due.current;if(next?.query!==asked)return;due.current=null;setStart(count=>count+1);if(next.focus)setLand(count=>count+1);},[asked]);
  // A choice is about the whole stream, so it leaves the block that was picked.
  const choose=(next:Filter,focus=false)=>{
    const query=filterQuery(next);if(block)picked.pick(null);
    if(query!==asked){due.current={query,focus};filtering.set(next);}else if(focus)setLand(count=>count+1);
  };
  // An answer about a view that the reader has left behind changes nothing on screen.
  const landOn=(next:Filter,from:string)=>{if(current.current===from)choose(next,true);};
  const openPanel=()=>{if(block)picked.pick(null);setPanel(!panel||!!block);};
  const toggle=<button type="button" className="tl-toggle" aria-pressed={together} onClick={()=>setTogether(!together)}><i/>{t('Tekrarları topla')}</button>;
  const nothing=need?<div className="tl-none" role="status"><p><NeedNote need={need} onSignIn={()=>signIn(filtering.pathOf(filter))}/></p></div>
    :source==='waiting'?<p className="tl-none" role="status">{t('Kayıt okunuyor…')}</p>
    :<div className="tl-none"><p>{coverage?t('Bu filtreye {0} içinde uyan işlem yok. Yeni gelen uyarsa burada belirir.',[spanText(coverage)]):t('Ekrandaki {0} işlemde uyan yok. Bu liste yaklaşık son bir dakikayı tutuyor.',[live.length])}</p>
      {filter.who==='me'&&<Link className="tl-button" to="/arc?view=wallet">{t('Cüzdanımı aç')}</Link>} <button type="button" className="tl-button" onClick={()=>filtering.set(EMPTY_FILTER)}>{t('Filtreyi temizle')}</button></div>;
  return <>
    <SiteHeader active="overview" status={status} filter={{value:query,onChange:search}}/>
    <main className="tl">
      <h1 className="tl-hidden">{t('Canlı Arc ağı')}</h1>
      {error&&<div className="tl-error" role="alert"><span>{error}{history?t(' Son başarılı görüntü korunuyor.'):''}</span>{!history&&<button type="button" onClick={reload}>{t('Yeniden dene')}</button>}</div>}
      {!!snapshot?.failed.length&&<div className="tl-error" role="status">{snapshot.failed.map(item=>`${item.section}: ${item.error}`).join(', ')}</div>}
      <NetworkStrip snapshot={snapshot} head={head} days={days}/>
      {history&&head!==null?<BlockRail blocks={history.blocks} txs={history.txs} head={head} selected={block?.number??null} onSelect={pick}/>:loading&&<p className="tl-none" role="status">{t('Bloklar yükleniyor…')}</p>}
      <div className="tl-core"><section className={`tl-main${panel&&filterable?' has-filter':''}`} aria-label={t('Canlı Arc ağı')}>
        <div className="tl-bar"><LiveTabs tabs={tabs} active={tab} onChange={change}/>{tab==='tx'&&!phone&&group&&toggle}</div>
        {tab==='tx'&&<ViewBar views={views} everything={!active} shown={!block} land={land} onChoose={choose}>
          <button type="button" className="tl-button tf-open" aria-expanded={panel&&filterable} onClick={openPanel}><ListFilter size={15} aria-hidden="true"/>{t('Filtre')}{chosen>0&&` (${chosen})`}</button></ViewBar>}
        {tab==='tx'&&views.state==='failed'&&<p className="tl-note is-bad" role="alert">{t('Kendi görünümlerin şu anda alınamadı.')} <button type="button" onClick={views.retry}>{t('Yeniden dene')}</button></p>}
        {panel&&filterable&&!phone&&<FilterPanel key={start} filtering={filtering}/>}
        {filtered&&<FilterSummary filtering={filtering} views={views} onLand={landOn}/>}
        {filtered&&source==='screen'&&!need&&<p className="tl-note is-bad" role="alert">{t('Geçmiş kaydı şu anda okunamadı. Filtre yalnız ekrandaki {0} işleme bakıyor.',[live.length])} <button type="button" onClick={filtering.retry}>{t('Yeniden dene')}</button></p>}
        <div className="tl-scroll" role="tabpanel" id="tl-panel" tabIndex={-1} aria-labelledby={`tl-tab-${tab}`}>
          {tab==='tx'&&<>
            {block&&<div className="tl-pick"><b>{t('Blok')} {block.number.toLocaleString(getLocale())}</b><span>{block.timestamp?new Date(block.timestamp).toLocaleTimeString('tr-TR',{hour12:false}):'—'}</span><span>{t('{0} işlem',[block.count])}</span><span>Gas {block.gasPercent===null?'—':formatPercent(block.gasPercent,getLocale())}</span><button type="button" onClick={()=>picked.pick(null)}>{t('Canlı akışa dön')}</button></div>}
            {block&&picked.loading&&<p className="tl-note" role="status">{t('Bloğun diğer işlemleri yükleniyor…')}</p>}
            {block&&picked.error&&<p className="tl-note is-bad" role="alert">{t('Bloğun bütün işlemleri alınamadı.')} {picked.error} <button type="button" onClick={picked.retry}>{t('Yeniden dene')}</button></p>}
            {block&&!picked.loading&&!picked.error&&rows.length>0&&rows.length<block.count&&<p className="tl-note">{t('{0} işlemden {1} tanesi yüklendi.',[block.count,rows.length])}</p>}
            {block&&!block.count&&!rows.length?<p className="tl-none">{t('Bu blok boş, içinde işlem yok. Arc işlem gelmese de blok üretir.')}</p>:filtered?<>
              {need||!filtering.rows.length?nothing:<TransactionTable key={`f:${asked}:${query.trim()}`} txs={filtering.rows} names={filtering.names} query="" grouped={group&&together} fixed={false} watching={watching} onEmpty={nothing} whole least={filter.min?coinOf(filter.token):null}/>}
              {filtering.more&&!need&&<div className="tf-more"><button type="button" className="tl-button" disabled={filtering.older==='loading'} onClick={filtering.readOlder}>{t('Daha eskiler')}</button><span role="status">{filtering.older==='loading'?t('Yükleniyor…'):filtering.older==='failed'?t('Daha eski işlemler alınamadı. Yeniden dene.'):t('{0} işlemden ilk {1}',[countText(filtering.matched),countText(filtering.rows.length)])}</span></div>}
            </>:rows.length>0&&<TransactionTable key={block?.number??'live'} txs={rows} names={block?picked.names:names} query={query} grouped={group&&together} fixed={!!block} watching={watching}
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
      {phone&&panel&&filterable&&<Sheet title={t('Filtre')} onClose={()=>setPanel(false)}><FilterPanel filtering={filtering} foot={<>
        {active&&<button type="button" className="tf-link" onClick={()=>void copyLink(filtering.link())}>{t('Bağlantıyı kopyala')}</button>}
        <button type="button" className="tl-button is-main" onClick={()=>setPanel(false)}>{active&&!need&&source!=='waiting'?t('{0} işlemi göster',[countText(filtering.matched)]):t('Kapat')}</button></>}>
        <div role="group" aria-label={t('Liste')}><span className="tf-label">{t('Liste')}</span><div>{toggle}</div></div></FilterPanel></Sheet>}
      {pathname==='/'&&<SiteLine/>}
    </main>
  </>;
}
