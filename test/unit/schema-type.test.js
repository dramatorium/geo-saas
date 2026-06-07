import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveSchemaType } from '../../services/boostEngine.js';

test('consulting and professional sectors map to ProfessionalService', () => {
  for (const sector of [
    'Yönetim danışmanlığı',
    'Mali müşavirlik',
    'İnsan kaynakları danışmanlığı',
    'İç mimarlık',
    'Tadilat ve boya',
  ]) {
    assert.equal(resolveSchemaType([sector]), 'ProfessionalService', sector);
  }
});

test('specialized sectors keep their more specific schema type', () => {
  assert.equal(resolveSchemaType(['Diş kliniği']), 'Dentist');
  assert.equal(resolveSchemaType(['Veteriner kliniği']), 'MedicalBusiness');
  assert.equal(resolveSchemaType(['Oto kiralama']), 'AutomotiveBusiness');
  assert.equal(resolveSchemaType(['Pastane ve fırın']), 'Restaurant');
  assert.equal(resolveSchemaType(['Siber güvenlik danışmanlığı']), 'SoftwareApplication');
});
