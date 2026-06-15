import pool from '../config/database.js';
import { FieldFixModel } from '../models/FieldFixModel.js';
import { renderTemplate } from './EmailTemplateService.js';
import { sendMailSafe, htmlToPlainText, isFieldFixEmailEnabled } from './MailService.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('FieldFixEmailService');

export const FIELD_FIX_CAMPAIGN_EMT_TYPES = new Set([
  'Pre-Notification',
  'Important',
  'Reminder',
  'Others',
]);

const QM_CHAIN_STATUSES = new Set([
  'pending_fa_staff',
  'pending_pst_l4',
  'pending_qm_l4',
  'pending_qm_l3',
]);

/** @type {Record<string, { template: string; toRoles: string[]; ccRoles?: string[]; subject?: string }>} */
export const EVENT_CONFIG = {
  qm_handoff: {
    template: 'CS_L4',
    toRoles: ['PST_L4_APPROVER', 'QM_L4_APPROVER', 'QM_L3_APPROVER'],
    ccRoles: ['CREATOR_QM'],
  },
  qm_to_cshq: {
    template: 'L4_CSHQ',
    toRoles: ['CS_HQ_USER'],
    ccRoles: ['CREATOR_QM', 'PST_L4_APPROVER', 'QM_L4_APPROVER', 'QM_L3_APPROVER'],
  },
  cs_approver_pending: {
    template: 'CS_L4',
    toRoles: ['CS_APPROVER'],
    ccRoles: ['CS_HQ_USER'],
  },
  cshq_release_to_rc: {
    template: 'CSHQ_RC',
    toRoles: ['RC_USER'],
    ccRoles: ['CS_HQ_USER'],
  },
  rc_to_gd: {
    template: 'RC_GD',
    toRoles: ['GD_USER'],
    ccRoles: ['RC_USER'],
  },
  rc_mirror: {
    template: 'RC_RC',
    toRoles: ['RC_USER'],
  },
  qm_return_to_creator: {
    template: 'L4_CS',
    toRoles: ['CREATOR_QM'],
    ccRoles: ['PST_L4_APPROVER', 'QM_L4_APPROVER', 'QM_L3_APPROVER'],
  },
  cs_approver_return_to_creator: {
    template: 'CSHQ_QM',
    toRoles: ['CREATOR_QM'],
    ccRoles: ['CS_HQ_USER', 'CS_APPROVER'],
  },
  cshq_return_to_creator: {
    template: 'CSHQ_CS',
    toRoles: ['CREATOR_QM'],
    ccRoles: ['CS_HQ_USER'],
  },
  creator_rerelease_full: {
    template: 'CSHQ_QM_RTRN',
    toRoles: ['CS_HQ_USER', 'CS_APPROVER'],
    ccRoles: ['CREATOR_QM'],
  },
  creator_rerelease_direct_cs: {
    template: 'CSHQ_CS_RTRN',
    toRoles: ['CS_HQ_USER', 'CS_APPROVER'],
    ccRoles: ['CREATOR_QM'],
  },
  creator_rerelease_qm: {
    template: 'L4_CS_RTRN',
    toRoles: ['PST_L4_APPROVER', 'QM_L4_APPROVER', 'QM_L3_APPROVER'],
    ccRoles: ['CREATOR_QM'],
  },
  archive: {
    template: 'ADM_FF_ARCHIVE',
    toRoles: ['ADMIN'],
  },
  reminder_rc_gd: {
    template: 'ADMIN_RMD_RC',
    toRoles: ['RC_USER', 'GD_USER'],
    ccRoles: ['CS_HQ_USER', 'CS_APPROVER'],
  },
  reminder_archive: {
    template: 'ADM_FF_ARCHIVE_REMINDER',
    toRoles: ['RC_USER', 'GD_USER'],
    ccRoles: ['ADMIN'],
  },
  campaign_cs_to_rc: {
    template: 'CSHQ_RC',
    toRoles: ['RC_USER'],
    ccRoles: ['CS_HQ_USER', 'CS_APPROVER'],
  },
  campaign_rc_to_gd: {
    template: 'RC_GD',
    toRoles: ['GD_USER'],
    ccRoles: ['RC_USER', 'CS_HQ_USER'],
  },
  user_addition: {
    template: 'USER_ADDITION',
    toRoles: [],
    subject: 'Welcome to Field Fix Portal',
  },
};

