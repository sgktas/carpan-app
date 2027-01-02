# Carpan City: ne yapıldı, nasıl denendi

`/city` sayfası Arc ağını yaşayan bir 3B şehir olarak gösterir. Her araç gerçek bir Arc işlemidir. Sayfa 29 Aralık 2026'da yayınlandı ([sıra ve geri dönüş](release.md)). Karşılama sayfası kapalıdır.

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

## Dünden beri ne değişti

Şehir açılınca sol altta üç satır durur: yeni bina, en çok büyüyen bina ve en büyük transfer. İlk ikisi kamerayı binaya götürür, üçüncüsü işlemi Terminal'de açar. "Kapat" denince ya da bir şey seçilince yerini olağan yazıya bırakır.

- **Karşılaştırılan iki gün:** biten son tam gün (UTC) ile ondan bir önceki. Biri eksikse ya da aralarında gün atlanmışsa bölüm hiç görünmez. Sayfa ilk kez yayına alındıktan sonra iki tam günün sayılması gerekir.
- **Yeni bina:** bir önceki günün şehrinde yeri olmayan, trafikle gelen bina. Birden çoksa en çok işlem alanı yazılır.
- **En çok büyüyen:** işlem sayısı en çok artan bina, sayı farkıyla. Çatısındaki yüzde aynı iki sayıdan gelir.
- **En büyük transfer:** bir adresten başka bir adrese giden tek USDC ya da EURC ödemesi. Basılan ve yakılan para, köprü, kontratların içinden geçen para ve adresin kendine gönderdiği para sayılmaz.
- **Saklama:** işlem kaydı 24 saat sonra silindiği için iki günün sayıları ana veritabanında `city_days` tablosunda durur: gün başına en kalabalık 5.000 adres. Listede olmayan bir adresin önceki sayısı "bilinmiyor" sayılır, sıfır yazılmaz.
- **Çatıdaki işaretler:** "Yeni bina" ve "+%…" ilk görünüşte de okunur; yer yoksa çatının yanına kayar. Telefonda 14, 15 ve 20 numaralı yerler ilk görünüşün dışında kaldığı için işaretleri ancak şehir döndürülünce ya da satıra dokununca görünür.
- **Görünmediği yerler:** 3B açılmayan cihaz, yan tutulan telefon (yükseklik 500 pikselden az) ve kesinti kaydı; kesintide yalnız çatıdaki işaretler kalır, şehir yeniden kurulmasın diye. İşlem kaydı durursa eski bir gün "dün" diye gösterilmez.

Testler: `server/cityChanges.test.ts`, `server/cityWords.test.ts`, `e2e/city-live.spec.ts`.

## Takip edilen binalar

Giriş yapmış kişi, Terminal'de "İzle" dediği adreslerin binasını şehirde mavi bayrakla görür. Bina adının altında, bina kartında ve "Binalar" listesinin başında da "Takip ediyorsun" yazar. Giriş yapmayan ya da hiçbir şey takip etmeyen kişi için şehir değişmez.

