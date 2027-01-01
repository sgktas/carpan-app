/* carpan-localized */
import { useI18n } from './i18n/index';
import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { contractRedirect } from './entity-routes';
import { AuthContext, useAuthProvider } from './hooks/useAuth';
import { Layout } from './components/Layout';
import { CarpanFooter } from './components/CarpanFooter';
import { CarpanLoginProvider } from './components/CarpanLogin';
import { RouteScroll } from './components/RouteScroll';
// Shared styles that used to arrive with the landing page; other pages still rely on their load order.
import './pages/refvox-landing.css';
import './pages/carpan-hero.css';
import './pages/carpan-immersive.css';
import './pages/carpan-home-editorial.css';
import './pages/carpan-landing-light.css';
import './pages/carpan-react-bits-revision.css';
import './pages/carpan-home-surface-finish.css';
import { entryRedirect, plainHome } from './home-entry';
import { parseReferralIntent, rememberReferralIntent } from './referral-intent';
import {CarpanLoadingOverlay, CarpanPageLoading} from './components/CarpanLoadingOverlay';
import {withPageLoading} from './hooks/usePageLoading';
import {loadPage} from './chunk-reload';
import {PageErrorBoundary, ShownPage} from './components/PageErrorBoundary';
const pageLazy: typeof React.lazy = factory => React.lazy(() => Promise.resolve().then(() => withPageLoading(() => loadPage(factory))));

const ProductOverviewPage=pageLazy(()=>import('./pages/ProductOverviewPage').then(m=>({default:m.ProductOverviewPage})));
const LegalPage=pageLazy(()=>import('./pages/LegalPage').then(m=>({default:m.LegalPage})));
const ApiPage=pageLazy(()=>import('./pages/ApiPage').then(m=>({default:m.ApiPage})));
const SettingsPage = pageLazy(() => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })));
const WalletSetupPage = pageLazy(() => import('./pages/WalletSetupPage').then(m => ({ default: m.WalletSetupPage })));
const ProjectsPage = pageLazy(() => import('./pages/ProjectsPage').then(m => ({ default: m.ProjectsPage })));
const MyLinksPage = pageLazy(() => import('./pages/MyLinksPage').then(m => ({ default: m.MyLinksPage })));
const ReferralCenterPage = pageLazy(() => import('./pages/ReferralCenterPage').then(m => ({ default: m.ReferralCenterPage })));
const ParticipationsPage = pageLazy(() => import('./pages/ParticipationsPage').then(m => ({ default: m.ParticipationsPage })));
const IncomingPage = pageLazy(() => import('./pages/IncomingPage').then(m => ({ default: m.IncomingPage })));
const AdminPage = pageLazy(() => import('./pages/AdminPage').then(m => ({ default: m.AdminPage })));
const EscrowTestPage = import.meta.env.DEV ? pageLazy(() => import('./pages/EscrowTestPage').then(m => ({ default: m.EscrowTestPage }))) : null;
const ArcToolsPage = pageLazy(() => import('./pages/ArcToolsPage').then(m => ({ default: m.ArcToolsPage })));
const BridgePage = pageLazy(() => import('./pages/BridgePage').then(m => ({ default: m.BridgePage })));
const FinancePage = pageLazy(() => import('./pages/FinancePage').then(m => ({ default: m.FinancePage })));
const CollectionsPage = pageLazy(() => import('./pages/CollectionsPage').then(m => ({ default: m.CollectionsPage })));
const FinanceInvoicesPage = pageLazy(() => import('./pages/FinanceInvoicesPage').then(m => ({ default: m.FinanceInvoicesPage })));
const CollectionPaymentPage = pageLazy(() => import('./pages/CollectionsPage').then(m => ({ default: m.CollectionPaymentPage })));
const ArcRadarPage = pageLazy(() => import('./pages/ArcRadarPage').then(m => ({ default: m.ArcRadarPage })));
const TransactionPage = pageLazy(() => import('./pages/EntityPages').then(m => ({ default: m.TransactionPage })));
const BlockPage = pageLazy(() => import('./pages/EntityPages').then(m => ({ default: m.BlockPage })));
const AddressPage = pageLazy(() => import('./pages/EntityPages').then(m => ({ default: m.AddressPage })));

