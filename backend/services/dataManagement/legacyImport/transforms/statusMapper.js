/*
 * statusMapper.js — translate FFP 1.0 status codes into the
 * CHECK-constrained enums that FFP 2.0 uses.
 *
 * The FFP 2.0 `field_fixes.status` constraint (migration 046) accepts:
 *   draft | pending_fa_staff | pending_pst_l4 | pending_qm_l4
 *   pending_qm_l3 | pending_cshq | pending_cs_approval | pending_rc
 *   pending_gd | released | hold | archived | returned
 *   returned_to_creator
 *
 * The FFP 2.0 `field_fix_vins.status` constraint (migration 001) accepts:
 *   pending | in_progress | completed | not_applicable
 *
 * The FFP 2.0 `field_fix_approval_history.action` constraint
 * (migration 073) accepts:
 *   approved | returned | released
 *
 * Distinct FFP 1.0 PENDING_STATUS values verified from the dump:
 *   "RC - Pending"    (261)
 *   "Pending"         (116, ambiguous — flagged for review)
 *   "GD - Pending"    (100)
 *   "Completed"       ( 46)
 *   ""                ( 44)
 *   "CSHQ - Pending"  ( 26)
 *   "MFTBC - Pending" (  5)
 */

const PENDING_STATUS_MAP = {
  'RC - Pending': 'pending_rc',
  'GD - Pending': 'pending_gd',
  'CSHQ - Pending': 'pending_cshq',
  'MFTBC - Pending': 'pending_fa_staff',
  Completed: 'released',
};

const VIN_STATUS_MAP = {
  '1': 'completed',
  '2': 'pending',
  '3': 'in_progress',
  '4': 'not_applicable',
};

const APPROVAL_ACTION_MAP = {
  '1': 'approved',
  '2': 'returned',
  '3': 'released',
};

export function mapFieldFixStatus({ pendingStatus, archivedFlag, smStatus }) {
  // Archived flag wins.
  if (archivedFlag === 1 || archivedFlag === '1' || archivedFlag === true) {
    return { status: 'archived', confidence: 'high', flag: null };
  }

  const ps = (pendingStatus || '').toString().trim();
  if (ps in PENDING_STATUS_MAP) {
    return { status: PENDING_STATUS_MAP[ps], confidence: 'high', flag: null };
  }
  if (ps === 'Pending') {
    // Ambiguous — the dump uses a bare "Pending" for 116 rows. Fall
    // back to pending_qm_l4 so the row passes the CHECK constraint and
    // surface it for review.
    return {
      status: 'pending_qm_l4',
      confidence: 'low',
      flag: 'ambiguous_pending_status',
    };
  }
  if (!ps) {
    // Empty pending_status — use sm_status as a softer signal.
    if (smStatus === 1 || smStatus === '1') {
      return { status: 'released', confidence: 'medium', flag: 'inferred_from_sm_status' };
    }
    return { status: 'draft', confidence: 'low', flag: 'missing_pending_status' };
  }
  return { status: 'draft', confidence: 'low', flag: 'unmapped_pending_status' };
}

export function mapVinStatus(vinStatus) {
  if (vinStatus === undefined || vinStatus === null) return 'pending';
  const key = String(vinStatus).trim();
  if (!key) return 'pending';
  return VIN_STATUS_MAP[key] || 'pending';
}

export function mapApprovalAction(rawStatus) {
  if (rawStatus === undefined || rawStatus === null) return null;
  const key = String(rawStatus).trim();
  if (!key) return null;
  return APPROVAL_ACTION_MAP[key] || 'returned';
}

export function mapCampaignType(smType) {
  if (smType === undefined || smType === null) return null;
  const key = String(smType).trim();
  switch (key) {
    case '1':
      return 'Service';
    case '2':
      return 'Recall';
    case '24':
      return 'Fix Before Registration';
    default:
      return null;
  }
}

export function mapSeverity(applicableModel) {
  if (!applicableModel) return 'Medium';
  const s = String(applicableModel).trim().toLowerCase();
  if (s === 'severe') return 'High';
  if (s === 'normal') return 'Medium';
  return 'Medium';
}

export function mapVehicleScope(verticle) {
  if (verticle === undefined || verticle === null) return null;
  const key = String(verticle).trim();
  switch (key) {
    case '1':
      return 'Truck';
    case '2':
      return 'Bus';
    case '3':
      return 'Truck/Bus';
    default:
      return null;
  }
}

export function mapPartOrderType(poType) {
  // FFP 2.0 field_fix_parts.order_type CHECK: 'FOC' | 'Billable'.
  if (poType === undefined || poType === null) return 'FOC';
  const key = String(poType).trim();
  if (key === '1') return 'Billable';
  if (key === '2') return 'FOC';
  return 'FOC';
}

export function mapSourceOfSupply(sourceSupply) {
  if (sourceSupply === undefined || sourceSupply === null) return null;
  const key = String(sourceSupply).trim();
  switch (key) {
    case '1':
      return 'India';
    case '2':
      return 'Japan';
    case '3':
      return 'Dubai';
    case '4':
      return 'Atsugi';
    default:
      return null;
  }
}

export function mapDocumentType(attachType) {
  // FFP 2.0 field_fix_documents.document_type CHECK (migration 074):
  //   cover_letter | work_order | vin_list | qm_document |
  //   region_document | qm_additional | region_additional | other
  //
  // qm_document / region_document carry a UNIQUE (field_fix_id, type)
  // partial index (migration 041) which is incompatible with the
  // multi-attachment FFP 1.0 model. We therefore map every legacy
  // attachment into the unconstrained *additional* variants.
  if (attachType === undefined || attachType === null) return 'other';
  const key = String(attachType).trim();
  switch (key) {
    case '1':
      return 'qm_additional';
    case '2':
    case '3':
    case '4':
      return 'region_additional';
    case '5':
      return 'other';
    default:
      return 'other';
  }
}

export default {
  mapFieldFixStatus,
  mapVinStatus,
  mapApprovalAction,
  mapCampaignType,
  mapSeverity,
  mapVehicleScope,
  mapPartOrderType,
  mapSourceOfSupply,
  mapDocumentType,
};
