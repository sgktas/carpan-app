import {useState} from 'react';
import {plainText,type ReadAddress} from '../../../entity-data';
import {abiEntries,abiSignature,evidenceFields,record,safeEvidenceUrl,text} from '../../../explorer-presentation';
import {t} from '../../../i18n/index';
import {trustedName} from '../../../token-name';
import {AddressLink,Empty,Facts,Failed,RawRecord,SourceLine,Waiting} from './frame';
import {fullTime,whole} from './format';
import {useData,useRows} from './reads';
import {PagedList} from './rows';

const MOST_FILES=30,MOST_TEXT=100_000;
/** Published source code, read only. A matching source proves what the code is, not that it is safe. */
export function CodeSection({address,proxy}:{address:string;proxy?:ReadAddress['proxy']}){
  const answer=useData({kind:'contract',address}),[audits,setAudits]=useState(false),detail=answer.data?.detail;
  if(!detail)return answer.error&&answer.error.status!==404?<Failed what={t('Kaynak kodu')} error={answer.error} onRetry={answer.retry}/>:answer.loading?<Waiting/>:<Unpublished/>;
  const given=plainText(detail.name,80),extra=Array.isArray(detail.additional_sources)?detail.additional_sources.map(record):[],files=[...(typeof detail.source_code==='string'&&detail.source_code?[{name:plainText(detail.file_path,200)||given||'contract.sol',code:detail.source_code}]:[]),...extra.map(file=>({name:plainText(file.file_path,200)||'source.sol',code:text(file.source_code)}))],abi=abiEntries(detail.abi);
  return <>
    {!!proxy&&<p className="en-scope">{t('Aşağıdaki, vekil kontratın kendi kodudur. Asıl çalışan kod:')} {proxy.targets.map((target,index)=><span key={target.address}>{index?', ':''}<AddressLink address={target.address}/></span>)}</p>}
    {!files.length&&!abi.length?<Unpublished/>:<div className="en-code">
      <Facts facts={[[t('Kontrat adı'),given||'—',!!given&&!trustedName(address,given)&&t('Bu adı kontratı yazan seçti, kim olduğunu göstermez.')],[t('Dil'),text(detail.language)||'—'],[t('Derleyici'),text(detail.compiler_version)||'—'],[t('İyileştirme'),detail.optimization_enabled===true?t('Etkin'):detail.optimization_enabled===false?t('Etkin değil'):'—'],[t('Doğrulama zamanı'),fullTime(text(detail.verified_at)||null)]]}/>
      <p className="en-note">{t('Doğrulama, yayımlanan kodun zincirdekiyle aynı olduğunu gösterir. Güvenlik denetimi değildir.')}</p>
      {!!abi.length&&<details className="en-raw"><summary>{t('Yöntemler ve olaylar')} ({whole(abi.length)})</summary><ul className="en-abi">{abi.map((entry,index)=><li key={index}><span className="tl-tag">{text(entry.type)}</span> {abiSignature(entry)} <small>{text(entry.stateMutability)}</small></li>)}</ul></details>}
      {files.slice(0,MOST_FILES).map((file,index)=><details className="en-raw" key={index}><summary>{file.name}</summary><pre tabIndex={0}>{file.code.slice(0,MOST_TEXT)}</pre>{file.code.length>MOST_TEXT&&<p className="en-note">{t('Dosyanın ilk 100.000 karakteri gösteriliyor.')}</p>}</details>)}
      {files.length>MOST_FILES&&<p className="en-note">{t('{0} dosyadan ilk 30 tanesi gösteriliyor.',[whole(files.length)])}</p>}
    </div>}
    <div className="en-more">{audits?null:<button type="button" className="tl-button" onClick={()=>setAudits(true)}>{t('Denetim raporlarını oku')}</button>}</div>
    {audits&&<Audits address={address}/>}
    <SourceLine source={answer.data!.source} fetchedAt={answer.data!.fetchedAt} failed={!!answer.error}/>
  </>;
}
const Unpublished=()=><Empty>{t('Kaynak kodu yayımlanmamış. Kontratın ne yaptığını kaynağından okuyamıyoruz.')}</Empty>;

function Audits({address}:{address:string}){
  const pages=useRows({kind:'audits',address});
  return <PagedList pages={pages} what={t('Denetim raporları')} none={t('Kaynakta bu kontrat için denetim raporu yok.')}>{data=><ul className="en-audits">{data.items.map((row,index)=><li key={index}>
    <Facts facts={evidenceFields(row.data).map(([key,value])=>{const url=safeEvidenceUrl(value);return [key,url?<a key={key} className="en-link" href={url} target="_blank" rel="noopener noreferrer">{url}</a>:text(value)||String(value)];})}/><RawRecord value={row.data}/></li>)}</ul>}</PagedList>;
}
