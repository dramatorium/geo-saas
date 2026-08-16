import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

/* ——— ON-DEMAND YENİLEME ———
   Panelden bir yazı yayınlandığında Express bu ucu çağırıyor ve ilgili blog
   sayfalarının önbelleği düşüyor, yani yazı ANINDA sitede görünüyor.

   ⚠️⚠️ BU UÇ OLMASAYDI belirti sessiz olurdu: panel "yayınlandı" der, site
      önbellek süresi dolana kadar yazıyı göstermez. Kullanıcı da yayınlamayı
      tekrar tekrar dener.

   ⚠️ ANAHTAR ZORUNLU. Anahtarsız çağrı 401. Aksi hâlde herkes önbelleği
      düşürebilir; tek başına veri sızdırmaz ama bedava bir yük kapısı olur.
   ⚠️ Anahtar `REVALIDATE_SECRET`, iki tarafta da AYNI olmalı (Express
      `services/blog/nextYenile.js` gönderiyor). Landing'de tanımlı değilse uç
      503 dönüyor; sessizce "başarılı" demek yanlış olurdu, çünkü hiçbir şey
      tazelenmemiş olur.
   ⚠️ `dynamic = "force-dynamic"`: bu uç asla önbelleğe alınmamalı. */
export const dynamic = "force-dynamic";

export async function POST(istek: Request) {
  const gizli = process.env.REVALIDATE_SECRET;
  if (!gizli) {
    return NextResponse.json(
      { error: true, message: "Yenileme anahtarı tanımlı değil." },
      { status: 503 },
    );
  }
  if (istek.headers.get("x-yenile-anahtari") !== gizli) {
    return NextResponse.json({ error: true, message: "Yetkisiz." }, { status: 401 });
  }

  let govde: unknown;
  try {
    govde = await istek.json();
  } catch {
    return NextResponse.json({ error: true, message: "Geçersiz gövde." }, { status: 400 });
  }

  const yollar = (govde as { yollar?: unknown })?.yollar;
  if (!Array.isArray(yollar) || yollar.length === 0) {
    return NextResponse.json({ error: true, message: "Yol listesi boş." }, { status: 400 });
  }

  /* ⚠️ İZİN VERİLEN YOL LİSTESİ DAR TUTULUYOR. Uç ele geçse bile tüm siteyi
     tazeletemesin; yetki genişliğini gerektiği kadar veriyoruz.
     ⚠️ `/degisiklikler` 08-16'da eklendi: güncellemeler de panelden yazılmaya
        başladı. Yeni bir panel yüzeyi eklersen yolunu BURAYA DA ekle, yoksa
        yayınlanan kayıt sitede geç görünür ve belirtisi sessiz olur. */
  const temiz = yollar
    .filter((y): y is string => typeof y === "string")
    .map((y) => y.trim())
    .filter((y) => y === "/blog" || y === "/degisiklikler" || /^\/blog\/[a-z0-9-]+$/.test(y));

  if (!temiz.length) {
    return NextResponse.json({ error: true, message: "Geçerli yol yok." }, { status: 400 });
  }

  for (const yol of temiz) revalidatePath(yol);
  return NextResponse.json({ error: false, yenilenen: temiz });
}
