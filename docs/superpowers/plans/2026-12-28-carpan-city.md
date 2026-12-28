# Carpan City Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Arc ağını yaşayan bir 3B şehir olarak gösteren, herkese açık `carpan.app/city` sayfasını canlı veriyle kurmak.

**Architecture:** Sunucu, mevcut 24 saatlik kayıttan en çok 5 saniyede bir tek özet hazırlar ve `GET /arc/city` ile herkese aynısını verir; günün bina listesi ana veritabanında durur. Sayfa, uygulamadan ayrı bir giriş dosyasıdır (`city.html`): küçük kod resmi ve yazıyı hemen gösterir, 3B sahneyi sonra yükler. Canlı veri ile 28 Aralık kaydı aynı yanıt biçimini kullanır, böylece tek oynatma yolu vardır.

**Tech Stack:** Bun, Express, SQLite, TypeScript, Vite 6, three.js 0.185.1, Playwright, nginx.

**Spec:** [docs/superpowers/specs/2026-12-28-carpan-city-design.md](../specs/2026-12-28-carpan-city-design.md)

## Ürün sahibi için kısa özet

| Adım | Görevler | Bitince ne olur |
| --- | --- | --- |
| 1. Sunucu özeti | 1–3 | Şehrin verisi hazırdır, ekranda henüz bir şey yoktur |
| 2. Sayfa ve hızlı açılış | 4–6 | Şehir bu bilgisayarda açılır; açılış süresi ve dosya boyutu ölçülür |
| 3. Canlı akış | 7–8 | Araçlar gerçek işlemlerle hareket eder, kesintide kayıt döner |
| 4. Paylaşım ve denemeler | 9–11 | Paylaşım resmi, Terminal bağlantısı, yük ve gerçek cihaz denemesi |

Adım 2'nin sonunda ekran görüntüleri ve ölçümler gösterilir. GitHub'a gönderme ve canlıya alma bu planın içinde **yoktur**; ayrı ayrı onay ister.

## Global Constraints

- Ürün adı "Carpan City"; alt cümle "Arc ağı, canlı bir şehir olarak" / "The Arc network, live as a city". "Arc City" hiçbir yerde geçmez; "Arc" yalnız ağı anlatan cümlelerde geçer.
- Her metin Türkçe ve İngilizce. Dil: `?lang`, site seçimi (`carpan-language`), sonra tarayıcı Türkçeyse Türkçe, değilse İngilizce.
- Uydurma işlem, isim ya da sayı yok. Sahibi kanıtlanmayan adres adsız kalır. Kayıt oynarken "canlı" yazmaz.
- Giriş, cüzdan, imza, ödül, ücretli okuma yok. Proje logosu yok.
- `server/arcRecord.ts` içindeki `LAYOUT`, `VERSION`, `KINDS` ve `/arc/transactions` yanıtı değişmez.
- Görünüm üçüncü taslaktır (`.local/taslaklar/arc-city`: `sehir3.js`, `gercek.js`, `sayfa3.html`, `varlik/`). Taslak dosyaları değiştirilmez, yalnız okunur.
- Hedef (50 megabit, boş profil, beş açılışın ortancası): resim ve yazı 1,5 sn, hareketli şehir 4 sn, normal açılışta toplam indirme ≤ 2.000.000 bayt.
- Terminal'in ilk yüklemesine 3B kodu girmez.
- Birim testleri `server/` altında durur (`npm test` yalnız orayı çalıştırır). Testler yalıtılmış veritabanı kullanır; canlı sunucuya istek atılmaz.
- Commit iletileri kısa İngilizce emir kipi, atıf satırı yok. Commit'e yalnız görevin dosyaları yol yazılarak eklenir. Push, birleştirme, yayın yok.
- `.env` okunmaz. Depo herkese açık: kişi adı, sunucu adresi ve bilgisayar yolu hiçbir dosyaya yazılmaz.

## Review Focus

1. İlk gün liste boş ya da eksik: şehir 10 kalıcı bina ve boş arsalarla açılır, bozuk sayı ya da görünmez bina olmaz. → Görev 1, Görev 5
2. Sakin dakika (kayıt taze, işlem yok): "Canlı" kalır, kayda geçmez. → Görev 7
3. Ziyaretçinin saati yanlış: canlı ya da kayıt kararı ve araçların zamanı değişmez. → Görev 7
4. Aynı işlem art arda altı yanıtta gelir ya da sekme dakikalarca gizli kalıp döner: işlem başına bir araç, dönüşte araç yığılması yok. → Görev 7
5. Sayfa açıkken bina listesi değişir (00.00 UTC ya da kesinti dönüşü): hiçbir araç ya da ad yanlış binaya bağlanmaz. → Görev 8

## Dosyalar

