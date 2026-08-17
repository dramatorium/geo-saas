/**
 * REVISION durum makinesi — içerik önerisinin olgunluğu.
 *
 *   DRAFT → REVIEW_REQUIRED → APPROVED → SUPERSEDED
 *
 * ⚠️⚠️ DELIVERED / LIVE / VERIFIED BURADA YOKTUR VE ASLA EKLENMEYECEK.
 *    Bir revision "teslim edilmiş" olmaz. Teslim edilen şey, o revision'ın BİR
 *    HEDEFE yapılan dağıtımıdır (ContentDeployment). Aynı revision aynı anda
 *    WordPress'e DELIVERED, Edge'e LIVE, manuel hedefte PENDING olabilir; tek
 *    bir revision alanı bu üç gerçeği aynı anda taşıyamaz.
 *
 * ⚠️ ATLAMA YOK: DRAFT'tan doğrudan APPROVED'a geçilemez. "İncelendi" adımı
 *    ürünün insan-onayı sözü; onu opsiyonel yapmak AI çıktısının incelenmeden
 *    onaylanmasına kapı açardı.
 *
 * ⚠️ GERİ DÖNÜŞ YOK: REVIEW_REQUIRED → DRAFT bilerek kapalı. Bir öneri
 *    beğenilmediğinde düzenlenmez, YENİ revision açılır. Böylece
 *    `revisionNumber` gerçek bir tarih çizgisi kalır ve "onayladığım metin
 *    sonradan değişti mi" sorusunun cevabı her zaman hayırdır.
 *
 * ONAY KAPISI (durum tablosunda DEĞİL, revisionService içinde):
 *    APPROVED'a geçiş için `validationState === 'PASSED'` ŞART. Durum tablosu
 *    bunu bilemez; bkz. services/studio/revisionService.js → approveRevision.
 */

import { createStateMachine } from './stateMachine.js';

export const REVISION_STATES = Object.freeze([
  'DRAFT',
  'REVIEW_REQUIRED',
  'APPROVED',
  'SUPERSEDED',
]);

export const revisionMachine = createStateMachine({
  name: 'revision',
  initial: 'DRAFT',
  states: REVISION_STATES,
  transitions: {
    DRAFT: ['REVIEW_REQUIRED'],
    REVIEW_REQUIRED: ['APPROVED'],
    APPROVED: ['SUPERSEDED'],
    SUPERSEDED: [],
  },
});

/**
 * Ürün yüzeyindeki rozet: persistence state'i + KAYNAĞI birleştirir.
 *
 * AI'ın ürettiği ilk taslak veritabanında DRAFT'tır (ayrı bir durum açmak
 * geçiş tablosunu ikiye katlardı), ama kullanıcı "bunu makine yazdı"yı görmek
 * zorunda. Kaynak `ContentRevision.origin` alanında ayrı yaşar.
 */
/* ⚠️⚠️ `revisionSurfaceLabel` 08-17'de SİLİNDİ ve bu BİLİNÇLİ BİR ÜRÜN KARARI.
   Sunucuda hiçbir yerden çağrılmıyordu (testi dışında), yani hiç çalışmamış bir
   kuraldı: "DRAFT + GENERATED_DRAFT -> GENERATED_DRAFT, ama APPROVED olduktan
   SONRA rozet kaynağı değil DURUMU gösterir".
   Panel ise başka ve DAHA İYİ bir tasarım uyguluyor: durum rozeti (Taslak /
   İncelemede / Onaylandı) ile "AI üretimi" köken işareti AYRI iki öğe, ve köken
   işareti onaydan SONRA da görünür kalıyor.
   Dürüstlük iddiası olan bir üründe içeriğin AI ürettiği bilgisinin onayla
   birlikte kaybolması yanlış olurdu; panelinki tek etiketli eski tasarımı
   geçersiz kılıyor. İki kuralın ikisini birden tutmak, biri hiç çalışmazken,
   ayrıştıkları gün fark edilmeyecek bir tutarsızlık demekti.
   Sunucu yanıtına etiket eklemek gerekirse burada yeniden yazılır ve panel de
   ONA bağlanır; ikisi birden var olmaz. */

export default { REVISION_STATES, revisionMachine };
