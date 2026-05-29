import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../../app/components/ui/dialog";
import { Button } from "../../../app/components/ui/button";
import { Badge } from "../../../app/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../../app/components/ui/table";
import { X } from "lucide-react";
import { cn } from "../../../app/components/ui/utils";
import {
    getKitPartDisplayDescription,
    getKitPartDisplayJapanese,
    type MaterialDescriptionLike,
} from "../utils/kitPartDisplay";

export interface KitPartPreviewChildPart {
    id: string;
    partNumber: string;
    description: string;
    quantity: number;
}

export interface KitPartPreviewModel {
    id: string;
    orderType: "FOC" | "Billable" | string;
    kitPartNumber: string;
    descriptionEN: string;
    descriptionJAP: string;
    sourceOfSupply: string;
    noOfUnits: number;
    childParts: KitPartPreviewChildPart[];
}

type KitPartPreviewDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    part: (KitPartPreviewModel & Record<string, unknown>) | null;
    /** Resolve description from material master when JSON omits text but has materialDescriptionId */
    materialDescriptions?: MaterialDescriptionLike[];
};

export function KitPartPreviewDialog({ open, onOpenChange, part, materialDescriptions }: KitPartPreviewDialogProps) {
    const p = part;
    const descEn = p ? getKitPartDisplayDescription(p as Record<string, unknown>, materialDescriptions) : "—";
    const descJa = p ? getKitPartDisplayJapanese(p as Record<string, unknown>, materialDescriptions) : "";
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 p-0 shadow-xl sm:max-w-2xl">
                <DialogHeader className="flex flex-row items-start justify-between gap-4 border-b border-slate-100 px-6 py-4 text-left">
                    <div>
                        <DialogTitle className="text-lg font-bold tracking-tight text-[#364153]">Kit Part Preview</DialogTitle>
                        {p?.kitPartNumber ? (
                            <p className="mt-1 font-mono text-sm font-semibold text-[#D80C0C]">{p.kitPartNumber}</p>
                        ) : null}
                    </div>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 rounded-full text-slate-400 hover:bg-slate-100"
                        onClick={() => onOpenChange(false)}
                        aria-label="Close"
                    >
                        <X className="h-5 w-5" />
                    </Button>
                </DialogHeader>
                {p ? (
                    <div className="space-y-6 px-6 pb-6 pt-2">
                        <div>
                            <p className="text-sm font-semibold text-slate-800">{descEn}</p>
                            {descJa ? (
                                <p className="mt-1 text-xs font-medium text-slate-500">{descJa}</p>
                            ) : null}
                        </div>
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                            <div>
                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">No. FF Units</span>
                                <p className="mt-0.5 text-sm font-semibold text-slate-800">{p.noOfUnits}</p>
                            </div>
                            <div>
                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Order Type</span>
                                <div className="mt-0.5">
                                    <Badge
                                        variant="outline"
                                        className={cn(
                                            "text-[10px] font-bold",
                                            String(p.orderType).toLowerCase() === "billable"
                                                ? "border-blue-200 bg-blue-50 text-blue-800"
                                                : "border-emerald-200 bg-emerald-50 text-emerald-800"
                                        )}
                                    >
                                        {p.orderType}
                                    </Badge>
                                </div>
                            </div>
                            <div>
                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Source</span>
                                <p className="mt-0.5 text-sm font-semibold text-slate-800">{p.sourceOfSupply || "—"}</p>
                            </div>
                            <div>
                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">No. of Parts</span>
                                <p className="mt-0.5 text-sm font-semibold text-slate-800">{p.childParts?.length ?? 0}</p>
                            </div>
                        </div>
                        {p.childParts && p.childParts.length > 0 ? (
                            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                                <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Child parts</p>
                                <Table>
                                    <TableHeader>
                                        <TableRow className="hover:bg-transparent">
                                            <TableHead className="text-xs font-semibold text-slate-600">Part Number</TableHead>
                                            <TableHead className="text-xs font-semibold text-slate-600">Description</TableHead>
                                            <TableHead className="w-20 text-center text-xs font-semibold text-slate-600">Units</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {p.childParts.map((cp) => (
                                            <TableRow key={cp.id} className="hover:bg-white/80">
                                                <TableCell className="font-mono text-sm font-medium text-slate-800">
                                                    {cp.partNumber || "—"}
                                                </TableCell>
                                                <TableCell className="text-sm text-slate-600">{cp.description || "—"}</TableCell>
                                                <TableCell className="text-center text-sm font-semibold text-slate-800">
                                                    {cp.quantity ?? "—"}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        ) : (
                            <p className="text-sm text-slate-500">No child parts listed for this kit.</p>
                        )}
                    </div>
                ) : null}
            </DialogContent>
        </Dialog>
    );
}
