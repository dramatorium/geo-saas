/**
 * Kapı 1 — ÜÇ AYRI durum makinesi birbirine karışmıyor.
 *
 * ⚠️⚠️ BU DOSYANIN ASIL İŞİ bir SIZINTIYI kilitlemek: revision durumları ile
 *    deployment durumlarının aynı kovaya düşmesi. Ürünün en pahalı yalanı
 *    "onaylandı = canlıda = işe yaradı" zinciridir. Bu depoda benzeri bir
 *    indirgeme bir kez ölçüldü (services/boost/deployStatus.js başlığındaki not:
 *    beş durum tek boolean'a indirgenince hiçbir şey kurmamış kullanıcıya
 *    "Injector: Kurulu · canlı" yazıyordu).
 *
 * Aşağıdaki testlerin çoğu, birisi DELIVERED'ı RevisionState'e ya da
 * DELIVERED_TO_WP gibi hedef-taşıyan bir durumu DeploymentState'e eklerse DÜŞER.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { REVISION_STATES, revisionMachine } from '../services/studio/revisionState.js';
import { VALIDATION_STATES, validationMachine, allowsApproval } from '../services/studio/validationState.js';
import {
  DEPLOYMENT_STATES,
  deploymentMachine,
  acceptsLiveVerification,
  acceptsImpactVerification,
  isRollbackable,
  computeImpactState,
} from '../services/studio/deploymentState.js';
import { createStateMachine } from '../services/studio/stateMachine.js';

// ───────────────────────────── ayrım ─────────────────────────────

test('revision durumları teslim/canlı/doğrulandı KELİMELERİNİ İÇERMEZ', () => {
  for (const state of REVISION_STATES) {
    assert.ok(
      !['DELIVERED', 'LIVE', 'VERIFIED'].includes(state),
      `"${state}" bir dağıtım durumu; RevisionState içinde olamaz`
    );
  }
  assert.deepEqual(REVISION_STATES, ['DRAFT', 'REVIEW_REQUIRED', 'APPROVED', 'SUPERSEDED']);
});

test('deployment durumları HEDEF ADI taşımaz (DELIVERED_TO_WP yok)', () => {
  for (const state of DEPLOYMENT_STATES) {
    assert.ok(
      !/_TO_|WP|WORDPRESS|EDGE|MANUAL/i.test(state),
      `"${state}" durum adına hedef gömüyor; hedef connectorType alanında durur`
    );
  }
});

test('üç makinenin durum kümeleri birbirine karışmıyor', () => {
  const revision = new Set(REVISION_STATES);
  const deployment = new Set(DEPLOYMENT_STATES);
  const ortak = [...revision].filter((s) => deployment.has(s));
  // DRAFT/APPROVED gibi revision durumları dağıtımda, DELIVERED/LIVE gibi dağıtım
  // durumları revision'da olmamalı. Kesişim yalnız boş olabilir.
  assert.deepEqual(ortak, [], `İki makine "${ortak.join(', ')}" durumunu paylaşıyor`);
});

// ───────────────────────── revision geçişleri ─────────────────────────

test('revision: DRAFT → REVIEW_REQUIRED → APPROVED → SUPERSEDED yolu açık', () => {
  assert.ok(revisionMachine.canTransition('DRAFT', 'REVIEW_REQUIRED'));
  assert.ok(revisionMachine.canTransition('REVIEW_REQUIRED', 'APPROVED'));
  assert.ok(revisionMachine.canTransition('APPROVED', 'SUPERSEDED'));
  assert.ok(revisionMachine.isTerminal('SUPERSEDED'));
});

test('revision: DRAFT doğrudan APPROVED olamaz (inceleme adımı atlanamaz)', () => {
  assert.equal(revisionMachine.canTransition('DRAFT', 'APPROVED'), false);
  assert.throws(() => revisionMachine.assertTransition('DRAFT', 'APPROVED'), (err) => {
    assert.equal(err.statusCode, 409);
    return true;
  });
});

test('revision: geri dönüş yok — REVIEW_REQUIRED → DRAFT reddedilir', () => {
  assert.equal(revisionMachine.canTransition('REVIEW_REQUIRED', 'DRAFT'), false);
  assert.equal(revisionMachine.canTransition('APPROVED', 'DRAFT'), false);
  assert.equal(revisionMachine.canTransition('SUPERSEDED', 'APPROVED'), false);
});

test('revision: aynı duruma geçiş MEŞRU DEĞİL (no-op idempotency servis işi)', () => {
  for (const state of REVISION_STATES) {
    assert.equal(revisionMachine.canTransition(state, state), false, `${state} → ${state} açık kalmış`);
  }
});

test('revision: bilinmeyen durum 500 ile düşer, sessizce geçmez', () => {
  assert.throws(() => revisionMachine.assertTransition('SACMA', 'APPROVED'), (err) => {
    assert.equal(err.statusCode, 500);
    return true;
  });
});

/* ⚠️ Buradaki `revisionSurfaceLabel` testi 08-17'de KALDIRILDI: fonksiyon
   üretimde hiçbir yerden çağrılmıyordu, yani test hiç çalışmamış bir kuralı
   koruyordu. Ürün yüzeyi kuralı artık panelde ve daha zengin: durum rozeti ile
   "AI üretimi" köken işareti AYRI iki öğe, köken işareti onaydan sonra da
   görünür kalıyor (dürüstlük iddiası olan bir üründe kaybolmamalı).
   Bkz. `services/studio/revisionState.js` içindeki gerekçe. */