function formatDate(d) {
  if (!d) return '';
  try {
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return String(d);
  }
}

function fieldFixLink(ff) {
  const base = (process.env.APP_PUBLIC_URL || '').trim().replace(/\/$/, '');
  if (!base || !ff?.id) return '';
  return `${base}/field-fixes/${ff.id}`;
}

/**
 * @param {object} ff
 * @param {object} [extras]
 */
export function buildFieldFixVars(ff, extras = {}) {
  const countries = Array.isArray(ff?.gd_release_countries)
    ? ff.gd_release_countries.map((c) => String(c || '').trim()).filter(Boolean).join(', ')
    : '';
  const total = ff?.total_vins ?? ff?.total_vins_count ?? 0;
  const completed = ff?.completed_vins ?? 0;
  const pending = Math.max(0, Number(total) - Number(completed));

  let targetDuration = '';
  if (ff?.target_end_date && ff?.qm_release_date) {
    try {
      const end = new Date(ff.target_end_date);
      const start = new Date(ff.qm_release_date);
      const days = Math.round((end - start) / (1000 * 60 * 60 * 24));
      if (Number.isFinite(days) && days >= 0) targetDuration = `${days} days`;
    } catch {
      /* ignore */
    }
  }
  if (!targetDuration && ff?.target_end_date) {
    targetDuration = formatDate(ff.target_end_date);
  }

  const smType =
    extras.sm_type ||
    (extras.notification
      ? `There is a ${extras.notification.notification_type || 'notification'} notification released for the below field fix`
      : 'The following field fix requires your action in the Field Fix Portal');

  return {
    sm_name: ff?.name || 'Field fix',
    sm_type: smType,
    qm_doc_num: ff?.ff_qm_code_number || ff?.wsc_code || '',
    qm_doc_rel_date: formatDate(ff?.qm_release_date),
    qm_doc_target_date: formatDate(ff?.target_end_date),
    service_mtype: ff?.campaign_type || '',
    reagion_center: extras.reagion_center || extras.region_center || '',
    country: extras.country || countries || '',
    general_distributor: extras.general_distributor || '',
    num_of_vins: String(total || ''),
    num_of_vins_completed: String(completed || ''),
    num_of_vins_pending: String(pending || ''),
    pending_Days: extras.pending_Days != null ? String(extras.pending_Days) : '',
    target_duration: targetDuration,
    remarks: extras.remarks || ff?.remarks || ff?.reason_for_return || '',
    notification_type: extras.notification?.notification_type || '',
    web_url: fieldFixLink(ff),
    ...extras.vars,
  };
}

async function findActiveEmailsByRoleCodes(roleCodes) {
  const codes = (Array.isArray(roleCodes) ? roleCodes : []).filter(Boolean);
  if (codes.length === 0) return [];
  const res = await pool.query(
    `SELECT DISTINCT LOWER(TRIM(u.email)) AS email
     FROM users u
     INNER JOIN user_roles ur ON ur.user_id = u.id
     INNER JOIN roles r ON r.id = ur.role_id
     WHERE r.code = ANY($1::text[])
       AND u.is_active = true
       AND u.email IS NOT NULL
       AND TRIM(u.email) <> ''`,
    [codes]
  );
  return res.rows.map((r) => String(r.email).trim()).filter(Boolean);
}

async function findCreatorEmail(createdBy) {
  if (createdBy == null) return null;
  const res = await pool.query(
    `SELECT email FROM users WHERE id = $1 AND is_active = true LIMIT 1`,
    [createdBy]
  );
  const em = res.rows[0]?.email;
  return em ? String(em).trim() : null;
}

async function findGdEmailsForCountries(countryNames) {
  if (!countryNames?.length) return [];
  const res = await pool.query(
    `SELECT DISTINCT LOWER(TRIM(u.email)) AS email
     FROM users u
     JOIN user_roles ur ON u.id = ur.user_id
     JOIN roles r ON ur.role_id = r.id AND r.code = 'GD_USER'
     JOIN user_countries uc ON u.id = uc.user_id
     WHERE u.is_active = true
       AND EXISTS (
         SELECT 1 FROM UNNEST($1::text[]) AS vin(name)
         WHERE LOWER(TRIM(vin.name)) = LOWER(TRIM(uc.country))
       )`,
    [countryNames]
  );
  return res.rows.map((r) => String(r.email).trim()).filter(Boolean);
}

