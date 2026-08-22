# Okami / geo-saas — Felaket Kurtarma ve Olay Runbook'u

> Bu dosyanın amacı, sistemin kurucusunun hafızasına bağımlı olmamak. Bir olay
> anında buradaki adımlar yeterli olmalı; yetmiyorsa eksik olan adım buraya yazılır.

**Son gerçek tatbikat:** 2026-08-21, üretim yedeği atılabilir bir Postgres'e geri yüklendi.
53 tablo, 8 kullanıcı, 40 çalışma alanı, **restore süresi 1 sn**.

---

## 1. RPO / RTO

Hedefler ölçülmüş gerçeğe göre yazıldı; "olmasını istediğimiz" değil, "bugün yapabildiğimiz"
ve "nereye gitmek istediğimiz" ayrı sütunlarda.

| | Bugün (ölçüldü) | Hedef |
|---|---|---|
| **RPO** (kabul edilen veri kaybı) | **24 saat** (gecelik dump, 02:15 UTC) | 5 dakika (PITR destekli yönetilen PG) |
| **RTO** (servise dönüş) | **Aynı makinede ~1 dk** restore + el ile doğrulama.<br>**Makine tamamen giderse: tanımsız** (off-site yedek yok) | 30 dakika, uçtan uca |
| **Yedek doğrulama** | Günlük dosya kontrolü + **haftalık gerçek restore tatbikatı** | Aynı, artı off-site kopyadan tatbikat |

### ⚠️ Bugünkü en büyük açık
**Yedeklerin tamamı üretim VPS'inin kendi diskinde.** VPS yok olursa yedekler de yok olur,
yani yukarıdaki 1 saniyelik RTO yalnız "makine ayakta ama veri bozuldu" senaryosunda geçerli.
Off-site kopya (Cloudflare R2) `backup-db.sh` tarafından destekleniyor ama **henüz
yapılandırılmadı**; bkz. §5.

---

## 2. Yedekleme sistemi

| Ne | Nerede | Ne zaman |
|---|---|---|
| Gecelik `pg_dump` | `/opt/geo-saas/backups/` | 02:15 UTC, günlük (cron) |
| Deploy öncesi yedek | aynı dizin, `-predeploy-` adıyla | her `deploy.sh` çalıştığında |
| Dosya doğrulaması | `verify-backup.sh` | 02:35 UTC, günlük |
| **Gerçek restore tatbikatı** | `restore-drill.sh` | **Pazar 03:15 UTC, haftalık** |
| Retention | 14 gün (`GEO_BACKUP_KEEP_DAYS`) | `backup-db.sh` içinde |

### ⚠️ İki doğrulama var ve biri ötekinin yerine geçmez
- `verify-backup.sh` **dosyaya** bakar: tazelik, boyut, gzip bütünlüğü, `pg_dump` başlığı.
  Hepsi geçerken dump yine de geri yüklenemez olabilir.
- `restore-drill.sh` dump'ı **atılabilir bir Postgres'e gerçekten yükler** ve içeriği
  sorgular (tablo sayısı, yarım migration, kullanıcı/çalışma alanı sayısı). RTO ölçümü
  buradan gelir ve `/var/log/geosaas-restore-drill.log` dosyasında birikir.

Tatbikat üretim veritabanına **dokunmaz**: ayrı konteyner, rastgele parola, yayınlanmış
port yok, kalıcı volume yok, compose projesinin dışında.

---

## 3. Redis kaybolursa ne olur

Ölçüldü (2026-08-21, üretim): **289 anahtar**. Bunların 288'i BullMQ kuyruk durumu,
1 tanesi tek kullanımlık e-posta alan adı önbelleği (`disp:*`).

| Durum | Redis'te | Kaybolursa |
|---|---|---|
| Kuyruktaki/işlenen işler | 7 kuyruk (`citation-scanner`, `asset-generation`, `onboarding`, `studio-writer`, `seo-crawl`, `comparison`, `dead-letter`) | **Kaybolur** |
| İş defteri (kim ne istedi) | Hayır, **Postgres**'te `JobQueueTracker` | Korunur |
| Ölçüm sonuçları, raporlar, faturalama, kimlik | Hayır, hepsi Postgres | Korunur |
| Oturumlar | Hayır (JWT) | Etkilenmez |
| `disp:` önbelleği | Evet | Kendiliğinden yeniden dolar |

**Yani Redis'te dayanıklı iş verisi yok; kaybolan şey uçuştaki işler.**

### Kendiliğinden toparlanan
- **Zamanlanmış taramalar**: `dailyScanHeartbeat` (20 saatlik tekrar penceresiyle) ve
  haftalık `agentHeartbeat` bir sonraki turda işi yeniden kuyruğa alır. Yani planlı
  tarama en geç 24 saat içinde kendiliğinden geri gelir.

### ⚠️ Kendiliğinden TOPARLANMAYAN (el işi var)
- **Kullanıcının elle başlattığı işler** (panelden "şimdi tara", içerik üretimi,
  WordPress dağıtımı). Bunlar `JobQueueTracker`da `PENDING`/`ACTIVE` olarak kalır ve
  hiçbir şey onları kapatmaz: retention `PENDING`i bilerek korumuyor, worker'ın da
  kuyrukta karşılığı yok.
