import {Monitor,Moon,Sun} from 'lucide-react';
import {useTheme} from '../theme';
import {useI18n} from '../i18n';

// "Açık" already means "open" in the dictionary, so both languages stand here.
const CHOICES=[['dark',{tr:'Koyu',en:'Dark'},Moon],['light',{tr:'Açık',en:'Light'},Sun],['system',{tr:'Sistem',en:'System'},Monitor]] as const;
export function ThemeChoice(){
  const {theme,setTheme}=useTheme(),{language}=useI18n();
  return <div className="carpan-theme-choice" role="group" aria-label={language==='en'?'Appearance':'Görünüm'}>
    {CHOICES.map(([value,label,Icon])=><button key={value} type="button" aria-pressed={theme===value} onClick={()=>setTheme(value)}><Icon size={16} aria-hidden="true"/><span>{label[language]}</span></button>)}
  </div>;
}
