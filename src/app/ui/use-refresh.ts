import { useEffect } from "react";

const EVERY_MS = 5000;

/** Loads again every few seconds, but only while it is needed and the page is on the screen. */
export function useRefresh(load: () => void, isNeeded: boolean) {
  useEffect(() => {
    if (!isNeeded) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [load, isNeeded]);
}
