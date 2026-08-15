/**
 * Routes — /api/guncellemeler (changelog)
 *
 * `routes/blog.js` ile AYNI DESEN, gerekçeleri orada:
 *   · `/panel/*` -> ADMIN, taslaklar dâhil
 *   · `/`        -> herkese açık, yalnız yayında olanlar (Next çekiyor)
 *
 * ⚠️ Panel yolu genel yoldan ÖNCE tanımlı olmak zorunda.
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
} from '../controllers/guncellemeController.js';

const router = Router();

const panel = Router();
panel.use(authenticate);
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

router.get('/', asyncHandler(genelListe));

export default router;
