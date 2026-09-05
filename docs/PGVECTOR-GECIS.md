# pgvector geçişi — HAZIR ama UYGULANMADI

Bu dosya, Faz 8'in "PostgreSQL üzerinde pgvector migration'ını hazırla ve Prisma
şemasına entegre et" maddesinin karşılığıdır. Geçiş **hazırlandı, uygulanmadı**
ve sebebi aşağıda.

## Neden bugün uygulanmadı

`prisma/migrations/` altına `CREATE EXTENSION vector` içeren bir migration
koymak, **ilk dağıtımda üretimi kırar**: üretimdeki veritabanı `postgres:16`
resmî imajı ve o imaj eklentiyi taşımıyor. Migration'lar dağıtımda otomatik
koşuyor, yani "hazırlanmış ama çalışmayan" bir migration hazırlık değil,
zamanlanmış bir arıza olurdu.

Geçiş **iki adımlı ve ilk adım altyapı kararı**: veritabanı konteynerinin imajı
değişecek ve konteyner yeniden oluşturulacak. Gerçek müşteri verisi taşıyan bir
veritabanında bu, kullanıcı kararıdır.

## Bugünkü çözüm ve neden yeterli

`KnowledgeChunk.gomme` alanı `Float[]` (double precision[]) ve arama kaba kuvvet
kosinüsle yapılıyor (`services/knowledge/kosinus.js`).

- Ölçülen ölçek: kiracı başına birkaç yüz satır (SSS ~20, içerik ~50-200,
  strateji ~20, izlenen sorgu ~50).
- Bu ölçekte kaba kuvvet kosinüs milisaniyeler sürüyor ve **TAM** sonuç veriyor.
- pgvector'ün asıl getirisi yüz binlerce vektörde **YAKLAŞIK** komşu araması
  (HNSW/IVFFlat), yani bugün elde olandan daha KÖTÜ bir doğrulukla daha hızlı.

**Geçiş eşiği (şemada da yazılı):** kiracı başına ~50.000 satırı ya da arama
gecikmesi p95 > 200 ms'yi geçmek.

## Uygulanacak adımlar (sırayla)

### 1. Veritabanı imajı

`docker-compose.yml`:

```diff
   postgres:
-    image: postgres:16
+    image: pgvector/pgvector:pg16
```

`pgvector/pgvector:pg16` aynı PostgreSQL 16 üzerine kurulu, yani mevcut veri
dizini uyumlu. Yine de **önce yedek**: `scripts/ops/backup-db.sh` çalıştırılıp
`scripts/ops/verify-backup.sh` ile doğrulanmalı.

Konteyner yeniden oluşturulurken kısa bir kesinti olur.

### 2. Migration

`prisma/migrations/<zaman>_pgvector/migration.sql`:

```sql
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE "KnowledgeChunk" ADD COLUMN "gommeVec" vector(384);

-- Mevcut satırları taşı. 384 boyut, MiniLM'in çıktısı.
UPDATE "KnowledgeChunk"
SET "gommeVec" = "gomme"::text::vector
WHERE array_length("gomme", 1) = 384;

-- ⚠️ İNDEKS TAŞIMADAN SONRA: boş tabloda kurulan bir HNSW indeksi işe yaramaz.
CREATE INDEX "KnowledgeChunk_gommeVec_idx"
  ON "KnowledgeChunk" USING hnsw ("gommeVec" vector_cosine_ops);
```

⚠️ `gomme` kolonu **BU ADIMDA SİLİNMEZ**. İki sürüm birlikte yaşayacak ki geri
dönüş mümkün olsun; silme ayrı ve sonraki bir migration'ın işi.

### 3. Prisma şeması

```prisma
model KnowledgeChunk {
  // ...
  gomme       Float[]
  /// pgvector kolonu. Prisma native tipi bilmiyor; `Unsupported` ile geçiliyor
  /// ve sorgu `$queryRaw` ile yapılıyor.
  gommeVec    Unsupported("vector(384)")?
}
```

⚠️ `Unsupported` bir kolon Prisma'nın `select`/`where` üretiminde YOK; arama
`$queryRaw` yazmayı gerektiriyor. Bu, bugünkü saf JS kosinüsün kaybedilmesi
demek ve o fonksiyonun testleri de o gün taşınmalı.

### 4. Kod

`services/knowledge/arama.js` içindeki aday çekme + `enBenzerler` çağrısı, tek
bir `$queryRaw` ile değişir:

```sql
SELECT id, kaynak, "kaynakId", baslik, metin,
       1 - ("gommeVec" <=> $1::vector) AS benzerlik
FROM "KnowledgeChunk"
WHERE "tenantId" = $2 AND "gommeModeli" = $3
ORDER BY "gommeVec" <=> $1::vector
LIMIT $4;
```

⚠️⚠️ `tenantId` süzgeci **sorguda kalmak zorunda**. Ham SQL'e geçerken en kolay
kaybedilen şey kiracı kapsamıdır ve bu depoda o, en yüksek etkili hata sınıfı.
`test/kiraci-izolasyon-invariant.test.js` ham SQL'i göremez; geçiş yapılırken
o sorgu için ayrı bir kapsam testi yazılmalı.

⚠️ `gommeModeli` süzgeci de kalmalı: farklı modelle üretilmiş vektörlerin
benzerliği sayı üretir ama anlamsızdır.

### 5. Geri dönüş

`gomme` kolonu durduğu sürece geri dönüş, kodu eski hâline almak ve imajı geri
çevirmekten ibaret. `gommeVec` kolonu ve indeks kalabilir; kimseye zararı yok.

## Karar bekleyen

Bu geçiş **kullanıcı kararı**: canlı veritabanı konteynerinin imajı değişecek ve
kısa bir kesinti olacak. Bugünkü ölçekte ölçülmüş bir hız sorunu **yok**.
