/**
 * VERİTABANI SAĞLIĞI — Prisma'nın rahatlatmasına izin verme.
 *
 * ⚠️⚠️ EN ÖNEMLİ TASARIM KARARI: YORUM SATIR SAYISINA BAĞLI. Üretimde ölçüldü
 *    (2026-08-21): `User` tablosunda 10.100 sequential scan var ama tablo
 *    **8 satır**. O ölçekte seq scan ZATEN DOĞRU ve index'ten hızlı; "10.100
 *    seq scan, index ekle" demek ölçülmemiş tavsiye üretmek olurdu. Bu modül
 *    ham sinyali her zaman veriyor ama YORUMU (`anlamli: true`) yalnız tablo
 *    eşiği aştığında açıyor.
 *    Aynı şey index'ler için de geçerli: `idx_scan = 0` olan index'ler var,
 *    ama sebebi index'in gereksiz olması değil, planlayıcının 26 satırlık
 *    tabloda seq scan'i seçmesi. Küçük tabloda "kullanılmayan index" bulgusu
 *    SİLİNMESİ gereken bir şey değil.
 *
 * ⚠️ UZANTI GEREKTİRMİYOR. `pg_stat_statements` kurulu değil ve kurmak Postgres
 *    yeniden başlatması ister; buradaki sorguların hepsi çekirdek `pg_stat_*`
 *    görünümlerinden okuyor, yani bugün de çalışıyor.
 *
 * ⚠️ SALT OKUMA. Teşhis yüzeyinin yan etkisi olmamalı.
 */

import prisma from '../db/prisma.js';

/**
 * Yorumun açılacağı satır eşiği.
 *
 * ⚠️ 10.000 keyfî değil: Postgres planlayıcısı küçük tablolarda seq scan'i
 *    bilinçli seçiyor ve o seçim DOĞRU. Bu eşiğin altında "index eksik" ya da
 *    "index kullanılmıyor" demek, planlayıcının doğru kararını arıza sanmak olur.
 */
export const ANLAMLILIK_ESIGI = 10000;

/** Bağlantı doygunluğu bu oranı geçerse uyarı. */
export const BAGLANTI_UYARI_ORANI = 0.8;

/** Cache hit bunun altına düşerse uyarı (Postgres'te 0,99 tipik). */
export const CACHE_HIT_ALT_SINIR = 0.95;

const sayi = (v) => (v === null || v === undefined ? null : Number(v));

/**
 * @param {object} o
 * @param {object} [o.db] Prisma istemcisi (`$queryRaw` şablon literali gerekiyor;
 *   `$queryRawUnsafe` DEĞİL, aşağıdaki nota bak)
 */
