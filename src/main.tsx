/*
 *  ███████╗████████╗██╗   ██╗██████╗ ██╗ ██████╗
 *  ██╔════╝╚══██╔══╝██║   ██║██╔══██╗██║██╔═══██╗
 *  ███████╗   ██║   ██║   ██║██║  ██║██║██║   ██║
 *  ╚════██║   ██║   ██║   ██║██║  ██║██║██║   ██║
 *  ███████║   ██║   ╚██████╔╝██████╔╝██║╚██████╔╝
 *  ╚══════╝   ╚═╝    ╚═════╝ ╚═════╝ ╚═╝ ╚═════╝
 *
 *  Carpan application entry point
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConnectKitProvider } from 'connectkit'
import { Toaster } from 'sonner'
import { config } from './config'
import App from './App'
import './index.css'
import './styles/tokens.css'
import './carpan-theme.css'
import './carpan-navigation.css'
import './carpan-quality.css'
import './carpan-data-workspace.css'
import './carpan-workspace-finish.css'
import './carpan-appearance.css'
import './light-workspaces.css'
import './carpan-react-bits-workspaces.css'
import './carpan-studio-navigation.css'
import {ThemeProvider,useTheme} from './theme'
import { I18nProvider, useI18n } from './i18n'
import { RootErrorBoundary } from './components/PageErrorBoundary'

function LocalizedApp(){const {language}=useI18n(),{resolved}=useTheme();return <ConnectKitProvider mode={resolved} options={{language:language==='en'?'en-US':'tr-TR'}}><App/><Toaster position="top-center" theme={resolved}/></ConnectKitProvider>;}

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider><I18nProvider><RootErrorBoundary><LocalizedApp/></RootErrorBoundary></I18nProvider></ThemeProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
)
