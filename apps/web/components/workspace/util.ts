import {
  SIGNS, BODIES, mod, findAspects, julianDay, planetaryHour,
  type BodyId, type Chart, type Constraint, type Engine, type HouseSystem, type Zodiac,
} from "caelus";
import type { WheelChart } from "caelus-wheel";
import type { BirthShare, FormShare, KundliStyle, Tradition } from "../../lib/share";

export type DocKind = "birth" | "form";
export type ProgressMethod = "secondary" | "solar-arc";
export type FigureView =
  | "natal" | "sphere" | "map" | "ephemeris" | "transits" | "tri" | "harmonic" | "antiscia" | "heliocentric"
  | "houses" | "derive" | "sect" | "retrograde" | "dial" | "strip" | "compare";
export type CompanionView = "sphere" | "sky" | "map" | "ephemeris";
export type RailId =
  | "reading" | "placements" | "aspects" | "timing" | "compare"
  | "compose" | "sky" | "rectify" | "vedic"
  | "electional" | "synthetic";

export const pad = (n: number, w = 2) => String(Math.abs(n)).padStart(w, "0");
/** Years are astronomical: 0 is 1 BCE, -43 is 44 BCE. */
export const fmtIso = (y: number, mo: number, d: number, h: number, mi: number) =>
  `${y < 0 ? "-" : ""}${pad(y, 4)}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}`;

export interface IsoParts { y: number; mo: number; d: number; h: number; mi: number }

/** Read `YYYY-MM-DD HH:MM` (or with a T), with an optional minus sign before the year. */
export function parseIso(text: string): IsoParts | null {
  const m = text.trim().match(/^([+-]?\d{1,6})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2}):(\d{2})(?::\d{2})?)?Z?$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const [h, mi] = [Number(m[4] ?? 0), Number(m[5] ?? 0)];
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59) return null;
  // Day 0 of the next month is the last day of this one; +2000 keeps the leap cycle for early years.
  const last = new Date(Date.UTC(2000 + (((y % 400) + 400) % 400), mo, 0)).getUTCDate();
  return d > last ? null : { y, mo, d, h, mi };
}

export function isoFromJd(jd: number): string {
  const d = new Date(Math.round((jd - 2440587.5) * 86400000));
  return fmtIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
}

export function jdFromIso(iso: string): number {
  const p = parseIso(iso);
  if (!p) throw new RangeError(`invalid date: ${iso}`);
  return julianDay(p.y, p.mo, p.d, p.h, p.mi, 0);
}

