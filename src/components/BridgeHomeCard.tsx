import {ArrowUpRight,ArrowRightLeft} from 'lucide-react';
import {Link} from 'react-router-dom';
import {useI18n} from '../i18n';
import {BridgeNetworkIcon} from './BridgeNetworkIcon';
import './bridge-home-card.css';
import GlareHover from './react-bits/GlareHover';

export function BridgeHomeCard(){const {language}=useI18n();const s=(en:string,tr:string)=>language==='en'?en:tr;
 return <GlareHover className="bridge-glare" width="100%" height="auto" background="transparent" borderColor="transparent" borderRadius="24px" glareOpacity={0.1} mode="hover"><section translate="no" className="bridge-home-card" aria-labelledby="bridge-home-title"><div className="bridge-home-copy"><span>CARPAN BRIDGE</span><h2 id="bridge-home-title">{s('A simpler way to move USDC.','USDC taşımanın sade yolu.')}</h2><p>{s('Arc and supported EVM networks. Solana, too. One place to choose your route and review your transfer.','Arc, desteklenen EVM ağları ve Solana. Rotanızı seçip transferinizi incelemek için tek bir yer.')}</p><Link to="/bridge">{s('Open Bridge','Köprüyü aç')}<ArrowUpRight size={17}/></Link></div><div className="bridge-home-visual" aria-hidden="true"><div className="bridge-home-networks">{[[1,'Ethereum'],[8453,'Base'],['solana','Solana']].map(([id,name])=><BridgeNetworkIcon key={id} id={id as number|'solana'} name={String(name)}/>)}</div><span className="bridge-home-connector"/><ArrowRightLeft size={22}/><span className="bridge-home-connector"/><div className="bridge-home-arc"><BridgeNetworkIcon id={5042} name="Arc"/><span>Arc</span></div><small>Native USDC · Circle CCTP</small></div></section></GlareHover>;
}
