# Veritabanı Migration'ları — GEO SaaS

Proje `prisma db push`'tan **Prisma Migrate**'e (versiyonlu, geçmişli migration) geçiyor.
Bu dosya: çalışma akışı + **canlı prod'u güvenle aktive etme** runbook'u.

## Neden
`db push` şemayı DB'ye dayatır ama **geçmiş tutmaz** → prod şema evrimi denetlenemez/geri
alınamaz; kırıcı değişiklikte (örn. `User.tenantId → workspaceId`) veri göçü riski görünmez.
Migrate her değişikliği versiyonlu SQL olarak kaydeder; `migrate deploy` ileri-yönlü ve
tekrarlanabilir uygular.

## Mevcut durum — ✅ AKTİF (prod `migrate deploy` kullanıyor)
- Baseline migration: `prisma/migrations/0_init/migration.sql` — mevcut şemanın birebir
  karşılığı (16 tablo, 11 enum, 32 index, 15 FK; `migrate diff --from-empty` ile offline üretildi).
- **Yerel dev DB baseline'landı** (`0_init` "applied" işaretli; `migrate status` → "up to date").
- **Prod AKTİVE EDİLDİ:** `docker-compose.yml`'de api açılışta `npx prisma migrate deploy`
  çalıştırır (artık `db push` YOK). Prod DB baseline'landı; her deploy'da bekleyen
  migration'lar uygulanır, `0_init` "applied" olduğu için no-op'tur.
