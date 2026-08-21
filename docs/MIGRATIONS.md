# Migration kuralları

> Denetim: `node scripts/migration-lint.mjs` · Nöbetçi: `test/migration-guvenligi.test.js`
> (`npm test` içinde koşuyor, yani migration daha yerelde düzeltilebilirken yakalanıyor).

## Neden önemli

Migration'lar üretimde **API konteynerinin açılışında** koşuyor:

```yaml
# docker-compose.yml
command: sh -c "npx prisma migrate deploy && node server.js"
```

Yani bir migration ne kadar sürerse **API o kadar süre açılmıyor**. Büyük bir tabloda
kilitleyen bir DDL, doğrudan kesinti demek.

**⚠️ Bugün acil değil, önleyici.** Üretimde ölçüldü (2026-08-21): en büyük tablo
`JobQueueTracker` 226 satır, veritabanının tamamı 594 KB. Bu boyutta hiçbir DDL kilit
üretmiyor. Aşağıdaki kurallar tablolar büyümeden önce alışkanlık kurmak için var.

## ⚠️⚠️ Uygulanmış migration DEĞİŞTİRİLEMEZ

Prisma her dosyanın SHA'sını `_prisma_migrations.checksum` kolonunda tutuyor (üretimde
doğrulandı: kolon var, `NOT NULL`). Dosya değişirse `migrate deploy`
**"migration file has been modified"** diyerek durur. Yorum eklemek de dosyayı değiştirir.

Sonuçları:
- `-- lint-izin:` notu migration **uygulanmadan önce** yazılır.
- Yanlış bir migration "düzeltilmez", yerine **yeni bir migration** yazılır.
- Denetimin eklendiği andaki 55 migration bu yüzden **devralınan taban** sayılıyor
  (`TABAN_SON` / `TABAN_SAYISI`); raporlanıyorlar ama denetimi kırmıyorlar.

## Kurallar

| Kod | Desen | Neden tehlikeli | Doğru yol |
|---|---|---|---|
| `index-kilidi` | Var olan tabloda `CREATE INDEX` | Index kurulana kadar yazmalar kilitli | Index'i migration dışında, transaction'sız uygula (aşağı bak) |
| `kolon-tipi` | `ALTER COLUMN ... TYPE` | Tabloyu bütünüyle yeniden yazar, `ACCESS EXCLUSIVE` kilit | Yeni kolon ekle, arka planda doldur, sonra eskisini düşür |
| `not-null-tarama` | `SET NOT NULL` | Tabloyu baştan sona tarar, kilit tutar | Önce `NOT VALID CHECK`, sonra `VALIDATE`, sonra `SET NOT NULL` |
| `zorunlu-kolon` | Var olan tabloya `NOT NULL` kolon | `DEFAULT` yoksa dolu tabloda **patlar** | `DEFAULT` ver, ya da expand/contract sırası izle |
| `kisit-dogrulama` | `FOREIGN KEY`/`CHECK`, `NOT VALID` olmadan | Kısıt eklenirken tam tarama + kilit | `NOT VALID` ile ekle, ayrı adımda `VALIDATE CONSTRAINT` |
| `yikici` | `DROP COLUMN` / `DROP TABLE` / `RENAME` | Eski sürüm uygulama o adı hâlâ kullanıyorsa anında hata | Contract: önce kodu kes ve yayına al, **sonraki** sürümde düşür |
| `kosulsuz-yazma` | `WHERE`siz `UPDATE`/`DELETE` | Her satıra dokunur, uzun transaction + kilit | Parçalı güncelleme, migration dışında |

**Aynı migration'da yaratılan tabloda hiçbiri geçerli değil.** Yeni ve boş bir tabloda
kilitlenecek satır yok; denetim bu muafiyeti dosya başına uygular.

## ⚠️ `CONCURRENTLY` migration'a yazılamaz

Postgres 16'da ölçüldü (atılabilir konteyner):

```
BEGIN; CREATE INDEX CONCURRENTLY ...; COMMIT;
  -> ERROR: CREATE INDEX CONCURRENTLY cannot run inside a transaction block
transaction DIŞINDA -> çalışıyor
```

Migration dosyasına `CONCURRENTLY` yazıp geçmek migration'ı **kırar**. Büyük bir tabloya
index gerekiyorsa:

1. Index'i elle, transaction dışında uygula:
   `docker compose exec -T postgres psql -U geosaas -d geosaas -c 'CREATE INDEX CONCURRENTLY ...'`
2. Migration'a aynı index'i `IF NOT EXISTS` ile yaz (artık var, anında geçer).
3. Migration dosyasına gerekçesiyle `-- lint-izin: index-kilidi ...` ekle.

## Expand / contract

Bir alanı değiştirmek tek migration'da yapılmaz, **üç yayına** bölünür:

1. **Expand** — yeni alanı ekle (nullable / default'lu). Eski kod çalışmaya devam eder.
2. **Backfill + çift yazım** — kod hem eskiye hem yeniye yazar; veri arka planda taşınır.
3. **Contract** — kod eski alanı hiç kullanmaz hâle geldikten ve yayına alındıktan
   **sonra** alanı düşür.

⚠️ 3. adımı 1. ile aynı yayına koymak, geri alma (rollback) yolunu kapatır: eski sürüme
dönmek istediğinde şema artık onu desteklemiyor olur.

## Yeni migration yazarken

```bash
npx prisma migrate dev --name aciklayici_ad   # yerelde üret
node scripts/migration-lint.mjs               # denetle
npm test                                      # nöbetçi de koşar
```

Denetim bulgu verirse ya güvenli biçime çevir, ya da **uygulamadan önce**
`-- lint-izin: <kod> <gerekçe>` satırını migration dosyasına yaz. Gerekçe en az 15
karakter olmak zorunda; gerekçesiz izin, kapatılmış denetimdir.
