/**
 * Controllers Layer — Panel içi destek/iletişim formu.
 *
 * ⚠️⚠️ NEDEN `contactController` YENİDEN KULLANILMADI (09-03 kullanıcı isteği:
 *    "panelde iletişime geçince landingdeki iletişime gitmesin, panel içindeki
 *    iletişim formu olsun"). İki form aynı kutuya düşüyor ama HUKUKİ SEBEPLERİ
 *    FARKLI ve bu farkı silmek yanlış beyan olurdu:
 *      · Landing formunda karşıda ANONİM bir ziyaretçi var, ilk kez kişisel
 *        veri bırakıyor; işleme sebebi AÇIK RIZA ve bu yüzden `contactHandler`
 *        `consent` alanını ZORUNLU tutuyor.
 *      · Panelde ad ve e-posta ZATEN hesapta ve SÖZLEŞMENİN İFASI sebebine
 *        dayanıyor. Müşteriden yeniden "rıza" istemek işleme sebebini yanlış
 *        beyan etmek olurdu; arka planda `consent:true` göndermek ise
 *        kullanıcının vermediği bir onayı uydurmak. İkisi de kabul edilemez.
 *    Bu yüzden ayrı, KİMLİK DOĞRULAMALI bir uç: kimlik oturumdan geliyor,
 *    kullanıcı yalnız konu ve mesaj yazıyor.
 *
 * ⚠️ SPAM SAVUNMASI FARKLI VE DAHA UCUZ: landing ucu honeypot + geçici e-posta
 *    guard'ı + IP limiti taşıyor çünkü herkese açık. Burada kapı zaten
 *    `authenticate`; doğrulanmış e-postası olan bir müşteri yazıyor. Geçici
 *    e-posta guard'ını tekrar koşturmak anlamsız (o adres kayıt anında zaten
 *    elendi) ve her destek mesajında dış API'yi boşuna tüketirdi.
 *
 * ⚠️ SMTP yoksa PATLAMAZ: `sendRawEmail` yapılandırma eksikse loglayıp
 *    {delivered:false} dönüyor. Kullanıcıya başarı gösteriyoruz ama yanıtta
 *    `delivered` taşınıyor; panel bunu okuyup "e-posta ile de yaz" diyor.
 *    Aynı dürüstlük kuralı `contactController`da da var.
 */

import { AppError } from '../middleware/errorHandler.js';
import prisma from '../services/db/prisma.js';
import { sendRawEmail } from '../services/mailer.js';
import logger from '../services/logger.js';
import env from '../config/env.js';

const LIMITS = { message: 4000, topic: 40 };

/* Panel formundaki konu seçenekleri. Landing'inkinden AYRI küme, bilerek:
   orada satış öncesi sorular var ("Durum tespiti", "Ajans / white-label"),
   burada yazan kişi ZATEN müşteri ve derdi farklı. */
const KONULAR = new Map([
  ['destek', 'Teknik destek'],
  ['fatura', 'Fatura ve abonelik'],
  ['veri', 'Ölçüm / veri sorusu'],
  ['ozellik', 'Özellik isteği'],
  ['diger', 'Diğer'],
]);

/** Panelin gösterebilmesi için konu listesi (tek kaynak burası). */
export async function supportKonulari(_req, res) {
  return res.status(200).json({
    error: false,
    konular: Array.from(KONULAR, ([deger, etiket]) => ({ deger, etiket })),
  });
}

function govdeDogrula(body) {
  const veri = body && typeof body === 'object' ? body : {};
  const message = String(veri.message || '').trim().slice(0, LIMITS.message);
  const konuAnahtari = String(veri.topic || '').trim().slice(0, LIMITS.topic);

  /* ⚠️ Alt sınır 10 karakter, landing formuyla AYNI: "selam" gibi bir mesaj
     gelen kutusunda ne sorulduğunu söylemiyor ve gidiş-dönüş üretiyor. */
  if (!message || message.length < 10) {
    throw new AppError('Mesaj çok kısa, birkaç cümle yazar mısın?', 400);
  }
  return {
    message,
    /* Bilinmeyen anahtar sessizce "Diğer"e düşüyor: gelen kutusunda konu
       kolonunun boş kalmasındansa genel etiket iyidir. */
    topic: KONULAR.get(konuAnahtari) || KONULAR.get('diger'),
  };
}

