import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { FieldFix } from '../../App';
import { api, type DBFieldFix, type FieldFixSearchRow } from '../../../lib/api';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet';
import {
  buildCountryDrilldownRows,
  buildRegionDrilldownRows,
  buildVinDrilldownRows,
  buildWscDrilldownRows,
  DrilldownMetric,
  DrilldownTable,
  type DrilldownPanelKey,
} from '../field-fix/releaseDrilldown';

export type UniversalSearchReleasePanel = DrilldownPanelKey;

function searchRowToFieldFixStub(row: FieldFixSearchRow, detail: DBFieldFix | null): FieldFix {
  const d = detail;
  const primaryCountry =
    (row.vin_countries && row.vin_countries[0]) || row.country_name || d?.country_name || '';
  const primaryRegion =
    (row.vin_regions && row.vin_regions[0]) || row.region_name || d?.region_name || '';
  const wscJoined = row.wsc_codes?.filter(Boolean).join(', ') || row.wsc_code || d?.wsc_code || '';
  const totalVins = d?.total_vins ?? row.vins?.length ?? 0;
  const completedVins = d?.completed_vins ?? 0;

  return {
    id: row.id,
    name: row.name || d?.name || 'Field Fix',
    qmCode: row.ff_qm_code_number || d?.ff_qm_code_number || '',
    wscCode: wscJoined || undefined,
    qmReleaseDate: row.qm_release_date || d?.qm_release_date || '',
    targetDate: row.target_end_date || d?.target_end_date || '',
    totalVINs: totalVins,
    completedVINs: completedVins,
    campaignType:
      (row.campaign_type as FieldFix['campaignType']) || d?.campaign_type || 'Service',
    severity: d?.severity || 'Medium',
    status: (row.status as FieldFix['status']) || (d?.status as FieldFix['status']) || 'released',
    regionCenter: primaryRegion || undefined,
    regionCode: d?.region_code || undefined,
    countryName: primaryCountry || undefined,
    laborHours: d?.labor_hours ?? 0,
    vehicleCategory: d?.vehicle_model_category || d?.aggregate_name || '',
    vehicleModelName: d?.vehicle_model_name || undefined,
    aggregate: d?.aggregate_name || '',
    subAggregate: d?.sub_aggregate_name || '',
    version: d?.version || '',
    cftNumber: row.cft_number || d?.cft_number || undefined,
    csReleaseDate: d?.cs_release_date || undefined,
  };
}

const PANEL_TITLE: Record<DrilldownPanelKey, string> = {
  vin: 'VIN Level Segregation',
  wsc: 'WSC Code Detail',
  region: 'Region Level Segregation',
  country: 'Country Level Segregation',
};

interface UniversalSearchReleaseSheetProps {
  panel: DrilldownPanelKey | null;
  row: FieldFixSearchRow | null;
  roRegionId?: string | null;
  gdCountry?: string | null;
  onOpenChange: (open: boolean) => void;
}