- **Kural:** Prod'da `db push` KULLANILMAZ. Şema değişikliği = yeni migration (aşağıdaki akış).
  `npm run db:push` yalnız acil yerel kaçış kapısıdır (prod'da drift yaratır).
- Aşağıdaki "PROD AKTİVASYON RUNBOOK" **tarihsel referanstır** (tek-seferlik rollout tamamlandı);
  tamamen yeni/boş bir ortam kurarken baseline gerekmez (`migrate deploy` her şeyi `0_init`'ten kurar).

## Komutlar (package.json)
| Script | Ne yapar |
|---|---|
| `npm run prisma:migrate -- --name <ad>` | (dev) şema değişikliğinden yeni migration üretir + yerelde uygular |
| `npm run migrate:deploy` | bekleyen migration'ları uygular (prod/CI) |
| `npm run migrate:status` | DB ile migration geçmişini karşılaştırır (read-only) |
| `npm run migrate:baseline` | mevcut (tablolu) bir DB'de `0_init`'i "applied" işaretler — **SQL ÇALIŞTIRMAZ** |
| `npm run db:push` | acil kaçış kapısı (geçmiş tutmaz — aktivasyon sonrası KULLANMA) |

## Günlük akış (aktivasyon sonrası)
1. `prisma/schema.prisma`'yı düzenle.
2. `npm run prisma:migrate -- --name aciklayici_ad` → yeni migration klasörü + yerelde uygulanır.
3. Migration dosyalarını **commit et** (`prisma/migrations/...`).
4. Deploy et (`./deploy.sh`). Prod, container açılışında `migrate deploy` ile bekleyenleri uygular.

> ### ⚠️ Şema değişikliğini çektiysen: `npx prisma generate` (yerelde ZORUNLU)
> Prisma Client **repoda değil, üretiliyor** (`node_modules/.prisma`). Yeni bir kolon
> eklenmiş bir dalı çekip client'ı yeniden üretmezsen, o kolona dokunan her sorgu
> gerçek DB'de patlar; tipik hata `Unknown field/argument`. Bugün bu sınıfa giren
> alanlar: `Tenant.technicalCrawlAttemptAt` (`middleware/crawlCooldown.js`
> `select`i) ve `Tenant.siteContentBlock` (`services/boost/contentMonitor.js`).
>
> ```bash
> npm run prisma:generate   # = npx prisma generate
> npm run migrate:deploy    # bekleyen migration'ları yerel DB'ye uygula
> ```
>
> ⚠️ `npm test` bu tuzağı YAKALAMAZ: testler sahte Prisma ile koşuyor
> (`test/helpers/fakePrisma.js`), yani client bayat/üretilmemiş bir ağaçta bile
> yeşil kalır. ÖLÇÜM (08-14 kapanış denetimi): üretilmiş client 11 Ağustos tarihli
> ve `grep -c technicalCrawlAttemptAt node_modules/.prisma/client/schema.prisma`
> **0** veriyor, `siteContentBlock` de yok. Yani iki kolon da gerçek client ile bir
> kez bile koşmadı. **Prod yolu kapalı** (`Dockerfile:19` `npx prisma generate`,
> `docker-compose.yml:29` `migrate deploy`); açık kalan tek yol yerel geliştirici.
>
> Şemanın kendisi ayrıca doğrulanabilir (DB'ye bağlanmaz, hiçbir şey yazmaz):
> ```bash
> DATABASE_URL="postgresql://x:x@localhost:5432/x" npx prisma validate
> ```

---

## PROD AKTİVASYON RUNBOOK (✅ TAMAMLANDI — tarihsel referans)

> Bu 2 adımlı rollout tek seferlik yapıldı ve prod artık `migrate deploy` kullanıyor.
> Aşağıdakiler yeni bir ortamı baseline'lamak gerekirse referans olsun diye duruyor.

> ⚠️ **Sıra önemli.** Önce baseline, SONRA `migrate deploy`'a geçiş. Baseline'sız geçiş, ilk
> açılışta `migrate deploy`'un `0_init`'i sıfırdan uygulamaya çalışıp **"relation already exists"**
> hatasıyla container'ı çökertmesine → deploy.sh'ın otomatik rollback'ine yol açar (veri kaybı
> yok, ama deploy bloke olur).

### Adım 1 — Migration dosyalarını prod'a taşı + prod'u baseline'la
`prisma/migrations/` deploy ile sunucuya gider (deploy.sh `git archive HEAD` kullanır, image
`COPY . .` ile dosyaları içine alır). Bu commit `db push`'ı koruduğundan deploy güvenli ve
davranış değişmez.

```bash
# 1a) migration dosyaları repoda commit'li → normal deploy:
./deploy.sh

# 1b) SADECE BİR KEZ — prod DB'yi baseline'la. db-push döneminde eklenen TÜM
#     migration'lar prod'da zaten uygulandı; hepsini "applied" işaretle (resolve
#     SQL çalıştırmaz, sadece geçmişi başlatır). Sunucuya girip loop'la:
ssh root@187.124.176.114
cd /opt/geo-saas
for m in $(ls prisma/migrations | grep -vF migration_lock.toml); do
  docker compose exec -T api npx prisma migrate resolve --applied "$m"
done

# 1c) doğrula (aynı oturumda):
docker compose exec -T api npx prisma migrate status
#   → "Database schema is up to date!" görmelisin
exit
```

### Adım 2 — Compose'u `migrate deploy`'a çevir
`docker-compose.yml` içinde api `command` satırını değiştir (ilgili yorumlu satır zaten hazır):
```yaml
# ÖNCE:
command: sh -c "npx prisma db push --skip-generate && node server.js"
# SONRA:
command: sh -c "npx prisma migrate deploy && node server.js"
```
Sonra commit + `./deploy.sh`. Artık her container açılışında bekleyen migration'lar uygulanır;
`0_init` zaten "applied" olduğu için ilk seferde **no-op**'tur.

---

## Diğer senaryolar
- **Tamamen yeni/boş DB** (yeni ortam): baseline GEREKMEZ — `migrate deploy` her şeyi
  `0_init`'ten kurar.
- **Yeni yerel makine, boş DB:** `npm run prisma:migrate` (veya `migrate:deploy`) `0_init`'i uygular.
- **Mevcut yerel DB (tablolu), geçmişsiz:** `npm run migrate:baseline` (bu repoda yerel için zaten yapıldı).

## Güvenlik notları
- `migrate deploy` **ileri-yönlüdür; otomatik geri alma yoktur.** Geri dönüş için: deploy.sh'ın
  pre-deploy `pg_dump` yedeği (`/opt/geo-saas/backups/`) + ters migration.
- Aktivasyon sonrası prod'da **`db push` KULLANMA** — geçmişle drift yaratır. Yalnız `migrate deploy`.
- Kırıcı/veri-taşıyan migration'larda Prisma veri kaybı uyarısı verir; SQL'i elle gözden geçir,
  gerekiyorsa migration SQL'ine veri taşıma adımı ekle.