function postaKur({ email, konu, mesaj, plan, siteler }) {
  const satirlar = [
    ['E-posta', email],
    ['Konu', konu],
    ['Plan', plan || '—'],
    ['Siteler', siteler && siteler.length ? siteler.join(', ') : '—'],
  ];
  const text = [...satirlar.map(([k, v]) => `${k}: ${v}`), '', 'Mesaj:', mesaj].join('\n');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
  ));
  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;font-size:15px;line-height:1.55;color:#241a12">
      <p style="margin:0 0 16px"><strong>Panel içi destek formu</strong></p>
      <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:18px">
        ${satirlar.map(([k, v]) => `
          <tr>
            <td style="padding:4px 14px 4px 0;color:#6b6257;white-space:nowrap">${esc(k)}</td>
            <td style="padding:4px 0"><strong>${esc(v)}</strong></td>
          </tr>`).join('')}
      </table>
      <div style="white-space:pre-wrap">${esc(mesaj)}</div>
    </div>`;
  return { text, html };
}

/**
 * Panel içi destek mesajı. Kimlik OTURUMDAN gelir, gövdeden DEĞİL.
 *
 * ⚠️⚠️ E-POSTA GÖVDEDEN OKUNMUYOR VE OKUNMAMALI. `req.user.email` oturumdan
 *    geliyor; gövdeye güvenmek, herhangi bir müşterinin başkasının adresiyle
 *    destek talebi açmasına izin verirdi (gelen kutusunda kimden geldiği
 *    yanlış görünür ve yanıt yanlış kişiye gider).
 */
export async function supportGonder(req, res) {
  const { message, topic } = govdeDogrula(req.body);
  const email = req.user?.email;
  if (!email) throw new AppError('Oturum bilgisi okunamadı.', 401);

  /* Gelen kutusuna BAĞLAM: plan ve site listesi. Bunlar olmadan operatör her
     destek mesajında panele girip kim olduğuna bakmak zorunda kalıyor.
     ⚠️ ASLA FIRLATMAZ: veritabanı okunamazsa mesaj yine gidiyor, yalnız
        bağlam satırları "—" kalıyor. Destek talebini düşürmek en kötü sonuç. */
  let plan = null;
  let siteler = [];
  try {
    if (req.user.workspaceId) {
      const ws = await prisma.workspace.findUnique({
        where: { id: req.user.workspaceId },
        select: { plan: true, tenants: { select: { url: true }, take: 5 } },
      });
      plan = ws?.plan || null;
      siteler = (ws?.tenants || []).map((t) => t.url).filter(Boolean);
    }
  } catch (err) {
    logger.warn('[support] bağlam okunamadı, mesaj bağlamsız gidiyor', { error: err.message });
  }

  const { text, html } = postaKur({ email, konu: topic, mesaj: message, plan, siteler });
  const sonuc = await sendRawEmail({
    to: env.CONTACT_INBOX,
    subject: `Okami panel — ${topic} · ${email}`,
    text,
    html,
    purpose: 'panel-support',
    /* ⚠️ Operatör "Yanıtla" deyince müşteriye gitsin; `MAIL_FROM` bizim
       gönderen adresimiz, oraya yanıtlamak mesajı kendimize yollardı. */
    replyTo: email,
  });

  /* SMTP var ama gönderim patladıysa başarı gösteremeyiz (landing ucuyla aynı
     kural): kullanıcı yazdığını gitti sanıp beklerdi. */
  if (sonuc.configured && !sonuc.delivered) {
    throw new AppError('Mesaj şu an gönderilemedi. Doğrudan info@okamihub.com adresine yazabilirsin.', 502);
  }

  logger.info('[support] panel mesajı alındı', { topic, delivered: sonuc.delivered });
  return res.status(200).json({ error: false, delivered: Boolean(sonuc.delivered) });
}

export default { supportGonder, supportKonulari };
