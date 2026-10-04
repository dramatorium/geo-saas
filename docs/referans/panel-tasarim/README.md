# Panel tasarım referansı

> **Bu dosya tek doğru kaynak.** Panel ekranlarında bir düzen kararı verirken
> önce buraya bak. Burada yazmayan bir şeyi "uydurma": referansta ne varsa o.
>
> ⚠️ Kullanıcının isteği birebir: *"tüm tasarımlar referanslara sadık kalınarak
> hazırlanmalı"* ve *"renkler değil layout falan diğerleri hepsi"*. Yani
> **düzen, boşluk, hiyerarşi, bileşen anatomisi** kopyalanıyor; **renk paleti
> bizim** kalıyor (panel yeşili `--accent: #2b6a3a`).

## Görseller

| Dosya | Ne gösteriyor |
|---|---|
| `01-cuzdan-detay.png` | Masaüstü · detay sayfası kalıbı (AgentPay "Marketing wallet") |
| `02-sihirbaz.png` | Masaüstü · adımlı kurulum kalıbı ("New agent", adım 5/6) |
| `03-onay-sohbet.png` | Masaüstü · onay detayı + sohbet kalıbı ("AP-2291") |
| `04-mobil-uclu.png` | Mobil · üç ekran (bütçe uygulaması) |
| `05-mobil-uclu-yakin.png` | Aynı üçlünün yakın çekimi |

⚠️ **GÖRSELLER HENÜZ EKLENMEDİ.** Kullanıcının paylaştığı dosyalar macOS'un
geçici klasöründeydi (`TemporaryItems`) ve ekran görüntüsü aracı kapanınca
silindi. Aşağıdaki spesifikasyon o görseller ekrandayken yazıldı ve çalışmanın
dayanağı odur; görseller eklenince bu tablo onları işaret edecek.

---

# A · MASAÜSTÜ KABUK

Üç referans ekranın üçünde de aynı. Değişen yalnız içerik alanı.

## A1 · Sol kenar çubuğu

```
┌──────────────────────┐
│ ▣ AgentPay        ⊟  │  marka + daraltma düğmesi (sağ üst)
│                      │
│ ⊞ Overview           │  grupsuz ilk öğe
│                      │
│ AGENTS               │  grup başlığı: küçük, versal, soluk, harf aralığı açık
│ ⚇ Agents             │
│ ⚉ Agent Network      │
│                      │
│ MONEY                │
│ ▤ Transactions       │
│ ⚌ Approvals      (7) │  sağda sayı rozeti (dolu daire)
│ ▭ Cards and Wallets  │  ← SEÇİLİ: dolgulu kapsül, hafif çerçeve
│ ⛁ Budgets            │
│                      │
│ RULES                │
│ ▧ Policies           │
│ ⛉ Risk               │
│                      │
│ RECORD               │
│ ⊟ Analytics          │
│ ⊡ Audit Log          │
│                      │
│        (boşluk)      │
│                      │
│ ┌──────────────────┐ │
│ │ ⚠ Emergency      │ │  AYRI KUTU: kırmızı çerçeve + kırmızı metin
│ │   controls       │ │  çubuğun geri kalanından görsel olarak kopuk
│ └──────────────────┘ │
│ ⬤ Alex Reyes      ⌄  │  avatar + ad + rol, sağda açılır oku
│   Head of AI Ops     │
└──────────────────────┘
```

**Ölçüler (referanstan oranlayarak):**
- Genişlik ~260px, sabit (içerik kaymaz)
- Öğe yüksekliği ~40px, ikon 18px, ikon-metin arası ~12px
- Grup başlığı ile ilk öğe arası ~8px; gruplar arası ~20px
- Seçili öğe: dolgulu kapsül, köşe ~10px, metin tam beyaz; diğerleri soluk

**Kurallar:**
- Gezinme **gruplu**, grup başlıkları tıklanamaz etiket
- Sayı rozeti yalnız eylem bekleyen öğede (Approvals 7)
- Tehlikeli eylem (Emergency controls) **çubuğun içinde değil, altında ayrı
  kutuda** ve tek kırmızı öğe
- Kullanıcı kartı en altta, çubuğun parçası

## A2 · Üst çubuk

```
┌─────────────────────────────────────────────────────────────┐
│  🔍 Search agents, merchants, transactions      ⌘K   │  ● 18 agents active   🔔 │
└─────────────────────────────────────────────────────────────┘
```

- Arama kutusu **solda ve geniş** (~470px), ortalanmış değil
- İçinde sağa yaslı `⌘K` rozeti
- Çubuk içerik alanının üstünde, kenar çubuğunun sağında başlar

⚠️⚠️ **ÜST ÇUBUĞUN SAĞI HER EKRANDA YOK** (üç referansı yan yana koyunca
çıkan fark):

| Ekran | Üst çubuğun sağı |
|---|---|
| Cüzdan detayı | `● 18 agents active` rozeti **+** bildirim zili |
| Sihirbaz (New agent) | **boş** — yalnız arama |
| Onay detayı (AP-2291) | **boş** — yalnız arama |

Yani sağ taraf **genel durum alanı** ve odaklanılmış bir akışta (sihirbaz,
tek kaydın detayı) kaldırılıyor. Bir işin ortasındayken genel sayaç ve zil
dikkat dağıtıyor. Bizde karşılığı: kurulum sihirbazı ve onay detayında sağ
taraf boş kalmalı.

## A3 · Sayfa başlığı bloğu

```
Cards and Wallets  ›  Marketing Agent  ›  Wallet        ← breadcrumb, soluk
Marketing wallet  ● Active          [🔒 Freeze] [⏱ Statement] [+ Top up]
Virtual card ending 4417 · funded from the AgentPay operating account
```

- Breadcrumb en üstte, `›` ayraçlı, son öğe biraz daha açık
- Başlık **çok büyük ve kalın**, hemen sağında **durum rozeti** (nokta + metin,
  yuvarlak kapsül)
