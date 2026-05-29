import { ROFieldFixDetail, type ROFieldFixDetailProps } from "../ro/ROFieldFixDetail";

type Props = Omit<ROFieldFixDetailProps, "roRegionId" | "variant"> & {
  /** Header-selected GD country; backend scopes VINs when fetching detail. Passed for clarity / future client filters. */
  gdCountryFilter?: string | null;
};

/** Figma 1694:50849 — GD read-only field fix detail (uses RO layout with `variant="gd"`). */
export function GDFieldFixDetail({ gdCountryFilter = null, ...props }: Props) {
  return <ROFieldFixDetail {...props} variant="gd" roRegionId={null} gdCountryFilter={gdCountryFilter} />;
}
