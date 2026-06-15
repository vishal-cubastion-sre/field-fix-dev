import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Label } from '../ui/label';
import { cn } from '../ui/utils';
import type { DocumentSharePickItem } from '../../../lib/api';

export interface ReleaseDocumentsPickDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  regionLabel?: string | null;
  loading?: boolean;
  submitting?: boolean;
  items: DocumentSharePickItem[];
  initialSelectedIds?: string[];
  confirmLabel?: string;
  onConfirm: (selectedIds: string[]) => void | Promise<void>;
}

export function ReleaseDocumentsPickDialog({
  open,
  onOpenChange,
  title,
  description,
  regionLabel,
  loading = false,
  submitting = false,
  items,
  initialSelectedIds = [],
  confirmLabel = 'Confirm',
  onConfirm,
}: ReleaseDocumentsPickDialogProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    const next = new Set(
      (initialSelectedIds.length > 0
        ? initialSelectedIds
        : items.filter((i) => i.selected).map((i) => i.id)
      ).map(String),
    );
    setSelected(next);
  }, [open, initialSelectedIds, items]);

  const grouped = useMemo(() => {
    const qm = items.filter((i) => i.source === 'QM');
    const cs = items.filter((i) => i.source === 'CS');
    const rc = items.filter((i) => i.source === 'RC');
    return { qm, cs, rc };
  }, [items]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderGroup = (label: string, rows: DocumentSharePickItem[]) => {
    if (rows.length === 0) return null;
    return (
      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667085]">{label}</p>
        <ul className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-40 overflow-y-auto">
          {rows.map((item) => {
            const checked = selected.has(item.id);
            return (
              <li key={item.id}>
                <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-slate-50">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggle(item.id)}
                    className="mt-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-800">{item.label}</span>
                    <span className="block truncate text-xs text-slate-500">{item.file_name}</span>
                    {item.region_name ? (
                      <span className="block text-[10px] text-slate-400">{item.region_name}</span>
                    ) : null}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
          {regionLabel ? (
            <p className="text-sm font-medium text-[#344054]">
              Region: <span className="text-[#101828]">{regionLabel}</span>
            </p>
          ) : null}
        </DialogHeader>

        <div className={cn('space-y-4 py-2', loading && 'opacity-60 pointer-events-none')}>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500 py-6 justify-center">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading documents…
            </div>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-600 py-4">No documents available to share.</p>
          ) : (
            <>
              {renderGroup('From QM', grouped.qm)}
              {renderGroup('CS regional', grouped.cs)}
              {renderGroup('RC uploads', grouped.rc)}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            onClick={() => void onConfirm([...selected])}
            disabled={submitting || loading || selected.size === 0}
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
