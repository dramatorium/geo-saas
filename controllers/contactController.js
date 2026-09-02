/**
 * Controllers Layer — İletişim / "Görüşme al" formu
 *
 * Landing'deki #iletisim formunun tek ucu. Oturumsuz ve public: doğrulama
 * burada biter, mesaj CONTACT_INBOX'a e-posta olarak düşer.
 *
 * ⚠️ SMTP yoksa PATLAMAZ: sendRawEmail yapılandırma eksikse mesajı loglayıp
 * {delivered:false} döner. Bu durumda kullanıcıya yine de başarı gösteriyoruz
 * ama yanıtta delivered:false taşıyoruz — form "gitti" deyip sessizce kaybolan
 * bir kutu olmasın, log üzerinden kurtarılabilsin (geliştirme ortamının hâli).
 *
 * Spam: CAPTCHA yok (üçüncü taraf istemiyoruz). Yerine (a) honeypot alanı,
 * (b) rate limit (routes/api.js writeLimiter, IP başına 20),
 * (c) GEÇİCİ E-POSTA GUARD'I — aşağıda.
 *
 * ⚠️ GEÇİCİ/TEK-KULLANIMLIK E-POSTA ENGELİ, KAYIT AKIŞIYLA AYNI GUARD'I
 *    KULLANIYOR (services/auth/emailGuard.js · validateRegistrationEmail).
 *    İkinci bir liste YAZILMADI: iki kopya kaçınılmaz olarak ayrışır ve
 *    kayıtta engellenen domain iletişimden sızar. Katmanlar guard'ın içinde:
 *    format → otomatik kara liste (BlockedEmailDomain) → offline ~121k
 *    disposable listesi + EXTRA_BLOCKED_EMAIL_DOMAINS → validator.pizza
 *    API (fail-open) → opsiyonel MX. Env anahtarları da ortak
 *    (BLOCK_DISPOSABLE_EMAILS · EMAIL_DISPOSABLE_API · REQUIRE_EMAIL_MX).
 *    ⚠️ SIRA ÖNEMLİ: guard HONEYPOT'TAN SONRA çağrılıyor. Önce çağrılsaydı
 *       her bot isteği dış API'yi tetikleyip hem kotayı hem gecikmeyi
 *       boşa harcardı.
 *    ⚠️ redisCache STATİK import EDİLMİYOR (dinamik) — paylaşılan bağlantı
 *       modülleri test alt-sürecini asıyor; authController'da da aynı not var.
 */

import { AppError } from '../middleware/errorHandler.js';
import { metaOlayiIlet, OLAYLAR } from '../services/attribution/metaCapi.js';
import { validateRegistrationEmail } from '../services/auth/emailGuard.js';
import { isDomainBlocked } from '../services/auth/junkCleanup.js';
import prisma from '../services/db/prisma.js';
import { sendRawEmail } from '../services/mailer.js';
import logger from '../services/logger.js';
import env from '../config/env.js';

const LIMITS = {
  name: 80,
  email: 160,
  // Telefon: landing formunda İSTEĞE BAĞLI alan. Serbest metin olarak
  // saklanıyor — ülke kodu, boşluk, parantez biçimleri normalize EDİLMİYOR;
  // insan okuyacak, makine değil.
  phone: 40,
  company: 120,
  website: 200,
  message: 4000,
};

// Formdaki "ne konuşmak istiyorsun" seçenekleri. Serbest metin DEĞİL: gelen
// kutusunda konuyu tek bakışta ayırmak için sabit küme; bilinmeyen değer boşa düşer.
const TOPICS = new Map([
  ['durum-tespiti', 'Durum tespiti (tek seferlik denetim)'],
  ['surekli', 'Sürekli çalışma (aylık ölçüm + deploy)'],
  ['ajans', 'Ajans / white-label'],
  ['diger', 'Diğer'],
]);

function str(value, max) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

/**
 * E-posta doğrulaması bilerek GEVŞEK: tek @ + noktalı alan adı. RFC'ye tam
 * uyan regex'ler pratikte geçerli adresleri eliyor ve bir iletişim formunda
 * yanlış-negatif, yanlış-pozitiften çok daha pahalı (kaybedilen müşteri).
 */
function looksLikeEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

