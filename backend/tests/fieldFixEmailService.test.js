import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENT_CONFIG,
  resolveWorkflowEmailEvent,
  buildFieldFixVars,
} from '../services/FieldFixEmailService.js';

test('EVENT_CONFIG covers planned workflow events', () => {
  const required = [
    'qm_handoff',
    'qm_to_cshq',
    'cs_approver_pending',
    'cshq_release_to_rc',
    'rc_to_gd',
    'qm_return_to_creator',
    'cs_approver_return_to_creator',
    'cshq_return_to_creator',
    'creator_rerelease_qm',
    'creator_rerelease_direct_cs',
    'archive',
    'reminder_rc_gd',
    'reminder_archive',
    'campaign_cs_to_rc',
    'campaign_rc_to_gd',
    'user_addition',
  ];
  for (const key of required) {
    assert.ok(EVENT_CONFIG[key], `missing event config: ${key}`);
    assert.ok(EVENT_CONFIG[key].template, `missing template for ${key}`);
  }
});

test('resolveWorkflowEmailEvent maps statuses and metadata', () => {
  assert.equal(
    resolveWorkflowEmailEvent({ status: 'pending_pst_l4' }, { event: 'create_submit' }),
    'qm_handoff'
  );
  assert.equal(
    resolveWorkflowEmailEvent({ status: 'pending_cshq' }, {}),
    'qm_to_cshq'
  );
  assert.equal(
    resolveWorkflowEmailEvent({ status: 'pending_gd' }, {}),
    'rc_to_gd'
  );
  assert.equal(
    resolveWorkflowEmailEvent(
      { status: 'pending_cs_approval' },
      { event: 're_release_direct' }
    ),
    'creator_rerelease_direct_cs'
  );
  assert.equal(
    resolveWorkflowEmailEvent({ status: 'pending_pst_l4' }, { event: 're_release_full' }),
    'creator_rerelease_qm'
  );
});

test('buildFieldFixVars maps field fix row fields', () => {
  const vars = buildFieldFixVars({
    id: 'ff-1',
    name: 'Brake recall',
    wsc_code: 'WSC-99',
    ff_qm_code_number: 'QM-99',
    campaign_type: 'Recall',
    qm_release_date: '2026-01-15',
    target_end_date: '2026-06-15',
    total_vins: 50,
    completed_vins: 5,
    remarks: 'Urgent',
  });
  assert.equal(vars.sm_name, 'Brake recall');
  assert.equal(vars.qm_doc_num, 'QM-99');
  assert.equal(vars.service_mtype, 'Recall');
  assert.equal(vars.num_of_vins, '50');
  assert.equal(vars.num_of_vins_pending, '45');
});