/** The same instant as a full ISO string; years before 0 need six digits. */
export function isoZ(iso: string): string {
  return `${iso.replace(/^-(\d+)/, (_, y: string) => `-${y.padStart(6, "0")}`)}:00Z`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "22 Aug 2000, 12:00" for captions and summaries. */
export function readableIso(iso: string, withTime = true): string {
  const p = parseIso(iso);
  if (!p) return iso;
  const year = p.y > 0 ? String(p.y) : `${1 - p.y} BCE`;
  return `${p.d} ${MONTHS[p.mo - 1]} ${year}${withTime ? `, ${pad(p.h)}:${pad(p.mi)}` : ""}`;
}

/** Body ids as words: true_node is "True node". */
const ANGLE_LABEL: Record<string, string> = { asc: "Ascendant", mc: "Midheaven", dsc: "Descendant", ic: "Imum coeli" };

export function bodyName(id: string): string {
  const angle = ANGLE_LABEL[id.toLowerCase()];
  if (angle) return angle;
  const s = id.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const houseSystemName = bodyName;

export function jdToUtc(jd: number): string {
  return isoFromJd(jd).replace("T", " ");
}

/** The gap between a date and the chart, in words: "26.3 years after the chart". */
export function describeOffset(deltaDays: number): string {
  const min = Math.round(Math.abs(deltaDays) * 1440);
  if (min < 1) return "The date of the chart";
  const amount = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  const days = Math.floor(min / 1440);
  const hours = Math.floor((min % 1440) / 60);
  const parts =
    days >= 365 ? [`${(min / (365.25 * 1440)).toFixed(1)} years`]
    : days ? [amount(days, "day"), hours ? amount(hours, "hour") : ""]
    : [hours ? amount(hours, "hour") : "", min % 60 ? amount(min % 60, "minute") : ""];
  return `${parts.filter(Boolean).join(" ")} ${deltaDays > 0 ? "after" : "before"} the chart`;
}

/** Twilight regime label from topocentric solar altitude in degrees. */
export function twilightRegime(sunAltDeg: number): string {
  if (sunAltDeg >= 0) return "daylight";
  if (sunAltDeg >= -6) return "civil twilight";
  if (sunAltDeg >= -12) return "nautical twilight";
  if (sunAltDeg >= -18) return "astronomical twilight";
  return "night";
}

/** Motion regime label from daily ecliptic speed in degrees/day. */
export function speedRegime(speedDegPerDay: number | undefined, retrograde?: boolean): string {
  if (speedDegPerDay == null || !Number.isFinite(speedDegPerDay)) {
    return retrograde ? "retrograde" : "direct";
  }
  const abs = Math.abs(speedDegPerDay);
  if (abs < 0.02) return "stationary";
  return speedDegPerDay < 0 || retrograde ? "retrograde" : "direct";
}

export const DEFAULT_FORM: Constraint[] = [
  { kind: "sign", body: "sun", sign: 0 },
  { kind: "sign", body: "moon", sign: 3 },
  { kind: "aspect", a: "mars", b: "saturn", angle: 90 },
];

export function birthShareOf(opts: {
  t: string; la: string; lo: string; h: HouseSystem; z: Zodiac;
  n?: string; trad: Tradition; kundli: KundliStyle; timeUnknown: boolean;
}): BirthShare {
  const s: BirthShare = { v: 1, t: opts.t, la: opts.la, lo: opts.lo, h: opts.h, z: opts.z, trad: opts.trad, kundli: opts.kundli };
  if (opts.n?.trim()) s.n = opts.n.trim();
  if (opts.timeUnknown) s.time = "unknown";
  return s;
}

export function formShareOf(constraints: Constraint[], n?: string): FormShare {
  const s: FormShare = { v: 2, kind: "form", constraints };
  if (n?.trim()) s.n = n.trim();
  return s;
}

/** Aries-fixed wheel for a compiled form: no natal houses, dummy equal cusps. */
export function formAsWheel(longitudes: Record<string, number>): WheelChart {
  const bodies: WheelChart["bodies"] = {};
  for (const [k, lon] of Object.entries(longitudes)) bodies[k] = { lon };
  const aspects = findAspects(
    Object.fromEntries(Object.entries(longitudes).map(([k, lon]) => [k, { lon }])) as Parameters<typeof findAspects>[0],
  );
  return {
    bodies,
    angles: { asc: 0, mc: 90 },
    cusps: Array.from({ length: 12 }, (_, i) => i * 30),
    aspects,
  };
}

/** Solar-arc directed copy of a natal chart (same aspects; angles and bodies + arc). */
export function directedChart(natal: Chart, arc: number): Chart {
  const shift = (lon: number) => mod(lon + arc, 360);
  const bodies = Object.fromEntries(
    Object.entries(natal.bodies).map(([k, p]) => {
      if (!p) return [k, p];
      const lon = shift(p.lon);
      return [k, { ...p, lon, sign: SIGNS[Math.floor(lon / 30) % 12], signDeg: mod(lon, 30) }];
    }),
  ) as Chart["bodies"];
  return {
    ...natal,
    bodies,
    angles: {
      ...natal.angles,
      asc: shift(natal.angles.asc),
      mc: shift(natal.angles.mc),
      vertex: shift(natal.angles.vertex),
      eastPoint: shift(natal.angles.eastPoint),
    },
    cusps: natal.cusps.map(shift),
  };
}

export interface RisingWindow {
  sign: number;
  signName: string;
  startJd: number;
  endJd: number;
  midJd: number;
  ascMid: number;
  mcMid: number;
}

/** ASC sign-change windows across a UTC day, same loop as MCP rectification_grid. */
export function risingWindows(
  engine: Engine, dateIso: string, lat: number, lon: number,
  stepMin = 20, windowStartHour = 0, windowEndHour = 24,
): RisingWindow[] {
  const date = parseIso(dateIso);
  if (!date) return [];
  const { y, mo, d: day } = date;
  type Sample = { jd: number; sign: number; asc: number; mc: number };
  const samples: Sample[] = [];
  for (let m = windowStartHour * 60; m < windowEndHour * 60; m += stepMin) {
    const jd = julianDay(y, mo, day, 0, m, 0);
    const c = engine.chartAt(jd, lat, lon, { houseSystem: "whole_sign" });
    samples.push({
      jd, sign: Math.floor(mod(c.angles.asc, 360) / 30),
      asc: c.angles.asc, mc: c.angles.mc,
    });
  }
  if (!samples.length) return [];
  const out: RisingWindow[] = [];
  let i = 0;
  while (i < samples.length) {
    const sign = samples[i].sign;
    let j = i;
    while (j + 1 < samples.length && samples[j + 1].sign === sign) j++;
    const start = samples[i], end = samples[j];
    const mid = samples[Math.floor((i + j) / 2)];
    out.push({
      sign, signName: SIGNS[sign],
      startJd: start.jd, endJd: end.jd, midJd: mid.jd,
      ascMid: mid.asc, mcMid: mid.mc,
    });
    i = j + 1;
  }
  return out;
}

export const CLASSICAL = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn"] as const;
export const MAP_BODIES = [
  "sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn",
  "uranus", "neptune", "pluto", "chiron", "true_node",
] as const;
export const MAP_ANGLES = ["mc", "ic", "asc", "dsc"] as const;
export type MapAngle = (typeof MAP_ANGLES)[number];

export const HELIO_BODIES = [
  "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto", "chiron",
] as const;

export const PHENO_BODIES = [
  "sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto",
] as const;

/** Extra body ids beyond the default natal set, once packs (or synthetics) are on the engine. */
export function extraBodyIds(engine: Engine): BodyId[] {
  const core = new Set<string>(BODIES);
  return engine.bodies().filter((b) => !core.has(b));
}

/** The 24 planetary hours of the civil day that contains `jd`, sunrise to next sunrise. */
export function hoursOfDay(engine: Engine, jd: number, lat: number, lon: number) {
  const now = planetaryHour(engine, jd, lat, lon);
  if (!now) return [];
  let h = now;
  while (h.hour > 1) {
    const prev = planetaryHour(engine, h.start - 1e-5, lat, lon);
    if (!prev || prev.start >= h.start) break;
    h = prev;
  }
  const out = [h];
  for (let i = 0; i < 23; i++) {
    const next = planetaryHour(engine, h.end + 1e-5, lat, lon);
    if (!next) break;
    h = next;
    out.push(h);
  }
  return out;
}

/** Chart-defining params shared by Playground widget figures. */
export interface PlaygroundChartParams {
  instant: { y: number; mo: number; d: number; h: number; mi: number; s: number };
  place: { latDeg: number; lonEastDeg: number; label?: string };
  houseSystem?: HouseSystem;
}

/** UT civil fields for widget `ChartParams`, from the chart's Julian Day. */
export function playgroundChartParams(
  jdUt: number,
  latDeg: number,
  lonEastDeg: number,
  houseSystem: HouseSystem,
  placeLabel?: string,
): PlaygroundChartParams {
  const { y, mo, d, h, mi } = parseIso(isoFromJd(jdUt))!;
  return {
    instant: { y, mo, d, h, mi, s: 0 },
    place: { latDeg, lonEastDeg, ...(placeLabel ? { label: placeLabel } : {}) },
    houseSystem,
  };
}
