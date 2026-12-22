/**
 * wagmi configuration
 * Carpan wagmi configuration
 */

import { http, createConfig } from 'wagmi'
import { injected } from 'wagmi/connectors'
import { MAINNET_BRIDGE_CHAINS } from './bridge-mainnet-config'
import {bridgeWalletChains} from './bridge-networks'

const walletChains=[...MAINNET_BRIDGE_CHAINS,...bridgeWalletChains(true)];
export const config = createConfig({
  chains: [walletChains[0],...walletChains.slice(1)], // Wallet routes only; research stays Arc-only
  connectors: [injected()],
  transports: Object.fromEntries(walletChains.map(c=>[c.id,http(c.rpcUrls.default.http[0])])),
})
