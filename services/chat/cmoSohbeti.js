/**
 * ORTAK SOHBET YÜZEYİ: soruyu ÖLÇÜLMÜŞ VERİYE yönlendiren kapı.
 *
 * ⚠️⚠️⚠️ BU SERBEST BİR MODEL SOHBETİ DEĞİL VE OLMAYACAK. Bu üründe model
 *    çıktısı doğruluk kaynağı olamaz: ürünün tek ayırt edici iddiası her
 *    sayının ölçülmüş olması. Bir dil modeline "bu ay ne kadar harcadım"
 *    dedirtmek, kullanıcıya güven veren ama doğrulanmamış bir rakam vermek
 *    olurdu ve depo bu sınıfı (veri yokluğunu ölçüm gibi sunmak) daha önce
 *    dört kez kendi içinde yakaladı.
 *
 * ⚠️⚠️ İŞLEYİŞ ÜÇ ADIM:
 *    1. Soru KAPALI BİR NİYET LİSTESİNDEN birine eşlenir (aşağıdaki NIYETLER).
 *    2. Cevabın tamamı VERİTABANINDAN gelir; mevcut okuma servisleri çağrılır.
 *    3. Eşlenemeyen soruya cevap ÜRETİLMEZ. "Bunu ölçmüyorum" denir ve neyi
 *       ölçtüğü listelenir. Uydurma cevap, boş cevaptan çok daha pahalıdır.
 *
 * ⚠️⚠️ MODELİN YAPABİLECEĞİ TEK ŞEY: kapalı listeden bir KİMLİK seçmek.
 *    Serbest metin üretmiyor, sayı üretmiyor, cevabı yazmıyor. Seçtiği kimlik
 *    listede yoksa çöpe gidiyor (`modelIleEsle`). Alternatif (modelin cevabı
 *    yazması) reddedildi: o yolda tek bir uydurma rakam bile ürünün temel
 *    iddiasını çürütür ve kullanıcı bunu ancak faturayla ya da müşterisinin
 *    önünde öğrenir.
 *
 * ⚠️⚠️ MODEL VARSAYILAN OLARAK KAPALI ve ENJEKTE EDİLEBİLİR. `modelEsleyici`
 *    verilmezse hiçbir dış çağrı yapılmıyor. Sebep para: her soru bir model
 *    çağrısı demek olsaydı, sohbet kutusu açık kalan bir sekme bile harcama
 *    üretirdi. Deterministik eşleme ücretsiz ve tekrarlanabilir; model yalnız
 *    o başarısız olduğunda ve biri bilerek taktığında devreye giriyor.
 *
 * ⚠️⚠️ HER OKUMA HESAP KAPSAMLI. `workspaceId` çağırandan (oturumdan) geliyor,
 *    gövdeden ASLA. Site kapsamlı tek niyet (takvim) için ayrıca sitenin bu
 *    hesaba ait olduğu DOĞRULANIYOR; `icerikTakvimi` yalnız `tenantId` ile
 *    çalışıyor ve kendi başına hesap süzgeci yok, yani kapı burada.
 *
 * ⚠️ YENİ SERVİS YAZILMADI. Beş mevcut okuma modeli kullanılıyor:
 *    komutaOzeti · cuzdan · ajanPerformansi · takvim · skills/kayit.
 *    Altıncı bir okuma modeli, aynı gerçeğin altıncı kaydı olurdu.
 */

import prisma from '../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { komutaOzeti, LISTE_TAVANI } from '../agents/komutaOzeti.js';
import { cuzdanOzeti } from '../agents/cuzdan.js';
import { ajanPerformansi } from '../analytics/ajanPerformansi.js';
import { icerikTakvimi } from '../content/takvim.js';
import { skillOzeti, skilleriAra } from '../skills/kayit.js';

/** Sorunun kabul edilen en uzun hâli. Uzun metin, niyet eşlemesini bulanıklaştırır. */
export const SORU_TAVANI = 500;

/**
 * Bir eşleşmenin sayılması için gereken en az kök uzunluğu.
 *
 * ⚠️ Kısa kök (üç harf) rastgele kelimelerin içine düşüyor ve soruyu yanlış
 *    konuya bağlıyor. Yanlış konuya bağlanan soru uydurma cevap üretmez ama
 *    kullanıcıya "beni anlamadı" dedirtir; eşik bunun içindir.
 */
export const EN_AZ_KOK = 4;

/* Türkçe harfleri ASCII'ye indiren tablo.
   ⚠️ NEDEN GEREKLİ: kullanıcıların bir kısmı Türkçe karakter yazmıyor
      ("butce", "harcamalarim"). Katlama olmadan o sorular hiçbir konuya
      eşlenmez ve ürün "bunu ölçmüyorum" der; oysa ölçüyor. */
const KATLAMA = {
  ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u',
};

/**
 * Soruyu karşılaştırılabilir hâle getirir.
 *
 * ⚠️ SIRA ÖNEMLİ: önce Türkçe küçültme (`I` -> `ı`), sonra katlama. Ters sırada
 *    `I` İngilizce kuralla `i`ye düşer ve "İçerik" gibi kelimeler bozulur.
 */
