import { randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const descriptions: Record<string, string> = {
  api_unhealthy: 'API yanıt vermiyor ya da sağlıksız.',
  index_unavailable: 'Arc indeksleyicisinin durumu okunamıyor.',
  index_lag: 'Arc indeksleyicisi zincirin 1.000 bloktan fazla gerisinde.',
  index_head_stale: 'Arc indeksleyicisi beş dakikadır yeni blok görmüyor.',
  backup_stale: 'Son 30 saatte veritabanı yedeği alınmadı.',
  restore_check_stale: 'Son 72 saatte yedekten geri yükleme denemesi geçmedi.',
  disk_space_low: 'Sunucuda boş disk %15 altında.',
  offsite_backup_missing: 'Sunucu dışı yedek ayarlı ama henüz hiç gönderilmedi.',
  offsite_backup_stale: 'Son 30 saatin yedeği sunucu dışına gönderilmedi.',
  offsite_backup_failed: 'Sunucu dışı yedekleme son denemede başarısız oldu.',
  monitor_read_failed: 'İzleme betiği veritabanını ya da diski okuyamadı.',
};
// Measured only from the database and the disk, so a read failure says nothing about them.
const unreadable = new Set(['index_unavailable', 'index_lag', 'index_head_stale', 'backup_stale', 'restore_check_stale', 'disk_space_low']);
export type AlertResult = 'not_configured' | 'unchanged' | 'sent' | 'failed';
type Pending = { issues: string[]; ended: string[]; id: string };
/** issues: the last state whose email was confirmed. pending: the state being sent.
 * uncertain: an email after the confirmed one may have arrived, so the owner may believe something else. */
type AlertState = { issues: string[]; pending: Pending | null; uncertain: boolean };

const texts = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');
function readState(file: string): AlertState | null {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8')) as Partial<AlertState>, pending = value.pending;
    if (!texts(value.issues)) return null;
    return { issues: value.issues, uncertain: value.uncertain === true, pending: pending && texts(pending.issues) && texts(pending.ended) && typeof pending.id === 'string' ? pending : null };
  } catch { return null; } // Missing or damaged: treated as "nothing was reported yet".
}
function writeState(file: string, state: AlertState) {
  const temporary = file + '.tmp', descriptor = openSync(temporary, 'w', 0o600);
  try { writeFileSync(descriptor, JSON.stringify(state)); fsyncSync(descriptor); } finally { closeSync(descriptor); }
  renameSync(temporary, file);
}

/** One email for each state change. The target is stored before the send and confirmed after it:
 * the same target is retried under one key, and a different one is sent even if it equals the confirmed state. */
export async function notifyOperations(root: string, report: { ok: boolean; issues: string[] }, env: Record<string, string | undefined> = process.env, send: typeof fetch = fetch): Promise<AlertResult> {
  const to = env.OPERATIONS_ALERT_EMAIL?.trim(), key = env.RESEND_API_KEY?.trim(), from = env.RESEND_FROM_EMAIL?.trim();
  if (!to || !key || !from || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to)) return 'not_configured';
  const file = join(root, 'operations-alert.json'), saved = readState(file), state = saved ?? { issues: [], pending: null, uncertain: false };
  const known = [...state.issues, ...(state.pending?.issues ?? []), ...(state.pending?.ended ?? [])], readFailed = report.issues.includes('monitor_read_failed');
  // Only known codes leave the server; anything else is reduced to one neutral word.
  const measured = report.issues.map(issue => Object.hasOwn(descriptions, issue) ? issue : 'unknown');
  if (!report.ok && !measured.length) measured.push('unknown');
  // An earlier problem that cannot be read now is neither solved nor confirmed: it stays in the state.
  const issues = [...new Set([...measured, ...(readFailed ? known.filter(issue => unreadable.has(issue)) : [])])].sort();
  const same = (other: string[]) => other.join() === issues.join();
  try {
    let pending = state.pending;
    if (!pending || !same(pending.issues)) {
      if (same(state.issues) && !state.uncertain) {
        if (pending || !saved) writeState(file, { issues, pending: null, uncertain: false });
        return 'unchanged';
      }
      pending = { issues, ended: [...new Set(state.uncertain ? known : state.issues)].filter(issue => !issues.includes(issue)).sort(), id: randomUUID() };
    }
    // Written before the send: a full or read-only disk shows up here instead of after the email.
    writeState(file, { issues: state.issues, pending, uncertain: true });
    const describe = (items: string[]) => items.map(issue => `- ${descriptions[issue] ?? 'Bilinmeyen sorun.'}`).join('\n');
    const carried = readFailed ? issues.filter(issue => unreadable.has(issue)) : [], current = issues.filter(issue => !carried.includes(issue)), { ended } = pending;
    const text = issues.length
      ? `Carpan sunucusunda sorun var:\n\n${describe(current)}${carried.length ? `\n\nDaha önce görülen, şu an ölçülemiyor:\n\n${describe(carried)}` : ''}${ended.length ? `\n\nDüzelenler:\n\n${describe(ended)}` : ''}\n\nDurum değişene kadar yeni e-posta gelmez.`
      : `Carpan sunucusundaki sorunlar düzeldi:\n\n${describe(ended)}`;
    // The same target keeps the same key and text, so a retry after a lost answer cannot send a second email.
    const response = await send('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `carpan-operations-${pending.id}` },
      body: JSON.stringify({ from, to: [to], subject: issues.length ? `Carpan: ${issues.length} sorun var` : 'Carpan: sorunlar düzeldi', text }),
    });
    if (!response.ok) {
      // The provider itself refused, so nothing new was delivered. A gateway error (501 and up) is a lost answer.
      if (response.status <= 500) writeState(file, { issues: state.issues, pending, uncertain: state.uncertain });
      return 'failed';
    }
    writeState(file, { issues, pending: null, uncertain: false }); return 'sent';
  } catch { return 'failed'; } // The exception may name the provider request; it is never logged.
}