- Aynı satırın **sağ ucunda eylem düğmeleri**: ikonlu, çerçeveli; **sonuncusu
  dolu birincil** (referansta mavi, bizde panel yeşili)
- Altında tek satır açıklama, soluk

⚠️ **BREADCRUMB HER SAYFADA YOK**: cüzdan detayında ve onay detayında var,
sihirbazda YOK. Sihirbazda yerini `Step 5 of 6 · Marketing Agent` alıyor.
Kural: bir hiyerarşinin içindeysen breadcrumb, bir akışın içindeysen adım
göstergesi.

⚠️ **ONAY DETAYINDA SAĞ ÜSTTE `✕` KAPATMA** var (cüzdan detayında yok). O
sayfa bir kayda odaklanmış geçici bir görünüm, yani kapatılıp listeye
dönülebiliyor. Bizde onay/rapor detayı aynı davranmalı.

---

# B · SAYFA KALIBI 1 — DETAY (`01-cuzdan-detay.png`)

İki sütun: **geniş sol içerik + dar sağ sütun** (yaklaşık 2.4 : 1).

## B1 · Üç KPI kartı (satır)

```
┌─────────────────┐ ┌─────────────┐ ┌─────────────┐
│ ▣ AgentPay  ⟨Virtual⟩ │ Reserved for  │ Spent this   │
│                 │ │ holds       │ │ month        │
│ Available       │ │             │ │              │
│ $3,580.00       │ │ $420.00     │ │ $6,420.00    │
│                 │ │             │ │              │
│ MARKETING   EXP │ │ 1 payment   │ │ ⌃8.2% vs     │
│ AGENT  4417 09/29│ │ awaiting... │ │ last month   │
└─────────────────┘ └─────────────┘ └─────────────┘
   RENKLİ VURGU        düz kart        düz kart
```

- **İlk kart farklı**: dolu renkli zemin, kredi kartı gibi (marka + "Virtual"
  rozeti üstte, büyük tutar ortada, altta sahip/numara/son kullanma)
- Diğer ikisi düz koyu kart: küçük soluk etiket → büyük rakam → tek satır alt not
- Alt notta değişim göstergesi: ok + yüzde, renkli (artış kırmızı çünkü harcama)
- Üçü eşit yükseklikte, ilk kart biraz daha geniş

## B2 · Ayar kartı (toggle + parametreler)

```
┌──────────────────────────────────────────────────────┐
│ ⚇  Auto top-up                                 ◉──  │  toggle sağ üstte
│    Keeps the agent working without waiting for a human│
│ ─────────────────────────────────────────────────────│  ince ayırıcı
│ Trigger below    Top-up amount   Cap per month   Last │  4 sütun
│ $500.00          $2,000.00       $4,000.00    21 Sep │  mono rakamlar
└──────────────────────────────────────────────────────┘
```

- Üstte: yuvarlak ikon kutusu + başlık + alt açıklama, **sağda toggle**
- Altında ince ayırıcı, sonra **4 sütunlu parametre satırı**
- Parametre: küçük soluk etiket üstte, **monospace** değer altta
- Son sütun sağa yaslı

## B3 · Tablo kartı

```
┌──────────────────────────────────────────────────────┐
│ Wallet ledger                   [⚙ Type All ⌄] Export›│
│ Every movement in and out of this wallet              │
│ ┌───────────────────────────────────────────────────┐ │
│ │ When      Description      Type    Amount  Balance│ │  başlık satırı: soluk
│ ├───────────────────────────────────────────────────┤ │
│ │ Today     ◍ Meta Ads      ⟨●Payment⟩ -$420  $3,580│ │
│ │ 14:32     TXN-90412 · auto approved               │ │  iki satırlı hücre
│ └───────────────────────────────────────────────────┘ │
│ Showing 5 of 184 movements        Open transactions › │  alt çubuk
└──────────────────────────────────────────────────────┘
```

- Kart başlığı solda (başlık + alt açıklama), **sağda filtre + Export**
- Tablo başlık satırı: soluk, küçük
- **Açıklama hücresi iki satırlı**: marka ikonu + ad (üst), kimlik + durum (alt,
  monospace ve soluk)
- Tür sütunu: **renkli nokta + metin rozeti** (Payment / Hold / Top-up / Refund)
- Tutar ve bakiye **monospace ve sağa yaslı**; artı değerler yeşil
- Altta: solda "5 / 184 gösteriliyor", sağda ileri bağlantısı

### B3-ek · Tablo satırının tam anatomisi

Referanstaki beş satır, beş farklı **tür rozeti** gösteriyor ve renk ayrımı
anlamlı:

| Tür | Rozet rengi | Tutar | Örnek |
|---|---|---|---|
| Payment | yeşil nokta | negatif, nötr | Meta Ads −$420.00 |
| Hold | **sarı/amber nokta** | negatif, nötr | Canva Enterprise −$1,800.00 |
| Top-up | yeşil nokta | **pozitif, yeşil** | Auto top-up +$2,000.00 |
| Refund | yeşil nokta | **pozitif, yeşil** | Adobe +$118.00 |

- "When" sütunu **iki parça**: üstte "Today" / "21 Sep", altında saat
  (`14:32`), ikisi de monospace ve soluk
- Açıklama hücresindeki ikon **marka logosu** (Meta, Canva, Google, Adobe),
  bizim karşılığımız motor/sağlayıcı logosu olur
- Bekleyen işlem satırında alt metin kesiliyor (`held for appro…`) — sütun
  genişliği sabit, metin taşmıyor

## B4 · Sağ sütun

Üç kart, alt alta:

1. **Etiket-değer listesi** ("Card details"): her satır `etiket .......... değer`,
   değer sağa yaslı. Gizli alanlarda kopyala/göz ikonu.
2. **Toggle listesi** ("Controls"): her satır başlık + alt açıklama + sağda
   toggle. Satırlar arası ayırıcı yok, boşlukla ayrılıyor.
3. **Kaynak kartı** ("Funding source"): logo + ad + doğrulama rozeti, altında
   etiket-değer satırları, en altta **tam genişlik çerçeveli düğme**.

