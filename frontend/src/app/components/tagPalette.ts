/**
 * Central tag colors for field-fix tables, universal search, reports, and lists.
 * Update here when design changes.
 */

/**
 * WSC pill — same colors/weight as CFT Master Records; padding slightly roomier
 * than the original 2px×8px spec so chips do not look cramped in dense tables.
 */
export const tagWscChipClass =
  "inline-flex items-center whitespace-nowrap rounded-full border-0 bg-[#D7DEE8] px-3 py-1 text-[11px] font-medium leading-snug text-[#364153]";

/** Same WSC tokens when the chip stacks a secondary line (e.g. country under code). */
export const tagWscChipStackClass =
  "inline-flex flex-col items-start gap-1 whitespace-normal rounded-[10px] border-0 bg-[#D7DEE8] px-3 py-1.5 text-[11px] font-medium leading-snug text-[#364153]";

/**
 * Universal Search WSC chips — aligned with `CampaignTypeBadge` / `Badge` scale but slightly
 * taller (`!py-1`) so text is not cramped vertically. Uses `!` because these render as `<button>`
 * and global Common.css would otherwise apply large button padding.
 */
export const tagWscChipClassCompact =
  "inline-flex items-center justify-center whitespace-nowrap rounded-[6px] border-0 bg-[#D7DEE8] !m-0 !h-auto !min-h-0 !gap-0 !p-0 !px-2.5 !py-1 !text-[11px] !font-semibold !leading-snug text-[#364153]";

/**
 * WSC chip as `<button>` — matches CFT Master `tagWscChipClass` visually; `!` resets global
 * button sizing so chips stay pill-sized in tables.
 */
export const tagWscChipButtonClass =
  "inline-flex items-center justify-center whitespace-nowrap rounded-full border-0 bg-[#D7DEE8] !m-0 !h-auto !min-h-0 !w-auto !max-w-none !shrink-0 !grow-0 !basis-auto !gap-0 !p-0 !px-3 !py-1 !text-[11px] !font-medium !leading-snug text-[#364153] shadow-none";

/** Brand blue for drilldown / link-style table text (matches `--color-active-blue`). */
export const linkActiveBlueTextClass =
  "text-[12px] !font-medium text-[#155DFC]";

/**
 * Compact table tag — same footprint as Field Fix Type `Badge` in the wide grid (`py-1`, 11px).
 * Use on `<span>` for read-only tags.
 */
export const fieldFixTableTagClass =
  "inline-flex items-center gap-0.5 rounded-md border-0 px-2 py-1 text-[11px] font-medium leading-normal";

/**
 * Same visual as `fieldFixTableTagClass` but resets global `Common.css` `button` padding/font
 * so Falcon “Sync” and similar controls stay chip-sized in data grids.
 */
export const fieldFixTableTagButtonClass =
  "inline-flex items-center justify-center gap-0.5 rounded-md border-0 !m-0 !h-auto !min-h-0 !w-auto !shrink-0 !p-0 !px-2 !py-1 !text-[11px] !font-medium !leading-normal shadow-none hover:!brightness-[0.97]";

export const tagPalette = {
  campaignRecall: "bg-[#449762] text-white border-transparent",
  campaignService: "bg-[#C75555] text-white border-transparent",
  /** FBR / unknown campaign type */
  campaignOther: "bg-[#D7DEE8] text-[#364153] border-transparent",
  inProgress: "bg-[#F0D6A1] text-[#364153] border-transparent",
  completed: "bg-[#A0F1BD] text-[#364153] border-transparent",
  /** Single-line WSC chip — same as CFT Master Records */
  wsc: tagWscChipClass,
} as const;
