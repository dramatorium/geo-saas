/**
 * SÜREÇ ADIMLARI — panelin sihirbaz ekranları, telefon kadrajına uyarlanmış.
 *
 * ⚠️⚠️ METİNLER ÜRÜNÜN GERÇEK SİHİRBAZINDAN. Kaynak `panel/01-sihirbaz.js`
 *    `wizardStepContent()`. Pazarlama için yeni adım UYDURMA.
 *    BİLİNÇLİ SAPMA (2026-09-14): 4. adımın seçenek alt yazılarından ikisi
 *    panelden ayrışıyor. Panel "Worker üzerinden bağlanır" ve "API çıktıları
 *    manuel alınır" diyor (panel/01-sihirbaz.js:340); landing'de görünür
 *    jargon yasak olduğu için burada "Cloudflare üzerinden bağlanır" ve
 *    "Çıktıları kendiniz eklersiniz" yazıyor. Seçeneklerin adları, sırası ve
 *    varsayılanı (WordPress seçili) panelle aynı: panel/00-cekirdek.js:576-580,
 *    varsayılan panel/01-sihirbaz.js:641.
 * ⚠️ BİÇİM DE PANELDEN: ölçüler `public/app.html` `.okami-onb` bloğundan alındı
 *    (girdi 12px yarıçap · düğme 12px yarıçap · seçenek 13px ve 1,5px kenar ·
 *    etiket 12,5px/600 · başlık 22px/700/-0,02em) ve telefon genişliğine
 *    oranlandı (~0,72). Şekiller ve renkler aynı, yalnız ölçek küçük.
 *
 * ⚠️ TEK BİLİNÇLİ SAPMA: panelde girdi zemini `--card` (#232327), yani kartla
 *    AYNI renk ve yalnız kenarıyla ayrılıyor. Telefon ölçeğinde o kenar
 *    kayboluyordu, bu yüzden girdi bir kademe koyu `--inset` (#2b2b30) kullanıyor.
 *    Panelin kendi jeton setinin içinde kalan bir düzeltme, yeni renk değil.
 *    ⚠️ Panelde de aynısını yapmak istersen bu bir ÜRÜN kararı, önce sor.
 */

import type { SimgeAdi } from "./SurecSimgeleri";

function Baslik({ ust, alt }: { ust: string; alt?: string }) {
  return (
    <div className="mb-3.5">
      <p className="text-[15px] leading-tight font-bold tracking-[-0.02em] text-[#f7f7f5]">
        {ust}
      </p>
      {alt ? <p className="mt-1 text-[10.5px] leading-snug text-[#d4d0ca]">{alt}</p> : null}
    </div>
  );
}

function Alan({ etiket, deger, sonuk = false }: { etiket: string; deger: string; sonuk?: boolean }) {
  return (
    <div className="mb-2.5">
      <span className="mb-1 block text-[9.5px] font-semibold text-[#f7f7f5]">{etiket}</span>
      <div className="rounded-[9px] border border-white/13 bg-[#2b2b30] px-2.5 py-2">
        <span className={`block text-[10.5px] ${sonuk ? "text-[#9d988f]" : "text-[#f7f7f5]"}`}>
          {deger}
        </span>
      </div>
    </div>
  );
}

/* `.btn.btn-ink` — panelde ana düğme MAVİ (`--mavi #2f6ceb`). Sihirbazın
   düğmesi giriş ekranıyla ayrışıyor: giriş 09-10'da beyaza döndü, sihirbaz
   mavide kaldı. Buradaki sihirbaz, o yüzden mavi. */
