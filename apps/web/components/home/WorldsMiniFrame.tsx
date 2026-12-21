import type { Ref } from "react";
import Link from "next/link";
import { WORLD_POSTER } from "./worldsMiniGate";

export interface WorldsMiniPresetInfo {
  id: string;
  label: string;
  shortLabel: string;
  highlight: string;
}

export type WorldsMiniStatus = "still" | "booting" | "growing" | "ready" | "error";

export interface WorldsMiniFrameProps {
  presets: readonly WorldsMiniPresetInfo[];
  presetId: string;
  onPreset: (id: string) => void;
  /** True while the live world is running forward (the toggle then reads Pause). */
  running: boolean;
  onToggleRun: () => void;
  status: WorldsMiniStatus;
  backend?: string | null;
  error?: string | null;
  /** The canvas has a drawn frame of this world: fade the still out. */
  live: boolean;
  /** Show the control that starts the live world. */
  showRun: boolean;
  onRun: () => void;
  hud?: { regime: string; stage: string; clock: string } | null;
  sunsUp?: string | null;
  season?: string | null;
  yearlyLight?: string | null;
  flora?: string | null;
  sectionRef?: Ref<HTMLElement>;
  stageRef?: Ref<HTMLDivElement>;
  canvasRef?: Ref<HTMLDivElement>;
}

const PENDING = "computing";

/**
 * The markup of the home page's world tile, with no engine or renderer behind
 * it. The light shell (WorldsMiniIsland) renders it around a still before any
 * of that code has loaded, and WorldsMini renders the same markup once it has,
 * so the tile holds its size and place from the first paint.
 */
export default function WorldsMiniFrame(props: WorldsMiniFrameProps) {
  const { presets, presetId, status } = props;
  const preset = presets.find((p) => p.id === presetId) ?? presets[0];
  const statusText =
    status === "ready"
      ? `${props.backend ?? "WebGPU"} live`
      : status === "error"
        ? "Renderer error"
        : status === "growing"
          ? "Growing flora"
          : status === "booting"
            ? "Starting"
            : "Still";

  return (
    <section
      ref={props.sectionRef}
      className="tile tile--live worlds-mini"
      data-caption="manual"
      aria-label="A live alien world driven by Caelus"
    >
      <div className="tile__h">
        <b>WORLD</b>
        <span>
          Fig. 2. {preset.label}. Caelus computes the sky and solar insolation, and AstrobotanyJS
          selects and grows flora for that climate.
        </span>
        <i aria-live="polite">
          <span
            className={`led ${status === "ready" ? "led--live" : status === "error" ? "led--bad" : "led--next"}`}
            aria-hidden="true"
          />
          {statusText}
        </i>
      </div>

      <div className="viz-toolbar row row--between row--wrap">
        <div className="preset-bar" role="group" aria-label="World">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className="chip"
              aria-pressed={p.id === preset.id}
              onClick={() => props.onPreset(p.id)}
            >
              {p.shortLabel}
            </button>
          ))}
        </div>
        <button type="button" className="chip" onClick={props.onToggleRun}>
          {props.running ? "Pause" : "Play"}
        </button>
      </div>

      <div ref={props.stageRef} className="worlds-stage-wrap worlds-stage-wrap--mini">
        <div ref={props.canvasRef} className="worlds-canvas" aria-label="Interactive 3D alien world" />
        <img
          key={preset.id}
          className="worlds-poster"
          data-live={props.live ? "true" : undefined}
          src={WORLD_POSTER.src(preset.id)}
          width={WORLD_POSTER.width}
          height={WORLD_POSTER.height}
          alt=""
          aria-hidden="true"
          decoding="sync"
          draggable={false}
        />
        <div className="worlds-hud worlds-hud--tl">
          <div className="worlds-hud__credit mono">Flora: AstrobotanyJS (Adam Sturrock, MIT) · Sky: Caelus v0.27</div>
        </div>
        {props.hud ? (
          <div className="worlds-hud worlds-hud--tr">
            <span className="badge badge--ok mono">{props.hud.regime}</span>
            <div className="worlds-hud__meta mono">
              <span>{props.hud.stage}</span>
              <span>·</span>
              <span>{props.hud.clock}</span>
            </div>
          </div>
        ) : null}
        {props.showRun ? (
          <button type="button" className="btn btn-secondary btn-sm worlds-run" onClick={props.onRun}>
            Run it live
          </button>
        ) : null}
        {status === "error" ? (
          <div className="worlds-note" role="status">
            <span className="mono small">
              The 3D renderer could not start ({props.error ?? "unknown error"}). The figures below are still
              computed locally.
            </span>
          </div>
        ) : null}
      </div>

      <div className="telemetry" aria-label="Live sky figures for this world">
        <div className="telemetry__item">
          <span className="telemetry__label">Suns up</span>
          <span className="telemetry__val">{props.sunsUp ?? PENDING}</span>
        </div>
        <div className="telemetry__item">
          <span className="telemetry__label">Season</span>
          <span className="telemetry__val">{props.season ?? PENDING}</span>
        </div>
        <div className="telemetry__item">
          <span className="telemetry__label">Yearly light</span>
          <span className="telemetry__val">{props.yearlyLight ?? PENDING}</span>
        </div>
        <div className="telemetry__item">
          <span className="telemetry__label">Flora</span>
          <span className="telemetry__val">{props.flora ?? "grows when live"}</span>
        </div>
      </div>

      <div className="tile__f row row--between row--wrap">
        <span className="dim small">{preset.highlight}</span>
        <Link
          href={`/games?world=${encodeURIComponent(preset.id)}`}
          className="btn btn-secondary btn-sm"
          prefetch={false}
        >
          Open full world demo &rarr;
        </Link>
      </div>
    </section>
  );
}
