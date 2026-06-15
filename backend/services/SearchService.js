import { FieldFixModel } from '../models/FieldFixModel.js';
import { SearchModel } from '../models/SearchModel.js';
import { UserRecentSearchModel } from '../models/UserRecentSearchModel.js';
import { ReportsGalleryExportService } from './ReportsGalleryExportService.js';

function userHasRoleCode(user, code) {
  return Boolean(user?.roles?.some((r) => r.code === code));
}

function isRcPortalUser(user) {
  return Boolean(user && (userHasRoleCode(user, 'RC_USER') || userHasRoleCode(user, 'RC')));
}

function isGdPortalUser(user) {
  return Boolean(user && (userHasRoleCode(user, 'GD_USER') || userHasRoleCode(user, 'GD')));
}

function gdCountryLabelsFromUser(user) {
  const raw = user?.country;
  const arr = Array.isArray(raw) ? raw : raw != null ? [raw] : [];
  return arr.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean);
}

async function resolveAssignedRcRegionIds(user) {
  const assigned = Array.isArray(user?.regions) ? user.regions : [];
  const all = new Set();
  for (const name of assigned) {
    const ids = await FieldFixModel.resolveRcRegionParamToIds(String(name).trim());
    ids.forEach((id) => all.add(id));
  }
  return [...all];
}

