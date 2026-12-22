import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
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
export type AlertResult = 'not_configured' | 'unchanged' | 'sent' | 'failed';
type AlertState = { issues: string[]; id: string };

function readState(file: string): AlertState | null {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8')) as AlertState;
    return Array.isArray(value.issues) && value.issues.every(issue => typeof issue === 'string') && typeof value.id === 'string' ? value : null;
  } catch { return null; } // Missing or damaged: treated as "nothing was reported yet".
}

/** One email for each state change. The new state is stored only after the send, so a failed send runs again next time. */
export async function notifyOperations(root: string, report: { ok: boolean; issues: string[] }, env: Record<string, string | undefined> = process.env, send: typeof fetch = fetch, now = Date.now()): Promise<AlertResult> {
  const to = env.OPERATIONS_ALERT_EMAIL?.trim(), key = env.RESEND_API_KEY?.trim(), from = env.RESEND_FROM_EMAIL?.trim();
  if (!to || !key || !from || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to)) return 'not_configured';
  // Only known codes leave the server; anything else is reduced to one neutral word.
  const issues = [...new Set(report.issues.map(issue => Object.hasOwn(descriptions, issue) ? issue : 'unknown'))].sort();
  if (!report.ok && !issues.length) issues.push('unknown');
  const file = join(root, 'operations-alert.json'), temporary = file + '.tmp', previous = readState(file);
  if (previous && previous.issues.join() === issues.join()) return 'unchanged';
  try {
    // Written before the send: a full or read-only disk shows up here instead of after the email.
    writeFileSync(temporary, JSON.stringify({ issues, id: randomUUID() } satisfies AlertState), { mode: 0o600 });
    if (!previous && !issues.length) { renameSync(temporary, file); return 'unchanged'; }
    const describe = (items: string[]) => items.map(issue => `- ${descriptions[issue] ?? 'Bilinmeyen sorun.'}`).join('\n');
    const ended = (previous?.issues ?? []).filter(issue => !issues.includes(issue));
    const text = issues.length
      ? `Carpan sunucusunda sorun var:\n\n${describe(issues)}${ended.length ? `\n\nDüzelenler:\n\n${describe(ended)}` : ''}\n\nDurum değişene kadar yeni e-posta gelmez.`
      : `Carpan sunucusundaki sorunlar düzeldi:\n\n${describe(ended)}`;
    // The same change keeps the same key and text, so a retry after a lost answer cannot send a second email.
    const change = createHash('sha256').update(JSON.stringify([previous?.id ?? new Date(now).toISOString().slice(0, 10), issues])).digest('hex');
    const response = await send('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `carpan-operations-${change}` },
      body: JSON.stringify({ from, to: [to], subject: issues.length ? `Carpan: ${issues.length} sorun var` : 'Carpan: sorunlar düzeldi', text }),
    });
    if (!response.ok) return 'failed';
    renameSync(temporary, file); return 'sent';
  } catch { return 'failed'; } // The exception may name the provider request; it is never logged.
}
