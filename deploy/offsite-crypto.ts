import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomUUID, type KeyObject } from 'node:crypto';
import { closeSync, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { basename, join } from 'node:path';
import { backupTimestamp } from './backup-tools';

/*
 * File format, version 1. All numbers are big-endian.
 *   header, 64 bytes: "CARPANBK" | version 1 | 3 zero bytes | block size (4) | key id (16) | one-time X25519 public key (32)
 *   blocks: AES-256-GCM of up to one block of content, followed by its 16-byte tag
 * File key: HKDF-SHA256(X25519 shared secret, salt = header, info = "carpan-backup-v1"). The one-time private key is discarded,
 * so the server cannot open its own uploads. Nonce: block number (11 bytes) | 1 for the last block, else 0. The header is
 * authenticated with every block, so a change, a cut, a repeat or a new order of blocks is detected.
 * Content: length (4) | JSON {v,name,databaseBytes,webhookKey} | database bytes. The webhook key exists only inside the encryption.
 */
const MAGIC = Buffer.from('CARPANBK'), HEADER = 64, TAG = 16, BLOCK = 1 << 20;
const PUBLIC = 'carpan-backup-public-v1.', SECRET = 'carpan-backup-secret-v1.', WEBHOOK_KEY = '.finance-webhooks.key';
const PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex'); // Fixed DER prefix of an X25519 private key.

type Contents = { name: string; databaseBytes: number; webhookKey: string | null };
const raw = (key: KeyObject) => Buffer.from(key.export({ format: 'jwk' }).x!, 'base64url');
const importPublic = (bytes: Buffer) => createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: bytes.toString('base64url') }, format: 'jwk' });
const keyId = (publicKey: Buffer) => createHash('sha256').update('carpan-backup-key').update(publicKey).digest().subarray(0, 16);
function keyBytes(text: string, prefix: string) {
  const value = text.trim(), bytes = Buffer.from(value.slice(prefix.length), 'base64url');
  if (!value.startsWith(prefix) || bytes.length !== 32 || bytes.toString('base64url') !== value.slice(prefix.length)) throw new Error(`Backup key is invalid; expected ${prefix}...`);
  return bytes;
}
export function parsePublicKey(text: string) {
  const bytes = keyBytes(text, PUBLIC); if (bytes.every(byte => byte === 0)) throw new Error('Backup key is invalid'); return bytes;
}
export function generateBackupKeys() {
  const pair = generateKeyPairSync('x25519');
  return { publicKey: PUBLIC + raw(pair.publicKey).toString('base64url'), secretKey: SECRET + pair.privateKey.export({ format: 'jwk' }).d! };
}
function fileKey(privateKey: KeyObject, publicKey: KeyObject, header: Buffer) {
  const shared = diffieHellman({ privateKey, publicKey });
  if (shared.every(byte => byte === 0)) throw new Error('Backup key is invalid');
  return Buffer.from(hkdfSync('sha256', shared, header, 'carpan-backup-v1', 32));
}
function nonce(index: number, last: boolean) { const value = Buffer.alloc(12); value.writeUIntBE(index, 5, 6); value[11] = last ? 1 : 0; return value; }
function writeAll(file: number, data: Buffer) { for (let offset = 0; offset < data.length;) offset += writeSync(file, data, offset); }
function readFull(file: number, target: Buffer) { let offset = 0; while (offset < target.length) { const count = readSync(file, target, offset, target.length - offset, null); if (!count) break; offset += count; } return offset; }

function readWebhookKey(snapshot: string): string | null {
  const file = snapshot + WEBHOOK_KEY; if (!existsSync(file)) return null;
  const info = lstatSync(file); if (!info.isFile() || info.size > 128) throw new Error('Finance webhook backup key file is invalid');
  const value = readFileSync(file, 'utf8').trim(); if (!/^[0-9a-f]{64}$/i.test(value)) throw new Error('Finance webhook backup key file is invalid');
  return value.toLowerCase();
}

