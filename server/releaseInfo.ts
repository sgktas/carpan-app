import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type ReleaseInfo = { version: string | null; builtAt: string | null };

/** release.json is written by the release script. Local runs have none; a damaged one must not stop the API. */
export function readReleaseInfo(directory = process.cwd()): ReleaseInfo {
  try {
    const value = JSON.parse(readFileSync(join(directory, 'release.json'), 'utf8')) as { commit?: unknown; builtAt?: unknown };
    if (typeof value.commit !== 'string' || !/^[0-9a-f]{40}$/.test(value.commit)) throw new Error('Invalid commit');
    if (typeof value.builtAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(value.builtAt) || !Number.isFinite(Date.parse(value.builtAt))) throw new Error('Invalid build time');
    return { version: value.commit, builtAt: value.builtAt };
  } catch { return { version: null, builtAt: null }; }
}
