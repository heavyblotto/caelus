/**
 * Runs one live world: the Caelus sky for its site, and, once asked, the 3D
 * runtime that draws it. Plain code with no React, so the stage's markup can be
 * on the page long before this is. It reads the reader's choices from the store
 * and writes back what it computed.
 */
import { J2000, skyClimate, type Engine, type SkyClimate, type WorldDiagnosis } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import {
  WORLD_DEMO_PRESETS,
  buildWorldEngine,
  diagnosePreset,
  evaluateWorldSky,
  findNextEclipseWindow,
  type DemoWorld,
  type EclipseWindow,
  type EvaluatedWorldSky,
} from "../../lib/astrobotany-worlds";
import type { AstrobotanyStageHandle, SkyFrameInput } from "../../lib/astrobotany-runtime-types";
import { skyPressuresOf } from "../../lib/sky-pressures";
import { dayFraction } from "./format";
import { canDrawLive } from "./gate";
import type { WorldState, WorldStore } from "./world-store";

type RuntimeModule = {
  mountAstrobotanyStage: (container: HTMLElement) => Promise<AstrobotanyStageHandle>;
};

/**
 * Most sky rotations per second the renderer is shown. A full rotation is one
 * bright and one dark phase, so 0.5 keeps the sky to one brightness change a
 * second, under the three-flash limit of WCAG 2.3.1, at any playback speed.
 */
const MAX_SKY_ROTATIONS_PER_SEC = 0.5;

/** The world whose moon crosses its sun: where "Jump to an eclipse" goes from any other. */
const ECLIPSE_WORLD = "red-dwarf-eclipse";

const fraction = (x: number) => ((x % 1) + 1) % 1;

/** Playback speed that runs a world's whole year in about 18 seconds. */
const yearSpeed = (p: DemoWorld) => p.yearDays / 18 / p.defaultRateDaysPerSec;

export class WorldDriver {
  private preset!: DemoWorld;
  private engine!: Engine;
  private diagnosis!: WorldDiagnosis;
  private climates = new Map<string, SkyClimate>();
  private runtime: AstrobotanyStageHandle | null = null;
  private canvas: HTMLElement | null = null;
  private observer: IntersectionObserver | null = null;
  private siteKey = "";
  private grownKey = "";
  private skyKey = "";
  private mounting = false;
  private onScreen = true;
  private dayPhase = 0;
  private raf = 0;
  private lastFrame = 0;
  private lastPublished = 0;
  private disposed = false;
  private unsubscribe: () => void;

  constructor(private store: WorldStore) {
    this.sync();
    this.unsubscribe = store.subscribe(this.sync);
    document.addEventListener("visibilitychange", this.sync);
  }

  attach(box: HTMLElement, canvas: HTMLElement): void {
    this.canvas = canvas;
    if (typeof IntersectionObserver !== "undefined") {
      this.observer = new IntersectionObserver((entries) => {
        this.onScreen = entries[entries.length - 1].isIntersecting;
        this.sync();
      });
      this.observer.observe(box);
    }
    this.sync();
  }

