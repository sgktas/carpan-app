import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { checkBackupRestore } from './backup-tools';
import { generateBackupKeys, openBackup } from './offsite-crypto';

/** Runs on the owner's computer, never on the server: this is the only program that touches the secret key. */
export function runOffsiteRestore(argv: string[], log: (line: string) => void = console.log): void {
  const [command, ...rest] = argv, values: Record<string, string> = {}, names = command === 'keygen' ? ['--out'] : command === 'open' ? ['--in', '--out', '--key-file'] : [];
  for (let i = 0; i < rest.length; i += 2) { if (!names.includes(rest[i]) || rest[i] in values || !rest[i + 1]) throw new Error(`Geçersiz ya da eksik seçenek: ${rest[i]}`); values[rest[i]] = rest[i + 1]; }
  if (!names.length || names.some(name => !values[name])) throw new Error('Kullanım:\n  offsite-restore.ts keygen --out GİZLİ_ANAHTAR_DOSYASI\n  offsite-restore.ts open --in YEDEK.enc --key-file GİZLİ_ANAHTAR_DOSYASI --out KLASÖR');
  // The repository is public, so neither a key nor a clear database may be written into it.
  const inside = relative(resolve(import.meta.dir, '..'), resolve(values['--out']));
  if (!/^\.\.(?:[\\/]|$)/.test(inside) && !isAbsolute(inside)) throw new Error('--out proje klasörünün dışında olmalı.');
  if (command === 'keygen') {
    if (existsSync(values['--out'])) throw new Error('Bu dosya zaten var; üzerine yazılmaz.');
    const keys = generateBackupKeys();
    writeFileSync(values['--out'], `# Carpan sunucu dışı yedek: GİZLİ anahtar. Sunucuya koyma, kimseyle paylaşma.\n# Bu anahtar kaybolursa yedekler açılamaz. Genel anahtar: ${keys.publicKey}\n${keys.secretKey}\n`, { flag: 'wx', mode: 0o600 });
    log(`Gizli anahtar dosyaya yazıldı: ${values['--out']}\nParola yöneticisine ve ikinci bir yere kopyala, sonra dosyayı sil.\nSunucu ayarı: OFFSITE_BACKUP_PUBLIC_KEY=${keys.publicKey}`);
    return;
  }
  // Read from a file: a key typed as an argument would stay in the shell history.
  const secret = readFileSync(values['--key-file'], 'utf8').split(/\r?\n/).map(line => line.trim()).find(line => line && !line.startsWith('#')) ?? '';
  const database = openBackup(values['--in'], secret, values['--out']);
  checkBackupRestore(database, values['--out']);
  log(`Yedek açıldı ve geri yükleme denemesinden geçti: ${database}${existsSync(database + '.finance-webhooks.key') ? '\nWebhook şifreleme anahtarı yanındaki .finance-webhooks.key dosyasında; geri yüklemede FINANCE_WEBHOOK_ENCRYPTION_KEY_FILE bunu göstermeli.' : ''}\nBu klasör açık müşteri verisi içerir; işin bitince sil.`);
}

if (import.meta.main) {
  try { runOffsiteRestore(process.argv.slice(2)); }
  catch (error) { console.error(error instanceof Error ? error.message : 'Yedek açılamadı.'); process.exitCode = 1; }
}
