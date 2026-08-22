# GÜVENİLİRLİK PROGRAMI — DURUM TABLOSU

> Kullanıcının 2026-08-21'de verdiği 18 maddelik liste. **Yaşayan belge:** bir madde
> ilerledikçe burası güncellenir. Ayrıntılı gerekçeler `brain/CONTEXT.md` içindeki
> 2026-08-21 (3), (4), (5) girdilerinde.
>
> Kararlaştırılan yön: **off-site = Cloudflare R2 · Postgres = yönetilen PG'ye taşınacak.**

## Özet

| Durum | Maddeler |
|---|---|
| Bitti | **4** (idempotency), **5** (ölçüm protokolü), **6** (güvenlik süreci), **7** (kiracı izolasyonu), **8** (DB gözlemi), **9** (kapasite), **10** (backpressure), **11** (kiracı adaleti), **13** (migration), **14** (SLO), **15** (error budget), **17** (operatör teşhisi) |
| Kısmen | **1** (off-site + yönetilen PG yok), **2** (5 dk RPO yok), **3** (OTel/collector yok), **12** (trafik bölme yok), **16** (altyapı chaos'u yok), **18** (1 senaryo eksik) |
| Başlanmadı | — |

## ⚠️⚠️ 2026-08-22 DÜZELTMESİ: "DOĞRULANMIŞ RESTORE" İDDİASI YANLIŞTI

Karşıt denetim, bu planın en güvendiği maddesinde katastrofik bir kusur buldu.

`pg_dump` `--clean --if-exists` olmadan alınıyordu ve **belgelenmiş hiçbir geri yükleme
hedefi boş değil**: `docker-compose.yml` api'yi `sh -c "npx prisma migrate deploy && node
server.js"` ile açıyor, yani servisler kalkar kalkmaz şema kuruluyor. Gerçek prosedürde
ölçülen sonuç `ERROR: relation "User" already exists`, psql çıkış kodu 3 ve **müşteri
verisinin sıfır satırı**.

⚠️⚠️ `restore-drill.sh` bunu göremiyordu çünkü hedefi BOŞ bir konteynerdi. Yani 08-21'de
"ilk kez gerçek restore doğrulandı" diye kaydedilen ölçüm, **gerçek prosedürü hiç
sınamamıştı**.

**Bugünkü durum:** dump `--clean --if-exists` ile alınıyor, `bootstrap-new-host.sh` veriyi
uygulama migration koşmadan önce yüklüyor, tatbikat aynı dump'ı dolu hedefe ikinci kez
yükleyip sonucu raporluyor, `RUNBOOK.md` §4.1 eski yedekler için `DROP SCHEMA` adımıyla
güncellendi.

**Ders:** bir tatbikat, gerçek senaryonun KOŞULLARINI taklit etmiyorsa doğrulama değil,
doğrulama HİSSİ üretir. Bu, programın en pahalı dersi.

## ⚠️⚠️ İKİ AÇIK, İKİSİ DE KULLANICIDAN BİLGİ BEKLİYOR

1. **Off-site yedek yok.** Yedeklerin tamamı üretim VPS'inin diskinde. VPS yok olursa
   yedekler de yok olur, yani ölçülen 1 saniyelik RTO yalnız "makine ayakta, veri bozuk"
   senaryosunda geçerli. `backup-db.sh` rclone'u destekliyor; R2 erişim anahtarı + bucket
   adı gelince `docs/` ve `RUNBOOK.md` §5'teki adımlar uygulanacak.
2. **`.env`in sunucu dışında kopyası yok.** `GSC_TOKEN_ENC_KEY` kaybolursa şifreli
   sağlayıcı jetonları ÇÖZÜLEMEZ ve yedekten dönmek bile yetmez.

---

## Madde madde

### 1. Tek VPS bağımlılığını kır — KISMEN
| | |
|---|---|
| ✅ | Redis kaybolursa ne kurtarılabilir, **ölçülerek** kesinleşti (289 anahtarın 288'i kuyruk) |
| ✅ | **Doğrulanmış** yedek: `restore-drill.sh` dump'ı atılabilir Postgres'e gerçekten yüklüyor, haftalık cron |
| ⚠️ | **2026-08-22 DÜZELTMESİ:** tatbikat 08-21'de yanlış şeyi doğruluyordu (aşağıya bak) |
| ✅ | Takılı iş kurtarması: `scripts/ops/takili-isleri-coz.js` |
| ✅ | Yeni makinede kurulum betiği: `bootstrap-new-host.sh` |
| ❌ | **Off-site kopya** (yukarıdaki açık) |
| ❌ | **Postgres ayrı failure domain'de değil**, hâlâ aynı VPS'te konteyner |
| ❌ | **PITR yok** |
| ❌ | `bootstrap-new-host.sh` gerçek bir makinede **denenmedi**, yalnız kuru koşu |

### 2. DR'yi ürün özelliği gibi tasarla — KISMEN
| | |
|---|---|
| ✅ | RPO/RTO tanımlandı ve **ölçüldü**: RPO 24 saat, RTO makine ayaktaysa ~1 dk (restore 1 sn ölçüldü) |
| ✅ | Haftalık restore tatbikatı cron'da; RTO trendi `/var/log/geosaas-restore-drill.log`ta birikiyor |
| ✅ | Tatbikat artık **dolu hedefe** yüklemeyi de sınıyor (gerçek kurtarma koşulu) |
| ❌ | Hedeflenen **5 dk RPO** yok; yönetilen PG + PITR gerektiriyor |
| ❌ | "Production DB'yi bilinçli erişilemez yapıp gözlemleme" tatbikatı **yapılmadı** |

### 3. Dağıtık izleme — KISMEN
| | |
|---|---|
| ✅ | Uçtan uca korelasyon kimliği: HTTP → auth → kuyruk → worker, `AsyncLocalStorage` ile |
| ✅ | Her log satırı bağlamı taşıyor (Winston formatına bağlandı, çağrı yerlerine dokunulmadı) |
| ✅ | W3C `trace-id` biçimi + gelen `traceparent` devralınıyor (OTel'e hazır) |
| ✅ | Üretimde doğrulandı: verilen `X-Request-Id` yapılandırılmış log satırına ulaşıyor |
| ❌ | **OpenTelemetry SDK / span'ler yok** |
| ❌ | **Collector (Jaeger/Tempo) yok**, yani trace görselleştirilemiyor; bugün tek yol log grep'i |
| ❌ | Sağlayıcı çağrıları ve DB yazımları ayrı span değil |

### 5. Ölçüm protokolü versiyonlama — BİTTİ
`services/citation/protokol.js` + `CitationMetric.protokol` / `protokolSurumu`. Sekiz motor
model künyesini kendisi bildiriyor; algılayıcı ve skor formülü sürümlendi; künye tarama
anında toplanıyor. `kiyaslanabilirMi()` aynı motorun altındaki model değişimini yakalıyor,
ki o değişim motor listesine hiç yansımıyor.

### 7. Kiracı izolasyonu invariant testleri — BİTTİ
`test/kiraci-izolasyon-invariant.test.js`. Kapsam listesi **şemadan türetiliyor**, yani
`tenantId`/`workspaceId` taşıyan yeni model kendiliğinden kapsanıyor. Tarama: 45 kapsamlı
model, 244 dosya, 22 kapsamsız çağrı ve **22'sinin de tasarım gereği global olduğu tek tek
doğrulandı**; gerçek sızıntı yok. İstisna listesi çürümesin diye üç ek iddia var.

### 13. Migration güvenliği — BİTTİ
`scripts/migration-lint.mjs` + `test/migration-guvenligi.test.js` + `docs/MIGRATIONS.md`.
Yedi kural, "aynı migration'da yaratılan tablo muaf" ayrımı, `-- lint-izin:` kaçış kapısı.
Devralınan taban: 55 migration (Prisma checksum tuttuğu için düzenlenemezler).

### 18. Runbook — KISMEN
`RUNBOOK.md`: RPO/RTO, yedek sistemi, Redis kayıp haritası, geri yükleme ve yeni makine
prosedürleri, sık olaylar. Kullanıcının saydığı 6 senaryodan 5'i var;
**"WordPress deployment spike" eksik.**

---

## Başlanmayan 13 madde (bu depoda ne anlama geliyor)

| # | Madde | Bu depodaki karşılığı |
|---|---|---|

## Önerilen sıra
**4** ve **16** (idempotency + chaos, birlikte anlamlı) → **17** (operatör araçları; izlem kimliği
artık var, panelde gösterilebilir) → **8** (DB gözlemi) → **14/15** (SLO/error budget) →
**9/10/11** (kapasite/backpressure/adalet) → **6** (güvenlik süreci) → **12** (canary) →
**3'ün kalanı** (OTel collector; korelasyon zaten çalışıyor, görselleştirme sonra).
