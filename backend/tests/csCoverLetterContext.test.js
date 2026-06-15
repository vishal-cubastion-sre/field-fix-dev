/**
 * CS cover letter recipient mapping + signature slot behavior.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveCoverLetterHeading,
  mapCsCoverLetterRecipients,
} from '../services/documentGeneration/fieldFixDocumentContext.js';
import { applyCsCoverLetterSignature } from '../services/documentGeneration/DocumentOrchestrator.js';

test('mapCsCoverLetterRecipients splits primary To vs non-primary From (email-only)', () => {
  const rows = [
    {
      category: 'cs_cover_letter',
      email: 'from@example.com',
      name: 'From Person',
      is_primary: false,
      recipient_type: 'to',
      display_order: 2,
      active: true,
    },
    {
      category: 'cs_cover_letter',
      email: 'to1@example.com',
      name: 'To Person',
      is_primary: true,
      recipient_type: 'to',
      display_order: 1,
      active: true,
    },
    {
      category: 'cs_cover_letter',
      email: 'cc@example.com',
      name: 'Cc Person',
      is_primary: true,
      recipient_type: 'cc',
      display_order: 0,
      active: true,
    },
    {
      category: 'rc_market_manager',
      email: 'ignored@example.com',
      name: 'Ignored',
      is_primary: true,
      recipient_type: 'to',
      display_order: 0,
      active: true,
    },
  ];

  const mapped = mapCsCoverLetterRecipients(rows);
  assert.deepEqual(mapped.to, ['to1@example.com']);
  assert.deepEqual(mapped.from, ['from@example.com']);
  assert.deepEqual(mapped.cc, ['cc@example.com']);
  assert.deepEqual(mapped.bcc, []);
});

test('mapCsCoverLetterRecipients ignores inactive rows and sorts by display_order', () => {
  const rows = [
    {
      category: 'cs_cover_letter',
      email: 'second@example.com',
      is_primary: true,
      recipient_type: 'to',
      display_order: 2,
      active: true,
    },
    {
      category: 'cs_cover_letter',
      email: 'inactive@example.com',
      is_primary: true,
      recipient_type: 'to',
      display_order: 0,
      active: false,
    },
    {
      category: 'cs_cover_letter',
      email: 'first@example.com',
      is_primary: true,
      recipient_type: 'to',
      display_order: 1,
      active: true,
    },
  ];

  const mapped = mapCsCoverLetterRecipients(rows);
  assert.deepEqual(mapped.to, ['first@example.com', 'second@example.com']);
});

test('applyCsCoverLetterSignature uses CS_APPROVER only for CS cover letters', () => {
  const ctx = {
    signatures: {
      FA_STAFF: { image_b64: 'qm-creator-sig' },
      QMM_L4: { image_b64: 'qm-l4-sig' },
      CS_APPROVER: { image_b64: 'cs-approver-sig' },
    },
  };

  applyCsCoverLetterSignature(ctx, true, 'cover_letter');
  assert.equal(ctx.__cs_signature_b64, 'cs-approver-sig');
  assert.equal(ctx.__cs_cover_letter, true);
});

test('applyCsCoverLetterSignature leaves blank when CS_APPROVER missing (no QM fallback)', () => {
  const ctx = {
    signatures: {
      FA_STAFF: { image_b64: 'qm-creator-sig' },
      QMM_L4: { image_b64: 'qm-l4-sig' },
    },
  };

  applyCsCoverLetterSignature(ctx, true, 'cover_letter');
  assert.equal(ctx.__cs_signature_b64, '');
});

test('applyCsCoverLetterSignature is a no-op for QM flow', () => {
  const ctx = { signatures: { CS_APPROVER: { image_b64: 'cs-approver-sig' } } };
  applyCsCoverLetterSignature(ctx, false, 'cover_letter');
  assert.equal(ctx.__cs_signature_b64, undefined);
});

test('deriveCoverLetterHeading uses campaign notification phrasing', () => {
  assert.equal(deriveCoverLetterHeading('Service'), 'Service campaign notification');
  assert.equal(deriveCoverLetterHeading('Recall'), 'Recall campaign notification');
  assert.equal(
    deriveCoverLetterHeading('Fix Before Registration'),
    'Fix before registration campaign notification',
  );
});