export function sadelestir(metin) {
  return String(metin == null ? '' : metin)
    .toLocaleLowerCase('tr')
    .replace(/[ığüşöçâîû]/g, (c) => KATLAMA[c] || c)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Bir harcama penceresini DÜRÜST görünüme çevirir.
 *
 * ⚠️⚠️ HİÇBİR ÇAĞRININ ÜCRETİ HESAPLANAMADIYSA TOPLAM `null`, 0 DEĞİL.
 *    Çağrı yapılmış ama fiyat tablosu eksikse gerçek toplam bilinmiyor; 0
 *    yazmak "bedavaya çalıştı" demek olurdu ve kullanıcı bütçesini ona göre
 *    kurardı. Hiç çağrı yoksa 0 doğrudur ve öyle kalıyor.
 *
 * ⚠️ ÖLÇÜLEN VE ÖLÇÜLEMEYEN ÇAĞRI KARIŞTIRILMIYOR: bir kısmı ölçülebiliyorsa
 *    toplam gösteriliyor ama `enAz` bayrağıyla "bu bir alt sınır" deniyor.
 */
export function harcamaGorunumu(h) {
  if (!h) return null;
  const olculen = h.cagri - h.olculemeyenCagri;
  return {
    cagri: h.cagri,
    olculemeyenCagri: h.olculemeyenCagri,
    mikroUsd: (h.cagri > 0 && olculen === 0) ? null : h.mikroUsd,
    enAz: h.olculemeyenCagri > 0 && olculen > 0,
  };
}

/**
 * Listenin tavana dayanıp dayanmadığı.
 *
 * ⚠️ `komutaOzeti` her listeyi 20 satırda kesiyor. Tam 20 satır gelince "20
 *    tane var" demek yanlış olabilir; kullanıcıya kesildiği söyleniyor.
 */
function kirpilmisOlabilir(liste) {
  return Array.isArray(liste) && liste.length >= LISTE_TAVANI;
}

/**
 * Sitenin GERÇEKTEN bu hesaba ait olduğunu doğrular.
 *
 * ⚠️⚠️ KAPSAM SÜZGECİ BURADA, ÇÜNKÜ `icerikTakvimi` YALNIZ `tenantId` ALIYOR.
 *    O servis hesap kapsamı bilmiyor; süzgeci kaldıran biri, başka bir hesabın
 *    içerik takvimini bu sohbetten okutabilirdi (bu depoda nöbetçisi olan IDOR
 *    sınıfının ta kendisi). Sorgu iki alanı BİRLİKTE arıyor; `findUnique` ile
 *    id'yi bulup sonra alan karşılaştırmak da olurdu ama tek sorguda ikisini
 *    aramak, karşılaştırmayı unutma ihtimalini bırakmıyor.
 */
async function siteyiDogrula({ tenantId, workspaceId, db }) {
  if (!tenantId) return null;
  return db.tenant.findFirst({ where: { id: tenantId, workspaceId } });
}

/* ─────────────────────────── NİYET SÖZLÜĞÜ ───────────────────────────
   ⚠️⚠️ KAPALI LİSTE. Buraya yazılmamış bir konunun cevabı YOK ve olmaması
      doğru: her satırın arkasında gerçek bir okuma modeli duruyor. Yeni bir
      konu eklemek, önce onu ölçen bir servis olmasını gerektiriyor.

   ⚠️⚠️ "GÖRÜNÜRLÜK" VE "FIRSATLAR" BİLEREK YOK. İkisi de üründe ölçülüyor ama
      bu yüzeyin beslendiği beş okuma modelinde değiller. Buraya "görünürlük"
      diye bir satır yazıp ona bağlantı sağlığını cevap olarak vermek, tam da
      bu dosyanın yasakladığı şey olurdu: soruya ait olmayan bir veriyi cevap
      diye sunmak. Onlar `BASKA_EKRANDA` listesinde ve sohbet kullanıcıyı
      doğru ekrana yolluyor, sayı uydurmuyor.

   Her kayıt:
     etiket  → ekranda görünen kısa ad
     aciklama→ bu konunun neyi cevapladığı (kullanıcıya gösteriliyor)
     ornek   → tıklanabilir örnek soru (panel bunu doğrudan soruyor)
     kapsam  → 'hesap' | 'site'
     kokler  → deterministik eşleme kökleri (sadelestirilmiş, ASCII)
     topla   → veriyi toplayan okuma */

export const NIYETLER = Object.freeze({
  bekleyenOnaylar: {
    ad: 'bekleyenOnaylar',
    etiket: 'Onay bekleyenler',
    aciklama: 'Senden karar bekleyen otomatik işler, geçerlilik bitişleri ve tahmini maliyetleri.',
    ornek: 'Onay bekleyen iş var mı?',
    kapsam: 'hesap',
    kokler: ['onay bekle', 'bekleyen onay', 'onay', 'karar bekle', 'izin bekli', 'onaylamam'],
    async topla(b) {
      const o = await b.ozet();
      const liste = o.bekleyenOnaylar;
      const maliyetsiz = liste.filter((x) => !Number.isFinite(x.tahminiMaliyetMikroUsd)).length;
      const olculemeyen = [];
      if (maliyetsiz > 0) {
        olculemeyen.push(`${maliyetsiz} işin tahmini maliyeti hesaplanamadı (kullanılan model için fiyat listesi girilmemiş).`);
      }
      if (kirpilmisOlabilir(liste)) {
        olculemeyen.push('Liste en fazla gösterilebilecek satıra dayandı; daha fazlası olabilir.');
      }
      return {
        veri: {
          sayi: liste.length,
          isler: liste.map((x) => ({
            ajanAdi: x.ajanAdi,
            ozet: x.ozet,
            gerekce: x.gerekce,
            riskNotu: x.riskNotu,
            tahminiMaliyetMikroUsd: Number.isFinite(x.tahminiMaliyetMikroUsd) ? x.tahminiMaliyetMikroUsd : null,
            planlananAn: x.planlananAn,
            sonKullanma: x.sonKullanma,
          })),
        },
        olculemeyen,
        not: 'Onay verilmeden hiçbir iş sitene bir şey yazmaz. Bu liste karar bekleyenleri gösterir; kararı verilmiş ama saati gelmemiş işler ayrı sorulur.',
      };
    },
  },

  planliIsler: {
    ad: 'planliIsler',
    etiket: 'Saati bekleyenler',
    aciklama: 'Onayı verilmiş, ama çalışma saati henüz gelmemiş işler.',
    ornek: 'Saati bekleyen iş var mı?',
    kapsam: 'hesap',
    kokler: ['saati bekle', 'planlanmis is', 'zamanlanmis', 'ne zaman calis', 'ileri tarih', 'planli is'],
    async topla(b) {
      const o = await b.ozet();
      const liste = o.planlananIsler;
      const olculemeyen = kirpilmisOlabilir(liste)
        ? ['Liste en fazla gösterilebilecek satıra dayandı; daha fazlası olabilir.']
        : [];
      return {
        veri: {
          sayi: liste.length,
          isler: liste.map((x) => ({
            ajanAdi: x.ajanAdi, ozet: x.ozet, planlananAn: x.planlananAn, sonKullanma: x.sonKullanma,
          })),
        },
        olculemeyen,
        /* ⚠️ İKİSİ AYRI KALIYOR: "karar bekliyor" ile "saati bekliyor" tek
           listede gösterilseydi kullanıcı yapacak işi olduğunu sanırdı. */
        not: 'Bunlar karar bekleyen işler değil; kararı verilmiş, sırası gelmemiş işler. Yapacak bir şeyin yok.',
      };
    },
  },

  harcama: {
    ad: 'harcama',
    etiket: 'Harcama',
    aciklama: 'Yapay zekâ çağrılarının bugünkü ve bu ayki maliyeti, varsa günlük ve aylık sınır.',
    ornek: 'Bu ay ne kadar harcadım?',
    kapsam: 'hesap',
    kokler: ['harca', 'maliyet', 'ucret', 'butce', 'masraf', 'dolar', 'para', 'tavan', 'harcama siniri'],
    async topla(b) {
      const o = await b.ozet();
      const olculemeyen = [];
      const bugun = harcamaGorunumu(o.maliyet.bugun);
      const buAy = harcamaGorunumu(o.maliyet.buAy);
      if (bugun.mikroUsd === null) olculemeyen.push('Bugünkü toplam hesaplanamadı: yapılan çağrıların hiçbirinin ücreti bilinmiyor.');
      else if (bugun.enAz) olculemeyen.push(`Bugünkü toplam eksik: ${bugun.olculemeyenCagri} çağrının ücreti hesaplanamadı.`);
      if (buAy.mikroUsd === null) olculemeyen.push('Bu ayki toplam hesaplanamadı: yapılan çağrıların hiçbirinin ücreti bilinmiyor.');
      else if (buAy.enAz) olculemeyen.push(`Bu ayki toplam eksik: ${buAy.olculemeyenCagri} çağrının ücreti hesaplanamadı.`);

      /* ⚠️ SINIR AYRI BİR OKUMADAN GELİYOR ve DÜŞEBİLİR. Düşerse harcama
         rakamları yine gösteriliyor; tek bir hata bütün cevabı karartmıyor.
         Ama sessizce "sınır yok" da denmiyor: eksik olduğu yazılıyor. */
      let sinir = null;
      try {
        const c = await cuzdanOzeti({ workspaceId: b.workspaceId, simdi: b.simdi, db: b.db });
        sinir = {
          durduruldu: c.durduruldu,
          gerekce: c.gerekce,
          /* ⚠️ TAVAN `null` = SINIR KONULMAMIŞ, 0 DEĞİL. 0 "hakkın bitti" diye
             okunur ve kullanıcı çalışan bir otomasyonu kapatır. */
          gunlukTavanMikroUsd: c.gunluk ? c.gunluk.tavan : null,
          aylikTavanMikroUsd: c.aylik ? c.aylik.tavan : null,
          gunlukKalanMikroUsd: c.gunluk ? c.gunluk.kalan : null,
          aylikKalanMikroUsd: c.aylik ? c.aylik.kalan : null,
          olcumKesin: c.olcumKesin,
        };
      } catch {
        olculemeyen.push('Harcama sınırı okunamadı; sınır var mı yok mu bu cevapta söylenemiyor.');
      }

      return {
        veri: { bugun, buAy, sinir },
        olculemeyen,
        not: 'Bu rakam bizim yapay zekâ sağlayıcısına ödediğimiz tutardır, senin abonelik ücretin değildir.',
      };
    },
  },

  sonCalismalar: {
    ad: 'sonCalismalar',
    etiket: 'Son çalışmalar',
    aciklama: 'En son çalışan otomatik işler ve sonuçları: tamamlandı, eksik tamamlandı, başarısız.',
    ornek: 'Son çalışmalar nasıl gitti?',
    kapsam: 'hesap',
    /* ⚠️⚠️ `gecmis` TEK BAŞINA KÖK DEĞİL (09-06 denetim bulgusu). Çok genel bir
       kelime ve altı harf olduğu için kendinden ÖZEL kökleri yeniyordu:
       "Geçmiş harcamalarımı göster" sorusu `gecmis` (6) ile buraya düşüyor,
       `harca` (5) kaybediyordu. Kullanıcı harcamasını soruyor, ajan koşum
       geçmişini görüyordu; üstelik "Bir işin tamamlanmış olması işe yaradığı
       anlamına gelmez" notuyla birlikte, yani ilgisiz bir uyarıyla.
       ⚠️ Çözüm kökü SİLMEK değil DARALTMAK: "geçmiş işler" hâlâ buraya
          gelmeli. */
    kokler: ['son calisma', 'son kosum', 'son islem', 'ne yapildi', 'ne calisti',
      'gecmis is', 'gecmis calisma', 'gecmis kosum', 'basarisiz', 'hata verdi', 'son durum'],
    async topla(b) {
      const o = await b.ozet();
      const liste = o.sonKosumlar;
      const say = (d) => liste.filter((k) => k.durum === d).length;
      const olculemeyenMaliyet = liste.filter((k) => !Number.isFinite(k.maliyetMikroUsd)).length;
      const olculemeyen = [];
      if (olculemeyenMaliyet > 0) {
        olculemeyen.push(`${olculemeyenMaliyet} çalışmanın maliyeti hesaplanamadı; sıfır sayılmadı.`);
      }
      if (kirpilmisOlabilir(liste)) {
        olculemeyen.push('Liste en fazla gösterilebilecek satıra dayandı; daha fazlası olabilir.');
      }
      return {
        veri: {
          sayi: liste.length,
          /* ⚠️⚠️ "EKSİK TAMAMLANDI" AYRI KOVA. Başarıya katmak ürünü olduğundan
             iyi, başarısızlığa katmak olduğundan kötü gösterirdi. */
          dagilim: {
            tamamlanan: say('COMPLETED'),
            eksik: say('DEGRADED'),
            basarisiz: say('FAILED'),
            calisan: say('RUNNING'),
          },
          calismalar: liste.map((k) => ({
            ajanAdi: k.ajanAdi,
            durum: k.durum,
            hataKodu: k.hataKodu,
            maliyetMikroUsd: Number.isFinite(k.maliyetMikroUsd) ? k.maliyetMikroUsd : null,
            baslangic: k.baslangic,
            bitis: k.bitis,
          })),
        },
        olculemeyen,
        /* ⚠️ "Tamamlandı" ile "işe yaradı" AYRI. Etki ölçümü başka bir eksende
           ve baseline istiyor; burada söylenirse ürün kendi standardını bozar. */
        not: 'Bir işin tamamlanmış olması işe yaradığı anlamına gelmez. Sonucun etkisi ayrı ölçülür.',
      };
    },
  },

  performans: {
    ad: 'performans',
    etiket: 'Otomasyon performansı',
    aciklama: 'Otomatik işlerin son dönemdeki koşum sonuçları ve önerilerinin ne kadarını onayladığın.',
    ornek: 'Otomasyonlar ne kadar iyi çalışıyor?',
    kapsam: 'hesap',
    kokler: ['performans', 'basari oran', 'kabul oran', 'ne kadar iyi', 'verimli', 'ne kadar basar'],
    async topla(b) {
      const p = await ajanPerformansi({ workspaceId: b.workspaceId, simdi: b.simdi, db: b.db });
      /* ⚠️⚠️ ORAN `null` İSE "YETERSİZ ÖRNEK" DENİYOR, YÜZDE UYDURULMUYOR.
         İki koşumun birinden "%50 başarısızlık" çıkarmak, olmayan bir örüntüyü
         ilan etmektir ve kullanıcı çalışan bir otomasyonu kapatır. */
      const orani = p.ajanlar.filter((a) => a.basarisizlikOrani === null).map((a) => a.ajanAdi);
      const olculemeyen = [];
      if (orani.length) {
        olculemeyen.push(`Şu işlerde oran gösterilmedi, örnek sayısı yetersiz: ${orani.join(', ')}.`);
      }
      if (p.onayOzeti.kabulOrani === null && p.onayOzeti.toplam > 0) {
        olculemeyen.push('Öneri kabul oranı için yeterli karar verilmemiş.');
      }
      return { veri: p, olculemeyen, not: p.not };
    },
  },

  takvim: {
    ad: 'takvim',
    etiket: 'İçerik takvimi',
    aciklama: 'Seçili site için ne zaman ne çıkacak: zamanlanmış, gönderilmiş ve sitede doğrulanmış işler.',
    ornek: 'Takvimde ne var?',
    kapsam: 'site',
    kokler: ['takvim', 'yayin plan', 'icerik plan', 'ne zaman yayin', 'ne cikacak', 'yayin takvim'],
    async topla(b) {
      /* ⚠️ SİTE SEÇİLMEMİŞSE BOŞ TAKVİM ÇİZİLMİYOR. "Hiçbir şey planlanmamış"
         ile "hangi siteye baktığımı bilmiyorum" apayrı iki cümle. */
      if (!b.tenantId) {
        return {
          veri: null,
          olculemeyen: ['Site seçilmedi; takvim bir siteye bağlı.'],
          not: 'Bu soru bir siteye bağlı. Üstteki site seçiciden bir site seç, sonra tekrar sor.',
        };
      }
      const site = await siteyiDogrula({ tenantId: b.tenantId, workspaceId: b.workspaceId, db: b.db });
      if (!site) {
        return {
          veri: null,
          olculemeyen: ['Seçili site bu hesapta bulunamadı.'],
          not: 'Seçili siteyi bu hesapta bulamadım. Site seçiciden yeniden seç.',
        };
      }
      const t = await icerikTakvimi({ tenantId: site.id, db: b.db });
      const olculemeyen = [];
      if (t.tarihsiz.length) {
        olculemeyen.push(`${t.tarihsiz.length} işin tarihi verilmemiş; onlara gün uydurulmadı.`);
      }
      return {
        veri: t,
        olculemeyen,
        /* ⚠️ "Gönderildi" ile "sitede doğrulandı" tek kelimeye indirilmiyor. */
        not: 'Gönderildi ile sitede doğrulandı aynı şey değildir: ikincisinde bağımsız bir kontrol siteni okudu ve değişikliği gördü.',
      };
    },
  },

  yetenekler: {
    ad: 'yetenekler',
    etiket: 'Yetenekler',
    aciklama: 'Katalogda hangi işler var, kaçı gerçekten çalışıyor ve çalışmayanlarda ne eksik.',
    ornek: 'Neler yapabiliyorsun?',
    kapsam: 'hesap',
    kokler: ['yetenek', 'neler yapabil', 'ne yapabil', 'neler yapiyor', 'katalog', 'hangi isler', 'ozellikler'],
    async topla() {
      const ozet = skillOzeti();
      const tumu = skilleriAra({});
      /* ⚠️⚠️ HAZIR OLMAYAN YETENEK GİZLENMİYOR ve EKSİĞİ YAZILIYOR. Katalogda
         adı geçip çalışmayan bir yeteneği saklamak, ürünün ne yapabildiğini ve
         ne yapamadığını görünmez kılar. */
      const hazirOlmayan = tumu.filter((s) => !s.uygulandi).map((s) => ({ ad: s.ad, alan: s.alan, eksik: s.eksik }));
      return {
        veri: {
          toplam: ozet.toplam,
          uygulanan: ozet.uygulanan,
          uygulanmayan: ozet.uygulanmayan,
          alanlar: ozet.alanlar,
          hazirOlmayan,
        },
        olculemeyen: hazirOlmayan.length
          ? [`${hazirOlmayan.length} yetenek katalogda var ama henüz çalışmıyor; her birinin yanında eksiği yazılı.`]
          : [],
        not: 'Bu liste hesabına özel değil, ürünün tamamının kataloğudur. Paketinin neyi açtığı ayrı bir sorudur.',
      };
    },
  },

  baglantilar: {
    ad: 'baglantilar',
    etiket: 'Bağlantı durumu',
    aciklama: 'Sitelerine kurulu bağlantıların son bilinen durumu ve bilginin ne kadar taze olduğu.',
    ornek: 'Bağlantılar çalışıyor mu?',
    kapsam: 'hesap',
    kokler: ['baglanti', 'entegrasyon', 'wordpress', 'eklenti', 'kurulu mu', 'bagli mi'],
    async topla(b) {
      const o = await b.ozet();
      const liste = o.entegrasyonlar;
      const say = (d) => liste.filter((k) => k.durum === d).length;
      const bilinmeyen = say('BILINMIYOR');
      const bayat = liste.filter((k) => k.bayat).length;
      const olculemeyen = [];
      /* ⚠️⚠️ "KONTROL EDİLMEDİ" YEŞİL DEĞİL. Hiç sağlık kaydı yoksa ya da kayıt
         bayatsa durum bilinmiyordur; onu sağlıklı saymak kopuk bir bağlantıyı
         çalışıyor göstermek olurdu ve kullanıcı ilk yayın denemesinde öğrenirdi. */
      if (bilinmeyen > 0) olculemeyen.push(`${bilinmeyen} bağlantının durumu bilinmiyor; hiç kontrol edilmemiş ya da bilgisi eskimiş.`);
      if (bayat > 0) olculemeyen.push(`${bayat} bağlantının son kontrolü eski.`);
      /* ⚠️⚠️ KIRPMA SÖYLENİYOR (09-06 denetim bulgusu). Kardeş üç niyet bunu
         zaten yapıyordu, bu niyet UNUTULMUŞTU ve sonuç ölçüldü: 25 siteli bir
         hesapta son 5 bağlantı kopukken cevap "20 sağlıklı · 0 sorunlu" idi.
         Kullanıcı "hepsi çalışıyor" diye okuyor ve kopukluğu ilk yayın
         denemesinde öğreniyordu. */
      if (kirpilmisOlabilir(liste)) {
        olculemeyen.push(`Liste en fazla ${LISTE_TAVANI} bağlantı gösteriyor; daha fazlası olabilir.`);
      }
      return {
        veri: {
          sayi: liste.length,
          dagilim: {
            saglikli: say('SAGLIKLI'),
            sorunlu: say('SORUNLU'),
            bilinmiyor: bilinmeyen,
            pasif: say('PASIF'),
            iptal: say('IPTAL'),
          },
          baglantilar: liste,
        },
        olculemeyen,
        /* ⚠️ CANLI KONTROL YAPILMIYOR ve bu saklanmıyor. */
        not: 'Bu durum şu an kontrol edilerek değil, en son bilinen kayıttan okunur.',
      };
    },
  },
});

/** Niyet kimlikleri, sabit sırayla. */
export const NIYET_IDLERI = Object.freeze(Object.keys(NIYETLER));

/**
 * Panelde gösterilecek "neyi ölçüyorum" listesi.
 *
 * ⚠️ Panel bu listeyi KENDİ İÇİNDE tutmuyor, buradan çekiyor. İki liste olsaydı
 *    biri diğerinden bağımsız bayatlar ve kullanıcı olmayan bir konuyu sorardı.
 */
export function niyetListesi() {
  return NIYET_IDLERI.map((ad) => ({
    ad,
    etiket: NIYETLER[ad].etiket,
    aciklama: NIYETLER[ad].aciklama,
    ornek: NIYETLER[ad].ornek,
    kapsam: NIYETLER[ad].kapsam,
  }));
}

/* ─────────────────── BU YÜZEYDE OLMAYAN AMA ÜRÜNDE OLAN KONULAR ───────────────────
   ⚠️⚠️ NEDEN VAR: kullanıcı "görünürlüğüm nasıl" diye sorduğunda "bunu
      ölçmüyorum" demek YANLIŞ olurdu, ürün onu ölçüyor; yalnız bu sohbetin
      okuduğu servislerde değil. Doğru cevap ne uydurmak ne de inkâr etmek:
      hangi ekranda ölçüldüğünü söylemek. Hiçbir sayı verilmiyor. */
export const BASKA_EKRANDA = Object.freeze([
  { kokler: ['gorunurluk', 'anilma', 'anilmis', 'yapay zeka beni', 'chatgpt', 'gemini'], ekran: 'AI Görünürlük' },
  { kokler: ['rakip', 'pazar payi', 'rakiplerim'], ekran: 'Rakipler' },
  { kokler: ['firsat', 'aksiyon', 'oneri listesi', 'ne yapmaliyim'], ekran: 'Öncelikli Aksiyonlar' },
  { kokler: ['skor', 'puan'], ekran: 'Genel Bakış' },
  { kokler: ['fatura', 'abonelik', 'paket', 'odeme'], ekran: 'Faturalandırma' },
]);

/**
 * Türkçe ÜNSÜZ YUMUŞAMASI: sonu sert ünsüzle biten kökün ek almış hâli.
 *
 * ⚠️⚠️ NEDEN VAR (09-06 denetim bulgusu, ÖLÇÜLDÜ). Kökler sözlük biçiminde
 *    yazılı (`gorunurluk`, `rakip`, `yetenek`) ama kullanıcı ek getirerek
 *    soruyor ve ek gelince son ünsüz yumuşuyor: "görünürlüğüm", "rakibim",
 *    "yeteneğin". Sadeleştirme aksanı katlıyor ama yumuşamayı bilmiyordu, o
 *    yüzden `gorunurlugum` içinde `gorunurluk` ARANMIYORDU.
 *    Sonuç: ürünün amiral metriği ("Görünürlüğüm nasıl?") sorulduğunda sohbet
 *    "bunu ölçmüyorum" diyordu. Bu dürüstlük değil YANLIŞ BİLGİ: ürün onu
 *    ölçüyor ve dosyanın kendi yorumu tam olarak bu cümleyi yasaklıyordu.
 *
 * ⚠️ YALNIZ SON HARF ve yalnız üç dönüşüm (k→g, p→b, t→d). `ç→c` katlamadan
 *    sonra zaten `c`ye düşüyor. Daha geniş bir çekim motoru yazmak, bu
 *    dosyanın işi değil ve yanlış eşleşme üretme riski taşır.
 */
const YUMUSAMA = Object.freeze({ k: 'g', p: 'b', t: 'd' });

export function yumusakVaryant(kok) {
  const son = kok.slice(-1);
  const yeni = YUMUSAMA[son];
  return yeni ? kok.slice(0, -1) + yeni : null;
}

/**
 * Kök listesinden eşleşenlerin toplam uzunluğu (uzun kök = daha özel eşleşme).
 *
 * ⚠️ Yumuşamış varyant AYNI PUANI alıyor: aynı kökün iki yazımı, biri diğerinden
 *    daha zayıf bir eşleşme değil.
 * ⚠️ Bir kök hem düz hem yumuşamış hâliyle eşleşse bile BİR KEZ sayılıyor;
 *    aksi hâlde o kök diğerlerine karşı haksız ağırlık kazanırdı.
 */
function puanla(sade, kokler) {
  let puan = 0;
  const eslesen = [];
  for (const k of kokler) {
    if (k.length < EN_AZ_KOK) continue;
    const yumusak = yumusakVaryant(k);
    if (sade.includes(k) || (yumusak && sade.includes(yumusak))) {
      puan += k.length;
      eslesen.push(k);
    }
  }
  return { puan, eslesen };
}

/**
 * DETERMİNİSTİK NİYET ÇÖZÜMÜ (model yok, para yok, tekrarlanabilir).
 *
 * @returns {{niyet:string|null, adaylar:string[], baskaEkran:string|null}}
 *   `adaylar` yalnız BERABERLİK durumunda dolu: soru iki konuya birden aynı
 *   güçle uyuyorsa birini seçmek tahmin olurdu, seçilmiyor ve kullanıcıya
 *   sorulmuş oluyor.
 *
 * ⚠️ BERABERLİK NEDEN CEVAPSIZ BIRAKILIYOR: yanlış konuya bağlanan soru,
 *    gerçek bir veriyle CEVAPLANMIŞ gibi görünür ve kullanıcı yanlış konunun
 *    rakamına bakarak karar verir. Sessiz yanlış, açık bilinmezden kötüdür.
 */
export function niyetiCoz(soru) {
  const sade = sadelestir(soru);
  if (!sade) return { niyet: null, adaylar: [], baskaEkran: null };

  const puanlar = NIYET_IDLERI
    .map((ad) => ({ ad, ...puanla(sade, NIYETLER[ad].kokler) }))
    .filter((p) => p.puan > 0)
    .sort((a, b) => b.puan - a.puan);

  /* ⚠️⚠️ BAŞKA EKRAN DA AYNI YARIŞA GİRİYOR (09-06 denetim bulgusu). Eskiden
     yalnız hiçbir niyet puan almadığında bakılıyordu, yani ZAYIF bir niyet
     eşleşmesi GÜÇLÜ bir başka-ekran eşleşmesini yeniyordu. Ölçüldü:
     "Abonelik ücretim ne kadar?" sorusu `ucret` kökünden `harcama` niyetine
     düşüyordu (5 puan) ve `abonelik` kökü (8 puan) hiç yarışamıyordu;
     kullanıcı abonelik ücretini soruyor, ajan harcamasını görüyordu. */
  const ekranPuanlari = BASKA_EKRANDA
    .map((b) => ({ ekran: b.ekran, ...puanla(sade, b.kokler) }))
    .filter((p) => p.puan > 0)
    .sort((a, b) => b.puan - a.puan);

  const enIyiNiyet = puanlar[0] || null;
  const enIyiEkran = ekranPuanlari[0] || null;

  /* ⚠️⚠️ BERABERLİKTE BAŞKA-EKRAN KAZANIYOR ve bu bilinçli. O cevap HİÇBİR
     SAYI vermiyor, yalnız "bu şurada ölçülüyor" diyor. Yanlış bir yönlendirme
     kullanıcıya bir tıklamaya mal olur; yanlış bir RAKAM ona yanlış bir karar
     verdirir. Belirsizlikte ucuz olan tarafı seçiyoruz. */
  if (enIyiEkran && (!enIyiNiyet || enIyiEkran.puan >= enIyiNiyet.puan)) {
    return { niyet: null, adaylar: [], baskaEkran: enIyiEkran.ekran };
  }

  if (enIyiNiyet) {
    const berabere = puanlar.filter((p) => p.puan === enIyiNiyet.puan);
    if (berabere.length > 1) {
      return { niyet: null, adaylar: berabere.map((p) => p.ad), baskaEkran: null };
    }
    return { niyet: enIyiNiyet.ad, adaylar: [], baskaEkran: null };
  }
  return { niyet: null, adaylar: [], baskaEkran: null };
}

/**
 * MODEL YOLU: yalnız KAPALI LİSTEDEN SEÇİM.
 *
 * ⚠️⚠️ MODELİN DÖNDÜRDÜĞÜ HER ŞEY ŞÜPHELİ SAYILIYOR. Listede olmayan bir
 *    kimlik, nesne, sayı, boş dize, hata: hepsi `null`a düşüyor. Model bu
 *    yoldan ne cevap metni ne de rakam sokabilir; yapabildiği tek şey var olan
 *    bir okumayı TETİKLEMEK.
 *
 * ⚠️ Hata YUTULUYOR ama sessizleşmiyor: model çağrısı düşerse soru
 *    "eşlenemedi" olarak cevaplanıyor, yani kullanıcı hâlâ dürüst bir cevap
 *    alıyor. Alternatif (hatayı yukarı fırlatmak) çalışan deterministik yolu da
 *    çökertirdi.
 */
export async function modelIleEsle(soru, modelEsleyici, idler = NIYET_IDLERI) {
  if (typeof modelEsleyici !== 'function') return null;
  let secim;
  try {
    secim = await modelEsleyici({ soru: String(soru || ''), idler: [...idler] });
  } catch {
    return null;
  }
  if (typeof secim !== 'string') return null;
  return idler.includes(secim) ? secim : null;
}

/** Eşlenemeyen soru için cevap gövdesi. */
function cevapsiz({ not, secenekler }) {
  return {
    niyet: null,
    /* ⚠️⚠️ `veri` KESİNLİKLE `null`. Buraya "tahmini" bir gövde koymak, sohbeti
       uydurma cevap üreten bir yüzeye çevirirdi. */
    veri: null,
    not,
    olculemeyen: [],
    secenekler,
  };
}

/**
 * Soruyu cevaplar.
 *
 * @param {object} p
 * @param {string} p.soru
 * @param {string} p.workspaceId  oturumdan gelir, gövdeden ASLA
 * @param {string|null} [p.tenantId] site kapsamlı niyetler için
 * @param {Function|null} [p.modelEsleyici] varsayılan KAPALI (para)
 * @returns {Promise<{niyet:string|null, veri:object|null, not:string, olculemeyen:string[], secenekler:Array}>}
 */
export async function sohbetCevabi({
  soru,
  workspaceId,
  tenantId = null,
  simdi = Date.now(),
  db = prisma,
  modelEsleyici = null,
} = {}) {
  if (!workspaceId) {
    /* ⚠️ KAPSAMSIZ ÇAĞRI FIRLATIYOR. Sessizce boş dönmek, bir rota hatasında
       "hiç işin yok" diye yanlış bir ekran çizerdi. */
    throw new AppError('sohbetCevabi: workspaceId zorunlu.', 400);
  }
  const ham = String(soru == null ? '' : soru);
  if (!ham.trim()) throw new AppError('Soru boş olamaz.', 400, { code: 'SORU_BOS' });
  if (ham.length > SORU_TAVANI) {
    /* ⚠️ KIRPMIYORUZ, REDDEDİYORUZ: sessizce kısaltılan bir soru başka bir
       soruya dönüşür ve kullanıcı sorduğunu sandığı şeyin cevabını okur. */
    throw new AppError(`Soru çok uzun (en fazla ${SORU_TAVANI} karakter).`, 400, { code: 'SORU_UZUN' });
  }

  const cozum = niyetiCoz(ham);
  let niyetAdi = cozum.niyet;

  /* ⚠️ MODEL YALNIZ DETERMİNİSTİK YOL BOŞ DÖNDÜĞÜNDE ve BERABERLİK YOKKEN.
     Beraberlikte modele sormak, kullanıcıya sorulacak bir soruyu para
     harcayarak tahmine çevirirdi. */
  if (!niyetAdi && !cozum.adaylar.length && modelEsleyici) {
    niyetAdi = await modelIleEsle(ham, modelEsleyici);
  }

  if (!niyetAdi) {
    if (cozum.adaylar.length) {
      return cevapsiz({
        not: 'Sorun birden fazla konuya birden uyuyor, hangisi olduğunu tahmin etmiyorum. Aşağıdakilerden birini seç.',
        secenekler: cozum.adaylar.map((ad) => ({
          ad, etiket: NIYETLER[ad].etiket, aciklama: NIYETLER[ad].aciklama, ornek: NIYETLER[ad].ornek,
        })),
      });
    }
    if (cozum.baskaEkran) {
      return cevapsiz({
        not: `Bunu bu ekrandan ölçmüyorum. Bu konu ${cozum.baskaEkran} ekranında ölçülüyor; oradaki sayılara bakabilirsin. Burada cevaplayabildiklerim aşağıda.`,
        secenekler: niyetListesi(),
      });
    }
    return cevapsiz({
      not: 'Bunu ölçmüyorum, o yüzden cevap uydurmuyorum. Ölçtüğüm konular aşağıda; birini seçebilirsin.',
      secenekler: niyetListesi(),
    });
  }

  const niyet = NIYETLER[niyetAdi];
  const baglam = baglamKur({ workspaceId, tenantId, simdi, db });
  const sonuc = await niyet.topla(baglam);

  return {
    niyet: niyetAdi,
    veri: sonuc.veri,
    not: sonuc.not,
    /* ⚠️ ÖLÇÜLEMEYENLER GİZLENMİYOR: eksik ölçüm, cevabın bir parçası. */
    olculemeyen: sonuc.olculemeyen || [],
    secenekler: [],
  };
}

/**
 * Okuma bağlamı: `komutaOzeti` bir istekte EN FAZLA BİR KEZ çağrılıyor.
 *
 * ⚠️ Dört niyet aynı özeti okuyor ve o özet altı sorgu atıyor; her niyet kendi
 *    çağrısını yapsaydı tek soru için sorgu sayısı katlanırdı.
 */
function baglamKur({ workspaceId, tenantId, simdi, db }) {
  let sozu = null;
  return {
    workspaceId,
    tenantId,
    simdi,
    db,
    ozet() {
      if (!sozu) sozu = komutaOzeti({ workspaceId, simdi, db });
      return sozu;
    },
  };
}

export default {
  sohbetCevabi, niyetiCoz, niyetListesi, modelIleEsle, sadelestir, harcamaGorunumu,
  NIYETLER, NIYET_IDLERI, BASKA_EKRANDA, SORU_TAVANI, EN_AZ_KOK,
};
