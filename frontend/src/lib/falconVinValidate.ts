/** Mirror backend gate for Falcon VIN validate (API #2) button enablement. */
export function isFalconSyncedForVinValidate(opts: {
  falconFieldFixCode?: string | null;
  falconSyncStatus?: string | null;
  falconSynced?: boolean | null;
}): boolean {
  const code = String(opts.falconFieldFixCode || "").trim();
  if (!code) return false;

  const status = String(opts.falconSyncStatus || "").trim().toLowerCase();
  if (status === "success" || status === "partial") return true;

  if (opts.falconSynced === true) return true;

  return false;
}

export function parseFalconFieldFixCodes(stored: string | null | undefined): string[] {
  return String(stored || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
