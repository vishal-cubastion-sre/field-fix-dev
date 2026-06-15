import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFieldFixEmailEnabled, isSmtpEmailEnabled } from '../services/MailService.js';

function withEnv(overrides, fn) {
  const prev = {};
  for (const key of Object.keys(overrides)) {
    prev[key] = process.env[key];
    const value = overrides[key];
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(overrides)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  }
}

test('isFieldFixEmailEnabled is false when FIELD_FIX_EMAIL_ENABLED=false', () => {
  withEnv(
    {
      SMTP_HOST: 'smtp.example.com',
      SMTP_FROM: 'noreply@example.com',
      SMTP_EMAIL_ENABLED: 'true',
      FIELD_FIX_EMAIL_ENABLED: 'false',
    },
    () => {
      assert.equal(isSmtpEmailEnabled(), true);
      assert.equal(isFieldFixEmailEnabled(), false);
    },
  );
});

test('isFieldFixEmailEnabled follows SMTP when FIELD_FIX_EMAIL_ENABLED unset', () => {
  withEnv(
    {
      SMTP_HOST: 'smtp.example.com',
      SMTP_FROM: 'noreply@example.com',
      SMTP_EMAIL_ENABLED: 'false',
      FIELD_FIX_EMAIL_ENABLED: undefined,
    },
    () => {
      assert.equal(isFieldFixEmailEnabled(), false);
    },
  );
});

test('isFieldFixEmailEnabled is true when key is absent and SMTP is configured', () => {
  withEnv(
    {
      SMTP_HOST: 'smtp.example.com',
      SMTP_FROM: 'noreply@example.com',
      SMTP_EMAIL_ENABLED: undefined,
      FIELD_FIX_EMAIL_ENABLED: undefined,
    },
    () => {
      assert.equal(isFieldFixEmailEnabled(), true);
    },
  );
});