const EcosystemPage = pageLazy(() => import('./pages/EcosystemPage').then(m => ({ default: m.EcosystemPage })));
function TerminalEntryRoute() {
  const location = useLocation();
  const { user } = React.useContext(AuthContext)!;
  const referral = parseReferralIntent(location.search);
  React.useEffect(() => { rememberReferralIntent(referral); }, [referral?.projectId, referral?.linkId]);
  const target = entryRedirect(location.search, location.hash, Boolean(user)) ?? plainHome(location.pathname, location.search, location.hash);
  return target ? <Navigate to={target} replace /> : <ArcRadarPage />;
}

/** Contracts share the page of every other address. */
function ContractRedirect(){
  const {address=''}=useParams(),{search,hash}=useLocation();
  return <Navigate to={contractRedirect(address,search,hash)} replace/>;
}

function LegacyAccountRoute(){
  const {hash}=useLocation();
  return <Navigate to={hash==='#account'?'/settings?tab=security#account':'/settings?tab=profile'} replace/>;
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const auth = useAuthProvider();
  if (auth.loading) return <CarpanPageLoading/>;
  return (
    <AuthContext.Provider value={auth}>
      {children}
    </AuthContext.Provider>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const auth = React.useContext(AuthContext);
  const location = useLocation();
  if (!auth.user) return <Navigate to={`/?login=1&next=${encodeURIComponent(location.pathname + location.search + location.hash)}`} replace />;
  return <Layout>{children}</Layout>;
}

export default function App() {
  useI18n();
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <RouteScroll />
      <CarpanLoadingOverlay/>
      <AuthGate>
        <CarpanLoginProvider>
        <PageErrorBoundary>
        <Suspense fallback={<CarpanPageLoading/>}>
        <Routes>
          <Route path="/" element={<TerminalEntryRoute />} />
          <Route path="/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/terms" element={<LegalPage kind="terms" />} />
          <Route path="/login" element={null} />
          <Route path="/register" element={null} />
          <Route path="/about" element={<ProductOverviewPage/>} />
          <Route path="/developers" element={<ApiPage/>} />
          <Route path="/profile" element={<LegacyAccountRoute/>} />
          <Route path="/settings" element={<Layout><SettingsPage /></Layout>} />
          <Route path="/wallet/setup" element={<Layout><WalletSetupPage /></Layout>} />
          <Route path="/arc" element={<TerminalEntryRoute />} />
          <Route path="/ecosystem/:id?" element={<EcosystemPage />} />
          <Route path="/onchain/projects/:id?" element={<EcosystemPage />} />
          <Route path="/arc/addresses/:address" element={<AddressPage />} />
          <Route path="/arc/tx/:hash" element={<TransactionPage />} />
          <Route path="/arc/blocks/:block" element={<BlockPage />} />
          <Route path="/arc/contracts/:address" element={<ContractRedirect />} />
          <Route path="/arc/tools" element={<ArcToolsPage />} />
          <Route path="/bridge" element={<BridgePage />} />
          <Route path="/finance" element={<FinancePage />} />
          <Route path="/finance/collections" element={<CollectionsPage />} />
          <Route path="/finance/invoices" element={<FinanceInvoicesPage />} />
          <Route path="/pay/:token" element={<CollectionPaymentPage />} />
          <Route path="/dashboard" element={<LegacyAccountRoute/>} />
          <Route path="/projects" element={<ProtectedRoute><ProjectsPage /></ProtectedRoute>} />
          <Route path="/my-links" element={<ProtectedRoute><MyLinksPage /></ProtectedRoute>} />
          <Route path="/referral-center" element={<ProtectedRoute><ReferralCenterPage /></ProtectedRoute>} />
          <Route path="/participations" element={<ProtectedRoute><ParticipationsPage /></ProtectedRoute>} />
          <Route path="/incoming" element={<ProtectedRoute><IncomingPage /></ProtectedRoute>} />
          {/* Keep old bookmarks working while sending users to the free product flow. */}
          <Route path="/packages" element={<Navigate to="/my-links" replace />} />
          <Route path="/usdc" element={<Navigate to="/settings?tab=profile" replace />} />
          <Route path="/admin" element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
          {EscrowTestPage && <Route path="/escrow-test" element={<ProtectedRoute><EscrowTestPage /></ProtectedRoute>} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <ShownPage />
        </Suspense>
        </PageErrorBoundary>
        <CarpanFooter />
        </CarpanLoginProvider>
      </AuthGate>
    </BrowserRouter>
  );
}
