/**
 * State of a live world, shared by the stage and by anything on the page that
 * reads or steers it. It holds no engine and no renderer: driver.ts brings
 * those, and only once they are wanted.
 */
import { useSyncExternalStore } from "react";
import type { WorldDiagnosis, SkyClimate } from "caelus";
import type { EclipseWindow, EvaluatedWorldSky, WorldDemoPreset } from "../../lib/astrobotany-worlds";
import type { GrownWorldInfo } from "../../lib/astrobotany-runtime-types";
import { WORLD_NAMES } from "../../lib/world-names";
import type { WorldDriver } from "./driver";

export type WorldStatus = "still" | "booting" | "growing" | "ready" | "error";

export interface WorldState {
  // What the reader has chosen.
  worldId: string;
  /** Latitude of the site, or null for the world's own. */
  lat: number | null;
  /** Added to the world's seed: each step grows different plants. */
  reseed: number;
  playing: boolean;
  /** 1, 10, or a year in about 18 seconds. */
  speed: 1 | 10 | "year";
  /** "static" is AstrobotanyJS's original fixed sky, for comparison. */
  sky: "caelus" | "static";
  staticNight: boolean;
  /** The 3D scene is wanted: started by hand, or by the page when it is cheap to. */
  wantLive: boolean;

  // What the driver reports.
  status: WorldStatus;
  /** The canvas shows this world, so the still can go. */
  live: boolean;
  error: string | null;
  preset: WorldDemoPreset | null;
  diagnosis: WorldDiagnosis | null;
  jd: number;
  now: EvaluatedWorldSky | null;
  climate: SkyClimate | null;
  eclipse: EclipseWindow | null;
  grown: GrownWorldInfo | null;
}

const INITIAL: WorldState = {
  worldId: WORLD_NAMES[0].id,
  lat: null,
  reseed: 0,
  playing: true,
  speed: 1,
  sky: "caelus",
  staticNight: false,
  wantLive: false,
  status: "still",
  live: false,
  error: null,
  preset: null,
  diagnosis: null,
  jd: 0,
  now: null,
  climate: null,
  eclipse: null,
  grown: null,
};

export class WorldStore {
  private state: WorldState = INITIAL;
  private listeners = new Set<() => void>();
  private loading: Promise<WorldDriver> | null = null;
  private stage: { box: HTMLElement; canvas: HTMLElement } | null = null;

  get = (): WorldState => this.state;
  initial = (): WorldState => INITIAL;

  set = (patch: Partial<WorldState>): void => {
    this.state = { ...this.state, ...patch };
    for (const fn of [...this.listeners]) fn();
  };

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** Where the scene is drawn. Set by the stage before anything asks for the driver. */
  attach(box: HTMLElement, canvas: HTMLElement): void {
    this.stage = { box, canvas };
    void this.loading?.then((d) => d.attach(box, canvas), () => {});
  }

  /** The sky engine for this world, loaded once. The 3D runtime waits for `wantLive`. */
  driver(): Promise<WorldDriver> {
    this.loading ??= import("./driver").then(
      ({ WorldDriver }) => {
        const driver = new WorldDriver(this);
        if (this.stage) driver.attach(this.stage.box, this.stage.canvas);
        return driver;
      },
      (err) => {
        this.loading = null;
        this.set({ status: "error", error: err instanceof Error ? err.message : String(err) });
        throw err;
      },
    );
    return this.loading;
  }

  /** Start the 3D scene. */
  run(): void {
    this.set({ wantLive: true, playing: true, status: this.state.status === "still" ? "booting" : this.state.status });
    void this.driver().catch(() => {});
  }

  choose(worldId: string): void {
    if (worldId === this.state.worldId) return;
    // Kept in the address, so a reload or a shared link shows the same world.
    const url = new URL(window.location.href);
    if (worldId === WORLD_NAMES[0].id) url.searchParams.delete("world");
    else url.searchParams.set("world", worldId);
    if (url.href !== window.location.href) window.history.replaceState(null, "", url);
    this.set({ worldId, lat: null, reseed: 0, speed: 1, live: false });
  }

  detach(): void {
    const loading = this.loading;
    this.loading = null;
    this.stage = null;
    void loading?.then((d) => d.dispose(), () => {});
    this.state = { ...INITIAL, worldId: this.state.worldId };
  }
}

/** Read one part of the state. `select` must return a value held in the state, not a new object. */
export function useWorld<T>(store: WorldStore, select: (s: WorldState) => T): T {
  return useSyncExternalStore(
    store.subscribe,
    () => select(store.get()),
    () => select(store.initial()),
  );
}

/** The world on the Games page, shared by its stage and the panel that describes it. */
export const gamesWorld = new WorldStore();
