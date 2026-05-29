import { Plus, Trash2, Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Checkbox } from "../ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";

export interface Part {
  id: string;
  partNumber: string;
  description: string;
  /** Optional Japanese description for kit/child parts (not edited in the generic parts table). */
  descriptionJAP?: string;
  quantity: number;
  orderType: "FOC" | "Billable";
  isAlternative: boolean;
  sourceOfSupply: string;
}

interface PartsTableProps {
  parts: Part[];
  onPartsChange: (parts: Part[]) => void;
  disabled?: boolean;
}

export function PartsTable({ parts, onPartsChange, disabled }: PartsTableProps) {
  const { t } = useTranslation();

  function addPart() {
    onPartsChange([
      ...parts,
      {
        id: String(Date.now()),
        partNumber: "",
        description: "",
        quantity: 1,
        orderType: "FOC",
        isAlternative: parts.length > 0,
        sourceOfSupply: "",
      },
    ]);
  }

  function removePart(id: string) {
    onPartsChange(parts.filter((p) => p.id !== id));
  }

  function updatePart(id: string, field: keyof Part, value: Part[keyof Part]) {
    onPartsChange(parts.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  }

  const postToD2S = () => {
    alert("Triggered posting parts detail to D2S (External System)... [MOCK SUCCESS]");
  };

  if (disabled) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-dashed border-neutral-300 py-16">
        <p className="text-sm text-neutral-500">{t("fieldFix.partsNotApplicable")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-medium text-neutral-700">{t("fieldFix.partsListing")}</h3>
        <Button
          variant="outline"
          size="sm"
          className="border-purple-200 bg-purple-50 font-bold text-purple-600 hover:bg-purple-100 hover:text-purple-700"
          onClick={postToD2S}
        >
          <Globe className="mr-2 h-3.5 w-3.5" />
          {t("fieldFix.partsSyncD2s")}
        </Button>
      </div>
      <div className="min-w-0 max-w-full overflow-x-auto rounded-lg border border-neutral-200">
        <Table variant="data" withScrollContainer={false}>
          <TableHeader>
            <TableRow className="border-0 hover:bg-transparent">
              <TableHead>{t("fieldFix.partsThPartNumber")}</TableHead>
              <TableHead>{t("fieldFix.thDescription")}</TableHead>
              <TableHead className="w-24">{t("fieldFix.partsThQtyVin")}</TableHead>
              <TableHead className="w-36">{t("fieldFix.partsThOrderType")}</TableHead>
              <TableHead className="w-36">{t("fieldFix.partsThSourceSupply")}</TableHead>
              <TableHead className="w-20 text-center">{t("fieldFix.partsThAlt")}</TableHead>
              <TableHead className="w-12 p-2" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {parts.map((part) => (
              <TableRow key={part.id} className="group">
                <TableCell className="whitespace-normal py-2">
                  <Input
                    value={part.partNumber}
                    onChange={(e) => updatePart(part.id, "partNumber", e.target.value)}
                    placeholder={t("fieldFix.partsPhPartNumber")}
                    className="h-9 text-sm"
                  />
                </TableCell>
                <TableCell className="whitespace-normal py-2">
                  <Input
                    value={part.description}
                    onChange={(e) => updatePart(part.id, "description", e.target.value)}
                    placeholder={t("fieldFix.partsPhDescription")}
                    className="h-9 text-sm"
                  />
                </TableCell>
                <TableCell className="whitespace-normal py-2">
                  <Input
                    type="number"
                    min="1"
                    value={part.quantity}
                    onChange={(e) => updatePart(part.id, "quantity", parseInt(e.target.value, 10) || 1)}
                    className="h-9 text-sm"
                  />
                </TableCell>
                <TableCell className="whitespace-normal py-2">
                  <Select
                    value={part.orderType}
                    onValueChange={(value: "FOC" | "Billable") => updatePart(part.id, "orderType", value)}
                  >
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="FOC">{t("fieldFix.orderFOC")}</SelectItem>
                      <SelectItem value="Billable">{t("fieldFix.orderBillable")}</SelectItem>
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell className="whitespace-normal py-2">
                  <Input
                    value={part.sourceOfSupply}
                    onChange={(e) => updatePart(part.id, "sourceOfSupply", e.target.value)}
                    placeholder={t("fieldFix.partsPhSource")}
                    className="h-9 text-sm"
                  />
                </TableCell>
                <TableCell className="py-2">
                  <div className="flex justify-center">
                    <Checkbox
                      checked={part.isAlternative}
                      onCheckedChange={(checked) => updatePart(part.id, "isAlternative", checked as boolean)}
                    />
                  </div>
                </TableCell>
                <TableCell className="px-2 py-2">
                  {parts.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removePart(part.id)}
                      className="h-8 w-8 p-0 text-neutral-400 opacity-0 transition-opacity hover:text-neutral-600 group-hover:opacity-100"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Button type="button" variant="outline" onClick={addPart} className="w-full text-neutral-600">
        <Plus className="mr-2 h-4 w-4" />
        {t("fieldFix.partsAddPart")}
      </Button>
    </div>
  );
}
