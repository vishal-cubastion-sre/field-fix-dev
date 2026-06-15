import type { FieldFixListQueryResult } from "./FieldFixListRoute";
import type { FieldFixListColumnFilterBundle } from "./FieldFixListDataGrid";

export function buildFieldFixListColumnFilterBundle(
  listQuery: FieldFixListQueryResult,
): FieldFixListColumnFilterBundle {
  return {
    columnFilterDraft: listQuery.columnFilterDraft,
    columnFilters: listQuery.columnFilters,
    patchColumnFilterDraft: listQuery.patchColumnFilterDraft,
    applyColumnFilters: listQuery.applyColumnFilters,
    clearColumnFilter: listQuery.clearColumnFilter,
    isColumnFilterActive: listQuery.isColumnFilterActive,
    openFilterColumn: listQuery.openFilterColumn,
    setOpenFilterColumn: listQuery.setOpenFilterColumn,
    openColumnFilter: listQuery.openColumnFilter,
    filterLovs: listQuery.filterLovs,
    countrySearch: listQuery.countrySearch,
    setCountrySearch: listQuery.setCountrySearch,
    regionSearch: listQuery.regionSearch,
    setRegionSearch: listQuery.setRegionSearch,
    modelSearch: listQuery.modelSearch,
    setModelSearch: listQuery.setModelSearch,
  };
}
