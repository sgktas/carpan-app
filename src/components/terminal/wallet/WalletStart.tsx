import {useId,useState,type FormEvent,type ReactNode} from 'react';
import {ConnectKitButton} from 'connectkit';
import {t} from '../../../i18n/index';
import {typedAddress} from '../../../wallet-page';
import {useSignIn} from '../AddressTools';
import {PHONE,useMedia} from '../live/useMedia';

const Way=({title,note,children}:{title:string;note:string;children?:ReactNode})=><li><div><b>{title}</b><span>{note}</span></div>{children}</li>;

/** There is no wallet to show yet: the three ways to one. */
export function WalletStart({signedIn,typed,onLook}:{signedIn:boolean;/** The address the reader has just put aside. */typed:string;onLook(address:string):void}){
  const signIn=useSignIn(),[value,setValue]=useState(typed),[error,setError]=useState(''),id=useId();
  // A phone's ordinary browser has no wallet to connect; the one inside a wallet app does.
  const phone=useMedia(PHONE)&&!('ethereum' in window);
  const submit=(event:FormEvent)=>{event.preventDefault();const address=typedAddress(value);if(address)onLook(address);else setError(t('Geçerli bir adres değil. Adres 0x ile başlar ve 42 karakterdir.'));};
  return <section className="wa-start">
    <h1>{t('Cüzdanın tek ekranda')}</h1>
    <p>{t('Arc’taki bakiyen, son hareketlerin ve son bakışından beri ne değiştiği. Para gönderilmez, izin istenmez.')}</p>
    <ul>
      {!signedIn&&<Way title={t('Giriş yap')} note={t('Hesabına bağladığın cüzdan bilgisayarında ve telefonunda kendiliğinden açılır.')}><button type="button" className="tl-button is-main" onClick={()=>signIn()}>{t('Giriş yap')}</button></Way>}
      {phone?<Way title={t('Telefonda cüzdan bağlama')} note={t('Şu an yalnız bilgisayarda ya da cüzdan uygulamasının kendi tarayıcısında çalışıyor.')}/>
        :<Way title={signedIn?t('Cüzdanını hesabına bağla'):t('Tarayıcındaki cüzdanı bağla')} note={signedIn?t('Önce cüzdanını seçersin. Hesabına bağlamak için ücretsiz bir mesaj imzalarsın. İşlem değildir, para ya da izin vermez.'):t('Yalnız adresini okuruz. İmza istemeyiz.')}>
          <ConnectKitButton.Custom>{({show})=><button type="button" className={`tl-button${signedIn?' is-main':''}`} onClick={()=>show?.()}>{t('Cüzdan seç')}</button>}</ConnectKitButton.Custom></Way>}
      <Way title={t('Yalnız bir adrese bak')} note={t('Adres bu tarayıcıda hatırlanır, hesabına yazılmaz.')}>
        <form className="wa-form" noValidate onSubmit={submit}><input aria-label={t('Cüzdan adresi')} aria-invalid={!!error} aria-describedby={error?id:undefined} autoFocus={!!typed} placeholder="0x…" autoComplete="off" autoCapitalize="none" spellCheck={false} value={value} onChange={event=>{setValue(event.target.value);setError('');}}/><button type="submit" className="tl-button">{t('Bak')}</button></form>
        {error&&<p className="tl-bad" id={id} role="alert">{error}</p>}
      </Way>
    </ul>
  </section>;
}