- ⚠️⚠️ **Pahalı olan sonuç panel yazısı değil:** `dailyScanHeartbeat` "son 20 saatte
  tarama işi açılmış" diye o tenant'ın **gerçek günlük taramasını atlar**. Yani sahte
  bir bekleyen iş, müşterinin ödediği bir ölçümü düşürür.

**Kurtarma (Redis kaybından sonra çalıştır):**
```bash
# Önce GÖR (hiçbir şey yazmaz)
docker compose exec -T api node scripts/ops/takili-isleri-coz.js

# Sonra uygula
docker compose exec -T api node scripts/ops/takili-isleri-coz.js --uygula
```
Betik 6 saatten eski `PENDING`/`ACTIVE` kayıtları `FAILED`e çeker ve kullanıcıya
"tekrar deneyebilirsiniz" mesajı bırakır. Kapanan kayıt artık nöbeti bloklamadığı için
**zamanlanmış taramalar bir sonraki turda kendiliğinden geri gelir**; elle başlatılanları
kullanıcı panelden yeniden tetikler.

⚠️ Betik **yeniden kuyruğa almıyor**, bilerek: `JobQueueTracker` iş yükünü tutmuyor
(`context` yalnız etiket), eksik parametreyle kotadan düşen bir işi tekrar çalıştırmak
yanlış olurdu. Kota tarafı ayrı ve zaten kapalı (`sweepStaleReservations`).

---

## 4. Prosedürler

### 4.1 Veritabanını yedekten geri yükle (makine ayakta)

```bash
ssh root@<vps>
cd /opt/geo-saas

# 1) ÖNCE mevcut hâli yedekle (geri dönüşü olsun)
scripts/ops/backup-db.sh

# 2) Hedef yedeği bir tatbikatla doğrula (üretime dokunmaz)
scripts/ops/restore-drill.sh --file backups/geosaas-db-<damga>.sql.gz

# 3) Yazmaları durdur
docker compose stop api worker

# 4) Geri yükle
gzip -dc backups/geosaas-db-<damga>.sql.gz \
  | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U geosaas -d geosaas

# 5) Kaldır ve doğrula
docker compose start api worker
scripts/ops/healthcheck.sh
```

⚠️ **2. adımı atlama.** Doğrulanmamış bir yedeği üretime yüklemek, elindeki sağlam
veriyi bozuk veriyle değiştirme riskidir. Şifreli yedekte (`.enc`) 4. adım:
`openssl enc -d -aes-256-cbc -pbkdf2 -pass env:GEO_BACKUP_ENC_PASSPHRASE -in <dosya> | gzip -dc | ...`

⚠️⚠️ **HEDEF BOŞ DEĞİL, DUMP BUNA GÖRE ALINMALI (2026-08-22 denetim bulgusu).**
3. adım yalnız `api`/`worker`ı durduruyor, şemayı düşürmüyor; şema zaten
kuruludur çünkü `docker-compose.yml` api'yi
`sh -c "npx prisma migrate deploy && node server.js"` ile açıyor. `--clean`
taşımayan bir dump bu hedefte şöyle düşer:

```
ERROR:  relation "User" already exists
psql çıkış kodu 3 (ON_ERROR_STOP=1)  ->  müşteri verisinin SIFIR satırı gelir
```

**2026-08-22'den sonra alınan yedekler** `pg_dump --clean --if-exists` ile
alınıyor ve dolu hedefe sorunsuz yükleniyor; `restore-drill.sh` bunu her turda
ayrıca sınıyor ("dolu hedefe yükleme: OK" satırı).

**Daha ESKİ bir yedekten dönüyorsan** (bayraksız alınmış), 4. adımdan önce şemayı
düşür:

```bash
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U geosaas -d geosaas \
  -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
```

⚠️ Bu komut **veriyi siler**. Yalnız 1. adımdaki taze yedeği aldıysan ve
2. adımdaki tatbikat geçtiyse çalıştır.

### 4.2 VPS tamamen gitti, yeni makinede ayağa kaldır

```bash
# Yeni Ubuntu sunucuda:
curl -fsSL https://raw.githubusercontent.com/<kullanici>/<depo>/main/scripts/ops/bootstrap-new-host.sh -o bootstrap.sh
bash bootstrap.sh
```

Betiğin **otomatik** yaptıkları: Docker kurulumu, kodun çekilmesi, servislerin
ayağa kaldırılması, migration, sağlık doğrulaması.

⚠️ Betiğin **yapamadıkları ve insan gerektirenler**:
1. **`.env`** — sırlar depoda yok. Parola yöneticisinden ya da off-site kopyadan gelmeli.
   Bu dosya olmadan hiçbir şey açılmaz. **Off-site kopyası yoksa sistem geri gelmez.**
2. **DNS** — `www.okamihub.com` A kaydının yeni IP'ye çevrilmesi.
3. **Veri** — off-site yedekten indirilmesi (bkz. §5).

