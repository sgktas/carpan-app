import {useState,type ReactNode} from 'react';
import {Link} from 'react-router-dom';
import {t,getLocale} from '../../../i18n/index';
import {readAmount} from '../../../number-format';
import {COINS,EMPTY_FILTER,KIND_GROUPS,coinOf,type Filter} from '../../../tx-filter';
import {typedAddress} from '../../../wallet-page';
import {useSignIn} from '../AddressTools';
import type {Filtering,Need} from './useFilter';

const QUICK=['100','1000','10000'];
export const countText=(value:number)=>value.toLocaleString(getLocale());
/** A plain decimal the way the language writes it, every digit kept. */
export function writtenAmount(value:string):string{const [whole,part]=value.split('.');return BigInt(whole||0).toLocaleString(getLocale())+(part?(getLocale().startsWith('tr')?',':'.')+part:'');}

const Line=({label,children}:{label:string;children:ReactNode})=><div role="group" aria-label={label||undefined}><span className="tf-label">{label}</span><div>{children}</div></div>;
export const Chip=({on,onPress,children}:{on:boolean;onPress():void;children:ReactNode})=><button type="button" className="tf-chip" aria-pressed={on} onClick={onPress}>{children}</button>;

/** An address is taken as soon as it is whole; until then the list stays as it is. */
function AddressField({label,value,onValue}:{label:string;value:string;onValue(address:string):void}){
  const [text,setText]=useState(value),wrong=text.trim().length>=42&&!typedAddress(text);
  return <><input className="tf-address" aria-label={label} aria-invalid={wrong} placeholder="0x…" autoComplete="off" autoCapitalize="none" spellCheck={false} value={text}
    onChange={event=>{setText(event.target.value);const address=typedAddress(event.target.value);if(address)onValue(address);else if(!event.target.value.trim())onValue('');}}/>
    {wrong&&<span className="tf-note" role="alert">{t('Geçerli bir adres değil. Adres 0x ile başlar ve 42 karakterdir.')}</span>}</>;
}
function AmountField({value,onValue}:{value:string;onValue(amount:string):void}){
  const [typed,setTyped]=useState<string|null>(null),wrong=!!typed?.trim()&&readAmount(typed,getLocale())===null;
  return <input className="tf-amount" inputMode="decimal" aria-label={t('En az tutar')} aria-invalid={wrong} placeholder="0" maxLength={24} value={typed??(value&&writtenAmount(value))} onBlur={()=>setTyped(null)}
    onChange={event=>{const text=event.target.value,amount=text.trim()?readAmount(text,getLocale()):'';setTyped(text);if(amount!==null)onValue(amount);}}/>;
}

export function NeedNote({need,onSignIn}:{need:Exclude<Need,null>;onSignIn():void}){
  return need==='account'?<>{t('Cüzdanım ve Takip listem için giriş gerekir.')} <button type="button" className="tf-link" onClick={onSignIn}>{t('Giriş yap')}</button></>
    :<>{t('Hesabına bağlı bir cüzdan yok.')} <Link className="tf-link" to="/arc?view=wallet">{t('Cüzdanını bağla')}</Link></>;
}

/** Every choice works at once; there is nothing to save. `foot` adds what only the phone needs. */
export function FilterPanel({filtering,children,foot}:{filtering:Filtering;children?:ReactNode;foot?:ReactNode}){
  const {filter,set,kinds,matched,total,active,source,needOf,pathOf}=filtering,signIn=useSignIn(),failed=filter.result==='failed',coin=coinOf(filter.token);
  const [custom,setCustom]=useState(!coin),[person,setPerson]=useState(filter.who.startsWith('0x')),[asked,setAsked]=useState<'me'|'watch'|null>(null),need=asked&&needOf(asked);
  const change=(part:Partial<Filter>)=>set({...filter,...part});
  const pickWho=(who:'all'|'me'|'watch')=>{setPerson(false);if(who!=='all'&&needOf(who)){setAsked(who);change({who:'all'});}else{setAsked(null);change({who});}};
  return <div className="tf-panel">
    <Line label={t('Sonuç')}>{([['all','Hepsi'],['ok','Başarılı'],['failed','Başarısız']] as const).map(([id,label])=><Chip key={id} on={filter.result===id} onPress={()=>{if(id==='failed')setCustom(false);change({result:id});}}>{t(label)}</Chip>)}</Line>
    {failed?<p className="tf-note">{t('Başarısız işlemde para hareket etmez. Bu yüzden tür, token ve tutar seçilemez.')}</p>:<>
      <Line label={t('Tür')}>{KIND_GROUPS.map(({id,label})=><Chip key={id} on={filter.kinds.includes(id)} onPress={()=>change({kinds:filter.kinds.includes(id)?filter.kinds.filter(kind=>kind!==id):[...filter.kinds,id]})}>{t(label)} {source!=='waiting'&&<small>{countText(kinds[id]||0)}</small>}</Chip>)}</Line>
      <Line label={t('Token')}><Chip on={!custom&&!filter.token} onPress={()=>{setCustom(false);change({token:''});}}>{t('Hepsi')}</Chip>
        {COINS.map(({symbol,address})=><Chip key={symbol} on={!custom&&filter.token===address} onPress={()=>{setCustom(false);change({token:address});}}>{symbol}</Chip>)}
        <Chip on={custom} onPress={()=>{setCustom(true);change({token:'',min:''});}}>{t('Adresle seç')}</Chip>
        {custom&&<AddressField label={t('Token kontrat adresi')} value={filter.token} onValue={token=>{if(token!==filter.token)change({token,min:''});}}/>}</Line>
      {!custom&&coin&&<Line label={t('En az tutar')}><AmountField value={filter.min} onValue={min=>change({min})}/><span>{coin.symbol}</span>
        {QUICK.map(min=><Chip key={min} on={filter.min===min} onPress={()=>change({min:filter.min===min?'':min})}>{writtenAmount(min)}</Chip>)}</Line>}
    </>}
    <Line label={t('Kimin')}>{([['all','Herkes'],['me','Cüzdanım'],['watch','Takip listem']] as const).map(([id,label])=><Chip key={id} on={!person&&filter.who===id} onPress={()=>pickWho(id)}>{t(label)}</Chip>)}
      <Chip on={person} onPress={()=>{setAsked(null);setPerson(true);change({who:'all'});}}>{t('Bir adres')}</Chip>
      {person&&<AddressField label={t('Adres')} value={filter.who.startsWith('0x')?filter.who:''} onValue={who=>change({who:who||'all'})}/>}
      {need&&<p className="tf-note" role="status"><NeedNote need={need} onSignIn={()=>signIn(pathOf({...filter,who:asked!}))}/></p>}</Line>
    {children}
    <div className="tf-end"><span role="status">{!active?t('Seçim yapmadın, bütün akış görünüyor'):source==='waiting'?t('Kayıt okunuyor…'):t('{0} işlemden {1} tanesi uyuyor',[countText(total),countText(matched)])}</span>
      {active&&<button type="button" className="tf-link" onClick={()=>{setCustom(false);setPerson(false);setAsked(null);set(EMPTY_FILTER);}}>{t('Temizle')}</button>}{foot}</div>
  </div>;
}
