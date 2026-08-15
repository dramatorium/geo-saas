import Link from "next/link";

/* ——— YAZI PANELİNE GİRİŞ ———
   08-15 kullanıcı kararı: "navbarda gözükmesin, sadece blog kısmında blog
   yazısının en sağında giriş olacak, oradan girilebilecek".
   08-16 kullanıcı isteği: aynısı Güncellemeler sayfasında da olacak. Panelin
   iki sekmesi var (Blog · Güncellemeler), o yüzden giriş de o iki sayfada
   duruyor ve bileşenin adı artık bloga bağlı değil.

   ⚠️⚠️ NAVBARA EKLEME. Bu bağlantı bilerek yalnız yazı yüzeylerinde duruyor
      (`/blog`, `/degisiklikler`). Menüye taşınırsa her ziyaretçi, müşteri
      dâhil, bir yönetim kapısı görür; ürünün kendi yüzeyi değil, arka oda
      kapısı.

   ⚠️ GİZLİ DEĞİL, SESSİZ. Bağlantının görünür olması bir güvenlik sorunu
      DEĞİL: gerçek kapı sunucuda, `/api/blog/panel/*` ADMIN rolü istiyor.
      Bağlantıyı saklamak güvenlik sağlamaz (security by obscurity), yalnız
      senin işini zorlaştırır. Bu yüzden küçük ve sessiz, ama var.

   ⚠️ `prefetch={false}`: panel adresini her blog ziyaretinde önceden çekmenin
      anlamı yok, ziyaretçilerin ezici çoğunluğu oraya gitmeyecek. */
export function YaziPaneliGirisi() {
  return (
    <Link
      href="/yazipaneli"
      prefetch={false}
      className="text-t3 hover:text-t1 focus-visible:outline-ac inline-flex items-center gap-1.5 rounded-md text-xs transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2"
      aria-label="Yazı paneline giriş"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="size-3.5"
        aria-hidden
      >
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
      Giriş
    </Link>
  );
}
