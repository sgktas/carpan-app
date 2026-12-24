import {ConnectKitButton} from 'connectkit';
import {useAuth} from '../hooks/useAuth';
import {useWalletLink} from '../hooks/useWalletLink';
import {useI18n} from '../i18n';
import {GoogleWalletLink} from './GoogleWalletLink';

/** Existing nonce/signature verification, now available from Security settings. */
export function AccountWalletLink(){
  const {user}=useAuth(),{t}=useI18n(),{address,busy,error,setError,linked,link}=useWalletLink();
  if(!user||user.walletAddress)return null;
  return <div className="carpan-settings-wallet-link">
    <ConnectKitButton.Custom>{({show})=><button type="button" disabled={busy} onClick={()=>{if(address)void link();else if(show)show();else setError(t('Cüzdan seçici yüklenemedi. Sayfayı yenileyip tekrar dene.'));}}>{t(busy?'Cüzdan doğrulanıyor…':address?'Cüzdanı bu hesaba bağla':'Cüzdan seç')}</button>}</ConnectKitButton.Custom>
    <p>{t('Bağlama, yeni profil açmadan cüzdanı bu hesabına ekler. Ağ değiştirmen gerekmez; ücretsiz mesaj imzası işlem veya gas gerektirmez.')}</p>
    {linked&&<p role="status">{t('Cüzdan bu Carpan hesabına bağlandı.')}</p>}{error&&<p role="alert">{error}</p>}
    <GoogleWalletLink/>
  </div>;
}
