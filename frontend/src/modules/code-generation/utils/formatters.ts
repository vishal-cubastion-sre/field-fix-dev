import { CampaignType } from "../types";

export const formatWscPrefix = (code: string, campaignType: CampaignType): string => {
    if (!code || !code.startsWith('C')) return code;
    const prefixMap: Record<CampaignType | string, string> = {
        'Service': 'SC',
        'Recall': 'RC',
        'Fix Before Registration': 'FC',
        'FBR': 'FC'
    };
    const prefix = prefixMap[campaignType] || 'C';
    return prefix + code.substring(1);
};

export const formatDateRange = (from?: Date, to?: Date): string => {
    if (!from && !to) return "";
    const f = from ? from.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
    const t = to ? to.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
    return f && t ? `${f} - ${t}` : f || t;
};