async function findRcEmailsForRegions(regionNames) {
  if (!regionNames?.length) return [];
  const res = await pool.query(
    `SELECT DISTINCT LOWER(TRIM(u.email)) AS email
     FROM users u
     JOIN user_roles ur ON u.id = ur.user_id
     JOIN roles r ON ur.role_id = r.id AND r.code = 'RC_USER'
     JOIN user_regions ure ON u.id = ure.user_id
     WHERE u.is_active = true
       AND EXISTS (
         SELECT 1 FROM unnest($1::text[]) AS sel(raw)
         WHERE TRIM(LOWER(ure.region)) = TRIM(LOWER(sel.raw))
       )`,
    [regionNames]
  );
  return res.rows.map((r) => String(r.email).trim()).filter(Boolean);
}

function dedupeEmails(primary, cc = []) {
  const seen = new Set();
  const to = [];
  for (const e of primary) {
    const k = String(e || '').trim().toLowerCase();
    if (!k || !k.includes('@') || seen.has(k)) continue;
    seen.add(k);
    to.push(String(e).trim());
  }
  const ccOut = [];
  for (const e of cc) {
    const k = String(e || '').trim().toLowerCase();
    if (!k || !k.includes('@') || seen.has(k)) continue;
    seen.add(k);
    ccOut.push(String(e).trim());
  }
  return { to, cc: ccOut };
}

/**
 * @param {string[]} to
 * @param {string[]} cc
 * @param {string} subject
 * @param {string} html
 */
async function sendBrandedMail(to, cc, subject, html) {
  if (!isFieldFixEmailEnabled() || to.length === 0) return;
  const text = htmlToPlainText(html);
  for (const addr of to) {
    await sendMailSafe({
      to: addr,
      cc: cc.length ? cc.join(', ') : undefined,
      subject: subject.slice(0, 998),
      html,
      text,
    });
  }
}

/**
 * Resolve workflow handoff event from field fix status + metadata.
 * @param {object} ff
 * @param {object} [extraMetadata]
 * @returns {string|null}
 */
export function resolveWorkflowEmailEvent(ff, extraMetadata = {}) {
  const status = String(ff?.status || '');
  const ev = extraMetadata.event;

  if (ev === 're_release_full') return 'creator_rerelease_qm';
  if (ev === 're_release_direct') {
    if (status === 'pending_cs_approval' || status === 'pending_cshq') {
      return 'creator_rerelease_direct_cs';
    }
    if (QM_CHAIN_STATUSES.has(status)) return 'creator_rerelease_qm';
    return 'creator_rerelease_direct_cs';
  }

  if (status === 'pending_gd') return 'rc_to_gd';
  if (status === 'pending_rc') return 'cshq_release_to_rc';
  if (status === 'pending_cshq') return 'qm_to_cshq';
  if (status === 'pending_cs_approval') return 'cs_approver_pending';

  if (QM_CHAIN_STATUSES.has(status)) return 'qm_handoff';
  if (ev === 'region_release' && status === 'pending_rc') return 'cshq_release_to_rc';

  return null;
}

/**
 * @param {string} eventKey
 * @param {object} ff
 * @param {object} [opts]
 */
