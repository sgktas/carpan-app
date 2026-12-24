import {Fragment,useState,type ReactNode} from 'react';
import {ArrowDownLeft,ArrowLeftRight,ArrowUpRight,Repeat,TriangleAlert} from 'lucide-react';
import {Link} from 'react-router-dom';
import type {WalletHistory,WalletVisit} from '../../../arc-wallet';
import type {TxMovement} from '../../../chain-explorer';
import {getLocale,t} from '../../../i18n/index';
import {movementText,shortAddress} from '../../../tx-sentence';
import {filterLines,isNew,lineSentence,type Direction,type LinePart,type WalletLine} from '../../../wallet-page';
import {AddressLink,SourceLine,Waiting,type Names} from '../entity/frame';
import {shortTime,whole} from '../entity/format';
import type {Pages} from '../entity/reads';
import {OpenTx} from '../entity/rows';
import {NameWarning} from '../live/SentenceText';

const ICONS={in:ArrowDownLeft,mint:ArrowDownLeft,out:ArrowUpRight,burn:ArrowUpRight,swap:ArrowLeftRight,self:Repeat,through:Repeat,warn:TriangleAlert};
const MOST=3;
/** "5 USDC, 3 EURC ve 2 ARCX"; a rain of tokens is cut short. */
function Amounts({items}:{items:TxMovement[]}){
  const shown=items.slice(0,MOST),rest=items.length-shown.length;
  const parts:ReactNode[]=[...shown.map(item=><b key={item.token}>{movementText(item,getLocale())}</b>),...(rest?[<b key="rest">{t('{0} token daha',[whole(rest)])}</b>]:[])];
  return <>{parts.map((part,index)=><Fragment key={index}>{index?index===parts.length-1?` ${t('ve')} `:', ':''}{part}</Fragment>)}</>;
}
function warningText({warning,gave}:WalletLine,mine:boolean):string{
  if(warning?.type==='zero')return t('Para hareket etmedi. Böyle bir kaydı başkası da yazdırabilir. Bu adresi kopyalama.');
  if(warning?.type==='name')return t('Bu tokenın adı yanıltıcı olabilir. Bu adresi kopyalama.');
  if(warning?.type==='token')return mine?t('Gönderimi yalnız bu tokenın kendi kaydı söylüyor, sen göndermemiş olabilirsin. Bu adresi kopyalama.'):t('Gönderimi yalnız bu tokenın kendi kaydı söylüyor, gerçek olmayabilir. Bu adresi kopyalama.');
  return gave.length&&mine?t('Sahte bir token, sen göndermişsin gibi kayıt yazabilir. Bu adresi kopyalama.'):t('Sahte bir token, değeri yok. Bu adresi kopyalama.');
}
function Sentence({line,names,mine}:{line:WalletLine;names:Names;mine:boolean}){
  const {template,parts}=lineSentence(line,mine),[party]=line.parties;
  const draw=(part:LinePart)=>part==='count'?<b>{whole(line.parties.length)}</b>:part!=='who'?<Amounts items={line[part]}/>
    // The address of a forged record leads nowhere: opening it is the first step to copying it.
    :line.warning?<b>{names[party]||shortAddress(party)}</b>:<AddressLink address={party} names={names}/>;
  const token=(line.gave[0]||line.got[0]);
  return <>{line.warning&&(line.warning.type==='zero'?<span className="tl-warn">{t('Sıfır tutarlı kayıt')}</span>:line.warning.type==='token'?<span className="tl-warn">{t('Bilinmeyen token')}</span>:<NameWarning movement={token}/>)}{line.warning&&' '}
    {t(template).split(/\{(\d)\}/).map((piece,index)=><Fragment key={index}>{index%2?draw(parts[Number(piece)]):piece}</Fragment>)}
    {line.warning&&<small>{warningText(line,mine)}</small>}{line.cut&&<small>{t('Yüklenen liste bu işlemin ortasında bitiyor. Kalanı daha eskilerde olabilir.')}</small>}</>;
}

