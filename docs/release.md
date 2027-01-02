# Yayın, izleme ve yedek

Bu sayfa canlıya sürüm çıkarmayı, nginx ayarını, uyarı e-postasını ve sunucu dışı yedeği anlatır. Sunucu adresi, kullanıcı adı ve gizli değer buraya yazılmaz.

## 1. Sürüm çıkarmak

Sıra: önce canlıya yayın, sonra herkese açık depoya gönderim.

1. `npm run release:check -- --branch DAL` (dal `main` ise seçenek gerekmez). Araç şunları yapar:
   - Kaydedilmemiş değişiklik, yarım git işlemi, beklenmeyen dal ya da `main` gerisinde kalan dal varsa durur.
   - Kurulu paketler `package-lock.json` ile aynı mı diye bakar, `npm run verify` çalıştırır.
   - Arayüzü `config/public-build.json` içindeki açık ayarlarla derler. Oradaki adresler yalnız `https://alan-adı` olabilir; anahtar taşıyabilecek yol ya da sorgu kabul edilmez. Yerel `.env` dosyaları bu derlemeye giremez.
   - Dosyaları çalışma klasöründen değil commit'ten okur; `.env`, veritabanı, anahtar ve `.local` içeriği bulursa durur.
   - Paketi, dosya başına SHA-256 listesini ve kurulum betiğini `.local/releases/KISA_COMMIT/` altına yazar.
2. `npm run release -- --host SUNUCU --branch DAL`: deneme. Çalışacak komutları gösterir, hiçbir yere bağlanmaz.
3. `npm run release -- --host SUNUCU --branch DAL --confirm KISA_COMMIT`: gerçek yayın. Aynı paketi gönderir. SSH kullanıcısı `--user` ile değişir; servisleri yönettiği için yönetici yetkisi gerekir.

### Pakette ne var, sunucuda ne kurulur

- **Arayüz (`dist/`) burada derlenir ve hazır gider.** Doğrulanan dosyanın aynısı yayınlanır; canlı sunucunun belleği derlemeye harcanmaz ve geliştirme paketleri sunucuya kurulmaz.
- **`node_modules` sunucuda `npm ci` ile kurulur.** Bazı paketlerin Windows ve Linux dosyaları farklıdır. Kilit dosyası her paketin sürümünü ve özetini sabitler; kurulum betikleri çalıştırılmaz.

### Sunucudaki adımlar

`deploy/activate-release.sh` sırayla: Node 22.23 veya üstü bir 22.x sürümünü, tek yayının çalıştığını, servis dosyalarını, `ADMIN_USER_IDS` içindeki her kimliğin biçimini ve en az birinin canlı veritabanında etkin bir hesap olduğunu (salt okuma, değeri yazmadan), paketin SHA-256 değerini ve boş diski denetler. Betiğin kendi SHA-256 değeri hem göndermeden önce hem de sunucuda çalıştırılmadan önce karşılaştırılır. Sonra yeni klasöre kurar, veritabanını yedekler, `current` bağını tek adımda değiştirir, API ile indeksleyiciyi yeniden başlatır ve `/health` yanıtındaki commit'i karşılaştırır.

| Çıkış | Anlamı |
|---|---|
| 0 | Yeni sürüm canlı ve doğrulandı |
| 10 | Durdu, canlı sürüm değişmedi |
| 20 | Yeni sürüm sağlıklı açılmadı, eskiye dönüldü ve eski sürüm doğrulandı |
| 30 | Geri dönüş de başarısız; elle müdahale gerekir |

- Disk: kurulumdan sonra %15 boş kalmayacaksa durur ve eski sürümleri boyutlarıyla listeler. Hiçbirini silmez; hangisinin silineceğine sen karar verirsin.
- Bağlantı yayın sırasında koparsa betik sunucuda işine devam eder. Sonuç `/opt/carpan/release-logs/` altındaki günlükte ve `/health` yanıtındadır.
- Geri dönüş veritabanını eski hâline getirmez. Yeni tablolar yalnız ekleme olduğu için eski sürüm aynı veritabanıyla çalışır.

### Elle geri dönüş

Yalnız çıkış 30'da ya da sonradan fark edilen bir sorunda, sunucuda:

```bash
ls /opt/carpan/releases
ln -s /opt/carpan/releases/ESKI_SURUM /opt/carpan/.current-manual
mv -Tf /opt/carpan/.current-manual /opt/carpan/current
systemctl restart carpan-api carpan-indexer
curl -s http://127.0.0.1:4301/health
```

### İlk yayından önce

Ortak ayar dosyasına `ADMIN_USER_IDS` ekle: yönetici hesapların kimlikleri (`user_<sayı>_<8 karakter>`), virgülle ayrılmış. X kimliği ya da e-posta yazılmaz. Liste boşsa, bir parça başka biçimdeyse ya da hiçbiri etkin bir hesap değilse yayın durur.

### 24 saatlik işlem kaydı

Terminal'deki filtre, indeksleyicinin yazdığı ayrı bir dosyadan okur: ana veritabanının yanındaki `arc-transactions.sqlite`.

