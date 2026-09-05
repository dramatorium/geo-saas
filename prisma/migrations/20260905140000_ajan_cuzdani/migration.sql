-- AJAN CÜZDANI: otonom harcamanın tavanı ve durdurma anahtarı.
--
-- ⚠️ İkinci muhasebe defteri DEĞİL. Harcamanın kendisi `LlmCall`da duruyor;
-- burada tutulan tek şey POLİTİKA (tavanlar, durdurma, kimin ne zaman
-- değiştirdiği). Harcamayı ikinci bir tabloya da yazmak, aynı parayı iki yerde
-- saymak ve iki sayının er ya da geç ayrışması olurdu.
--
-- Bu bir ödeme sistemi değil: gerçek para hareketi, kart ya da dış ödeme kanalı
-- yok. Sınırlanan şey bizim sağlayıcıya ödediğimiz LLM maliyeti.
CREATE TABLE "AgentWallet" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "gunlukTavanMikroUsd" INTEGER,
    "aylikTavanMikroUsd" INTEGER,
    "durduruldu" BOOLEAN NOT NULL DEFAULT false,
    "durdurmaGerekcesi" TEXT,
    "durduranId" TEXT,
    "durdurmaAni" TIMESTAMP(3),
    "bilinmeyenMaliyet" TEXT NOT NULL DEFAULT 'UYAR',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentWallet_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AgentWallet_workspaceId_key" ON "AgentWallet"("workspaceId");

ALTER TABLE "AgentWallet" ADD CONSTRAINT "AgentWallet_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
