/**
 * DEĞİŞİKLİK DEFTERİNİN ÜRETKEN GÖRÜNÜMÜ.
 *
 * ⚠️⚠️ BU DOSYA DA BİR BOŞLUĞU KAPATIYOR. `services/ui/gorunumSemasi.js`e beş
 *    yeni bileşen eklendi (tablo, sütun grafik, zaman serisi, karşılaştırma,
 *    boş durum), panel hepsini çizmeyi biliyor, ama HİÇBİRİNİ ÜRETEN YOKTU;
 *    yani müşteri ekranda tablo görmüyordu. Bu depoda dokuz kez yakalanan
 *    sınıfın bir biçimi: parça hazır, çağıran yok.
 *
 * ⚠️⚠️ HTML ÜRETİLMİYOR. Çıktı kapalı bileşen sözlüğünden düğümler; panel
 *    onları `createElement` ile çiziyor. Burada HTML üretmek, panelin
 *    `innerHTML` kullanmasını gerektirirdi ve o yol bu üründe kapalı.
 *
 * ⚠️⚠️ İKİNCİ BİR OKUMA MODELİ KURULMADI. Sayılar `ozet()`ten geliyor; burada
 *    yeniden sorgu yazmak, aynı gerçeğin ikinci kaydı ve zamanla iki farklı
 *    cevap demekti.
 *
 * ⚠️⚠️ "UYGULANDI" İLE "DOĞRULANDI" AYRI GÖSTERİLİYOR ve bu görünümün asıl
 *    varlık sebebi. İkisini toplayıp tek sayı basmak, canlıda hiç ölçülmemiş
 *    bir yazımı ölçülmüş gibi sunmak olurdu; bu ürünün tek ayırt edici
 *    iddiası tam olarak bu ayrım.
 */

import { ozet } from './degisiklik.js';
import { DURUM } from './degisiklik.js';
import { KADEME, POLITIKA } from './risk.js';
import { gorunumuDogrula } from '../ui/gorunumSemasi.js';

/** Durumların insan okur adları. Panel serbest metin üretmiyor. */
const DURUM_ADI = Object.freeze({
  [DURUM.ONERILDI]: 'Öneri',
  [DURUM.ONAYLI]: 'Onaylı',
  [DURUM.UYGULANDI]: 'Uygulandı',
  [DURUM.DOGRULANDI]: 'Canlıda doğrulandı',
  [DURUM.GERI_ALINDI]: 'Geri alındı',
  [DURUM.BASARISIZ]: 'Başarısız',
  [DURUM.REDDEDILDI]: 'Reddedildi',
});

/**
 * Kademe satırı: sayı + o kademenin ne demek olduğu.
 *
 * ⚠️ Politika `risk.js`ten okunuyor, burada ikinci bir tablo yazılmıyor:
 *    kademe 2'nin onay gerektirdiği tek yerde tanımlı kalmalı.
 */
function kademeSatirlari(kademeler) {
  return Object.values(KADEME).map((k) => {
    const p = POLITIKA[k];
    return [p.ad, kademeler?.[k] ?? 0, p.insanOnayi ? 'Onayınız gerekiyor' : 'Onay gerekmiyor'];
  });
}

/**
 * Defterin panel görünümünü üretir.
 *
 * @returns {{gorunum:Array, atilan:number, kirpildi:boolean, ozet:object}}
 */
