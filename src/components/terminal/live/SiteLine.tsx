import {Link} from 'react-router-dom';
import {t} from '../../../i18n/index';

/** For someone who opens carpan.app for the first time: what this is, in one line. */
export const SiteLine=()=><section className="tl-site" aria-label={t('Carpan nedir?')}><p>{t('Carpan, Arc zincir verisini araştırır ve USDC ödemelerini incelenmiş kayıtlara dönüştürür.')}</p><Link to="/about">{t('Hakkında')}</Link><Link to="/privacy">{t('Gizlilik')}</Link></section>;
