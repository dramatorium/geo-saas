-- DÜŞÜNME JETONU. Canlı ölçümde bulunan bir eksik ölçüm:
--   promptTokenCount 10 · candidatesTokenCount 2 · thoughtsTokenCount 63
--   totalTokenCount 75
-- Maliyet formülü yalnız girdi+çıktı sayıyordu, yani 75 jetonun 12'sini:
-- altı kat eksik. Düşünen modellerde bu jetonlar toplamın çoğunluğu ve
-- sağlayıcı onları ÇIKTI fiyatından faturalandırıyor.
--
-- Ayrı kolon çünkü iki sağlayıcı aynı kavramı farklı muhasebeleştiriyor:
-- Gemini `thoughtsTokenCount`u çıktının DIŞINDA, OpenAI `reasoning_tokens`ı
-- `completion_tokens` İÇİNDE sayıyor.
--
-- Kilit riski YOK: nullable kolon, varsayılansız.
-- Geri alma: ALTER TABLE "LlmCall" DROP COLUMN "dusunceJeton";

-- AlterTable
ALTER TABLE "LlmCall" ADD COLUMN     "dusunceJeton" INTEGER;
