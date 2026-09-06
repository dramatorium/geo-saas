/**
 * KOMUTA MERKEZİ: yükleme başarısız olduğunda ekran ne diyor.
 *
 * ⚠️⚠️ ÖLÇÜLMÜŞ ARIZA (2026-09-06, canlı ekran görüntüsü). Özet ucu 409
 *    (`WORKSPACE_REQUIRED`) dönünce hata dalı yalnız DÖRT kartı yazıyordu;
 *    kalan beşi ("Harcama sınırı", "Otomasyon performansı", "Yetenekler",
 *    "Planlananlar", "Bağlantılar") SONSUZA KADAR "Yükleniyor…" kalıyordu.
 *    Dosyanın kendi kuralı "gelmeyen veriyi yokmuş gibi okutma" diyor; kural
 *    doğruydu, uygulaması eksikti.
 *
 * ⚠️ Nöbetçi listeyi ELLE saymıyor: markup'taki her `komuta*Govde` kabını
 *    bulup listeyle karşılaştırıyor. Yeni bir kart eklendiğinde bu test,
 *    hata dalına eklenmediyse kırmızıya döner.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const KOD = readFileSync(path.join(process.cwd(), 'panel/08b-komuta.js'), 'utf8');

/** Yorumları eleyip kaynağı döndür (nöbetçi kendi açıklamasına takılmasın). */
const KODSUZ = KOD.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function listeyiOku() {
  const m = KODSUZ.match(/const KOMUTA_GOVDELERI = \[([\s\S]*?)\];/);
  assert.ok(m, 'KOMUTA_GOVDELERI listesi bulunamadı');
  return m[1].match(/'([^']+)'/g).map((x) => x.replace(/'/g, ''));
}

test('⚠️⚠️ "Yükleniyor…" yazan HER kart hata dalında da yazılıyor', () => {
  /* Markup'ta acilista "Yukleniyor" gosteren kaplar. */
  const yukleyenler = [...KOD.matchAll(/id="(komuta[A-Za-z]+Govde)"[^>]*>Yükleniyor/g)].map((m) => m[1]);
  assert.ok(yukleyenler.length >= 8, `beklenenden az kap bulundu: ${yukleyenler.length}`);

  const liste = listeyiOku();
  const eksik = yukleyenler.filter((id) => !liste.includes(id));
  assert.deepEqual(eksik, [],
    `bu kartlar yükleme hatasında "Yükleniyor…" olarak KALIR: ${eksik.join(', ')}`);
});

test('⚠️ elle tetiklenen onarım kartı listede DEĞİL (denenmemiş tarama başarısız gösterilemez)', () => {
  assert.ok(!listeyiOku().includes('komutaOnarimGovde'),
    'onarım kartı elle tetikleniyor; oraya hata yazmak yapılmamış bir işi başarısız gösterirdi');
});

test('⚠️⚠️ ÇALIŞMA ALANI YOKSA KIRMIZI GÖSTERİLMİYOR (arıza değil, durum)', () => {
  const govde = KODSUZ.slice(KODSUZ.indexOf('async function komutaYukle'), KODSUZ.indexOf('async function ozOnarimTara'));
  const dal = govde.slice(govde.indexOf("WORKSPACE_REQUIRED"));
  assert.match(dal, /bilgi:\s*true/,
    'çalışma alanı olmaması bir bozukluk değil; kırmızıya boyamak kullanıcıyı olmayan bir arızayı aramaya gönderir');
});

test('⚠️ çalışma alanı mesajı NE OLDUĞUNU açıklıyor, yalnız "yok" demiyor', () => {
  const govde = KODSUZ.slice(KODSUZ.indexOf('async function komutaYukle'), KODSUZ.indexOf('async function ozOnarimTara'));
  assert.match(govde, /onay kuyruğu/, 'ekranın ne işe yaradığı söylenmeli');
  assert.match(govde, /harcama sınırı/i);
});

test('gerçek hata (ağ/500) HÂLÂ kırmızı: iki durum karıştırılmıyor', () => {
  const govde = KODSUZ.slice(KODSUZ.indexOf('async function komutaYukle'), KODSUZ.indexOf('async function ozOnarimTara'));
  const baskaDal = govde.slice(govde.indexOf('} else {'));
  assert.match(baskaDal, /komutaHata\(/);
  assert.ok(!/bilgi:\s*true/.test(baskaDal),
    'gerçek yükleme hatası bilgi tonunda gösterilirse kullanıcı arızayı fark etmez');
});
