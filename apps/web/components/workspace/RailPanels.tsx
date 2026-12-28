"use client";

import { useMemo, useState } from "react";
import {
  BODIES, EXTRA_BODIES, SIGNS, VARGA_DIVISIONS, HERMETIC_LOTS,
  fmtLon, nakshatra, vimshottariActive, vimshottariDashas,
  yoginiDashas, yoginiActive, ashtottariDashas, ashtottariActive,
  varga, vargaChart, detectYogas, rajaYogas, dhanaYogas, kemadruma,
  lots, dignityScore, almuten, chartSignature, angularity, pheno, azAlt,
  detectPatterns, profectionAt, firdariaAt, zrAt, zrRelease, primaryDirections,
  mundaneDirections, returns, transitAspects, harmonicChart, antiscion, contraAntiscion,
  gauquelinSector, outOfBounds, declinationAspects, starParans,
  ephemeris, when, aspect, inSign, retrograde, allOf, anyOf, notOf,
  lunarPhases, stations, solarEclipses, lunarEclipses, crossings, riseSet,
  solarEclipseLocal, lunarEclipseLocal, solarEclipseWhere, solarEclipseLimits,
  compileForm, searchConfigurations, chartFeatures,
  synastryAspects, synastryOverlays, compositeLongitudes, compositePlacements,
  davisonParams, midpointLon, counterfactual,
  rankMoments, aspectBetween, voidOfCourse, solarPhase,
  planetaryHour, registerSyntheticSystem, DEFAULT_ORBS, findAspects,
  type BodyId, type Chart, type Constraint, type Engine, type HouseSystem, type Zodiac,
} from "caelus";
import { ChartWheel, Kundli, type WheelChart } from "caelus-wheel";
import { Measured } from "caelus-widgets/measured";
import DeclinationTab from "../DeclinationTab";
import StarsTab from "../StarsTab";
import InsightsTab from "../InsightsTab";
import { WHEEL_LINE_COLORS, WHEEL_LINE_DASHES, WHEEL_THEME_PLOT, wheelLabelsAt, wheelThemeAt } from "../../lib/wheelTheme";
import {
  bodyName, isoFromJd, jdFromIso, readableIso, CLASSICAL, HELIO_BODIES, PHENO_BODIES,
  extraBodyIds, hoursOfDay, type ProgressMethod,
} from "./util";
import { InteractiveEphemerisGraph } from "./VizBridge";
import type { BirthShare, Share } from "../../lib/share";

const PHASE_LABEL: Record<string, string> = {
  new: "New Moon", first_quarter: "First Quarter", full: "Full Moon", last_quarter: "Last Quarter",
};

const PLACE_VIEWS = {
  summary: "Summary",
  declinations: "Declinations",
  stars: "Stars",
  gauquelin: "Gauquelin sectors",
  phenomena: "Brightness and phase",
  heliocentric: "Heliocentric",
} as const;
type PlaceView = keyof typeof PLACE_VIEWS;

