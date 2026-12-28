# Carpan City — tasarım

Tarih: 28 Aralık 2026 · Durum: onaylandı

## Amaç

Arc ağını yaşayan bir 3B şehir olarak gösteren, herkese açık tek sayfa: `carpan.app/city`. Her araç gerçek bir Arc işlemidir. Hedef, Arc ve Circle çevresindeki **dünya geneli** kripto kullanıcısının ilgisini çekip carpan.app'e getirmek. Ziyaretçi ilk saniyelerde ne gördüğünü anlamalı, bir araca ya da binaya dokunup gerçeğini görebilmeli, isterse Terminal'e geçmeli.

Görünüm, üçüncü taslaktır: gerçekçi binalar, araçlar, gündüz ve gece. Taslak git dışında, bu bilgisayarda `.local/taslaklar/arc-city` klasöründedir; sahne, modeller, kalite kademeleri ve dokuz dakikalık kayıt oradan taşınır, kodu ürün düzenine göre testlerle yeniden kurulur. Bu belge görünümü değiştirmez; taslağı gerçek ürüne çeviren dört işi tanımlar: **bina isimleri, sade cümleler, hızlı açılış, canlı veri.**

**Başarısızlık sayılır:** uydurma isim ya da işlem göstermek, kaydı canlı gibi sunmak, resmi Arc ürünü sanılmak, ziyaretçi arttıkça Terminal'i yavaşlatmak.

## Kararlar

| Konu | Karar | Kimin kararı |
| --- | --- | --- |
| Kitle | Dünya geneli | Ürün sahibi |
| Görünüm | Üçüncü taslak | Ürün sahibi |
| Ad | "Carpan City"; alt cümle "Arc ağı, canlı bir şehir olarak" / "The Arc network, live as a city". Circle marka kuralları markasının başka ürün adına katılmasını yasakladığı için "Arc City" kullanılmaz | Ürün sahibi |
| Adres | `/city`; veri adresi `GET /arc/city` | Ürün sahibi |
| Ana sayfa | Değişmez; Terminal'den şehre tek bağlantı | Öneri, onaylandı |
| Dil | Türkçe ve İngilizce; site seçimi yoksa tarayıcı Türkçeyse Türkçe, değilse İngilizce | Öneri, onaylandı |
| Giriş, cüzdan, imza, ödül | Yok | Öneri, onaylandı |

## Yaklaşımlar

**Veri şehre nasıl gelsin?**

- **A. Mevcut işlem listesini kullanmak.** Yeni sunucu işi yok. Ama her ziyaretçi 72 KB'lık, önbelleğe alınmayan bir listeyi sürekli ister ve listede bina toplamları yoktur.
- **B. Küçük bir özet adresi (önerilen).** Sunucu, zaten tuttuğu 24 saatlik kayıttan tek bir özet hazırlar ve herkese aynı özeti verir. Ziyaretçi artınca veritabanı işi artmaz.
- **C. Sürekli açık bağlantı.** En hızlısı, ama her ziyaretçi için sunucuda açık bir hat ister. Birkaç saniyelik gecikme şehirde fark edilmediği için gereksiz.

**Sayfa nasıl kurulsun?** Uygulamanın içindeki bir ekran yerine ayrı, hafif bir giriş dosyası olur. Böylece uygulamanın geri kalanı yüklenmez, 3B kodu Terminal'e yük bindirmez ve bağlantı X'te paylaşılınca kendi başlığı ve resmi görünür. Paylaşım robotları sayfa kodunu çalıştırmadığı için bu başlık ancak ayrı dosyayla mümkündür.

## Tasarım

### 1. Bina isimleri

Şehirde taslaktaki gibi 21 bina yeri vardır: 10'u kalıcı, 11'i trafiğe göre. 28 Aralık'ta kaydın 5 saat 43 dakikasından alınan 2.600 işlemlik örnekte bu 21 yer trafiğin %83'ünü karşılıyor. Kalıcı 10 adın kime ya da neye ait olduğu kaynağından doğrulandı, ama bunlar trafiğin yalnız %14'ü. Trafiğin %46'sını taşıyan en yoğun iki adresin sahibi **bilinmiyor**; açılışta ikisi de adresiyle görünür.

