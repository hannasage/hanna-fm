import { useCallback, useSyncExternalStore } from "react";

/** True while the media query matches. The server and the first client render say false, so the page hydrates cleanly. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** A phone: narrower than the tablet breakpoint, 48rem. The same width the style sheets use. */
export const PHONE_QUERY = "(max-width: 47.99rem)";
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

export type WebglSupport = "unknown" | "ok" | "missing";

let support: WebglSupport | null = null;

/** Asks the browser for a WebGL context once and remembers the answer. Not callable on the server. */
function detectWebgl(): WebglSupport {
  if (support) return support;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (gl) gl.getExtension("WEBGL_lose_context")?.loseContext();
    support = gl ? "ok" : "missing";
  } catch {
    support = "missing";
  }
  return support;
}

const noSubscription = () => () => {};

/** "unknown" on the server and while the page hydrates, then "ok" or "missing". */
export function useWebgl(): WebglSupport {
  return useSyncExternalStore(noSubscription, detectWebgl, (): WebglSupport => "unknown");
}
