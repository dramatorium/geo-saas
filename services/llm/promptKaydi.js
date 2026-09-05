/**
 * PROMPT KAYDI: üretken çağrıların sürümlü künyesi.
 *
 * ⚠️⚠️ NEDEN VAR (Faz 0 boşluk 2). Şemada `promptVersion`/`skillVersion` için
 *    SIFIR eşleşme vardı. Bugün bir taslağın kalitesi düşse "bunu hangi prompt
 *    sürümü yazdı" sorusu cevaplanamıyor; atıf ÖLÇÜMÜNDE künye disiplini var
 *    (`services/citation/protokol.js` → `PROTOKOL_SURUMU`, `SKOR_YONTEMI`),
 *    ÜRETİM tarafında yoktu. Bu dosya o eksiği kapatıyor.
 *
 * ⚠️⚠️ NÖBETÇİNİN KAPSADIĞI VE KAPSAMADIĞI ŞEY, DÜRÜSTÇE:
 *    KAPSAR   : künyesiz bir `generate()` çağrı noktası eklenemez
 *               (`test/prompt-kaydi.test.js` kaçağı kırmızı verir), kayıtlı
 *               her ad gerçekten kullanılıyor, sürümler geçerli.
 *    KAPSAMAZ : prompt METNİNİ değiştirip `surum`u artırmamak. Bugün bu İNSAN
 *               DİSİPLİNİ; makineye bağlanmadı.
 *    ⚠️ Neden bağlanmadı (denendi ve elendi, tahmin değil): metin sınırını
 *       makineye tarif etmenin üç yolu var ve üçü de kötü.
 *         · Saran fonksiyonun tamamını özetlemek: prompt'la İLGİSİZ her
 *           düzenleme testi kırar (bu 12 dosya sık değişiyor), yani nöbetçi
 *           gürültüye boğulur ve gürültülü nöbetçi kapatılır.
 *         · Dosyaya işaretçi yorumu koymak: işaretçiler kayar, silinir,
 *           kopyalanır; bu depoda nöbetçileri kaynak METNİNE bağlamak zaten
 *           tekrar eden bir hata sınıfı.
 *         · Dosyanın tamamını özetlemek: yukarıdakinin daha kötüsü.
 *       Yarım bir nöbetçi, olmayan nöbetçiden KÖTÜDÜR: "korunuyor" hissi verir.
 *       Sürüm artırma disiplini bu yüzden burada AÇIKÇA yazılı bir kural.
 *
 * ⚠️ YENİ BİR `generate()` ÇAĞRI NOKTASI EKLEYEN BURAYA DA SATIR YAZAR.
 *    `test/prompt-kaydi.test.js` künyesiz çağrı noktası bulursa kırmızı verir;
 *    yani "unutmak" mümkün değil, bilerek istisnaya yazmak gerekir.
 */

/**
 * Kayıtlı promptlar.
 *
 * `dosya`      : çağrının yaşadığı yol (nöbetçi orayı okuyor).
 * `surum`      : ELLE artırılır; kayıtlara bu sayı yazılır.
 *                ⚠️ PROMPT METNİNİ DEĞİŞTİREN BU SAYIYI ARTIRIR. Artırmazsan
 *                   kayıtlar yalan söyler: "v1 yazdı" der ama v1 artık o
 *                   metin değildir ve sürümler arası kıyas anlamsızlaşır.
 */
export const PROMPTLAR = Object.freeze({
  'icerik-taslagi': Object.freeze({
    /* v2 (09-03): güvenilmeyen içerik çiti + sınır kuralı eklendi. */
    surum: 2, dosya: 'services/content/contentDrafts.js',
  }),
  'studio-yazar': Object.freeze({
    /* v2 (09-03): güvenilmeyen içerik çiti + sınır kuralı eklendi. */
    surum: 2, dosya: 'services/studio/aiWriter.js',
  }),
  'sss-uretimi': Object.freeze({
    /* v2 (09-03): güvenilmeyen içerik çiti + sınır kuralı eklendi. */
    surum: 2, dosya: 'services/boost/faqGenerator.js',
  }),
  'aksiyon-yazari': Object.freeze({
    surum: 1, dosya: 'services/insights/actionWriter.js',
  }),
  'anlamsal-cikarim': Object.freeze({
    /* v2 (09-03): güvenilmeyen içerik çiti + sınır kuralı eklendi. */
    surum: 2, dosya: 'services/boost/semanticExtractor.js',
  }),
  'anahtar-kelime-varyanti': Object.freeze({
    surum: 1, dosya: 'services/boostEngine.js',
  }),
  'sorgu-hunisi': Object.freeze({
    surum: 1, dosya: 'services/citation/queryFunnel.js',
  }),
  'sorgu-uretimi': Object.freeze({
    surum: 1, dosya: 'services/citation/queryGenerator.js',
  }),
  'rakip-kesfi': Object.freeze({
    surum: 1, dosya: 'services/analytics/discoveryEngine.js',
  }),
  'haftalik-rapor': Object.freeze({
    surum: 1, dosya: 'services/notifications/reportGenerator.js',
  }),
  'strateji': Object.freeze({
    surum: 1, dosya: 'services/analytics/aiStrategist.js',
  }),
  'kirmizi-takim': Object.freeze({
    surum: 1, dosya: 'services/agents/isler.js',
  }),
  'sentetik-kitle': Object.freeze({
    surum: 1, dosya: 'services/agents/isler.js',
  }),
  'icerik-uyarlama': Object.freeze({
    surum: 1, dosya: 'services/skills/uretim.js',
  }),
  'metin-insanlastirma': Object.freeze({
    surum: 1, dosya: 'services/skills/uretim.js',
  }),
  'kisisel-marka-yazimi': Object.freeze({
    surum: 1, dosya: 'services/skills/uretim.js',
  }),
  'lansman-taslagi': Object.freeze({
    surum: 1, dosya: 'services/skills/uretim.js',
  }),
  'yorum-yaniti': Object.freeze({
    surum: 1, dosya: 'services/skills/uretim.js',
  }),
  'sektor-tespiti': Object.freeze({
    surum: 1, dosya: 'controllers/tenantController.js',
  }),
});

/**
 * Çağrı noktasının `generate()`e geçireceği künye.
 *
 * ⚠️ BİLİNMEYEN AD SESSİZCE GEÇMİYOR. Yazım hatası (`'sss-uretim'`) künyeyi
 *    `null` yapıp kaydı sessizce künyesiz bırakırdı; bu, kaydın hiç olmaması
 *    kadar kötü ama fark edilmesi daha zor. Açılışta fırlatmak, hatayı ilk
 *    çağrıdan önce görünür kılıyor.
 */
export function promptKunyesi(ad) {
  const kayit = PROMPTLAR[ad];
  if (!kayit) {
    throw new Error(`Bilinmeyen prompt adı: ${ad}. services/llm/promptKaydi.js içine kaydet.`);
  }
  return { ad, surum: kayit.surum };
}

export default { PROMPTLAR, promptKunyesi };