| Dosya | Sorumluluk |
| --- | --- |
| `src/city/contract.ts` | Yanıt biçimi, süre sınırları; sunucu ve sayfa ortak kullanır, hiçbir şey içe aktarmaz |
| `server/cityNames.ts` | 10 kalıcı ad, elle bakılmış kontrat adları, bir adrese ad verme |
| `server/cityPlaces.ts` | Günün 21 yeri: sayma zamanı, yer koruma, saklama |
| `server/cityEvents.ts` | Bir işlemi şehir olayına çevirme |
| `server/cityRoutes.ts` | `GET /arc/city`, 5 saniyelik ortak özet, günlük açılış sayısı |
| `city.html`, `src/city/main.ts`, `src/city/city.css` | Ayrı giriş: resim, yazı, 3B'yi çağırma |
| `src/city/language.ts`, `src/city/words.ts` | Dil seçimi, iki dilde bütün metinler |
| `src/city/feed.ts`, `src/city/traffic.ts` | Yanıttan olay sırası; dolu yolda öncelik ve sayaçlar |
| `src/city/quality.ts` | Kalite düşürme ve vazgeçme kararı |
| `src/city/page.ts` | Yazılar, bina listesi, düğmeler, son işlemler listesi |
| `src/city/scene/*.ts` | Taslağın sahnesi: `plan`, `look`, `assets`, `buildings`, `vehicles`, `bridge`, `camera`, `share`, `index` |
| `src/city/assets/` | Modeller, resimler, durağan şehir resmi, `recording.json`, `SOURCES.json` |

---

### Task 1: Bina adları ve günün 21 yeri

**Files:**
- Create: `src/city/contract.ts`, `server/cityNames.ts`, `server/cityPlaces.ts`
- Modify: `server/arcRecord.ts` (yalnız `openRecordReader` dönüşüne iki okuma)
- Test: `server/cityPlaces.test.ts`

**Interfaces:**
- Consumes: `relatedProjects(db,address,false)` (`server/projectAddresses.ts`), `coverageOf` ve `breathe` düzeni (`server/arcRecord.ts`).
- Produces:

```ts
// src/city/contract.ts
export type CitySay='failed'|'unread'|'in'|'out'|'bridge'|'swap'|'moved'|'sent'|'approve'|'pool'|'create'|'app';
export type CityEvent={hash:string;block:number;/** Unix seconds. */at:number;say:CitySay;coin:'USDC'|'EURC'|null;/** Millionths of the coin. */units:number;to:string|null};
export type CityBuilding={slot:number;address:string;name:string|null;level:'verified'|'contract'|'address';source:string|null;/** Null until the first count. */count:number|null};
export type Counted={from:number;to:number};
export type CityAnswer={buildings:CityBuilding[];counted:Counted|null;head:{block:number;at:number}|null;/** Seconds since the newest block, by the server's clock. */age:number|null;events:CityEvent[]};
export const SLOTS=21,LIVE_S=60,LATE_S=120,DELAY_S=20,WINDOW_S=60,POLL_MS=10_000,RETRY_MS=30_000,BUILD_MS=5_000;

// server/cityNames.ts
export const FIXED:readonly {slot:number;address:string;name:string;source:string}[]; // slots 0–9
export const CONTRACT_NAMES:Readonly<Record<string,string>>;
export function nameFor(db:Database,address:string):Pick<CityBuilding,'name'|'level'|'source'>;

// server/cityPlaces.ts
export function pickPlaces(kept:readonly {slot:number;address:string}[],busiest:readonly {address:string;count:number}[]):{slot:number;address:string}[]; // slots 10–20
export function createCityPlaces(db:Database,options:{open():RecordReader|null;clock?:()=>number}):{/** True when a new list was stored. */refresh():Promise<boolean>;current():{buildings:CityBuilding[];counted:Counted|null}};

// added to the object openRecordReader returns
coverage():{from:number;to:number;fromAt:number;toAt:number}|null;
targets(fromAt:number,toAt:number):Promise<Map<string,number>>; // transactions sent directly to each address
```

Kalıcı adresler, yer sırasıyla:

| Yer | Ad | Adres |
| --- | --- | --- |
| 0 | USDC | `0x3600000000000000000000000000000000000000` |
| 1 | Circle CCTP | `0x81d40f21f12a8f0e3252bccb954d722d4c464b64` |
| 2 | Circle Gateway | `0x77777777dcc4d5a8b6e418fd04d8997ef11000ee` |
| 3 | EURC | `0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1` |
| 4 | StableFX | `0xe2e5f173576b513d994073ccbdacbe027d43dfe6` |
| 5 | Uniswap | `0x53bf6b0684ec7ef91e1387da3d1a1769bc5a6f77` |
| 6 | Uniswap (önceki yönlendirici) | `0x4fca4a51ab4f23a7447b3284fbd7d73289a89fb1` |
| 7 | rhino.fi | `0x5e023c31e1d3dcd08a1b3e8c96f6ef8aa8fcacd1` |
| 8 | Turnkey | `0x5af5194b4b0909eb978e3cf1e25333852277f07d` |
| 9 | ERC-4337 EntryPoint | `0x0000000071727de22e5e9d8baf0edac6f37da032` |

`source` değerleri tasarımdaki bağlantılardır. Yer 6'nın sunucudaki adı "Uniswap"; "(önceki yönlendirici)" / "(earlier router)" eki sayfanın sözlüğünden gelir. `CONTRACT_NAMES`: `0xc1db5b459bbaf9aedb52e71937566856fee67c4a` → `FundsManagement`, `0x4445aacacc2de174b77b37eb27529ce0b36bc580` → `PerpSettlement`.

- [ ] **Step 1: Başarısız testleri yaz** (`fresh()` düzeni `server/arcRecord.test.ts` ile aynı; saat enjekte edilir)

