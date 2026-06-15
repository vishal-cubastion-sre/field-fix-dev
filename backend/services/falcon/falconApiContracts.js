/**
 * Falcon outbound JSON API contracts (Task 10275 / UAT2).
 * Dashboard metrics use file-sharing CSV tables — not these endpoints.
 */

/** @typedef {'UPLOAD_LIST'} FalconSelectionMethod */
/** @typedef {'ADD'|'REMOVE'} FalconChassisAction */

/**
 * @typedef {object} FalconChassisSelection
 * @property {FalconSelectionMethod} selectionMethod
 * @property {FalconChassisAction} action
 * @property {string[]} chassisNumbers
 */

/**
 * API #1 — POST /rest/service/fieldFixSubmission
 * @typedef {object} FalconFieldFixSubmissionRequest
 * @property {string} fieldFixCode
 * @property {string} fieldFixClass
 * @property {string} startDate
 * @property {string} endDate
 * @property {string} uploadedBy
 * @property {string} fieldFixDescription
 * @property {string} status
 * @property {string} accountingOrder
 * @property {boolean} industrialEngineFieldFix
 * @property {string} cftDiscussionNumber
 * @property {boolean} fotaCampaign
 * @property {string} fotaCampaignId
 * @property {string} comments
 * @property {FalconChassisSelection} chassisSelection
 * @property {object[]} oemInstalledParts
 * @property {object[]} nonOemParts
 * @property {object[]} standardLabor
 * @property {object[]} services
 * @property {object[]} documents
 */

/**
 * @typedef {object} FalconFieldFixSubmissionResponse
 * @property {{ fieldFixCode: string, fieldFixId: string, message: string, errors: string[], status: string }} fieldFixResult
 */

/**
 * API #2 — POST /rest/service/fieldFixVinAssociation
 * @typedef {object} FalconVinAssociationRequest
 * @property {string} fieldFixCode
 * @property {FalconChassisSelection} chassisSelection
 */

/**
 * @typedef {object} FalconVinAssociationResult
 * @property {string[]} successVins
 * @property {Array<string|Record<string, unknown>>} failedVins
 * @property {number} totalSuccess
 * @property {number} totalFailed
 * @property {number} totalSubmitted
 * @property {string} fieldFixCode
 */

/**
 * @typedef {object} FalconVinAssociationResponse
 * @property {FalconVinAssociationResult} vinAssociationResult
 */

/** UAT2 reference request for API #2 (fieldFixVinAssociation). */
export const FALCON_VIN_ASSOCIATION_REQUEST_SAMPLE = {
  fieldFixCode: 'A0001958',
  chassisSelection: {
    selectionMethod: 'UPLOAD_LIST',
    action: 'ADD',
    chassisNumbers: ['FK71R  0700550', 'FK71R  0700551', 'FK71R  0702321'],
  },
};

/** UAT2 reference response for API #2. */
export const FALCON_VIN_ASSOCIATION_RESPONSE_SAMPLE = {
  vinAssociationResult: {
    successVins: ['FK71R  0700550', 'FK71R  0700551', 'FK71R  0702321'],
    totalSuccess: 3,
    failedVins: [],
    fieldFixCode: 'A0001958',
    totalFailed: 0,
    totalSubmitted: 3,
  },
};

export const FALCON_PATHS = {
  fieldFixSubmission: '/rest/service/fieldFixSubmission',
  fieldFixVinAssociation: '/rest/service/fieldFixVinAssociation',
};

export const FALCON_SYNC_STATUS = {
  pending: 'pending',
  syncing: 'syncing',
  success: 'success',
  partial: 'partial',
  failed: 'failed',
  skipped: 'skipped',
};