function validateBody(body) {
  const data = body && typeof body === 'object' ? body : {};

  // Honeypot: gerçek kullanıcı bu alanı göremez (CSS ile gizli), bot doldurur.
  // Doldurulmuşsa 200 dönüp SESSİZCE atıyoruz — hata verirsek bot alanı öğrenir.
  const trap = str(data.website2, 100);

  const name = str(data.name, LIMITS.name);
  const email = str(data.email, LIMITS.email);
  const company = str(data.company, LIMITS.company);
  const website = str(data.website, LIMITS.website);
  const message = str(data.message, LIMITS.message);
  const phone = str(data.phone, LIMITS.phone);
  const topicKey = str(data.topic, 40);
  /* ⚠️ META TEKİLLEŞTİRME KİMLİĞİ: TARAYICI ÜRETİR, BURASI YALNIZ TAŞIR.
     `public/cerez.js` -> `okamiCerez.olayKimligi()` üretiyor ve aynı dizgeyi
     hem `fbq('track','Lead',…,{eventID})` çağrısına hem bu gövdeye koyuyor.
     İki taraf aynı kimliği taşımazsa Meta olayları eşleştiremez ve TEK lead
     İKİ dönüşüm sayılır; teklif optimizasyonu doğrudan bundan etkilenir.
     ⚠️ DOĞRULAMASI YOK VE BOŞ GEÇEBİLİR, bilerek: rıza verilmemişse tarayıcı
        kanalı hiç çalışmıyor, o zaman tekilleştirilecek ikinci olay da yok.
        Zorunlu kılmak, pikseli engellenmiş ziyaretçinin formunu 400'e
        düşürürdü. Ölçüm hiçbir koşulda formu bozmaz.
     ⚠️ 64 karakter Meta'nın `event_id` sınırı. */
  const olayKimligi = str(data.olayKimligi, 64);
  const consent = data.consent === true || data.consent === 'true' || data.consent === 'on';

  if (!name || name.length < 2) {
    throw new AppError('Adını yazar mısın?', 400);
  }
  /* ⚠️⚠️ 2026-08-28: E-POSTA ARTIK ZORUNLU DEĞİL (kullanıcı, PC tasarım
     geri bildirimi sayfa 12): "E-Posta zorunlu olmamalı. Ya telefon
     (whatsapp) yada email ile iletişime geçilebilmeli, isteğe bağlı."
     Kural: İKİSİNDEN EN AZ BİRİ. Hiçbiri yoksa mesaja dönüş yapmanın yolu
     kalmıyor, o yüzden "ikisi de boş" hâlâ hata.
     ⚠️ E-posta VARSA biçimi yine denetleniyor; boşsa denetim atlanıyor.
        `looksLikeEmail('')` false döndüğü için koşulu ayırmak ŞART, yoksa
        boş e-posta "geçersiz" sayılıp telefonla gönderim engellenirdi. */
  if (!email && !phone) {
    throw new AppError('E-posta adresi ya da telefon numarasından en az birini yazar mısın?', 400);
  }
  if (email && !looksLikeEmail(email)) {
    throw new AppError('E-posta adresi geçerli görünmüyor.', 400);
  }
  if (!message || message.length < 10) {
    throw new AppError('Mesaj çok kısa — birkaç cümle yazabilir misin?', 400);
  }
  if (!consent) {
    throw new AppError('Devam etmek için KVKK aydınlatma metnini onaylaman gerekiyor.', 400);
  }

  return {
    trap,
    name,
    email,
    company,
    website,
    phone,
    message,
    topic: TOPICS.get(topicKey) || TOPICS.get('diger'),
    olayKimligi,
  };
}

