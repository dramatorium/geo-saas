import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RehberSayfasi } from "@/components/ui/RehberSayfasi";
import { rehberBul, kategoriRehberleri } from "@/lib/rehberler";

/* GEO kategorisindeki rehberler.
   ⚠️ KÖK CATCH-ALL AÇMA — gerekçe `src/lib/rehberler.ts`in başında:
      Next'in sırası `dosya sistemi → afterFiles rewrite`, kök seviyede bir
      `[...slug]` route'u `/dashboard`, `/login`, `/api/*` gibi Express'e
      giden yolları yutar ve paneli kırar. Bu yüzden üç açık rota var. */

export function generateStaticParams() {
  return kategoriRehberleri("geo").map((r) => ({ dilim: r.slug.split("/")[1] }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ dilim: string }>;
}): Promise<Metadata> {
  const { dilim } = await params;
  const r = rehberBul(`geo/${dilim}`);
  if (!r) return {};
  return {
    title: `${r.baslik} · Okami`,
    description: r.ozet,
    alternates: { canonical: `/${r.slug}` },
  };
}

export default async function Sayfa({ params }: { params: Promise<{ dilim: string }> }) {
  const { dilim } = await params;
  const r = rehberBul(`geo/${dilim}`);
  if (!r) notFound();
  return <RehberSayfasi rehber={r} />;
}