export function UniversalSearchReleaseSheet({
  panel,
  row,
  roRegionId,
  gdCountry,
  onOpenChange,
}: UniversalSearchReleaseSheetProps) {
  const open = panel != null && row != null;
  const [detail, setDetail] = useState<DBFieldFix | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !row?.id) {
      setDetail(null);
      return;
    }
    setLoading(true);
    const portalRole = gdCountry ? "gd" : roRegionId ? "ro" : undefined;
    void api.fieldFixes
      .getById(row.id, {
        portal_role: portalRole,
        rc_region_id: roRegionId || null,
        gd_country: gdCountry || null,
      })
      .then(setDetail)
      .catch(() => setDetail(null))
      .finally(() => setLoading(false));
  }, [open, row?.id, roRegionId, gdCountry]);

  useEffect(() => {
    if (!open) setDetail(null);
  }, [open]);

  const fieldFixStub = useMemo(
    () => (row ? searchRowToFieldFixStub(row, detail) : null),
    [row, detail],
  );

  const vinDrilldownRows = useMemo(
    () => (fieldFixStub ? buildVinDrilldownRows(fieldFixStub, detail) : []),
    [fieldFixStub, detail],
  );
  const wscDrilldownRows = useMemo(
    () => (fieldFixStub ? buildWscDrilldownRows(fieldFixStub, vinDrilldownRows) : []),
    [fieldFixStub, vinDrilldownRows],
  );
  const regionDrilldownRows = useMemo(
    () => (fieldFixStub ? buildRegionDrilldownRows(fieldFixStub, vinDrilldownRows) : []),
    [fieldFixStub, vinDrilldownRows],
  );
  const countryDrilldownRows = useMemo(
    () => (fieldFixStub ? buildCountryDrilldownRows(fieldFixStub, vinDrilldownRows) : []),
    [fieldFixStub, vinDrilldownRows],
  );

  if (!open || !panel || !row || !fieldFixStub) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[92vw] border-l border-[#E5E7EB] p-0 sm:max-w-[900px]">
        <SheetHeader className="border-b border-[#EAECF0] px-5 py-4 pr-12">
          <SheetTitle className="text-[16px] font-semibold text-[#111827]">
            {PANEL_TITLE[panel]}
          </SheetTitle>
          <SheetDescription className="mt-1 inline-flex w-fit rounded-md bg-[#F2F4F7] px-2 py-1 text-[11px] font-medium text-[#475467]">
            {fieldFixStub.name || 'Field Fix'}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-auto p-4">
          {panel === 'vin' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <DrilldownMetric label="Total" value={fieldFixStub.totalVINs.toLocaleString()} />
                <DrilldownMetric label="Completed" value={fieldFixStub.completedVINs.toLocaleString()} />
                <DrilldownMetric
                  label="In Progress"
                  value={Math.max(fieldFixStub.totalVINs - fieldFixStub.completedVINs, 0).toLocaleString()}
                />
                <DrilldownMetric label="Rows" value={vinDrilldownRows.length.toLocaleString()} />
              </div>
              {loading ? (
                <div className="flex items-center justify-center rounded-xl border border-[#EAECF0] px-4 py-12 text-sm text-[#667085]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading VIN details…
                </div>
              ) : (
                <DrilldownTable
                  headers={['VIN Number', 'WSC Code', 'Region', 'Country', 'VIN Status', 'Completion Date']}
                  rows={vinDrilldownRows.map((r) => [
                    r.vin,
                    r.wscCode,
                    r.region,
                    r.country,
                    r.vinStatus,
                    r.completionDate,
                  ])}
                  emptyMessage="No VIN rows available."
                />
              )}
            </div>
          ) : null}

          {panel === 'wsc' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DrilldownMetric label="WSC Codes" value={wscDrilldownRows.length} />
                <DrilldownMetric label="Regions" value={regionDrilldownRows.length} />
                <DrilldownMetric label="Countries" value={countryDrilldownRows.length} />
              </div>
              {loading ? (
                <div className="flex items-center justify-center rounded-xl border border-[#EAECF0] px-4 py-12 text-sm text-[#667085]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading…
                </div>
              ) : (
                <DrilldownTable
                  headers={['WSC Code', 'Country', 'Region']}
                  rows={wscDrilldownRows.map((r) => [r.wscCode, r.countries, r.regions])}
                  emptyMessage="No WSC details available."
                />
              )}
            </div>
          ) : null}

          {panel === 'region' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <DrilldownMetric label="Regions" value={regionDrilldownRows.length} />
                <DrilldownMetric label="Countries" value={countryDrilldownRows.length} />
              </div>
              {loading ? (
                <div className="flex items-center justify-center rounded-xl border border-[#EAECF0] px-4 py-12 text-sm text-[#667085]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading…
                </div>
              ) : (
                <DrilldownTable
                  headers={[
                    'Regional Office',
                    'Country List',
                    'VINs Affected',
                    'VINs Completed',
                    'Field Fix Progress %',
                  ]}
                  rows={regionDrilldownRows.map((r) => [
                    r.region,
                    r.countries,
                    r.vinAffected.toLocaleString(),
                    r.vinCompleted.toLocaleString(),
                    `${r.progress}%`,
                  ])}
                  emptyMessage="No regional details available."
                />
              )}
            </div>
          ) : null}

          {panel === 'country' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DrilldownMetric label="Countries" value={countryDrilldownRows.length} />
                <DrilldownMetric label="VINs Affected" value={fieldFixStub.totalVINs.toLocaleString()} />
                <DrilldownMetric label="VINs Completed" value={fieldFixStub.completedVINs.toLocaleString()} />
              </div>
              {loading ? (
                <div className="flex items-center justify-center rounded-xl border border-[#EAECF0] px-4 py-12 text-sm text-[#667085]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading…
                </div>
              ) : (
                <DrilldownTable
                  headers={['Country', 'VINs Affected', 'VINs Completed', 'Field Fix Progress %']}
                  rows={countryDrilldownRows.map((r) => [
                    r.country,
                    r.vinAffected.toLocaleString(),
                    r.vinCompleted.toLocaleString(),
                    `${r.progress}%`,
                  ])}
                  emptyMessage="No country details available."
                />
              )}
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
