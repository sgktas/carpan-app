import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkBackupRestore, listBackups, productionPaths } from './backup-tools';
import { offsiteConfig, offsiteConfigured } from './offsite-config';
import { sealBackup } from './offsite-crypto';

type StoredFile = { size: number; arrayBuffer(): Promise<ArrayBuffer> };
export type OffsiteClient = { write(key: string, file: StoredFile): Promise<number>; stat(key: string): Promise<{ size: number }> };
type Marker = { ok: boolean; checkedAt: string; snapshotAt: string | null; object: string | null; bytes: number | null; error?: string; detail?: string };
export type OffsiteResult = { state: 'not_configured' } | { state: 'ok'; object: string; bytes: number } | { state: 'failed'; error: string; detail?: string };
class OffsiteFailure extends Error { constructor(readonly code: string, readonly detail?: string) { super(code); } }

const scratch = /^\.offsite-[0-9a-f-]{36}\.part$/;
function readMarker(file: string): Marker | null { try { return JSON.parse(readFileSync(file, 'utf8')) as Marker; } catch { return null; } }
/** Runs one step; only a fixed code and a short provider code may leave it, because messages can hold addresses or keys. */
async function step<T>(code: string, action: () => T | Promise<T>): Promise<T> {
  try { return await action(); }
  catch (error) { const detail = (error as { code?: unknown } | null)?.code; throw new OffsiteFailure(code, typeof detail === 'string' && /^[A-Za-z_]{1,40}$/.test(detail) ? detail : undefined); }
}

/** Encrypts the newest snapshot on this server, uploads it and checks the stored size. It never deletes remote files. */
export async function runOffsiteBackup(options: { root: string; backups: string; env?: Record<string, string | undefined>; client?: (storage: ReturnType<typeof offsiteConfig>['storage']) => OffsiteClient; now?: number }): Promise<OffsiteResult> {
  const { root, backups, env = process.env, now = Date.now() } = options;
  if (!offsiteConfigured(env)) return { state: 'not_configured' };
  const markerFile = join(root, 'offsite-backup.json'), previous = readMarker(markerFile);
  const publish = (marker: Marker) => { writeFileSync(markerFile + '.tmp', JSON.stringify(marker), { mode: 0o600 }); renameSync(markerFile + '.tmp', markerFile); };
  let temporary = '';
  try {
    const config = await step('configuration_invalid', () => offsiteConfig(env));
    const latest = await step('no_snapshot', () => { const item = listBackups(backups)[0]; if (!item) throw new Error(); return item; });
    const client = await step('configuration_invalid', () => (options.client ?? (storage => new Bun.S3Client(storage) as unknown as OffsiteClient))(config.storage));
    const object = `${config.prefix}${latest.name}.enc`, snapshotAt = new Date(latest.time).toISOString();
    if (previous?.ok && previous.object === object && previous.bytes) {
      const stored = await client.stat(object).catch(() => null);
      if (stored?.size === previous.bytes) { publish({ ...previous, checkedAt: new Date(now).toISOString() }); return { state: 'ok', object, bytes: previous.bytes }; }
    }
    // An unusable snapshot must not count as an off-site backup.
    await step('snapshot_invalid', () => checkBackupRestore(latest.file, root));
    // Left behind only when an earlier run was killed; systemd runs one instance at a time.
    for (const name of readdirSync(backups)) if (scratch.test(name)) unlinkSync(join(backups, name));
    temporary = join(backups, `.offsite-${randomUUID()}.part`);
    const { bytes } = await step('encryption_failed', () => sealBackup(latest.file, config.publicKey, temporary));
    await step('upload_failed', () => client.write(object, Bun.file(temporary)));
    await step('verification_failed', async () => { if ((await client.stat(object)).size !== bytes) throw new Error(); });
    publish({ ok: true, checkedAt: new Date(now).toISOString(), snapshotAt, object, bytes });
    return { state: 'ok', object, bytes };
  } catch (error) {
    const { code, detail } = error instanceof OffsiteFailure ? error : new OffsiteFailure('unexpected');
    publish({ ok: false, checkedAt: new Date(now).toISOString(), snapshotAt: previous?.snapshotAt ?? null, object: previous?.object ?? null, bytes: previous?.bytes ?? null, error: code, ...(detail ? { detail } : {}) });
    return { state: 'failed', error: code, ...(detail ? { detail } : {}) };
  } finally { if (temporary && existsSync(temporary)) unlinkSync(temporary); }
}

if (import.meta.main) {
  const paths = productionPaths(), result = await runOffsiteBackup({ root: paths.root, backups: paths.backups });
  console.log(JSON.stringify(result));
  if (result.state === 'failed') process.exitCode = 1;
}
