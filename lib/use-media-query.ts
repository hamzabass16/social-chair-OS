"use client";

import * as React from "react";

/**
 * Reports false until mounted, so only use it where the false state is never
 * rendered — inside a closed overlay, for instance. Anything visible during
 * SSR should switch layout with CSS instead, or it will flash the wrong one.
 */
export function useIsDesktop() {
  const [isDesktop, setIsDesktop] = React.useState(false);

  React.useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return isDesktop;
}
