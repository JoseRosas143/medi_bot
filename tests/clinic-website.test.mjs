import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import {
  clinicWebsiteThemes, defaultClinicWebsiteSettings, maxClinicWebsiteSections, validateClinicWebsiteSettings,
} from '../src/lib/clinic-website-model.ts';

const section = overrides => ({
  id: randomUUID(), title: 'Preparar la visita', body: 'Trae tus estudios si los tienes.', imageUrl: '',
  ctaLabel: 'Reservar', ctaUrl: '#agendar', enabled: true, ...overrides,
});

test('website settings accept every theme and retain section order, placement and visibility', () => {
  for (const theme of clinicWebsiteThemes) {
    const first = section({ position: 'afterVisit' });
    const second = section({ enabled: false, title: '', body: '' });
    const result = validateClinicWebsiteSettings({
      ...defaultClinicWebsiteSettings(), theme, sections: [first, second],
      mapEmbedUrl: 'https://www.google.com/maps/embed?pb=example', termsUrl: '/terminos',
    });
    assert.equal(result.settings.theme, theme);
    assert.deepEqual(result.settings.sections, [first, { ...second, position: 'beforeBooking' }]);
    assert.equal(result.settings.termsUrl, '/terminos');
  }
});

test('website validation refuses arbitrary frames, executable links and oversized or inconsistent sections', () => {
  const defaults = defaultClinicWebsiteSettings();
  for (const mapEmbedUrl of ['https://www.google.com.evil.invalid/maps/embed?pb=example', 'https://www.google.com/url?q=test', 'http://www.google.com/maps/embed?pb=example']) {
    assert.match(validateClinicWebsiteSettings({ ...defaults, mapEmbedUrl }).message, /Google Maps/);
  }
  for (const invalid of [section({ ctaUrl: 'javascript:alert(1)' }), section({ imageUrl: '//other.invalid/sample.png' }), section({ ctaLabel: '' }), section({ position: 'footer' })]) {
    assert.match(validateClinicWebsiteSettings({ ...defaults, sections: [invalid] }).message, /sección 1/);
  }
  const duplicate = section({});
  assert.match(validateClinicWebsiteSettings({ ...defaults, sections: [duplicate, duplicate] }).message, /sección 2/);
  assert.match(validateClinicWebsiteSettings({ ...defaults, sections: Array.from({ length: maxClinicWebsiteSections + 1 }, () => section({})) }).message, /hasta 8/);
  assert.match(validateClinicWebsiteSettings({ ...defaults, about: { title: 'Clínica', body: '', imageUrl: '' } }).message, /título y un texto/);
});
