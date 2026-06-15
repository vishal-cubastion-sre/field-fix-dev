export function buildFalconSyncResult(
  status: number,
  data: unknown
): {
  ok: boolean;
  status: number;
  data: unknown;
  throwError?: boolean;
};