### 4.3 Sık olaylar

| Belirti | İlk bakılacak | Eylem |
|---|---|---|
| Postgres diski %90+ | `df -h`, `backups/` boyutu | Retention'ı çalıştır: `find backups -name 'geosaas-db-*' -mtime +14 -delete` |
| Redis erişilemiyor | `docker compose ps redis`, `.env` içindeki `REDIS_PASSWORD`/`REDIS_URL` çifti | ⚠️ İkisi birlikte değişmeli; ayrışırsa api ve worker bağlanamaz, kuyruklar durur |
| Kuyruk birikmiş | `bull:*:wait` uzunluğu, `docker compose logs worker` | Sağlayıcı kotası bitmiş olabilir; §3'teki tabloya bak |
| Sağlayıcı kotası bitti | `insufficient_quota` logları | ⚠️ Skor düşüşü SAHTE olabilir: motor seti daraldığı için düşer, gerçek gerileme değil |
| Migration yarım kaldı | `_prisma_migrations` içinde `finished_at IS NULL` | 4.1 ile geri yükle; ileri sarma deneme |
| Deploy sağlıksız | `deploy.sh` zaten otomatik geri alıyor | Log'a bak, geri alınan sürümle devam et |

---

## 6. Deploy sağlık kontrolü

`scripts/ops/deploy-local.sh` sağlıksız deploy'u **otomatik geri alıyor**. Geri almayı
tetikleyen kontrol altı noktaya bakıyor:

| # | Kontrol | Yakaladığı arıza |
|---|---|---|
| 1 | `/api/health` | Express çökmüş |
| 2 | `/` | Caddy → landing zinciri bozuk |
| 3 | `/sss` | Next yönlendirmesi bozuk (sessiz cutover hatası) |
| 4 | `/api/v1/health/deep` (jetonlu) | **Veritabanı ya da Redis erişilemez** |
| 5 | `/api/admin/teshis` jetonsuz **401** | **Kimlik doğrulama zinciri düşmüş** |
| 6 | `/app.js` > 100 KB | **Panel paketi birleşmemiş** |

⚠️ 1-3 yalnız "HTTP 200 dönüyor mu" diye soruyordu; 4-6 (08-21) o üçünün tamamen
kaçırdığı felaket sınıflarını kapatıyor. Özellikle **5**: middleware zinciri bozulup
korumalı uçlar herkese açılsa, eski kontrol yeşil kalırdı.

### ⚠️⚠️ İKİ AYRI İSİM, AYNI DEĞER
`/deep` jetonu **iki isimle** geçiyor ve ikisi de `.env`'de olmak zorunda:

| İsim | Kim okuyor |
|---|---|
| `HEALTH_CHECK_TOKEN` | **Uygulama** (`middleware/healthAuth.js`) |
| `GEO_HEALTH_TOKEN` | **Ops betikleri** (`healthcheck.sh`, `deploy-local.sh`, cron) |

İkisi **aynı değeri** taşımazsa `/deep` 401 döner. Bu tam olarak yaşandı: yalnız
`GEO_HEALTH_TOKEN` ayarlandı, `/deep` 401 verdi, deploy düştü ve geri alma koştu; oysa
site tamamen ayaktaydı. Kontrol artık 401/403'ü **yapılandırma hatası** sayıp deploy'u
düşürmüyor, yalnız uyarıyor; gerçek arıza (503) hâlâ geri alma tetikliyor.

⚠️ Jeton değişirse `install-cron.sh` **yeniden çalıştırılmalı**: cron satırları değeri
gömülü taşıyor.

⚠️ Sağlık kontrolü **yazma yapmıyor**: deploy sırasında 30 kez tekrarlanıyor, yazan bir
kontrol her deploy'da 30 kayıt üretir ya da kota tüketir.

## 5. ⚠️ AÇIK İŞ: off-site yedek (Cloudflare R2)

`backup-db.sh` bunu destekliyor, yalnız yapılandırma bekliyor. Üretimdeki `.env`e:

```
GEO_BACKUP_RCLONE_REMOTE=r2:okami-yedek/db
GEO_BACKUP_ENC_PASSPHRASE=<uzun-rastgele-parola>
```

Ve VPS'te `rclone` kurulup R2 uzak tanımı yapılmalı (`rclone config`, tip: `s3`,
sağlayıcı: `Cloudflare`). Sonra `scripts/ops/install-cron.sh` **yeniden çalıştırılmalı**
ki cron satırları bu değişkenleri taşısın.

⚠️ **`GEO_BACKUP_ENC_PASSPHRASE` kaybolursa off-site yedekler açılamaz.** Parolayı
sunucunun dışında, parola yöneticisinde sakla. Sunucuyla birlikte kaybolan bir parola,
şifreli yedeği çöpe çevirir.

⚠️ Off-site kurulduktan sonra §4.2'deki tatbikat **gerçekten denenmeli**: R2'den indirilen
bir yedekle temiz bir makinede sistem ayağa kalkıyor mu. Denenmemiş kurtarma yolu,
kurtarma yolu sayılmaz.
