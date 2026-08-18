-- Planı VEREN paketin kimliği.
--
-- ⚠️⚠️ NEDEN GEREKLİ (08-18'de ölçülen yetki deliği). Kademe (`plan`) müşterinin
--    ne yapabileceğinin TAVANI; paket ise ne SATIN ALDIĞI. Kısıt paketten
--    geliyor (`config/plans.js` → `limitler`) ve yetki hesabına paket kimliği
--    üzerinden giriyor.
--
--    Abonelikte o kimlik `BillingSubscription.packageId`de duruyordu. Tek çekim
--    yolu eklendiğinde (08-17) hiçbir yere yazılmadı: ödeme planı veriyor ama
--    hangi paketle verdiğini kaydetmiyordu. Sonuç, deponun 08-14'te kapattığı
--    para kaybı ikinci kapıdan geri geldi: tek çekimle SEO Danışmanlığı alan
--    müşteri paketin kapattığı SEKİZ hakkın hepsini (injector dahil) açık aldı.
--
-- ⚠️ NULL VARSAYILAN BİLİNÇLİ. Mevcut tüm satırlar NULL kalıyor ve NULL =
--    "paket kısıtı yok, yalnız kademe limitleri", yani bu migration yayına
--    çıktığı gün hiçbir mevcut müşterinin hakkı KAPANMIYOR. Geriye dönük
--    doldurma da yapmıyoruz: eski tek çekim ödemelerinin paketi `Payment`
--    satırlarında duruyor ama oradan doldurmak, süresi çoktan dolmuş bir
--    ödemenin kısıtını bugünkü plana yapıştırma riski taşır.
--
-- ⚠️ İNDEKS YOK, BİLEREK: bu kolon hiçbir sorguda filtre değil. Yalnız
--    workspace tekil okumasında (`getWorkspacePlanAccess`) SELECT ediliyor.
--
-- ⚠️ Tamamen eklemeli: kolon düşmüyor, tip daralmıyor, veri taşınmıyor.

ALTER TABLE "Workspace"
  ADD COLUMN "planPackageId" TEXT;