/** The latest movements, one line for each transaction. */
export function WalletLines({pages,lines,names,mine,mark,balancesCame,onRetry}:{pages:Pages<WalletHistory>;lines:WalletLine[];names:Names;/** The wallet is the reader's own. */mine:boolean;mark:WalletVisit['previous'];balancesCame:boolean;onRetry():void}){
  const [direction,setDirection]=useState<Direction>('all'),{data,error}=pages;
  const choices:[Direction,string][]=[['all',t('Hepsi')],['in',t('Gelen')],['out',t('Giden')],['swap',t('Takas')]];
  const shown=filterLines(lines,direction),edge=shown.findIndex(line=>!isNew(line,mark)),fresh=!!mark&&edge>0;
  return <section aria-labelledby="wa-list">
    <header className="wa-bar"><h2 id="wa-list">{t('Son hareketler')}</h2>{!!lines.length&&<div className="tl-seg" role="group" aria-label={t('Yön')}>{choices.map(([key,label])=><button key={key} type="button" aria-pressed={direction===key} onClick={()=>setDirection(key)}>{label}</button>)}</div>}</header>
    {!data?!error?<Waiting lines={8}/>:<div className="tl-none" role="alert">
        <p>{error.status===429?t('Bir dakikada en çok 60 ücretli okuma yapılabiliyor, sınır doldu. Bir dakika sonra yeniden dene.'):t('Hareketler şu anda okunamadı. Bu, hareket olmadığı anlamına gelmez.')}</p>
        {balancesCame&&<p>{t('Bakiyeler ayrı kaynaktan geldi ve günceldir.')}</p>}<button type="button" className="tl-button" onClick={onRetry}>{t('Yeniden dene')}</button></div>
      :<>
      {!data.items.length?<div className="tl-none">{data.nextCursor||data.skipped?<p>{t('Taranan kayıtlarda gösterilebilecek hareket yok.')}</p>:<><p>{t('Bu cüzdanda henüz Arc hareketi yok.')}</p><Link className="tl-button" to="/bridge">{t('Arc’a USDC getir')}</Link></>}</div>
        :!shown.length?<p className="tl-none">{t('Yüklenen kayıtlarda böyle bir hareket yok.')}</p>
        :<ul className="wa-list">{shown.map((line,index)=>{const Icon=ICONS[line.kind];return <Fragment key={line.key}>
          {fresh&&index===edge&&<li className="wa-cut">{t('Buradan yukarısı son bakışından sonra geldi')}</li>}
          <li className={`wa-row${isNew(line,mark)?' is-new':''}${line.warning?' is-warn':''}`}><span className="wa-icon"><Icon size={16} aria-hidden="true"/></span><span className="wa-time">{shortTime(line.timestamp)}</span><div className="wa-what"><Sentence line={line} names={names} mine={mine}/></div><span className="wa-block">{t('Blok')} {whole(line.block)}</span><OpenTx hash={line.hash}/></li>
        </Fragment>;})}</ul>}
      {(!!data.items.length||data.nextCursor)&&<div className="en-more">{data.nextCursor&&<button type="button" className="tl-button" disabled={pages.busy||pages.loading} onClick={pages.expired?pages.restart:pages.more}>{pages.busy?t('Yükleniyor…'):pages.expired?t('Baştan oku'):t('Daha eskiler')}</button>}
        <span role={pages.moreError?'alert':undefined}>{pages.expired?t('Devam işaretinin süresi doldu. Yüklü satırlar duruyor.'):pages.moreError?t('Daha eskiler okunamadı. Yeniden deneyebilirsin.'):t('Son {0} token hareketi, {1} işlemde toplandı.',[whole(data.items.length),whole(new Set(data.items.map(item=>item.hash)).size)])}</span></div>}
      {!!data.skipped&&<p className="en-scope">{t('{0} kayıt doğrulanamadığı için gösterilmedi.',[whole(data.skipped)])}</p>}
      <SourceLine source={data.source} fetchedAt={data.fetchedAt} failed={!!error}/>
    </>}
  </section>;
}
