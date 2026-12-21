/**
 * When the home page may start its live 3D world without being asked.
 *
 * The runtime is a multi-megabyte download and a busy GPU, so it starts on its
 * own only for a reader who can afford it: no reduced-motion or data-saving
 * request, no slow connection, and a GPU API to draw with. Everyone else keeps
 * the still and gets one control that starts it.
 *
 * No engine or renderer imports: the tile's light shell uses this too.
 */

export interface LiveGate {
  /** WebGPU or WebGL2 exists, so the live world can run at all. */
  canRun: boolean;
  /** It may start without a click once the stage is in view and the page is idle. */
  auto: boolean;
}

interface ConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

export function readLiveGate(): LiveGate {
  if (typeof window === "undefined") return { canRun: false, auto: false };
  const nav = navigator as Navigator & { gpu?: unknown; connection?: ConnectionLike };
  const canRun = Boolean(nav.gpu) || "WebGL2RenderingContext" in window;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const reducedData = window.matchMedia?.("(prefers-reduced-data: reduce)").matches ?? false;
  const conn = nav.connection;
  const slow = conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g";
  const auto = canRun && !reducedMotion && !reducedData && !conn?.saveData && !slow;
  return { canRun, auto };
}

/** Run `fn` once the page has finished loading and the browser has a spare moment. */
export function whenLoadedAndIdle(fn: () => void, timeoutMs = 2000): () => void {
  let cancelled = false;
  let idleId = 0;
  let timerId = 0;
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  const run = () => {
    if (!cancelled) fn();
  };
  const queue = () => {
    if (cancelled) return;
    if (w.requestIdleCallback) idleId = w.requestIdleCallback(run, { timeout: timeoutMs });
    else timerId = window.setTimeout(run, 200);
  };
  if (document.readyState === "complete") queue();
  else window.addEventListener("load", queue, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener("load", queue);
    if (idleId && w.cancelIdleCallback) w.cancelIdleCallback(idleId);
    if (timerId) window.clearTimeout(timerId);
  };
}

/** Stills of each world's opening frame, captured from the live stage. */
export const WORLD_POSTER = {
  width: 1200,
  height: 589,
  src: (presetId: string) => `/demos/posters/${presetId}.webp`,
} as const;