### B4-ek · Gizli alan ve eylem ikonları

- `Number` satırında değer maskeli (`···· ···· ···· 4417`) ve sağında
  **kopyala ikonu**
- `Security code` satırında değer gizli (`···`) ve sağında **göz ikonu**
- Bu iki ikon yalnız o satırlarda; diğer satırlar düz etiket-değer
- "Controls" kartında **üçüncü toggle KAPALI** (gri) ve alt açıklaması neden
  kapalı olduğunu söylüyor: *"Off. The policy window already limits hours"* —
  yani kapalı durum da gerekçeli yazılıyor

---

# C · SAYFA KALIBI 2 — SİHİRBAZ (`02-sihirbaz.png`)

Üç sütun: **adım listesi · içerik · önizleme**.

```
┌─────────────┐ ┌────────────────────────┐ ┌──────────┐
│ SETUP       │ │ Choose where it can    │ │ Preview  │
│             │ │ spend                  │ │          │
│ ✓ Purpose   │ │ Approved merchants...  │ │ Where... │
│ │ Marketing │ │                        │ │          │
│ ✓ Connect   │ │ [🔍 Search] [Category⌄]│ │ Runs...  │
│ │ SDK·Python│ │                        │ │ ◍ G in C │
│ ✓ Wallet    │ │ ☑ ◍ Meta Ads  Approved │ │          │
│ │ New·USD   │ │ ☑ G Google Ads Approved│ │ Asks...  │
│ ✓ Spending  │ │ ☐ ◭ Adobe  Asks each   │ │          │
│ │ $1k·$3k   │ │                        │ │ Never... │
│ ⑤ Merchants │ │ ───────────────────────│ │ ✕ Travel │
│ │ Who it may│ │ Ask before paying  ◉── │ │ ✕ Cash   │
│ ⑥ Approval  │ │ Blocked categories  🔒 │ │          │
└─────────────┘ └────────────────────────┘ └──────────┘
```

- **Başlık bloğu sade**: "New agent" + "Step 5 of 6 · Marketing Agent"
  (breadcrumb ve eylem düğmesi YOK)
- Adım listesi: `SETUP` grup başlığı; her adım **daire + başlık + alt değer**
- Tamamlanan: **dolu daire + ✓**; aktif: **numaralı daire**; bekleyen: soluk
- Daireler **dikey çizgiyle bağlı**
- Orta sütun: büyük başlık + iki satır açıklama → arama + kategori filtresi →
  **onay kutulu liste** (kutu + logo + ad/alt satır + sağda durum metni)
- Liste altında ayırıcı, sonra **toggle satırları**; kilitli olanda toggle
  yerine **kilit ikonu**
- Sağda önizleme paneli, ekran kenarından taşıyor (kaydırılabilir), üstünde
  yuvarlak **›** düğmesi

---

# B2 · SAYFA KALIBI 4 — ONAY LİSTESİ (`gorseller/02-onay-listesi.png`)

⚠️⚠️ **BU REFERANS İLK BEŞLİDE YOKTU** (10-04 akşamı geldi). Listeyi ve detayı
YAN YANA gösteriyor; D kalıbı (onay + sohbet) o detayın tam ekran hâli.

```
Approvals
Seven payments are waiting on a human. $13,240 is held and nothing has been charged.

┌──────────────────────────┐  ┌────────────────────────────────────┐
│ ⟨Pending 7⟩ Approved 12  │  │ ⬤ $1,800.00  Canva Enterprise      │
│             Rejected 3   │  │   AP-2291 · Marketing Agent · 42dk │
├──────────────────────────┤  │ ┌────────┐┌────────┐┌────────┐     │
│ aws Amazon Web  $1,840.00│  │ │Ceiling ││REQUEST ││Budget  │     │
│     Procurement    16 min│  │ │$1,000  ││$1,800  ││$3,580  │     │
│     ⟨●Low⟩ ⟨Over ceiling⟩│  │ └────────┘└─ sarı ─┘└────────┘     │
│ ──────────────────────── │  ├────────────────────────────────────┤
│ 🅷 HubSpot      $2,400.00│  │ Why this needs you                 │
│     Sales Agent    22 min│  │ Two conditions of Marketing Spend v3│
│     ⟨●Medium⟩ ⟨Over ceil⟩│  │ ✕ Amount is over the $1,000 ceiling │
│ ╔══════════════════════╗ │  │ ✕ Canva has never been paid        │
│ ║ Canva Ent.  $1,800.00║ │  │ ✓ Software is an allowed category   │
│ ║ Marketing Ag.  42 min║ │  ├────────────────────────────────────┤
│ ║ ⟨●Medium⟩ ⟨New vendor⟩║ │  │ ✨ AgentPay recommends              │
│ ╚══════════════════════╝ │  │    Approve once, keep the policy    │
│ ...                      │  │    <bir paragraf gerekçe>           │
└──────────────────────────┘  │ ✕ Reject  ⟨Ask the agent⟩ ⟨Approve⟩│
                              └────────────────────────────────────┘
```

**Kurallar:**
- **Başlık altındaki cümle SAYIYI ve PARAYI birlikte söylüyor** ve en önemlisi
  ne OLMADIĞINI da söylüyor: *"$13,240 is held and nothing has been charged."*
  Bekleyen bir onayın parası tutuluyor ama çekilmiyor; kullanıcı bunu başlıkta
  öğreniyor, kayda girmeden.
- Sekmeler **sayıyı etikete gömüyor**: `Pending 7` · `Approved 12` · `Rejected 3`
- Liste satırı dört parça: logo + ad (sol üst) · **tutar (sağ üst)** · ajan adı
  ikonla (sol alt) · **bekleme süresi (sağ alt)**
- Altında **iki rozet**: risk (`●Low` yeşil / `●Medium` sarı / `●High` kırmızı)
  ve **sebep** (`Over ceiling` · `New vendor` · `Blocked`). Risk renkli, sebep
  nötr; ikisi farklı soruları cevaplıyor (ne kadar riskli ≠ neden sorduk).
