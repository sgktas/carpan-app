import {ArrowUpRight,ShieldCheck} from 'lucide-react';
import {Link} from 'react-router-dom';
import {ArcBridge} from '../components/ArcBridge';
import {ArcTerminalHeader} from '../components/ArcTerminalHeader';
import {useI18n} from '../i18n';
import './arc-wallet.css';
import './arc-terminal-v3.css';
import './carpan-workspace.css';
import './bridge-workspace.css';

export function BridgePage(){
 const {language}=useI18n();const s=(en:string,tr:string)=>language==='en'?en:tr;
 return <div translate="no" className="aw-terminal aw-terminal-v3 carpan-workspace carpan-data-workspace bridge-workspace">
  <ArcTerminalHeader active="bridge"/>
  <main className="bridge-workspace-main">
   <header className="bridge-page-heading"><span className="bridge-wordmark">CARPAN <span>BRIDGE</span></span><h1>{s('Your USDC. Across networks.','USDC’niz. Ağlar arasında.')}</h1><p>{s('Move native USDC to and from Arc. Review every detail, then approve in your wallet.','Native USDC’yi Arc’a taşıyın veya Arc’tan gönderin. Ayrıntıları inceleyin, cüzdanınızda onaylayın.')}</p></header>
   <ArcBridge/>
   <div className="bridge-page-footnote"><span><ShieldCheck size={15}/>{s('Powered by Circle CCTP · You approve every transaction.','Circle CCTP altyapısıyla · Her işlemi siz onaylarsınız.')}</span><Link to="/finance?view=treasury">{s('Review multichain balances','Çoklu ağ bakiyelerini incele')}<ArrowUpRight size={14}/></Link></div>
  </main>
 </div>;
}
