/**
 * geo-saas HTTP istemcisi.
 *
 * ⚠️⚠️ BU AJAN ANA UYGULAMANIN İÇİNDE DEĞİL, YANINDA. Prisma'ya, Redis'e ya da
 *    herhangi bir sunucu modülüne dokunmuyor; yalnız yayınlanmış HTTP uçlarını
 *    çağırıyor. Sebebi bilinçli: üretimde para tahsil eden uygulamanın
 *    bağımlılıkları, Docker imajı ve veritabanı şeması bu deneyden etkilenmesin.
 *    İleride worker'a taşınacaksa taşınacak tek şey `graf.ts`, bu dosya değil.
 *
 * ⚠️ SALT OKUNUR. Buradaki hiçbir fonksiyon POST/PATCH/DELETE yapmıyor (giriş
 *    hariç). Ajan öneriyor, uygulamıyor; yayın kapısı bilerek yok.
 */

const TABAN = process.env.OKAMI_API_URL || 'http://localhost:3000';

let jetonBellek: string | null = null;

async function istek<T>(yol: string, secenek: RequestInit = {}): Promise<T> {
  const yanit = await fetch(`${TABAN}${yol}`, {
    ...secenek,
    headers: {
      'content-type': 'application/json',
      ...(jetonBellek ? { authorization: `Bearer ${jetonBellek}` } : {}),
      ...(secenek.headers || {}),
    },
  });

  const govde = await yanit.text();
  let ayrisan: any = null;
  try { ayrisan = govde ? JSON.parse(govde) : null; } catch { /* HTML hata sayfasi olabilir */ }

  if (!yanit.ok) {
    /* ⚠️ SAĞLAYICI HATASINI YUTMA (bu depoda pahalıya patlamış bir ders):
       uzak servisin KENDİ kodunu ve mesajını taşı, yoksa arıza yanlış
       katmanda aranır. 08-13'te iyzico'nun errorCode'u loglanmadığı için
       checkout arızası günlerce yanlış yerde arandı. */
    const kod = ayrisan?.code || ayrisan?.error?.code || '';
    const mesaj = ayrisan?.message || ayrisan?.error?.message || govde.slice(0, 200);
    throw new Error(`${yol} -> ${yanit.status}${kod ? ` [${kod}]` : ''}: ${mesaj}`);
  }
  return ayrisan as T;
}

/** Giriş yapar ve jetonu bellekte tutar. Tek yazma işlemi burası (oturum açma). */
export async function girisYap(eposta: string, parola: string): Promise<void> {
  const yanit = await istek<{ token?: string; accessToken?: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: eposta, password: parola }),
  });
  const jeton = yanit.token || yanit.accessToken;
  if (!jeton) throw new Error('Giriş yanıtında jeton yok; alan adı değişmiş olabilir.');
  jetonBellek = jeton;
}

export const portfoy = () => istek<{ tenants: any[] }>('/api/dashboard/portfolio');
export const tenantDetay = (id: string) => istek<any>(`/api/tenants/${id}`);
export const sorgular = (id: string) => istek<any>(`/api/tenants/${id}/queries`);

/* Panel sekmelerinin veri kaynakları. Dört teşhis kolunun her biri kendi
   ucundan besleniyor; hiçbiri uydurma, tamamı routes/insights.js'te kayıtlı. */
export const icgoru = (id: string) => istek<any>(`/api/v1/insights/${id}`);
export const robotsDenetimi = (id: string) => istek<any>(`/api/v1/insights/${id}/robots-audit`);
export const aiTarayicilar = (id: string) => istek<any>(`/api/v1/insights/${id}/ai-crawlers`);
export const dizinVarligi = (id: string) => istek<any>(`/api/v1/insights/${id}/directory-presence`);
export const rakipSeo = (id: string) => istek<any>(`/api/v1/insights/${id}/competitor-seo`);
export const varlikDenetimi = (id: string) => istek<any>(`/api/v1/insights/${id}/entity-audit`);

/**
 * Bir ucun patlaması TÜM ajanı düşürmesin: eksik veri bir teşhis girdisidir,
 * hata değil. Örneğin `directory-presence` planı yetmeyen bir tenant'ta 403
 * döner; bu "otorite kolunu çalıştıramadık" demektir, çökme sebebi değil.
 */
export async function yumusak<T>(ad: string, f: () => Promise<T>): Promise<{ ad: string; veri: T | null; hata: string | null }> {
  try {
    return { ad, veri: await f(), hata: null };
  } catch (e) {
    return { ad, veri: null, hata: e instanceof Error ? e.message : String(e) };
  }
}