- **Seçili satır çerçeveli**, dolgulu değil
- Sağ üstte **üç ölçü kutusu** ve ortadaki (talep edilen tutar) **sarı
  çerçeveli**: karşılaştırmanın öznesi o
- "Why this needs you" kartı: politika adı + **koşul satırları**, geçmeyen ✕
  kırmızı, geçen ✓ yeşil. Yani ret gerekçesi madde madde ve geçenler de yazılı.
- Tavsiye kartı: ikon + başlık + **tek satır hüküm** + altında paragraf gerekçe
- Eylem satırı: **Reject sade metin**, "Ask the agent" çerçeveli, "Approve and
  update policy" dolu. Üçü de farklı ağırlıkta.

✅ **UYGULANDI (10-04): İÇERİK TASLAĞI ONAYI.** Taslaklar sekmesi beş sütunlu
bir tablodan bu kalıba geçti. Karşılıklar: tutar → kredi maliyeti,
ajan → hangi iş ürettiği, risk rozeti → ölçülen öncelik, sebep rozeti → neden
onay istiyor, "Why this needs you" → taslağın hangi açığı kapattığı.
**Alınanlar:** başlık cümlesi (ne olduğu + ne olmadığı), sayıyı etiketine gömen
durum çipleri, iki satırlı kayıt (ad + maliyet / hedef sorgu + tarih / rozet).
**Alınmayanlar ve sebepleri:** ikinci rozet YAZILMADI, çünkü referansta iki
rozet iki ayrı soruyu cevaplıyor (ne kadar riskli / neden soruldu) ve bizde
taslağın yalnız DURUMU var, risk ölçümü yok; ikinci bir rozet bilgi değil
gürültü olurdu. Seçili satır + detay paneli de yok (tek ekran kaldı), "Ask the
agent" ve tavsiye kartının karşılığı yok (bölüm G).

---

# E2 · MOBİL FORMLAR (`gorseller/05-mobil-formlar.png`)

⚠️⚠️ **BU REFERANS DA İLK BEŞLİDE YOKTU.** Mobil veri GİRİŞİ kalıplarını
gösteriyor; ilk mobil görsel yalnız okuma ekranlarıydı.

**Tutar giriş ekranı:**
- En üstte **Cancel · büyük tutar · Transfer**: iptal solda sade metin, eylem
  sağda dolu hap, tutar ortada ve EKRANIN EN BÜYÜK öğesi
- Altında **etiket → değer → `›`** satırları (Inflow / Outflow / Account to /
  Account / Date / Cleared), değer sağa yaslı ve soluk
- En altta **sayı tuş takımı**, sağ sütunda `−` `+` `=` ve **done** dolu hap
- Giriş/çıkış seçimi yeşil hapla (`Inflow`) işaretleniyor: yön rengi taşıyor

**Tekrar (yineleme) ekranı:**
- Üstte başlık + **toggle**: kapalıyken altındaki her şey anlamsız
- **Tekerlek seçiciler** yan yana: sıra (1st/2nd/3rd) ve birim (Day/Week/
  Month/Year); seçili olan koyu ve büyük, komşular soluk ve küçük
- Altında **takvim ızgarası**, seçili gün dolu daire
- En altta "End date → Never ›" ve açıklama: *"Repeat will be finished: Never"*

**İşlem listesi ekranı:**
- Üstte **arama + filtre çipleri** (`Income` · `Uncleared` · `Scheduled`),
  seçili olan dolu
- Tarih başlığı, altında satırlar

⚠️ **BİZDEKİ KARŞILIĞI:** tutar giriş ekranının karşılığı yok (panelde para
girilen bir yer yok), ama **etiket → değer → `›` satırı** ve **filtre çipleri**
doğrudan kullanılabilir: Ayarlar ekranı bugün alt alta form alanları, Rapor ve
İçerik ekranlarında filtre yok.

---

# D · SAYFA KALIBI 3 — ONAY + SOHBET (`03-onay-sohbet.png`)

```
Approvals  ›  AP-2291
◍  $1,800.00  Canva Enterprise   ⟨● Needs approval⟩              ✕
   AP-2291 · Marketing Agent · waiting 42 minutes
┌────────────────────────────────────────┐ ┌─────────────┐
│ Ask the agent      ⟨● Transcript saved⟩│ │ Request     │
│ The agent answers from its own task... │ │ Merchant    │
│ ──────────────────────────────────────│ │ Category    │
│      ⟨Marketing Agent raised at 13:52⟩ │ │ Amount      │
│                                        │ └─────────────┘
│ ⚇ Marketing Agent 13:52                │ ┌─────────────┐
│   ┌──────────────────────────────────┐ │ │ What failed │
│   │ I need Canva Enterprise to...    │ │ │ ✕ Over cap  │
│   └──────────────────────────────────┘ │ │ ✕ Never paid│
│                                        │ └─────────────┘
│              14:28  Alex Reyes  ⬤      │ ┌─────────────┐
│   ┌──────────────────────────────────┐ │ │ Past        │
│   │ Why not use the Adobe licence?   │ │ │ ◭ Adobe     │
│   └──────────────────────────────────┘ │ │ in LinkedIn │
│                                        │ └─────────────┘
│ ⚇ Marketing Agent 14:29                │
│   ┌──────────────────────────────────┐ │
│   │ Adobe covers design but not...   │ │
│   │ ┌────────┐┌────────┐┌─────────┐  │ │  mesaj içinde 3 mini kart
│   │ │Expected││Estimated││Alternative│ │ │
│   │ │34 camp.││$1,800/mo││Adobe $2.3k│ │ │
│   │ └────────┘└────────┘└─────────┘  │ │
│   │ 🔗 Sources: brief CB-114, ...    │ │  kaynak satırı
│   └──────────────────────────────────┘ │
└────────────────────────────────────────┘
```

- Başlık satırı: **marka logosu (yuvarlak) + büyük tutar + marka adı + durum
  rozeti**, sağ üstte kapatma ✕
