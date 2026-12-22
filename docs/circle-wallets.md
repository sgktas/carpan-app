# CARPAN account wallets (Arc Testnet)

CARPAN provides an optional Circle user-controlled EOA wallet setup after normal account sign-in. Creation requires the owner's Circle email authorization and approval. Existing Google, email and external-wallet sign-in remain available.

## Account flow

- Main login/register offers an optional wallet destination; Settings → Security also links to `/wallet/setup`.
- The old `/finance?view=wallet` route redirects to that account page.
- The backend validates Circle user credentials through Circle and binds the returned user ID to one authenticated CARPAN account. Device-token subjects identify devices and are never compared with end-user IDs.
- Returning CARPAN sessions can read the linked wallet and token balances using backend-only Circle API credentials, without storing Circle user tokens in the browser or requiring repeated wallet authorization for public reads.
- Wallet listing and balances enforce the stored owner identity and Arc Testnet scope. Cross-account binding cannot overwrite an existing association.
- Native USDC and its canonical ERC-20 interface represent the same balance on Arc; the account view displays it once without adding the two representations.

## Configuration

`CIRCLE_WALLETS_ENABLED=true`, a test-only `CIRCLE_API_KEY`, and `CIRCLE_APP_ID` are required on the backend. `VITE_CIRCLE_WALLETS_ENABLED=true` enables the frontend entry points. Secrets must never use a `VITE_` prefix or enter Git, build output or logs.

The integration creates **Arc Testnet wallets only**. Test tokens have no monetary value. Gateway mainnet writes remain separately disabled.

### Gated outbound transfer pilot

`CIRCLE_WALLET_TRANSFERS_ENABLED` defaults to `false`. A separate local pilot implements canonical Arc Testnet USDC transfers, limited to 10 test USDC per transfer. It is not enabled in production. Owner-operated local acceptance completed on 4 November 2026 as described below.

Sending requires fresh Circle authorization, an expiring review of the exact recipient, amount and gas reserve, explicit consent, and the owner's approval in Circle's hosted window. The same USDC balance must cover both amount and gas. Existing account sign-in alone cannot authorize a transfer.

Each request is persisted before contacting Circle and retains an immutable idempotency key for bounded recovery. An unresolved request blocks a second transfer from that wallet. A Circle completion response alone does not produce a successful receipt: CARPAN also verifies the canonical USDC transfer, amount, sender, recipient and block on Arc Testnet RPC. Failed verification remains pending and retryable without creating a new payment.

## Acceptance evidence

Owner-operated local browser checks on 3 November 2026 completed CARPAN email sign-in, Circle email authorization, approved wallet creation, page reload, sign-out, re-entry to the same wallet, and funded balances. The final balance view showed 40 test USDC, 20 test EURC and 0.0001 test cirBTC. No customer traction or mainnet wallet acceptance is implied.

Automated checks cover device/user identity separation, provider validation, immutable linking, owner/session isolation, pending-request recovery, read-only account restoration and USDC deduplication. Transfer pilot tests additionally cover quote expiry, amount/gas bounds, concurrent confirmation, lost responses, provider mismatches and independent receipt verification. Mainnet wallet support and production transfer rollout require separate acceptance.

On 4 November 2026 the owner authorized a local Arc Testnet transfer of 0.10 test USDC from the linked Circle wallet to their external wallet. Transaction [`0xd61706c2a700769d5539ba103c8181f3bc72efcbbd090a30df359499f3c07a42`](https://testnet.arcscan.app/tx/0xd61706c2a700769d5539ba103c8181f3bc72efcbbd090a30df359499f3c07a42) reached `COMPLETE`; an independent RPC check verified the canonical USDC event and block. The inline receipt survived a full page reload without a new Circle authorization, and the balance refreshed from 40 to 39.898894 test USDC. This verifies one owner-operated testnet transfer, not mainnet readiness or customer usage.

Sources: [Circle Wallets](https://developers.circle.com/wallets/user-controlled), [Arc contract reference](https://docs.arc.io/arc/references/contract-addresses).
