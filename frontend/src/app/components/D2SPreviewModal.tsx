import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Badge } from './ui/badge';
import { CheckCircle2, Loader2, X, ChevronRight, FileSpreadsheet, Database } from 'lucide-react';
import { cn } from './ui/utils';
import { api } from '../../lib/api';

interface BomDataRow {
  kit_header_part_no: string;
  plant: string;
  valid_from: string;
  child_part_number: string;
  child_part_quantity: number;
  bom_usage: string;
  psa: string;
}

interface MaterialMasterDataRow {
  material_number: string;
  dist_channel: string;
  material_description_en: string;
  material_description_ja: string;
  country_of_origin: string;
  seihin_code: string;
  hanbai_code: string;
  hinmoku_code: string;
  yuken_code: string;
}

interface D2SPreviewData {
  cft_number: string;
  bom_data: BomDataRow[];
  material_master_data: MaterialMasterDataRow[];
}

interface D2SPreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cftNumber: string;
  onSyncComplete?: () => void;
}

export function D2SPreviewModal({ open, onOpenChange, cftNumber, onSyncComplete }: D2SPreviewModalProps) {
  const [previewData, setPreviewData] = useState<D2SPreviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncSuccess, setSyncSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (open && cftNumber) {
      loadPreviewData();
    }
  }, [open, cftNumber]);

  const loadPreviewData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.masterCft.getD2sPreview(cftNumber);
      setPreviewData(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load preview data');
      console.error('Failed to load D2S preview:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSyncToD2s = async () => {
    setSyncing(true);
    setError(null);
    try {
      const result = await api.masterCft.syncToD2s(cftNumber);
      if (result.success) {
        setSyncSuccess(true);
        setTimeout(() => {
          onSyncComplete?.();
          onOpenChange(false);
          setSyncSuccess(false);
        }, 2000);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to sync with D2S');
      console.error('Failed to sync to D2S:', err);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(1120px,calc(100vw-2rem))] max-w-[min(1120px,calc(100vw-2rem))] max-h-[92vh] p-0 overflow-hidden rounded-2xl border border-slate-200 shadow-2xl sm:max-w-[min(1120px,calc(100vw-2rem))]">
        <DialogHeader className="flex flex-row items-center justify-between border-b border-slate-100 bg-white px-8 py-6">
          <div className="flex items-center gap-4">
            <DialogTitle className="text-xl font-medium text-slate-900">
              D2S Sync Preview
            </DialogTitle>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D80C0C]/20 bg-[#D80C0C]/10 px-3 py-1 font-mono text-sm font-medium text-[#D80C0C]">
              CFT Number: {cftNumber}
            </span>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onOpenChange(false)}
            className="h-10 w-10 rounded-full hover:bg-slate-100 text-slate-500"
          >
            <X className="h-5 w-5" />
          </Button>
        </DialogHeader>

        <div className="px-8 py-6 space-y-6 max-h-[68vh] overflow-y-auto bg-white">
          {loading ? null : error ? (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="bg-red-50 border border-red-200 rounded-xl p-6 max-w-md">
                <p className="text-sm font-medium text-red-700">{error}</p>
              </div>
            </div>
          ) : previewData ? (
            <>
              {/* BOM Data (Figma: Kit Part No., Plant, Valid From, Child Part No., Quantity, BOM Usage, PSA) */}
              <div className="space-y-3">
                <h3 className="text-sm font-medium text-slate-800">
                  BOM Data ({previewData.bom_data.length} Record{previewData.bom_data.length !== 1 ? 's' : ''})
                </h3>
                <div className="bg-white rounded-xl border border-[#E7E7E7] overflow-hidden">
                  <div className="overflow-x-auto">
                    <Table variant="data">
                      <TableHeader>
                        <TableRow className="border-0 hover:bg-transparent">
                          <TableHead className="text-xs font-medium">Kit Part No.</TableHead>
                          <TableHead className="text-xs font-medium">Plant</TableHead>
                          <TableHead className="text-xs font-medium">Valid From</TableHead>
                          <TableHead className="text-xs font-medium">Child Part No.</TableHead>
                          <TableHead className="text-center text-xs font-medium">Quantity</TableHead>
                          <TableHead className="text-center text-xs font-medium">BOM Usage</TableHead>
                          <TableHead className="text-xs font-medium">PSA</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {previewData.bom_data.map((row, idx) => (
                          <TableRow key={idx} className="h-11">
                            <TableCell className="font-mono text-xs font-semibold text-[#D80C0C]">{row.kit_header_part_no}</TableCell>
                            <TableCell className="font-mono text-xs font-medium text-[#364153]">{row.plant}</TableCell>
                            <TableCell className="font-mono text-xs font-medium text-[#364153]">{row.valid_from}</TableCell>
                            <TableCell className="font-mono text-xs font-medium text-[#364153]">{row.child_part_number}</TableCell>
                            <TableCell className="text-center font-mono text-xs font-semibold text-[#364153]">{row.child_part_quantity}</TableCell>
                            <TableCell className="text-center font-mono text-xs font-medium text-[#364153]">{row.bom_usage}</TableCell>
                            <TableCell className="font-mono text-xs font-medium text-[#364153]">{row.psa}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </div>

              {/* Material Master Data (Figma: Material Number, Dist. Channel, Description (EN), Description (Ja), Origin, Seihin, Hanbai, Hinmoku, Yuken) */}
              <div className="space-y-3">
                <h3 className="text-sm font-medium text-slate-800">
                  Material Master Data ({previewData.material_master_data.length} Record{previewData.material_master_data.length !== 1 ? 's' : ''})
                </h3>
                <div className="bg-white rounded-xl border border-[#E7E7E7] overflow-hidden">
                  <div className="overflow-x-auto">
                    <Table variant="data">
                      <TableHeader>
                        <TableRow className="border-0 hover:bg-transparent">
                          <TableHead className="text-xs font-medium">Material Number</TableHead>
                          <TableHead className="text-center text-xs font-medium">Dist. Channel</TableHead>
                          <TableHead className="text-xs font-medium">Description (EN)</TableHead>
                          <TableHead className="text-xs font-medium">Description (Ja)</TableHead>
                          <TableHead className="text-center text-xs font-medium">Origin</TableHead>
                          <TableHead className="text-center text-xs font-medium">Seihin</TableHead>
                          <TableHead className="text-center text-xs font-medium">Hanbai</TableHead>
                          <TableHead className="text-center text-xs font-medium">Hinmoku</TableHead>
                          <TableHead className="text-center text-xs font-medium">Yuken</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {previewData.material_master_data.map((row, idx) => (
                          <TableRow key={idx} className="h-11">
                            <TableCell className="font-mono text-xs font-semibold text-[#D80C0C]">{row.material_number}</TableCell>
                            <TableCell className="text-center font-mono text-xs font-medium text-[#364153]">{row.dist_channel}</TableCell>
                            <TableCell className="text-xs font-medium text-[#364153]">{row.material_description_en}</TableCell>
                            <TableCell className="text-xs font-medium text-[#364153]">{row.material_description_ja}</TableCell>
                            <TableCell className="text-center">
                              <span className="inline-flex min-w-[2.5rem] items-center justify-center rounded bg-[#F5F6F8] px-2 py-0.5 text-xs font-semibold text-[#364153]">
                                {row.country_of_origin || "—"}
                              </span>
                            </TableCell>
                            <TableCell className="text-center font-mono text-xs font-medium text-[#364153]">{row.seihin_code || "—"}</TableCell>
                            <TableCell className="text-center font-mono text-xs font-medium text-[#364153]">{row.hanbai_code || "—"}</TableCell>
                            <TableCell className="text-center font-mono text-xs font-medium text-[#364153]">{row.hinmoku_code || "—"}</TableCell>
                            <TableCell className="text-center font-mono text-xs font-medium text-[#364153]">{row.yuken_code || "—"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-white px-8 py-6">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={syncing}
            className="h-11 rounded-lg px-7"
          >
            Cancel
          </Button>
          <Button
            variant="outline"
            onClick={handleSyncToD2s}
            disabled={syncing || !previewData || syncSuccess}
            className={cn(
              'h-11 gap-2 rounded-lg px-7 transition-all',
              syncSuccess &&
                '!border-green-600 !text-green-600 hover:!border-green-600 hover:bg-green-50 hover:!text-green-600',
            )}
          >
            {syncing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Syncing to D2S...
              </>
            ) : syncSuccess ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Synced Successfully!
              </>
            ) : (
              <>
                Upload to D2S
                <ChevronRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
