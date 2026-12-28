"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { VERSION } from "caelus";
import { readLiveGate } from "../home/worldsMiniGate";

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
  figure: number;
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
  "shadow-compass": 340,
};

const TOY_LABELS: Record<BlogToyId, string> = {
  "harmonic-drawer": "Harmonic sum explorer",
  "kill-bench": "Experiment receipt comparison",
  "nyquist-trap": "Polling step versus eclipse root finder",
  "daylight-venus": "Historical daylight Venus sky check",
  "floating-point-hairline": "Sign boundary float versus canonical quantum",
  "horizon-dial": "Latitude and world horizon solar dome",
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
  const [Toy, setToy] = useState<ComponentType<BlogToyInnerProps> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [near, setNear] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [copied, setCopied] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const gate = readLiveGate();
    const prefersReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    setReducedMotion(prefersReduced || !gate.auto);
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

  const minHeight = RESERVED_HEIGHT[id];

  return (
    <figure
      ref={figureRef}
      className="sheet blog-toy"
      data-toy={id}
      style={{
        margin: "32px 0",
        padding: 0,
        background: "var(--panel, #FCFCF9)",
        border: "1px solid var(--line, #D5DCD3)",
        borderRadius: "var(--r-sheet, 14px)",
        overflow: "hidden",
        minWidth: 0,
      }}
    >
      <div
        className="blog-toy__stage"
        style={{
          padding: "20px",
          background: "var(--panel, #FCFCF9)",
          minHeight,
          minWidth: 0,
        }}
      >
        {loadError ? (
          <div
            role="status"
            style={{
              minHeight: minHeight - 40,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--marker, #F6E9B0)",
              borderRadius: "var(--r-fig, 10px)",
              padding: "16px",
              color: "var(--text, #1C2530)",
              fontFamily: "var(--sans, system-ui, sans-serif)",
              fontSize: "14px",
            }}
          >
            Figure unavailable: {loadError}
          </div>
        ) : Toy ? (
          <Toy
            spec={spec}
            resetSignal={resetSignal}
            onDirtyChange={setDirty}
            reducedMotion={reducedMotion}
          />
        ) : (
          <div
            aria-label={`Loading ${TOY_LABELS[id]}`}
            style={{
              minHeight: minHeight - 40,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              background: "var(--panel2, #F4F6F1)",
              border: "1px solid var(--line, #D5DCD3)",
              borderRadius: "var(--r-fig, 10px)",
              color: "var(--faint, #5E6873)",
              fontFamily: "var(--sans, system-ui, sans-serif)",
              fontSize: "14px",
            }}
          >
            <span>{TOY_LABELS[id]}</span>
            <span style={{ fontSize: "12px" }}>Loading interactive figure.</span>
          </div>
        )}
      </div>

      <figcaption
        className="blog-toy__caption"
        style={{
          borderTop: "1px solid var(--line, #D5DCD3)",
          padding: "12px 20px 14px",
          background: "var(--panel2, #F4F6F1)",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        <p
          style={{
            margin: 0,
            fontFamily: "var(--serif, Georgia, serif)",
            fontStyle: "italic",
            fontSize: "15px",
            lineHeight: 1.5,
            color: "var(--dim, #46505C)",
          }}
        >
          <span
            style={{
              fontStyle: "normal",
              fontWeight: 600,
              fontFamily: "var(--sans, system-ui, sans-serif)",
              color: "var(--text, #1C2530)",
              marginRight: "6px",
            }}
          >
            Fig. {figure}.
          </span>
          {caption}
        </p>

        <div
          className="blog-toy__bar"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px 16px",
            fontFamily: "var(--sans, system-ui, sans-serif)",
            fontSize: "13px",
            color: "var(--faint, #5E6873)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span>Computed by caelus {VERSION}</span>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
            {dirty ? (
              <button
                type="button"
                className="blog-toy__btn"
                onClick={handleReset}
                style={{
                  minHeight: "36px",
                  padding: "0 12px",
                  borderRadius: "var(--r-ctl, 8px)",
                  border: "1px solid var(--line2, #A9B4AB)",
                  background: "var(--panel, #FCFCF9)",
                  color: "var(--text, #1C2530)",
                  fontFamily: "var(--sans, system-ui, sans-serif)",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Reset
              </button>
            ) : null}

            {snippet ? (
              <button
                type="button"
                className="blog-toy__btn"
                onClick={handleCopy}
                aria-label="Copy TypeScript call"
                style={{
                  minHeight: "36px",
                  padding: "0 12px",
                  borderRadius: "var(--r-ctl, 8px)",
                  border: "1px solid var(--line2, #A9B4AB)",
                  background: copied ? "var(--marker, #F6E9B0)" : "var(--panel, #FCFCF9)",
                  color: "var(--text, #1C2530)",
                  fontFamily: "var(--sans, system-ui, sans-serif)",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {copied ? "Copied" : "Copy call"}
              </button>
            ) : null}

            {instrumentHref ? (
              <a
                href={instrumentHref}
                className="blog-toy__link"
                style={{
                  color: "var(--accent, #2F4A8A)",
                  fontWeight: 600,
                  textDecoration: "none",
                  padding: "6px 2px",
                  whiteSpace: "nowrap",
                }}
              >
                {instrumentLabel ?? "Open in instrument"} →
              </a>
            ) : null}
          </div>
        </div>
      </figcaption>
    </figure>
  );
}

export default BlogToy;