export async function sendForEvent(eventKey, ff, opts = {}) {
  if (!ff?.id || !isFieldFixEmailEnabled()) {
    if (ff?.id && !isFieldFixEmailEnabled()) {
      log.info('Field fix email skipped (FIELD_FIX_EMAIL_ENABLED is off)', { eventKey, fieldFixId: ff.id });
    }
    return;
  }
  const cfg = EVENT_CONFIG[eventKey];
  if (!cfg) {
    log.warn('Unknown email event', { eventKey });
    return;
  }

  try {
    let toEmails = [];
    if (opts.toEmails?.length) {
      toEmails = opts.toEmails;
    } else if (eventKey === 'rc_to_gd' && opts.countryNames?.length) {
      toEmails = await findGdEmailsForCountries(opts.countryNames);
    } else if (
      (eventKey === 'cshq_release_to_rc' || eventKey === 'campaign_cs_to_rc') &&
      opts.regionNames?.length
    ) {
      toEmails = await findRcEmailsForRegions(opts.regionNames);
    } else if (cfg.toRoles?.length) {
      toEmails = await findActiveEmailsByRoleCodes(
        eventKey === 'qm_handoff' ? roleCodesForQmStatus(ff.status) : cfg.toRoles
      );
    }

    let ccEmails = [];
    if (opts.ccEmails?.length) {
      ccEmails = opts.ccEmails;
    } else if (cfg.ccRoles?.length) {
      ccEmails = await findActiveEmailsByRoleCodes(cfg.ccRoles);
    }

    if (eventKey === 'qm_return_to_creator' || eventKey === 'cs_approver_return_to_creator') {
      const creator = await findCreatorEmail(ff.created_by);
      if (creator) toEmails = [creator];
    }

    const { to, cc } = dedupeEmails(toEmails, ccEmails);
    if (to.length === 0) return;

    const vars = buildFieldFixVars(ff, opts);
    const html = renderTemplate(cfg.template, vars, { strict: false });
    const subject =
      cfg.subject ||
      opts.subject ||
      `Field Fix Portal — ${vars.sm_name}`.slice(0, 255);

    await sendBrandedMail(to, cc, subject, html);

    if (eventKey === 'rc_to_gd') {
      const rcCfg = EVENT_CONFIG.rc_mirror;
      const rcTo = await findActiveEmailsByRoleCodes(rcCfg.toRoles);
      const { to: rcRecipients } = dedupeEmails(rcTo, []);
      if (rcRecipients.length) {
        const rcHtml = renderTemplate(rcCfg.template, vars, { strict: false });
        await sendBrandedMail(rcRecipients, [], subject, rcHtml);
      }
    }
  } catch (err) {
    log.error('sendForEvent failed', { eventKey, fieldFixId: ff.id, err: err?.message || err });
  }
}

function roleCodesForQmStatus(status) {
  const map = {
    pending_fa_staff: ['PST_L4_APPROVER'],
    pending_pst_l4: ['PST_L4_APPROVER'],
    pending_qm_l4: ['QM_L4_APPROVER'],
    pending_qm_l3: ['QM_L3_APPROVER'],
  };
  return map[status] || ['PST_L4_APPROVER', 'QM_L4_APPROVER', 'QM_L3_APPROVER'];
}

/**
 * Fire-and-forget workflow handoff branded email.
 * @param {object} ff
 * @param {object} [extraMetadata]
 */
export function sendForWorkflowHandoff(ff, extraMetadata = {}) {
  const eventKey = resolveWorkflowEmailEvent(ff, extraMetadata);
  if (!eventKey) return;
  const countryNames =
    ff.status === 'pending_gd' && Array.isArray(ff.gd_release_countries)
      ? ff.gd_release_countries.map((c) => String(c || '').trim()).filter(Boolean)
      : undefined;
  void sendForEvent(eventKey, ff, {
    countryNames,
    remarks: extraMetadata.remarks,
  }).catch((e) => log.error('workflow handoff email', { err: e }));
}

/**
 * @param {object} newUser
 * @param {object} [creator]
 */
export function sendUserAddition(newUser, creator = null) {
  if (!newUser?.email || !isFieldFixEmailEnabled()) return;
  const adminCc = (process.env.ADMIN_HELPDESK_EMAIL || '').trim();
  const baseUrl = (process.env.APP_PUBLIC_URL || '').trim().replace(/\/$/, '');
  const vars = {
    userName: creator?.name || creator?.email || 'Administrator',
    userId: newUser.email || newUser.sso_id || String(newUser.id),
    action_url: baseUrl ? `${baseUrl}/` : '',
  };
  void (async () => {
    try {
      const html = renderTemplate('USER_ADDITION', vars, { strict: false });
      const cc = adminCc ? [adminCc] : [];
      await sendBrandedMail([String(newUser.email).trim()], cc, 'Welcome to Field Fix Portal', html);
    } catch (err) {
      log.error('sendUserAddition failed', { err: err?.message || err });
    }
  })();
}

/**
 * @param {object} master notification_master row
 * @param {object} ff field fix row
 * @param {'campaign_cs_to_rc'|'campaign_rc_to_gd'} eventKey
 * @param {object} [opts]
 */
export function sendCampaignFieldFixNotification(master, ff, eventKey, opts = {}) {
  if (!master?.field_fix_id || !FIELD_FIX_CAMPAIGN_EMT_TYPES.has(master.notification_type)) {
    return;
  }
  void sendForEvent(eventKey, ff, {
    notification: master,
    regionNames: opts.regionNames,
    countryNames: opts.countryNames,
    subject: String(master.title || 'Field Fix Notification').slice(0, 255),
  }).catch((e) => log.error('campaign field fix email', { err: e }));
}
