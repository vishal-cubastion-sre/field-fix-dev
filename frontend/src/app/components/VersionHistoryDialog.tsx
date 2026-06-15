import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { ScrollArea } from "./ui/scroll-area";
import { Calendar, User, FileText, X, Loader2, Eye } from "lucide-react";
import { Separator } from "./ui/separator";
import {
  api,
  type FieldFixScopeQuery,
  type FieldFixVersionListEntry,
} from "../../lib/api";
import { useTranslation } from "react-i18next";

interface VersionHistoryItem {
  id?: string;
  version: string;
  revisedBy: string;
  revisedDate: string;
  revisionRemarks: string;
  status: string;
  isOriginal?: boolean;
  hasSnapshot?: boolean;
  changedFields?: FieldFixVersionListEntry["changedFields"];
  documentChanges?: FieldFixVersionListEntry["documentChanges"];
}

interface VersionHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fieldFixName: string;
  fieldFixId?: string;
  versions: VersionHistoryItem[];
  scopeQuery?: FieldFixScopeQuery;
  onViewVersion?: (version: string) => void;
}

export function VersionHistoryDialog({
  open,
  onOpenChange,
  fieldFixName,
  fieldFixId,
  versions: versionsProp,
  scopeQuery,
  onViewVersion,
}: VersionHistoryDialogProps) {
  const { t } = useTranslation();
  const [versions, setVersions] = useState<VersionHistoryItem[]>(versionsProp);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setVersions(versionsProp);
  }, [versionsProp]);

  useEffect(() => {
    if (!open || !fieldFixId) return;

    let cancelled = false;
    setLoading(true);
    api.fieldFixes
      .getVersions(fieldFixId, scopeQuery)
      .then((list) => {
        if (cancelled) return;
        if (Array.isArray(list) && list.length > 0) {
          setVersions(list);
        }
      })
      .catch(() => {
        if (!cancelled) setVersions(versionsProp);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, fieldFixId, scopeQuery, versionsProp]);

  const formatDate = (dateString: string) => {
    if (!dateString) return "—";
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[80vh]">
        <DialogHeader>
          <div className="flex items-start justify-between">
            <div>
              <DialogTitle className="text-xl">
                {t("fieldFix.versionHistoryTitle", "Version History")}
              </DialogTitle>
              <p className="text-sm text-muted-foreground mt-1">{fieldFixName}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => onOpenChange(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("fieldFix.versionHistoryLoading", "Loading version details…")}
          </div>
        )}

        <ScrollArea className="h-[500px] pr-4">
          <div className="space-y-4 mt-4">
            {versions.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <FileText className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                <p>{t("fieldFix.versionHistoryEmpty", "No version history available")}</p>
              </div>
            ) : (
              <div className="relative">
                <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-gray-200" />

                {versions.map((version, index) => {
                  const isCurrent = index === 0;
                  const canView = version.hasSnapshot !== false && onViewVersion;

                  return (
                    <div
                      key={version.id ?? `${version.version}-${index}`}
                      className="relative pl-12 pb-8 last:pb-0"
                    >
                      <div
                        className={`absolute left-3 top-1 h-5 w-5 rounded-full border-2 ${
                          isCurrent
                            ? "bg-primary border-primary"
                            : "bg-white border-gray-300"
                        }`}
                      >
                        {isCurrent && (
                          <div className="absolute inset-0 rounded-full bg-primary animate-ping opacity-20" />
                        )}
                      </div>

                      <div
                        className={`rounded-lg border p-4 ${
                          isCurrent
                            ? "bg-blue-50 border-blue-200"
                            : "bg-white border-gray-200"
                        }`}
                      >
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold text-lg">
                              {t("fieldFix.versionLabel", "Version {{v}}", { v: version.version })}
                            </h3>
                            {isCurrent && (
                              <Badge variant="default" className="text-xs">
                                {t("fieldFix.versionCurrent", "Current")}
                              </Badge>
                            )}
                            {version.isOriginal && (
                              <Badge variant="outline" className="text-xs">
                                {t("fieldFix.versionOriginal", "Original")}
                              </Badge>
                            )}
                          </div>
                          <Badge variant="outline" className="capitalize">
                            {version.status.replace(/_/g, " ")}
                          </Badge>
                        </div>

                        <div className="space-y-2 text-sm">
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <User className="h-4 w-4" />
                            <span>
                              {version.isOriginal
                                ? t("fieldFix.versionCreatedBy", "Created by")
                                : t("fieldFix.versionRevisedBy", "Revised by")}{" "}
                              <span className="font-medium text-foreground">
                                {version.revisedBy || "System"}
                              </span>
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Calendar className="h-4 w-4" />
                            <span>{formatDate(version.revisedDate)}</span>
                          </div>

                          {version.revisionRemarks && (
                            <>
                              <Separator className="my-2" />
                              <div>
                                <p className="text-xs font-medium text-muted-foreground mb-1">
                                  {t("fieldFix.versionRemarks", "Remarks:")}
                                </p>
                                <p className="text-sm text-foreground">{version.revisionRemarks}</p>
                              </div>
                            </>
                          )}

                          {(version.changedFields?.length ?? 0) > 0 && (
                            <>
                              <Separator className="my-2" />
                              <div>
                                <p className="text-xs font-medium text-muted-foreground mb-1">
                                  {t("fieldFix.versionChangedFields", "Fields changed")}
                                </p>
                                <ul className="text-xs space-y-1 max-h-32 overflow-y-auto">
                                  {version.changedFields?.slice(0, 8).map((c) => (
                                    <li key={c.field}>
                                      <span className="font-medium">{c.label}</span>
                                      {": "}
                                      <span className="text-muted-foreground">{c.before}</span>
                                      {" → "}
                                      <span>{c.after}</span>
                                    </li>
                                  ))}
                                  {(version.changedFields?.length ?? 0) > 8 && (
                                    <li className="text-muted-foreground italic">
                                      {t("fieldFix.versionMoreChanges", "+{{n}} more", {
                                        n: (version.changedFields?.length ?? 0) - 8,
                                      })}
                                    </li>
                                  )}
                                </ul>
                              </div>
                            </>
                          )}

                          {(version.documentChanges?.length ?? 0) > 0 && (
                            <div>
                              <p className="text-xs font-medium text-muted-foreground mb-1">
                                {t("fieldFix.versionDocumentsModified", "Documents modified")}
                              </p>
                              <ul className="text-xs space-y-1">
                                {version.documentChanges?.map((d) => (
                                  <li key={d.documentId} className="flex items-center gap-1.5">
                                    <Badge variant="outline" className="text-[10px] px-1 py-0">
                                      {d.action}
                                    </Badge>
                                    <span>{d.name}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>

                        {canView && (
                          <div className="mt-3 pt-3 border-t">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 text-xs"
                              onClick={() => onViewVersion(version.version)}
                            >
                              <Eye className="h-3 w-3 mr-1" />
                              {t("fieldFix.versionViewThis", "View this version")}
                            </Button>
                          </div>
                        )}

                        {onViewVersion && version.hasSnapshot === false && !version.isOriginal && (
                          <p className="mt-2 text-xs text-muted-foreground italic">
                            {t(
                              "fieldFix.versionSnapshotUnavailable",
                              "Snapshot not available for this version yet.",
                            )}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
