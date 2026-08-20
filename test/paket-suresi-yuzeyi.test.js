/**
 * PAKET SÜRESİNİN PANEL YÜZEYİ.
 *
 * ⚠️⚠️ NEDEN VAR (08-20). Banka kartı yinelenen çekim için saklanamıyor, yani
 *    tek çekimle ödeyen müşteride otomatik yenileme YOK. Sunucu tarafı
 *    sağlamdı: ödeme `planPaidUntil` yazıyor, günlük nöbet süresi dolanı
 *    FREE'ye çekiyor, süre birikimli. Ama üç alan (`planPaidUntil`,
 *    `planSource`, `planPackageId`) `/billing/status` yükünde HİÇ
 *    gönderilmiyordu ve panelde bitiş tarihi HİÇBİR YERDE yazmıyordu.
 *    Sonuç: müşteri 30 gün sonra bir sabah panelin kısıtlandığını görüp
 *    sebebini kendisi çıkarmak zorundaydı.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { panelKodu, panelKaynagi, fonksiyonKaynagi } from './helpers/panelKaynak.js';

const KOD = panelKodu();
const KAYNAK = panelKaynagi();
const CTRL = readFileSync(new URL('../controllers/billingController.js', import.meta.url), 'utf8');
const SEMA = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');

test('⚠️⚠️ `/billing/status` bitiş tarihini GÖNDERİYOR', () => {
  const govde = CTRL.slice(CTRL.indexOf('export async function getStatus'), CTRL.indexOf('export async function checkout'));
  for (const alan of ['planPaidUntil: true', 'planSource: true', 'planPackageId: true']) {
    assert.ok(govde.includes(alan), `${alan} seçilmiyor: panel bitiş tarihini bilemez`);
  }
});

test('⚠️⚠️ SÜRE KARTI YALNIZ TEK ÇEKİMDE çiziliyor', () => {
  /* Abonelikte süreyi iyzico yürütüyor; orada "şimdi yenile" demek çekimi
     zaten otomatik olan müşteriye yanlış bir eylem tarif etmek olurdu. Elle
     atanmış plan (MANUAL) süre taşımıyor. */
  const fn = fonksiyonKaynagi('async function bindBilling(root, status, statusHatasi)', KOD);
  const blok = fn.slice(fn.indexOf('const sureKart'), fn.indexOf('// ── Kullanım & kota'));
  assert.match(blok, /planSource === 'ONE_TIME'/, 'kart her plan tipinde çiziliyor');
  assert.match(blok, /sureKart\.hidden = true/, 'uygun olmayan planda kart gizlenmiyor');
});

test('⚠️ SÜRE DOLMUŞSA cümle değişiyor ve NE KAYBEDİLDİĞİ yazılıyor', () => {
  const fn = fonksiyonKaynagi('async function bindBilling(root, status, statusHatasi)', KOD);
  const blok = fn.slice(fn.indexOf('const sureKart'), fn.indexOf('// ── Kullanım & kota'));
  assert.match(blok, /sona erdi/, 'dolmuş plan için ayrı cümle yok');
  assert.match(blok, /Otomatik tarama, rakip takibi/, 'neyin kapandığı yazılmıyor');
  assert.match(blok, /gün<\/b> kaldı/, 'kalan gün gösterilmiyor');
  /* ⚠️ `Math.ceil`: sunucudaki `kalanGunSayisi` ile aynı kural; aşağı
     yuvarlamak son gün "0 gün" yazıp süresi dolmuş gibi gösterirdi. */
  assert.match(blok, /Math\.ceil\(/, 'kalan gün aşağı yuvarlanıyor');
});

test('⚠️ YENİLEME DÜĞMESİ aynı paketi açıyor, kimlik yoksa BASILMIYOR', () => {
  const fn = fonksiyonKaynagi('async function bindBilling(root, status, statusHatasi)', KOD);
  const blok = fn.slice(fn.indexOf('const sureKart'), fn.indexOf('// ── Kullanım & kota'));
  assert.match(blok, /data-checkout-package="' \+ esc\(ws\.planPackageId\)/, 'düğme mevcut paketi taşımıyor');
  assert.match(blok, /startCheckout\(/, 'düğme ödeme akışını açmıyor');
  assert.match(blok, /Yenileme için Plan seç listesinden/, 'paket kimliği yokken ölü düğme basılıyor');
});

test('⚠️⚠️ SÜRE DOLDU ŞERİDİ her ekranda görünüyor', () => {
  /* Faturalandırma ekranındaki kart yetmiyor: kısıtlar her ekranda devreye
     giriyor ve müşteri o ekranlarda sebebini görmüyordu. */
  const fn = fonksiyonKaynagi('function paketSuresiUyarisi(ws)', KOD);
  assert.match(fn, /planSource !== 'ONE_TIME'/, 'şerit yanlış plan tipinde de çıkabiliyor');
  assert.match(fn, /getTime\(\) > Date\.now\(\)/, 'süresi dolmamış plana da şerit çıkıyor');
  assert.match(fn, /data-screen="billing"/, 'şeritte yenileme yolu yok');
  /* ⚠️ Doğrulama şeridiyle aynı kalıp: zeminsiz, tıklamayı yutmuyor. */
  assert.match(fn, /pointer-events:none/, 'şerit altındaki tıklamaları yutuyor');
  assert.match(fn, /pointer-events:auto/, 'şeritteki bağlantı tıklanamıyor');
  /* İki şerit aynı anda çıkabilir; üst üste binmemeli. */
  assert.match(fn, /dogrulamaSeridi/, 'doğrulama şeridiyle çakışma hesaba katılmamış');
});

test('⚠️ şerit her turda YENİDEN değerlendiriliyor (yenileyince kaybolsun)', () => {
  assert.match(KOD, /paketSuresiUyarisiniKaldir\(\);\s*\n\s*paketSuresiUyarisi\(/,
    'şerit kaldırılmadan yeniden çiziliyor: yenileyen müşteride sayfa yenilemesi gerekir');
});

test('⚠️⚠️ HATIRLATMA SAYACI ŞEMADA ve `Json?` null tuzağı yazılı', () => {
  assert.match(SEMA, /planHatirlatma Json\?/, 'hatırlatma sayacı şemada yok');
  const blok = SEMA.slice(SEMA.indexOf('/// TEK ÇEKİM YENİLEME HATIRLATMALARI'), SEMA.indexOf('planHatirlatma Json?'));
  assert.match(blok, /DbNull/, 'Json? kolonundaki düz-null tuzağı yazılmamış');
  assert.match(blok, /until/, 'hangi tarih için gönderildiği saklanmıyor');
});

test('⚠️ hatırlatıcı günlük nöbete BAĞLI (yazılıp kullanılmamış olmasın)', () => {
  const hb = readFileSync(new URL('../services/scheduler/agentHeartbeat.js', import.meta.url), 'utf8');
  assert.match(hb, /yenilemeHatirlatmalariniGonder\(\)/, 'hatırlatıcı hiç çağrılmıyor');
  /* Sıra önemli: düşürme önce koşmalı, yoksa "süren doldu" e-postası panelde
     hâlâ eski planı gören müşteriye gider. */
  const dus = hb.indexOf('suresiDolanPlanlariDusur()');
  const hat = hb.indexOf('yenilemeHatirlatmalariniGonder()');
  assert.ok(dus !== -1 && hat > dus, 'hatırlatma, plan düşürmeden ÖNCE koşuyor');
});
