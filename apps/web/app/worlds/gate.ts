/**
 * Whether a live 3D world can run here.
 *
 * No world starts by itself. Building one holds the page still for a second or
 * more, and for much longer in Safari, so it waits for the reader to ask.
 *
 * No engine or renderer imports: the stage's markup uses this before either loads.
 */

type Gpu = { requestAdapter: () => Promise<unknown> };
const gpuOf = (): Gpu | undefined => (navigator as Navigator & { gpu?: Gpu }).gpu;

/** The browser knows a way to draw 3D, so the button is worth showing. */
export function mayRunLive(): boolean {
  return Boolean(gpuOf()) || "WebGL2RenderingContext" in window;
}

/**
 * The browser can draw 3D right now. Knowing how is not enough: with graphics
 * acceleration off, or after the graphics process has crashed, Chrome still
 * offers WebGPU and WebGL2 and then hands over neither.
 */
export async function canDrawLive(): Promise<boolean> {
  try {
    if (await gpuOf()?.requestAdapter()) return true;
  } catch {
    // Fall through to WebGL2, as the renderer does.
  }
  const gl = document.createElement("canvas").getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return gl !== null;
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
