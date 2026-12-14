import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCallHref,
  buildWhatsAppHref,
  normalizePhoneForDialing,
} from './contactLinks';

test('normalizes 10-digit Indian mobile numbers to +91 for Call and 91 for WhatsApp', () => {
  assert.equal(buildCallHref('9876543210'), 'tel:+919876543210');
  assert.equal(buildWhatsAppHref('9876543210'), 'https://wa.me/919876543210');
  assert.equal(buildCallHref('98765 43210'), 'tel:+919876543210');
  assert.equal(buildWhatsAppHref('98765-43210'), 'https://wa.me/919876543210');
});

test('normalizes leading 0 and +91 / 0091 formatted Indian numbers cleanly', () => {
  assert.equal(buildCallHref('09876543210'), 'tel:+919876543210');
  assert.equal(buildWhatsAppHref('09876543210'), 'https://wa.me/919876543210');

  assert.equal(buildCallHref('+91 98765-43210'), 'tel:+919876543210');
  assert.equal(buildWhatsAppHref('+91 98765-43210'), 'https://wa.me/919876543210');

  assert.equal(buildCallHref('0091 9876543210'), 'tel:+919876543210');
  assert.equal(buildWhatsAppHref('0091 9876543210'), 'https://wa.me/919876543210');

  assert.equal(buildCallHref('919876543210'), 'tel:+919876543210');
  assert.equal(buildWhatsAppHref('919876543210'), 'https://wa.me/919876543210');
});

test('handles STD landlines, international numbers, prefill text, and invalid inputs', () => {
  // STD landline: dialable via tel:, not assumed to be WhatsApp mobile
  const landline = normalizePhoneForDialing('0542-2361234');
  assert.equal(landline.callHref, 'tel:05422361234');
  assert.equal(landline.whatsAppDigits, null);

  // Explicit international number
  assert.equal(buildCallHref('+1 (555) 234-5678'), 'tel:+15552345678');
  assert.equal(
    buildWhatsAppHref('+1 (555) 234-5678', 'Hello from Sangam'),
    'https://wa.me/15552345678?text=Hello%20from%20Sangam'
  );

  // Empty or invalid short numbers return null
  assert.equal(buildCallHref(''), null);
  assert.equal(buildCallHref('N/A'), null);
  assert.equal(buildCallHref('12345'), null);
  assert.equal(buildWhatsAppHref('12345'), null);
});
