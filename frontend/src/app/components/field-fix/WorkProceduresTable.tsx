import { Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";

export interface WorkProcedure {
    id: string;
    description: string;
    laborTime: number;
    /** Legacy single value; API persists comma-separated multi-select in one column */
    partNumber?: string;
    /** Preferred: kit + standalone part numbers (not individual child lines) */
    partNumbers?: string[];
}

interface WorkProceduresTableProps {
    procedures: WorkProcedure[];
    onProceduresChange: (procedures: WorkProcedure[]) => void;
    disabled?: boolean;
}

export function WorkProceduresTable({ procedures, onProceduresChange, disabled }: WorkProceduresTableProps) {
    function addProcedure() {
        onProceduresChange([
            ...procedures,
            {
                id: String(Date.now()),
                description: "",
                laborTime: 0,
            },
        ]);
    }

    function removeProcedure(id: string) {
        onProceduresChange(procedures.filter((p) => p.id !== id));
    }

    function updateProcedure(id: string, field: keyof WorkProcedure, value: any) {
        onProceduresChange(
            procedures.map((p) => (p.id === id ? { ...p, [field]: value } : p))
        );
    }

    if (disabled) return null;

    return (
        <div className="space-y-4">
            <div className="flex justify-between items-center mb-2">
                <h3 className="text-sm font-medium text-neutral-700">{t("fieldFix.workProcTableHeading")}</h3>
            </div>
            <div className="space-y-3">
                {procedures.map((proc, index) => (
                    <div key={proc.id} className="group relative p-4 bg-white border border-neutral-200 rounded-xl transition-all hover:border-primary/30 hover:shadow-sm">
                        <div className="flex gap-4">
                            <div className="flex-none pt-2">
                                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-neutral-100 text-[10px] font-bold text-neutral-500">
                                    {index + 1}
                                </span>
                            </div>
                            <div className="flex-1 grid grid-cols-12 gap-4">
                                <div className="col-span-12 md:col-span-9">
                                    <label className="text-[10px] font-bold uppercase text-neutral-400 mb-1 block">{t("fieldFix.workProcDescriptionLabel")}</label>
                                    <Textarea
                                        value={proc.description}
                                        onChange={(e) => updateProcedure(proc.id, "description", e.target.value)}
                                        placeholder={t("fieldFix.workProcDescriptionPlaceholder")}
                                        className="min-h-[80px] text-sm resize-none"
                                    />
                                </div>
                                <div className="col-span-12 md:col-span-3">
                                    <label className="text-[10px] font-bold uppercase text-neutral-400 mb-1 block">{t("fieldFix.workProcLaborLabel")}</label>
                                    <div className="relative">
                                        <Input
                                            type="number"
                                            step="0.1"
                                            min="0"
                                            value={proc.laborTime || ""}
                                            onChange={(e) => updateProcedure(proc.id, "laborTime", parseFloat(e.target.value) || 0)}
                                            className="pr-12 h-10"
                                            placeholder="0.0"
                                        />
                                        <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-neutral-400 text-xs">
                                            {t("fieldFix.hoursUnit")}
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="flex-none pt-6 lg:opacity-0 group-hover:opacity-100 transition-opacity">
                                {procedures.length > 1 && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => removeProcedure(proc.id)}
                                        className="h-8 w-8 p-0 text-red-400 hover:text-red-600 hover:bg-red-50"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                )}
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <Button
                type="button"
                variant="outline"
                onClick={addProcedure}
                className="w-full h-12 border-dashed border-2 text-neutral-500 hover:text-primary hover:border-primary/50 hover:bg-primary/5"
            >
                <Plus className="h-4 w-4 mr-2" />
                {t("fieldFix.workProcAddStep")}
            </Button>
        </div>
    );
}
