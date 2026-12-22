import { parsePublicKey } from './offsite-crypto';

type Env = Record<string, string | undefined>;
const required = ['OFFSITE_BACKUP_PUBLIC_KEY', 'OFFSITE_BACKUP_S3_ENDPOINT', 'OFFSITE_BACKUP_S3_BUCKET', 'OFFSITE_BACKUP_S3_ACCESS_KEY_ID', 'OFFSITE_BACKUP_S3_SECRET_ACCESS_KEY'] as const;

/** One filled setting shows the intent; from then on a missing one is reported instead of ignored. */
export const offsiteConfigured = (env: Env = process.env) => required.some(name => env[name]?.trim());

export function offsiteConfig(env: Env = process.env) {
  const [publicKey, endpoint, bucket, accessKeyId, secretAccessKey] = required.map(name => {
    const value = env[name]?.trim(); if (!value) throw new Error(`${name} is missing`); return value;
  });
  parsePublicKey(publicKey);
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('OFFSITE_BACKUP_S3_ENDPOINT must be a plain HTTPS address');
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) throw new Error('OFFSITE_BACKUP_S3_BUCKET is invalid');
  const prefix = env.OFFSITE_BACKUP_S3_PREFIX?.trim() || 'carpan/', region = env.OFFSITE_BACKUP_S3_REGION?.trim() || 'auto';
  if (!/^(?:[A-Za-z0-9_-]{1,64}\/){1,4}$/.test(prefix)) throw new Error('OFFSITE_BACKUP_S3_PREFIX is invalid');
  return { publicKey, prefix, storage: { endpoint, bucket, region, accessKeyId, secretAccessKey } };
}
