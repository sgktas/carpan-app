import type { NextFunction, Request, Response } from 'express';
import { isIPv6 } from 'node:net';

type Bucket = { count: number; limit: number; expiresAt: number };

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

/** Bounded process-local limits. A full map drops the key that expires first among those still
 * under their own limit; exhausted keys stay, so flooding with new keys cannot reset a block. */
export class AuthRequestLimiter {
  private buckets = new Map<string, Bucket>();
  constructor(private maxKeys = 4096) {}
  consume(key: string, limit: number, windowMs: number, now = Date.now()) {
    for (const [entry, bucket] of this.buckets) if (bucket.expiresAt <= now) this.buckets.delete(entry);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= this.maxKeys) {
        let oldest: string | null = null, oldestAt = Infinity, earliest = Infinity;
        for (const [entry, item] of this.buckets) {
          earliest = Math.min(earliest, item.expiresAt);
          if (item.count < item.limit && item.expiresAt < oldestAt) { oldest = entry; oldestAt = item.expiresAt; }
        }
        if (oldest === null) return { allowed: false, retryAfter: Math.max(1, Math.ceil((earliest - now) / 1000)) };
        this.buckets.delete(oldest);
      }
      bucket = { count: 0, limit, expiresAt: now + windowMs };
      this.buckets.set(key, bucket);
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

export function createAuthRequestGuard(origin: string, maintenance: () => void, limiter = new AuthRequestLimiter()) {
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
    const policy = policies[`${req.method} ${path}`];
    if (policy) {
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