```ts
test('the first list comes from at least three hours of record',…)   // 2 h 59 min → refresh() false, 10 buildings, counted null, every count null; 3 h → true, counted equals the coverage
test('later lists come from the whole UTC day before',…)             // a full day → counted is 00:00–24:00; 21 h of record → counted.from is the start of the record, to is 24:00; a transaction at 23:59:59 counts, 00:00:00 does not
test('a day with less than twenty unbroken hours keeps the old list',…) // 19 h 59 min → false and an identical current(); 20 h → true
test('the same day is counted once',…)                               // second refresh() false and targets() not called again
test('buildings that stay keep their place',()=>{
  const first=pickPlaces([],[{address:A,count:9},{address:B,count:8},{address:C,count:7}]);
  expect(first).toEqual([{slot:10,address:A},{slot:11,address:B},{slot:12,address:C}]);
  expect(pickPlaces(first,[{address:D,count:9},{address:C,count:5},{address:A,count:1}])).toEqual([{slot:10,address:A},{slot:11,address:D},{slot:12,address:C}]);
});
test('only direct targets count; fixed addresses never take a traffic place',…) // a movement recipient, a new contract and USDC are absent from slots 10–20; a tie goes to the lower address
test('names: fixed, one approved project, reviewed contract name, otherwise none',…) // two approved projects on one address → name null, level 'address'; a demo or revoked project gives no name
test('the count lets other work run between stretches',…)            // a setImmediate callback fires before targets() resolves over 3 stretches
```

- [ ] **Step 2: Çalıştır, başarısız olduğunu gör.** `bun test server/cityPlaces.test.ts` → FAIL, "Cannot find module './cityPlaces'"
- [ ] **Step 3: Üç dosyayı ve iki okumayı yaz.** `targets`, `detail.target` üzerinde `GROUP BY` ile 1000 blokluk parçalar hâlinde sayar, her parçadan sonra `breathe` yapar. Liste ana veritabanında tek satırdır: `CREATE TABLE IF NOT EXISTS city_list(id INTEGER PRIMARY KEY CHECK(id=1),day TEXT NOT NULL,from_at INTEGER NOT NULL,to_at INTEGER NOT NULL,places TEXT NOT NULL)`; `day` sayılan "dün"dür. Adlar saklanmaz, `current()` her çağrıda `nameFor` ile okur.
- [ ] **Step 4: Çalıştır, geçtiğini gör.** `bun test server/cityPlaces.test.ts server/arcRecord.test.ts` → PASS
- [ ] **Step 5: Commit.** `Choose the city's buildings once a day`

### Task 2: İşlemi şehir olayına çevirme

**Files:**
- Create: `server/cityEvents.ts`, `scripts/city-recording.ts`, `src/city/assets/recording.json`
- Modify: `server/arcRecord.ts` (okuyucuya `recent`)
- Test: `server/cityEvents.test.ts`

**Interfaces:**
- Consumes: `describeTransaction`, `toldAmounts`, `ARC_BRIDGES`, `CityEvent`.
- Produces: `cityEvent(tx:LiveTx):CityEvent`; okuyucuda `recent(seconds:number,methods:Names):LiveTx[]` (en yeni bloktan geriye, eskiden yeniye).

- [ ] **Step 1: Başarısız testleri yaz**

Kural sırası, ilk uyan kazanır:

| Koşul | `say` | `coin` ve `units` |
| --- | --- | --- |
| `ok===false` | `failed` | `null`, 0 |
| `ok===null` | `unread` | `null`, 0 |
| alıcı `ARC_BRIDGES` içinde ya da cümle `bridge` | USDC/EURC yalnız sıfır adresinden çıktıysa `in`, yalnız sıfır adresine gittiyse `out`, ikisi de ya da hiçbiri değilse `bridge` | o yöndeki en büyük hareket; `bridge` için `toldAmounts` |
| cümle `swap` / `approve` / `create` | aynısı | `toldAmounts` |
| cümle `deposit`, `liquidity` | `pool` | `toldAmounts` |
| cümle `send`, tutar > 0 | `sent` | `toldAmounts` |
| diğerleri, tutar > 0 | `moved` | `toldAmounts` |
| geri kalan | `app` | `null`, 0 |

Tutar aracın boyunu ve dolu yoldaki sırasını belirler; cümlede yalnız `in`, `out`, `moved` ve `sent` için yazılır.

```ts
test('the result comes before everything else',…)          // a failed bridge call → 'failed', units 0, coin null
test('a bridge tells its direction only from USDC or EURC',…) // minted USDC → in; burned EURC → out; both → bridge; an unknown token minted → bridge
test('the bridge amount is the largest movement in that direction',…) // 50,000 + 0.4 fee mint → units 50_000_000_000
test('amounts are millionths of the coin',…)               // native 0.000001 USDC (raw 10^12) → 1; EURC raw 250_000_000 → 250_000_000
test('of USDC and EURC the larger is told, USDC when equal',…)
test('a token that calls itself USDC is never money',…)    // foreign token with symbol 'USDC' → say 'app', coin null
test('recorded live minute: every event has a known sentence',…) // fixtures/arc-live-20261222.json; each say is in the list; units are whole and ≥0; coin is null exactly when units is 0
test('recent returns the last seconds up to the newest block, oldest first',…)
test('the recording is real and whole',…)                  // 1,400 distinct hashes, 21 buildings, every event on 28 December 2026, oldest first
```

