import { useCallback, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { Badge } from "../ui/badge";
import { Download, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type FieldFixScopeQuery,
  type FieldFixVersionDiffResponse,
  type FieldFixVersionSnapshotDocument,
  type FieldFixVersionSnapshotResponse,
} from "../../../lib/api";
import { useTranslation } from "react-i18next";

const DOC_TYPE_LABELS: Record<string, string> = {
  cover_letter: "Cover letter",
  work_order: "Work order",
  vin_list: "VIN list",
};

function formatSnapshotDocumentLabel(doc: FieldFixVersionSnapshotDocument): string {
  const typeLabel = DOC_TYPE_LABELS[String(doc.document_type || "")] || doc.document_type || "Document";
  const name = doc.file_name?.trim();
  const region = doc.region_name?.trim();
  const versionSuffix = doc.version != null && doc.version > 0 ? ` v${doc.version}` : "";
  if (name) {
    return region ? `${name} (${region})` : name;
  }
  return region ? `${typeLabel} — ${region}${versionSuffix}` : `${typeLabel}${versionSuffix}`;
}

interface FieldFixVersionViewerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fieldFixId: string;
  fieldFixName: string;
  versionLabel: string | null;
  scopeQuery?: FieldFixScopeQuery;
}

export function FieldFixVersionViewerDialog({
  open,
  onOpenChange,
  fieldFixId,
  fieldFixName,
  versionLabel,
  scopeQuery,
}: FieldFixVersionViewerDialogProps) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [snapshot, setSnapshot] = useState<FieldFixVersionSnapshotResponse | null>(null);
  const [diff, setDiff] = useState<FieldFixVersionDiffResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  const handleDownloadDocument = useCallback(
    async (doc: FieldFixVersionSnapshotDocument) => {
      if (!doc.id) return;
      setDownloadingDocId(doc.id);
      try {
        await api.fieldFixes.downloadAdditionalDocumentToFile(
          fieldFixId,
          doc.id,
          String(doc.file_name ?? doc.document_type ?? "document"),
          {
            rc_region_id: scopeQuery?.rc_region_id ?? null,
            portal_role: scopeQuery?.portal_role ?? null,
          }
        );
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : t("fieldFix.versionDocumentDownloadFailed", "Could not download this document");
        toast.error(message);
      } finally {
        setDownloadingDocId(null);
      }
    },
    [fieldFixId, scopeQuery, t]
  );

  useEffect(() => {
    if (!open || !fieldFixId || !versionLabel) {
      setSnapshot(null);
      setDiff(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      api.fieldFixes.getVersionSnapshot(fieldFixId, versionLabel, scopeQuery),
      api.fieldFixes.getVersionDiff(fieldFixId, versionLabel, scopeQuery),
    ])
      .then(([snap, diffRes]) => {
        if (cancelled) return;
        setSnapshot(snap);
        setDiff(diffRes);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err?.message || t("fieldFix.versionViewLoadError", "Unable to load this version."));
        setSnapshot(null);
        setDiff(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, fieldFixId, versionLabel, scopeQuery, t]);

  const ff = snapshot?.snapshot?.fieldFix ?? {};

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh]">
        <DialogHeader>
          <div className="flex items-start justify-between gap-4">
            <div>
              <DialogTitle>
                {t("fieldFix.versionViewTitle", "Version {{version}}", { version: versionLabel ?? "" })}
              </DialogTitle>
              <p className="text-sm text-muted-foreground mt-1">{fieldFixName}</p>
              {snapshot?.derived && (
                <Badge variant="outline" className="mt-2 text-xs">
                  {t("fieldFix.versionDerivedBadge", "Derived snapshot")}
                </Badge>
              )}
            </div>
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => onOpenChange(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin mr-2" />
            {t("common.loading", "Loading…")}
          </div>
        ) : error ? (
          <p className="text-sm text-destructive py-8 text-center">{error}</p>
        ) : (
          <ScrollArea className="h-[60vh] pr-4">
            <div className="space-y-6">
              {(diff?.changedFields?.length ?? 0) > 0 && (
                <section>
                  <h3 className="text-sm font-semibold mb-2">
                    {t("fieldFix.versionChangedFields", "Fields changed")}
                    {diff?.previousVersion
                      ? ` (${t("fieldFix.versionVsPrevious", "vs {{prev}}", { prev: diff.previousVersion })})`
                      : null}
                  </h3>
                  <ul className="space-y-2 text-sm border rounded-md p-3 bg-muted/30">
                    {diff?.changedFields?.map((c) => (
                      <li key={c.field}>
                        <span className="font-medium">{c.label}</span>
                        <div className="text-muted-foreground text-xs mt-0.5">
                          <span className="line-through mr-2">{c.before}</span>
                          <span className="text-foreground">{c.after}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {(diff?.documentChanges?.length ?? 0) > 0 && (
                <section>
                  <h3 className="text-sm font-semibold mb-2">
                    {t("fieldFix.versionDocumentsModified", "Documents modified")}
                  </h3>
                  <ul className="space-y-1 text-sm border rounded-md p-3">
                    {diff?.documentChanges?.map((d) => (
                      <li key={d.documentId} className="flex items-center gap-2">
                        <Badge variant="secondary" className="text-xs shrink-0">
                          {d.action}
                        </Badge>
                        <span>{d.name}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section>
                <h3 className="text-sm font-semibold mb-2">
                  {t("fieldFix.versionSnapshotOverview", "Snapshot overview")}
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  {[
                    ["name", t("fieldFix.campaignName", "Campaign name")],
                    ["wsc_code", "WSC code"],
                    ["cft_number", "CFT number"],
                    ["campaign_type", t("fieldFix.campaignType", "Campaign type")],
                    ["severity", t("fieldFix.severity", "Severity")],
                    ["work_summary", t("fieldFix.workSummary", "Work summary")],
                    ["description_of_failure", t("fieldFix.failureDescription", "Description of failure")],
                    ["region_name", t("fieldFix.region", "Region")],
                    ["total_vins", t("fieldFix.totalVins", "Total VINs")],
                    ["status", t("fieldFix.status", "Status")],
                  ].map(([key, label]) => {
                    const val = ff[key as string];
                    if (val == null || val === "") return null;
                    return (
                      <div key={key} className="border rounded p-2">
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="font-medium break-words">{String(val)}</dd>
                      </div>
                    );
                  })}
                </dl>
              </section>

              {(snapshot?.snapshot?.procedures?.length ?? 0) > 0 && (
                <section>
                  <h3 className="text-sm font-semibold mb-2">{t("fieldFix.procedures", "Procedures")}</h3>
                  <p className="text-sm text-muted-foreground">
                    {t("fieldFix.versionProcedureCount", "{{count}} procedure(s)", {
                      count: snapshot?.snapshot?.procedures?.length ?? 0,
                    })}
                  </p>
                </section>
              )}

              {(snapshot?.snapshot?.parts?.length ?? 0) > 0 && (
                <section>
                  <h3 className="text-sm font-semibold mb-2">{t("fieldFix.parts", "Parts")}</h3>
                  <p className="text-sm text-muted-foreground">
                    {t("fieldFix.versionPartCount", "{{count}} part(s)", {
                      count: snapshot?.snapshot?.parts?.length ?? 0,
                    })}
                  </p>
                </section>
              )}

              {(snapshot?.snapshot?.vins?.length ?? 0) > 0 && (
                <section>
                  <h3 className="text-sm font-semibold mb-2">{t("fieldFix.vins", "VINs")}</h3>
                  <p className="text-sm text-muted-foreground">
                    {t("fieldFix.versionVinCount", "{{count}} VIN(s)", {
                      count: snapshot?.snapshot?.vins?.length ?? 0,
                    })}
                  </p>
                </section>
              )}

              {(snapshot?.snapshot?.documents?.length ?? 0) > 0 && (
                <section>
                  <h3 className="text-sm font-semibold mb-2">{t("fieldFix.documents", "Documents")}</h3>
                  <ul className="text-sm space-y-2">
                    {snapshot?.snapshot?.documents?.map((doc, idx) => {
                      const docKey = doc.id ?? `${doc.document_type}-${doc.region_id ?? "ff"}-${idx}`;
                      const canDownload = Boolean(doc.id);
                      const isDownloading = downloadingDocId === doc.id;
                      return (
                        <li
                          key={docKey}
                          className="flex items-center justify-between gap-3 border rounded-md px-3 py-2 bg-muted/20"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">{formatSnapshotDocumentLabel(doc)}</p>
                            {doc.document_type && (
                              <p className="text-xs text-muted-foreground capitalize">
                                {DOC_TYPE_LABELS[String(doc.document_type)] || doc.document_type}
                                {doc.version != null && doc.version > 0 ? ` · v${doc.version}` : ""}
                              </p>
                            )}
                          </div>
                          {canDownload ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="shrink-0 h-8"
                              disabled={isDownloading}
                              onClick={() => void handleDownloadDocument(doc)}
                            >
                              {isDownloading ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5 mr-1" />
                              )}
                              {t("fieldFix.versionDownloadDocument", "Download")}
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground italic shrink-0">
                              {t("fieldFix.versionDocumentUnavailable", "Document no longer available")}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>
          </ScrollArea>
        )}
      </DialogContent>
    </Dialog>
  );
}