// ──────────────────────── validation geçişleri ────────────────────────

test('validation: PENDING → PASSED | FAILED', () => {
  assert.deepEqual(VALIDATION_STATES, ['PENDING', 'PASSED', 'FAILED']);
  assert.ok(validationMachine.canTransition('PENDING', 'PASSED'));
  assert.ok(validationMachine.canTransition('PENDING', 'FAILED'));
});

test('validation: FAILED doğrudan PASSED olamaz — denetim yeniden koşmalı', () => {
  assert.equal(validationMachine.canTransition('FAILED', 'PASSED'), false);
  assert.ok(validationMachine.canTransition('FAILED', 'PENDING'), 'yeniden doğrulama yolu kapalı');
  assert.ok(validationMachine.canTransition('PASSED', 'PENDING'), 'profil değişince yeniden doğrulama gerekir');
});

test('yalnız PASSED onaya izin verir', () => {
  assert.equal(allowsApproval('PASSED'), true);
  assert.equal(allowsApproval('PENDING'), false);
  assert.equal(allowsApproval('FAILED'), false);
  assert.equal(allowsApproval(undefined), false);
});

// ──────────────────────── deployment geçişleri ────────────────────────

test('deployment: PENDING → DELIVERED → LIVE → VERIFIED yolu açık', () => {
  assert.ok(deploymentMachine.canTransition('PENDING', 'DELIVERED'));
  assert.ok(deploymentMachine.canTransition('DELIVERED', 'LIVE'));
  assert.ok(deploymentMachine.canTransition('LIVE', 'VERIFIED'));
});

test('deployment: MAKBUZ ATLAMASI YOK — PENDING"ten LIVE veya VERIFIED"a geçilemez', () => {
  // Makbuz yalnız DELIVERED"a taşır. Canlı doğrulama olmadan LIVE, takip ölçümü
  // olmadan VERIFIED olunamaz; tablo bu atlamaları kökten kapatıyor.
  assert.equal(deploymentMachine.canTransition('PENDING', 'LIVE'), false);
  assert.equal(deploymentMachine.canTransition('PENDING', 'VERIFIED'), false);
  assert.equal(deploymentMachine.canTransition('DELIVERED', 'VERIFIED'), false);
});

