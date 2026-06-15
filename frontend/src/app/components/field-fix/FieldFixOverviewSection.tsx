import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FieldFix } from "../../App";
import type { ApprovalHistoryEntry } from "../../../lib/api";
import { Badge } from "../ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import type { WorkProcedure } from "./WorkProceduresTable";
import { ApprovalRemarksList } from "./ApprovalRemarksList";

function splitChipValues(raw: string | undefined | null): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 border-b border-slate-100 py-2 last:border-b-0 sm:grid-cols-[minmax(7.5rem,10rem)_minmax(0,1fr)] sm:items-baseline sm:gap-x-4">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="min-w-0 text-sm font-medium text-slate-900 flex flex-wrap gap-1.5">
        {children}
      </dd>
    </div>
  );
}

export interface FieldFixOverviewSectionProps {
  fieldFix: FieldFix;
  procedureCount: number;
  /** Used only for “Description of Failure” heuristic when no dedicated API field exists */
  procedures?: WorkProcedure[];
  /** Approval-history rows fetched alongside the field fix; drives the combined Remarks list. */
  approvalHistory?: ApprovalHistoryEntry[];
}

export function FieldFixOverviewSection({
  fieldFix,
  procedureCount,
  procedures = [],
  approvalHistory = [],
}: FieldFixOverviewSectionProps) {
  const { t } = useTranslation();
  const em = t("fieldFix.overviewEmDash");
  const wscParts = splitChipValues(fieldFix.wscCode);
  const regionParts = splitChipValues(fieldFix.regionCenter);
  const segmentDisplay = fieldFix.regionCode?.trim() || em;
  /** work_description = "Description of Failure" from create form; fallback to first procedure step text */
  const failureDescription =
    fieldFix.workDescription?.trim() ||
    procedures.map((p) => p.description?.trim()).find(Boolean) ||
    "—";

  const severityNode =
    fieldFix.severity === "High" ? (
      <Badge className="border-0 bg-red-50 text-red-600 hover:bg-red-50">{fieldFix.severity}</Badge>
    ) : (
      <span>{fieldFix.severity}</span>
    );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
          <CardHeader className="border-b border-slate-100 bg-slate-50/50 py-2.5 px-4">
            <CardTitle className="text-sm font-bold text-slate-900">{t("fieldFix.overviewGeneralInfo")}</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-2 pt-1">
            <dl>
              <DetailRow label={t("fieldFix.overviewAccountingOrder")}>
                {fieldFix.mftbcAccountingOrder || em}
              </DetailRow>
              <DetailRow label={t("fieldFix.overviewWscCodes")}>
                {wscParts.length > 0 ? (
                  wscParts.map((code) => (
                    <Badge
                      key={code}
                      variant="secondary"
                      className="rounded-md border-0 bg-slate-100 font-normal text-slate-700"
                    >
                      {code}
                    </Badge>
                  ))
                ) : (
                  em
                )}
              </DetailRow>
              <DetailRow label={t("fieldFix.overviewRegion")}>
                {regionParts.length > 0 ? (
                  regionParts.map((r) => (
                    <span
                      key={r}
                      className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700"
                    >
                      {r}
                    </span>
                  ))
                ) : fieldFix.regionCenter ? (
                  <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700">
                    {fieldFix.regionCenter}
                  </span>
                ) : (
                  em
                )}
              </DetailRow>
              <DetailRow label={t("fieldFix.overviewSegmentCode")}>{segmentDisplay}</DetailRow>
              <DetailRow label={t("fieldFix.labelSeverity")}>{severityNode}</DetailRow>
            </dl>
          </CardContent>
        </Card>

        <Card className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
          <CardHeader className="border-b border-slate-100 bg-slate-50/50 py-2.5 px-4">
            <CardTitle className="text-sm font-bold text-slate-900">{t("fieldFix.overviewTechnicalInfo")}</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-2 pt-1">
            <dl>
              <DetailRow label={t("fieldFix.labelCftNumber")}>{fieldFix.cftNumber || em}</DetailRow>
              <DetailRow label={t("fieldFix.labelCftTeam")}>{fieldFix.cftType || em}</DetailRow>
              <DetailRow label={t("fieldFix.labelManufacturerKey")}>{fieldFix.manufacturerKey || em}</DetailRow>
              <DetailRow label={t("fieldFix.overviewSubAggregate")}>{fieldFix.subAggregate || em}</DetailRow>
              <DetailRow label={t("fieldFix.labelAggregate")}>{fieldFix.aggregate || em}</DetailRow>
              <DetailRow label={t("fieldFix.overviewWorkingSteps")}>{procedureCount}</DetailRow>
              <DetailRow label={t("fieldFix.labelLaborHours")}>{fieldFix.laborHours}</DetailRow>
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 py-2.5 px-4">
          <CardTitle className="text-sm font-bold text-slate-900">{t("fieldFix.overviewDescriptionsRemarks")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-4">
          <div>
            <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{t("fieldFix.workSummaryLabel")}</h4>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {fieldFix.workSummary || em}
            </p>
          </div>
          <div>
            <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t("fieldFix.overviewDescriptionOfFailure")}
            </h4>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{failureDescription}</p>
          </div>
          <div>
            <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{t("fieldFix.overviewRemarks")}</h4>
            <ApprovalRemarksList approvalHistory={approvalHistory} emptyLabel={em} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