- [ ] **Step 2:** `bun test server/cityEvents.test.ts` → FAIL
- [ ] **Step 3:** `cityEvent` ve `recent`'i yaz. `to`, alıcı; yoksa kurulan kontrat.
- [ ] **Step 4: Kaydı çevir.** `bun scripts/city-recording.ts .local/taslaklar/arc-city/ham.json`: 1.400 işlemi `cityEvent`, `pickPlaces` ve `nameFor` ile `CityAnswer` biçiminde yazar. Elle düzeltme yok.
- [ ] **Step 5:** Aynı komut → PASS
- [ ] **Step 6: Commit.** `Tell each recorded transaction in one plain sentence`

### Task 3: `GET /arc/city`

**Files:**
- Create: `server/cityRoutes.ts`
- Modify: `server/index.ts` (yol ve dakikalık `refresh`), `server/arcWalletRateLimit.ts` (`publicLiveRoute`'a `arc\/city`), `server/productUsage.ts` (`routeModule` `/arc/city` için `null`)
- Test: `server/cityRoutes.test.ts`, `server/productUsage.test.ts`

**Interfaces:**
- Consumes: Görev 1 ve 2.
- Produces: `createCityRoutes(db:Database,options:{file?:string;clock?:()=>number}):{router:Router;refresh():Promise<boolean>}`; `cityOpens(db:Database,days:number):{day:string;opens:number}[]`.

- [ ] **Step 1: Başarısız testleri yaz**

```ts
test('a hundred readers at once cost one summary',…)       // 100 parallel GETs → recent() ran once; 4.9 s later still once; 5.0 s later twice
test('fifty vehicles equal the Terminal rows',…)           // 50 hashes: block, time, recipient, result and amount equal the same hashes in /arc/transactions
test('without a record the buildings still come',…)        // status 200, head null, age null, events []
test('a failed reading is not kept',…)                     // the reader throws once → head null; the next request after 5 s is whole
test('age comes from the server clock',…)                  // head.at = now−37 → age 37
test('only the first request of a page counts as an opening',…) // ?open=1 → +1; none → +0; a crawler user agent → +0; city_opens has exactly the columns day, opens; days older than 90 are deleted
test('an unknown query is refused',…)                      // ?open=2 or ?x=1 → 400
test('polling the city is not product usage',…)            // productUsage.test.ts: 3 GET /arc/city → no traffic row
test('the live guard covers the city',…)                   // limit 1 → the second request of one address gets 429, another address 200
```

- [ ] **Step 2:** `bun test server/cityRoutes.test.ts server/productUsage.test.ts` → FAIL
- [ ] **Step 3:** Yolu yaz. Yanıt metni bir kez üretilip saklanır, `Cache-Control: no-store`. Okuyucu `arcRecordRoutes.ts` ile aynı kuralla yeniden açılır. `server/index.ts`, `refresh()`'i açılışta ve 60 saniyede bir çağırır (`unref`): dünün 20 saati kayıttan 04.00 UTC'de silinmeye başlar, bu yüzden sayma ziyaretçi beklemez.
- [ ] **Step 4:** Aynı komut ve `npm test` → PASS
- [ ] **Step 5: Commit.** `Serve one shared summary for the city`

### Task 4: Ayrı sayfa

**Files:**
- Create: `city.html`, `src/city/main.ts`, `src/city/city.css`, `src/city/language.ts`, `src/city/words.ts`, `src/city/scene/index.ts` (yalnız boş `createCity`; içi Görev 5'te), `src/city/assets/still-wide.webp`, `src/city/assets/still-phone.webp`
- Modify: `vite.config.ts` (`rollupOptions.input`: `index.html`, `city.html`), `scripts/release.ts` (`dist/city.html` de zorunlu), `scripts/repository-files.mjs` (`city.html`), `deploy/carpan.nginx.conf`, `deploy/carpan.https.nginx.conf`
- Test: `server/cityPage.test.ts`, `server/releaseNginx.test.ts`, `server/releaseTool.test.ts`, `e2e/city.spec.ts`

**Interfaces:**
- Produces: `cityLanguage(explicit:unknown,stored:unknown,browser:readonly string[]):'tr'|'en'`; `words(language):CityWords`; `main.ts`, sahneyi yalnız `import('./scene')` ile çağırır.

- [ ] **Step 1: Mevcut boyutu ölç.** `npm run e2e:build`; `index.html`'in durağan olarak yüklediği JS ve CSS baytını teste sabit sayı olarak yaz.
- [ ] **Step 2: Başarısız testleri yaz**

```ts
// server/cityPage.test.ts
test('language: link, then the site choice, then the browser, otherwise English',()=>{
  expect(cityLanguage('en','tr',['tr-TR'])).toBe('en');expect(cityLanguage(null,'tr',['de-DE'])).toBe('tr');
  expect(cityLanguage(null,null,['tr-TR','en'])).toBe('tr');expect(cityLanguage(null,null,['de-DE','tr'])).toBe('en');
});
test('both languages hold the same words and none is empty',…)
test('the name never joins a Circle mark',…)               // no "Arc City" in city.html, src/city or the share texts
test('city.html carries its own share card and no inline script',…) // title, description, og:image tag 1200×630 (the file arrives in Task 9), canonical https://carpan.app/city
// server/releaseNginx.test.ts, for both site files
test('the city opens its own page, uncached, with the shared headers',…) // "= /city" → try_files /city.html =404, no-cache, HEADERS; https also REPORT; "= /city/" → 301 /city
// server/releaseTool.test.ts: a build without city.html is refused; the expected package list gains dist/city.html
// e2e/city.spec.ts
test('the picture and the words come before the 3D code',…) // scene chunk held back: picture, name, tagline and note are visible
test('the first code of the city stays small',…)           // static JS of city.html ≤ 40 KB, no React and no Node polyfill in it
test('the Terminal does not carry the city',…)              // static files of index.html contain no "WebGLRenderer"; total ≤ measured size + 600 bytes
```

- [ ] **Step 3:** `bun test server/cityPage.test.ts server/releaseNginx.test.ts server/releaseTool.test.ts` ve `npm run e2e -- city.spec.ts` → FAIL
- [ ] **Step 4:** Sayfayı ve ayarları yaz. Resimler taslağın akşam görünümünden, bina yazıları kapalı alınır; her biri ≤ 120 KB. `/city`, `vite dev` ve `vite preview`'da kendiliğinden `city.html`'i açar; e2e testi bunu doğrular. Yazı tipi depodaki Geist'tir, dışarıdan istek yapılmaz.
- [ ] **Step 5:** Aynı komutlar → PASS
- [ ] **Step 6: Commit.** `Give the city a light page of its own`

### Task 5: 3B şehrin taşınması

**Files:**
- Create: `src/city/scene/{plan,look,assets,buildings,vehicles,bridge,camera,index}.ts`, `src/city/assets/*` (model dosyası, tanım, resimler, `SOURCES.json`)
- Modify: `src/city/main.ts` (`/arc/city`'yi bir kez okur, `createCity`'yi çağırır; sürekli sorma Görev 7'de), `.gitattributes` (`*.bin binary`, `*.jpg binary`), `package.json`, `package-lock.json` (`three` 0.185.1; geliştirme için `@types/three` 0.185.4)
- Test: `server/cityPlan.test.ts`, `e2e/city-scene.spec.ts`

**Interfaces:**
- Produces:

```ts
// scene/plan.ts — no WebGL
export function towerOf(slot:number):number;                     // slots 3–20 → tower place 0–17, 0 is the centre
export function heightOf(count:number|null,counted:Counted|null):number;
export function createTraffic(options:{phone:boolean;seed:number}):{spawn(event:CityEvent,slot:number|null):boolean;step(dt:number):void;vehicles():readonly Vehicle[]};
export type Vehicle={event:CityEvent;kind:'car'|'van'|'truck';slot:number|null;x:number;z:number;angle:number;state:'moving'|'stopped'|'parked'|'leaving'};
// scene/index.ts
export type Picked={slot:number}|{event:CityEvent}|null;
export type CityScene={ready:Promise<void>;start():void;dispose():void;spawn(event:CityEvent):boolean;train(event:CityEvent):void;warm(seconds:number):void;
  visit(slot:number):void;follow(hash:string):void;home():void;setHour(hour:number):void;lower():boolean;level():number;
  onPick(listener:(picked:Picked)=>void):void;onFrame(listener:(dt:number)=>void):void;inspect():{vehicles:readonly Vehicle[];trains:number;badNumbers:number}};
export function createCity(canvas:HTMLCanvasElement,options:{buildings:readonly CityBuilding[];counted:Counted|null;signOf(building:CityBuilding):string|null;phone:boolean;calm:boolean;level:number}):Promise<CityScene>;
```

- [ ] **Step 1: Bağımlılıkları sunucunun npm'iyle ekle.** Bu bilgisayarda Node 26 var, kilit dosyası ise Node 22'nin npm'iyle uyuşmalı: `npx -y -p node@22.23.2 -p npm@10 npm install --save-exact three@0.185.1` ve aynı biçimde `--save-dev @types/three@0.185.4`; sonra aynı npm ile `npm ci --dry-run` temiz geçmeli. Modellerin lisans sayfalarını yeniden aç; CC BY ve CC0 değişmediyse `SOURCES.json`'a yapımcı, bağlantı, lisans ve "değiştirildi" notunu yaz.
- [ ] **Step 2: Başarısız testleri yaz**

```ts
test('each slot has one tower, busy and known ones side by side',()=>{
  expect([3,4,5,6,7,8,9].map(towerOf)).toEqual([1,3,5,7,9,11,13]);
  expect([10,11,12,13,14,15,16,17,18,19,20].map(towerOf)).toEqual([0,2,4,6,8,10,12,14,15,16,17]);
});
test('height follows the rate, so a full day looks like nine minutes',()=>{
  expect(heightOf(306,{from:0,to:562})).toBeCloseTo(9+4.9*Math.log(306),6);
  expect(heightOf(306*10,{from:0,to:5620})).toBeCloseTo(heightOf(306,{from:0,to:562}),6);
  for(const [count,span] of [[null,null],[0,{from:0,to:562}],[1,{from:0,to:86400}]] as const)expect(heightOf(count,span)).toBe(9);
});
test('vehicle size follows the amount',…)                  // 99.999999 → car, 100 → van, 9,999.99 → van, 10,000 → truck; USDC and EURC alike
test('nine recorded minutes drive with almost no overlap',…) // overlapping samples ≤ 0.2 % (draft: 146 of 101,504), no NaN
test('a failed vehicle stops on the way, one without a building passes through',…)
// e2e/city-scene.spec.ts — runs serially, starts at the lowest quality, and feeds frame times through the test hook,
// so the speed of the computer never lowers the quality or gives up; e2e/city-live.spec.ts does the same
test('a city with only the ten fixed buildings draws',…)   // empty lots, badNumbers 0, no console error
test('opening and closing the city five times leaves nothing behind',…) // renderer.info geometries and textures return to the first value
```

- [ ] **Step 3:** `bun test server/cityPlan.test.ts` ve `npm run e2e -- city-scene.spec.ts` → FAIL
- [ ] **Step 4: Taslağı bölümlerine göre taşı.** Tohum sayıları, ölçüler, renkler ve üç gün saati değişmez. Değişenler: bina yeri artık sıraya değil `towerOf(slot)`'a, biçimi aynı kule numarasındaki `order`'a bağlıdır; yer 0–2 darphane, istasyon ve kemerdir; ray yolunun yanına, giden para için dar bir araç yolu ve kıyı yolundan ona çıkan bir rampa eklenir (tren yolu değişmez); yakın yaprak ve gölge ayrıntısı ayrı `import()` ile gelir; testlerin okuduğu `window.__city` yalnız `127.0.0.1` ve `localhost`'ta vardır (e2e üretim derlemesini sınar).
- [ ] **Step 5:** Aynı komutlar ve `npm run typecheck` → PASS. Gündüz, akşam, gece ve telefon görüntülerini `taslak3b-*.jpg` ile yan yana koy; fark varsa düzelt.
- [ ] **Step 6: Commit.** `Bring the realistic city into the product`

### Task 6: Hızlı açılış, boyut ve zayıf cihaz

**Files:**
- Create: `src/city/quality.ts`, `scripts/city-open.mjs`
- Modify: `src/city/main.ts`, `src/city/scene/index.ts`, `src/city/scene/assets.ts`
- Test: `server/cityQuality.test.ts`, `e2e/city.spec.ts`

**Interfaces:**
- Produces: `createGovernor(level:number):{frame(dt:number):'keep'|'lower'|'give-up'}`; tarayıcı işaretleri `city:picture`, `city:moving`; `main.ts` içinde `withoutScene()` (3B'siz görünüm; son işlemler listesini Görev 8 doldurur).

- [ ] **Step 1: Başarısız testleri yaz**

```ts
test('one slow second lowers the quality, one slow frame does not',…) // 1.2 s below 34 fps → lower; a single 0.4 s frame → keep
test('below 20 frames at the lowest quality for five seconds gives up',…) // 19 fps at level 3 for 5 s → give-up; 21 fps → keep
test('a hidden tab is not a slow device',…)                // dt > 0.5 → keep
// e2e
test('without WebGL, or on a device that is too slow, the picture stays',…) // getContext returns null; frame times injected through the test hook
test('with reduced motion the camera stays still',…)
```

- [ ] **Step 2:** `bun test server/cityQuality.test.ts` → FAIL
- [ ] **Step 3:** Kararı ve açılış sırasını yaz: veri isteği, sahne kodu ve modeller aynı anda istenir; ilk kare gölgeli ama GTAO, bloom ve yakın yaprak olmadan çizilir, bunlar arka planda derlenip sonra eklenir; resim ilk kareyle yumuşakça değişir.
- [ ] **Step 4: Ölç.** `node scripts/city-open.mjs`: yerel üretim derlemesi, 50 megabit, beş boş profil; ekran kartının adını (yazılım çizimi çıkarsa ölçüm sayılmaz), iki işaretin ortancasını ve indirilen baytı yazar. Beklenen: ≤ 1,5 sn, ≤ 4 sn, ≤ 2.000.000 bayt.
  - **Boyut bugünkü dosyalarla tutmuyor:** model dosyası 1,12 MB, resimler 0,80 MB, kod ve yazı tipi yaklaşık 0,3 MB. Sırayla: `arac.webp` ve `tugla.webp` yeniden sıkıştırılır, kayıt yalnız gerekince indirilir, model hassasiyeti düşürülür. Her kısmadan sonra Görev 5'teki yan yana karşılaştırma yinelenir.
  - **Süre tutmazsa:** ilk kare kalite 2 ile açılır, sonra yükselir. Yine tutmazsa sayılar ürün sahibine sunulur; görünüm kısılmaz.
- [ ] **Step 5:** `bun test server/cityQuality.test.ts` ve `npm run e2e -- city.spec.ts` → PASS
- [ ] **Step 6: Commit.** `Open the city quickly and fall back on weak devices`
- [ ] **Step 7: Ürün sahibine göster:** dört görüntü (biri köprüdeki yeni araç yolu) ve ölçüm sonuçları.

### Task 7: Veri akışı ve kesinti

**Files:**
- Create: `src/city/feed.ts`
- Test: `server/cityFeed.test.ts`

**Interfaces:**
- Produces:

```ts
export type Mode='live'|'late'|'recording';
export function modeOf(answer:CityAnswer|null):Mode;             // age <60 live, ≤120 late, otherwise recording
export function createFeed(options:{ask(open:boolean):Promise<CityAnswer>;recording():Promise<CityAnswer>;/** Milliseconds, monotonic. */now():number}):{
  start():Promise<void>;stop():void;hidden(value:boolean):void;
  /** Events whose moment has come; `late` is how many seconds ago. */take():{event:CityEvent;late:number}[];
  /** Transactions of the last 60 seconds. */recent():readonly CityEvent[];
  onChange(listener:(state:{mode:Mode;at:number|null;buildings:readonly CityBuilding[];counted:Counted|null})=>void):void};
```

- [ ] **Step 1: Başarısız testleri yaz** (sahte zamanlayıcı ve `ask`)

```ts
test('59 s is live, 60 s and 120 s are late, 121 s plays the recording',…)
test('a quiet minute stays live',…)                        // age 3, events [] → live
test('a wrong visitor clock changes nothing',…)            // Date.now shifted by ±2 days → the same take() results
test('each transaction leaves once, twenty seconds behind, with its real gaps',…) // the same event in six answers → taken once; two events 7 s apart are taken 7 s apart; events of one second are spread inside it by position
test('events older than the delay in the first answer come out at once with their lateness',…)
test('a hidden tab asks nothing and does not flood on return',…) // hidden 5 min → no ask(); back → one ask() at once; at most 40 s of events come out
test('an outage plays the recording and returns by itself',…) // three failures → recording, asks every 30 s; a fresh answer → live
test('a refused answer (429) waits thirty seconds',…)
test('only the first request says the page was opened',…)  // ask(true) once, then ask(false)
test('the recording starts again after its last event',…)
```

- [ ] **Step 2:** `bun test server/cityFeed.test.ts` → FAIL
- [ ] **Step 3:** `feed.ts`'i yaz. Sunucu saati, yanıtın geldiği andaki `head.at + age`'den hesaplanır; ziyaretçinin takvim saati hiç okunmaz.
- [ ] **Step 4:** Aynı komut → PASS
- [ ] **Step 5: Commit.** `Play live transactions, or a labelled recording`

### Task 8: Araçlar, cümleler ve binalar

**Files:**
- Create: `src/city/traffic.ts`, `src/city/page.ts`
- Modify: `src/city/words.ts`, `src/city/main.ts`, `src/city/scene/{vehicles,bridge}.ts`
- Test: `server/cityWords.test.ts`, `server/cityTraffic.test.ts`, `e2e/city-live.spec.ts`

**Interfaces:**
- Produces: `sentence(event:CityEvent,language):string`; `place(event,buildings,language):string` (küçük yazı); `period(counted,language):string`; `createDispatcher(scene:Pick<CityScene,'spawn'|'train'>):{add(events):void;step(dt:number):void}`; `counters(events):Record<'car'|'van'|'truck'|'failed'|'train',number>`.

- [ ] **Step 1: Başarısız testleri yaz**

```ts
test('every sentence is the approved one, in both languages',()=>{
  const say=(event:Partial<CityEvent>)=>[sentence({...BASE,...event},'tr'),sentence({...BASE,...event},'en')];
  expect(say({say:'moved',coin:'USDC',units:1_729_000_000})).toEqual(['1.729 USDC taşındı','1,729 USDC moved']);
  expect(say({say:'in',coin:'USDC',units:50_000_000_000})).toEqual(["50.000 USDC Arc'a geldi",'50,000 USDC arrived on Arc']);
  // …one line for each of the 12 rows of the table in the design
});
test('the small line names the place and the time',…)      // "Circle Gateway, 14.32.05" / "Circle Gateway, 14:32:05"; unlisted → short address; the visitor's own time zone
test('a small amount is never written as zero',…)          // units 1 → "0,000001 USDC taşındı"
test('a full road lets bridges and large amounts in first',…) // spawn refuses: order in/out, then units, high to low; one waiting over 20 s is dropped
test('the counters count every transaction, with or without a vehicle',…) // 500 events while spawn always refuses → the sum is 500
// e2e/city-live.spec.ts, answers from the recorded fixture
test('a vehicle opens its own transaction in the Terminal',…) // link /arc/tx/<hash>
test('a building tells its name level, count and covered time',…) // verified: source link; contract: "Kontratın adı. Projesi doğrulanmadı."; address: "Bu binanın sahibi bilinmiyor."
test('a new building list never mixes with the old one',…) // the list changes in the second answer → the still covers, the city is rebuilt, every parked vehicle's `to` equals its building's address
test('the latest sentence is there while the 3D code still loads',…)
test('without the 3D view the ten newest transactions are listed live',…) // each with a working Terminal link
test('an outage says so and live returns by itself',…)     // both sentences of the design word for word; "Canlı" is absent during the recording
test('money leaving Arc drives out over the bridge, only arrivals ride the train',…)
test('the keyboard reaches every building and Escape goes back',…)
test('390 px: no sideways scroll, nothing covers the caption',…) // Turkish and English
```

- [ ] **Step 2:** `bun test server/cityWords.test.ts server/cityTraffic.test.ts` ve `npm run e2e -- city-live.spec.ts` → FAIL
- [ ] **Step 3: Yaz.** Kararlar:
  - Araç, binasını adresle bulur; liste değişirse sahne durağan resmin arkasında yeniden kurulur.
  - Giden paranın aracı, Görev 5'te eklenen köprü yolundan çıkar.
  - İlk yanıtta ve gizli sekmeden dönüşte birikmiş olaylar girişe yığılmaz: `warm` ile çizilmeden sürülüp yollara dağıtılır.
  - Sayaçların altında "son 60 saniye" / "last 60 seconds" yazar.
  - Klavye için "Binalar" / "Buildings" düğmesi 21 binayı sıradan düğmeler olarak listeler. Durum yazısı `role="status"`; sürekli değişen büyük yazı ekran okuyucuya kendiliğinden okunmaz.
  - "Projesi adını ekleyebilir" cümlesi taşınmaz.
- [ ] **Step 4:** Aynı komutlar → PASS
- [ ] **Step 5: Commit.** `Drive the city with real transactions`

### Task 9: Paylaşım ve telif

**Files:**
- Create: `src/city/scene/share.ts`, `public/images/carpan-city-card-v1.jpg`
- Modify: `src/city/page.ts`, `src/city/words.ts`, `city.html`
- Test: `server/cityPage.test.ts`, `e2e/city-live.spec.ts`

**Interfaces:**
- Produces: `shareCard(scene:CityScene,building:CityBuilding,counted:Counted|null,language):Promise<Blob>` (1200×630 JPEG).

- [ ] **Step 1: Başarısız testleri yaz**

```ts
test('the share picture is 1200 by 630 and under 300 KB',…)
test('the building card tells the count and its day',…)    // "12.345 işlem, 27 Aralık 2026"; a part of a day → "28 Aralık 2026, 09.06–14.49 UTC"; no count yet → the name alone
test('the page says it is independent and credits every CC BY model',…) // both sentences word for word; each author, source link, licence link and "değiştirildi"/"modified" from SOURCES.json
```

- [ ] **Step 2:** `bun test server/cityPage.test.ts` ve `npm run e2e -- city-live.spec.ts` → FAIL
- [ ] **Step 3:** Kartı ve notları yaz; kartta "Carpan City" ve "carpan.app/city" yazar.
- [ ] **Step 4:** Aynı komutlar → PASS
- [ ] **Step 5: Commit.** `Share a building with its real numbers`

### Task 10: Terminal bağlantısı, açılış sayısı ve yayın belgesi

**Files:**
- Modify: `src/components/terminal/live/NetworkStrip.tsx`, `src/i18n/terminal-en.json`, `server/productUsage.ts`, `src/product-usage-contract.ts`, yönetici kullanım ekranı (`ProductUsage`), `src/pages/LegalPage.tsx`, `docs/release.md`, `README.md`
- Test: `e2e/terminal-live.spec.ts`, `server/productUsage.test.ts`

**Interfaces:**
- Consumes: `cityOpens` (Görev 3). `ProductUsageSummary`'ye `cityOpens:{day:string;opens:number}[]` eklenir.

- [ ] **Step 1: Başarısız testleri yaz**

```ts
test('one plain link leads from the Terminal to the city',…) // <a href="/city">, "Şehir olarak izle" / "Watch as a city", exactly one on the page
test('the usage report lists the daily city openings',…)
```

- [ ] **Step 2:** `bun test server/productUsage.test.ts` ve `npm run e2e -- terminal-live.spec.ts` → FAIL
- [ ] **Step 3:** Yaz. Bağlantı yönlendirici `Link`'i değildir, çünkü uygulama tanımadığı adresi `/`'e gönderir. Gizlilik metnine tek cümle: şehir sayfasının yalnız günlük açılış sayısı tutulur. `docs/release.md`'ye sıra eklenir: önce sürüm, sonra nginx dosyası (`nginx -t`, yeniden yükleme, `/city` ve `/` denetimi). Geri dönüş: önce nginx yedeği, sonra eski sürüm. Bu görev sunucuda hiçbir şey çalıştırmaz.
  README'ye üçüncü taraf model ve resimlerin kaynak notu (`SOURCES.json` bağlantısı) eklenir.
- [ ] **Step 4:** Aynı komutlar → PASS. `npm run e2e:visual`, değişiklikten önce ve sonra ayrı `E2E_SHOTS` klasörlerine alınır; canlı Terminal görüntülerinde yalnız ağ durumu şeridi farklı olmalı.
- [ ] **Step 5: Commit.** `Link the Terminal to the city`

### Task 11: Yük, gerçek cihaz ve son denetim

**Files:**
- Create: `scripts/city-load.ts`
- Test: betiğin kendisi ve bütün takım

- [ ] **Step 1: Yük betiğini yaz.** Geçici klasörde kayıttan çoğaltılmış 24 saatlik bir veritabanı ve yerel sunucu kurar; `127.0.0.1` dışındaki adresi reddeder. Her sahte ziyaretçi, Terminal istekleri dahil, ayrı `X-Forwarded-For` kullanır, yoksa adres başına sınır devreye girer. 30 saniye boyunca saniyede 100 `/arc/city` isteği, yanında saniyede 5 `/arc/transactions`.
- [ ] **Step 2: Çalıştır.** `bun scripts/city-load.ts`. Beklenen: hata 0; özet hazırlama ≤ 7; `/arc/transactions` yanıtlarının %95'lik süresi yüksüz ölçümün en çok 1,5 katı ya da en çok 20 ms fazlası.
- [ ] **Step 3: Bütün denetimler.** `npm run verify` ve `npm run e2e` → PASS; `node scripts/city-open.mjs` hedefte.
- [ ] **Step 4: Gerçek cihaz.** Tümleşik ekran kartı: tarayıcı o karta alınır, 1920×1080'de saniyedeki kare ve kalite kademesi yazılır. Telefon: ürün sahibinin kendi telefonu gerekir. Onay verirse yalnız derlenmiş sayfa ve hazır bir yanıt, ev ağında deneme süresince açılır; onay ya da telefon yoksa "denenmedi" yazılır.
- [ ] **Step 5: Kabul ölçütleri tablosu.** Tasarımdaki 7 ölçütün her biri için kanıtı (test adı ya da ölçüm) ve denenmeyenleri `docs/carpan-city.md`'ye yaz; `scripts/repository-files.mjs`'e ekle.
- [ ] **Step 6: Commit.** `Prove the city under load`

Bundan sonrası ayrı onay ister: GitHub'a gönderme, yayına hazırlama, canlıya alma ve nginx değişikliği.
