export const CAMPAIGN_PREFIX_MAP: Record<string, string> = {
    'Service': 'SC',
    'Recall': 'RC',
    'Fix Before Registration': 'FC',
    'FBR': 'FC'
};


export const LIST_PAGE_SIZE = 10;


/** Red outline + red text — border: 1px solid var(--Strokes-Primary, #D80C0C) */
export const CG_RED_TINT_BTN =
    "![border:1px_solid_var(--Strokes-Primary,#D80C0C)] !bg-white !text-[#D80C0C] font-semibold shadow-sm hover:!bg-slate-50 hover:!text-[#D80C0C] hover:![border:1px_solid_var(--Strokes-Primary,#D80C0C)] disabled:opacity-50 disabled:![border:1px_solid_#e2e8f0] disabled:!text-slate-400 disabled:!bg-slate-50 disabled:hover:!bg-slate-50";

/** Green outline Save Codes (Figma) */
export const CG_GREEN_OUTLINE_BTN =
    "!border !border-emerald-600 !bg-white !text-emerald-700 font-semibold shadow-sm hover:!bg-emerald-50 hover:!text-emerald-800 disabled:opacity-50 disabled:!border-slate-200 disabled:!text-slate-400";
