/**
 * FFP preview label for Falcon "Field Fix Code" — WSC plus procedure order suffix.
 * UAT Task 10275 accepts any string; live sync may use WSC or stored falcon_field_fix_code.
 */
export function buildFalconFieldFixCode(wscCode, orderNumber) {
  const wsc = String(wscCode || '').trim();
  const ord = Number(orderNumber);
  if (!wsc) return '';
  if (!Number.isFinite(ord) || ord < 1) return wsc;
  return `${wsc}-${ord}`;
}