- **Ayar gerekmez.** Dosya ilk açılışta kendiliğinden oluşur. Başka yere koymak için `ARC_RECORD_PATH` yazılır; API ve indeksleyici aynı değeri görmelidir.
- **Kaynak hep ücretsiz Arc düğümüdür.** `ARC_MAINNET_RPC_URL` ücretli bir adresi gösterse de kayıt onu kullanmaz.
- **İlk gün kapsam büyür.** Kayıt geçmişi geriye doğru doldurmaz; ekranda her zaman gerçekten tutulan süre yazar.
- **Yer:** Denemede yaklaşık 325 bin işlemlik bir gün 95 MB dolayında tuttu, geçici `-wal` dosyası buna eklenir. İlk 24 saatten sonra sunucuda ölç: `ls -lh /opt/carpan/shared/arc-transactions.sqlite*`. Diskte %15'ten az yer kalırsa kayıt durur, yer açılınca baştan başlar.
- **Yedeğe girmez.** Silinirse yalnız filtrenin geçmişi sıfırlanır: iki servisi durdur, `arc-transactions.sqlite*` dosyalarını sil, servisleri başlat.
- **Arıza ana indeksleyiciyi durdurmaz.** Günlükte `[Arc record]` ile başlayan satırlar kayda aittir. Son yazılan blok on dakikadan eskiyse filtre ekrandaki işlemlere bakar ve bunu söyler.

## 2. Nginx (ayrı ve elle)

Yayın aracı nginx'e dokunmaz. `deploy/` altındaki nginx dosyaları değiştiğinde, yayından sonra sunucuda:

```bash
SITE=/etc/nginx/sites-available/SITE_DOSYASI   # carpan.app için şu an kullanılan dosya
cp -a "$SITE" "/root/nginx-carpan-$(date +%F-%H%M).bak"
install -d /etc/nginx/snippets
install -m 644 /opt/carpan/current/deploy/carpan-security-headers.conf /etc/nginx/snippets/
install -m 644 /opt/carpan/current/deploy/carpan-csp-report.conf /etc/nginx/snippets/
diff "$SITE" /opt/carpan/current/deploy/carpan.https.nginx.conf
install -m 644 /opt/carpan/current/deploy/carpan.https.nginx.conf "$SITE"
nginx -t && systemctl reload nginx
```

`diff` çıktısında sunucuda elle eklenmiş bir satır görürsen önce onu dosyaya taşı. `nginx -t` hata verirse yeniden yükleme çalışmaz; yedeği geri kopyala. Site dosyasını `/opt/carpan/current` içine bağlama: servis kullanıcısı nginx ayarını değiştirebilir hâle gelir.

Denetim:

```bash
curl -sI https://carpan.app/arc | grep -iE 'content-security|frame|strict|cache|referrer'
curl -sI -H 'Accept-Encoding: gzip' "https://carpan.app$(curl -s https://carpan.app/arc | grep -oE '/assets/[^"]+\.js' | head -1)" | grep -iE 'encoding|vary|cache'
```

- **HSTS** (tarayıcıya "yalnız HTTPS kullan" talimatı) bir gündür. Sorun çıkmazsa süre `carpan.https.nginx.conf` içindeki tek satırdan bir yıla çıkarılır.
- **CSP** (sayfanın bağlanabileceği adreslerin listesi) iki parçadır. Çerçeveye alma, `<base>` ve eklenti yasağı uygulanır. Tam liste yalnız raporlanır: ihlaller tarayıcının konsolunda görünür, bir yere gönderilmez. Uygulanır hâle getirmeden önce cüzdan, köprü, Google girişi ve Circle ekranı konsol açıkken denenmeli.
- **Giriş sınırı:** `/api/auth` için adres başına saniyede 10 istek, üstüne 40'lık anlık pay. Bir sayfa açılışı bir iki istek yapar; aynı adresi paylaşan bir ofis dakikada yaklaşık 300 sayfa açabilir. İşlem başına daha sıkı sınırlar API'dedir.

### Şehir sayfası (`/city`)

`/city` adresini nginx tanıtır: site dosyası bu adres için `city.html` dosyasını verir. Bu yüzden sıra önemlidir.

1. **Önce sürüm.** Yeni sürüm canlı ve doğrulanmış olmalı. nginx dosyası önce yüklenirse `/city` henüz olmayan bir dosyayı arar.
2. **Sonra nginx dosyası.** Yukarıdaki yedek, `diff`, `install`, `nginx -t` ve yeniden yükleme adımları.
3. **Denetim.** İkisi de 200 vermeli; ilki şehrin, ikincisi uygulamanın başlığını yazmalı:

```bash
curl -s https://carpan.app/city | grep -o '<title>[^<]*'
curl -s https://carpan.app/arc | grep -o '<title>[^<]*'
curl -s https://carpan.app/api/arc/city | head -c 200
```

nginx dosyası yüklenene kadar Terminal'deki "Şehir olarak izle" bağlantısı ana sayfayı açar; ikinci adımı bekletme.

**Geri dönüş ters sıradadır:** önce nginx yedeğini geri koy ve yeniden yükle, sonra eski sürüme dön. Şehrin tabloları (`city_list`, `city_opens`, `city_home_opens`) yalnız ekleme olduğu için kalabilir.