function Dugme({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-[9px] bg-[#2f6ceb] px-3 py-2 text-center text-[11px] font-semibold text-white">
      {children}
    </div>
  );
}

/* `.opt` — seçili durum panelde AKSAN (terrakota), mavi değil. */
function Secenek({
  ad,
  not,
  secili = false,
}: {
  ad: string;
  not?: string;
  secili?: boolean;
}) {
  return (
    <div
      className={`mb-2 flex items-center gap-2.5 rounded-[10px] border-[1.5px] px-2.5 py-2 ${
        secili ? "border-[#e8794a] bg-[rgba(232,121,74,0.16)]" : "border-white/13"
      }`}
    >
      <span
        className={`grid size-[15px] shrink-0 place-items-center rounded-[5px] border-[1.5px] ${
          secili ? "border-[#e8794a] bg-[#e8794a] text-white" : "border-white/13"
        }`}
      >
        {secili ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" className="size-[9px]">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10.5px] font-semibold text-[#f7f7f5]">{ad}</span>
        {not ? <span className="mt-px block text-[9px] text-[#9d988f]">{not}</span> : null}
      </span>
    </div>
  );
}

/* `simge` (2026-09-14): ana sayfadaki Süreç şeridinde adımın üstündeki karonun
   simgesi (`SurecSimgeleri.tsx`). Eşleme adla, dizinle değil: adımların sırası
   değişirse simge adımıyla birlikte taşınsın. Telefon ekranı (`ekran`) bu
   alanı kullanmıyor. */
export const ADIMLAR: { ad: string; not: string; simge: SimgeAdi; ekran: React.ReactNode }[] = [
  {
    ad: "Site adresinizi girin",
    not: "Başlamak için web sitenizin adresini yazıyorsunuz; marka profilinizi sizin için siteden çıkarıyoruz.",
    simge: "site",
    ekran: (
      <>
        <Baslik ust="Hoş geldiniz" alt="Adresinizi girin, profilinizi çıkaralım." />
        <Alan etiket="Web siteniz" deger="ornek.com" sonuk />
        <div className="mt-3.5">
          <Dugme>Devam et</Dugme>
        </div>
      </>
    ),
  },
  {
    ad: "Marka profilinizi inceleyin",
    not: "Sitenize dayalı bir marka profili çıkarıyoruz. İnceleyip düzeltebiliyorsunuz; bot koruması erişimi kısıtlamışsa bunu da söylüyoruz.",
    simge: "profil",
    ekran: (
      <>
        <Baslik ust="Marka profiliniz" alt="Sitenizden çıkardık. İnceleyip düzenleyin." />
        <Alan etiket="İşletme" deger="Örnek Mimarlık" />
        <Alan etiket="Sektör" deger="Mimarlık ve tasarım" />
        <Alan etiket="Şehir" deger="İstanbul" />
      </>
    ),
  },
  {
    ad: "Rakiplerinizi belirleyin",
    not: "Rakipler pazar konumunuzu çıkarmamıza yarıyor. Listeyi inceleyip düzenleyebilir, kendiniz de ekleyebilirsiniz.",
    simge: "rakip",
    ekran: (
      <>
        <Baslik ust="Rakipleriniz" alt="Pazar konumunuzu bunlara göre çıkarıyoruz." />
        {["rakip-a.com", "rakip-b.com", "rakip-c.com"].map((r) => (
          <div
            key={r}
            className="mb-2 flex items-center justify-between rounded-[9px] border border-white/13 bg-[#2b2b30] px-2.5 py-2"
          >
            <span className="text-[10.5px] text-[#f7f7f5]">{r}</span>
            <span aria-hidden className="text-[11px] text-[#9d988f]">
              ×
            </span>
          </div>
        ))}
        <div className="mt-3 flex gap-2">
          <div className="flex-1 rounded-[9px] border border-white/13 bg-[#2b2b30] px-2.5 py-2 text-[10.5px] text-[#9d988f]">
            rakip ekleyin
          </div>
          <div className="rounded-[9px] border border-white/13 px-2.5 py-2 text-[10.5px] font-semibold text-[#d4d0ca]">
            Ekle
          </div>
        </div>
      </>
    ),
  },
  {
    ad: "Kurulumu tamamlayın ve ilk taramayı başlatın",
    /* 2026-09-14 DÜZELTİLDİ. Eskisi (geri almak için): "Sitenizi nasıl
       bağlayacağınızı seçiyorsunuz. Kurulum bittiğinde ilk tarama başlıyor."
       İkinci cümle kodla çelişiyordu: bu adımda hiçbir şey kurulmuyor, seçim
       yalnız kaydediliyor (services/queue/processors/onboardingProcessor.js:124)
       ve "İlk taramayı başlat" kurulumu beklemiyor (panel/01-sihirbaz.js:336-354).
       Siteye neyin, hangi pakette eklendiği de bu satırda cevapsızdı
       (ziyaretçi değerlendirmesi 4.6).
       KAYNAK: üç yol panel/00-cekirdek.js:576-580; siteye bilgi ekleme
       ücretsizde kapalı (config/plans.js:218), eklenti indirme
       routes/edge.js:39, çıktı sunumu controllers/edgeController.js:66.
       DENENDİ VE ELENDİ: "Sitenize yayınlama". İçerik taslağının yayınıyla
       karışıyordu; kapı eklentide ve çıktı sunumunda, "bilgi ekleme" ona uyuyor.
       DİKKAT: bu metin ANA SAYFADA görünüyor (Surec.tsx listesi), yalnız
       telefon ekranında değil.
       ÖLÇÜM (2026-09-14, ana sayfa, Chromium): not 1440x900 ve 390x844'te 2
       satırdan 4 satıra çıktı (46px'ten 91px'e); öteki üç adım 3 satır. */
    not: "WordPress eklentisi, Cloudflare ya da elle kurulumdan birini seçip ilk taramayı başlatıyorsunuz; tarama bağlantıyı beklemez. Sitenize bilgi ekleme ücretli paketlerde açılır.",
    simge: "kurulum",
    ekran: (
      <>
        <Baslik ust="Kurulumu tamamlayın" alt="Bağlantı yolunu seçin, taramayı başlatalım." />
        {/* 2026-09-14: seçenekler sihirbazla eşlendi (panel/00-cekirdek.js:576-580;
            alt yazı sapması dosya başında). Eskisi (geri almak için):
            "WordPress eklentisi / Tek tıkla kurulum" seçili ve "Kod parçası /
            Sitenin baş bölümüne". İkisi de yanlıştı: eklenti zip olarak
            yükleniyor ve üç alan elle giriliyor
            (wp-plugin/geo-saas-injector/readme.txt:28-32); sihirbazda "kod
            parçası" seçeneği yok ve Cloudflare hiç görünmüyordu.
            ÖLÇÜM (2026-09-14, anlat-test ekranlar kipi, 1440x900): üç seçenek
            ve düğmeden sonra ekran kabının altında 271px boş kaldı (öteki üç
            ekranda 313 ile 383px arası); taşma yok. */}
        <Secenek ad="WordPress" not="Eklenti ile bağlanır" secili />
        <Secenek ad="Cloudflare" not="Cloudflare üzerinden bağlanır" />
        <Secenek ad="Manuel" not="Çıktıları kendiniz eklersiniz" />
        <div className="mt-3.5">
          <Dugme>İlk taramayı başlat</Dugme>
        </div>
      </>
    ),
  },
];
