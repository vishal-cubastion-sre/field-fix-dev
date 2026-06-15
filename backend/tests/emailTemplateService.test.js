import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  renderTemplate,
  listTemplateNames,
  clearTemplateCache,
} from '../services/EmailTemplateService.js';

const SAMPLE_VARS = {
  sm_name: 'Test Field Fix',
  sm_type: 'The following field fix requires your action.',
  qm_doc_num: 'QM-001',
  qm_doc_rel_date: '01/01/2026',
  qm_doc_target_date: '01/06/2026',
  service_mtype: 'Service',
  reagion_center: 'Europe',
  country: 'Germany',
  general_distributor: 'GD Test',
  num_of_vins: '100',
  num_of_vins_completed: '10',
  num_of_vins_pending: '90',
  pending_Days: '5',
  target_duration: '30 days',
  remarks: 'Please review',
  notification_type: 'Pre-Notification',
  userName: 'Admin User',
  userId: 'user@example.com',
  action_url: 'https://portal.example.com/',
  resetPwd_url: 'https://portal.example.com/reset',
};

test('listTemplateNames includes shipped EMT templates', () => {
  const names = listTemplateNames();
  assert.ok(names.includes('CS_L4'));
  assert.ok(names.includes('USER_ADDITION'));
  assert.ok(names.includes('CSHQ_QM_RTRN'));
});

test('renderTemplate substitutes placeholders and env defaults', () => {
  clearTemplateCache();
  process.env.APP_PUBLIC_URL = 'https://portal.test';
  process.env.SUPPORT_EMAIL = 'support@test.com';
  const html = renderTemplate('TEST_MAIL', {}, { strict: false });
  assert.ok(!html.includes('${'));
  assert.ok(html.includes('https://portal.test'));
  assert.ok(html.includes('support@test.com'));
});

test('each shipped template renders without leftover placeholders', () => {
  clearTemplateCache();
  process.env.APP_PUBLIC_URL = 'https://portal.test';
  process.env.LOGO_URL = 'https://portal.test/logo.png';
  process.env.SUPPORT_EMAIL = 'support@test.com';
  for (const name of listTemplateNames()) {
    const html = renderTemplate(name, SAMPLE_VARS, { strict: false });
    const leftover = html.match(/\$\{[a-zA-Z0-9_]+\}/g);
    assert.equal(leftover, null, `${name} has unresolved: ${leftover?.join(', ')}`);
  }
});

test('resolveLogoUrl embeds logo for localhost APP_PUBLIC_URL', () => {
  clearTemplateCache();
  delete process.env.LOGO_URL;
  process.env.APP_PUBLIC_URL = 'http://localhost:5173/osprey-dev';
  const html = renderTemplate('TEST_MAIL', {}, { strict: false });
  assert.ok(html.includes('data:image/png;base64,'), 'expected embedded logo for localhost');
});

test('renderTemplate strict mode throws on missing vars', () => {
  clearTemplateCache();
  assert.throws(() =>
    renderTemplate('CS_L4', {
      logo_url: 'x',
      support_mail: 'y',
      web_url: 'z',
    })
  );
});
