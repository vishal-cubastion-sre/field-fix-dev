import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2, Truck } from 'lucide-react';
import { API_URL, api } from '../../../lib/api';
import type { DBFieldFix } from '../../../lib/api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { StandardVinTable } from '../field-fix/StandardVinTable';
import { normalizeToStandardVinRow } from '../field-fix/standardVinRow';

const PAGE_SIZE = 20;

interface VinPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fieldFixId: string | null;
  fieldFixLabel?: string;
  fallbackVins?: string[];
}

export function VinPreviewDialog({
  open,
  onOpenChange,
  fieldFixId,
  fieldFixLabel,
  fallbackVins = [],
}: VinPreviewDialogProps) {
  const [data, setData] = useState<DBFieldFix | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!open || !fieldFixId) return;
    setLoading(true);
    setError(null);
    api.fieldFixes
      .getById(fieldFixId)
      .then((res) => setData(res))
      .catch(() => setError('Unable to load VIN list. Please try again.'))
      .finally(() => setLoading(false));
  }, [open, fieldFixId]);

  useEffect(() => {
    if (!open) {
      setSearch('');
      setPage(1);
      setData(null);
      setError(null);
    }
  }, [open]);

  const rawVinRows = useMemo<Record<string, unknown>[]>(() => {
    const dbVins = Array.isArray(data?.vins) ? (data?.vins as unknown[]) : [];
    if (dbVins.length > 0) return dbVins as Record<string, unknown>[];
    // Fallback: use the vins[] string array from the search row.
    return fallbackVins
      .filter(Boolean)
      .map((vin) => ({ vin }));
  }, [data?.vins, fallbackVins]);

  const defaultCountry = data?.country_name ?? undefined;
  const standardRows = useMemo(
    () => rawVinRows.map((v) => normalizeToStandardVinRow(v, { defaultCountry })),
    [rawVinRows, defaultCountry],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    if (!q) return standardRows;
    return standardRows.filter((r) => r.vin.toUpperCase().includes(q));
  }, [standardRows, search]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE) || 1);
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  const handleExport = async () => {
    if (!fieldFixId) return;
    setExporting(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(
        `${API_URL}/api/field-fixes/${fieldFixId}/documents/vin_list/download`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const label = fieldFixLabel || data?.name || data?.wsc_code || fieldFixId;
      a.download = `VIN_List_${label}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Silent failure — leave dialog open so user can retry
    } finally {
      setExporting(false);
    }
  };

  const heading = fieldFixLabel || data?.name || data?.wsc_code || 'Field Fix';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[960px] p-0 sm:max-w-[960px]">
        <DialogHeader className="border-b border-slate-100 px-6 py-4 text-left">
          <DialogTitle className="text-base font-bold text-slate-900">
            VIN List
          </DialogTitle>
          <p className="text-xs text-slate-500">{heading}</p>
        </DialogHeader>
        <div className="flex flex-col gap-4 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[240px]">
              <Input
                type="search"
                placeholder="Search by VIN Number"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 bg-white"
                aria-label="Search by VIN number"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 gap-2 border-[#D80C0C] text-[#D80C0C] hover:bg-red-50"
              onClick={handleExport}
              disabled={exporting || !fieldFixId}
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Export
            </Button>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200">
            {loading ? (
              <div className="flex items-center justify-center gap-2 bg-slate-50 py-16 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading VIN list…
              </div>
            ) : error ? (
              <div className="flex flex-col items-center justify-center gap-2 bg-slate-50 py-16 text-sm text-slate-500">
                <p>{error}</p>
              </div>
            ) : total === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 bg-slate-50 py-16 text-sm text-slate-500">
                <Truck className="h-6 w-6 opacity-40" />
                <p>No VINs found</p>
              </div>
            ) : (
              <StandardVinTable rows={pageRows} startIndex={start} />
            )}
          </div>

          {total > 0 && (
            <div className="flex flex-col gap-3 border-t border-slate-100 pt-2 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
              <p>
                Showing{' '}
                <span className="font-semibold text-slate-900">{pageRows.length}</span> of{' '}
                <span className="font-semibold text-slate-900">{total.toLocaleString()}</span>{' '}
                VINs
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="min-w-[5rem] text-center text-xs font-semibold tabular-nums text-slate-700">
                  {safePage} of {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
