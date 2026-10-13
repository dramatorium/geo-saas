/**
 * /mcp — durumsuz MCP (Streamable HTTP, JSON yanıt). AI ajanları için tek uç.
 * POST: JSON-RPC isteği (tekil veya batch). GET: 405 (SSE akışı yok).
 */

import { Router } from 'express';
import { mcpLimiter } from '../middleware/rateLimiters.js';
import { handleHttpRpc } from '../services/mcp/server.js';

const router = Router();

/* ⚠️⚠️ HIZ SINIRI ŞART, SÜS DEĞİL (08-18 güvenlik denetiminde ölçüldü). Bu uç
   kimliksiz ve `services/mcp/server.js` → `callAudit` her istekte içeriden
   `/api/audit`e TAM BİR SİTE TARAMASI açıyor: dış ağ çekimi, CPU ve motor
   kotası. Sınırsızken iki ayrı sonuç doğuruyordu:
     1) kimliksiz biri sağlayıcı kotamızı ve makineyi tüketebiliyordu,
     2) iç çağrı 127.0.0.1'den geldiği için `/api/audit`in IP anahtarlı 20/dk
        sınırı TÜM MCP trafiğini tek kovaya topluyordu, yani tek saldırgan
        meşru ajan kullanımını herkes için aç bırakıyordu.
   ⚠️ Kimlik EKLENMEDİ bilerek: bu yüzey dış AI ajanları keşfedip çağırsın diye
      public. Çözüm kapıyı kapatmak değil, kovayı daraltmak.
   ⚠️ `router.use` ile İKİ FİİLE DE uygulanıyor (POST ve GET). GET 405 dönüyor
      ama sayılmazsa sınır, fiil değiştirilerek atlatılabilirdi. */
router.use(mcpLimiter);

/* ⚠️⚠️ KOVA TOPLU GÖVDEYLE DELİNİYORDU (08-19'da ölçüldü). Sınırlayıcı isteği
   1 sayıyor; gövde bir DİZİ olduğunda eski kod dizinin tamamını sınırsız ve
   eşzamanlı çalıştırıyordu, yani tek "1 istek" ~9.600 iç taramaya dönüşüyordu.
   Politika (tavan + pahalı girdi sayısı + sıralı işleme) ve gerekçesi
   `services/mcp/server.js` → `handleHttpRpc` üstünde; burası yalnız taşıma.
   ⚠️ Politikayı buraya geri taşıma: rotayı ağsız test etmek için Redis'e bağlı
      sınırlayıcıyı da içe aktarmak gerekir, o yüzden karar saf katmanda. */
router.post('/', async (req, res) => {
  try {
    /* ⚠️ KİMLİK BAŞLIKTAN, GÖVDEDEN DEĞİL. `okami_*` araçları tenant'ın kayıtlı
       ölçümünü okuyor ve `x-edge-key` ile kapıdan geçiyor (doğrulama
       `services/mcp/tenantTools.js` → `verifyEdgeApiKey`). Anahtarı araç
       argümanına koymak onu ajanın konuşma geçmişine ve log'lara düşürürdü;
       başlık `services/observability/urlMask.js` maskeleme listesinde zaten var.
       ⚠️ Anahtarsız istek REDDEDİLMİYOR: `geo_audit` bilerek herkese açık
          kalıyor, yalnız tenant araçları kimlik istiyor. */
    const { status, body } = await handleHttpRpc(req.body, {
      auth: { rawKey: req.get('x-edge-key') || '' },
    });
    return body === null ? res.status(status).end() : res.status(status).json(body);
  } catch {
    return res.status(500).json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } });
  }
});

router.get('/', (_req, res) =>
  res.set('Allow', 'POST').status(405).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Durumsuz MCP: POST kullanın (SSE akışı yok).' } }),
);

export default router;