function buildMail({ name, email, phone, company, website, message, topic }) {
  const rows = [
    ['Ad', name],
    ['E-posta', email],
    ['Telefon', phone || '—'],
    ['Şirket', company || '—'],
    ['Site', website || '—'],
    ['Konu', topic],
  ];

  const text = [
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    'Mesaj:',
    message,
  ].join('\n');

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
  ));

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;font-size:15px;line-height:1.55;color:#241a12">
      <p style="margin:0 0 16px"><strong>Landing iletişim formu</strong></p>
      <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:18px">
        ${rows.map(([k, v]) => `
          <tr>
            <td style="padding:4px 16px 4px 0;color:#6b5b4c">${esc(k)}</td>
            <td style="padding:4px 0"><strong>${esc(v)}</strong></td>
          </tr>`).join('')}
      </table>
      <p style="margin:0 0 6px;color:#6b5b4c">Mesaj:</p>
      <p style="margin:0;white-space:pre-wrap">${esc(message)}</p>
    </div>`;

  return { text, html };
}

export async function contactHandler(req, res) {
  const data = validateBody(req.body);

  // Honeypot dolu → bota "başarılı" de, hiçbir şey gönderme.
  if (data.trap) {
    logger.info('[contact] honeypot tetiklendi, mesaj atıldı', { email: data.email });
    return res.status(200).json({ error: false, delivered: false, skipped: true });
  }

  // ——— Geçici e-posta guard'ı (kayıt akışıyla aynı) ———
  const useApi = env.EMAIL_DISPOSABLE_API === 'true';
  let emailCache;
  if (useApi) {
    const { cacheGet, cacheSet } = await import('../services/cache/redisCache.js');
    emailCache = { get: (k) => cacheGet(k), set: (k, v) => cacheSet(k, v, 7 * 24 * 3600) };
  }
  /* ⚠️ GUARD YALNIZ E-POSTA VARSA KOŞUYOR. `validateRegistrationEmail('')`
     boş adresi "geçersiz" sayıp telefonla gelen mesajı 400'e düşürürdü —
     yani yukarıdaki kuralı sessizce iptal ederdi. */
  const emailCheck = data.email
    ? await validateRegistrationEmail(data.email, {
    blockDisposable: env.BLOCK_DISPOSABLE_EMAILS === 'true',
    extraBlocked: env.EXTRA_BLOCKED_EMAIL_DOMAINS ? env.EXTRA_BLOCKED_EMAIL_DOMAINS.split(',') : [],
    requireMx: env.REQUIRE_EMAIL_MX === 'true',
    useApi,
    apiUrl: env.EMAIL_DISPOSABLE_API_URL || undefined,
    cache: emailCache,
        blockedDomainCheck: (d) => isDomainBlocked(d, prisma),
      })
    : { ok: true };
  if (!emailCheck.ok) throw new AppError(emailCheck.message, 400, { code: emailCheck.code });

  const { text, html } = buildMail(data);
  const result = await sendRawEmail({
    to: env.CONTACT_INBOX,
    subject: `Okami — ${data.topic} · ${data.name}${data.company ? ` (${data.company})` : ''}`,
    text,
    html,
    purpose: 'contact-form',
  });

  if (result.configured && !result.delivered) {
    // SMTP var ama gönderim patladı → bunu başarı diye gösteremeyiz.
    throw new AppError('Mesaj şu an gönderilemedi. Doğrudan info@okamihub.com adresine yazabilirsin.', 502);
  }

  logger.info('[contact] form mesajı alındı', {
    email: data.email,
    topic: data.topic,
    delivered: result.delivered,
  });

  /* ——— META DÖNÜŞÜMÜ (Lead) ———
     ⚠️⚠️ `await` YOK VE OLMAYACAK. Formun yanıtı Meta'nın gecikmesine
        bağlanamaz; `graph.facebook.com` yavaşlarsa kullanıcı dönen çarkı
        izler. `metaOlayiIlet` zaten fırlatmıyor ama `.catch` yine de duruyor:
        `catch`siz bir reddedilen söz Node'da süreci düşürebiliyor.
     ⚠️ HONEYPOT'TAN VE E-POSTA GUARD'INDAN SONRA: bot mesajları ve tek
        kullanımlık adresler buraya hiç ulaşmıyor, yani reklam hesabına çöp
        dönüşüm yazılmıyor. Sırayı öne alma.
     ⚠️ RIZA KAPISI ÇAĞRILAN TARAFTA (`metaCapi.rizaVarMi`, `okami_cerez`
        çerezini okuyor). Burada ikinci bir bayrak TUTMA; iki kaynak ayrışır. */
  metaOlayiIlet({
    req,
    olay: OLAYLAR.ILGI,
    olayKimligi: data.olayKimligi || null,
    eposta: data.email,
    telefon: data.phone,
    /* ⚠️ Form tek "ad" alanı taşıyor (ad + soyad birlikte yazılıyor). İlk
       kelime ad, kalanı soyad sayılıyor; tek kelimeyse soyad boş gidiyor.
       Meta hash'i eşleşmezse alanı yok sayıyor, yani yanlış bölme ölçümü
       bozmuyor, yalnız o alandan kazanç sağlamıyor. */
    ad: String(data.name || '').trim().split(/\s+/)[0],
    soyad: String(data.name || '').trim().split(/\s+/).slice(1).join(' '),
    ozelVeri: { content_name: data.topic },
  }).catch(() => {});

  return res.status(200).json({ error: false, delivered: Boolean(result.delivered) });
}

export default { contactHandler };