- **Liste ayrı bir istekle gelir:** `GET /arc/city/following` yalnız adresleri döner, `private, no-store`. Giriş yoksa hata değil, boş liste verir. Herkese giden `/arc/city` cevabı aynı kalır ve sayfa onu kimlik göndermeden ister.
- **Ne zaman sorulur:** sayfa açılınca ve sekmeye geri dönülünce. Terminal'de yeni takip edilen adres dönüşte bayrağını alır, oturum kapandıysa bayraklar kalkar. Şehir bunun için yeniden kurulmaz. Cevap gelmezse şehir bayraksız çalışır.
- **Binası olmayan adresler:** en son takip edilen, sahil yolundaki misafir yerini alır ([Aranan adresin binası](#aranan-adresin-binası)). Diğerlerinin binası olmaz. Liste bunların sayısını yazar ve Terminal'deki takip listesine götürür.
- **Paylaşım kartında bayrak yoktur;** kart sayfadan çıkar ve kimin neyi takip ettiğini söylerdi.
- **Sayılmaz:** bu istek ne açılış sayısına ne de kullanım ölçümüne girer.
- **Hareketi azalt** ayarında bayrak dalgalanmaz.

Testler: `server/cityRoutes.test.ts`, `server/arcWalletApi.test.ts`, `server/cityWords.test.ts`, `e2e/city-live.spec.ts`.

## Okurun kendi evi

Hesabına cüzdanını bağlayıp doğrulamış kişi, sahil yolunda kendi evini görür. Ona gelen para eve bir araçla gelir, onun gönderdiği para evden bir araçla çıkar. Başka hiç kimse bu evi görmez.

- **Bilgi ayrı bir istekle gelir:** `GET /arc/city/home` okurun kendi adresini, kaydın kapsadığı süredeki işlem sayısını ve son 60 saniyedeki kendi işlemlerini döner; `private, no-store`. Giriş yoksa ya da cüzdan doğrulanmamışsa hata değil, `address: null` verir. Herkese giden `/arc/city` cevabı aynı kalır.
- **Ücretli okuma yoktur.** İşlemler sunucunun kendi kaydından, şehir için zaten okunan son dakikadan ayıklanır; işlem sayısı adres başına en çok 5 saniyede bir sayılır.
- **Tutar okurun kendi payıdır.** Çok kişiye yapılan ödemede yalnız ona gelen ya da ondan çıkan USDC ve EURC söylenir. Takas, onay ve başarısız işlem "Senin işlemin" diye yazılır, para geldi ya da gitti denmez.
- **Ne zaman sorulur:** sayfa açılınca, sekmeye dönülünce ve ev varken 5 saniyede bir; sunucu da bilgiyi en çok bu sıklıkta yeniler. Böylece işaret, 20 saniye geriden gelen araçtan önce ulaşır. Oturum kapandıysa ev, kartı, etiketi ve sözleri kalkar; şehir yeniden kurulmaz. Cevap gelmezse şehir olduğu gibi kalır.
- **Kart gerçek süreyi yazar:** "Son 24 saatte 3 işlem"; kayıt daha kısaysa o süre, kayıt yoksa hiç sayı yazmaz.
- **Cüzdanı olmayan** kişi "Binalar" listesinin başında bir davet görür; bağlantı hesap ayarlarına gider.
- **Paylaşım kartında ev yoktur** ve evin kendi kartı yoktur. Kart, evi olan ve olmayan kişide aynı çıkar (nokta nokta karşılaştırıldı). Bunun için resim çekilirken sudaki yansıma ve yakın blokların ayrıntısı her seferinde yenilenir.
- **Kendi adresi şehirdeki binalardan biriyse** bina da ev de durur; ona gelen para eve gider.

Kanıt: `server/cityEvents.test.ts`, `server/cityRoutes.test.ts`, `server/cityPlan.test.ts`, `server/cityWords.test.ts`, `e2e/city-live.spec.ts`. Gerçek bir hesapla ve gerçek bir telefonda henüz denenmedi.

## Sen yokken

Evi olan kişi şehre dönünce evin üstünde mavi bir balon çıkar: "Sen yokken 3 ödeme geldi, Toplam 480 USDC". Balona ya da eve dokununca kamera eve gider ve son üç ödeme tek tek yazar; her biri Terminal'deki işleme bağlanır. Cüzdandan çıkan ödemeler ayrı satırda durur.

- **Bilgi:** `GET /arc/city/home?since=SANİYE` cevabındaki `away`. Yalnız cüzdanı doğrulanmış kişiye kendi ödemeleri gider; `private, no-store`. Ücretli okuma yoktur, ödemeler sunucunun 24 saatlik kaydından okunur.
- **Son bakış** kişinin cihazında durur (`localStorage`, `carpan-city-look`): kaydın saati ve adresin son dört hanesi. Sunucu saklamaz. Bu yüzden telefonda görülen özet bilgisayarda bir kez daha görünür. Aynı cihazda başka bir hesap açılırsa önceki kişinin zamanı kullanılmaz.
- **"Sen yokken" ne zaman denir:** kayıt son bakışa kadar kesintisiz uzanıyorsa. Uzanmıyorsa ya da son bakış bilinmiyorsa kaydın gerçek süresi yazar: "Son 24 saatte 4 ödeme geldi".
- **USDC ve EURC toplanmaz,** yan yana yazılır. Gelen ödeme yoksa balon çıkmaz.
- **Son 60 saniye sayılmaz;** onu zaten araçlar gösterir, aynı ödeme iki kez söylenmesin.
- **Balon açılmadan kapanan sayfa:** balon 10-15 saniyeden az göründüyse aynı özet sonraki açılışta yine gelir.
- **Telefonda** "Dünden beri ne değişti" evi örterdi; balon açılana kadar bekler.
- **Görünmediği yerler:** kesinti kaydı, paylaşım kartı ve kayıtta 1.000'den fazla işlemi olan adres (bu bir programdır, ödemeleri toplanmaz). 3B açılmayan cihazda balon başlığın altında durur.

Kanıt: `server/cityRoutes.test.ts`, `server/cityEvents.test.ts`, `server/cityWords.test.ts`, `e2e/city-live.spec.ts`. Gerçek bir hesapla ve gerçek bir telefonda henüz denenmedi.

## Arama

Üst şeritte menü, arama kutusu, günün saati, "Binalar", dil ve "Giriş yap" durur. Girişli kişide "Hesabım" yazar.

| Yazılan | Ne olur |
| --- | --- |
| 21 binadan birinin adresi ya da adı | Kamera binaya gider, kartı açılır |
| Okurun kendi cüzdanı | Kendi evine gider |
| Başka bir adres | Şehirde kendi binası belirir, kamera oraya gider, kartı açılır |
| Bir işlem ya da blok numarası | Terminal'deki sayfası aynı sekmede açılır |
| Eksik adres, bilinmeyen ad, boş kutu | Kutunun altında ne yazılacağı söylenir |

- Boşluk, büyük harf ve gezgin bağlantısı içindeki değer okunur. Adda Türkçe klavyenin "ı" ve "İ" harfleri "i" sayılır.
- Bina listesi gelmeden arama yapılırsa en çok 4 saniye beklenir ("Aranıyor…"), sonra adres Terminal'de açılır. Kutuya yazmak, Escape ya da başka bir seçim bekleyen aramayı iptal eder.
- Şehirde yeri olmayan bir adres sunucuya sorulur (`GET /arc/city/building?address=0x…`): adı ve son 24 saatteki işlem sayısı döner. Şehrin adıyla tanıdığı projelerde (`PROJECTS`, `server/cityNames.ts`) bütün zamanların işlem sayısı da gelir: bu sayı gezginin günlük hakkından, adres başına en çok saatte bir okunur (okunamazsa yarım saat sonra yeniden); 2,5 saniyede gelmezse kart son bilinen sayıyla, o da yoksa yalnız son 24 saatle açılır. Başka hiçbir adres gezgine sorulmaz, onlar için ücretli okuma yapılmaz. İstek kimlik taşımaz; adres yalnız olağan sunucu istek kaydında geçer. Aranan ad ya da başka bir metin gönderilmez.
- "Canlı, yaklaşık 20 saniye geriden" yazısı son işlemin altındadır. Veri eskiyse ya da kayıt oynuyorsa, kart ve "Dünden beri" açıkken de yazar.
- 1000 pikselin altında kutu ikinci satırdır (yan çevrilmiş telefonda şerit tek satırdır), 1280 pikselin altında menü bağlantıları gizlenir.

Testler: `server/citySearch.test.ts`, `e2e/city-search.spec.ts`.

## Aranan adresin binası

21 bina arasında olmayan bir adres, arayan kişi için sahil yolundaki sabit bir yerde bina olur. Binayı yalnız arayan ya da takip eden görür; başkasının şehri değişmez.

- **Kimin binası:** aranan adres, yoksa en son takip edilen ve şehirde yeri olmayan adres. Aynı anda bir tanedir. Adres 21 binadan biriyse ya da okurun kendi eviyse ikinci bina çıkmaz.
- **Kart:** kısa adres (ad yalnız `server/cityNames.ts` listesinden gelir), son 24 saatin işlemi ve bilinen doğruluk düzeyi. 21 bina dünün tamamını sayar, bu yüzden misafirin sayısı "Binalar" listesinde onların yanına yazılmaz.
- **Telefonda** kart açıkken son 60 saniyenin sayaçları ve model künyesi gizlenir, bina yazıların üstünde açıkta kalır. "Şehre dön" ile geri gelirler.
- **Bağlantı:** bina `/city?building=0x…` adresindedir. Yenileme, geri düğmesi ve paylaşılan bağlantı aynı binayı açar; sunucu geç yanıt verirse bina yanıt gelince açılır. Aranan 21 binadan biri de adreste durur, okurun kendi evi hiçbir zaman yazılmaz. Haritadan ya da listeden seçmek adresi değiştirmez. "Şehre dön" aranan binayı kaldırır, takip edileni bırakır.
- **Gece liste değişince:** adres 21 bina arasına girerse misafir gider, açık kart adresin yeni yerine geçer.
- **Kesinti:** kayıt oynarken sayı yazmaz. Sunucu yanıt vermezse kart bunu söyler ve Terminal bağlantısını verir; sayfaya dönünce yeniden sorulur. 3B açılmayan cihazda kart aynı çalışır.
- **Şehir yeniden kurulmaz:** misafirin duvarları ayrıdır. Misafir yokken şehrin her duvarı ve ağacı eskisiyle aynıdır; `e2e/city-guest.spec.ts` bunu bir sayıyla denetler.
- **Resim:** misafir hiçbir paylaşım kartında görünmez, kartında paylaşım düğmesi yoktur.

Testler: `server/cityGuest.test.ts`, `server/cityRoutes.test.ts`, `e2e/city-guest.spec.ts`.

### Şehirden takip

Misafirin kartındaki "Takip et", adresi Terminal'deki takip listesine ekler (`POST /arc/following`). Bina bayrak alır ve sonraki gelişte de yerindedir.

- **Giriş yapmamış kişi** önce giriş sayfasına gider. Adres o sırada yalnız bu sekmede bekler (`sessionStorage`, `carpan-city-follow`). Girişten sonra aynı binaya döner ve takip bir kez yapılır. Giriş penceresini kapatmak da binaya döndürür, o zaman takip yapılmaz.
- **Bağlantı takip ettirmez:** bekleyen adres kullanılmadan önce silinir, adres satırındakiyle aynı değilse hiçbir şey yapılmaz.
- **Dolu liste** (100 adres) ve başarısız istek kartta söylenir, düğme yeniden denenebilir.
- `/city` Terminal uygulamasının sayfası değildir. Giriş ve cüzdan sayfaları oraya tam sayfa yüklemesiyle gider (`leavesApp`, `src/auth-return.ts`).

Testler: `server/authReturn.test.ts`, `e2e/city-follow.spec.ts`.

## Denenmedi

- Android telefon ve Firefox. Safari yalnız bir iPhone 15'te açıldı; ayrıntılı denemeler Chrome ile yapıldı.
- Paylaşım resminin X'teki görünümü. Bu ancak sayfa yayındayken görülebilir.

## Karşılama sayfası

`carpan.app` adresinin sayfasıdır: `/` herkese bunu açar, Terminal `/arc` adresindedir. 29 Aralık 2026'da kısa süre yayında kalmış, aynı gün kaldırılmıştı; 1 Ocak 2027'de ana sayfa olmak üzere yeniden hazırlandı. Yayına nginx dosyasıyla girer ([release.md](release.md)). Sayfa şehri, başlığı ve "Terminal'i aç" düğmesini gösterir. Tasarım: [2026-12-29-carpan-welcome-design.md](superpowers/specs/2026-12-29-carpan-welcome-design.md).

- Hangi sayfanın geleceğini nginx seçer: giriş, davet ya da ödeme gibi iş taşıyan sorguda Terminal, diğerlerinde bu sayfa (`server/releaseNginx.test.ts`). Çerez konmaz.
- Alt satırdaki Hakkında, Gizlilik ve Şartlar bağlantıları yalnız burada görünür; Google'ın giriş incelemesi ana sayfada gizlilik bağlantısı ister.
- Dil: seçilmiş dil, yoksa tarayıcının dili. Terminal seçim yoksa İngilizce açılır.
- `welcome.html` gövdesi `city.html` ile aynı kalmalıdır; `server/cityPage.test.ts` bunu denetler.
- **Telefonda açılış:** 3B kodu ve modeller sayfanın başında haber verilir (`vite.config.ts`, `announceCity`). iPhone 15 boyutunda, saniyede 15 megabit ve yarı hızda işlemciyle altışar açılışta ortanca değer yaklaşık 3,4 saniyeden 3,3 saniyeye indi. Kazanç küçüktür: dosyalar 1,3 saniyede iner, kalan süre şehrin telefonda kurulmasıdır. Bu yüzden HTTP/2 açılmadı.
- **Dünün en büyük transferi** başlığın altında durur ve işlemin Terminal'deki sayfasını aynı sekmede açar. Bilgi "Dünden beri ne değişti" ile aynıdır ([kurallar](#dünden-beri-ne-değişti)): gün UTC'ye göre biter, iki tam gün sayılmadan, kesintide ya da eski bir gün için satır çıkmaz. Gece yarısından (UTC) yeni gün sayılana kadar, genelde birkaç dakika ve en çok bir saat, önceki günün transferi durur. Yeri ilk cevaba kadar boş tutulur; haber gelince başlık yerinden oynamaz, haber yoksa yer kapanır. Yeni ve en çok büyüyen bina burada yazmaz, çünkü çoğunun adı bilinmiyor.
- **Haber ve takip edilen bina:** ikisi birlikte durur. 740 pikselden kısa telefonda haber tek satıra iner; 620 pikselden kısa telefonda ve yan tutulan telefonda yalnız bina kalır.
- **Yeniden geliş:** bir bina takip eden kişi açıklama yerine o binanın satırını görür: ad ya da kısa adres, altında "Takip ediyorsun" ve işlem sayısı. En son takip edilen adres gösterilir. Misafir için sayı son 24 saatindir, 21 binadan biri için dünündür; satır hangisi olduğunu yazar. Satıra basınca bina kartıyla açılır, geri düğmesi karşılamaya döner.
- **Telefonda** şehir o binaya döner ve bina yazıların üstünde kalır (`greet`). Bilgisayarda kamera değişmez. "Hareketi azalt" ayarında uçuş olmaz.
- Takip listesi ya da hesap yanıt vermezse sayfa ilk gelişteki gibidir. Testler: `e2e/city-welcome.spec.ts`.

## Bakım

- **Kesinti kaydı:** `bun scripts/city-recording.ts DOSYA` kaydı yeniden üretir. Kaydın tarihi ekranda yazar.
- **Bina adları:** `server/cityNames.ts`. Yeni bir ad ancak projenin kendi belgesinde birebir yazan adresle eklenir. Tek istisna Wirex: belgesi Arc'taki adres defterini (`ContractRegistry`) verir, binaların adresi o defterin `contractByName(ad)` cevabıdır. Aynı şirketin iki binası, defterdeki adla ayrılır: "Wirex (AnimusSettler)", "Wirex (FundsManagement)".
- **Modeller ve resimler:** kaynak ve lisans listesi [SOURCES.json](../src/city/assets/SOURCES.json).
- **Açılış sayısı:** yönetici ekranındaki "Ana sayfa ve Carpan City". İki ayrı günlük sayı tutulur: ana sayfa (`?open=0`, `city_home_opens`) ve şehir (`?open=1`, `city_opens`). Ana sayfadan şehre geçen ikisinde de birer kez sayılır, doğrudan `/city` açan yalnız şehirde. Kimin açtığı, geri gelip gelmediği ve nereden geldiği tutulmaz; kendini tanıtan botlar sayılmaz. 90 günden eski sayılar silinir.
