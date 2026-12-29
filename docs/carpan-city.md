# Carpan City: ne yapıldı, nasıl denendi

`/city` sayfası Arc ağını yaşayan bir 3B şehir olarak gösterir. Her araç gerçek bir Arc işlemidir. Sayfa 29 Aralık 2026'da yayınlandı ([sıra ve geri dönüş](release.md)). Karşılama sayfası aynı gün ikinci bir sürümle yayınlandı.

Tasarım: [2026-12-28-carpan-city-design.md](superpowers/specs/2026-12-28-carpan-city-design.md). Aşağıdaki ölçümler 29 Aralık 2026 tarihlidir.

## Kabul ölçütleri

| # | Ölçüt | Sonuç | Kanıt |
| --- | --- | --- | --- |
| 1 | Her araç ve doğrulanmış her ad kaynağına bağlanır; 50 araç Terminal ile aynı | Tuttu | `server/cityRoutes.test.ts`: "fifty vehicles equal the Terminal rows". `e2e/city-live.spec.ts`: "a vehicle opens its own transaction in the Terminal", "a building tells its name level, count and covered time" |
| 2 | Kayıt kapalıyken "canlı" yazmaz, kendiliğinden canlıya döner | Tuttu | `e2e/city-live.spec.ts`: "an outage says so and live returns by itself"; `server/cityFeed.test.ts` |
| 3 | Saniyede 100 istek altında Terminal yavaşlamaz, özet 5 saniyede birden sık hazırlanmaz | Tuttu, bu bilgisayarda | `bun scripts/city-load.ts`, aşağıdaki tablo |
| 4 | Resim ve yazı 3B'yi beklemez, açılış hedefi tutar | Tuttu | `e2e/city.spec.ts`: "the picture and the words come before the 3D code"; `node scripts/city-open.mjs`, aşağıdaki tablo |
| 5 | Tümleşik ekran kartı ve bir gerçek telefon | **Kısmen.** Tümleşik kart denendi. Canlı sayfa bir iPhone 15'te 4–5 saniyede hareket etti, hedef 4 saniye; parmakla gezinme ayrıca sorulmadı | Aşağıdaki "Tümleşik ekran kartı" bölümü |
| 6 | Klavye, hareketi azalt, Türkçe ve İngilizce, 390 piksel | Tuttu | `e2e/city-live.spec.ts`: "the keyboard reaches every building and Escape goes back", "390 px: no sideways scroll, nothing covers the caption" (iki dil); `e2e/city.spec.ts`: "with reduced motion the camera stays still" |
| 7 | Terminal'in indirme boyutu artmaz, bütün testler geçer | Tuttu: 3B kodu girmez, 2.075.798 bayttan 2.075.898 bayta çıktı (+100 bayt, şehir bağlantısı). 956 birim ve 274 tarayıcı testi geçti | `e2e/city.spec.ts`: "the Terminal does not carry the city"; `npm run verify`, `npm run e2e` |

## Açılış

Saniyede 50 megabit bağlantı, her seferinde boş tarayıcı profili, ortanca değer. Komut: `node scripts/city-open.mjs`.

| Ekran | Resim ve yazı | Hareketli şehir | İndirme | Saniyedeki kare |
| --- | --- | --- | --- | --- |
| Hedef | 1.500 ms | 4.000 ms | 2.000.000 bayt | |
| Ana ekran kartı (RTX 3050 dizüstü), 1440×860 | 191 ms | 1.461 ms | 1.895.926 bayt | 130 |
| Aynı kart, telefon boyutu 390×844 | 181 ms | 1.256 ms | 1.899.520 bayt | 145 |
| Tümleşik kart (Intel Iris Xe), 1920×1080 | 179 ms | 1.310 ms | 1.905.338 bayt | 47, kalite düştükten sonra |

Telefon satırı bir telefon değildir: aynı bilgisayarda telefon boyutunda açılmış sayfadır.

## Tümleşik ekran kartı

Intel Iris Xe, 1920×1080. Tarayıcı `--adapter` seçeneğiyle bu karta alındı ve kartın adı sayfanın içinden okundu.

