import type { NextFunction, Request, Response } from 'express';

// Provider keys live in the path, query or user info of RPC URLs, and viem/ethers
// repeat the full URL in several error fields. Also matches JSON- and percent-escaped slashes.
const url = /[a-z][a-z0-9+.-]{0,15}(?::|%3a)(?:\\?\/|%2f){2}[^\s"<>`]*/gi;
const MAX_LENGTH = 2000;

function hostOnly(match: string): string {
  let rest = match.replace(/^.*?(?::|%3a)(?:\\?\/|%2f){2}/i, '');
  if (/^[^:/]*%3a/i.test(match)) rest = rest.replace(/%2f/gi, '/').replace(/%3a/gi, ':').replace(/%3f/gi, '?').replace(/%23/g, '#').replace(/%40/g, '@');
  const authority = rest.split(/[/\\?#]/, 1)[0], host = authority.slice(authority.lastIndexOf('@') + 1);
  // Anything that is not clearly a host (for example "user:pass" cut at a slash) is dropped entirely.
  return /^(\[[0-9a-f:.]+\]|[a-z0-9._-]+)(?::\d*)?(?![\w:.-])/i.exec(host)?.[1].replace(/\.+$/, '') || '[url]';
}

function read(value: object, key: string): unknown {
  try { return (value as Record<string, unknown>)[key]; } catch { return undefined; }
}

/** One log line for any thrown value: every URL keeps only its host, through the whole cause chain. */
export function safeError(error: unknown): string {
  const seen = new Set<object>(), parts: string[] = [];
  const add = (value: unknown, label = '') => {
    if (typeof value !== 'string' && typeof value !== 'number') return;
    const text = String(value).trim();
    // viem repeats details and metaMessages inside message.
    if (text && !parts.some(part => part.includes(text))) parts.push(label + text);
  };
  const visit = (value: unknown, depth: number) => {
    if (value === null || typeof value !== 'object') { if (depth === 0 || typeof value === 'string') add(typeof value === 'function' ? '' : String(value)); return; }
    if (seen.has(value) || depth > 8) return;
    seen.add(value);
    const name = read(value, 'name'), message = read(value, 'message');
    add(message, typeof name === 'string' && name ? `${name}: ` : '');
    if (!message) add(name);
    for (const key of ['shortMessage', 'reason', 'details', 'code', 'status']) add(read(value, key), key === 'code' || key === 'status' ? `${key} ` : '');
    for (const key of ['metaMessages', 'errors']) {
      const list = read(value, key);
      if (Array.isArray(list)) for (const item of list.slice(0, 10)) if (key === 'errors') visit(item, depth + 1); else add(item);
    }
    visit(read(value, 'error'), depth + 1); visit(read(value, 'cause'), depth + 1);
  };
  try { visit(error, 0); } catch { /* A hostile object must not break the code path that reports it. */ }
  // Redact before cutting, so a shortened line cannot end inside an unrecognized URL.
  // Control characters are removed because provider text must not forge log lines.
  const line = parts.join(' | ').replace(url, hostOnly).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\s]+/g, ' ').trim() || 'Unknown error';
  return line.length > MAX_LENGTH ? `${line.slice(0, MAX_LENGTH)}…` : line;
}

/** Status of a request Express or its body parser could not read, otherwise null. An upstream
 * error can also carry a status such as 401 or 429; that is not the status of our answer. */
function unreadableRequest(error: unknown): number | null {
  if (error === null || typeof error !== 'object') return null;
  const status = read(error, 'status');
  return typeof status === 'number' && status >= 400 && status < 500 && (read(error, 'expose') === true || error instanceof URIError) ? status : null;
}

/** Last Express handler. Without it Express prints the raw error and, outside production, returns its stack. */
export function apiErrorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  const status = unreadableRequest(error);
  // The route pattern, not the address: a path can hold a private payment link token.
  if (!status) console.error(`[Carpan] ${req.method} ${req.baseUrl || ''}${req.route?.path ?? ''} failed:`, safeError(error));
  // Express would do the same for a started reply, but would print the raw error first.
  if (res.headersSent) { req.socket.destroy(); return; }
  res.status(status || 500).set('Cache-Control', 'private, no-store').json({ error: status === 413 ? 'Gönderilen veri çok büyük. Küçültüp yeniden dene.'
    : status ? 'Gönderilen istek okunamadı. Bilgileri kontrol edip yeniden dene.' : 'Beklenmeyen bir sunucu hatası oluştu. Biraz sonra yeniden dene.' });
}

/** Bun prints an unhandled error raw and exits with code 1. A listener alone would keep the process
 * alive, so it exits the same way (the service manager then restarts it) after a redacted line. */
export function exitOnUnhandledErrors(): void {
  for (const event of ['unhandledRejection', 'uncaughtException'])
    process.on(event, (error: unknown) => { console.error(`[Carpan] ${event}:`, safeError(error)); process.exit(1); });
}
