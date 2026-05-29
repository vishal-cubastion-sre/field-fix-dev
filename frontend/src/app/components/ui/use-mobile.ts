import * as React from "react";

import { DESKTOP_SHELL_MIN_WIDTH_PX } from "../../../lib/shellViewport";

/** Aligns with App shell `xl` (persistent sidebar); see `shellViewport.ts`. */
const MOBILE_BREAKPOINT = DESKTOP_SHELL_MIN_WIDTH_PX;

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(
    undefined,
  );

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };
    mql.addEventListener("change", onChange);
    setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return !!isMobile;
}
