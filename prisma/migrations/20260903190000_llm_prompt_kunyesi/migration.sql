-- LLM çağrısına PROMPT KÜNYESİ. Faz 0 boşluk 2: şemada `promptVersion` /
-- `skillVersion` için sıfır eşleşme vardı, yani bir taslağın kalitesi düştüğünde
-- "bunu hangi prompt sürümü yazdı" sorusu cevaplanamıyordu.
--
-- Kilit riski YOK: iki nullable kolon, varsayılansız (docs/MIGRATIONS.md
-- "zorunlu-kolon" kuralı yalnız NOT NULL + DEFAULT'suz kolonlar için geçerli).
-- Mevcut satırlar `null` kalır ve bu DOĞRU: o çağrılar gerçekten künyesiz yapıldı,
-- geriye dönük bir ad uydurmak kaydı yalancı yapardı.
--
-- Geri alma: ALTER TABLE "LlmCall" DROP COLUMN "promptAdi", DROP COLUMN "promptSurumu";

-- AlterTable
ALTER TABLE "LlmCall" ADD COLUMN     "promptAdi" TEXT,
ADD COLUMN     "promptSurumu" INTEGER;
