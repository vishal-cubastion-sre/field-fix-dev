export interface ChildPart {
    id: string;
    partNumber: string;
    description: string;
    quantity: number;
}

export interface MaterialDescription {
    id: string;
    description_en: string;
    description_ja: string;
    hinmoku_code: string;
}

export interface KitPart {
    id: string;
    orderType: "FOC" | "Billable";
    kitPartNumber: string;
    descriptionEN: string;
    descriptionJAP: string;
    materialDescriptionId?: string;
    sourceOfSupply: string;
    noOfUnits: number;
    childParts: ChildPart[];
    isExpanded: boolean;
}

export interface WscCode {
    region_id: string;
    region_code: string;
    region_name: string;
    wsc_code: string;
    /** BRD market bucket (C10–C14, C00); same as region_code when using bucket-based generation */
    wsc_bucket_code?: string;
    wsc_market_bucket_id?: string;
    subtext?: string;
}

export type CampaignType = "Service" | "Recall" | "FBR";

export interface DateRange {
    from?: Date;
    to?: Date;
}
