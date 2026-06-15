import { useCallback, useEffect, useState } from "react";
import { api, type FieldFixPart } from "../lib/api";
import {
  getFieldFixPartDisplayDescription,
  type MaterialDescriptionLike,
} from "../modules/code-generation/utils/kitPartDisplay";

/**
 * Resolves part descriptions for display from persisted rows + CFT master (read-only).
 */
export function useFieldFixPartDescriptions(cftNumber: string | null | undefined) {
  const [materials, setMaterials] = useState<MaterialDescriptionLike[]>([]);
  const [masterPartsJson, setMasterPartsJson] = useState<unknown>(null);
  const [masterKitPartNumber, setMasterKitPartNumber] = useState<string | null>(null);
  const [masterMaterialDescriptionId, setMasterMaterialDescriptionId] = useState<
    string | number | null
  >(null);

  useEffect(() => {
    api.masterCft
      .getMaterialDescriptions()
      .then((rows) => setMaterials(Array.isArray(rows) ? rows : []))
      .catch(() => setMaterials([]));
  }, []);

  useEffect(() => {
    const key = String(cftNumber || "").trim();
    if (!key) {
      setMasterPartsJson(null);
      setMasterKitPartNumber(null);
      setMasterMaterialDescriptionId(null);
      return;
    }
    api.masterCft
      .getByCftNumber(key)
      .then((master) => {
        if (!master) {
          setMasterPartsJson(null);
          setMasterKitPartNumber(null);
          setMasterMaterialDescriptionId(null);
          return;
        }
        setMasterPartsJson(master.parts_json ?? null);
        setMasterKitPartNumber(master.kit_part_number ?? null);
        setMasterMaterialDescriptionId(master.material_description_id ?? null);
      })
      .catch(() => {
        setMasterPartsJson(null);
        setMasterKitPartNumber(null);
        setMasterMaterialDescriptionId(null);
      });
  }, [cftNumber]);

  const resolveDescription = useCallback(
    (part: FieldFixPart) =>
      getFieldFixPartDisplayDescription(part, {
        materials,
        masterPartsJson,
        masterKitPartNumber,
        masterMaterialDescriptionId,
      }),
    [materials, masterPartsJson, masterKitPartNumber, masterMaterialDescriptionId],
  );

  return { resolveDescription };
}
