import {useEffect,type ReactNode} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {RefreshCw} from 'lucide-react';
import {t,useI18n} from '../i18n';
import {isChunkLoadError,walletPages} from '../chunk-reload';
import {AppErrorBoundary,type Failure} from './AppErrorBoundary';
import {ArcTerminalHeader} from './ArcTerminalHeader';
import './app-error-boundary.css';

function ErrorPanel({failure,retry,home}:{failure:Failure;retry:()=>void;home:ReactNode}){
  return <section className="app-error" role="alert">
    <h1>{t('Bu ekran açılamadı.')}</h1>
    <p>{t(isChunkLoadError(failure.error)?'Sayfanın dosyaları yüklenemedi. Bağlantın kopmuş ya da site güncellenmiş olabilir; yeniden denediğinde sayfa yenilenir.':'Sayfada beklenmeyen bir hata oluştu. Menüden başka bir bölüme geçebilir ya da yeniden deneyebilirsin.')}</p>
    <div className="app-error-actions"><button type="button" onClick={retry}><RefreshCw size={16} aria-hidden="true"/>{t('Yeniden dene')}</button>{home}</div>
  </section>;
}

function headerModule(pathname:string){
  if(pathname.startsWith('/finance')||pathname.startsWith('/pay/'))return 'finance';
  if(pathname==='/bridge')return 'bridge';
  if(/^\/arc\/(tx|blocks|addresses)\//.test(pathname))return 'explorer';
  return pathname==='/'||pathname.startsWith('/arc')?'overview':'account';
}

/** Pages draw their own header, so a crashed page takes it away; the error screen puts it back. */
export function PageErrorBoundary({children}:{children:ReactNode}){
  useI18n();
  const {pathname,search}=useLocation(),here=pathname+search;
  return <AppErrorBoundary resetKey={here} fallback={(failure,retry)=><div className="aw-terminal aw-terminal-v3 carpan-workspace">
    <AppErrorBoundary fallback={()=>null}><ArcTerminalHeader active={headerModule(pathname)}/></AppErrorBoundary>
    <main className="at-root-main at-module-main carpan-workspace-main"><ErrorPanel failure={failure} retry={retry} home={<Link to="/arc" onClick={()=>{if(here==='/arc')retry();}}>{t('Ana sayfa')}</Link>}/></main>
  </div>}>{children}</AppErrorBoundary>;
}

/** Last resort outside the router: a crash in sign-in, header or footer still leaves a way back. */
export function RootErrorBoundary({children}:{children:ReactNode}){
  useI18n();
  return <AppErrorBoundary fallback={(failure,retry)=><main className="app-error-root"><ErrorPanel failure={failure} retry={retry} home={<a href="/arc">{t('Ana sayfa')}</a>}/></main>}>{children}</AppErrorBoundary>;
}

/** Sits beside the routes inside Suspense, so it reports only pages that really reached the screen. */
export function ShownPage(){
  const {pathname}=useLocation();
  useEffect(()=>{walletPages.shown(pathname);},[pathname]);
  return null;
}