- Alt satır: kimlik · ajan · bekleme süresi
- Sohbet kartı: başlık + açıklama, **sağda durum rozeti**
- Ortada **ortalanmış sistem etiketi** (kapsül, monospace)
- **Ajan mesajı solda** (avatar + ad + saat, altında gri balon)
- **İnsan mesajı sağda** (saat + ad + avatar üstte, altında **mavi/vurgulu
  balon**)
- Ajan balonu içinde **üç mini kart** (etiket + değer) ve altında **kaynak
  satırı** (🔗 + kaynak adları)
- Sağ sütun: üç ayrı kart (Request / What failed / Past decisions)
- "What failed" satırları **✕ ikonlu kırmızı**

### D-ek · Sağ sütunun üç kartı

1. **Request** — etiket listesi: Merchant, Category, Amount, Billing,
   Requested by
2. **What failed** — üstte politika adı (`Marketing Spend v3`), altında
   **✕ ikonlu kırmızı satırlar** (`Over the $1,000 ce…`, `Merchant never pa…`),
   sonra Risk ve Confidence satırları
3. **Past decisions** — "Similar requests by this a…" alt başlığı, altında
   **logolu satırlar**: Adobe $1,440 · LinkedIn $980 · Notion $3,200

⚠️ Sağ sütun kartları **ekranın sağ kenarından taşıyor** (metinler kesik):
referans dar bir görüntü alanında çekilmiş. Bizim uygulamamızda sütun tam
genişlikte durmalı, kesilmemeli.

---

# E · MOBİL (`04-mobil-uclu.png`, `05-mobil-uclu-yakin.png`)

## E1 · Üst blok

```
⬤ My Budget            ⟨ ‹ Aug 2023 › ⟩
  Current budget
```
- Solda avatar + iki satır (başlık + alt etiket)
- Sağda **dönem seçici**: kapsül içinde `‹ metin ›`

⚠️⚠️ **E1 + E2 BİR BÜTÜN, İKİ AYRI PARÇA DEĞİL (10-04 akşamı düzeltmesi).**
İlk okumada E2 "renkli KART" sanıldı ve skor kartı yeşile boyandı; sonuç beyaz
bir üst çubuğun altında, gri zeminde, iki yanı paylı bir yeşil kutuydu.
Kullanıcı bunu **"mobil hiç benzemiyor"** diye bildirdi ve haklıydı: referansta
renkli alan bir kart DEĞİL, **sayfanın başı**. Ekranın en üstünden (durum
çubuğunun altından) başlıyor, iki yanda pay yok, kimlik satırı ve büyük sayı
onun İÇİNDE, kart şeridi de alt kenarına biniyor. Bizde üst çubuk da bloğun
parçası oldu (aynı düz renk, çerçevesiz); çubuk silinmedi çünkü zil, tema ve
kullanıcı menüsü telefonda yalnız orada.

## E2 · Renkli vurgu kartı (tam genişlik)

```
┌────────────────────────────────┐
│ $450                   ⬤⬤⬤+   │  dolu renk, sağda katılımcı avatarları
│ Funds available to budget      │
└────────────────────────────────┘
```

## E3 · Yatay kayan kart şeridi

```
 ┌──────┐┌──────┐┌──────┐
 │ se   ││Saving││Debts │   ← kartlar ekrandan taşıyor, yandakinin kenarı görünür
 │ 70   ││$565  ││$597  │
 │ Jul22││+10%  ││-0,2% │
 └──────┘└──────┘└──────┘
```
- Kartlar **vurgu kartının üstüne biniyor** (negatif üst pay)
- Yandaki kartın kenarı görünerek kaydırılabilirliği söylüyor
- Altında **nokta göstergesi** (● ○ ○)

## E3-ek · Bildirim / onay şeridi

```
┌────────────────────────────────────────┐
│ 🥕 Groceries          $50   ⟨✕⟩  ⟨✓⟩  │  açık pembe zemin
│    Groceries by Steve B.  Cash         │  ✕ kırmızı daire, ✓ mor daire
└────────────────────────────────────────┘
```
- Yatay kayan şeridin hemen altında, **tek satırlık eylem kartı**
- Solda ikon + iki satır (başlık + kim)
- Sağda tutar/tür + **iki yuvarlak düğme**: reddet (kırmızı) ve onayla (vurgu)
- Zemin rengi içeriğe göre açık ton

✅ **UYGULANDI (10-04):** Genel Bakış'ta, ölçü kartlarının üstünde. En eski
onay bekleyen taslağı gösteriyor, tek dokunuşla onaylanıyor.
⚠️⚠️ **REDDETME YARISI YAPILMADI.** Taslağı reddeden bir uç YOK: `ARCHIVED`
durumunu yalnız yeni bir üretim turu içeriden yazıyor
(`services/content/contentDrafts.js`). Kırmızı bir ✕ ya ölü bir düğme olurdu
ya da sunucuya yeni uç yazmayı gerektirirdi; ikincisi bir ÜRÜN kararı
(reddetmek siler mi, arşivler mi, krediyi iade eder mi) ve sorulmadı. Şeridin
sağında onay düğmesi ve listeye giden bağlantı var. Bir nöbetçi, uç yazılırsa
bu kaydın güncellenmesini hatırlatıyor.

## E3-ek2 · Katılımcı avatarları

Renkli vurgu kartının sağ üstünde **üst üste binen yuvarlak avatarlar** ve
sonuncusu `+` (kişi ekle). Bizde çalışma alanı kullanıcıları karşılığı.

## E4 · Kart içi liste

```
┌────────────────────────────────┐
│ Latest transactions  Show all ›│
│ ◍ Fruits & Vegetables   -$100  │
│   Groceries            Account │
│ ◍ From Bank to Cash      $700  │
│   Transfer                     │
└────────────────────────────────┘
```
- Başlık satırında sağda "Show all ›"
- Satır: yuvarlak ikon + iki satır metin (sol) + iki satır değer (sağ)

## E5 · Segmented control

```
┌─────────────────────────────┐
│ ⟨ Categories ⟩   Nature     │  seçili olan dolgulu hap, kapsül içinde
└─────────────────────────────┘
```

