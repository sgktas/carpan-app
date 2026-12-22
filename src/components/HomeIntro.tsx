import {Link} from 'react-router-dom';
import {useI18n} from '../i18n';
import './home-intro.css';

/** One line under the Terminal header on "/": what Carpan is and where the other areas live. */
export function HomeIntro(){
  const {language}=useI18n();
  const say=(en:string,tr:string)=>language==='tr'?tr:en;
  return <div className="home-intro">
    <p><strong>Carpan</strong> {say('researches Arc onchain activity and turns USDC payments into reviewed records.','Arc zincir verisini araştırır, USDC ödemelerini incelenmiş kayıtlara dönüştürür.')}</p>
    <nav aria-label={say('Carpan areas','Carpan alanları')}>
      <Link to="/finance">{say('Finance','Finans')}</Link>
      <Link to="/ecosystem">Ecosystem</Link>
      <Link to="/bridge">{say('Bridge','Köprü')}</Link>
      <Link to="/about">{say('About','Hakkında')}</Link>
      <Link to="/privacy">{say('Privacy','Gizlilik')}</Link>
    </nav>
  </div>;
}