/** Encrypts one named snapshot and its webhook key into a new file. Memory use stays near two blocks. */
export function sealBackup(snapshot: string, publicKeyText: string, target: string): { bytes: number } {
  const recipient = parsePublicKey(publicKeyText), name = basename(snapshot);
  if (!Number.isFinite(backupTimestamp(name)) || !lstatSync(snapshot).isFile()) throw new Error('Expected a named backup snapshot');
  const webhookKey = readWebhookKey(snapshot), oneTime = generateKeyPairSync('x25519'), header = Buffer.alloc(HEADER);
  MAGIC.copy(header); header[8] = 1; header.writeUInt32BE(BLOCK, 12); keyId(recipient).copy(header, 16); raw(oneTime.publicKey).copy(header, 32);
  const key = fileKey(oneTime.privateKey, importPublic(recipient), header), source = openSync(snapshot, 'r');
  let output: number | null = null, complete = false;
  try {
    const databaseBytes = fstatSync(source).size, json = Buffer.from(JSON.stringify({ v: 1, name, databaseBytes, webhookKey }));
    const start = Buffer.alloc(4 + json.length); start.writeUInt32BE(json.length); json.copy(start, 4);
    const total = start.length + databaseBytes, blocks = Math.ceil(total / BLOCK), block = Buffer.alloc(BLOCK);
    output = openSync(target, 'wx', 0o600); writeAll(output, header); let bytes = HEADER;
    for (let index = 0; index < blocks; index++) {
      const last = index === blocks - 1, content = block.subarray(0, last ? total - index * BLOCK : BLOCK), offset = index === 0 ? start.length : 0;
      if (index === 0) start.copy(content);
      if (readFull(source, content.subarray(offset)) !== content.length - offset) throw new Error('Snapshot changed while it was read');
      const cipher = createCipheriv('aes-256-gcm', key, nonce(index, last)); cipher.setAAD(header);
      const sealed = Buffer.concat([cipher.update(content), cipher.final(), cipher.getAuthTag()]); writeAll(output, sealed); bytes += sealed.length;
    }
    if (readSync(source, block, 0, 1, null) !== 0) throw new Error('Snapshot changed while it was read');
    fsyncSync(output); complete = true; return { bytes };
  } finally { closeSync(source); if (output !== null) { closeSync(output); if (!complete) unlinkSync(target); } }
}

/** Decrypts into a folder and returns the snapshot path. Names appear only after every block has been authenticated. */
export function openBackup(sealed: string, secretKeyText: string, folder: string): string {
  const privateKey = createPrivateKey({ key: Buffer.concat([PKCS8, keyBytes(secretKeyText, SECRET)]), format: 'der', type: 'pkcs8' });
  const own = raw(createPublicKey(privateKey)), source = openSync(sealed, 'r'); let output: number | null = null, temporary = '';
  try {
    const size = fstatSync(source).size, header = Buffer.alloc(HEADER);
    if (readFull(source, header) !== HEADER || !header.subarray(0, 8).equals(MAGIC)) throw new Error('This is not a Carpan backup file');
    if (header[8] !== 1) throw new Error(`Backup format version ${header[8]} is not supported by this program`);
    if (!header.subarray(16, 32).equals(keyId(own))) throw new Error('Wrong backup key: this file was encrypted for another key');
    const blockSize = header.readUInt32BE(12); if (blockSize < 1 << 16 || blockSize > 1 << 24) throw new Error('Backup file is damaged');
    const key = fileKey(privateKey, importPublic(header.subarray(32, 64)), header), blocks = Math.ceil((size - HEADER) / (blockSize + TAG));
    if (blocks < 1) throw new Error('Backup file is incomplete');
    const buffer = Buffer.alloc(blockSize + TAG); let written = 0, meta: Contents | null = null;
    for (let index = 0; index < blocks; index++) {
      const last = index === blocks - 1, part = buffer.subarray(0, last ? size - HEADER - index * (blockSize + TAG) : blockSize + TAG); let content: Buffer;
      try {
        if (part.length <= TAG || readFull(source, part) !== part.length) throw new Error();
        const decipher = createDecipheriv('aes-256-gcm', key, nonce(index, last)); decipher.setAAD(header); decipher.setAuthTag(part.subarray(-TAG));
        content = Buffer.concat([decipher.update(part.subarray(0, -TAG)), decipher.final()]);
      } catch { throw new Error('Backup file is damaged or incomplete'); }
      if (!meta) {
        const length = content.length >= 4 ? content.readUInt32BE() : 0; if (!length || 4 + length > content.length) throw new Error('Backup file is damaged');
        const value = JSON.parse(content.subarray(4, 4 + length).toString('utf8'));
        if (value.v !== 1 || !Number.isFinite(backupTimestamp(String(value.name))) || !Number.isSafeInteger(value.databaseBytes) || !(value.webhookKey === null || /^[0-9a-f]{64}$/.test(value.webhookKey))) throw new Error('Backup file is damaged');
        meta = value as Contents; mkdirSync(folder, { recursive: true, mode: 0o700 });
        const database = join(folder, meta.name); if (existsSync(database) || existsSync(database + WEBHOOK_KEY)) throw new Error('This snapshot already exists in the output folder');
        temporary = join(folder, `.restore-${randomUUID()}.part`); output = openSync(temporary, 'wx', 0o600); content = content.subarray(4 + length);
      }
      writeAll(output!, content); written += content.length;
    }
    if (written !== meta!.databaseBytes) throw new Error('Backup file is damaged');
    fsyncSync(output!); closeSync(output!); output = null;
    const database = join(folder, meta!.name);
    if (meta!.webhookKey) writeFileSync(database + WEBHOOK_KEY, meta!.webhookKey + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(temporary, database); temporary = ''; return database;
  } finally { closeSync(source); if (output !== null) closeSync(output); if (temporary && existsSync(temporary)) unlinkSync(temporary); }
}