### Ana sayfa (`/`)

nginx, `/` adresinde herkese şehri (`welcome.html`) verir. Giriş, davet ve ödeme gibi iş taşıyan sorgularda Terminal açılır; reklam ve paylaşım sitelerinin eklediği kelimeler (`utm_*`, `ref`, `fbclid`, `gclid`, `gad_source`, `gbraid`, `wbraid`, `msclkid`, `twclid`, `igshid`, `lang`) iş sayılmaz. Çerez konmaz.

Sıra yine önce sürüm, sonra nginx dosyasıdır: girişten sonra Terminal'e (`/arc`) dönmeyi yeni sürüm sağlar. nginx dosyası yüklenene kadar `/` Terminal'i açar. Denetim:

```bash
curl -s https://carpan.app/ | grep -o '<html[^>]*>'                   # class="welcome"
curl -s 'https://carpan.app/?utm_source=x' | grep -o '<html[^>]*>'    # class="welcome"
curl -s 'https://carpan.app/?login=1' | grep -o '<html[^>]*>'         # welcome yok
curl -s https://carpan.app/arc | grep -o '<html[^>]*>'                # welcome yok
curl -sI https://carpan.app/ | grep -iE 'set-cookie|cache-control'    # yalnız no-cache
```

Geri dönüş: önce nginx yedeği, sonra (gerekirse) eski sürüm. Yalnız nginx yedeği dönerse `/` yine Terminal'i açar, yeni sürüm olduğu gibi çalışır.

## 3. İzleme ve uyarı e-postası

`carpan-monitor.timer` beş dakikada bir çalışır ve sonucu `/opt/carpan/shared/operations-status.json` dosyasına yazar. `OPERATIONS_ALERT_EMAIL` doluysa yalnız durum değişince bir e-posta gider: sorun başlayınca, sorun listesi değişince ve düzelince. Gönderim başarısız olursa sonraki çalışmada yeniden denenir. Yanıtı kaybolan bir e-postadan sonra durum yeniden değişirse, eski duruma dönülse bile yeni e-posta gider. Veritabanı ya da disk okunamazsa önceki sorunlar "düzeldi" sayılmaz, "şu an ölçülemiyor" diye bildirilir. E-postada yalnız sorunun adı bulunur.

Sunucu tamamen kapanırsa bu betik de susar. Bunun için dışarıdan `https://carpan.app/api/health` adresini denetleyen bir hizmet gerekir.

## 4. Sunucu dışı yedek

Yedek sunucudan çıkmadan şifrelenir. Sunucuda yalnız **genel** anahtar durur; onunla kilitlenir ama açılamaz. **Gizli** anahtar kaybolursa yedekler bir daha açılamaz. Ayarlar boşsa durum `not_configured` olur ve bu bir hata sayılmaz.

### Kurulum

1. Kendi bilgisayarında, proje klasöründe (PowerShell): `bun run deploy/offsite-restore.ts keygen --out "$env:USERPROFILE\carpan-yedek-anahtari.txt"`. Dosyayı parola yöneticisine ve ikinci bir yere (kâğıt ya da USB) kopyala, sonra sil.
2. S3 uyumlu bir depoda (örneğin Cloudflare R2 ya da Backblaze B2) özel bir kova ve yalnız o kovaya yetkili bir anahtar oluştur. Eski yedeklerin silinme süresini ve mümkünse silme korumasını kovanın kendi ayarından ver; bu araç uzaktaki dosyayı hiç silmez.
3. `env.example` içindeki `OFFSITE_BACKUP_…` satırlarını sunucudaki ortak ayar dosyasına ekle.
4. Sunucuda bir kez:

```bash
install -m 644 /opt/carpan/current/deploy/carpan-offsite-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now carpan-offsite-backup.timer
systemctl start carpan-offsite-backup.service; journalctl -u carpan-offsite-backup -n 5
```

Her gün 04.30'da en yeni yedek geri yükleme denemesinden geçirilir, şifrelenir, yüklenir ve uzaktaki boyutu denetlenir.

### Geri yükleme (kurulumda bir kez denenmeli)

1. Depodan `.enc` dosyasını indir.
2. `bun run deploy/offsite-restore.ts open --in YEDEK.enc --key-file ANAHTAR_DOSYASI --out KLASOR`. Dosyanın tek baytı değişmişse açılmaz. Açılan veritabanı ayrıca geri yükleme denemesinden geçer.
3. Yanında `.finance-webhooks.key` dosyası çıkarsa o da gerekir: Finans bildirimlerinin imza sırlarını açan anahtardır. Sunucuda yalnız servis kullanıcısının okuyabildiği bir dosyaya koy ve `FINANCE_WEBHOOK_ENCRYPTION_KEY_FILE` ile göster.
4. Yedekte ortak ayar dosyası **yoktur**. Google, Resend, Circle ve RPC anahtarları ayrıca parola yöneticisinde tutulmalı.
5. İşin bitince açılmış klasörü sil; içinde şifresiz müşteri verisi vardır.
