# GÜVENİLİRLİK PROGRAMI — DURUM TABLOSU

> Kullanıcının 2026-08-21'de verdiği 18 maddelik liste. **Yaşayan belge:** bir madde
> ilerledikçe burası güncellenir. Ayrıntılı gerekçeler `brain/CONTEXT.md` içindeki
> 2026-08-21 (3), (4), (5) girdilerinde.
>
> Kararlaştırılan yön: **off-site = Cloudflare R2 · Postgres = yönetilen PG'ye taşınacak.**

## Özet

| Durum | Maddeler |
|---|---|
| Bitti | **5** (ölçüm protokolü), **7** (kiracı izolasyonu), **13** (migration güvenliği) |
| Kısmen | **1** (DR altyapısı), **2** (RPO/RTO), **3** (izlem), **18** (runbook) |
| Başlanmadı | 4, 6, 8, 9, 10, 11, 12, 14, 15, 16, 17 |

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
| 4 | Idempotency + fault injection | Tekilleştirme 4 kuyrukta var ama **fault-injection testi yok**; worker rastgele öldürülüp toparlanma sınanmıyor |
| 6 | Güvenlik süreci | Dependency/secret/SAST/image taraması ve tenant fuzzing CI'da yok |
| 8 | DB gözlemi | Slow query log, index kullanımı, lock contention, N+1 gözlemi yok. ⚠️ Bugün 226 satırlık tabloda anlamsız; 10×/100× veriyle test gerekiyor |
| 9 | Kapasite modeli | Bir citation run'ın kaç sağlayıcı çağrısı / CPU sn / DB write ürettiği ölçülmedi |
| 10 | Backpressure | Kuyruk derinliği, sağlayıcı eşzamanlılığı, token bütçesi ve retry birbirine bağlı değil |
| 11 | Noisy neighbor | Tenant-aware scheduling / weighted fairness yok; büyük ajans küçük müşteriyi bekletir |
| 12 | Canary | `deploy.sh` sağlıksızsa geri alıyor ama trafik bölme yok; sağlık `/api/health` üzerinden, gerçek iş işlemi üzerinden değil |
| 14 | SLO | Tanımlı hedef yok |
| 15 | Error budget | 14 olmadan anlamsız |
| 16 | Chaos | Redis/Postgres/SerpApi/OpenAI/Playwright/SMTP arızası altında davranış sınanmıyor |
| 17 | Operatör araçları | Admin paneli var ama "hangi run neden patladı, hangi rezervasyon açık" SQL yazmadan görülemiyor |

## Önerilen sıra
**4** ve **16** (idempotency + chaos, birlikte anlamlı) → **17** (operatör araçları; izlem kimliği
artık var, panelde gösterilebilir) → **8** (DB gözlemi) → **14/15** (SLO/error budget) →
**9/10/11** (kapasite/backpressure/adalet) → **6** (güvenlik süreci) → **12** (canary) →
**3'ün kalanı** (OTel collector; korelasyon zaten çalışıyor, görselleştirme sonra).