export function PlacementsPanel({
  chart, engine, lat, lon, zodiac, extras, focus, onToggle,
}: {
  chart: Chart; engine: Engine; lat: number; lon: number; zodiac: Zodiac;
  extras: boolean;
  focus: { key: string; bodies: string[] } | null;
  onToggle: (key: string, bodies: string[]) => void;
}) {
  const [view, setView] = useState<PlaceView>("summary");
  const ids = useMemo(() => {
    const extra = extras
      ? [...new Set([...EXTRA_BODIES, ...extraBodyIds(engine)])]
      : [];
    return [...BODIES, ...extra].filter((b) => chart.bodies[b]);
  }, [chart, extras, engine]);

  const decl = useMemo(() => {
    if (view !== "declinations") return null;
    const bodies = ids.map((b) => {
      const p = chart.bodies[b]!;
      return { body: b, dec: p.dec, oob: outOfBounds(engine, b as BodyId, chart.jdUt) };
    });
    return { bodies, pairs: declinationAspects(engine, ids as BodyId[], chart.jdUt) };
  }, [chart, engine, ids, view]);

  const stars = useMemo(() => {
    if (view !== "stars" || !engine.data.fixedStars) return null;
    const catalog = engine.data.fixedStars.stars as Record<string, { mag: number }>;
    const bright = Object.entries(catalog).filter(([, s]) => s.mag <= 2.5).map(([n]) => n);
    const paran = Object.entries(catalog).filter(([, s]) => s.mag <= 1.5).map(([n]) => n);
    const starLons = bright.map((name) => ({ name, lon: engine.fixedStar(name, chart.jdUt).lon }));
    const hits: Array<{ body: string; star: string; orb: number }> = [];
    for (const b of ids) {
      const p = chart.bodies[b];
      if (!p) continue;
      for (const s of starLons) {
        const sep = Math.abs(((p.lon - s.lon + 180) % 360 + 360) % 360 - 180);
        if (sep <= 1) hits.push({ body: b, star: s.name, orb: Math.round(sep * 100) / 100 });
      }
    }
    const parans = starParans(engine, chart.jdUt, lat, paran, undefined, 12)
      .sort((x, y) => x.gap_min - y.gap_min).slice(0, 15);
    return { conjunctions: hits.sort((a, b) => a.orb - b.orb), parans };
  }, [chart, engine, ids, lat, view]);

  const insights = useMemo(() => {
    if (view !== "summary") return null;
    const sun = chart.bodies.sun;
    const sect: "day" | "night" = sun && sun.house >= 7 ? "day" : "night";
    const dignities = CLASSICAL.flatMap((p) => {
      const b = chart.bodies[p];
      return b ? [dignityScore(p, b.lon, sect)] : [];
    });
    return {
      patterns: detectPatterns(chart),
      signature: chartSignature(chart),
      dignities,
      lots: lots(engine, chart.jdUt, lat, lon, zodiac),
      profection: profectionAt(engine, chart.jdUt, Math.max(chart.jdUt, Date.now() / 86400000 + 2440587.5), lat, lon, zodiac),
      sect,
      almuten: almuten(chart.angles.asc, sect),
    };
  }, [chart, engine, lat, lon, zodiac, view]);

  const gaq = useMemo(() => {
    if (view !== "gauquelin") return null;
    return ids.map((b) => ({
      body: b,
      sector: gauquelinSector(engine, b as BodyId, chart.jdUt, lat, lon),
    }));
  }, [chart, engine, ids, lat, lon, view]);

  const phenoRows = useMemo(() => {
    if (view !== "phenomena") return null;
    return PHENO_BODIES.flatMap((b) => {
      const p = chart.bodies[b];
      if (!p) return [];
      try {
        const ph = pheno(engine, b as BodyId, chart.jdUt);
        const [az, alt] = azAlt(engine.data, p.lon, p.lat, chart.jdUt, lat, lon);
        return [{ body: b, ph, az, alt }];
      } catch { return []; }
    });
  }, [view, chart, engine, lat, lon]);

  const helioRows = useMemo(() => {
    if (view !== "heliocentric") return null;
    return HELIO_BODIES.flatMap((b) => {
      try {
        const p = engine.heliocentric(b, chart.jdUt);
        return [{ body: b, ...p }];
      } catch { return []; }
    });
  }, [view, chart, engine]);

  return (
    <div className="chart-parts">
      <div className="chips" role="group" aria-label="Placements view">
        {(Object.keys(PLACE_VIEWS) as PlaceView[]).map((v) => (
          <button key={v} type="button" className="chip" aria-pressed={view === v} onClick={() => setView(v)}>
            {PLACE_VIEWS[v]}
          </button>
        ))}
      </div>

      {view === "declinations" && decl && <DeclinationTab decl={decl} />}
      {view === "stars" && stars && <StarsTab stars={stars} />}

      {view === "gauquelin" && gaq && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Gauquelin sectors">
          <table>
            <thead>
              <tr><th scope="col">Body</th><th scope="col">Sector</th></tr>
            </thead>
            <tbody>
              {gaq.map((r) => (
                <tr key={r.body}>
                  <th scope="row">{bodyName(r.body)}</th>
                  <td>{r.sector == null ? "-" : r.sector.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "phenomena" && phenoRows && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Local sky phenomena">
          <table>
            <thead>
              <tr>
                <th scope="col">Body</th><th scope="col">Azimuth</th><th scope="col">Altitude</th>
                <th scope="col">Elongation</th><th scope="col">Phase</th><th scope="col">Magnitude</th>
              </tr>
            </thead>
            <tbody>
              {phenoRows.map((r) => (
                <tr key={r.body}>
                  <th scope="row">{bodyName(r.body)}</th>
                  <td>{r.az.toFixed(1)}°</td>
                  <td>{r.alt.toFixed(1)}°</td>
                  <td>{r.ph.elongation.toFixed(1)}°</td>
                  <td>{r.ph.phase.toFixed(2)}</td>
                  <td>{r.ph.magnitude.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "heliocentric" && helioRows && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Heliocentric positions">
          <table>
            <thead>
              <tr>
                <th scope="col">Body</th><th scope="col">Longitude</th><th scope="col">Latitude</th><th scope="col">Distance (AU)</th>
              </tr>
            </thead>
            <tbody>
              {helioRows.map((r) => (
                <tr key={r.body}>
                  <th scope="row">{bodyName(r.body)}</th>
                  <td>{fmtLon(r.lon)}</td>
                  <td>{r.lat.toFixed(2)}°</td>
                  <td>{r.dist.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {insights && (
        <InsightsTab insights={insights} focus={focus} onToggle={onToggle} />
      )}
    </div>
  );
}

export function VedicPanel({
  engine, chart, natalJd, targetJd, zodiac, advanced, lat, lon,
}: {
  engine: Engine; chart: Chart; natalJd: number; targetJd: number;
  zodiac: Zodiac; advanced: boolean; lat: number; lon: number;
}) {
  const sidZ: Zodiac = zodiac.startsWith("sidereal") ? zodiac : "sidereal:lahiri";
  const moonLon = engine.longitude("moon", natalJd, { zodiac: sidZ });
  const moonNak = nakshatra(moonLon);
  const dasha = vimshottariActive(moonLon, natalJd, targetJd);
  const vm = advanced ? vimshottariDashas(moonLon, natalJd, 2) : null;
  const yg = advanced ? yoginiDashas(moonLon, natalJd, 2) : null;
  const as = advanced ? ashtottariDashas(moonLon, natalJd, 2) : null;
  const yoginiNow = yoginiActive(moonLon, natalJd, targetJd);
  const ashtNow = ashtottariActive(moonLon, natalJd, targetJd);
  const signs: Record<string, number> = {};
  for (const b of CLASSICAL) {
    signs[b] = Math.floor(mod360(engine.longitude(b as BodyId, natalJd, { zodiac: sidZ })) / 30);
  }
  const sidAsc = Math.floor(mod360(
    engine.chartAt(natalJd, lat, lon, { houseSystem: "whole_sign", zodiac: sidZ }).angles.asc,
  ) / 30);
  const d9 = advanced ? vargaAsKundli(engine, natalJd, 9, lat, lon, sidZ) : null;
  const yogas = detectYogas(signs, sidAsc);
  const raja = rajaYogas(signs, sidAsc);
  const dhana = dhanaYogas(signs, sidAsc);
  const kema = kemadruma(signs);
  const vargas = advanced
    ? VARGA_DIVISIONS.map((n) => ({ n, chart: vargaChart(engine, natalJd, n, undefined, sidZ) }))
    : [
        { n: 1 as const, chart: vargaChart(engine, natalJd, 1, undefined, sidZ) },
        { n: 9 as const, chart: vargaChart(engine, natalJd, 9, undefined, sidZ) },
      ];

  return (
    <div className="chart-parts">
      <dl className="chart-facts">
        <div>
          <dt>Moon&rsquo;s nakshatra</dt>
          <dd>{moonNak.name}, pada {moonNak.pada} (ruled by {bodyName(moonNak.lord)})</dd>
        </div>
        {([["Vimshottari", dasha], ["Yogini", yoginiNow], ["Ashtottari", ashtNow]] as const).map(([name, d]) =>
          d ? (
            <div key={name}>
              <dt>{name} dasha</dt>
              <dd>
                {[d.maha, d.antar, "pratyantar" in d ? d.pratyantar : null].filter((x): x is string => !!x).map(bodyName).join(" / ")}
              </dd>
            </div>
          ) : null,
        )}
      </dl>

      {d9 && (
        <div className="chart-part">
          <h3>Navamsa (D9)</h3>
          <div className="chart-fluid">
            <Measured max={320}>
              {(width) => <Kundli chart={d9} layout="north" size={width} theme={wheelThemeAt(width, "kundli")} />}
            </Measured>
          </div>
        </div>
      )}

      <div className="chart-part">
        <p className="help">{yogas.length ? yogas.map((y) => y.yoga).join(", ") : "No listed yogas detected."}</p>
        <p className="help">
          Raja: {raja.length ? raja.map((y) => y.lords.map(bodyName).join(" with ")).join(", ") : "none"}.{" "}
          Dhana: {dhana.length ? dhana.map((y) => y.lords.map(bodyName).join(" with ")).join(", ") : "none"}.{" "}
          Kemadruma: {kema.present ? "present" : "absent"}.
        </p>
      </div>

      <div className="table-scroll" tabIndex={0} role="region" aria-label="Vedic nakshatras and vargas">
        <table>
          <thead>
            <tr>
              <th scope="col">Body</th>
              <th scope="col">Nakshatra</th>
              {vargas.map((v) => <th scope="col" key={v.n}>D{v.n}</th>)}
            </tr>
          </thead>
          <tbody>
            {BODIES.filter((b) => chart.bodies[b] && b !== "mean_node").map((b) => {
              const bLon = engine.longitude(b as BodyId, natalJd, { zodiac: sidZ });
              const nak = nakshatra(bLon);
              return (
                <tr key={b}>
                  <th scope="row">{bodyName(b)}</th>
                  <td>{nak.name} {nak.pada}</td>
                  {vargas.map((v) => (
                    <td key={v.n}>{v.chart[b]?.sign ?? varga(bLon, v.n).sign}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {advanced && vm && (
        <DashaTree title="Vimshottari" periods={vm.dashas.map((d) => ({ lord: d.lord, start: d.start, end: d.end, sub: d.sub }))} />
      )}
      {advanced && yg && (
        <DashaTree title="Yogini" periods={yg.dashas.map((d) => ({ lord: d.yogini, start: d.start, end: d.end, sub: d.sub.map((s) => ({ lord: s.yogini, start: s.start, end: s.end })) }))} />
      )}
      {advanced && as && (
        <DashaTree title="Ashtottari" periods={as.dashas.map((d) => ({ lord: d.lord, start: d.start, end: d.end, sub: d.sub }))} />
      )}
    </div>
  );
}

function vargaAsKundli(
  engine: Engine, natalJd: number, n: number, lat: number, lon: number, zodiac: Zodiac,
): WheelChart {
  const sid = engine.chartAt(natalJd, lat, lon, { houseSystem: "whole_sign", zodiac });
  const vc = vargaChart(engine, natalJd, n, undefined, zodiac);
  const bodies: WheelChart["bodies"] = {};
  for (const [b, v] of Object.entries(vc)) bodies[b] = { lon: v.sign_index * 30 + 15 };
  const ascIdx = varga(sid.angles.asc, n).sign_index;
  return {
    bodies,
    angles: { asc: ascIdx * 30 + 15, mc: ((ascIdx + 9) % 12) * 30 + 15 },
    cusps: Array.from({ length: 12 }, (_, i) => ((ascIdx + i) % 12) * 30),
    aspects: [],
  };
}

/** A date without its clock time. */
const day = (jd: number) => readableIso(isoFromJd(jd), false);
const moment = (jd: number) => `${readableIso(isoFromJd(jd))} UT`;

function mod360(x: number) { return ((x % 360) + 360) % 360; }

function DashaTree({ title, periods }: {
  title: string;
  periods: Array<{ lord: string; start: number; end: number; sub: Array<{ lord: string; start: number; end: number }> }>;
}) {
  return (
    <div className="chart-part">
      <h3>{title} periods</h3>
      <ul className="chart-list">
        {periods.slice(0, 12).map((d, i) => (
          <li key={i}>
            <span>{bodyName(d.lord)}</span> <span>{day(d.start)} to {day(d.end)}</span>
            {d.sub?.length ? (
              <ul className="chart-list">
                {d.sub.slice(0, 3).map((s, j) => (
                  <li key={j}><span>{bodyName(s.lord)}</span> <span>from {day(s.start)}</span></li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TimingPanel({
  engine, natal, natalJd, targetJd, lat, lon, zodiac, advanced, sys,
  method, setMethod, onSetTarget,
}: {
  engine: Engine; natal: Chart; natalJd: number; targetJd: number;
  lat: number; lon: number; zodiac: Zodiac; advanced: boolean;
  sys: HouseSystem;
  method: ProgressMethod; setMethod: (m: ProgressMethod) => void;
  onSetTarget: (iso: string) => void;
}) {
  const [retBody, setRetBody] = useState<BodyId>("sun");
  const [retLat, setRetLat] = useState(String(lat));
  const [retLon, setRetLon] = useState(String(lon));
  const [whenBody, setWhenBody] = useState<BodyId>("venus");
  const [whenKind, setWhenKind] = useState<"aspect" | "sign" | "retrograde">("aspect");
  const [whenAsp, setWhenAsp] = useState("trine");
  const [whenOther, setWhenOther] = useState<BodyId>("jupiter");
  const [whenSign, setWhenSign] = useState("Taurus");
  const [combo, setCombo] = useState<"none" | "all" | "any" | "not">("none");
  const [zrLot, setZrLot] = useState<"spirit" | "fortune">("spirit");
  const [dirKey, setDirKey] = useState<"naibod" | "ptolemy">("naibod");
  const [showMundane, setShowMundane] = useState(false);
  const [crossBody, setCrossBody] = useState<BodyId>("saturn");
  const [crossNatal, setCrossNatal] = useState<BodyId>("sun");
  const hits = useMemo(() => transitAspects(natal, engine, targetJd, { zodiac }).slice(0, 24), [natal, engine, targetJd, zodiac]);
  const ret = useMemo(() => {
    try { return returns(engine, retBody, natalJd, targetJd - 40, targetJd + 400, zodiac).slice(0, 8); }
    catch { return []; }
  }, [engine, retBody, natalJd, targetJd, zodiac]);
  const retPlace = { lat: Number(retLat) || lat, lon: Number(retLon) || lon };
  const lords = useMemo(() => {
    if (!advanced) return null;
    try {
      const zr = zrAt(engine, natalJd, targetJd, lat, lon, zrLot, zodiac);
      const lotSign = SIGNS.indexOf(zr.lot_sign);
      const timeline = lotSign >= 0
        ? zrRelease(lotSign, natalJd, 4, Math.max(12, (targetJd - natalJd) / 360 + 8))
            .filter((p) => p.level <= 2 && p.start <= targetJd + 360 && p.end >= natalJd)
            .slice(0, 24)
        : [];
      return {
        prof: profectionAt(engine, natalJd, targetJd, lat, lon, zodiac),
        fir: firdariaAt(engine, natalJd, targetJd, lat, lon),
        zr, timeline,
        pd: primaryDirections(engine, natalJd, lat, lon, undefined, dirKey).slice(0, 20),
        mund: showMundane ? mundaneDirections(engine, natalJd, lat, lon, undefined, dirKey).slice(0, 12) : [],
      };
    } catch { return null; }
  }, [advanced, engine, natalJd, targetJd, lat, lon, zodiac, zrLot, dirKey, showMundane]);
  const eph = useMemo(() => {
    if (!advanced) return null;
    try {
      return ephemeris(engine, ["sun", "mercury", "venus", "mars", "jupiter", "saturn"], {
        start: targetJd - 60, end: targetJd + 60, step: 2, zodiac,
      });
    } catch { return null; }
  }, [advanced, engine, targetJd, zodiac]);
  const finder = useMemo(() => {
    if (!advanced) return null;
    try {
      const base = whenKind === "sign" ? inSign(whenBody, whenSign, zodiac)
        : whenKind === "retrograde" ? retrograde(whenBody, zodiac)
        : aspect(whenBody, whenAsp, whenOther, 1, zodiac);
      const pred = combo === "all" ? allOf(base, notOf(retrograde(whenBody, zodiac)))
        : combo === "any" ? anyOf(base, inSign(whenBody, whenSign, zodiac))
        : combo === "not" ? notOf(base)
        : base;
      return when(engine, pred, targetJd - 90, targetJd + 180).slice(0, 12);
    } catch { return []; }
  }, [advanced, engine, whenKind, whenBody, whenSign, whenAsp, whenOther, combo, targetJd, zodiac]);
  const exact = useMemo(() => {
    if (!advanced) return null;
    try {
      const natalLon = natal.bodies[crossNatal]?.lon;
      const crosses = natalLon == null ? []
        : crossings(engine, crossBody, natalLon, targetJd - 10, targetJd + 400, zodiac, 6);
      const toBody = when(engine, aspect(crossBody, "conjunction", crossNatal, 1, zodiac), targetJd - 10, targetJd + 400).slice(0, 6);
      return { crosses, toBody };
    } catch { return null; }
  }, [advanced, engine, natal, crossBody, crossNatal, targetJd, zodiac]);
  const sky = useMemo(() => {
    if (!advanced) return null;
    try {
      const rise = (body: BodyId, kind: "rise" | "set" | "mtransit") =>
        riseSet(engine, body, targetJd - 0.7, lat, lon, kind);
      const phases = lunarPhases(engine, targetJd - 10, targetJd + 80).slice(0, 6);
      const st = ["mercury", "venus", "mars"].flatMap((b) =>
        stations(engine, b as BodyId, targetJd - 40, targetJd + 80, 2).map(([jd, dir]) => ({ body: b, jd, dir })),
      );
      const sol = solarEclipses(engine, targetJd - 20, targetJd + 400).slice(0, 2).map((e) => {
        const local = solarEclipseLocal(engine, e.tMax, lat, lon);
        const where = solarEclipseWhere(engine, e.tMax);
        const path = solarEclipseLimits(engine, e.tMax);
        return { e, local, where, path };
      });
      const lun = lunarEclipses(engine, targetJd - 20, targetJd + 400).slice(0, 2).map((e) => ({
        e, local: lunarEclipseLocal(engine, e.tMax, lat, lon),
      }));
      return {
        sunRise: rise("sun", "rise"), sunSet: rise("sun", "set"), sunMer: rise("sun", "mtransit"),
        moonRise: rise("moon", "rise"), moonSet: rise("moon", "set"),
        phases, st, sol, lun,
      };
    } catch { return null; }
  }, [advanced, engine, targetJd, lat, lon]);

  return (
    <div className="chart-parts">
      <h3>Tri-wheel progression method</h3>
      <div className="seg" role="group" aria-label="Progression method">
        {(["secondary", "solar-arc"] as const).map((m) => (
          <button key={m} type="button" className="seg__btn" aria-pressed={method === m} onClick={() => setMethod(m)}>
            {m === "secondary" ? "Secondary" : "Solar arc"}
          </button>
        ))}
      </div>
      <p className="help">
        Secondary progressions advance one day per year of life. Solar arc directions add the progressed Sun&rsquo;s travel to every natal longitude.
      </p>

      <div className="chart-part">
        <h3>Transits on the comparison date</h3>
        <ul className="chart-list">
          {hits.map((h, i) => (
            <li key={i}><span>{bodyName(h.transit)} {h.aspect} {bodyName(h.natal)}</span> <span>orb {h.orb}°, {h.phase}</span></li>
          ))}
        </ul>
      </div>

      <div className="chart-part">
        <div className="chart-fields">
          <label className="field">
              <span className="field__label">Return body</span>
            <select  value={retBody} onChange={(e) => setRetBody(e.target.value as BodyId)}>
              {BODIES.filter((b) => b !== "mean_node").map((b) => <option key={b} value={b}>{bodyName(b)}</option>)}
            </select>
            </label>
          <label className="field">
              <span className="field__label">Return latitude</span>
            <input  value={retLat} onChange={(e) => setRetLat(e.target.value)} />
            </label>
          <label className="field">
              <span className="field__label">Return longitude</span>
            <input  value={retLon} onChange={(e) => setRetLon(e.target.value)} />
            </label>
        </div>
        <ul className="chart-list">
          {ret.map((jd) => {
            let stamp = "";
            try {
              const c = engine.chartAt(jd, retPlace.lat, retPlace.lon, { houseSystem: sys, zodiac });
              stamp = `Ascendant ${fmtLon(c.angles.asc).trim()}`;
            } catch { /* skip */ }
            return (
              <li key={jd}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSetTarget(isoFromJd(jd))}>
                  Compare with {moment(jd)}
                </button>
                <span>{stamp}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {lords && (
        <div className="chart-part">
          <h3>Time-lords</h3>
          <div className="seg" role="group" aria-label="Zodiacal releasing lot">
            {(["spirit", "fortune"] as const).map((lot) => (
              <button key={lot} type="button" className="seg__btn" aria-pressed={zrLot === lot} onClick={() => setZrLot(lot)}>
                Releasing from {bodyName(lot)}
              </button>
            ))}
          </div>
          <p className="help">
            Profection: {lords.prof.annual.sign} (annual), {lords.prof.monthly.sign} (monthly). Firdaria:{" "}
            {lords.fir.major ? bodyName(lords.fir.major) : "none active"}{lords.fir.sub ? ` / ${bodyName(lords.fir.sub)}` : ""}. Zodiacal releasing from {bodyName(lords.zr.lot)}:{" "}
            {[lords.zr.l1, lords.zr.l2, lords.zr.l3, lords.zr.l4].filter(Boolean).join(" / ")}.
          </p>
          {lords.timeline.length > 0 && (
            <ul className="chart-list">
              {lords.timeline.map((p, i) => (
                <li key={i}>
                  <span>Level {p.level}: {p.sign}{p.lord ? `, ${bodyName(p.lord)}` : ""}{p.lb ? ", loosing the bond" : ""}</span> <span>{day(p.start)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="chart-fields">
            <label className="field">
              <span className="field__label">Direction key</span>
              <select  value={dirKey} onChange={(e) => setDirKey(e.target.value as "naibod" | "ptolemy")}>
                <option value="naibod">Naibod</option>
                <option value="ptolemy">Ptolemy</option>
              </select>
            </label>
            <label className="chart-check">
              <input type="checkbox" checked={showMundane} onChange={(e) => setShowMundane(e.target.checked)} />
              Show mundane directions
            </label>
          </div>
          <h4>Primary directions</h4>
          <ul className="chart-list">
            {lords.pd.map((d, i) => (
              <li key={i}><span>{bodyName(d.body)} to {bodyName(d.angle)}</span> <span>{d.years.toFixed(1)} years, {day(d.jd)}</span></li>
            ))}
          </ul>
          {showMundane && lords.mund.length > 0 && (
            <>
              <h4>Mundane directions</h4>
              <ul className="chart-list">
                {lords.mund.map((d, i) => (
                  <li key={i}><span>{bodyName(d.promissor)} to {bodyName(d.significator)}</span> <span>{d.years.toFixed(1)} years, {day(d.jd)}</span></li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {advanced && (
        <div className="chart-part">
          <h3>Search for upcoming alignments</h3>
          <div className="chart-fields">
            <label className="field">
              <span className="field__label">Find</span>
              <select  value={whenKind} onChange={(e) => setWhenKind(e.target.value as typeof whenKind)}>
                <option value="aspect">An aspect</option>
                <option value="sign">A sign</option>
                <option value="retrograde">Retrograde motion</option>
              </select>
            </label>
            <label className="field">
              <span className="field__label">Body</span>
              <select  value={whenBody} onChange={(e) => setWhenBody(e.target.value as BodyId)}>
                {BODIES.slice(0, 10).map((b) => <option key={b} value={b}>{bodyName(b)}</option>)}
              </select>
            </label>
            {whenKind === "aspect" && (
              <>
                <label className="field">
              <span className="field__label">Aspect</span>
                  <select  value={whenAsp} onChange={(e) => setWhenAsp(e.target.value)}>
                    {["conjunction", "sextile", "square", "trine", "opposition"].map((a) => <option key={a} value={a}>{bodyName(a)}</option>)}
                  </select>
            </label>
                <label className="field">
              <span className="field__label">To</span>
                  <select  value={whenOther} onChange={(e) => setWhenOther(e.target.value as BodyId)}>
                    {BODIES.slice(0, 10).map((b) => <option key={b} value={b}>{bodyName(b)}</option>)}
                  </select>
            </label>
              </>
            )}
            {whenKind === "sign" && (
              <label className="field">
              <span className="field__label">Sign</span>
                <select  value={whenSign} onChange={(e) => setWhenSign(e.target.value)}>
                  {SIGNS.map((s) => <option key={s}>{s}</option>)}
                </select>
            </label>
            )}
            <label className="field">
              <span className="field__label">Combine</span>
              <select  value={combo} onChange={(e) => setCombo(e.target.value as typeof combo)}>
                <option value="none">None</option>
                <option value="all">And not retrograde</option>
                <option value="any">Or in selected sign</option>
                <option value="not">When condition is false</option>
              </select>
            </label>
          </div>
          {finder && (
            <ul className="chart-list">
              {finder.map(([a, b], i) => (
                <li key={i}>{moment(a)} to {moment(b)}</li>
              ))}
            </ul>
          )}

          <div className="chart-fields">
            <label className="field">
              <span className="field__label">Moving body</span>
              <select  value={crossBody} onChange={(e) => setCrossBody(e.target.value as BodyId)}>
                {BODIES.slice(0, 10).map((b) => <option key={b} value={b}>{bodyName(b)}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="field__label">Natal body</span>
              <select  value={crossNatal} onChange={(e) => setCrossNatal(e.target.value as BodyId)}>
                {BODIES.slice(0, 10).map((b) => <option key={b} value={b}>{bodyName(b)}</option>)}
              </select>
            </label>
          </div>
          {exact && (
            <ul className="chart-list">
              {exact.crosses.map((jd) => (
                <li key={jd}><span>{bodyName(crossBody)} crosses natal {bodyName(crossNatal)}</span> <span>{moment(jd)}</span></li>
              ))}
              {exact.toBody.map(([a], i) => (
                <li key={`w${i}`}><span>{bodyName(crossBody)} conjuncts {bodyName(crossNatal)} in the sky</span> <span>{moment(a)}</span></li>
              ))}
            </ul>
          )}

          {eph && (
            <div className="chart-part">
              <h4>Ecliptic longitudes (±60 days around comparison date)</h4>
              <Measured max={720}>
                {(width) => (
                  <InteractiveEphemerisGraph
                    series={eph}
                    width={width}
                    height={Math.max(240, Math.round(width * 0.45))}
                    wrap={360}
                    xLabels
                    yUnit="°"
                    theme={WHEEL_THEME_PLOT}
                    colors={WHEEL_LINE_COLORS}
                    dashes={WHEEL_LINE_DASHES}
                  />
                )}
              </Measured>
            </div>
          )}

          {sky && (
            <div className="chart-part">
              <h3>Local rise, transit, and set times</h3>
              <ul className="chart-list">
                {sky.sunRise && <li><span>Sunrise</span> <span>{moment(sky.sunRise)}</span></li>}
                {sky.sunMer && <li><span>Solar noon (meridian transit)</span> <span>{moment(sky.sunMer)}</span></li>}
                {sky.sunSet && <li><span>Sunset</span> <span>{moment(sky.sunSet)}</span></li>}
                {sky.moonRise && <li><span>Moonrise</span> <span>{moment(sky.moonRise)}</span></li>}
                {sky.moonSet && <li><span>Moonset</span> <span>{moment(sky.moonSet)}</span></li>}
              </ul>
              <h3>Sky events near the comparison date</h3>
              <ul className="chart-list">
                {sky.phases.map(([jd, name], i) => (
                  <li key={`p${i}`}><span>{PHASE_LABEL[name] ?? name}</span> <span>{moment(jd)}</span></li>
                ))}
                {sky.st.map((s, i) => (
                  <li key={`s${i}`}><span>{bodyName(s.body)} stations {s.dir}</span> <span>{moment(s.jd)}</span></li>
                ))}
                {sky.sol.map((row, i) => (
                  <li key={`so${i}`}>
                    <span>
                      Solar eclipse ({row.e.type})
                      {row.local.type !== "none" ? `: ${row.local.type} locally (magnitude ${row.local.magnitude.toFixed(2)})` : ": not visible locally"}
                      {row.where ? `, greatest at ${row.where.lat.toFixed(1)}°, ${row.where.lonEast.toFixed(1)}°` : ""}
                      {row.path?.widthKm != null ? `, path width ${row.path.widthKm.toFixed(0)} km` : ""}
                    </span>{" "}
                    <span>{moment(row.e.tMax)}</span>
                  </li>
                ))}
                {sky.lun.map((row, i) => (
                  <li key={`lu${i}`}>
                    <span>
                      Lunar eclipse ({row.e.type})
                      {row.local.visible ? `: Moon at ${row.local.altitude.toFixed(0)}° altitude` : ": Moon below local horizon"}
                    </span>{" "}
                    <span>{moment(row.e.tMax)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ComposePanel({
  engine, natal, natalJd, lat, lon, zodiac, constraints, setConstraints, onDraw,
}: {
  engine: Engine; natal: Chart | null; natalJd: number | null; lat: number; lon: number;
  zodiac: Zodiac; constraints: Constraint[]; setConstraints: (c: Constraint[]) => void;
  /** Draw the listed placements in the chart above; absent when they already are. */
  onDraw?: () => void;
}) {
  const compiled = useMemo(() => compileForm(constraints), [constraints]);
  const similar = useMemo(() => {
    if (!natalJd) return null;
    try {
      const target = chartFeatures(engine, natalJd, { zodiac });
      return searchConfigurations(engine, target, {
        start: natalJd + 365, end: natalJd + 365 * 3, step: 10, limit: 6, zodiac,
      });
    } catch { return null; }
  }, [engine, natalJd, zodiac]);
  const [shiftH, setShiftH] = useState("1");
  const [cfLat, setCfLat] = useState(String(lat));
  const [cfLon, setCfLon] = useState(String(lon));
  const [moveBody, setMoveBody] = useState<BodyId>("mars");
  const [moveLon, setMoveLon] = useState("");
  const cf = useMemo(() => {
    if (!natal || natalJd == null) return null;
    try {
      const hours = Number(shiftH) || 0;
      const placeLat = Number(cfLat);
      const placeLon = Number(cfLon);
      const edit: Parameters<typeof counterfactual>[2] = {};
      if (hours) edit.shiftTime = `${hours}h`;
      if (Number.isFinite(placeLat) && Number.isFinite(placeLon)
          && (placeLat !== lat || placeLon !== lon)) {
        edit.place = { lat: placeLat, lonEast: placeLon };
      }
      const lonVal = Number(moveLon);
      if (Number.isFinite(lonVal) && moveLon.trim() !== "") {
        edit.setLongitudes = { [moveBody]: lonVal };
      }
      return counterfactual(engine, {
        realm: "counterfactual",
        when: { kind: "instant", utc: `${isoFromJd(natalJd)}:00Z` },
        where: { kind: "geo", lat, lonEast: lon },
      }, edit, {}, { zodiac });
    } catch { return null; }
  }, [engine, natal, natalJd, lat, lon, zodiac, shiftH, cfLat, cfLon, moveBody, moveLon]);
  const diff = cf?.diff ?? null;

  const add = (c: Constraint) => setConstraints([...constraints, c]);
  const remove = (i: number) => setConstraints(constraints.filter((_, j) => j !== i));

  return (
    <div className="chart-parts">
      <h3>Target placements</h3>
      <p className="help">
        Define the planetary positions you want, and Caelus solves for the closest matching longitudes. Because it solves purely from constraints, the result has no date or house cusps.
      </p>
      <ul className="chart-list">
        {constraints.map((c, i) => (
          <li key={i}>
            {c.kind === "sign" && `${bodyName(c.body)} in ${SIGNS[c.sign]}`}
            {c.kind === "aspect" && `${bodyName(c.a)} ${c.angle}° from ${bodyName(c.b)}`}
            {c.kind === "degree" && `${bodyName(c.body)} at ${c.degree}° longitude`}
            {c.kind === "declination" && `${bodyName(c.body)} at ${c.degree}° declination`}
            {c.kind === "parallel" && `${bodyName(c.a)} ${c.contra ? "contraparallel" : "parallel"} to ${bodyName(c.b)}`}
            {c.kind === "separation3d" && `${bodyName(c.a)} ${c.angle}° from ${bodyName(c.b)} across the sky`}
            {" "}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => remove(i)} aria-label={`Remove placement ${i + 1}`}>Remove</button>
          </li>
        ))}
      </ul>
      <div className="btn-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => add({ kind: "sign", body: "sun", sign: 0 })}>Add a sign</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => add({ kind: "aspect", a: "venus", b: "mars", angle: 120 })}>Add an aspect</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => add({ kind: "degree", body: "moon", degree: 15 })}>Add a degree</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => add({ kind: "declination", body: "moon", degree: 0 })}>Add a declination</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => add({ kind: "parallel", a: "sun", b: "moon" })}>Add a parallel</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => add({ kind: "separation3d", a: "sun", b: "moon", angle: 90 })}>Add a true separation</button>
      </div>
      <p className="help">
        Total residual error is {compiled.residual.toFixed(2)}° (worst single constraint: {compiled.maxConstraintLoss.toFixed(2)}°).
        {compiled.impossible ? " Some constraints conflict and cannot all be satisfied simultaneously." : ""}
      </p>
      {onDraw ? (
        <div><button type="button" className="btn btn-secondary btn-sm" onClick={onDraw}>Render these placements on the wheel</button></div>
      ) : null}
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Solved planetary longitudes">
        <table>
          <thead>
            <tr><th scope="col">Body</th><th scope="col">Longitude</th></tr>
          </thead>
          <tbody>
            {Object.entries(compiled.longitudes).map(([b, bLon]) => (
              <tr key={b}><th scope="row">{bodyName(b)}</th><td>{fmtLon(bLon)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      {similar && similar.length > 0 && (
        <div className="chart-part">
          <h3>Similar alignments in the next two years</h3>
          <ul className="chart-list">
            {similar.map((m) => (
              <li key={m.jd}><span>{moment(m.jd)}</span> <span>similarity {m.score.toFixed(3)}</span></li>
            ))}
          </ul>
        </div>
      )}

      {natal && natalJd != null && (
        <div className="chart-part">
          <h3>What-if comparison (shift time, location, or a planet)</h3>
          <div className="chart-fields">
            <label className="field">
              <span className="field__label">Shift time (hours)</span>
              <input  value={shiftH} onChange={(e) => setShiftH(e.target.value)} />
            </label>
            <label className="field">
              <span className="field__label">Latitude</span>
              <input  value={cfLat} onChange={(e) => setCfLat(e.target.value)} />
            </label>
            <label className="field">
              <span className="field__label">Longitude</span>
              <input  value={cfLon} onChange={(e) => setCfLon(e.target.value)} />
            </label>
            <label className="field">
              <span className="field__label">Move body</span>
              <select  value={moveBody} onChange={(e) => setMoveBody(e.target.value as BodyId)}>
                {BODIES.slice(0, 10).map((b) => <option key={b} value={b}>{bodyName(b)}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="field__label">Target longitude (degrees)</span>
              <input  value={moveLon} onChange={(e) => setMoveLon(e.target.value)} />
            </label>
          </div>
          {diff && (
            <ul className="chart-list">
              {diff.bodies.map((b) => (
                <li key={b.body}>
                  {bodyName(b.body)} moves from {b.signFrom} (house {b.houseFrom}) to {b.signTo} (house {b.houseTo})
                </li>
              ))}
              {diff.aspectsGained.map((a, i) => (
                <li key={`g${i}`}>Gains {bodyName(a.a)} {a.aspect} {bodyName(a.b)}</li>
              ))}
              {diff.aspectsLost.map((a, i) => (
                <li key={`l${i}`}>Loses {bodyName(a.a)} {a.aspect} {bodyName(a.b)}</li>
              ))}
              {diff.angles.map((a, i) => (
                <li key={`a${i}`}>{bodyName(a.angle)} shifts from {a.from} to {a.to}</li>
              ))}
              {diff.bodies.length + diff.aspectsGained.length + diff.aspectsLost.length + diff.angles.length === 0 && (
                <li>No sign, house, or aspect changes.</li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function RectifyPanel({
  windows, knownRising, setKnownRising, stepMin, setStepMin,
  win0, setWin0, win1, setWin1, onPreview, onApply, previewStart,
  events, setEvents, engine, lat, lon, zodiac, advanced,
}: {
  windows: Array<{ sign: number; signName: string; startJd: number; endJd: number; midJd: number; ascMid: number; mcMid: number }>;
  knownRising: number | ""; setKnownRising: (v: number | "") => void;
  stepMin: number; setStepMin: (n: number) => void;
  win0: number; setWin0: (n: number) => void;
  win1: number; setWin1: (n: number) => void;
  onPreview: (w: (typeof windows)[0]) => void;
  onApply: (w: (typeof windows)[0]) => void;
  previewStart: number | null;
  events: Array<{ date: string; note: string }>;
  setEvents: (e: Array<{ date: string; note: string }>) => void;
  engine: Engine; lat: number; lon: number; zodiac: Zodiac; advanced: boolean;
}) {
  const picked = previewStart == null ? undefined : windows.find((w) => w.startJd === previewStart);
  const shown = knownRising === "" ? windows : windows.filter((w) => w.sign === knownRising);
  return (
    <div className="chart-parts">
      <p className="help">
        Each window shows a span of the day (in UT) during which a given sign rises at this location. Select a window to preview its chart.
      </p>
      {advanced && (
        <div className="chart-fields">
          <label className="field">
              <span className="field__label">Step (minutes)</span>
            <input  type="number" value={stepMin}
              onChange={(e) => setStepMin(Number(e.target.value) || 20)} />
            </label>
          <div className="field">
            <span className="field__label">Search window (hours UT)</span>
            <div className="chart-inputs__pair">
              <input  type="number" value={win0} onChange={(e) => setWin0(Number(e.target.value))} aria-label="Start hour (UT)" />
              <input  type="number" value={win1} onChange={(e) => setWin1(Number(e.target.value))} aria-label="End hour (UT)" />
            </div>
          </div>
        </div>
      )}
      <label className="field">
              <span className="field__label">Known rising sign (optional)</span>
        <select  value={knownRising === "" ? "" : String(knownRising)}
          onChange={(e) => setKnownRising(e.target.value === "" ? "" : Number(e.target.value))}>
          <option value="">Any</option>
          {SIGNS.map((s, i) => <option key={s} value={i}>{s}</option>)}
        </select>
            </label>
      <div className="chips">
        {shown.map((w) => (
          <button key={w.sign + String(w.startJd)} type="button"
            className="chip"
            aria-pressed={previewStart === w.startJd}
            onClick={() => onPreview(w)}>
            {w.signName}, {isoFromJd(w.startJd).slice(-5)} to {isoFromJd(w.endJd).slice(-5)}
          </button>
        ))}
      </div>
      {picked ? (
        <div className="btn-row">
          <span>Midpoint of this window: Ascendant {fmtLon(picked.ascMid).trim()}, Midheaven {fmtLon(picked.mcMid).trim()}.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onApply(picked)}>
            Use {isoFromJd(picked.midJd).slice(-5)} UT as birth time
          </button>
        </div>
      ) : null}
      {advanced && (
        <div className="chart-part">
          <h3>Check rising sign against life events</h3>
          <p className="help">Add dated life events below, then pick a rising-sign window above to see active transits on those dates.</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEvents([...events, { date: "2010-01-01", note: "" }])}>
            Add an event
          </button>
          {events.map((ev, i) => (
            <div key={i} className="chart-fields">
              <input  type="date" aria-label={`Date of event ${i + 1}`} value={ev.date}
                onChange={(e) => setEvents(events.map((x, j) => j === i ? { ...x, date: e.target.value } : x))} />
              <input  aria-label={`Note for event ${i + 1}`} placeholder="Note" value={ev.note}
                onChange={(e) => setEvents(events.map((x, j) => j === i ? { ...x, note: e.target.value } : x))} />
            </div>
          ))}
          {picked && events.length > 0 && (
            <EventHits engine={engine} windows={[picked]} events={events} lat={lat} lon={lon} zodiac={zodiac} />
          )}
        </div>
      )}
    </div>
  );
}

function EventHits({
  engine, windows, events, lat, lon, zodiac,
}: {
  engine: Engine; windows: Array<{ midJd: number; ascMid: number; mcMid: number; signName: string }>;
  events: Array<{ date: string; note: string }>; lat: number; lon: number; zodiac: Zodiac;
}) {
  const w = windows[0];
  if (!w) return null;
  const natal = engine.chartAt(w.midJd, lat, lon, { houseSystem: "whole_sign", zodiac });
  return (
    <ul className="chart-list">
      {events.map((ev, i) => {
        const jd = jdFromIso(ev.date + "T12:00");
        const hits = transitAspects(natal, engine, jd, { zodiac, maxOrb: 2 }).slice(0, 8);
        return (
          <li key={i}>
            <span>{readableIso(ev.date, false)}{ev.note ? `, ${ev.note}` : ""}</span>{" "}
            <span>{hits.length ? hits.map((h) => `${bodyName(h.transit)} ${h.aspect} ${bodyName(h.natal)}`).join(", ") : "No transits within 2°"}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function ComparePanel({
  engine, natal, births, other, otherChart: bChart, onPickOther, loadShare, loadExample, advanced, lat, lon, zodiac,
}: {
  engine: Engine; natal: Chart; births: BirthShare[]; other: BirthShare | undefined; otherChart: Chart | null;
  onPickOther: (index: number) => void; loadShare: (s: Share) => void;
  loadExample: () => void;
  advanced: boolean; lat: number; lon: number; zodiac: Zodiac;
}) {
  const inter = useMemo(() => {
    if (!bChart) return [];
    return synastryAspects(natal, bChart).slice(0, 16);
  }, [natal, bChart]);
  const composite = useMemo(() => {
    if (!advanced || !bChart || !other) return null;
    try {
      const bodies = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn"] as BodyId[];
      const places = compositePlacements(engine, natal.jdUt, bChart.jdUt, bodies, zodiac);
      const lons = compositeLongitudes(engine, natal.jdUt, bChart.jdUt, bodies, zodiac);
      const asc = midpointLon(natal.angles.asc, bChart.angles.asc);
      const mc = midpointLon(natal.angles.mc, bChart.angles.mc);
      const wheelBodies: WheelChart["bodies"] = {};
      for (const p of places) wheelBodies[p.body] = { lon: p.lon };
      const cusps = Array.from({ length: 12 }, (_, i) => (asc + i * 30) % 360);
      const aspects = findAspects(
        Object.fromEntries(Object.entries(wheelBodies).map(([k, v]) => [k, { lon: v!.lon }])) as Parameters<typeof findAspects>[0],
      );
      const wheel: WheelChart = { bodies: wheelBodies, angles: { asc, mc }, cusps, aspects };
      const [dJd, dLat, dLon] = davisonParams(natal.jdUt, bChart.jdUt, lat, lon, Number(other.la), Number(other.lo));
      const dav = engine.chartAt(dJd, dLat, dLon, { zodiac });
      return { lons, wheel, dav, dJd };
    } catch { return null; }
  }, [advanced, bChart, engine, natal, lat, lon, other, zodiac]);
  const overlays = useMemo(() => (bChart ? synastryOverlays(natal, bChart) : null), [natal, bChart]);

  if (!other) {
    return (
      <div className="chart-parts">
        <p>To compare two charts, click Save chart above, then enter a second date and location.</p>
        <div><button type="button" className="btn btn-secondary btn-sm" onClick={loadExample}>Load a sample comparison</button></div>
      </div>
    );
  }
  return (
    <div className="chart-parts">
      <label className="field">
              <span className="field__label">Compare with</span>
        <select value={String(births.indexOf(other))} onChange={(e) => onPickOther(Number(e.target.value))}>
          {births.map((s, i) => <option key={i} value={i}>{s.n || `${readableIso(s.t)} UT`}</option>)}
        </select>
            </label>
      <p className="help">
        {inter.length ? "Aspects are listed with the active chart's body first." : "No aspects found between these two charts within the default orbs."}
      </p>
      {inter.length ? (
        <ul className="chart-list">
          {inter.slice(0, advanced ? undefined : 4).map((h, i) => (
            <li key={i}><span>{bodyName(h.a)} {h.aspect} {bodyName(h.b)}</span> <span>orb {h.orb}°</span></li>
          ))}
        </ul>
      ) : null}
      {advanced && bChart && (
        <div className="chart-part">
          {overlays && (
            <div className="chart-part">
              <h3>Active chart bodies in saved chart houses</h3>
              <p >{Object.entries(overlays.aInB).map(([b, h]) => `${bodyName(b)} ${h}`).join(", ")}</p>
              <h3>Saved chart bodies in active chart houses</h3>
              <p >{Object.entries(overlays.bInA).map(([b, h]) => `${bodyName(b)} ${h}`).join(", ")}</p>
            </div>
          )}
          {composite && (
            <div className="chart-part">
              <h3>Composite chart (midpoints)</h3>
              <div className="chart-fluid">
                <Measured max={380}>
                  {(width) => <ChartWheel chart={composite.wheel} size={width} theme={wheelThemeAt(width)} labels={wheelLabelsAt(width)} />}
                </Measured>
              </div>
              <h3>Davison chart ({moment(composite.dJd)})</h3>
              <div className="chart-fluid">
                <Measured max={380}>
                  {(width) => <ChartWheel chart={composite.dav} size={width} theme={wheelThemeAt(width)} labels={wheelLabelsAt(width)} />}
                </Measured>
              </div>
            </div>
          )}
        </div>
      )}
      <div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadShare(other)}>
          Switch to saved chart
        </button>
      </div>
    </div>
  );
}

export function ElectionalPanel({
  engine, targetJd, lat, lon, zodiac,
}: {
  engine: Engine; targetJd: number; lat: number; lon: number; zodiac: Zodiac;
}) {
  const [a, setA] = useState<BodyId>("venus");
  const [b, setB] = useState<BodyId>("jupiter");
  const [wanted, setWanted] = useState("trine");
  const [vocPenalty, setVocPenalty] = useState(true);
  const prim = useMemo(() => {
    try {
      return {
        voc: voidOfCourse(engine, targetJd, zodiac),
        hour: planetaryHour(engine, targetJd, lat, lon),
        hours: hoursOfDay(engine, targetJd, lat, lon),
        phases: CLASSICAL.filter((p) => p !== "sun").map((p) => ({
          body: p, phase: solarPhase(engine, p, targetJd, zodiac),
        })).filter((x) => x.phase),
      };
    } catch { return null; }
  }, [engine, targetJd, lat, lon, zodiac]);
  const ranked = useMemo(() => {
    try {
      return rankMoments(
        { start: targetJd, end: targetJd + 7, step: 6 / 24, limit: 8 },
        (jd) => {
          let score = 0;
          const m = aspectBetween(engine, a, b, jd, zodiac);
          if (m && (m.aspect === wanted || (wanted === "soft" && (m.aspect === "trine" || m.aspect === "sextile" || m.aspect === "conjunction")))) {
            score += Math.max(0, 1 - Math.abs(m.orb) / (DEFAULT_ORBS[m.aspect] ?? 6));
            if (m.phase === "applying") score += 0.3;
          }
          if (vocPenalty && voidOfCourse(engine, jd, zodiac).isVoid) score -= 1;
          try {
            const c = engine.chartAt(jd, lat, lon, { zodiac });
            const moon = c.bodies.moon;
            if (moon && angularity(moon.house) === "angular") score += 0.4;
          } catch { /* skip */ }
          return score;
        },
      ).map((m) => {
        let ang = "";
        try {
          const c = engine.chartAt(m.jd, lat, lon, { zodiac });
          const moon = c.bodies.moon;
          if (moon) ang = angularity(moon.house);
        } catch { /* skip */ }
        return { ...m, ang };
      });
    } catch { return []; }
  }, [engine, targetJd, zodiac, a, b, wanted, vocPenalty, lat, lon]);

  return (
    <div className="chart-parts">
      <p className="help">
        Scores the week following the comparison date in 6-hour steps based on how tight the chosen aspect is and whether the Moon is well placed.
      </p>
      <div className="chart-fields">
        <label className="field">
              <span className="field__label">Body</span>
          <select  value={a} onChange={(e) => setA(e.target.value as BodyId)}>
            {CLASSICAL.map((p) => <option key={p} value={p}>{bodyName(p)}</option>)}
          </select>
            </label>
        <label className="field">
              <span className="field__label">Aspect</span>
          <select  value={wanted} onChange={(e) => setWanted(e.target.value)}>
            {["conjunction", "sextile", "square", "trine", "opposition"].map((x) => <option key={x} value={x}>{bodyName(x)}</option>)}
          </select>
            </label>
        <label className="field">
              <span className="field__label">To</span>
          <select  value={b} onChange={(e) => setB(e.target.value as BodyId)}>
            {CLASSICAL.map((p) => <option key={p} value={p}>{bodyName(p)}</option>)}
          </select>
            </label>
        <label className="chart-check">
          <input type="checkbox" checked={vocPenalty} onChange={(e) => setVocPenalty(e.target.checked)} />
          Penalize void-of-course Moon
        </label>
      </div>
      {prim && (
        <div className="chart-part">
          <p className="help">
            On the comparison date{prim.hour ? `, the planetary hour is ruled by ${bodyName(prim.hour.ruler)}` : ""}, the Moon is{" "}
            {prim.voc.isVoid ? "void of course" : `in ${prim.voc.sign}`}
            {prim.phases.length ? `, and ${prim.phases.map((p) => `${bodyName(p.body)} is ${p.phase}`).join(", ")}` : ""}.
          </p>
          {prim.hours.length > 0 && (
            <ul className="chart-list chart-list--cols">
              {prim.hours.map((h) => (
                <li key={h.hour}><span>{bodyName(h.ruler)}, {h.kind} hour {h.hour}</span> <span>{isoFromJd(h.start).slice(-5)} UT</span></li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ul className="chart-list">
        {ranked.map((m) => (
          <li key={m.jd}><span>{moment(m.jd)}</span> <span>score {m.score.toFixed(2)}{m.ang ? `, Moon ${m.ang}` : ""}</span></li>
        ))}
      </ul>
    </div>
  );
}

export function SyntheticPanel({
  engine, natalJd, onRegistered,
}: {
  engine: Engine; natalJd: number; onRegistered: (id: string) => void;
}) {
  const [id, setId] = useState("nemesis");
  const [period, setPeriod] = useState("365.25");
  const [msg, setMsg] = useState("");
  return (
    <div className="chart-parts">
      <p className="help">
        Register a custom body that orbits the ecliptic at a fixed period. Once added, it appears in the Sky tab.
      </p>
      <div className="chart-fields">
        <label className="field">
              <span className="field__label">Body name</span>
          <input  value={id} onChange={(e) => setId(e.target.value)} />
            </label>
        <label className="field">
              <span className="field__label">Orbital period (days)</span>
          <input  value={period} onChange={(e) => setPeriod(e.target.value)} />
            </label>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
          try {
            registerSyntheticSystem(engine, {
              id,
              bodies: [{ id, mode: "periodic", periodDays: Number(period) || 365.25, phaseDeg: 0, epoch: natalJd }],
            });
            onRegistered(id);
            setMsg(`Added "${id}". You can now view it in the Sky tab.`);
          } catch (e) {
            setMsg((e as Error).message);
          }
        }}>Add body</button>
      </div>
      {msg && <p className="help" role="status">{msg}</p>}
    </div>
  );
}

export function heliocentricWheel(engine: Engine, jd: number): WheelChart {
  const bodies: WheelChart["bodies"] = {};
  for (const b of HELIO_BODIES) {
    try {
      const p = engine.heliocentric(b, jd);
      bodies[b] = { lon: p.lon };
    } catch { /* skip bodies without a heliocentric solution */ }
  }
  const aspects = findAspects(
    Object.fromEntries(Object.entries(bodies).map(([k, v]) => [k, { lon: v!.lon }])) as Parameters<typeof findAspects>[0],
  );
  return {
    bodies,
    angles: { asc: 0, mc: 90 },
    cusps: Array.from({ length: 12 }, (_, i) => i * 30),
    aspects,
  };
}

export function harmonicWheel(engine: Engine, jd: number, n: number, natal: Chart, zodiac: Zodiac) {
  const lons = harmonicChart(engine, jd, BODIES.filter((b) => natal.bodies[b]) as BodyId[], n, zodiac);
  const bodies = Object.fromEntries(Object.entries(lons).map(([k, lon]) => [k, { lon }]));
  return {
    bodies,
    angles: { asc: 0, mc: 90 },
    cusps: Array.from({ length: 12 }, (_, i) => i * 30),
    aspects: natal.aspects,
  };
}

export function antisciaWheel(natal: Chart, contra = false) {
  const fn = contra ? contraAntiscion : antiscion;
  const bodies = Object.fromEntries(
    Object.entries(natal.bodies).filter(([, p]) => p).map(([k, p]) => [k, { lon: fn(p!.lon) }]),
  );
  return {
    bodies,
    angles: { asc: fn(natal.angles.asc), mc: fn(natal.angles.mc) },
    cusps: natal.cusps.map(fn),
    aspects: natal.aspects,
  };
}
