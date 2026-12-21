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
interface Row {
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
interface Payload {
  source: { url: string; retrieved: string };
  rows: Row[];
}

type TestFilter = "T1" | "T2" | "T3" | "other";
const TESTS: { id: TestFilter; label: string }[] = [
  { id: "T1", label: "Venus by day" },
  { id: "T2", label: "Meteor storms" },
  { id: "T3", label: "Named regions" },
  { id: "other", label: "Other dated records" },
];
const VERDICTS = ["all", "consistent", "inconsistent", "inconclusive"] as const;
const PAGE = 120;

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

function checkText(r: Row): string {
  const n = r.numbers;
  switch (r.test) {
    case "T1":
      return n.margin === -99
        ? `Venus ${n.elongation}° from the Sun`
        : `margin ${Number(n.margin) > 0 ? "+" : ""}${n.margin} mag · ${n.elongation}° from the Sun`;
    case "T2":
      return `Sun at ${n.sunLonJ2000}° (J2000) · ${n.shower} ${n.offset}° off`;
    case "T3":
      return `${n.region}: ${n.maxDarkAlt ?? "never"}° up after dark · ${n.solarElongation}° from the Sun`;
    default:
      return "";
  }
}

const verdictClass: Record<Row["verdict"], string> = {
  consistent: "badge badge--ok",
  inconsistent: "badge badge--bad",
  inconclusive: "badge badge--warm",
  untested: "badge badge--muted",
};

// ------------------------------------------------------------------ island

export default function GuestStarsIsland() {
  const engine = useMemo(() => new Engine(embeddedData), []);
  const [data, setData] = useState<Payload | null>(null);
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
        return r.json() as Promise<Payload>;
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
    if (!data) return null;
    return data.rows.find((r) => r.id === selectedId) ?? filtered[0] ?? null;
  }, [data, selectedId, filtered]);

  if (error) return <p className="small badge badge--bad">Could not load the records: {error}</p>;
  if (!data) return <p className="dim small">Loading the Guest Stars records…</p>;

  const counts = (id: TestFilter) =>
    data.rows.filter((r) => (id === "other" ? r.test === null : r.test === id)).length;

  return (
    <div className="stack">
      {selected ? <SkyFrame engine={engine} row={selected} /> : null}

      <div className="preset-bar" role="group" aria-label="Test">
        {TESTS.map((t) => (
          <button key={t.id} type="button" className="chip" aria-pressed={test === t.id}
            onClick={() => { setTest(t.id); setSelectedId(null); }}>
            {t.label} <span className="mute">{counts(t.id)}</span>
          </button>
        ))}
      </div>
      <div className="controls">
        <label className="field">
          <span className="field__label">verdict</span>
          <select className="control" value={verdict}
            onChange={(e) => setVerdict(e.target.value as (typeof VERDICTS)[number])} aria-label="Filter by verdict">
            {VERDICTS.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field__label">search</span>
          <input className="control" value={query} placeholder="year, place, words"
            onChange={(e) => setQuery(e.target.value)} aria-label="Search records" />
        </label>
      </div>

      <div className="table-scroll" tabIndex={0} style={{ maxHeight: "28rem", overflowY: "auto" }}>
        <table className="data-table data-table--interactive">
          <thead>
            <tr>
              <th>Date</th>
              <th>Record</th>
              <th>Observer</th>
              <th>Caelus check</th>
              <th>Verdict</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, shown).map((r) => (
              <tr key={r.id}
                data-selected={selected?.id === r.id ? "true" : undefined}
                onClick={() => setSelectedId(r.id)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedId(r.id); } }}
                tabIndex={0}
                aria-label={`${yearLabel(r.year)} ${r.when}: ${r.title}. Show this sky.`}>
                <td className="mono small">{yearLabel(r.year)} {r.when}</td>
                <td>{r.title} <span className="mute small">({r.type})</span></td>
                <td className="small">{r.site}</td>
                <td className="mono small mute">{checkText(r)}</td>
                <td><span className={verdictClass[r.verdict]}>{r.verdict}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 ? <p className="dim small">No records match.</p> : null}
      {filtered.length > shown ? (
        <button type="button" className="btn btn-sm btn-ghost mono" onClick={() => setShown((s) => s + PAGE)}>
          Show more ({filtered.length - shown} left)
        </button>
      ) : null}
      <p className="dim small">
        Records from <a href={GUEST_STARS} target="_blank" rel="noreferrer">Guest Stars</a> by{" "}
        <a href={AUTHOR_X} target="_blank" rel="noreferrer">@spallingerrer</a>,
        snapshot of {data.source.retrieved}. Read each record&apos;s full text and sources there.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ sky

const W = 1024;
const H = 520;

