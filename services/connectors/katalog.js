/**
 * ENTEGRASYON KATALOĞU — neyin GERÇEKTEN çalıştığı, neyin sadece planlandığı.
 *
 * ⚠️⚠️ TEK AMACI DÜRÜSTLÜK. Görev tanımının değişmez maddesi: "Planlanmış olarak
 *    gösterilecek, gerçek adapter olmadan aktif sayılmayacak." Bu katalog o
 *    ayrımı TEK YERDE tutuyor; panelde "yakında" yazan bir kutu ile gerçekten
 *    çalışan bir bağlantı aynı listede ama AYNI RENKTE DEĞİL.
 *
 * ⚠️⚠️ "MEVCUT" DURUMU KAYIT DEFTERİNDEN OKUNUYOR, ELLE YAZILMIYOR.
 *    `listConnectors()` gerçekten kayıtlı olanları veriyor; buradaki liste
 *    yalnız PLANLANANLARI ekliyor. Elle "mevcut" yazmak, bir connector
 *    kaldırıldığında katalogda hayalet bırakırdı.
 */

import { listConnectors } from './registry.js';

export const DURUM = Object.freeze({
  MEVCUT: 'MEVCUT',
  PLANLANDI: 'PLANLANDI',
});

/**
 * Henüz adapter'ı OLMAYAN hedefler.
 *
 * ⚠️ Her satırda NEYİN eksik olduğu yazılı: "yakında" demek bilgi vermez,
 *    "OAuth uygulaması yok" verir.
 */
export const PLANLANANLAR = Object.freeze([
  { ad: 'GA4_REPORTING', etiket: 'GA4 raporlama', eksik: 'Google servis hesabı ve raporlama izni' },
  { ad: 'GITHUB', etiket: 'GitHub', eksik: 'GitHub App kurulumu ve depo izni' },
  { ad: 'WEBFLOW', etiket: 'Webflow', eksik: 'OAuth uygulaması ve site izni' },
  { ad: 'FRAMER', etiket: 'Framer', eksik: 'Yayın API erişimi' },
  { ad: 'WIX', etiket: 'Wix', eksik: 'OAuth uygulaması' },
  { ad: 'SANITY', etiket: 'Sanity', eksik: 'Proje jetonu' },
  { ad: 'LINKEDIN', etiket: 'LinkedIn', eksik: 'OAuth uygulaması' },
  { ad: 'X', etiket: 'X', eksik: 'OAuth uygulaması' },
  { ad: 'WHATSAPP', etiket: 'WhatsApp', eksik: 'İşletme hesabı ve şablon onayı' },
  { ad: 'TELEGRAM', etiket: 'Telegram', eksik: 'Bot jetonu' },
  { ad: 'TIKTOK', etiket: 'TikTok', eksik: 'İş ortağı erişimi' },
  { ad: 'INSTAGRAM', etiket: 'Instagram', eksik: 'İşletme hesabı ve inceleme' },
  { ad: 'SLACK', etiket: 'Slack', eksik: 'Uygulama kurulumu' },
]);

/**
 * Katalog.
 *
 * @returns {{mevcut:Array, planlanan:Array, ozet:{mevcut:number, planlanan:number}}}
 */
export function entegrasyonKatalogu({ listeleFn = listConnectors } = {}) {
  const mevcut = listeleFn().map((c) => ({
    ad: c.connectorType,
    etiket: c.connectorType,
    durum: DURUM.MEVCUT,
    surum: c.version || null,
    yetenekler: c.capabilities || {},
  }));

  /* ⚠️ Kayıt defterinde GERÇEKTEN varsa, planlananlardan düşüyor: iki listede
     birden görünen bir hedef, kullanıcıya iki farklı gerçek anlatırdı. */
  const mevcutAdlar = new Set(mevcut.map((m) => m.ad));
  const planlanan = PLANLANANLAR
    .filter((p) => !mevcutAdlar.has(p.ad))

    .map((p) => ({ ...p, durum: DURUM.PLANLANDI, yetenekler: {} }));

  return { mevcut, planlanan, ozet: { mevcut: mevcut.length, planlanan: planlanan.length } };
}

export default { entegrasyonKatalogu, PLANLANANLAR, DURUM };
