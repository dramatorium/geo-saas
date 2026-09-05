/**
 * Skill kütüphanesi uçları.
 *
 * ⚠️⚠️ UYGULANMAMIŞ SKILL LİSTEDEN GİZLENMİYOR. Katalogda adı geçen ama
 *    çalışmayan bir yetenek gizlenirse, ürünün ne yapabildiği ve ne
 *    yapamadığı görünmez olur. Her satır `uygulandi` ve `eksik` taşıyor.
 */

import { AppError } from '../middleware/errorHandler.js';
import { skilleriAra, skillOzeti, skillCalistir, skillAl } from '../services/skills/kayit.js';
import { skillGorunumu, ALANLAR } from '../services/skills/sozlesme.js';

/** GET /api/v1/skills */
export async function listeHandler(req, res) {
  const alan = typeof req.query.alan === 'string' && ALANLAR.includes(req.query.alan) ? req.query.alan : null;
  const skiller = skilleriAra({
    q: typeof req.query.q === 'string' ? req.query.q.slice(0, 200) : '',
    alan,
    yalnizUygulanan: req.query.yalnizUygulanan === 'true',
  });
  return res.status(200).json({ error: false, ozet: skillOzeti(), skiller });
}

/** GET /api/v1/skills/:ad */
export async function detayHandler(req, res) {
  const s = skillAl(String(req.params.ad || ''));
  return res.status(200).json({
    error: false,
    skill: skillGorunumu(s),
    /* ⚠️ Örnekler yalnız GİRDİ tarafını gösteriyor: beklenen çıktıyı yazmak,
       sınanmamış bir vaat olurdu. */
    ornekler: s.ornekler.map((o) => ({ girdi: o.girdi })),
  });
}

/**
 * POST /api/v1/skills/:ad/calistir
 *
 * ⚠️⚠️ POST: bazı skill'ler PARA harcıyor (LLM çağrısı, SERP kotası) ve
 *    veritabanına yazıyor. GET olsaydı bir ön-getirme onları tetiklerdi.
 */
export async function calistirHandler(req, res) {
  const girdi = req.body && typeof req.body === 'object' ? req.body : {};
  if (Object.keys(girdi).length > 40) throw new AppError('Girdi çok fazla alan taşıyor.', 400);
  const sonuc = await skillCalistir(String(req.params.ad || ''), girdi);
  return res.status(200).json({ error: false, ...sonuc });
}

export default { listeHandler, detayHandler, calistirHandler };
