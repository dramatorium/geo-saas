# GEO SaaS — Production Deploy (tek VPS + Docker Compose)

Yazılımı her zaman açık bir sunucuya kurar, kendi domain'inle HTTPS'te yayınlar.
Stack: API + worker + Python NLP + Postgres + Redis + Caddy (otomatik HTTPS).

## 0) Gereksinimler
- **VPS:** Ubuntu 22.04+, **en az 4 GB RAM** (Python NLP modelleri ~2 GB). Öneri:
  Hetzner CX22 (~€4/ay) veya DigitalOcean 4 GB. 8 GB daha rahat.
- **Domain:** elinde olan domain (Cloudflare veya registrar DNS'i).

## 1) DNS — alt-alan adını sunucuya yönlendir
DNS panelinde bir **A kaydı** ekle:
```
api.DOMAIN.com   ->   <VPS_IP_ADRESI>
```
(Cloudflare kullanıyorsan proxy'yi turuncu bulut yerine **DNS only/gri** yap ki
Caddy Let's Encrypt sertifikasını alabilsin.)

## 2) Sunucuya Docker kur
SSH ile bağlan, sonra:
```bash
curl -fsSL https://get.docker.com | sh
```

## 3) Kodu çek
```bash
git clone <repo-url> geo-saas && cd geo-saas
```
(Repo private ise: deploy key / token ile.)

## 4) Yapılandır
```bash
cp .env.production.example .env
nano .env           # tüm __...__ alanlarını doldur (DB parolası, JWT, EDGE, API anahtarları)
nano Caddyfile      # api.DOMAIN.com'u kendi alt-alanınla değiştir
```
> `POSTGRES_PASSWORD` ile `DATABASE_URL` içindeki parola AYNI olmalı.
> Güçlü secret: `openssl rand -base64 32`
> Canlı sunucuda `.env` ve `Caddyfile` deploy sırasında korunmalıdır; ikisi de
> makineye özel ayardır.

## 5) Başlat (build + up)
```bash
docker compose up -d --build
```
- İlk build **uzun sürer (~10-20 dk)** — Python NLP modelleri (~900 MB) image'a
  gömülüyor. Build sırasında ~2 GB RAM gerekir.
- API açılışta bekleyen Prisma migration'larını uygular (`prisma migrate deploy`;
  `db push` DEĞİL — bkz. `MIGRATIONS.md`). Tamamen boş bir DB'de `0_init`'ten kurar.
- Container'lar **non-root** çalışır (Node `node`/uid 1000, semantic `appuser`/uid 1000;
  compose'da `no-new-privileges`).

## 6) Doğrula
```bash
curl -s https://api.DOMAIN.com/api/health             # {"status":"ok",...} (public)
curl -s https://api.DOMAIN.com/api/v1/health/live     # {"status":"ok",...} (public liveness)
# /deep KORUMALI (#19): token veya ADMIN JWT gerekir
curl -s -H "X-Health-Token: $HEALTH_CHECK_TOKEN" https://api.DOMAIN.com/api/v1/health/deep
# Container'ların non-root olduğunu doğrula (uid 1000 görünmeli, root değil):
docker compose exec api id && docker compose exec worker id && docker compose exec semantic id
```
Tarayıcı: **https://api.DOMAIN.com/dashboard** → panel açılmalı.

### 6b) HSTS: TAM OLARAK BİR SATIR (zorunlu, her deploy sonrası)
```bash
# canlı adres; başka domain'de kuruyorsan kendi adresinle çalıştır
curl -sI https://www.okamihub.com/ | grep -i strict-transport
```
Beklenen çıktı **tek satır**:
```
strict-transport-security: max-age=31536000
```
| Gördüğün | Anlamı | Ne yapmalı |
| --- | --- | --- |
| hiç satır yok | HSTS tamamen kayıp | VPS'teki `Caddyfile`da `header Strict-Transport-Security "max-age=31536000"` satırını geri koy + `docker compose restart caddy` |
| iki satır | ikinci bir kaynak da yazıyor | RFC 6797 gereği tarayıcı İLK başlığı işler, hangisinin kazandığı proxy sırasına kalır; ikinci kaynağı kapat |
| `includeSubDomains` var | istenmeyen kapsam | gerekçe `Caddyfile`da: HTTP konuşan bir alt alan açılırsa tarayıcı onu bir yıl reddeder |

⚠️⚠️ **NEDEN BU KONTROL ELLE YAPILMAK ZORUNDA:** `deploy.sh` `Caddyfile`ı **bilerek göndermiyor**
(satır 77 ve 93, rollback'te 121: `--exclude='Caddyfile'`), çünkü o dosya makineye özel.
Sonuç: **depodaki `Caddyfile` üretime hiç gitmiyor**, yani HSTS artık CI/deploy'un
yönetmediği tek bir dosyaya bağlı. **Express telafi etmiyor**
(`middleware/securityHeaders.js` içinde `hsts:false`; iki kaynak birden yazınca
canlıda çift başlık ölçüldü, 08-14). Depodaki `Caddyfile`da `header
Strict-Transport-Security` satırının üstünde duran uyarı bloğu VPS'te düzenleme
yapan kişinin gözüne girmiyor; **aynı uyarıyı VPS'teki `/opt/geo-saas/Caddyfile`
dosyasına da elle yaz** (bu dosya oraya yalnız ilk kurulumda kopyalanıyor).

### 6c) Ödeme sonrası teşekkür sayfası: `/tesekkur` VE `/tesekkur.js` (08-14)
Başarılı abonelik ödemesi artık panele değil **`/tesekkur`** sayfasına dönüyor
(Google Ads dönüşüm etiketinin evi). İki dosyanın da Express'ten gelmesi gerekiyor.

```bash
curl -sI https://www.okamihub.com/tesekkur    | head -3   # 200 + text/html + cache-control: no-store
curl -sI https://www.okamihub.com/tesekkur.js | head -3   # 200 + application/javascript
```

| Gördüğün | Anlamı | Ne yapmalı |
| --- | --- | --- |
| ikisi de 200 | doğru | bir şey yapma |
| `/tesekkur.js` 404 | betik Next'in 404'üne düşüyor | sayfa açılır ama makbuz hiç alınamaz: **her ödeme** "bu sayfa ödeme sonrası açılır" ekranıyla biter ve dönüşüm gitmez |
| ikisi de 404 | yol hiçbir listede yok | aşağıdaki iki listeden en az birine ekle |

İki liste var, **ikisi de elle tutuluyor**:
1. `landing/next.config.ts` → `EXPRESS_YOLLARI` (deploy ile GİDİYOR, asıl ağ budur).
2. VPS'teki `/opt/geo-saas/Caddyfile` → `@express path …` (deploy ile **GİTMİYOR**,
   `deploy.sh --exclude='Caddyfile'`). Depodaki `Caddyfile`a eklendi ama oraya
   ancak ilk kurulumda kopyalanıyor; **VPS'te elle ekle:**
   ```
   @express path … /odeme /tesekkur … /odeme.js /tesekkur.js …
   ```
   sonra `docker compose restart caddy`.

⚠️ **`BILLING_RESULT_URL` DEĞİŞTİRİLMEK ZORUNDA DEĞİL.** Üretimde
`https://www.okamihub.com/dashboard` olarak duruyor ve öyle kalabilir: başarılı
dalda kod artık o değişkenin **yalnız origin'ini** (host) kullanıyor, yolunu
atıyor ve `/tesekkur`a gidiyor (`controllers/billingController.js` →
`tesekkurAdresi`). Başarısız/beklemede dalları hâlâ tam adrese `?status=` ile
gidiyor, yani değişkeni `/tesekkur` yapmak **yanlış olur**: o zaman kartı
reddedilen kullanıcı da teşekkür sayfasına düşer. Dokunma.

## 7) Pilotları yeni adrese bağla
- WP eklentisi ayarlarında **API Adresi** = `https://api.DOMAIN.com`
- Her tenant için panelden **Edge Anahtarı** oluştur → eklentiye yapıştır.
- Artık geçici `trycloudflare` URL'ine bağımlı değilsin (kalıcı).

## Yönetim
```bash
./geo.sh                                     # operatör menüsü
docker compose logs -f api worker semantic   # loglar
docker compose ps                            # durum
docker compose restart api                   # tek servis restart
docker compose down                          # durdur (veri kalır: volume'ler)
```

## Güvenli Güncelleme
Mac tarafında commit aldıktan sonra:
```bash
./deploy.sh
```
Bu script:
- sadece commit'li `HEAD` arşivini gönderir,
- VPS'te `.env` ve `Caddyfile` dosyalarını korur,
- deploy öncesi Postgres yedeği alır,
- `api + worker` servislerini yeniden build eder,
- `/api/health` sağlıksızsa eski koda otomatik rollback yapar.

Manuel tar açacaksan **asla** `.env` ve `Caddyfile` ezme.

**Deploy sonrası zorunlu kontrol listesi:**
```bash
curl -s  https://www.okamihub.com/api/health                    # {"status":"ok",...}
curl -sI https://www.okamihub.com/ | grep -i strict-transport   # TAM OLARAK 1 satır
curl -sI https://www.okamihub.com/tesekkur    | head -1         # 200 (ödeme dönüş sayfası)
curl -sI https://www.okamihub.com/tesekkur.js | head -1         # 200 (yoksa dönüşüm hiç gitmez)
```
İkincisi boş dönerse HSTS kaybolmuştur ve **hiçbir test/CI adımı bunu yakalamaz**:
`Caddyfile` deploy paketinin dışında (yukarıda 6b) ve `npm test` ağa çıkmıyor.
Bir satırdan fazlaysa ikinci bir kaynak eklenmiştir (helmet ya da Next `headers()`),
o kaynağı kapat; iki başlıktan hangisinin geçerli olduğu garanti değil.

## Yedek ve Sağlık Kontrolü
VPS üzerinde:
```bash
cd /opt/geo-saas
scripts/ops/backup-db.sh        # manuel DB yedeği
scripts/ops/healthcheck.sh      # container + API + deep health
scripts/ops/install-cron.sh     # günlük backup + 5 dk healthcheck cron'u
```

Yedekler varsayılan olarak `/opt/geo-saas/backups/` altında 14 gün tutulur.
Harici uptime servisi kullanırsan cron ortamına `HEALTHCHECK_PING_URL` ve
`HEALTHCHECK_FAIL_URL` eklenebilir.

### Sunucu dışı (off-site) yedek — #20 (DR için önerilir)
Yalnız yerel disk yedeği, sunucu/disk kaybında veri kaybına açıktır. `backup-db.sh`
yerel yedeği aldıktan sonra, env ayarlıysa kopyayı **sunucu dışına** yükler:
```bash
# rclone (önerilen — önce `rclone config` ile remote tanımla: S3/Backblaze/GDrive…):
export GEO_BACKUP_RCLONE_REMOTE="b2:geosaas-backups/db"
# ya da başka sunucuya rsync:
export GEO_BACKUP_RSYNC_DEST="backup@host:/srv/geosaas-backups/"
# /deep monitörü (#19) ve off-site hata pingi için:
export GEO_HEALTH_TOKEN="$HEALTH_CHECK_TOKEN"   # .env'deki HEALTH_CHECK_TOKEN ile aynı
export HEALTHCHECK_FAIL_URL="https://..."        # opsiyonel

# Bu değişkenler ortamdayken cron'u yeniden kur (cron satırlarına gömülür):
scripts/ops/install-cron.sh
```
Off-site başarısızsa yerel yedek yine geçerli sayılır; uyarı log'lanır ve
`HEALTHCHECK_FAIL_URL` varsa ping atılır.

## Notlar
- **Yerelde gerçek DB'ye bağlanacaksan** şema değişikliğinden sonra
  `npm run prisma:generate` ZORUNLU: Prisma Client üretiliyor, repoda durmuyor ve
  bayat client yeni kolonda `Unknown field` ile patlar (`npm test` sahte Prisma ile
  koştuğu için bunu yakalamaz). Ayrıntı ve ölçüm: `MIGRATIONS.md` → "Günlük akış".
  Prod bu tuzağa kapalı: image açılışta `npx prisma generate` + `migrate deploy`.
- **Veri** Docker volume'lerinde (`pgdata`, `redisdata`) — `down` veri silmez.
- **Iyzico/SMTP** boşken kapalı (zarif degrade); gerçek değer gelince `.env`'e
  ekle + `docker compose up -d`.
- **Yedek:** `scripts/ops/backup-db.sh`
- Daha çok RAM gerekirse swap ekle: `fallocate -l 2G /swapfile && ...`
