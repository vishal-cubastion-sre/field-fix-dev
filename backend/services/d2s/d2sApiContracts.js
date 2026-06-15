/** Outbound D2S upload contract (FFP → SAP CPI). */

export const D2S_SYNC_ACTION = 'UPLOAD_TO_D2S';

export const D2S_SOURCE_SYSTEM = 'FFP_2.0';

/** Documented sample for mapper/tests (exact key casing). */
export const D2S_FFP_REQUEST_SAMPLE = {
  FFP_REQUEST: {
    requestMeta: {
      requestId: 'ffp-20260324-0001',
      timestamp: '2026-03-24T10:15:00Z',
      sourceSystem: D2S_SOURCE_SYSTEM,
      requestedBy: 'QM_USER',
    },
    cftNumber: '8000',
    syncAction: D2S_SYNC_ACTION,
    Status: '',
    Message: '',
    bomData: [
      {
        kitPartNo: 'LT013A01EX',
        plant: '5758',
        validFrom: '2026-08-26',
        childPartNo: '789',
        quantity: 1,
        bomUsage: '3',
        psa: 'PSA_R_KITS',
        Status: '',
        Message: '',
      },
    ],
    materialMasterData: [
      {
        materialNumber: 'LT013A01EX',
        distChannel: '6',
        descriptionEn: 'Direct',
        descriptionJa: '3',
        origin: 'INT',
        seihin: '',
        hanbai: '',
        hinmoku: '',
        yuken: '00',
        Status: '',
        Message: '',
      },
    ],
  },
};
