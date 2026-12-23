import { explorerRedirect } from './entity-routes';
import { parseReferralIntent, referralIntentPath } from './referral-intent';

/** Where an old link that lands on the Terminal ("/" or "/arc") should go; null keeps the Terminal. */
export function entryRedirect(search: string, hash: string, signedIn: boolean): string | null {
  const params = new URLSearchParams(search);
  if (params.get('view') === 'bridge') {
    params.delete('view');
    return `/bridge?${params}${hash}`;
  }
  if (params.has('to') && params.has('amount')) return `/arc/tools${search}`;
  const detail = explorerRedirect(params, hash);
  if (detail) return detail;
  const referral = signedIn ? parseReferralIntent(search) : null;
  return referral ? referralIntentPath(referral) : null;
}
