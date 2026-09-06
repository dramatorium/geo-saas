/**
 * CANLI DOĞRULAMA ÇAĞRI KATMANI: damgadan ÖLÇÜME.
 *
 * ⚠️⚠️ BU DOSYA BİR BOŞLUĞU KAPATIYOR. `services/coding/sayfaSagligi.js`
 *    yazıldı (beş boyutlu sağlık ölçümü, 12/12 mutasyon yakalanıyor) ama
 *    hiçbir yerden çağrılmıyordu; `degisiklik.js` içindeki `DOGRULANDI`
 *    geçişi ise ölçüm YAPMADAN damga vuruyordu ve bunu yorumunda açıkça
 *    söylüyordu. Yani defterdeki "canlıda doğrulandı" sayısı, çağıranın
 *    sözüne dayanan bir iddiaydı; ürünün en çok korunan ayrımı
 *    ("uygulandı" ≠ "doğrulandı") ölçümsüz duruyordu.
 *
 * ⚠️⚠️ ÖLÇEMEDİK DAMGA VURDURMUYOR. Sayfa çekilemezse, sonuç `DEGRADED` ise
 *    ya da beklenen içerik ayırt edilemiyorsa satır `UYGULANDI` olarak
 *    KALIYOR. "Doğrulayamadık" ile "doğrulandı" arasındaki farkı silmek, bu
 *    ürünün tek ayırt edici iddiasını silmek olurdu.
 *
 * ⚠️⚠️ `BOZULDU` SONUCU OTOMATİK GERİ ALMA TETİKLEMİYOR. Geri alma kanala
 *    yazma gerektiriyor ve bu modül siteye yazmıyor; satır `BASARISIZ`a
 *    geçiyor ve sebebi kaydediliyor. Otomatik geri almayı buradan tetiklemek,
 *    yanlış bir ölçümün müşterinin sayfasını kendi başına değiştirmesi
 *    demekti.
 */

import prisma from '../db/prisma.js';
import logger from '../logger.js';
import { AppError } from '../../middleware/errorHandler.js';
import { safeGet } from '../ssrfGuard.js';
import { renderUrlAyrintili } from '../render/renderClient.js';
import { degisiklikDogrula, DURUM as SAGLIK } from './sayfaSagligi.js';
/* ⚠️ `kademeCoz` `risk.js`ten DEĞİL `degisiklik.js`ten geliyor: tür sözlüğü ile
   satırdaki kolonun BÜYÜĞÜNÜ alan mantık orada ve ikinci bir kopyası olamaz;
   kopya, kademe 2 kapısının iki farklı cevabı demek olurdu. */
import { durumGecir, DURUM, kademeCoz } from './degisiklik.js';

/** Tek koşumda doğrulanacak en fazla satır. */
export const EN_FAZLA_SATIR = 25;
const EN_FAZLA_BAYT = 2 * 1024 * 1024;

export const SEBEP = Object.freeze({
  BEKLEYEN_YOK: 'BEKLEYEN_YOK',
  SAYFA_ALINAMADI: 'SAYFA_ALINAMADI',
});

/**
 * Canlı sayfayı çeker.
 *
 * ⚠️⚠️ RENDER SERVİSİ VARSA ONDAN, çünkü kademe 2 doğrulaması JS hatalarını
 *    okumak zorunda ve o bilgi yalnız render servisinden geliyor. Statik
 *    çekimde `jsHatalari` alanı HİÇ dönmüyor (boş dizi değil), böylece ölçer
 *    o boyutu "ölçülemedi" işaretliyor ve kademe 2 asla `SAGLIKLI` demiyor.
 *
 * @returns {{html:string, durumKodu:number|null, jsHatalari:string[]|undefined}|null}
 */
export async function canliSayfa(adres, { getirici = safeGet, renderFn = renderUrlAyrintili } = {}) {
  try {
    const render = await renderFn(adres);
    if (render?.html) {
      return { html: render.html, durumKodu: render.status ?? null, jsHatalari: render.jsHatalari };
    }
  } catch (err) {
    logger.warn('[canli-dogrulama] render servisi başarısız', { adres, error: err?.message });
  }
  try {
    const res = await getirici(adres, {
      maxRedirects: 5,
      validateStatus: () => true,
      maxContentLength: EN_FAZLA_BAYT,
    });
    if (!res || typeof res.data !== 'string') return null;
    /* ⚠️ `jsHatalari` BİLEREK YOK: statik çekimde ölçülemiyor ve boş dizi
       göndermek "baktık, hata yoktu" demek olurdu. */
    return { html: res.data, durumKodu: res.status ?? null };
  } catch (err) {
    logger.warn('[canli-dogrulama] sayfa çekilemedi', { adres, error: err?.message });
    return null;
  }
}