## E5-ek · Grafik kartları

**Çizgi grafik** (`Daily spending overview`):
- Başlık + alt satırda **kırılım yolu**: `Trend of Spending › Feb 13`
- Özet satırı: `$89 spent in 31 transaction` + sağında **değişim rozeti**
  (`−$3 | 3.4% ↗`, yeşil, açık zeminli kapsül)
- Altında karşılaştırma satırı, soluk: `$91 spent in 20 transaction in Nov 13`
- Grafik: **gradyan çizgi** (mor → mavi), arkada soluk dikey çubuklar,
  tepe noktasında işaretli daire
- X ekseni: 4 etiket, **seçili olan dolgulu kapsül içinde** (`Feb 15`)

**Donut grafik** (`Spending trends`):
- Segmentler **ayrık** (aralarında boşluk), uçları yuvarlatılmış
- Her segmentin **üstünde yüzde etiketi** (3% … 20%)
- **Ortada toplam** (`$2 570`), büyük ve kalın
- Altında `All categories` soluk etiketi, sonra liste

## E6 · İlerleme çubuklu liste

```
20% Groceries                ↗
████████████░░░░░░░░░░░░░░░░░
Spent $583 of $610
```
- Üstte yüzde + ad, sağda trend ikonu
- Altında **kalın ilerleme çubuğu** (kategori rengiyle)
- Altında "harcanan / toplam"

## E6-ek · Mobil ile masaüstü arasındaki üç fark

Referanslar iki ayrı ürün ama **bilinçli olarak farklı** davranıyorlar; bizde
de aynı ayrım korunmalı:

| | Masaüstü | Mobil |
|---|---|---|
| Kart kenarı | ince **çerçeve**, gölge yok | **gölge**, çerçeve yok |
| İlerleme çubuğu | ince | **kalın** (~8px), yuvarlak uçlu |
| Sayı vurgusu | tek renk | **anlamlı renk**: `$89` sarı (tutar), `31` mor (adet) |

⚠️ Mobilde liste satırının sonunda **küçük sarı nokta** var (`−$100 ●`): hesap
türü göstergesi. Tutarın yanında, metin değil işaret.

## E7 · Alt tab bar + FAB

```
┌────────────────────────────────┐
│  ⌁      ⛁    ⟨＋⟩   ▤      ▭   │
│Activity Budget      Trans. Acc.│
└────────────────────────────────┘
```
- **4 sekme + ortada yuvarlak FAB** (koyu dolu daire, çubuğun üstüne taşıyor)
- Seçili sekme ikonu dolu ve renkli, etiketi koyu; diğerleri soluk
- Sekme ikonunda bildirim noktası olabilir

---

# F · ORTAK KURALLAR

1. **Kart**: koyu zemin, ince çerçeve, köşe ~14-18px, iç dolgu ~20-24px
2. **Rozet**: yuvarlak kapsül, **önünde renkli nokta**, küçük punto
3. **Rakamlar monospace** (tutar, kimlik, tarih-saat); başlık ve açıklama normal
4. **Etiket-değer**: etiket küçük + soluk, değer normal + açık, değer sağa yaslı
5. **Kart başlığı iki katmanlı**: başlık (açık) + alt açıklama (soluk, küçük)
6. **Birincil düğme tek**: bir ekranda yalnız bir dolu düğme, gerisi çerçeveli
7. **Tehlikeli eylem ayrı**: kırmızı ve diğerlerinden görsel olarak kopuk
8. **Boş durum**: referanslarda yok; bizim kuralımız geçerli (sebebini yaz,
   sahte veri gösterme)
