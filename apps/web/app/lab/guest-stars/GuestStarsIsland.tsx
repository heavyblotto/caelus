"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Engine,
  azAlt,
  calendarDate,
  jdTT,
  precessEcliptic,
  skyPlacer,
  skyView,
  type SkyViewResult,
} from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { WHEEL_PLANET_COLORS } from "../../../lib/wheelTheme";

const GUEST_STARS = "https://guillochon.github.io/guest-stars/";
const AUTHOR_X = "https://x.com/spallingerrer";
const DATA_URL = "/demos/guest-stars.json";

interface Region { name: string; ra: number; dec: number; r: number }
interface Scene { jd: number; aimAz: number; aimAlt: number; target?: string; region?: Region | null }
export interface GuestStarRow {
  id: number;
  year: number;
  when: string;
  type: string;
  cultures: string[];
  title: string;
  grade: string | null;
  source: string;
  cites: { text: string; url: string | null }[];
  site: string;
  lat: number;
  lon: number;
  precision: string;
  test: "T1" | "T2" | "T3" | null;
  verdict: "consistent" | "inconsistent" | "inconclusive" | "untested";
  numbers: Record<string, string | number | null>;
  scene: Scene;
}
export interface GuestStarsPayload {
  source: { url: string; retrieved: string };
  rows: GuestStarRow[];
}

type TestFilter = "T1" | "T2" | "T3" | "other";
const TESTS: { id: TestFilter; label: string }[] = [
  { id: "T1", label: "Venus by day" },
  { id: "T2", label: "Meteor storms" },
  { id: "T3", label: "Named regions" },
  { id: "other", label: "Other dated records" },
];
const VERDICTS = ["all", "consistent", "inconsistent", "inconclusive"] as const;
const PAGE = 40;

// ------------------------------------------------------------------ helpers

const DEG = Math.PI / 180;
const J2000 = 2451545.0;
const EPS_J2000 = 23.4392911 * DEG;

/** Azimuth and true altitude (deg) of a J2000 RA/Dec point, precessed to date. */
function azAltJ2000(engine: Engine, ra: number, dec: number, jdUt: number, lat: number, lon: number) {
  const a = ra * DEG;
  const d = dec * DEG;
  const l = Math.atan2(Math.sin(a) * Math.cos(EPS_J2000) + Math.tan(d) * Math.sin(EPS_J2000), Math.cos(a));
  const b = Math.asin(Math.sin(d) * Math.cos(EPS_J2000) - Math.cos(d) * Math.sin(EPS_J2000) * Math.sin(a));
  const [l2, b2] = precessEcliptic(l, b, J2000, jdTT(jdUt));
  return azAlt(engine.data, l2 / DEG, b2 / DEG, jdUt, lat, lon);
}

/** Points on a small circle of radius r (deg) around a J2000 RA/Dec. */
function circleJ2000(ra: number, dec: number, r: number, n = 48): [number, number][] {
  const d0 = dec * DEG;
  const rr = r * DEG;
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 * Math.PI;
    const dec2 = Math.asin(Math.sin(d0) * Math.cos(rr) + Math.cos(d0) * Math.sin(rr) * Math.cos(t));
    const dra = Math.atan2(Math.sin(t) * Math.sin(rr) * Math.cos(d0), Math.cos(rr) - Math.sin(d0) * Math.sin(dec2));
    out.push([ra + dra / DEG, dec2 / DEG]);
  }
  return out;
}

const yearLabel = (y: number) => (y < 0 ? `${-y} BCE` : `${y}`);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Local mean time of a JD (UT) at a longitude, in the calendar then in force. */
function localTime(jdUt: number, lon: number): string {
  const jdLocal = jdUt + lon / 360;
  const julian = jdLocal < 2299160.5;
  const c = calendarDate(jdLocal, julian ? "julian" : "gregorian");
  const hh = Math.floor(c.hour);
  const mm = Math.round((c.hour - hh) * 60);
  const h = mm === 60 ? hh + 1 : hh;
  const m = mm === 60 ? 0 : mm;
  const y = c.year <= 0 ? `${1 - c.year} BCE` : `${c.year}`;
  return `${c.day} ${MONTHS[c.month - 1]} ${y} ${julian ? "(Julian)" : "(Gregorian)"}, ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} local`;
}

