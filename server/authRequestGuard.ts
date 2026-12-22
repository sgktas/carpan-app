import type { NextFunction, Request, Response } from 'express';
import { isIPv6 } from 'node:net';

type Share = { network: string; max: number; held: number };
type Bucket = { count: number; limit: number; expiresAt: number; shares: Share[] };

/** One quota per client: exact IPv4, but a whole /64 for IPv6 because one subscriber owns all of it. */
export function clientKey(ip?: string): string {
  const address = (ip || '').trim().toLowerCase().replace(/%.*$/, '').replace(/^::ffff:(?=\d+\.)/, '');
  if (!address) return 'unknown';
  if (!isIPv6(address)) return address.slice(0, 64);
  const [head, tail] = address.split('::'), groups = (part = '') => part.split(':').filter(Boolean).flatMap(group => {
    if (!group.includes('.')) return [Number.parseInt(group, 16)];
    const [a, b, c, d] = group.split('.').map(Number); return [a * 256 + b, c * 256 + d];
  });
  const left = groups(head), right = groups(tail), full = [...left, ...Array<number>(Math.max(0, 8 - left.length - right.length)).fill(0), ...right];
  if (full.slice(0, 5).every(group => group === 0) && full[5] === 0xffff) return [full[6] >> 8, full[6] & 255, full[7] >> 8, full[7] & 255].join('.');
  return `${full.slice(0, 4).map(group => group.toString(16)).join(':')}::/64`;
}

/** The most buckets one network may hold, narrowest first. With 4,096 keys: 64 per IPv6 /56 (one subscriber), 256 per /48 (one site),
 * 1,024 per IPv6 /32 or IPv4 /16 (one provider), and 2,048 for all of IPv6, so IPv4 always keeps half. */
function networkShares(key: string, maxKeys: number): Share[] {
  const share = (network: string, part: number) => ({ network, max: Math.max(1, Math.floor(maxKeys / part)), held: 0 });
  const v6 = /([0-9a-f]+:[0-9a-f]+):([0-9a-f]+):([0-9a-f]+)::\/64$/.exec(key);
  if (v6) return [share(`${v6[1]}:${v6[2]}:${(Number.parseInt(v6[3], 16) >> 8).toString(16)}00::/56`, 64), share(`${v6[1]}:${v6[2]}::/48`, 16), share(`${v6[1]}::/32`, 4), share('::/0', 2)];
  const v4 = /(?:^|:)(\d+\.\d+)\.\d+\.\d+$/.exec(key);
  return v4 ? [share(`${v4[1]}.0.0/16`, 4)] : [];
}

/** Bounded process-local limits. A full map drops the least used key still under its own limit (on a tie, the one
 * that expires first), so flooding with new keys cannot reset a block or a count that is close to its limit.
 * A network that has used its share makes room among its own keys only, by the same rule. */
export class AuthRequestLimiter {
  private buckets = new Map<string, Bucket>();
  private shares = new Map<string, Share>();
  private nextExpiry = Infinity;
  constructor(private maxKeys = 4096) {}
  private drop(key: string) {
    for (const share of this.buckets.get(key)?.shares || []) if (--share.held === 0) this.shares.delete(share.network);
    this.buckets.delete(key);
  }
  consume(key: string, limit: number, windowMs: number, now = Date.now()) {
    // Sweep only when something has expired; a flood of repeated keys must not rescan the whole map.
    if (now >= this.nextExpiry) {
      this.nextExpiry = Infinity;
      for (const [entry, item] of this.buckets) if (item.expiresAt <= now) this.drop(entry); else this.nextExpiry = Math.min(this.nextExpiry, item.expiresAt);
    }
    let bucket = this.buckets.get(key);
    if (!bucket) {
      const shares = networkShares(key, this.maxKeys).map(share => this.shares.get(share.network) || share), full = shares.findIndex(share => share.held >= share.max);
      if (full >= 0 || this.buckets.size >= this.maxKeys) {
        let idle: string | null = null, idleCount = Infinity, idleAt = Infinity, earliest = Infinity;
        for (const [entry, item] of this.buckets) {
          if (full >= 0 && item.shares[full] !== shares[full]) continue;
          earliest = Math.min(earliest, item.expiresAt);
          if (item.count < item.limit && (item.count < idleCount || item.count === idleCount && item.expiresAt < idleAt)) { idle = entry; idleCount = item.count; idleAt = item.expiresAt; }
        }
        if (idle === null) return { allowed: false, retryAfter: Math.max(1, Math.ceil((earliest - now) / 1000)) };
        this.drop(idle);
      }
      bucket = { count: 0, limit, expiresAt: now + windowMs, shares };
      this.buckets.set(key, bucket);
      this.nextExpiry = Math.min(this.nextExpiry, bucket.expiresAt);
      for (const share of shares) { share.held++; this.shares.set(share.network, share); }
    }
    if (bucket.count >= limit) return { allowed: false, retryAfter: Math.max(1, Math.ceil((bucket.expiresAt - now) / 1000)) };
    bucket.count++;
    return { allowed: true, retryAfter: 0 };
  }
  get size() { return this.buckets.size; }
}

const policies: Record<string, { group: string; limit: number }> = {
  'POST /wallet/challenge': { group: 'wallet-start', limit: 20 },
  'POST /wallet/complete': { group: 'wallet-complete', limit: 60 },
  'GET /google/start': { group: 'oauth-start', limit: 30 },
  'GET /x/start': { group: 'oauth-start', limit: 30 },
  'POST /x/link/start': { group: 'oauth-start', limit: 30 },
  'POST /email/start': { group: 'email-start', limit: 20 },
  'POST /email/complete': { group: 'email-complete', limit: 60 },
  'POST /nonce': { group: 'wallet-link-start', limit: 10 },
  'POST /verify': { group: 'wallet-link-complete', limit: 30 },
  'POST /google-link/preview': { group: 'google-wallet-link-start', limit: 10 },
  'POST /google-link/complete': { group: 'google-wallet-link-complete', limit: 30 },
};

export function createAuthRequestGuard(origin: string, maintenance: () => void) {
  // One map per action, so exhausting a cheap action cannot block the sign-in methods.
  const limiters = new Map<string, AuthRequestLimiter>();
  return (req: Request, res: Response, next: NextFunction) => {
    res.set('Cache-Control', 'private, no-store');
    // Browser mutations must come from this site. Missing Origin supports non-browser clients.
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const requestOrigin = req.get('Origin');
      if ((requestOrigin && requestOrigin !== origin) || req.get('Sec-Fetch-Site') === 'cross-site') {
        return res.status(403).json({ error: 'Giriş isteği bu siteden başlatılmalıdır.' });
      }
    }
    // Express accepts case-insensitive paths and one trailing slash by default.
    const path = req.path.replace(/\/+$/, '').toLowerCase() || '/';
    // It also answers HEAD with the GET handler, so HEAD spends the same quota.
    const policy = policies[`${req.method === 'HEAD' ? 'GET' : req.method} ${path}`];
    if (policy) {
      const limiter = limiters.get(policy.group) || new AuthRequestLimiter();
      limiters.set(policy.group, limiter);
      const result = limiter.consume(`${policy.group}:${clientKey(req.ip || req.socket.remoteAddress)}`, policy.limit, 900_000);
      if (!result.allowed) {
        res.set('Retry-After', String(result.retryAfter));
        return res.status(429).json({ error: 'Çok fazla giriş isteği. Biraz sonra tekrar deneyin.' });
      }
    }
    maintenance();
    next();
  };
}
