-- Tek çekim yenileme hatırlatmalarının hangi eşiklerinin gönderildiğini tutar.
-- Şekil: { "until": "<planPaidUntil ISO>", "asamalar": [7,3,1,0] }
-- `until` de saklanıyor: müşteri yenileyince planPaidUntil ileri gidiyor ve
-- sayaç sıfırlanmalı, yoksa yenileyen müşteri bir daha hatırlatma almaz.
ALTER TABLE "Workspace" ADD COLUMN "planHatirlatma" JSONB;