9. **Kapalı/olumsuz durum gerekçeli**: referansta kapalı toggle'ın altında
   *neden* kapalı olduğu yazıyor ("Off. The policy window already limits
   hours"). Boş bir "Kapalı" yazmak yetmiyor.
10. **Kesilen metin taşmıyor**: uzun alt metinler `…` ile kırpılıyor, satır
    yüksekliği sabit kalıyor (tablo ve liste satırlarında)
11. **Mobilde renkli vurgu alanı dekorlu**: düz renk değil, soluk organik
    desen taşıyor; bizde karşılığı mevcut landing dokusundan gelebilir

---

# E5-ek · GRAFİK ANATOMİLERİ: NE ALINDI, NE ALINMADI (10-04)

| Referans parçası | Durum |
|---|---|
| Değişim rozeti (`−$3 \| 3.4% ↗`, açık zeminli kapsül) | **zaten vardı** (`.delta.up/.down`) |
| Büyük sayının altında soluk kıyas satırı | **yapıldı** (`#actKiyas`) |
| Başlıkta kırılım yolu (`Trend of Spending › Feb 13`) | **yapıldı (10-05)** |
| X ekseninde seçili etiket dolgulu kapsülde | **yapıldı (10-05)** |
| Çizginin arkasında soluk dikey çubuklar | **yapılmayacak** |
| Donut: ayrık segmentler, üstünde yüzde, ortada toplam | **yapılmayacak** |

**Gerekçeler, ikisi veriyle ilgili:**

- **Kırılım yolu ve seçili X etiketi YAPILDI (10-05)** ve bu satır o güne
  kadar YANLIŞ BİR ÖN KABUL taşıyordu: "bizim grafikte üzerine gelince çıkan
  bir ipucu var" deniyordu, oysa **hiç yoktu**. Markup'ta vuruş dikdörtgeni
  (`#chartHit`, `cursor:crosshair`), kesik çizgi (`#chartCross`), işaret
  noktası (`#chartHot`) ve ipucu kutusu (`#chartTip`) duruyordu ama hiçbirini
  bağlayan tek satır kod yoktu: kullanıcı artı imleci görüp tıklıyor, hiçbir
  şey olmuyordu. Önce etkileşim kuruldu (`grafigiKur` / `grafikSecimiYaz` /
  `grafikEkseniYaz`, `panel/06-veri.js`), sonra referansın iki maddesi onun
  üstüne oturdu.
  - **Seçim kartın TAMAMINI değiştiriyor:** büyük sayı, değişim rozeti ve kıyas
    satırı seçili haftaya göre yeniden yazılıyor. Yalnız bir ipucu gösterilse
    başlıktaki yol bir şey anlatmayan süs olurdu.
  - **Rozetin anlamı korundu:** "seçili hafta eksi İLK hafta". Seçim gelince
    "bir önceki haftaya göre"ye çevirmek, aynı rozetin iki farklı şey söylemesi
    olurdu.
  - **İlk nokta seçiliyken kıyas gizleniyor:** "0 hafta önce %31 ölçülmüştü"
    bilgi taşımaz.
  - **Etiketler sunucudan** (`timeline.weeks[].label`); etiketi olmayan hafta
    için etiket üretilmiyor.
  - **X etiketleri HTML, SVG değil:** svg `preserveAspectRatio="none"` ile
    çiziliyor ve metin yatayda esnerdi.
  - Fare (hover önizler, tık kilitler), dokunma ve **klavye** (ok tuşları,
    Home/End, Escape) üçü de çalışıyor; vuruş dikdörtgeni `role="slider"`.
- **Arkadaki soluk çubuklar** referansta İKİNCİ BİR SERİ (işlem sayısı).
  Bizde o seri yok; sırf doku olsun diye çubuk çizmek, veri taşımayan bir
  grafik öğesi koymak olurdu.
- ⚠️⚠️ **DONUT BİZİM VERİYE YALAN SÖYLER.** Referansın donutu BİLEŞİM
  gösteriyor: harcama kategorileri toplamı %100. Bizim en yakın yüzeyimiz
  motor/rakip payı (`#visMotorSov`, `#compSov`, `#sovBody`) ve orada her
  satır 0-100 arası BAĞIMSIZ bir skor; toplamları 100 etmiyor. Donut çizmek
  "bunlar bir bütünün parçaları" demektir ve değiller. Çubuk listesi hem
  doğru hem de kıyas için daha okunur. Bu, görünüşü referansa benzetmek için
  veriyi yanlış anlatmanın örneği; yapılmıyor.

---

# F3 · UYGULAMA DURUMU (10-04)

| Referans bölümü | Durum |
|---|---|
| A1 · Sol kenar çubuğu | **yapıldı** (marka, daraltma düğmesi, gruplu gezinme, güvenlik kutusu, kullanıcı kartı) |
| A1 · Sayı rozeti (`Approvals 7`) | **yapıldı ama YERİ FARKLI**: referans rozeti bir gezinme öğesine koyuyor, bizde "seni bekleyen iş" sayısı bir ekranda değil bildirim listesinde; rozet zilde |
| A2 · Üst çubuk + arama + ⌘K | **yapıldı** (komut paleti gerçek, 12 bölüm + siteler) |
| A2 · Sağ tarafın ekrana göre değişmesi | **kendiliğinden tutuyor**: sihirbaz ayrı adreste, bu kabuğu kullanmıyor |
| A3 · Sayfa başlığı (breadcrumb + büyük başlık + rozet + düğmeler) | **yapıldı** · yol gezinmeden türetiliyor, rozet ölçüm tazeliği |
| B · Detay sayfası düzeni (vurgu kartı, ayar kartı, defter tablosu, sağ sütun) | **yapıldı** · Faturalandırma ekranındaki kredi cüzdanı; alanlar sunucuda zaten vardı |
| C · Sihirbaz düzeni | **yapıldı** (dikey adım rayı + alt değerler); **önizleme sütunu yapılmadı**, karşılığı yok |
| D · Onay + sohbet düzeni | **yapılmayacak**: bizde ajanla pazarlık edilen bir onay yok (bölüm G) |
| E · Mobil kalıpları | **E1 + E2 + E3 + E3-ek + E4 + E6 + E7 yapıldı** (10-04/05 mobil içerik turu, `MOBIL-ICERIK-PLANI.md`); **E5 (segmented) gerekçeli yapılmadı** (telefonda `.seg` hiç çizilmiyor, dönem çipe + alt sayfaya taşındı); **E5-ek yapıldı** (kıyas satırı + nokta seçimi + kırılım yolu + dolgulu X kapsülü), donut bilerek yapılmadı |

**REFERANSTA OLMAYAN, KULLANICININ İSTEDİĞİ (10-04):** ekran içindeki alt sekme
şeridi (`.subnav`) kenar çubuğuna, bulunduğu bölümün ALTINA taşındı. Dört
bölümün alt başlığı var: AI Görünürlük (8), SEO (3), İçerik (3), Studio (4).
Akordiyon: yalnız açık bölümünki görünür, çünkü 8 + 18 = 26 satır çubuğa
sığmıyor ve dip bloğunu dışarı itiyor. Şerit masaüstünde gizleniyor (aynı
sekmeler iki yerde olmasın), 1176px altında geri geliyor, çünkü orada çubuk
gizli ve şerit tek alt sekme yüzeyi.

Kabuk turunda ortaya çıkan ve referansta yazılı OLMAYAN üç kural (ölçümle
bulundu, bizim ürüne özgü):

1. **Kullanıcı kartı tek düğüm, iki yuva.** Çubuk dar ekranda gizli ve
   telefonda çekmece de gizli; kart çubukta kalsaydı çıkış dâhil hesap
   ekranlarına hiçbir yol kalmıyordu.
2. **Durum rozeti masaüstüne özel.** 700px'te üst çubuk 889px ediyordu.
3. **Telefon başlığında arama yok** — referansın mobil ekranlarıyla aynı
   karar, ayrıca ölçülmüş bir taşma sebebi.
3b. **FAB çubuğun ORTASINDA değil, ÜSTÜNDE sağ köşede.** Referansın alt
   çubuğunda dört öğe var ve FAB ortaya sığıyor; bizimkinde sekiz bölüm
   kayıyor (08-29 kullanıcı kararı) ve ortaya düğme koymak iki bölümü örterdi.
   FAB kendi mantığı taşımıyor, hero'daki "Yeni Tarama" düğmesine tıklamayı
   iletiyor: tek bağlı kontrol, tek durum sahibi.
4. **Başlık rozeti referanstakinden farklı şey söylüyor.** Referansta
   "● Active" bir ürün durumu; bizim karşılığımız seçili sitenin ÖLÇÜM
   TAZELİĞİ ("5 saat önce ölçüldü" / "3 gün önce ölçüldü" / "Henüz
   ölçülmedi"), çünkü panelin söyleyebileceği tek dürüst durum bu. Veri
   gelmediyse rozet hiç çizilmiyor.
5. **Kırıntı yolu üç parça ve kaynağı gezinme:** site adı › bölüm › alt
   başlık. Markup'a yazılmıyor; bölüm ve alt başlık adları kenar çubuğundan
   okunuyor, yani adların tek kaynağı var.
6. **Daraltılmış çubuk referansta YOK.** Referans yalnız daraltma DÜĞMESİNİ
   gösteriyor, basılmış hâlini göstermiyor; daralmış görünüm bizim kararımız:
   72px, yalnız ikonlar, grup başlıkları ince ayraca iniyor, etiketler
   erişilebilirlik ağacında kalıyor.

**ÖLÇÜM (10-04 akşamı · GERÇEK, tahmin değil).** Görseller artık
`gorseller/` altında ve `01-cuzdan-detay.png` (2000×1418) piksel piksel
tarandı: dış zemin rengiyle uygulama penceresinin kenarları, renk sıçramaları
ile sütun kenarları, ikon sütunu taranarak nav ritmi.

Referans penceresi **x 20..1999, yani 1980px geniş** ve ölçüler 1x (2x export
değil: 2x olsaydı nav kapsülü 17px çıkardı).

| | Referans (ölçüldü) | Oran | Bizde (1512px'te) | Oran |
|---|---|---|---|---|
| Kenar çubuğu | **340** | 17,2% | 252 | 16,7% |
| Üst çubuk yüksekliği | **84** | — | **84** ✓ | — |
| Arama kutusu | **469** | 23,7% | **470** ✓ | 31,1% |
| Seçili nav kapsülü | **34** | — | 44 | — |
| Nav satır aralığı (grup içi) | **52** | — | **52** ✓ | — |
| İçerik : sağ sütun | 1087 : 467 | **2,33 : 1** | ekran başına değişiyor | — |
| Sütunlar arası boşluk | 23 | — | 24 | — |

**Ölçüm sonrası düzeltilenler:** üst çubuk 77 → **84** (tahmin 64 CSS idi,
70 oldu) · nav satır aralığı 46 → **52** (aralık 2 → 7).

**Ölçümden sonra da duran sapmalar, üçü de gerekçeli:**
- **Kenar çubuğu 252, referansta 340.** ORAN neredeyse aynı (16,7% ↔ 17,2%);
  mutlak değeri 340'a çekmek 1512px'lik bir ekranda çubuğu %22,5'e çıkarır,
  yani referansın KENDİ oranından daha şişman olur. Oran korunuyor.
- **Arama 470, referansta 469** — mutlak olarak birebir. Oranın farklı
  görünmesinin sebebi referans tuvalinin 1980px olması.
- **Seçili kapsül 44, referansta 34.** `--tap` (44px dokunma hedefi) panelin
  kendi kuralı ve 34 onun altında. Satır aralığı artık aynı olduğu için RİTİM
  örtüşüyor: referansta kapsül dar/aralık bol, bizde kapsül dolu/aralık dar.

---

# F2 · ÜÇÜNCÜ TURDA ÇIKAN İNCE DETAYLAR

Bunlar ilk iki turda gözden kaçtı; uygulamada atlanırsa referansa benzemeyen
bir sonuç çıkar:

1. **Vurgu kartı gradyanlı**, düz renk değil: sol üstten sağ alta açılan bir
   geçiş. Üzerindeki `Virtual` rozeti **şeffaf zeminli, beyaz çerçeveli**
   (dolu değil).
2. **Vurgu kartının alt bloğu iki satır × iki sütun**: solda `MARKETING AGENT`
   / `4417`, sağda `EXP` / `09/29`. Etiketler küçük versal, değerler monospace.
3. **Sihirbaz adımlarındaki çizgi tamamlananlar arasında renkli**, bekleyenler
   arasında soluk. Yani çizgi de ilerlemeyi gösteriyor.
4. **Sihirbazın önizleme paneli ekrandan taşıyor** ve üstünde yuvarlak `›`
   düğmesi var: panel kaydırılarak açılıyor. Dar ekranda gizlenip bu düğmeyle
   çağrılan bir yüzey.
5. **Onay başlığındaki marka logosu büyük ve yuvarlak** (~56px), diğer
   sayfalardaki satır içi logolardan belirgin biçimde iri.
6. **Sohbette sistem olayı ortada**: ne solda ne sağda; ortalanmış, monospace,
   koyu kapsül. Mesajlardan görsel olarak ayrı bir katman.
7. **Mobil yatay şerit, renkli vurgu alanının ALT KENARINA biniyor** (negatif
   üst pay). Kartlar alanın içinde değil, sınırın üstünde duruyor.

---

# G · REFERANSTA OLUP BİZDE KARŞILIĞI OLMAYANLAR

Bunları **uydurmadan** önce karşılığını bulmak gerekiyor:

| Referans | Bizdeki karşılığı |
|---|---|
| Agents / Agent Network | yok — bizde "site" kavramı var |
| Approvals (7) rozeti | komuta ekranındaki onay kuyruğu (parkta) |
| Cards and Wallets | yok — bizde kredi cüzdanı |
| Budgets | yok — kredi bakiyesi |
| Policies / Risk | yok |
| Merchants listesi | motor listesi ya da rakip listesi |
| Katılımcı avatarları | çalışma alanı kullanıcıları |

⚠️ Kenar çubuğu gruplaması referanstan KOPYALANAMAZ (ürün farklı); gruplama
kararı kullanıcıya soruldu ve onun cevabıyla kesinleşecek.
