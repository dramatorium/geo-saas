import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { suggestSectorQueries } from '../services/citation/sectorQueryPacks.js';
import { resolveSchemaType } from '../services/boostEngine.js';
import { SECTOR_SCHEMA_PROFILES } from '../services/geoScoringEngine.js';

/**
 * SPOR SEKTÖRÜ KAPSAMI.
 *
 * ⚠️⚠️ NEDEN VAR (2026-09-10, kullanıcı: "geo audit spor sitelerini de
 *    taramalı"). Kapsam yokken spor siteleri `Organization`a düşüyordu.
 *    CANLI AUDIT UCUYLA ÖLÇÜLDÜ: tff.org 34,9/F · fotomac.com.tr 36,4/F ·
 *    mackolik.com 40,4/D · sporx.com 69,0/C — dördünde de
 *    `expectedSource: fallback`. Yanlış beklenen tip yalnız skoru değil
 *    ÖNERİYİ de bozuyordu: siteye "Organization ekle" deniyordu, oysa doğrusu
 *    kulüpte SportsOrganization, yayında NewsMediaOrganization.
 *
 * ⚠️⚠️ EN KRİTİK İDDİA "SPOR SALONU KULÜP DEĞİL". İlk yazımda `spor` etiketi
 *    "spor salonu"nu da yakalıyordu ve paket "spor salonu maçı ne zaman"
 *    üretiyordu; ölçülüp `haric` listesiyle düzeltildi. O liste düşerse
 *    salon/pilates/yoga işletmeleri ölçülemeyen sorgularla takip edilir.
 */
describe('spor: şema tipi çözümü', () => {
  test('kulüp ve federasyon SportsOrganization', () => {
    for (const s of ['futbol kulübü', 'basketbol takımı', 'voleybol federasyonu', 'sports club']) {
      assert.equal(resolveSchemaType([s]), 'SportsOrganization', `${s} yanlış tipe düştü`);
    }
  });

  test('spor yayıncılığı NewsMediaOrganization', () => {
    for (const s of ['spor haber portalı', 'spor medya', 'puan durumu sitesi']) {
      assert.equal(resolveSchemaType([s]), 'NewsMediaOrganization', `${s} yanlış tipe düştü`);
    }
  });

  test('⚠️ SPOR SALONU YEREL İŞLETME OLARAK KALDI (regresyon)', () => {
    /* Bu üçü kulüp değil; `ProfessionalService` doğru ve spor kuralları
       eklenirken BOZULMAMALI. Sıra hatası yapılırsa burası kırılır. */
    for (const s of ['spor salonu', 'pilates', 'yoga']) {
      assert.equal(resolveSchemaType([s]), 'ProfessionalService', `${s} kulüp sanıldı`);
    }
  });
});

describe('spor: sorgu paketi', () => {
  test('kulüp/lig BİLGİ niyetli sorgu alıyor, karar niyetli değil', () => {
    /* Haber paketiyle aynı gerekçe: kimse "en iyi futbol kulübü" diye
       sormuyor; motorlar spor sitesini bir maçı/skoru anlatırken anıyor. */
    const r = suggestSectorQueries({ sector: 'futbol kulübü', city: 'Rize' });
    assert.equal(r.matched, true, 'spor paketi eşleşmedi');
    assert.match(r.label, /Spor/);
    assert.ok(r.queries.length >= 3);
    for (const q of r.queries) {
      assert.doesNotMatch(q, /en iyi|tavsiye|nasıl seçilir/i,
        `spor paketinde karar niyetli şablon var: ${q}`);
    }
  });

  test('⚠️⚠️ spor salonu spor paketine DÜŞMÜYOR (ölçülmüş hata)', () => {
    for (const s of ['spor salonu', 'spor salonu ve fitness', 'yoga stüdyosu']) {
      const r = suggestSectorQueries({ sector: s, city: 'Rize' });
      assert.doesNotMatch(r.label || '', /Spor \/ Kulüp/,
        `${s} kulüp paketine düştü: "maçı ne zaman" gibi ölçülemeyen sorgu üretir`);
      assert.match(r.queries[0], /en iyi/i, `${s} karar niyetli sorgu almalı`);
    }
  });

  test('`haric` listesi paketin kendisinde duruyor', () => {
    /* Dışlama mekanizması silinirse yukarıdaki iddia da düşer; bu test
       mekanizmanın varlığını ayrıca tutuyor. */
    const r = suggestSectorQueries({ sector: 'spor kulübü' });
    assert.equal(r.matched, true);
    const salon = suggestSectorQueries({ sector: 'spor salonu' });
    assert.notEqual(salon.label, r.label, 'dışlama çalışmıyor: ikisi aynı pakete düşüyor');
  });
});

describe('spor: şema profilleri', () => {
  test('üç profil de var', () => {
    for (const t of ['SportsOrganization', 'SportsTeam', 'SportsEvent']) {
      assert.ok(SECTOR_SCHEMA_PROFILES[t], `${t} profili yok`);
      assert.ok(SECTOR_SCHEMA_PROFILES[t].properties.length >= 4, `${t} özellik listesi zayıf`);
    }
  });

  test('kulüp ile takım birbirini kabul ediyor', () => {
    /* Federasyon `SportsOrganization`, kulüp `SportsTeam` yazabiliyor;
       hangisini yazdığı işletmenin tercihi, biri diğerinden puan
       kaybetmemeli. */
    assert.ok(SECTOR_SCHEMA_PROFILES.SportsOrganization.acceptedTypes.includes('SportsTeam'));
    assert.ok(SECTOR_SCHEMA_PROFILES.SportsTeam.acceptedTypes.includes('SportsOrganization'));
  });

  test('maç sayfası için SportsEvent tarih ve taraf istiyor', () => {
    const p = SECTOR_SCHEMA_PROFILES.SportsEvent.properties;
    for (const alan of ['startDate', 'competitor', 'location']) {
      assert.ok(p.includes(alan), `SportsEvent profilinde ${alan} yok`);
    }
  });
});
