export type CampaignTypeUi = 'Service' | 'Recall' | 'FBR';

export type CampaignTypeDb = 'Service' | 'Recall' | 'Fix Before Registration';

/** UI label shown in forms (FBR = Fix Before Registration). */
export function campaignTypeToUi(db: string | null | undefined): CampaignTypeUi {
  const s = String(db || '').trim();
  if (s === 'Fix Before Registration') return 'FBR';
  if (s === 'Recall') return 'Recall';
  return 'Service';
}

/** Value stored in field_fixes.campaign_type. */
export function campaignTypeToDb(ui: string | null | undefined): CampaignTypeDb {
  const s = String(ui || '').trim();
  if (s === 'FBR' || s.toLowerCase() === 'fbr' || s === 'Fix Before Registration') {
    return 'Fix Before Registration';
  }
  if (s === 'Recall') return 'Recall';
  return 'Service';
}
