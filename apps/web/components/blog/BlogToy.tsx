"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { VERSION } from "caelus";
import ShadowCompass from "./toys/ShadowCompass";

export type BlogToyId =
  | "harmonic-drawer"
  | "kill-bench"
  | "nyquist-trap"
  | "daylight-venus"
  | "floating-point-hairline"
  | "horizon-dial"
  | "sky-limb-lab"
  | "shadow-compass";

export interface BlogToyInnerProps {
  spec?: Record<string, unknown>;
  resetSignal: number;
  onDirtyChange: (dirty: boolean) => void;
  reducedMotion: boolean;
}

export interface BlogToyProps {
  id: BlogToyId;
  /** Its number in an essay. Leave out where it is the only figure. */
  figure?: number;
  caption: string;
  spec?: Record<string, unknown>;
  snippet?: string;
  instrumentHref?: string;
  instrumentLabel?: string;
}

type ToyLoader = () => Promise<ComponentType<BlogToyInnerProps>>;

const TOY_LOADERS: Record<BlogToyId, ToyLoader> = {
  "harmonic-drawer": () => import("./toys/HarmonicDrawer").then((m) => m.default),
  "kill-bench": () => import("./toys/KillBench").then((m) => m.default),
  "nyquist-trap": () => import("./toys/NyquistTrap").then((m) => m.default),
  "daylight-venus": () => import("./toys/DaylightVenus").then((m) => m.default),
  "floating-point-hairline": () =>
    import("./toys/FloatingPointHairline").then((m) => m.default),
  "horizon-dial": () => import("./toys/HorizonDial").then((m) => m.default),
  "sky-limb-lab": () => import("./toys/SkyLimbLab").then((m) => m.default),
  "shadow-compass": () => import("./toys/ShadowCompass").then((m) => m.default),
};

const RESERVED_HEIGHT: Record<BlogToyId, number> = {
  "harmonic-drawer": 290,
  "kill-bench": 320,
  "nyquist-trap": 280,
  "daylight-venus": 360,
  "floating-point-hairline": 310,
  "horizon-dial": 360,
  "sky-limb-lab": 330,
  "shadow-compass": 420,
};

const TOY_LABELS: Record<BlogToyId, string> = {
  "harmonic-drawer": "Harmonic sum explorer",
  "kill-bench": "Experiment receipt comparison",
  "nyquist-trap": "Polling step versus eclipse root finder",
  "daylight-venus": "Historical daylight Venus sky check",
  "floating-point-hairline": "Sign boundary float versus canonical quantum",
  "horizon-dial": "The Sun's path by latitude and world",
  "sky-limb-lab": "Lunar bright-limb orientation and dusk brightness",
  "shadow-compass": "Sloped ground gnomon shadow comparator",
};

/**
 * Shared wrapper for interactive embedded blog figures.
 *
 * Renders a concrete `<figure>` root box (never a Fragment or `display: contents`)
 * so IntersectionObserver works reliably in both Next.js and Astro nested islands.
 * Lazy-loads each toy chunk on viewport approach with a 1500 ms fallback timer
 * so headless or slow browsers never stall (commit ea9f009).
 */
export function BlogToy({
  id,
  figure,
  caption,
  spec,
  snippet,
  instrumentHref,
  instrumentLabel,
}: BlogToyProps) {
  const figureRef = useRef<HTMLElement | null>(null);
  // A figure that arrives with its first picture is part of the page, not a later download.
  const [Toy, setToy] = useState<ComponentType<BlogToyInnerProps> | null>(() =>
    id === "shadow-compass" && spec?.initial ? ShadowCompass : null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [near, setNear] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [copied, setCopied] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    setReducedMotion(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  }, []);

  useEffect(() => {
    if (near) return;
    const el = figureRef.current;
    const fallback = window.setTimeout(() => setNear(true), 1500);
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return () => window.clearTimeout(fallback);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          window.clearTimeout(fallback);
          setNear(true);
        }
      },
      { rootMargin: "300px 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(fallback);
    };
  }, [near]);

  useEffect(() => {
    if (!near || Toy || loadError) return;
    let alive = true;
    TOY_LOADERS[id]()
      .then((Comp) => {
        if (alive) setToy(() => Comp);
      })
      .catch((err: unknown) => {
        if (alive) {
          setLoadError(err instanceof Error ? err.message : "Could not load figure");
        }
      });
    return () => {
      alive = false;
    };
  }, [near, id, Toy, loadError]);

  const handleReset = useCallback(() => {
    setResetSignal((n) => n + 1);
    setDirty(false);
  }, []);

  const handleCopy = useCallback(() => {
    if (!snippet) return;
    const markCopied = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(snippet).then(markCopied, () => {
        setCopied(false);
      });
      return;
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = snippet;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      markCopied();
    } catch {
      setCopied(false);
    }
  }, [snippet]);

  return (
    <figure ref={figureRef} className="blog-toy" data-toy={id}>
      <div className="blog-toy__stage" style={{ minHeight: RESERVED_HEIGHT[id] }}>
        {loadError ? (
          <div role="status" className="blog-toy__error">
            This figure did not load. Reload the page to try again. ({loadError})
          </div>
        ) : Toy ? (
          <Toy
            spec={spec}
            resetSignal={resetSignal}
            onDirtyChange={setDirty}
            reducedMotion={reducedMotion}
          />
        ) : (
          <div className="blog-toy__loading" role="status">
            Loading: {TOY_LABELS[id].toLowerCase()}
          </div>
        )}
      </div>

      <figcaption className="blog-toy__caption">
        <p className="caption">
          {figure === undefined ? null : <b>Figure {figure}. </b>}
          {caption}
        </p>
        <div className="blog-toy__bar">
          <span>Computed by caelus {VERSION}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleReset} disabled={!dirty}>
            Reset
          </button>
          {snippet ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
              {copied ? "Copied" : "Copy the call"}
            </button>
          ) : null}
          {instrumentHref ? <a href={instrumentHref}>{instrumentLabel ?? "Open the instrument"}</a> : null}
        </div>
      </figcaption>
    </figure>
  );
}

export default BlogToy;