| Şehirdeki ad | Adres | Kaynak |
| --- | --- | --- |
| USDC | `0x3600…0000` | [Arc belgeleri](https://docs.arc.io/arc/references/contract-addresses) |
| EURC | `0xbef5…21c1` | Arc belgeleri |
| Circle Gateway | `0x7777…00ee` | Arc belgeleri |
| Circle CCTP (istasyon) | `0x81d4…4b64` | Arc belgeleri |
| StableFX | `0xe2e5…dfe6` | Arc belgeleri |
| Uniswap | `0x53bf…6f77` | [Uniswap deposu](https://github.com/Uniswap/contracts/blob/main/deployments/5042.md) |
| Uniswap (önceki yönlendirici) | `0x4fca…9fb1` | Uniswap deposu, dağıtım geçmişi |
| rhino.fi | `0x5e02…acd1` | [rhino.fi belgeleri](https://docs.rhino.fi/general/contract-addresses) |
| Turnkey | `0x5af5…f07d` | [Turnkey deposu](https://github.com/tkhq/gas-station) |
| ERC-4337 EntryPoint | `0x0000…a032` | [Sürüm notu](https://github.com/eth-infinitism/account-abstraction/releases/tag/v0.7.0); proje değil, ortak standart |

Her binanın adı üç düzeyden birindedir ve hangisi olduğu bina açılınca yazar:

1. **Doğrulanmış ad.** Adres, projenin kendi belgesinde ya da resmi deposunda birebir yazıyor. Kaynak bağlantısı görünür.
2. **Kontrat adı.** Yalnız kodun teknik adı biliniyor, örneğin `PerpSettlement`. Tabelada bu ad, altında "Kontratın adı. Projesi doğrulanmadı." / "Contract name. Project not verified." yazar. Bu adı kontratı kuran seçtiği için yanıltıcı olabilir ("Circle Treasury" gibi); bu yüzden şehre **kendiliğinden girmez**, elle bakılıp depodaki listeye eklenir. İlk liste: `FundsManagement`, `PerpSettlement`. Bir projeyi çağrıştıran ama kanıtlanmayan adlar (`Hibachi`, `ArcStocksOracleV2`) adres olarak kalır.
3. **Adres.** Kısa adres ve "Bu binanın sahibi bilinmiyor." / "The owner of this building is unknown." Kişisel akıllı cüzdanlar da her zaman bu düzeyde kalır.

**Yerleşim.** Yukarıdaki 10 ad kalıcı yer alır; kalan 11 yer bir önceki UTC gününün en yoğun adreslerine verilir. Yoğunluk, doğrudan o adrese gönderilen işlem sayısıdır; yukarıdaki yüzdeler de böyle ölçüldü. Liste günde bir kez, 00.00 UTC'de yenilenir. Listede kalan bina yerini korur, yalnız çıkanın yerine yenisi gelir; böylece şehir tanınır kalır. Bina boyu ve binadaki "dünkü işlem sayısı" yenilemeler arasında değişmez. Kayıtta o günün en az 20 saati kesintisiz yoksa önceki liste kalır; ilk liste ise kaydın o anda tuttuğu en az 3 saatten kurulur, böylece şehir ilk gün boş açılmaz. Sayının yanında hep kapsadığı süre yazar. Listede olmayan adrese giden araç şehirden geçer ama bir binada durmaz.

**Ad ekleme.** Adların kaynağı depodaki liste ile yönetici ekranındaki mevcut proje adresi onayıdır. Onay, adrese yalnız **ad** verir, yer vermez: adres o günün 21 yeri içindeyse proje adıyla görünür. Aynı adresi birden çok proje sahiplenmişse ad yazılmaz. Yönetici ekranı yalnız projenin kendi alan adındaki kaynağı kabul eder; bu güvenlik kuralı değişmez, kaynağı GitHub olan adlar yalnız depodaki listeye girer. Taslaktaki "Projesi adını ekleyebilir" cümlesi kalkar, çünkü bugün proje kendi adresini ekleyemiyor.

Şehir hiçbir ücretli okuma yapmaz.

### 2. Cümleler

Büyük yazıda yalnız ne olduğu, küçük yazıda nerede ve ne zaman olduğu yazar. Cüzdan adresi büyük yazıdan çıkar.

| Olay | Türkçe | English |
| --- | --- | --- |
| Para bir kontrattan geçti | 1.729 USDC taşındı | 1,729 USDC moved |
| Kişiden kişiye | 250 USDC gönderildi | 250 USDC sent |
| Köprüyle geldi | 50.000 USDC Arc'a geldi | 50,000 USDC arrived on Arc |
| Köprüyle gitti | 50.000 USDC Arc'tan ayrıldı | 50,000 USDC left Arc |
| Köprü, yönü belirsiz | Bir köprü işlemi yapıldı | A bridge transaction went through |
| Takas | Bir takas yapıldı | A swap went through |
| Harcama izni | Harcama izni verildi | Spending permission granted |
| Likidite ve yatırma | Bir havuza para kondu ya da çekildi | Funds moved in or out of a pool |
| Diğer her şey, para görünmüyor | Bir uygulama kullanıldı | An app was used |
| Yeni kontrat | Yeni bir kontrat kuruldu | A new contract was deployed |
| Başarısız | Bu işlem başarısız oldu | This transaction failed |
| Sonuç okunamadı | Bu işlemin sonucu okunamadı | The result could not be read |

Küçük yazı örneği: "Circle Gateway, 14.32.05" / "Circle Gateway, 14:32:05". Köprüde yön, kayıttaki para hareketinden okunur: para Arc'ta basılmışsa geldi, yakılmışsa gitti; ikisi de yoksa ya da gelen USDC ve EURC dışında bir şeyse yönsüz cümle kullanılır. Tren yalnız gelen para içindir, giden para araçla köprüden çıkar. Basma, yakma ve toplu işlemler tutar varsa "taşındı", yoksa "Bir uygulama kullanıldı" cümlesini alır. Sıra: önce sonuç (başarısız, okunamadı), sonra köprü, takas, para, diğerleri. Tutar yalnız USDC ve EURC için yazılır; başka token için sembol ve tutar gösterilmez, çünkü sahte sembol kullanılabilir.

Ayrıntı isteyen "Terminal'de aç" ile işlemin sayfasına gider. Terimleri açıklayan ek pencere yoktur.

### 3. Açılış

Ölçüm (geliştirme bilgisayarı, Chrome, yerel dosya, her seferinde boş profil, beş açılış): 6,7–7,6 saniye. Aynı tarayıcıda ikinci açılış 2,4 saniye. İlk açılışın 1,8–2,4 saniyesi ekran kartının başlatılması, yaklaşık 2 saniyesi görsel programların derlenmesidir. İlkinin bir kısmı tarayıcının kendi hazırlığıdır, sayfa onu kısaltamaz. İndirme süresi bu ölçümde yok; bugünkü dosya sıkıştırılmış 2,3 MB.

- Şehrin durağan bir resmi, başlık ve son olay **3B beklenmeden** görünür. 3B hazır olunca yumuşakça yerine geçer.
- Görsel programlar arka planda derlenir; ilk karede şart olmayanlar (yakın yaprak, gölge ayrıntısı, gece ışığı) sonra gelir.
- Veri ve 3B dosyaları sayfadan ayrılır, ayrı ayrı önbelleğe alınır.
- Zayıf cihazda kalite kendiliğinden düşer, taslaktaki gibi.
- 3B hiç açılamazsa ya da en düşük kalitede saniyede 20 karenin altında kalırsa: durağan resim ve son işlemlerin canlı listesi. Hareketi azalt ayarı açıksa kamera kendiliğinden dönmez.

**Hedef; uygulamanın 2. adımında ölçülüp kesinleşir** (aynı bilgisayar, temiz tarayıcı profili, saniyede 50 megabit bağlantı): resim ve yazı 1,5 saniyede, hareketli şehir 4 saniyede; toplam indirme en çok 2 MB. Süre tutmazsa ilk kare daha düşük kaliteyle açılıp sonra yükselir; üçüncü taslağın görünümü kısılmaz. Yine de tutmazsa sonuç ürün sahibine sayılarla sunulur.

### 4. Canlı veri

Yeni herkese açık adres: `GET /arc/city`. Yanıtında kayıttaki en yeni bloktan geriye 60 saniyenin işlemleri, 21 binanın listesi ve kaydın durumu vardır. Örnekteki hızla (saniyede yaklaşık 2,4 işlem) bu yaklaşık 145 işlem eder.

- Sunucu yanıtı en çok 5 saniyede bir, ziyaretçi sayısından bağımsız tek kez hazırlar. Gün toplamı günde bir kez, parça parça sayılır ve diğer istekleri bekletmez. Kayıt dosyasının düzeni ve mevcut `/arc/transactions` değişmez; düzen değişikliği biriken 24 saati silerdi.
- Sayfa 10 saniyede bir sorar, gördüğü işlemi işlem kimliğiyle ayıklar, araçları gerçek aralıklarıyla yola çıkarır. Sekme gizliyken sormaz.
- En yeni blok 60 saniyeden yeniyse ekranda "Canlı, yaklaşık 20 saniye geriden" / "Live, about 20 seconds behind" yazar. 60 saniye ile 2 dakika arasında "Son veri: 14.32.05" / "Latest data: 14:32:05" yazar.
- Yol dolarsa önce köprü ve büyük tutarlar araç olur. Sayaçlar yine bütün işlemleri sayar. "Her araç gerçek bir Arc işlemi" cümlesi doğru kalır.
- **Kesinti:** en yeni blok 2 dakikadan eskiyse ya da kayıt okunamazsa taslaktaki dokuz dakikalık kayıt döner ve ekranda "Canlı veri şu anda yok. 28 Aralık 2026 kaydı oynuyor." / "No live data right now. Playing a recording from December 28, 2026." yazar. Sayfa 30 saniyede bir yeniden dener.
- Bu adres kişi verisi ya da çerez kullanmaz.

**Ölçüm.** Günlük açılış sayısı tutulur; kişi, IP ya da cihaz bilgisi tutulmaz. 10 saniyelik yenilemeler mevcut kullanım sayımına yazılmaz.

### 5. Paylaşım, telif ve güven

- Sayfanın kendi başlığı, açıklaması ve 1200×630 resmi olur. Taslaktaki "Resmi indir" bina kartı kalır; kartta binanın dünkü işlem sayısı ve o günün tarihi yazar. İşlem başına ayrı paylaşım sayfası bu sürümde yok.
- "Arc" yalnız ağı anlatan cümlelerde geçer; ürün adında, sayfa adresinde ve tabela başlığında geçmez. Ekranda: "Çarpan'ın bağımsız projesidir. Arc ya da Circle'ın resmi ürünü değildir." / "An independent project by Carpan. Not an official Arc or Circle product."
- Proje logosu kullanılmaz, yalnız ad yazılır.
- CC BY araç, minibüs ve ağaç modellerinin yapımcı adı, lisans bağlantısı ve "değiştirildi" notu ekranda kalır; kaynak listesi modellerle birlikte depoya girer.

## Kapsam dışı

Proje başvuru ekranı, işlem başına paylaşım sayfası, geçmişi geri sarma, ses, sohbet, oyun, puan, ödül, cüzdan bağlama, başka ağlar, kendi adresini şehirde arama.

## Kabul ölçütleri

1. Ekrandaki her araç ve doğrulanmış her ad, kaynağına bağlanır; örneklenen 50 araç Terminal'deki işlemle birebir aynı.
2. Kayıt kapalıyken "canlı" yazmaz; kayıt dönünce kendiliğinden canlıya geçer.
3. Yerelde, kaydın bir kopyasıyla ve asla canlı sunucuya karşı değil: 1.000 eş zamanlı ziyaretçiye denk istek altında (saniyede 100) Terminal yanıtları belirgin yavaşlamaz ve özet 5 saniyede birden sık hazırlanmaz.
4. Resim ve yazı 3B'yi beklemez; açılış süreleri bölüm 3'teki koşullarda beş açılışla ölçülür ve 2. adımda kesinleşen hedefi tutar.
5. Tümleşik ekran kartında masaüstü boyutunda ve bir gerçek telefonda denenir. Taslakta bu ikisi doğrulanmadı.
6. Klavyeyle kullanım, hareketi azalt ayarı, Türkçe ve İngilizce, 390 piksel genişlik çalışır.
7. Terminal'in indirme boyutu artmaz; mevcut bütün testler geçer.

## Uygulama sırası

1. Sunucu özeti ve bina listesi.
2. Ayrı sayfa, 3B dosyalarının ürüne taşınması ve hızlı açılış.
3. Canlı akış, cümleler ve kesinti durumu.
4. Paylaşım resmi, gerçek cihaz denemeleri ve yük denemesi.

Her adım kopyada geliştirilir ve test edilir. GitHub'a gönderme ve canlıya alma ayrı ayrı onay ister. Web sunucusu ayarının değişmesi **zorunludur**: bugünkü ayar `/city` adresinde Terminal sayfasını açar. Bu değişiklik canlıya alma adımının parçasıdır ve geri dönüşü birlikte hazırlanır.