  /** Bring everything into step with the store. Runs on every change, so each part checks its own key. */
  private sync = (): void => {
    if (this.disposed) return;
    const s = this.store.get();

    const siteKey = `${s.worldId}:${s.lat ?? ""}`;
    if (siteKey !== this.siteKey) {
      const sameWorld = this.siteKey.split(":")[0] === s.worldId;
      this.siteKey = siteKey;
      const base = WORLD_DEMO_PRESETS.find((p) => p.id === s.worldId) ?? WORLD_DEMO_PRESETS[0];
      this.preset = s.lat === null ? base : { ...base, lat: s.lat };
      this.engine = buildWorldEngine(embeddedData, this.preset);
      this.diagnosis = diagnosePreset(this.preset);
      const jd = sameWorld ? s.jd : base.startJd;
      this.dayPhase = fraction(jd / base.dayDays);
      this.publish(jd, {
        preset: this.preset,
        diagnosis: this.diagnosis,
        climate: this.climates.get(siteKey) ?? null,
        eclipse: this.nextEclipse(jd - 0.02),
        grown: sameWorld ? s.grown : null,
        live: sameWorld && s.live,
      });
      return; // publish() changed the store, which has already run this again
    }

    const skyKey = `${s.sky}:${s.staticNight}`;
    if (skyKey !== this.skyKey) {
      this.skyKey = skyKey;
      if (s.now) this.draw(s.now);
    }

    if (s.wantLive && !this.runtime && !this.mounting && this.canvas && s.status !== "error") void this.mount();
    if (this.runtime) void this.grow(s);

    const seen = this.onScreen && !document.hidden;
    this.runtime?.setRendering(seen);
    this.runtime?.setPaused(!s.playing || !seen);
    const run = Boolean(this.runtime) && s.live && s.playing && seen && s.sky === "caelus";
    if (run && !this.raf) {
      this.lastFrame = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    } else if (!run && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  };

  private evaluate(jd: number): EvaluatedWorldSky {
    return evaluateWorldSky(this.engine, this.preset, jd, this.diagnosis);
  }

  private draw(now: EvaluatedWorldSky): void {
    const s = this.store.get();
    const frame: SkyFrameInput = {
      mode: s.sky,
      staticNight: s.staticNight,
      effectiveDepressionDeg: now.effectiveDepressionDeg,
      stage: now.stage,
      season: now.season,
      eclipseFraction: now.eclipseFraction,
      suns: now.suns,
      moons: now.moons,
    };
    this.runtime?.applySky(frame);
  }

  private publish(jd: number, extra: Partial<WorldState> = {}): void {
    const now = this.evaluate(jd);
    this.store.set({ jd, now, ...extra });
    this.draw(now);
  }

  private async mount(): Promise<void> {
    this.mounting = true;
    this.store.set({ status: "booting" });
    try {
      if (!(await canDrawLive())) throw new Error("This browser has no 3D graphics available.");
      const runtimeUrl = "/demos/astrobotany-runtime.mjs";
      const mod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ runtimeUrl)) as RuntimeModule;
      if (this.disposed || !this.canvas) return;
      const runtime = await mod.mountAstrobotanyStage(this.canvas);
      if (this.disposed) {
        runtime.dispose();
        return;
      }
      this.runtime = runtime;
      this.sync();
    } catch (err) {
      this.fail(err);
    } finally {
      this.mounting = false;
    }
  }

  private fail(err: unknown): void {
    if (this.disposed) return;
    // Back to the still, with nothing left running, so "Try again" starts afresh.
    this.runtime?.dispose();
    this.runtime = null;
    this.grownKey = "";
    this.store.set({ status: "error", live: false, wantLive: false, error: err instanceof Error ? err.message : String(err) });
  }

  /** Plant the world for its site, with species chosen for the light that reaches it over a year. */
  private async grow(s: WorldState): Promise<void> {
    const key = `${this.siteKey}:${s.reseed}`;
    const runtime = this.runtime;
    if (key === this.grownKey || !runtime) return;
    const newWorld = this.grownKey.split(":")[0] !== s.worldId;
    this.grownKey = key;
    this.store.set({ status: "growing" });
    try {
      const climate = this.climate();
      const { preset } = this;
      const grown = await runtime.loadPlanet(preset.planetName, preset.defaultSeed + s.reseed, {
        pressures: skyPressuresOf(climate),
      });
      if (this.disposed || key !== this.grownKey) return;
      if (newWorld) runtime.frameView(preset.view);
      const now = this.store.get().now;
      if (now) this.draw(now);
      // Two drawn frames: the first compiles the new plants' pipelines.
      runtime.setRendering(this.onScreen && !document.hidden);
      await runtime.nextFrame();
      await runtime.nextFrame();
      if (this.disposed || key !== this.grownKey) return;
      this.store.set({ grown, status: "ready", live: true });
    } catch (err) {
      this.fail(err);
    }
  }

  /** Slow frames in a row. */
  private slow = 0;

  private tick = (time: number): void => {
    // A scene this slow makes the page slow too: go back to the still, and let the reader decide.
    this.slow = time - this.lastFrame > 250 ? this.slow + 1 : 0;
    if (this.slow > 5) {
      this.slow = 0;
      this.raf = 0;
      this.runtime?.dispose();
      this.runtime = null;
      this.grownKey = "";
      this.store.set({ wantLive: false, live: false, status: "still" });
      return;
    }
    const dt = Math.min(0.1, Math.max(0, (time - this.lastFrame) / 1000));
    this.lastFrame = time;
    const s = this.store.get();
    const { dayDays, defaultRateDaysPerSec } = this.preset;
    const rate = defaultRateDaysPerSec * (s.speed === "year" ? yearSpeed(this.preset) : s.speed);
    const jd = this.clock(s) + dt * rate;
    this.running = jd;

    // When the clock runs faster than the sky may safely turn, the year still
    // advances at full speed but the time of day shown advances at the capped
    // rate, so seasons sweep without strobing day and night.
    let skyJd = jd;
    if (rate / dayDays > MAX_SKY_ROTATIONS_PER_SEC) {
      this.dayPhase = (this.dayPhase + dt * MAX_SKY_ROTATIONS_PER_SEC) % 1;
      skyJd = (Math.floor(jd / dayDays) + this.dayPhase) * dayDays;
    } else {
      this.dayPhase = fraction(jd / dayDays);
    }
    const now = this.evaluate(skyJd);
    this.draw(now);
    this.raf = requestAnimationFrame(this.tick);
    if (time - this.lastPublished > 110) {
      this.lastPublished = time;
      const passed = s.eclipse && jd > s.eclipse.endJd && s.speed !== "year";
      this.store.set({ jd, now, ...(passed ? { eclipse: this.nextEclipse(jd) } : {}) });
      this.running = null;
    }
  };

  /** The clock between two publications, which are only about nine a second. */
  private running: number | null = null;
  private clock(s: WorldState): number {
    return this.running ?? s.jd;
  }

  /** A year of light at this site, computed once for each site. */
  climate(): SkyClimate {
    let climate = this.climates.get(this.siteKey);
    if (!climate) {
      const { lat, lon, elevationM } = this.preset;
      climate = skyClimate(this.engine, lat, lon, { elevationM, bins: 24, samplesPerDay: 12 });
      this.climates.set(this.siteKey, climate);
    }
    if (this.store.get().climate !== climate) this.store.set({ climate });
    return climate;
  }

  private nextEclipse(jd: number): EclipseWindow | null {
    return this.preset.eclipsePair ? findNextEclipseWindow(this.engine, this.preset, jd, 18) : null;
  }

  setClock(jd: number): void {
    this.running = null;
    this.publish(jd, { eclipse: this.nextEclipse(jd) });
  }

  /** Set the time of day, 0 to 1 from midnight, without leaving the present day. */
  setDay(f: number): void {
    const { jd, now } = this.store.get();
    const from = now && dayFraction(now, this.preset.lat);
    if (from !== null) this.setClock(jd + (f - from) * this.preset.dayDays);
  }

  /** Set the place in the year, 0 to 1, keeping the year. */
  setYear(f: number): void {
    const { yearDays } = this.preset;
    this.setClock(J2000 + (Math.floor((this.store.get().jd - J2000) / yearDays) + f) * yearDays);
  }

  /** Go to six minutes before the next eclipse and face it, on a world that has one. */
  jumpToEclipse(): void {
    if (!this.preset.eclipsePair) {
      this.store.choose(ECLIPSE_WORLD);
    }
    const { jd } = this.store.get();
    const win = findNextEclipseWindow(this.engine, this.preset, jd, 60);
    if (!win) return;
    this.running = null;
    this.publish(win.startJd - 6 / 1440, { eclipse: win, sky: "caelus", speed: 1 });
    this.store.run();
    const face = () => {
      const s = this.store.get();
      if (!s.live) return;
      off();
      this.face(this.evaluate(win.peakJd));
    };
    const off = this.store.subscribe(face);
    face();
  }

  private face(now: EvaluatedWorldSky): void {
    const sun = now.suns[0];
    if (sun) this.runtime?.frameCameraToAzimuth(sun.azimuthDeg, Math.max(8, sun.altitudeApparentDeg));
  }

  /** Turn the camera to the brightest sun. */
  faceSun(): void {
    const { now } = this.store.get();
    if (now) this.face(now);
  }

  resetView(): void {
    this.runtime?.frameView(this.preset.view);
  }

  orbit(turnDeg: number, tiltDeg: number, zoom = 1): void {
    this.runtime?.orbit(turnDeg, tiltDeg, zoom);
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe();
    document.removeEventListener("visibilitychange", this.sync);
    this.observer?.disconnect();
    cancelAnimationFrame(this.raf);
    this.runtime?.dispose();
    this.runtime = null;
  }
}