function SkyFrame({ engine, row }: { engine: Engine; row: Row }) {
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
    return { ...p, alt };
  }, [engine, region, view, scene, row]);

  if ("error" in view) return <p className="small badge badge--bad">{view.error}</p>;
  const { result, outline } = view;
  const { sky, bodies, overlays } = result;
  const dotR = H * 0.012;

  return (
    <figure className="tile">
      <div className="tile__h">
        <b>{yearLabel(row.year)} {row.when}</b>
        <span>{row.title}</span>
        <i><span className={verdictClass[row.verdict]}>{row.test ? `${row.test} ${row.verdict}` : "not tested"}</span></i>
      </div>
      <div className="tile__b tile__b--flush">
        <div className="viz-stage viz-stage--wide">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img"
            aria-label={`Sky over ${row.site} for ${row.title}, aimed ${result.aim.compass} at ${result.aim.altitudeDeg} degrees`}>
            <rect x={0} y={0} width={W} height={H}
              fill={sky.twilight === "day" ? "var(--panel, var(--bg))" : "var(--panel-inset, var(--bg))"} />
            {overlays?.constellations?.lines.map((ln, i) => (
              <polyline key={`c${i}`} points={ln.points.map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none" stroke="var(--wheel-meridian, var(--accent))" strokeOpacity={0.35} strokeWidth={1.4} />
            ))}
            {overlays?.ecliptic?.map((ln, i) => (
              <polyline key={`e${i}`} points={ln.points.map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none" stroke="var(--wheel-ecliptic, var(--warm))" strokeOpacity={0.7} strokeWidth={1.6}
                strokeDasharray="10 7" />
            ))}
            {overlays?.constellations?.labels.map((m, i) => (
              <text key={`l${i}`} x={m.x} y={m.y} fill="var(--dim)" opacity={0.75} textAnchor="middle"
                fontSize={13} fontFamily="var(--mono, monospace)">{m.text}</text>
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
              <text x={regionLabel.x} y={regionLabel.y - 8} fill="var(--accent)" textAnchor="middle"
                fontSize={16} fontFamily="var(--mono, monospace)">{region.name}</text>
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
                  <title>{`${b.name}${b.magnitude !== null ? ` · mag ${b.magnitude}` : ""}`}</title>
                  {hit ? <circle cx={b.x} cy={b.y} r={r + 12} fill="none" stroke="var(--accent)" strokeWidth={2.5} /> : null}
                  <circle cx={b.x} cy={b.y} r={r}
                    fill={isStar ? "var(--text)" : WHEEL_PLANET_COLORS[b.id] ?? "var(--accent)"}
                    opacity={isStar ? 0.75 : b.nakedEye ? 0.95 : 0.45} />
                  {!isStar ? (
                    <text x={b.x + r + 6} y={b.y + 5} fill="var(--text)" fontSize={15}
                      fontFamily="var(--mono, monospace)">{b.name}</text>
                  ) : null}
                </g>
              );
            })}
            <text x={12} y={24} fill="var(--dim)" fontSize={14} fontFamily="var(--mono, monospace)">
              {`${result.aim.compass} ${result.aim.azimuthDeg}° · alt ${result.aim.altitudeDeg}° · ${result.lens.hfovDeg}°×${result.lens.vfovDeg}°`}
            </text>
          </svg>
        </div>
      </div>
      <div className="telemetry">
        <div className="telemetry__item">
          <span className="telemetry__label">Observer</span>
          <span className="telemetry__val">{row.site} ({row.lat.toFixed(2)}°, {row.lon.toFixed(2)}°)</span>
        </div>
        <div className="telemetry__item">
          <span className="telemetry__label">Instant</span>
          <span className="telemetry__val">{localTime(scene.jd, row.lon)}</span>
        </div>
        <div className="telemetry__item">
          <span className="telemetry__label">Sky</span>
          <span className="telemetry__val">{sky.twilight} · Sun {sky.sunAltitudeDeg}° · limit m{sky.limitingMag}</span>
        </div>
        <div className="telemetry__item">
          <span className="telemetry__label">Moon</span>
          <span className="telemetry__val">
            {sky.moonIllum !== null ? `${Math.round(sky.moonIllum * 100)}% lit` : "n/a"}
            {sky.moonAltitudeDeg !== null ? ` · ${sky.moonAltitudeDeg}°` : ""}
          </span>
        </div>
        {row.test ? (
          <div className="telemetry__item">
            <span className="telemetry__label">Check</span>
            <span className="telemetry__val">{checkText(row)}</span>
          </div>
        ) : null}
      </div>
      <figcaption className="tile__f dim small">
        {row.cultures.join(", ")} record{row.grade ? `, graded ${row.grade}` : ""}. Sources:{" "}
        {row.cites.length
          ? row.cites.map((c, i) => (
            <span key={`${c.text}-${i}`}>
              {i ? "; " : ""}
              {c.url ? <a href={c.url} target="_blank" rel="noreferrer">{c.text}</a> : c.text}
            </span>
          ))
          : row.source}
        . Via{" "}
        <a href={GUEST_STARS} target="_blank" rel="noreferrer">Guest Stars</a> by{" "}
        <a href={AUTHOR_X} target="_blank" rel="noreferrer">@spallingerrer</a>.
      </figcaption>
    </figure>
  );
}