- Şehir vazgeçmeden çalışır, durağan resme düşmez.
- İlk 5–6 saniye saniyede yaklaşık 12 kareyle takılır. Sayfa bu sürede kendini en sade kaliteye (kademe 3) indirir, sonra saniyede 38–48 kare verir.
- En sade kalitede kenar yumuşatma ve köşe gölgesi kapanır, ağaçların bir bölümü çizilmez, su yansıması daha seyrek yenilenir. Araçlar, adlar ve sayılar aynıdır.

## Yük

`bun scripts/city-load.ts`: 324.000 işlemlik 24 saatlik bir kayıt, gerçek yollar ve sınırlar ayrı bir süreçte, 30 saniye. Kayda deneme sırasında da saniyede iki blok yazılır. Her ziyaretçinin adresi ayrıdır.

| Ölçü | Sonuç | Sınır |
| --- | --- | --- |
| Şehir yanıtı (3.000 istek) | %95'i 6,8 ms içinde, hata 0 | hata 0 |
| Özetin hazırlanması | 30 saniyede 6 kez | en çok 7 |
| Terminal listesi, şehir yokken | %95'i 48,9 ms içinde | |
| Terminal listesi, şehir yük altındayken | %95'i 54,3 ms içinde | 73,4 ms (1,5 katı) |

Deneme 190 gerçek işlemin tekrarıyla yapıldı, bu yüzden adres çeşitliliği canlıdakinden azdır. Günlük bina sayımı ölçüm başlamadan yapılır; sayımın yük altındaki etkisi bu tabloda yoktur. Canlı sunucunun işlemcisi, nginx ve internet bağlantısı da bu ölçümde yok.

## Gecikme

- Şehir ağın yaklaşık 20 saniye gerisinden gider. Çarpan'da bir kontrat takip edildiğinde blokları okuyan program 32 bloğu birlikte okur, yani kayıt yaklaşık 16 saniyelik parçalar halinde gelir. Sayfa bunu fark edince 35 saniye geriden gider ve ekranda da öyle yazar; böylece araçlar ileri sıçramaz (`server/cityFeed.test.ts`).
- Kayıt sürekli 28 saniyeden fazla geride kalırsa sıçrama yine olur. Canlı kayıtta 80 saniye boyunca ölçülen gecikme: ortanca 0,6 saniye, en çok 3,1 saniye. **Bir kontrat takip edilirken ölçülmedi.**

## Denenmedi

- Android telefon ve Firefox. Safari yalnız bir iPhone 15'te açıldı; ayrıntılı denemeler Chrome ile yapıldı.
- Paylaşım resminin X'teki görünümü. Bu ancak sayfa yayındayken görülebilir.

## Karşılama sayfası

`carpan.app` adresini ilk kez açan kişi şehri, başlığı ve "Terminal'i aç" düğmesini görür. Tasarım: [2026-12-29-carpan-welcome-design.md](superpowers/specs/2026-12-29-carpan-welcome-design.md).

- Hangi sayfanın açılacağını nginx seçer: sorgu, `carpan_seen` işareti ve oturum yoksa `welcome.html`, yoksa Terminal. Kurallar `server/releaseNginx.test.ts` içinde denetlenir; 29 Aralık 2026'da canlıda da denendi: ilk ziyaret, geri gelen, oturumu olan ve giriş bağlantısı doğru sayfayı açtı.
- `welcome.html` gövdesi `city.html` ile aynı kalmalıdır; `server/cityPage.test.ts` bunu denetler.
- **Telefonda açılış:** 3B kodu ve modeller sayfanın başında haber verilir (`vite.config.ts`, `announceCity`). iPhone 15 boyutunda, saniyede 15 megabit ve yarı hızda işlemciyle altışar açılışta ortanca değer yaklaşık 3,4 saniyeden 3,3 saniyeye indi. Kazanç küçüktür: dosyalar 1,3 saniyede iner, kalan süre şehrin telefonda kurulmasıdır. Bu yüzden HTTP/2 açılmadı.

## Bakım

- **Kesinti kaydı:** `bun scripts/city-recording.ts DOSYA` kaydı yeniden üretir. Kaydın tarihi ekranda yazar.
- **Bina adları:** `server/cityNames.ts`. Yeni bir ad ancak projenin kendi belgesinde birebir yazan adresle eklenir.
- **Modeller ve resimler:** kaynak ve lisans listesi [SOURCES.json](../src/city/assets/SOURCES.json).
- **Açılış sayısı:** yönetici ekranındaki "Carpan City açılışları". Yalnız günlük sayı tutulur.
