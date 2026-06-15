export type VinValidationSummary = {
  totalEntries: number;
  validFormatCount: number;
  invalidFormatCount: number;
  duplicatesMerged: number;
};

export type VinValidationState = {
  validated: boolean;
  invalid: string[];
  summary?: VinValidationSummary;
  validatedAt?: string;
};

export const QM_APPROVER_ROLES_FOR_VIN_VALIDATION: readonly string[];

export function normalizeVinValidationSummary(
  raw: unknown,
): VinValidationSummary | undefined;

export function parseVinValidationState(raw: unknown): VinValidationState | undefined;

export function shouldShowVinValidationSummaryOnDetail(userRole: string): boolean;

export function hasVinValidationSummary(
  summary: VinValidationSummary | undefined,
): boolean;
