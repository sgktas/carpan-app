import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';

export type Theme='dark'|'light'|'system';
type Shown='dark'|'light';
const key='carpan.theme';
const device=window.matchMedia('(prefers-color-scheme: light)');
/** index.html applies the same rule before the first paint. Without a stored choice the site is dark. */
function readTheme():Theme{try{const stored=localStorage.getItem(key);return stored==='light'||stored==='system'?stored:'dark';}catch{return 'dark';}}
const resolve=(theme:Theme):Shown=>theme==='system'?device.matches?'light':'dark':theme;
function applyTheme(theme:Shown){document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='light'?'#ffffff':'#0b0f17');}
applyTheme(resolve(readTheme()));
const ThemeContext=createContext<{theme:Theme;resolved:Shown;setTheme:(theme:Theme)=>void}>({theme:'dark',resolved:'dark',setTheme:()=>{}});
export function ThemeProvider({children}:{children:ReactNode}){
 const [theme,setValue]=useState<Theme>(readTheme),[resolved,setResolved]=useState<Shown>(()=>resolve(readTheme()));
 function show(value:Theme){const shown=resolve(value);applyTheme(shown);setValue(value);setResolved(shown);}
 function setTheme(value:Theme){show(value);try{localStorage.setItem(key,value);}catch{/* This tab can still change theme when storage is unavailable. */}}
 useEffect(()=>{const sync=(event:StorageEvent)=>{if(event.key===key||event.key===null)show(readTheme());};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);},[]);
 useEffect(()=>{if(theme!=='system')return;const follow=()=>show('system');device.addEventListener('change',follow);return()=>device.removeEventListener('change',follow);},[theme]);
 return <ThemeContext.Provider value={{theme,resolved,setTheme}}>{children}</ThemeContext.Provider>;
}
export const useTheme=()=>useContext(ThemeContext);