function collectUserRegionHints(user) {
  if (!user) return [];
  const hints = [];
  if (Array.isArray(user.regions)) {
    for (const r of user.regions) hints.push(r);
  }
  if (user.region != null) hints.push(user.region);
  const seen = new Set();
  const out = [];
  for (const h of hints) {
    const s = h == null ? '' : String(h).trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

async function resolveRcWscRegionIdsForUser(user, rcRegionId = null) {
  if (!isRcPortalUser(user)) return null;
  const allowed = await resolveAssignedRcRegionIds(user);
  if (allowed.length === 0) return [];
  if (!rcRegionId || String(rcRegionId).trim() === '') return allowed;
  const selected = await FieldFixModel.resolveRcRegionParamToIds(String(rcRegionId).trim());
  if (selected.length === 0) return allowed;
  const filtered = selected.filter((id) => allowed.includes(id));
  return filtered.length > 0 ? filtered : allowed;
}

/** RC header / assigned region-center names used to scope VIN rows by mapped country (not commercial region_id alone). */
function resolveRcRegionCenterNamesForUser(user, rcRegionId = null) {
  if (!isRcPortalUser(user)) return null;
  if (rcRegionId != null && String(rcRegionId).trim() !== '') {
    return [String(rcRegionId).trim()];
  }
  const hints = collectUserRegionHints(user);
  return hints.length > 0 ? hints : null;
}

function normalizeScope(scope) {
  const s = String(scope || 'all').trim().toLowerCase();
  if (!s) return 'all';
  if (['all', 'title', 'part_number', 'vin', 'accounting_order', 'wsc'].includes(s)) return s;
  return 'all';
}

export class SearchService {
  static async quick({ user, q, scope = 'all', rcRegionId = null, gdCountry = null }) {
    const s = normalizeScope(scope);

    // Visibility scope
    const rcRegionIds = await resolveRcWscRegionIdsForUser(user, rcRegionId);
    const gdLabels = isGdPortalUser(user) ? gdCountryLabelsFromUser(user) : null;

    // If GD user passed a header country filter, constrain labels to that (if allowed).
    const gdScope = (() => {
      if (!gdLabels) return null;
      const sel = gdCountry != null && String(gdCountry).trim() !== '' ? String(gdCountry).trim().toLowerCase() : null;
      if (sel && gdLabels.includes(sel)) return [sel];
      return gdLabels;
    })();

    return await SearchModel.quickSearch({
      q,
      scope: s,
      limit: 5,
      rcRegionIds: Array.isArray(rcRegionIds) ? rcRegionIds : null,
      gdCountryLabels: Array.isArray(gdScope) ? gdScope : null,
    });
  }

  static async searchFieldFixes({
    user,
    q,
    scope = 'all',
    page = 1,
    pageSize = 10,
    filters = {},
    rcRegionId = null,
    gdCountry = null,
  }) {
    const s = normalizeScope(scope);
    const rcRegionIds = await resolveRcWscRegionIdsForUser(user, rcRegionId);
    const gdLabels = isGdPortalUser(user) ? gdCountryLabelsFromUser(user) : null;
    const gdScope = (() => {
      if (!gdLabels) return null;
      const sel = gdCountry != null && String(gdCountry).trim() !== '' ? String(gdCountry).trim().toLowerCase() : null;
      if (sel && gdLabels.includes(sel)) return [sel];
      return gdLabels;
    })();

    return await SearchModel.searchFieldFixes({
      q,
      scope: s,
      page,
      pageSize,
      filters,
      rcRegionIds: Array.isArray(rcRegionIds) ? rcRegionIds : null,
      gdCountryLabels: Array.isArray(gdScope) ? gdScope : null,
    });
  }

  /**
   * VIN-grain search used by the Universal Search page when the VIN scope chip
   * is active. Same visibility + filter handling as `searchFieldFixes`, but
   * returns one row per matched VIN.
   */
  static async searchVins({
    user,
    q,
    page = 1,
    pageSize = 10,
    filters = {},
    rcRegionId = null,
    gdCountry = null,
  }) {
    const rcRegionIds = await resolveRcWscRegionIdsForUser(user, rcRegionId);
    const rcRegionCenterNames = resolveRcRegionCenterNamesForUser(user, rcRegionId);
    const gdLabels = isGdPortalUser(user) ? gdCountryLabelsFromUser(user) : null;
    const gdScope = (() => {
      if (!gdLabels) return null;
      const sel = gdCountry != null && String(gdCountry).trim() !== '' ? String(gdCountry).trim().toLowerCase() : null;
      if (sel && gdLabels.includes(sel)) return [sel];
      return gdLabels;
    })();

    return await SearchModel.searchVins({
      q,
      page,
      pageSize,
      filters,
      rcRegionIds: Array.isArray(rcRegionIds) ? rcRegionIds : null,
      rcRegionCenterNames: Array.isArray(rcRegionCenterNames) ? rcRegionCenterNames : null,
      gdCountryLabels: Array.isArray(gdScope) ? gdScope : null,
    });
  }

  static async _exportScope(user, rcRegionId = null, gdCountry = null) {
    const rcRegionIds = await resolveRcWscRegionIdsForUser(user, rcRegionId);
    const gdLabels = isGdPortalUser(user) ? gdCountryLabelsFromUser(user) : null;
    const gdScope = (() => {
      if (!gdLabels) return null;
      const sel =
        gdCountry != null && String(gdCountry).trim() !== ''
          ? String(gdCountry).trim().toLowerCase()
          : null;
      if (sel && gdLabels.includes(sel)) return [sel];
      return gdLabels;
    })();
    return {
      rcRegionIds: Array.isArray(rcRegionIds) ? rcRegionIds : null,
      gdCountryLabels: Array.isArray(gdScope) ? gdScope : null,
    };
  }

  /** Stream full field-fix report CSV (all matching rows; not paginated). */
  static async exportReportsFieldFixesCsv(res, { user, filters = {}, columns = null, q = '', scope = 'all', rcRegionId = null, gdCountry = null } = {}) {
    const { rcRegionIds, gdCountryLabels } = await this._exportScope(user, rcRegionId, gdCountry);
    await ReportsGalleryExportService.streamFieldFixesCsv(res, {
      q,
      scope,
      filters,
      columns,
      rcRegionIds,
      gdCountryLabels,
    });
  }

  /** Stream full VIN-level report CSV (all matching rows; not paginated). */
  static async exportReportsVinsCsv(res, { user, filters = {}, columns = null, q = '', rcRegionId = null, gdCountry = null } = {}) {
    const { rcRegionIds, gdCountryLabels } = await this._exportScope(user, rcRegionId, gdCountry);
    await ReportsGalleryExportService.streamVinsCsv(res, {
      q,
      filters,
      columns,
      rcRegionIds,
      gdCountryLabels,
    });
  }

  // Recents
  static async listRecents(userId, limit = 10) {
    return await UserRecentSearchModel.listByUser(userId, limit);
  }

  static async addRecent(userId, body = {}) {
    const queryText = body?.query;
    const scope = body?.scope || 'all';
    const entityType = body?.entity_type ?? null;
    const entityId = body?.entity_id ?? null;
    return await UserRecentSearchModel.add({ userId, queryText, scope, entityType, entityId });
  }

  static async removeRecent(userId, id) {
    return await UserRecentSearchModel.remove(userId, id);
  }

  static async clearRecents(userId) {
    return await UserRecentSearchModel.clear(userId);
  }
}

