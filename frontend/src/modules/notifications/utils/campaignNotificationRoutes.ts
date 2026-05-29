/**
 * Detail URL for a campaign notification: Field Fix–linked rows open inside Field Fix.
 */
export function campaignNotificationDetailPath(row: {
  notification_id: number;
  field_fix_id?: string | null;
}): string {
  const fid = row.field_fix_id;
  if (fid != null && String(fid).trim() !== "") {
    return `/field-fixes/${String(fid).trim()}/notifications/${row.notification_id}`;
  }
  return `/notifications/${row.notification_id}`;
}