test('deployment: teslim edildikten sonra İPTAL edilemez, geri alınır', () => {
  assert.ok(deploymentMachine.canTransition('PENDING', 'CANCELLED'));
  assert.equal(deploymentMachine.canTransition('DELIVERED', 'CANCELLED'), false);
  assert.equal(deploymentMachine.canTransition('LIVE', 'CANCELLED'), false);
  assert.ok(deploymentMachine.canTransition('DELIVERED', 'ROLLED_BACK'));
  assert.ok(deploymentMachine.canTransition('LIVE', 'ROLLED_BACK'));
  assert.ok(deploymentMachine.canTransition('VERIFIED', 'ROLLED_BACK'));
});

test('deployment: uç durumlardan çıkış yok', () => {
  for (const state of ['FAILED', 'ROLLED_BACK', 'CANCELLED']) {
    assert.ok(deploymentMachine.isTerminal(state), `${state} uç durum olmalı`);
  }
});

test('doğrulama kapıları yalnız doğru durumda açılır', () => {
  assert.equal(acceptsLiveVerification('DELIVERED'), true);
  assert.equal(acceptsLiveVerification('PENDING'), false);
  assert.equal(acceptsLiveVerification('LIVE'), false);

  assert.equal(acceptsImpactVerification('LIVE'), true);
  assert.equal(acceptsImpactVerification('DELIVERED'), false);

  assert.equal(isRollbackable('DELIVERED'), true);
  assert.equal(isRollbackable('VERIFIED'), true);
  assert.equal(isRollbackable('PENDING'), false);
});

// ───────────────────────── etki ölçümü AYRI ─────────────────────────

test('baseline yoksa etki ASLA ölçülmüş sayılmaz', () => {
  const sonuc = computeImpactState({ hasBaseline: false, hasFollowUp: true });
  assert.equal(sonuc.state, 'UNMEASURED');
  assert.match(sonuc.reason, /baseline/i);
});

test('baseline var, takip yok → PENDING (ölçülmedi, başarısız değil)', () => {
  const sonuc = computeImpactState({ hasBaseline: true, hasFollowUp: false });
  assert.equal(sonuc.state, 'PENDING');
});

test('motor seti değişmişse etki KIYASLANAMAZ → UNMEASURED', () => {
  // Bu depoda ölçülen tuzak: motor seti değişince skor "düştü" görünür ama düşen
  // şey kapsamdır. İki kıyaslanamaz ölçümü etki diye sunmuyoruz.
  const sonuc = computeImpactState({ hasBaseline: true, hasFollowUp: true, engineSetMatches: false });
  assert.equal(sonuc.state, 'UNMEASURED');
  assert.match(sonuc.reason, /motor seti/i);
});

test('baseline + aynı motor setiyle takip → MEASURED', () => {
  const sonuc = computeImpactState({ hasBaseline: true, hasFollowUp: true, engineSetMatches: true });
  assert.equal(sonuc.state, 'MEASURED');
  assert.equal(sonuc.reason, null);
});

test('LIVE bir dağıtımın etkisi ölçülmemiş OLABİLİR (iki state bağımsız)', () => {
  // Dağıtım durumu ile etki durumu ayrı eksenler: canlı olmak ölçülmüş olmak değil.
  const canliAmaOlculmemis = computeImpactState({ hasBaseline: false, hasFollowUp: false });
  assert.equal(canliAmaOlculmemis.state, 'UNMEASURED');
  assert.ok(deploymentMachine.isState('LIVE'));
});

// ───────────────────────── çekirdek sağlamlığı ─────────────────────────

test('bozuk geçiş tablosu import anında patlar, testte değil', () => {
  assert.throws(
    () => createStateMachine({
      name: 'bozuk',
      initial: 'A',
      states: ['A', 'B'],
      transitions: { A: ['YOK'] },
    }),
    /bilinmeyen hedef durum/
  );
  assert.throws(
    () => createStateMachine({ name: 'bozuk2', initial: 'YOK', states: ['A'], transitions: {} }),
    /initial/
  );
});

test('geçiş tabloları dondurulmuş — çalışma anında kural eklenemez', () => {
  assert.throws(() => {
    'use strict';
    revisionMachine.transitions.DRAFT = ['APPROVED'];
  });
  assert.equal(revisionMachine.canTransition('DRAFT', 'APPROVED'), false);
});
