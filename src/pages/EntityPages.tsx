import {Navigate,useLocation,useParams} from 'react-router-dom';
import {AddressView} from '../components/terminal/entity/AddressView';
import {BlockView} from '../components/terminal/entity/BlockView';
import {EntityPage,Head} from '../components/terminal/entity/frame';
import {TransactionView} from '../components/terminal/entity/TransactionView';
import {addressTransactionRedirect,isAddress,isBlock,isHash} from '../entity-routes';
import entityTexts from '../i18n/entity-en.json';
import {addEnglish,t} from '../i18n/index';

addEnglish(entityTexts);

/** One page for each thing on Arc that has an address of its own. The key gives every subject its own memory. */
const Mistyped=({kind,children}:{kind:string;children:string})=><EntityPage><Head kind={kind} title={kind}/><p className="tl-none" role="alert">{children}</p></EntityPage>;

export function TransactionPage(){
  const hash=(useParams().hash||'').toLowerCase();
  return isHash(hash)?<EntityPage key={hash}><TransactionView hash={hash}/></EntityPage>:<Mistyped kind={t('İşlem')}>{t('Geçerli bir işlem numarası değil. İşlem numarası 0x ile başlar ve 66 karakterdir.')}</Mistyped>;
}
export function AddressPage(){
  const address=(useParams().address||'').toLowerCase(),{search,hash:fragment}=useLocation();
  if(!isAddress(address))return <Mistyped kind={t('Adres')}>{t('Geçerli bir adres değil. Adres 0x ile başlar ve 42 karakterdir.')}</Mistyped>;
  const moved=addressTransactionRedirect(address,search,fragment);
  return moved?<Navigate to={moved} replace/>:<EntityPage key={address}><AddressView address={address}/></EntityPage>;
}
export function BlockPage(){
  const block=(useParams().block||'').toLowerCase();
  return isBlock(block)?<EntityPage key={block}><BlockView block={block}/></EntityPage>:<Mistyped kind={t('Blok')}>{t('Geçerli bir blok numarası değil. Yalnız rakam ya da 0x ile başlayan blok hash’i yazılabilir.')}</Mistyped>;
}