export async function dbSagligi({ db = prisma } = {}) {
  /* ⚠️ `$queryRawUnsafe` DEĞİL `$queryRaw` kullanılıyor ve sorgularda hiç
     kullanıcı girdisi YOK: hepsi sabit metin. Parametre alan bir sorgu
     eklenirse `$queryRaw` şablon literali kullan, dizge birleştirme ASLA. */
  const [baglanti] = await db.$queryRaw`
    select
      (select count(*)::int from pg_stat_activity) as acik,
      (select setting::int from pg_settings where name = 'max_connections') as tavan,
      (select count(*)::int from pg_stat_activity where state = 'idle in transaction') as bosta_islem,
      (select count(*)::int from pg_stat_activity where wait_event_type = 'Lock') as kilit_bekleyen,
      (select coalesce(max(extract(epoch from (now() - xact_start))), 0)::int
         from pg_stat_activity where xact_start is not null) as en_uzun_islem_sn
  `;

  const [veritabani] = await db.$queryRaw`
    select
      deadlocks::int,
      xact_commit::bigint as commit_sayisi,
      xact_rollback::bigint as rollback_sayisi,
      coalesce(blks_hit::float / nullif(blks_hit + blks_read, 0), 1) as cache_hit,
      pg_database_size(current_database())::bigint as boyut_bayt
    from pg_stat_database where datname = current_database()
  `;

  const tablolar = await db.$queryRaw`
    select relname as tablo, n_live_tup::bigint as satir,
           seq_scan::bigint as seq_tarama, coalesce(idx_scan, 0)::bigint as idx_tarama,
           pg_total_relation_size(relid)::bigint as boyut_bayt
    from pg_stat_user_tables
    order by n_live_tup desc
    limit 20
  `;

  const indexler = await db.$queryRaw`
    select s.relname as tablo, s.indexrelname as index_adi,
           s.idx_scan::bigint as tarama, pg_relation_size(s.indexrelid)::bigint as boyut_bayt,
           t.n_live_tup::bigint as tablo_satir
    from pg_stat_user_indexes s
    join pg_stat_user_tables t on t.relid = s.relid
    where s.idx_scan = 0
    order by pg_relation_size(s.indexrelid) desc
    limit 20
  `;

  const acik = sayi(baglanti?.acik) ?? 0;
  const tavan = sayi(baglanti?.tavan) ?? 0;
  const cacheHit = Number(veritabani?.cache_hit ?? 1);

  /* ⚠️ SEQ SCAN YORUMU EŞİĞE BAĞLI. Ham sayı her zaman veriliyor; "bu bir
     sorun" hükmü yalnız tablo büyükse. */
  const seqTaramaBulgulari = (tablolar || [])
    .map((t) => {
      const satir = sayi(t.satir) ?? 0;
      const seq = sayi(t.seq_tarama) ?? 0;
      const idx = sayi(t.idx_tarama) ?? 0;
      return {
        tablo: t.tablo,
        satir,
        seqTarama: seq,
        idxTarama: idx,
        boyutBayt: sayi(t.boyut_bayt),
        /* Büyük tabloda seq scan baskınsa index eksik olabilir. */
        anlamli: satir >= ANLAMLILIK_ESIGI && seq > idx,
      };
    });

  const kullanilmayanIndexler = (indexler || []).map((i) => ({
    tablo: i.tablo,
    index: i.index_adi,
    boyutBayt: sayi(i.boyut_bayt),
    tabloSatir: sayi(i.tablo_satir),
    /* ⚠️ Küçük tabloda `idx_scan = 0` index'in gereksiz olduğunu GÖSTERMEZ:
       planlayıcı seq scan'i seçmiştir. Silme kararı ancak eşik üstünde
       tartışılabilir. */
    anlamli: (sayi(i.tablo_satir) ?? 0) >= ANLAMLILIK_ESIGI,
  }));

  const uyarilar = [];
  if (tavan > 0 && acik / tavan >= BAGLANTI_UYARI_ORANI) {
    uyarilar.push(`Bağlantı doygunluğu: ${acik}/${tavan}`);
  }
  if (sayi(baglanti?.bosta_islem) > 0) {
    uyarilar.push(`"idle in transaction" bağlantı: ${sayi(baglanti.bosta_islem)} (kilit tutuyor olabilir)`);
  }
  if (sayi(baglanti?.kilit_bekleyen) > 0) {
    uyarilar.push(`Kilit bekleyen sorgu: ${sayi(baglanti.kilit_bekleyen)}`);
  }
  if (sayi(veritabani?.deadlocks) > 0) {
    uyarilar.push(`Deadlock sayacı: ${sayi(veritabani.deadlocks)}`);
  }
  if (cacheHit < CACHE_HIT_ALT_SINIR) {
    uyarilar.push(`Cache hit düşük: %${(cacheHit * 100).toFixed(1)} (bellek yetersiz olabilir)`);
  }
  for (const t of seqTaramaBulgulari.filter((x) => x.anlamli)) {
    uyarilar.push(`${t.tablo}: ${t.satir} satırda seq scan (${t.seqTarama}) index taramasını (${t.idxTarama}) geçiyor`);
  }

  return {
    baglanti: {
      acik,
      tavan,
      doygunluk: tavan > 0 ? Math.round((acik / tavan) * 1000) / 1000 : null,
      bostaIslem: sayi(baglanti?.bosta_islem),
      kilitBekleyen: sayi(baglanti?.kilit_bekleyen),
      enUzunIslemSn: sayi(baglanti?.en_uzun_islem_sn),
    },
    veritabani: {
      deadlock: sayi(veritabani?.deadlocks),
      cacheHit: Math.round(cacheHit * 10000) / 10000,
      boyutBayt: sayi(veritabani?.boyut_bayt),
      commit: sayi(veritabani?.commit_sayisi),
      rollback: sayi(veritabani?.rollback_sayisi),
    },
    tablolar: seqTaramaBulgulari,
    kullanilmayanIndexler,
    uyarilar,
    /* ⚠️ Bu alan, raporun BUGÜN ne kadar anlamlı olduğunu söylüyor. Veri
       küçükken "her şey yeşil" demek yanıltıcı olurdu: doğru cümle "bu
       ölçekte bu sinyaller henüz bir şey söylemiyor". */
    yorumlanabilir: seqTaramaBulgulari.some((t) => t.satir >= ANLAMLILIK_ESIGI),
    esik: ANLAMLILIK_ESIGI,
  };
}

export default { dbSagligi, ANLAMLILIK_ESIGI, BAGLANTI_UYARI_ORANI, CACHE_HIT_ALT_SINIR };
