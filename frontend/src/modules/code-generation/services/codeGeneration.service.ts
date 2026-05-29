import { api } from "../../../lib/api";
import { CampaignType, KitPart, WscCode } from "../types";

export const CodeGenerationService = {
    getMasterData: async () => {
        const [countries, regions, models, cftRecords, materialDescriptions] = await Promise.all([
            api.master.getCountries(),
            api.master.getRegions(),
            api.master.getVehicleModels(),
            api.masterCft.getAll(),
            api.masterCft.getMaterialDescriptions()
        ]);
        return { countries, regions, models, cftRecords, materialDescriptions };
    },
    
    getCftRecords: async () => {
        return api.masterCft.getAll();
    },

    getRegionsFromCountries: async (countryIds: string[]) => {
        if (!countryIds.length) return [];
        const res = await api.masterCft.getRegionsFromCountries(countryIds);
        return res.regions || [];
    },

    calculateCountryOfOrigin: async (countryIds: string[]) => {
        if (!countryIds.length) return "";
        const res = await api.masterCft.calculateCountryOfOrigin(countryIds);
        return res.country_of_origin || "";
    },

    getVehicleCodes: async (modelId: string) => {
        if (!modelId) return { seihinCode: "", hanbaiCode: "", segmentCode: "" };
        const [seihinRes, hanbaiRes] = await Promise.all([
            api.masterCft.getSeihinCode(modelId),
            api.masterCft.getHanbaiCode(modelId)
        ]);
        const seihinCode = seihinRes.seihin_code || "";
        const hanbaiCode = hanbaiRes.hanbai_code || "";
        const segmentCode = seihinCode.slice(0, 2);
        return { seihinCode, hanbaiCode, segmentCode };
    },

    generateWscCodes: async (
        params: { countryIds?: string[]; wscMarketBucketIds?: string[]; wscBucketCodes?: string[] },
        campaignType?: CampaignType
    ): Promise<WscCode[]> => {
        const res = await api.masterCft.generateWscCodes(params, campaignType);
        return res.wsc_codes || [];
    },

    generateKitPartNumber: async (modelId: string, index: number) => {
        const res = await api.masterCft.generateKitPartNumber(modelId, index);
        return res.kit_part_number || "";
    },

    generateAccountingOrder: async (segmentCode: string, cftNumber: string) => {
        const res = await api.masterCft.generateAccountingOrder(segmentCode, cftNumber);
        return res.accounting_order || "";
    },

    saveCftData: async (payload: any) => {
        return api.masterCft.save(payload);
    }
};
