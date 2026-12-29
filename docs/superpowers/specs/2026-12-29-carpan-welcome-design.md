# Karşılama sayfası: ilk kez gelene şehir

Tarih: 29 Aralık 2026. Durum: yapıldı, 29 Aralık 2026'da ana sayfadan kaldırıldı. Aşağıdaki kurallar ilk sürümü anlatır.

## Amaç

`carpan.app` adresini ilk kez açan kişi tablo ve rakam yerine canlı şehri, Çarpan'ın ne işe yaradığını ve Terminal'e giden düğmeyi görür. Geri gelen kişi doğrudan Terminal'e düşer. Bu, "ana ekran Terminal" kararını yalnız ilk açılış için değiştirir.

## Kararlar

- **Kim ne görür:** `/` adresi, sorgu yoksa, ziyaret işareti yoksa ve oturum çerezi yoksa karşılama sayfasını verir. Diğer her durumda, yani giriş, davet ve ödeme bağlantılarında da, Terminal açılır. `/arc` hep Terminal'dir.
- **İşaret:** `carpan_seen=1` çerezi, bir yıl, yalnız sunucu okur, kimlik taşımaz. Karşılama sayfası ya da herhangi bir uygulama sayfası açılınca konur. `/city` işaret koymaz.
- **Ekran:** başlık, iki cümle, "Terminal'i aç", "Şehirde gez", site menüsü, dil ve giriş; sağda son işlem, verinin kaç saniye geriden geldiği ve kaynak notları. Telefonda aynı sıra alt alta; 1000 pikselden dar ekranda menüden yalnız logo, dil ve giriş kalır, öbür bölümlere Terminal'den gidilir.
- **"Şehirde gez"** ya da bir binaya veya araca dokunmak, sayfayı yeniden yüklemeden `/city` görünümüne geçirir. Geri tuşu karşılamaya döner. Başlığa ya da açıklamaya dokunmak hiçbir şey açmaz.
- **Sayım:** karşılama sayfası şehir açılışı sayılmaz; "Şehirde gez" sayılır.
- **3B açılamazsa** şehrin resmi, başlık ve düğmeler aynen kalır.
- **Paylaşım kartı ve başlık** ana sayfanınkiyle aynı kalır.

## Yollar

| Yol | Neden seçildi / seçilmedi |
|---|---|
| nginx seçer, ayrı `welcome.html` | **Seçilen.** İlk gelen Terminal'in kodunu indirmez, adres değişmez, giriş yapan kişi sunucuda tanınır |
| Terminal açılıp `/city` adresine yönlendirir | Bir yükleme daha ister; önce boş ekran görünür |
| Şehri Terminal'in içine koymak | Terminal'in indirme boyutu artar |

`welcome.html` ile `city.html` gövdesi aynıdır; fark yalnız başlık bilgileri ve `welcome` sınıfıdır. Bir test ikisinin aynı kaldığını denetler.

## Kapsam dışı

Ziyaretçi takibi, tanıtım bölümleri, kayıt formu, "dünden beri ne değişti".

## Kabul

1. İlk açılışta başlık ve düğmeler 3B kodundan önce görünür; `/` ikinci açılışta Terminal'dir.
2. Sorgulu, oturumlu ve eski `#` bağlantıları Terminal'e gider.
3. 390 piksel genişlikte yazılar ve düğmeler birbirine binmez; klavye, Türkçe ve İngilizce çalışır.
4. Terminal'in indirme boyutu artmaz; bütün testler geçer.