export async function degisiklikGorunumu({ tenantId, db = undefined } = {}) {
  const o = await ozet(db ? { tenantId, db } : { tenantId });

  /* ⚠️⚠️ HİÇ KAYIT YOKKEN BOŞ TABLO ÇİZİLMİYOR, SEBEBİ SÖYLENİYOR. Sıfırlarla
     dolu bir tablo "ölçtük ve hepsi sıfır" gibi okunur; oysa henüz hiç öneri
     üretilmemiş olabilir. `bosDurum.sebep` bu ikisini ayırıyor ve sözlük
     bilinmeyen sebebi VARSAYILANA DÜŞÜRMÜYOR, düğümü reddediyor. */
  if (!o.toplam) {
    return paketle([
      {
        tur: 'bosDurum',
        baslik: 'Henüz düzeltme kaydı yok',
        sebep: 'veriYok',
        aciklama: 'Site yapısı ölçümü koştuktan sonra buraya öneriler düşer.',
      },
    ], o);
  }

  /* ⚠️⚠️ BAŞLIK DÜĞÜMÜ YOK, BİLEREK (2026-09-06). Bu görünümün tek tüketicisi
     panelin Dağıtım ekranındaki kart ve o kart başlığı ZATEN basıyor
     (`panel/08e-dagitim.js` → `<h3>Sayfa düzeltmeleri</h3>`); buraya da
     koymak ekranda aynı başlığı ÜST ÜSTE İKİ KEZ yazdırıyordu (canlı ekran
     görüntüsüyle ölçüldü).
     ⚠️ Kaldırılan taraf SUNUCU, panel değil: kartın kendi başlığı `card-h`
        düzenini ve yanındaki özet alanını taşıyor; onu silmek kartı kardeş
        kartlardan görsel olarak koparırdı. */
  const dugumler = [
    { tur: 'paragraf', metin: o.not },
  ];

  /* ⚠️⚠️ ASIL AYRIM: yazıldı mı, yoksa canlıda ölçüldü mü. `iyiYon: 'artis'`
     çünkü doğrulanmış sayısının artması iyi; sözlük yön SÖYLENMEDEN renk
     vermiyor ve bu bilerek (artış her zaman iyi değil). */
  dugumler.push({
    tur: 'karsilastirma',
    etiket: 'Yazıldı, sonra canlıda ölçüldü',
    oncekiEtiket: 'Uygulandı',
    sonrakiEtiket: 'Canlıda doğrulandı',
    onceki: o.durumlar[DURUM.UYGULANDI] ?? 0,
    sonraki: o.durumlar[DURUM.DOGRULANDI] ?? 0,
    iyiYon: 'artis',
  });

  dugumler.push({
    tur: 'tablo',
    baslik: 'Duruma göre',
    basliklar: ['Durum', 'Adet'],
    satirlar: Object.entries(DURUM_ADI)
      .map(([kod, ad]) => [ad, o.durumlar[kod] ?? 0])
      /* ⚠️ Sıfır satırlar GİZLENMİYOR: "reddedilen yok" bilgisi de bilgidir ve
         satırın kaybolması, o durumun hiç var olmadığı izlenimi verirdi. */
      .filter(() => true),
  });

  dugumler.push({
    tur: 'tablo',
    baslik: 'Risk kademesine göre',
    not: 'Kademe, bir değişikliğin sayfayı bozma ihtimalini söylüyor.',
    basliklar: ['Kademe', 'Adet', 'Onay'],
    satirlar: kademeSatirlari(o.kademeler),
  });

  if (o.onayBekleyen > 0) {
    dugumler.push({
      tur: 'uyari',
      metin: `${o.onayBekleyen} düzeltme kararınızı bekliyor.`,
      ton: 'uyari',
    });
    dugumler.push({ tur: 'dugme', metin: 'Onay bekleyenlere git', eylem: 'onaylariAc' });
  }

  /* ⚠️⚠️ GERİ ALINAMAYAN SATIRLAR SAKLANMIYOR. Ürün "her değişiklik geri
     alınabilir" diyor; bu sayı sıfır değilse o cümle o satırlar için geçerli
     DEĞİL ve kullanıcının bunu bilmesi gerekiyor. */
  if (o.geriAlinamayan > 0) {
    dugumler.push({ tur: 'uyari', metin: o.geriAlinamayanNotu, ton: 'kotu' });
  }

  return paketle(dugumler, o);
}

/**
 * Düğümleri şemadan geçirir.
 *
 * ⚠️⚠️ ÜRETİCİ KENDİ ÇIKTISINI DOĞRULUYOR. Doğrulamayı panele bırakmak,
 *    şemaya uymayan bir düğümün sessizce atılması ve kullanıcının eksik bir
 *    ekrana bakması demekti; burada atılan sayısı da geri veriliyor.
 */
function paketle(dugumler, o) {
  const sonuc = gorunumuDogrula(dugumler);
  return {
    /* ⚠️ Alan adı `gorunum`: doğrulayıcının sözleşmesi bu ve burada yeniden
       adlandırmak, panelin okuduğu adla ayrışma riski demekti. */
    gorunum: sonuc.gorunum,
    atilan: sonuc.atilan,
    kirpildi: sonuc.kirpildi,
    ozet: o,
  };
}

export default { degisiklikGorunumu };
