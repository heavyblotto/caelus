/**
 * When a page may start its live 3D world without being asked.
 *
 * The runtime is a multi-megabyte download and a busy GPU, so it starts on its
 * own only for a reader who can afford it: no reduced-motion or data-saving
 * request, no slow connection, no phone or tablet, and a graphics card to draw with.
 * Everyone else keeps the still and a button that starts it.
 *
 * No engine or renderer imports: the stage's markup uses this before either loads.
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

/** The browser draws 3D on the processor, which would hold up the whole page. */
function softwareRendering(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return !(navigator as Navigator & { gpu?: unknown }).gpu;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

export function readLiveGate(): LiveGate {
  if (typeof window === "undefined") return { canRun: false, auto: false };
  const nav = navigator as Navigator & { gpu?: unknown; connection?: ConnectionLike };
  const canRun = Boolean(nav.gpu) || "WebGL2RenderingContext" in window;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const reducedData = window.matchMedia?.("(prefers-reduced-data: reduce)").matches ?? false;
  const touch = window.matchMedia?.("(pointer: coarse), (max-width: 639px)").matches ?? false;
  const conn = nav.connection;
  const slow = conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g";
  const auto = canRun && !touch && !reducedMotion && !reducedData && !conn?.saveData && !slow && !softwareRendering();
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

/**
 * Stills of each world's opening view, captured from the live stage by
 * scripts/capture-world-stills.mjs. The camera's vertical field of view is
 * fixed, so a wide still cropped to a narrower box lines up with the canvas.
 */
export const WORLD_STILL = {
  width: 2400,
  height: 1040,
  src: (id: string) => `/demos/posters/${id}.webp`,
  srcSet: (id: string) => `/demos/posters/${id}-1200.webp 1200w, /demos/posters/${id}.webp 2400w`,
} as const;
