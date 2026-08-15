/**
 * Routes — /api/blog
 *
 * İKİ KATMAN, sınırı net:
 *   · `/api/blog/panel/*`  -> ADMIN, taslaklar dâhil yazma/düzenleme/yayınlama
 *   · `/api/blog/*`        -> herkese açık, YALNIZ yayında olanlar (Next çekiyor)
 *
 * ⚠️⚠️ SIRA ÖNEMLİ: `panel` yolları `/:dilim` parametresinden ÖNCE tanımlanmak
 *    zorunda. Sonra tanımlanırsa Express `/api/blog/panel` isteğini
 *    `dilim = "panel"` diye eşler ve panel ucu 404 döner.
 */
import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authenticate, checkRole } from '../middleware/auth.js';
import { dashboardLimiter } from '../middleware/rateLimiters.js';
import {
  listele,
  getir,
  olustur,
  guncelle,
  yayinla,
  yayindanKaldir,
  sil,
  genelListe,
  genelGetir,
} from '../controllers/blogController.js';

const router = Router();

/* ——— PANEL (ADMIN) ——— */
const panel = Router();
panel.use(authenticate);
/* ⚠️ Yazı yazmak ADMIN işi. Rol kapısı burada; panelin arayüzü de kontrol
   ediyor ama o yalnız görünüm, gerçek kapı bu. */
panel.use(checkRole(['ADMIN']));
panel.use(dashboardLimiter);

panel.get('/', asyncHandler(listele));
panel.post('/', asyncHandler(olustur));
panel.get('/:id', asyncHandler(getir));
panel.patch('/:id', asyncHandler(guncelle));
panel.post('/:id/yayinla', asyncHandler(yayinla));
panel.post('/:id/geri-al', asyncHandler(yayindanKaldir));
panel.delete('/:id', asyncHandler(sil));

router.use('/panel', panel);

/* ——— GENEL (Next sunucu tarafında çekiyor) ——— */
router.get('/', asyncHandler(genelListe));
router.get('/:dilim', asyncHandler(genelGetir));

export default router;
