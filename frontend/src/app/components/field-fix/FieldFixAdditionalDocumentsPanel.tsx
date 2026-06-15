import { useState, useRef, useEffect, useCallback } from "react";
import { Upload, FileText, Download, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { cn } from "../ui/utils";
import { api, type FieldFixDocument } from "../../../lib/api";

export type AdditionalDocumentKind = "qm_additional" | "region_additional";

export interface FieldFixAdditionalDocumentsPanelProps {
  fieldFixId: string;
  kind: AdditionalDocumentKind;
  /** Required when kind === "region_additional"; ignored otherwise. */
  regionId?: string | null;
  canUpload: boolean;
  canDelete: boolean;
  title?: string;
  description?: string;
  emptyText?: string;
  /** Optional callback fired after a successful upload or delete. */
  onChange?: () => void;
  className?: string;
  /** RO portal scope — backend filters unreleased / out-of-scope region docs. */
  roRegionId?: string | null;
  portalRole?: "ro" | "gd" | null;
}

const ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function formatBytes(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString();
  } catch {
    return "—";
  }
}

/**
 * Reusable panel for "additional" documents (multi-file, append-only).
 * - kind === "qm_additional"      → QM creator stage; not region-scoped.
 * - kind === "region_additional"  → CS-HQ / CS Approver per-region uploads.
 *
 * When `canUpload` is true, renders a real <input type="file" multiple> behind
 * a click-and-drop zone and uploads immediately on file selection. When
 * `canDelete` is true, each row gets a delete button. Both flags can be false
 * for read-only "cascade" views (e.g. CS-side QM cascade, RO detail).
 */
export function FieldFixAdditionalDocumentsPanel({
  fieldFixId,
  kind,
  regionId,
  canUpload,
  canDelete,
  title,
  description,
  emptyText,
  onChange,
  className,
  roRegionId = null,
  portalRole = null,
}: FieldFixAdditionalDocumentsPanelProps) {
  const [items, setItems] = useState<FieldFixDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    if (!fieldFixId) return;
    setLoading(true);
    try {
      const listOpts: {
        regionId?: string;
        rc_region_id?: string;
        portal_role?: string;
      } = {};
      if (kind === "region_additional" && regionId) listOpts.regionId = regionId;
      if (roRegionId) listOpts.rc_region_id = String(roRegionId);
      if (portalRole) listOpts.portal_role = portalRole;
      const all = await api.fieldFixes.listDocuments(
        fieldFixId,
        Object.keys(listOpts).length > 0 ? listOpts : undefined,
      );
      const ofKind = (Array.isArray(all) ? all : []).filter((d) => d.document_type === kind);
      // qm_additional → only rows with null region_id.
      // region_additional with explicit regionId → only that region.
      // region_additional with undefined regionId → all region_additional rows (multi-region read-only).
      const scoped = kind === "region_additional"
        ? regionId
          ? ofKind.filter((d) => (d.region_id || null) === regionId)
          : ofKind.filter((d) => !!d.region_id)
        : ofKind.filter((d) => !d.region_id);
      setItems(scoped);
    } catch (e) {
      console.error("[FieldFixAdditionalDocumentsPanel] load failed", e);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [fieldFixId, kind, regionId, roRegionId, portalRole]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const triggerPick = () => {
    if (!canUpload || uploading) return;
    inputRef.current?.click();
  };

  const handleFiles = useCallback(
    async (files: File[]) => {
      if (!canUpload || files.length === 0) return;
      setUploading(true);
      try {
        await api.fieldFixes.uploadAdditionalDocuments(fieldFixId, files, {
          kind,
          regionId: kind === "region_additional" ? regionId ?? null : null,
        });
        toast.success(files.length === 1 ? "Document uploaded" : `${files.length} documents uploaded`);
        await refresh();
        onChange?.();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Upload failed";
        toast.error(msg);
      } finally {
        setUploading(false);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [canUpload, fieldFixId, kind, regionId, refresh, onChange]
  );

  const onPick: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length > 0) void handleFiles(list);
  };

  const onDragOver: React.DragEventHandler<HTMLDivElement> = (e) => {
    if (!canUpload) return;
    e.preventDefault();
    setIsDragging(true);
  };

  const onDragLeave: React.DragEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const onDrop: React.DragEventHandler<HTMLDivElement> = (e) => {
    if (!canUpload) return;
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
    if (dropped.length > 0) void handleFiles(dropped);
  };

  const onDownload = async (doc: FieldFixDocument) => {
    setDownloadingId(doc.id);
    try {
      await api.fieldFixes.downloadAdditionalDocumentToFile(fieldFixId, doc.id, doc.file_name, {
        rc_region_id: roRegionId ?? undefined,
        portal_role: portalRole ?? undefined,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Download failed";
      toast.error(msg);
    } finally {
      setDownloadingId(null);
    }
  };

  const onDelete = async (doc: FieldFixDocument) => {
    if (!canDelete) return;
    if (!window.confirm(`Delete "${doc.file_name}"? This cannot be undone.`)) return;
    setDeletingId(doc.id);
    try {
      await api.fieldFixes.deleteDocument(fieldFixId, doc.id);
      toast.success("Document deleted");
      await refresh();
      onChange?.();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Delete failed";
      toast.error(msg);
    } finally {
      setDeletingId(null);
    }
  };

  const resolvedEmpty = emptyText ?? (canUpload
    ? "No documents uploaded yet."
    : "No documents available.");

  return (
    <div className={cn("space-y-3", className)}>
      {(title || description) && (
        <div className="space-y-1">
          {title && <p className="text-sm font-medium text-slate-700">{title}</p>}
          {description && <p className="text-xs text-slate-500">{description}</p>}
        </div>
      )}

      {canUpload && (
        <div
          onClick={triggerPick}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={cn(
            "flex h-20 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed text-sm transition-colors",
            uploading
              ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400"
              : isDragging
                ? "border-slate-400 bg-slate-100 text-slate-700"
                : "border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-400 hover:bg-slate-100"
          )}
          role="button"
          aria-disabled={uploading}
        >
          {uploading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Uploading…</span>
            </>
          ) : (
            <>
              <Upload className="h-5 w-5" />
              <span>Click or drag files to upload</span>
            </>
          )}
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT}
            onChange={onPick}
            className="hidden"
          />
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white">
        {loading ? null : items.length === 0 ? (
          <div className="p-4 text-sm text-slate-500">{resolvedEmpty}</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((doc) => (
              <li key={doc.id} className="flex items-center gap-3 p-3 text-sm">
                <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-700" title={doc.file_name}>
                    {doc.file_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatBytes(doc.file_size)} · {formatDate(doc.created_at)}
                    {doc.region_name ? ` · ${doc.region_name}` : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void onDownload(doc)}
                  disabled={downloadingId === doc.id}
                  className="h-8"
                >
                  {downloadingId === doc.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span className="ml-1.5 hidden sm:inline">Download</span>
                </Button>
                {canDelete && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void onDelete(doc)}
                    disabled={deletingId === doc.id}
                    className="h-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                  >
                    {deletingId === doc.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
