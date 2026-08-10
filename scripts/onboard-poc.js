/**
 * Otomatik Onboarding Prototipi (v0)
 *
 * Bir URL'den işletme profilini otomatik çıkarır ve üretilecek llms.txt
 * önizlemesini gösterir. Elle config girmeden onboarding'in doğrulaması.
 *
 *   npm run poc:onboard -- https://ornek-site.com
 *   (argüman verilmezse Karanfil Çiçekçilik denenir)
 */

import { onboardFromUrl } from '../services/onboarding.js';
import boostEngine from '../services/boostEngine.js';

const url = process.argv[2] || 'https://karanfilcicekcilik.com';

const data = await onboardFromUrl(url);

console.log('=== Otomatik Onboarding ===');
console.log('URL              :', data.websiteUrl, data.fetched ? '' : '(site çekilemedi)');
console.log('Şirket adı       :', data.companyName);
console.log('Açıklama         :', (data.description || '—').slice(0, 140));
console.log('Anahtar kelimeler:', data.industryKeywords.join(', ') || '—');
console.log('Schema tipi      :', data.schemaType);

console.log('\n=== Üretilen llms.txt (ilk satırlar) ===');
console.log(boostEngine.generateLlmTxt(data).split('\n').slice(0, 9).join('\n'));
