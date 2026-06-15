import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, Package } from 'lucide-react';
import { api } from '../../../lib/api';
import type { FieldFixPart } from '../../../lib/api';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table';
import { groupPartsIntoKitGroups } from '../field-fix/groupPartsIntoKitGroups';
import { cn } from '../ui/utils';
import { useFieldFixPartDescriptions } from '../../../hooks/useFieldFixPartDescriptions';

interface KitPartsPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fieldFixId: string | null;
  cftNumber?: string | null;
  fieldFixLabel?: string;
  fallbackPartNumbers?: string[];
}

export function KitPartsPreviewDialog({
  open,
  onOpenChange,
  fieldFixId,
  cftNumber,
  fieldFixLabel,
  fallbackPartNumbers = [],
}: KitPartsPreviewDialogProps) {
  const [parts, setParts] = useState<FieldFixPart[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const { resolveDescription } = useFieldFixPartDescriptions(cftNumber);

  useEffect(() => {
    if (!open || !fieldFixId) return;
    setLoading(true);
    setError(null);
    api.parts
      .getByFieldFix(fieldFixId)
      .then((res) => setParts(Array.isArray(res) ? res : []))
      .catch(() => setError('Unable to load parts list. Please try again.'))
      .finally(() => setLoading(false));
  }, [open, fieldFixId]);

  useEffect(() => {
    if (!open) {
      setSearch('');
      setExpandedRows(new Set());
      setParts(null);
      setError(null);
    }
  }, [open]);

  const effectiveParts = parts ?? [];
  const kitGroups = useMemo(() => groupPartsIntoKitGroups(effectiveParts), [effectiveParts]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return kitGroups;
    return kitGroups.filter(
      (g) =>
        g.kit.part_number.toLowerCase().includes(q) ||
        resolveDescription(g.kit).toLowerCase().includes(q) ||
        g.children.some(
          (c) =>
            c.part_number.toLowerCase().includes(q) ||
            resolveDescription(c).toLowerCase().includes(q),
        ),
    );
  }, [kitGroups, search, resolveDescription]);

  const toggleRow = (id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalKitParts = kitGroups.length;
  const focKitParts = kitGroups.filter((g) => g.kit.order_type === 'FOC').length;
  const billableKitParts = kitGroups.filter((g) => g.kit.order_type === 'Billable').length;

  const heading = fieldFixLabel || 'Field Fix';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[1040px] p-0 sm:max-w-[1040px]">
        <DialogHeader className="border-b border-slate-100 px-6 py-4 text-left">
          <DialogTitle className="text-base font-bold text-slate-900">
            Kit Parts List
          </DialogTitle>
          <p className="text-xs text-slate-500">{heading}</p>
        </DialogHeader>
        <div className="flex flex-col gap-4 px-6 py-4">
          {!loading && !error && parts !== null && (
            <div className="grid grid-cols-3 gap-3">
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-col">
                  <p className="text-xs font-medium text-slate-500">Total Kit Parts</p>
                  <p className="text-xl font-bold text-slate-900">{totalKitParts}</p>
                </div>
                <div className="ml-auto flex h-8 w-8 items-center justify-center rounded-full bg-red-50">
                  <Package className="h-4 w-4 text-[#D80C0C]" />
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-col">
                  <p className="text-xs font-medium text-slate-500">FOC Kit Parts</p>
                  <p className="text-xl font-bold text-slate-900">{focKitParts}</p>
                </div>
                <div className="ml-auto flex h-8 w-8 items-center justify-center rounded-full bg-red-50">
                  <Package className="h-4 w-4 text-[#D80C0C]" />
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-col">
                  <p className="text-xs font-medium text-slate-500">Billable Kit Parts</p>
                  <p className="text-xl font-bold text-slate-900">{billableKitParts}</p>
                </div>
                <div className="ml-auto flex h-8 w-8 items-center justify-center rounded-full bg-red-50">
                  <Package className="h-4 w-4 text-[#D80C0C]" />
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[240px]">
              <Input
                type="search"
                placeholder="Search by Part Number or Description"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 bg-white"
                aria-label="Search parts"
              />
            </div>
          </div>

          <div className="min-w-0 max-w-full overflow-x-auto rounded-lg border border-slate-200">
            {loading ? (
              <div className="flex items-center justify-center gap-2 bg-slate-50 py-16 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading parts…
              </div>
            ) : error ? (
              <div className="flex flex-col items-center justify-center gap-2 bg-slate-50 py-16 text-sm text-slate-500">
                <p>{error}</p>
              </div>
            ) : parts && parts.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 bg-slate-50 py-16 text-sm text-slate-500">
                <Package className="h-6 w-6 opacity-40" />
                <p>No parts recorded for this Field Fix</p>
                {fallbackPartNumbers.length > 0 && (
                  <p className="text-xs">
                    Search index lists:{' '}
                    <span className="font-mono">
                      {fallbackPartNumbers.slice(0, 5).join(', ')}
                      {fallbackPartNumbers.length > 5
                        ? ` +${fallbackPartNumbers.length - 5} more`
                        : ''}
                    </span>
                  </p>
                )}
              </div>
            ) : filteredGroups.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 bg-slate-50 py-16 text-sm text-slate-500">
                <p>No parts match your search.</p>
              </div>
            ) : (
              <Table variant="data" withScrollContainer={false}>
                <TableHeader>
                  <TableRow className="border-0 hover:bg-transparent">
                    <TableHead className="w-10" />
                    <TableHead>Kit Part No.</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="w-20">Qty</TableHead>
                    <TableHead className="w-28">Order Type</TableHead>
                    <TableHead className="w-40">Source of Supply</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredGroups.map((group) => {
                    const expanded = expandedRows.has(group.kit.id);
                    const hasChildren = group.children.length > 0;
                    return (
                      <Fragment key={group.kit.id}>
                        <TableRow
                          className={cn(
                            'cursor-pointer',
                            hasChildren ? 'bg-slate-50/50 hover:bg-slate-100' : 'hover:bg-slate-50',
                          )}
                          onClick={() => hasChildren && toggleRow(group.kit.id)}
                        >
                          <TableCell className="text-slate-500">
                            {hasChildren ? (
                              expanded ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )
                            ) : null}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold text-slate-900">
                            {group.kit.part_number}
                          </TableCell>
                          <TableCell className="text-xs text-slate-700">
                            {resolveDescription(group.kit)}
                          </TableCell>
                          <TableCell className="text-xs tabular-nums text-slate-700">
                            {group.kit.quantity_per_vin ?? 1}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={cn(
                                'rounded-[6px] border text-[11px] font-semibold',
                                group.kit.order_type === 'FOC'
                                  ? 'border-green-200 bg-green-50 text-green-700'
                                  : 'border-amber-200 bg-amber-50 text-amber-700',
                              )}
                            >
                              {group.kit.order_type || '—'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-slate-700">
                            {group.kit.source_of_supply || '—'}
                          </TableCell>
                        </TableRow>
                        {expanded &&
                          group.children.map((child) => (
                            <TableRow
                              key={child.id}
                              className="bg-white hover:bg-slate-50"
                            >
                              <TableCell />
                              <TableCell className="pl-8 font-mono text-xs text-slate-700">
                                {child.part_number}
                              </TableCell>
                              <TableCell className="text-xs text-slate-600">
                                {resolveDescription(child)}
                              </TableCell>
                              <TableCell className="text-xs tabular-nums text-slate-600">
                                {child.quantity_per_vin ?? 1}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="outline"
                                  className="rounded-[6px] border-slate-200 bg-white text-[11px] font-medium text-slate-600"
                                >
                                  {child.order_type || '—'}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs text-slate-600">
                                {child.source_of_supply || '—'}
                              </TableCell>
                            </TableRow>
                          ))}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
