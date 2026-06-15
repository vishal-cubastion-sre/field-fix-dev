import type { NavigateFunction } from 'react-router-dom';
import { cftSearchQuery, parseCftNumber } from '../../../utils/parseRouteId';

/** Fixed in-app route — never derived from user input. */
export const CODE_GENERATION_CREATE_PATH = '/code-generation/create';

/**
 * Navigate to the CFT editor with an allowlisted CFT id in the query string only.
 * Rejects values that could be used for open redirects (//host, javascript:, etc.).
 */
export function navigateToCftEditor(
  navigate: NavigateFunction,
  rawCftNumber: unknown,
  options?: { replace?: boolean },
): boolean {
  const safeCft = parseCftNumber(rawCftNumber);
  if (!safeCft) return false;
  const to = `${CODE_GENERATION_CREATE_PATH}${cftSearchQuery(safeCft)}`;
  navigate(to, {
    replace: options?.replace,
    state: { editCftNumber: safeCft },
  });
  return true;
}
