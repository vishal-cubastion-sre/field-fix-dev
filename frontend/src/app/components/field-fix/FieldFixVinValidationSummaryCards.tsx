import { useTranslation } from "react-i18next";
import type { VinValidationSummary } from "../../lib/vinValidationSummary";

export function FieldFixVinValidationSummaryCards({
  summary,
}: {
  summary: VinValidationSummary;
}) {
  const { t } = useTranslation();

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-medium text-slate-500">{t("fieldFix.totalVinsUploaded")}</p>
        <p className="mt-2 text-[28px] font-bold leading-none text-slate-900">
          {summary.totalEntries.toLocaleString()}
        </p>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-medium text-slate-500">{t("fieldFix.valid")}</p>
        <p className="mt-2 text-[28px] font-bold leading-none text-green-600">
          {summary.validFormatCount.toLocaleString()}
        </p>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-medium text-slate-500">{t("fieldFix.invalidVins")}</p>
        <p className="mt-2 text-[28px] font-bold leading-none text-[#D80C0C]">
          {summary.invalidFormatCount.toLocaleString()}
        </p>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-medium text-slate-500">{t("fieldFix.duplicateVins")}</p>
        <p className="mt-2 text-[28px] font-bold leading-none text-amber-500">
          {summary.duplicatesMerged.toLocaleString()}
        </p>
      </div>
    </div>
  );
}