function checkText(r: GuestStarRow): string {
  const n = r.numbers;
  switch (r.test) {
    case "T1":
      return n.margin === -99
        ? `Venus ${n.elongation}° from the Sun`
        : `margin ${Number(n.margin) > 0 ? "+" : ""}${n.margin} mag, ${n.elongation}° from the Sun`;
    case "T2":
      return `Sun at ${n.sunLonJ2000}° (J2000), ${n.shower} ${n.offset}° off`;
    case "T3":
      return `${n.region}: ${n.maxDarkAlt ?? "never"}° up after dark, ${n.solarElongation}° from the Sun`;
    default:
      return "";
  }
}

// ------------------------------------------------------------------ island

type GuestStarsIslandProps = {
  /** The record drawn first, so the sky is on the page before the full list loads. */
  first: GuestStarRow;
  retrieved: string;
};

export default function GuestStarsIsland({ first, retrieved }: GuestStarsIslandProps) {
  const engine = useMemo(() => new Engine(embeddedData), []);
  const [data, setData] = useState<GuestStarsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<TestFilter>("T2");
  const [verdict, setVerdict] = useState<(typeof VERDICTS)[number]>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(DATA_URL)
      .then((r) => {
        if (!r.ok) throw new Error(`${DATA_URL}: HTTP ${r.status}`);
        return r.json() as Promise<GuestStarsPayload>;
      })
      .then((d) => { if (alive) setData(d); })
      .catch((e: Error) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.rows.filter((r) => {
      if (test === "other" ? r.test !== null : r.test !== test) return false;
      if (verdict !== "all" && r.verdict !== verdict) return false;
      if (!q) return true;
      return `${yearLabel(r.year)} ${r.when} ${r.title} ${r.site} ${r.cultures.join(" ")} ${r.type}`
        .toLowerCase().includes(q);
    });
  }, [data, test, verdict, query]);

  useEffect(() => { setShown(PAGE); }, [test, verdict, query]);

  const selected = useMemo(() => {
    if (!data) return first;
    return data.rows.find((r) => r.id === selectedId) ?? filtered[0] ?? first;
  }, [data, selectedId, filtered, first]);

  const counts = (id: TestFilter) =>
    (data?.rows ?? []).filter((r) => (id === "other" ? r.test === null : r.test === id)).length;

  return (
    <div className="ev-guest">
      <SkyFrame engine={engine} row={selected} />

      <div className="ev-guest__pick">
        <div className="preset-bar" role="group" aria-label="Record category">
          {TESTS.map((t) => (
            <button key={t.id} type="button" className="chip" aria-pressed={test === t.id}
              onClick={() => { setTest(t.id); setSelectedId(null); }}>
              {t.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="field__label">Verdict</span>
          <select className="control" value={verdict}
            onChange={(e) => setVerdict(e.target.value as (typeof VERDICTS)[number])}>
            {VERDICTS.map((v) => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Search</span>
          <input className="control" value={query} placeholder="Year, city, or keyword"
            onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      <div className="table-scroll ev-guest__list" tabIndex={0} role="region" aria-label="Records">
        <table className="data-table data-table--interactive">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Record</th>
              <th scope="col">Observer</th>
              <th scope="col">Computed sky</th>
              <th scope="col">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, shown).map((r) => (
              <tr key={r.id} data-selected={selected.id === r.id ? "true" : undefined}
                onClick={() => setSelectedId(r.id)}>
                <td className="num">
                  <button type="button" className="ev-guest__open" aria-pressed={selected.id === r.id}
                    aria-label={`Show the sky of ${yearLabel(r.year)} ${r.when}: ${r.title}`}>
                    {yearLabel(r.year)} {r.when}
                  </button>
                </td>
                <td>{r.title} ({r.type})</td>
                <td>{r.site}</td>
                <td>{checkText(r)}</td>
                <td>{r.verdict}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {error ? <p role="alert">Could not load the records ({error}). Reload the page to try again.</p> : null}
        {!data && !error ? <p role="status">Loading historical records...</p> : null}
        {data && filtered.length === 0 ? <p role="status">No records match your current filters.</p> : null}
      </div>
      {filtered.length > shown ? (
        <button type="button" className="btn btn-sm btn-ghost ev-guest__more" onClick={() => setShown((n) => n + PAGE)}>
          Show {Math.min(PAGE, filtered.length - shown)} more records
        </button>
      ) : null}
      <p className="caption">
        Records from <a href={GUEST_STARS}>Guest Stars</a> by <a href={AUTHOR_X}>@spallingerrer</a>, retrieved{" "}
        {data?.source.retrieved ?? retrieved}. Visit Guest Stars to read each record&apos;s full text and historical sources.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ sky

const SKY_STATE: Record<string, string> = {
  day: "Daylight",
  civil: "Civil twilight",
  nautical: "Nautical twilight",
  astronomical: "Astronomical twilight",
  night: "Night",
};

const W = 1024;
const H = 520;

function SkyFrame({ engine, row }: { engine: Engine; row: GuestStarRow }) {
  const { scene } = row;
  const region = scene.region ?? null;

  const view = useMemo<{ result: SkyViewResult; outline: string[] } | { error: string }>(() => {
    try {
      const result = skyView(engine, scene.jd, {
        observer: { lat: row.lat, lonEast: row.lon },
        aim: { azimuth: scene.aimAz, altitude: scene.aimAlt },
        lens: "wide",
        image: { width: W, height: H },
      }, {
        overlays: { ecliptic: true, constellations: true },
        maxStarMag: 4.5,
        maxStars: 400,
      });
      const outline: string[] = [];
      if (region) {
        const place = skyPlacer(scene.aimAz, scene.aimAlt, result.lens, W, H);
        let seg: string[] = [];
        for (const [ra, dec] of circleJ2000(region.ra, region.dec, Math.max(region.r, 1.5))) {
          const [az, alt] = azAltJ2000(engine, ra, dec, scene.jd, row.lat, row.lon);
          const p = place(az, alt);
          if (Number.isFinite(p.x) && Number.isFinite(p.y)) seg.push(`${p.x},${p.y}`);
          else if (seg.length) { outline.push(seg.join(" ")); seg = []; }
        }
        if (seg.length) outline.push(seg.join(" "));
      }
      return { result, outline };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [engine, row, scene, region]);

  const regionLabel = useMemo(() => {
    if (!region || "error" in view) return null;
    const [az, alt] = azAltJ2000(engine, region.ra, region.dec, scene.jd, row.lat, row.lon);
    const p = skyPlacer(scene.aimAz, scene.aimAlt, view.result.lens, W, H)(az, alt);
    // Above the outline when it is drawn, so the words do not cross it.
    const ys = view.outline.flatMap((pts) => pts.split(" ").map((q) => Number(q.split(",")[1])));
    return { ...p, alt, top: Math.max(24, ys.length ? Math.min(...ys) : p.y) };
  }, [engine, region, view, scene, row]);

  if ("error" in view) return <p role="alert">Could not render this sky view: {view.error}</p>;
  const { result, outline } = view;
  const { sky, bodies, overlays } = result;
  const dotR = H * 0.012;

  return (
    <figure className="figure" data-figure="">
      <div className="ev-sky">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img"
            aria-label={`Sky over ${row.site} for ${row.title}, aimed ${result.aim.compass} at ${result.aim.altitudeDeg} degrees`}>
            <rect x={0} y={0} width={W} height={H}
              fill={sky.twilight === "day" ? "var(--panel, var(--bg))" : "var(--panel-inset, var(--bg))"} />
            {overlays?.constellations?.lines.map((ln, i) => (
              <polyline key={`c${i}`} points={ln.points.map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none" stroke="var(--faint)" strokeOpacity={0.45} strokeWidth={1.4} />
            ))}
            {overlays?.ecliptic?.map((ln, i) => (
              <polyline key={`e${i}`} points={ln.points.map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none" stroke="var(--wheel-ecliptic, var(--warm))" strokeOpacity={0.7} strokeWidth={1.6}
                strokeDasharray="10 7" />
            ))}
            {overlays?.constellations?.labels.map((m, i) => (
              <text key={`l${i}`} className="ev-sky__figure" x={m.x} y={m.y} fill="var(--dim)" opacity={0.75} textAnchor="middle"
                fontSize={15}>{m.text}</text>
            ))}
            {sky.horizonY !== null && sky.horizonY >= 0 && sky.horizonY <= H ? (
              <g>
                <rect x={0} y={sky.horizonY} width={W} height={H - sky.horizonY} fill="var(--bg)" opacity={0.85} />
                <line x1={0} y1={sky.horizonY} x2={W} y2={sky.horizonY}
                  stroke="var(--wheel-horizon, var(--dim))" strokeWidth={1.5} strokeDasharray="10 8" />
              </g>
            ) : null}
            {outline.map((pts, i) => (
              <polyline key={`r${i}`} points={pts} fill="var(--accent)" fillOpacity={0.08}
                stroke="var(--accent)" strokeWidth={2.2} strokeDasharray="6 5" />
            ))}
            {region && regionLabel?.inFrame ? (
              <text x={regionLabel.x} y={regionLabel.top - 10} fill="var(--accent)" textAnchor="middle"
                fontSize={16}>{region.name}</text>
            ) : null}
            {bodies.map((b) => {
              const isStar = b.id.startsWith("star:");
              const mag = b.magnitude ?? 3;
              const r = isStar
                ? Math.max(1, 3.4 - 0.55 * mag)
                : b.id === "sun" || b.id === "moon" ? Math.max(b.sizePx / 2, dotR) : dotR * 0.75;
              const hit = scene.target === b.id;
              return (
                <g key={b.id}>
                  <title>{`${b.name}${b.magnitude !== null ? `, magnitude ${b.magnitude}` : ""}`}</title>
                  {hit ? <circle cx={b.x} cy={b.y} r={r + 12} fill="none" stroke="var(--accent)" strokeWidth={2.5} /> : null}
                  <circle cx={b.x} cy={b.y} r={r}
                    fill={isStar ? "var(--text)" : WHEEL_PLANET_COLORS[b.id] ?? "var(--accent)"}
                    opacity={isStar ? 0.75 : b.nakedEye ? 0.95 : 0.45} />
                  {!isStar ? (
                    <text x={b.x + r + 6} y={b.y + 5} fill="var(--text)" fontSize={15} >{b.name}</text>
                  ) : null}
                </g>
              );
            })}
          </svg>
      </div>
      <dl className="ev-facts">
        <div>
          <dt>Observer</dt>
          <dd>{row.site} ({row.lat.toFixed(2)}°, {row.lon.toFixed(2)}°)</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{localTime(scene.jd, row.lon)}</dd>
        </div>
        <div>
          <dt>View</dt>
          <dd>
            Facing {result.aim.compass} ({result.aim.azimuthDeg}°), {result.aim.altitudeDeg}° up, {result.lens.hfovDeg}°
            by {result.lens.vfovDeg}°
          </dd>
        </div>
        <div>
          <dt>Sky</dt>
          <dd>
            {SKY_STATE[sky.twilight] ?? sky.twilight}, Sun at {sky.sunAltitudeDeg}°, faintest star {sky.limitingMag} mag
          </dd>
        </div>
        <div>
          <dt>Moon</dt>
          <dd>
            {sky.moonIllum !== null ? `${Math.round(sky.moonIllum * 100)}% lit` : "Not computed"}
            {sky.moonAltitudeDeg !== null ? `, at ${sky.moonAltitudeDeg}°` : ""}
          </dd>
        </div>
        {row.test ? (
          <div>
            <dt>Check</dt>
            <dd>{checkText(row)}: {row.verdict}</dd>
          </div>
        ) : null}
      </dl>
      <figcaption className="caption">
        {yearLabel(row.year)} {row.when}, {row.title} ({row.cultures.join(", ")}
        {row.grade ? `, graded ${row.grade}` : ""}). Sources:{" "}
        {row.cites.length
          ? row.cites.map((c, i) => (
            <span key={`${c.text}-${i}`}>
              {i ? "; " : ""}
              {c.url ? <a href={c.url}>{c.text}</a> : c.text}
            </span>
          ))
          : row.source}
        .
      </figcaption>
    </figure>
  );
}