/**
 * Bir kiracının UYGULANDI satırlarını canlı sayfada ölçer ve durumu ilerletir.
 *
 * @returns {{olculdu, sebep, bakilan, dogrulanan, bozulan, olculemeyen, satirlar}}
 */
export async function canliDogrulamaKosumu({
  tenantId,
  enFazlaSatir = EN_FAZLA_SATIR,
  db = prisma,
  sayfaGetir = canliSayfa,
} = {}) {
  if (!tenantId) throw new AppError('Site kimliği zorunlu.', 400);

  const bekleyen = await db.sayfaDegisikligi.findMany({
    where: { tenantId, durum: DURUM.UYGULANDI },
    orderBy: { uygulananAn: 'asc' },
    take: enFazlaSatir,
  });
  if (!bekleyen.length) {
    return { olculdu: false, sebep: SEBEP.BEKLEYEN_YOK, bakilan: 0, dogrulanan: 0, bozulan: 0, olculemeyen: 0, satirlar: [] };
  }

  /* ⚠️ Sayfa başına TEK çekim: aynı sayfadaki beş değişiklik için beş kez
     istek atmak müşterinin sitesini döverdi. */
  const sayfaOnbellegi = new Map();
  const satirlar = [];
  let dogrulanan = 0;
  let bozulan = 0;
  let olculemeyen = 0;

  for (const satir of bekleyen) {
    if (!sayfaOnbellegi.has(satir.sayfaUrl)) {
      sayfaOnbellegi.set(satir.sayfaUrl, await sayfaGetir(satir.sayfaUrl));
    }
    const sayfa = sayfaOnbellegi.get(satir.sayfaUrl);
    if (!sayfa?.html) {
      olculemeyen += 1;
      satirlar.push({ id: satir.id, sonuc: SEBEP.SAYFA_ALINAMADI, durum: satir.durum });
      continue;
    }

    /* ⚠️⚠️ "ÖNCEKİ SAYFA" ELİMİZDE YOK ve bu bilerek: satırın `oncesi` alanı
       yalnız DEĞİŞEN PARÇAYI tutuyor, sayfanın tamamını değil. Ölçer bunu
       biliyor ve önceki HTML olmadan "içerik zaten orada mıydı" sorusunu
       cevaplayamadığını `DEGRADED` ile söylüyor. Sahte bir "önceki sayfa"
       kurmak, ayırt edemediğimiz bir şeyi ayırt etmiş gibi göstermek olurdu. */
    const olcum = degisiklikDogrula({
      degisiklik: {
        beklenen: [[satir.sonrasi]],
        secici: satir.secici,
        tur: satir.tur,
      },
      oncekiHtml: null,
      sonrakiHtml: sayfa.html,
      kademe: kademeCoz(satir),
      jsHatalari: sayfa.jsHatalari,
      sonrakiDurumKodu: sayfa.durumKodu,
    });

    /* ⚠️⚠️ `DOGRULANDI` NE İDDİA EDİYOR: "istediğimiz değişiklik ŞU AN canlı
       sayfada var". "Onu biz koyduk" İDDİA ETMİYOR ve edemez, çünkü defter
       sayfanın değişiklik ÖNCESİ hâlini saklamıyor; yalnız değişen PARÇAYI
       (`oncesi`) tutuyor. `uygulamaOlc` önceki sayfa olmadan "zaten orada
       mıydı" sorusunu cevaplayamadığını `ONCEKI_HTML_YOK` ile söylüyor ve
       bütün sonucu `DEGRADED` yapıyor; o kod deploy anındaki önce/sonra çifti
       için yazıldı ve orada haklı.

       ⚠️⚠️ SAHTE BİR "ÖNCEKİ SAYFA" KURMADIM. `sonrasi`yı `oncesi` ile
       değiştirip önceki hâli üretmek matematiksel olarak mümkün ama ölçümü
       ÇÜRÜTÜRDÜ: o zaman `sonrasi` sayfada göründüğü HER durumda "artış"
       çıkardı ve "biz koyduk" ile "zaten oradaydı" ayrımı tamamen kaybolurdu.
       Cevaplayamadığımız soruyu cevaplamış gibi göstermektense, sorduğumuz
       soruyu daralttım.

       ⚠️ Panel de aynı cümleyi kuruyor ("sitede doğrulandı"), yani ekranla
          kayıt aynı şeyi söylüyor. */
    /* ⚠️ `icerikVar` BUGÜN FAZLALIK ve bilerek duruyor: içerik sayfada yoksa
       `uygulamaOlc` zaten `DEGISIKLIK_UYGULANMAMIS` bulgusu üretiyor ve
       aşağıdaki "yalnız önceki eksik" koşulu düşüyor. İkinci kapı olarak
       kalmasının sebebi, defterin en sonuçlu damgasının tek bir bulgu
       listesine bağlanmaması. Ölü kalmasın diye ölçerin bu değişmezi
       (içerik yoksa MUTLAKA bir bulgu var) ayrı bir nöbetçiyle kilitli. */
    const varlik = olcum.uygulama?.olcumler?.[0];
    const icerikVar = Number(varlik?.sonraki) > 0;
    /* ⚠️⚠️ GEVŞETME TEK BİR BULGUYA BAĞLI: sonucun sağlıklı olmamasının TEK
       sebebi `ONCEKI_HTML_YOK` olmalı. Başka herhangi bir bulgu (kademe 2'de
       ölçülemeyen JS hataları, içerik erimesi, kaybolan betik) damgayı
       ENGELLİYOR. İlk yazımda yalnız `BOZULDU` bulguları bakılıyordu ve
       kademe 2 satırı JS hataları HİÇ ölçülmeden doğrulanıyordu; kendi
       nöbetçim yakaladı. */
    const tumBulgular = [...(olcum.bulgular || []), ...(olcum.uygulama?.bulgular || [])];
    const yalnizOncekiEksik = tumBulgular.length > 0
      && tumBulgular.every((b) => b.kod === 'ONCEKI_HTML_YOK');

    if (olcum.durum === SAGLIK.SAGLIKLI || (icerikVar && yalnizOncekiEksik)) {
      await durumGecir({ tenantId, degisiklikId: satir.id, yeniDurum: DURUM.DOGRULANDI, db });
      dogrulanan += 1;
      satirlar.push({ id: satir.id, sonuc: 'DOGRULANDI', durum: DURUM.DOGRULANDI });
      continue;
    }

    if (olcum.durum === SAGLIK.BOZULDU) {
      /* ⚠️ Otomatik geri alma YOK: geri alma kanala yazma gerektiriyor ve bu
         modül siteye yazmıyor. Satır `BASARISIZ`a geçiyor, sebebi kayda
         giriyor ve karar insana kalıyor. */
      await durumGecir({
        tenantId,
        degisiklikId: satir.id,
        yeniDurum: DURUM.BASARISIZ,
        hataMesaji: String(olcum.ozet || 'Canlı ölçüm sayfada sorun buldu.').slice(0, 500),
        db,
      });
      bozulan += 1;
      satirlar.push({ id: satir.id, sonuc: 'BOZULDU', durum: DURUM.BASARISIZ, ozet: olcum.ozet });
      continue;
    }

    /* ⚠️⚠️ DEGRADED DAMGA VURDURMUYOR. Satır `UYGULANDI` kalıyor: bir sonraki
       koşumda (render servisi açıldığında, sayfa erişilir olduğunda) yeniden
       denenecek. "Ölçemedik" bir sonuç değil, bir bekleme durumu. */
    olculemeyen += 1;
    satirlar.push({ id: satir.id, sonuc: 'OLCULEMEDI', durum: satir.durum, ozet: olcum.ozet });
  }

  return {
    olculdu: true,
    sebep: null,
    bakilan: bekleyen.length,
    dogrulanan,
    bozulan,
    olculemeyen,
    satirlar,
  };
}

export default { canliDogrulamaKosumu, canliSayfa, SEBEP, EN_FAZLA_SATIR };
