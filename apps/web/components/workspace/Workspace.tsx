"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Engine, BODIES, EXTRA_BODIES, fmtLon, julianDay, detectPatternsIn,
  voidOfCourse, planetaryHour, transitAspects, progressedJd, solarArc,
  compileForm, stations, DEFAULT_ORBS,
  type BodyId, type Chart, type Constraint, type EngineData, type HouseSystem, type Zodiac,
} from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { toUT, type UTResult } from "caelus-birth";
import type { SynContact } from "../BiWheel";
import Aspectarian from "../Aspectarian";
import { crossAspect, PATTERN_LABEL } from "../../lib/chart-display";
import {
  type Share, type Tradition, type KundliStyle, type ViewState,
  b64urlEncode, readUrlState, readViewState, writeFragment, isBirthShare, isFormShare,
} from "../../lib/share";
import {
  bodyName, fmtIso, houseSystemName, isoFromJd, jdFromIso, parseIso, readableIso,
  birthShareOf, formShareOf, formAsWheel, directedChart, risingWindows, DEFAULT_FORM, extraBodyIds,
  playgroundChartParams,
  type CompanionView, type DocKind, type FigureView, type ProgressMethod, type RailId,
} from "./util";
import {
  PlacementsPanel, VedicPanel, TimingPanel, ComposePanel, RectifyPanel,
  ComparePanel, ElectionalPanel, SyntheticPanel,
  harmonicWheel, antisciaWheel, heliocentricWheel,
} from "./RailPanels";
import { DEFAULT_PRESET_ID, PLAYGROUND_PRESETS, type PlaygroundPreset } from "./presets";
import { buildPlaygroundCode } from "./codeGen";
import { InteractiveSkyViewTab } from "./VizBridge";
import WorkspaceControls from "./WorkspaceControls";
import Positions from "./Positions";
import Examples from "./Examples";
import VizStage from "./VizStage";
import TimeScrubber from "./TimeScrubber";
import CodeCallDrawer from "./CodeCallDrawer";
import { loadDeepStars, loadExtraPacks } from "../../lib/loadExtraData";

const ReadingTab = dynamic(() => import("../ReadingTab"), {
  ssr: false,
  loading: () => <p className="help">Loading chart reading...</p>,
});

const DETAIL_LABEL: Record<RailId, string> = {
  reading: "Reading", placements: "Placements", aspects: "Aspects", sky: "Sky",
  vedic: "Vedic", rectify: "Birth time", compare: "Compare charts", timing: "Timing",
  compose: "Compose chart", electional: "Find a good time", synthetic: "Custom body",
};
const DETAILS = Object.keys(DETAIL_LABEL) as RailId[];
const FORM_DETAILS: RailId[] = ["compose"];

const VIEW_LABEL: Record<FigureView, string> = {
  natal: "Wheel", transits: "Transits", sphere: "Sphere", houses: "Houses",
  strip: "Longitude strip", derive: "Sky to wheel", sect: "Sect", tri: "Tri-wheel", map: "Map",
  ephemeris: "Ephemeris graph", harmonic: "Harmonic", antiscia: "Antiscia",
  heliocentric: "Heliocentric", retrograde: "Retrograde", dial: "Aspect dial",
  compare: "Two charts",
};
const VIEWS = Object.keys(VIEW_LABEL) as FigureView[];
const COMPANIONS: CompanionView[] = ["sphere", "sky", "map", "ephemeris"];

/** Views that need the whole width: the positions go under them. */
const WIDE_VIEWS: FigureView[] = ["map", "ephemeris", "strip", "houses", "derive", "sect", "retrograde", "dial"];
/** Views and tabs that read the comparison date. */
const DATED_VIEWS: FigureView[] = ["transits", "tri", "ephemeris"];
const DATED_DETAILS: RailId[] = ["sky", "timing", "vedic", "electional"];
/** Tabs with a longer version. */
const DEEP_DETAILS: RailId[] = ["reading", "vedic", "timing", "rectify", "compare"];

const defaultHouses = (t: Tradition): HouseSystem => (t === "vedic" ? "whole_sign" : "placidus");
const defaultZodiac = (t: Tradition): Zodiac => (t === "vedic" ? "sidereal:lahiri" : "tropical");
const nowIsoMinute = () => new Date().toISOString().slice(0, 16);

type Computed = {
  chart: Chart | null;
  error: string | null;
  utIso: string;
  tzStatus: UTResult["status"] | "";
  natalJd: number | null;
  la: number;
  lo: number;
};

/**
 * The one chart tool on /ephemeris-engine: date and place, the figure, and the
 * positions in one row; examples, details, and the call under it. Everything is
 * computed in the browser, and the inputs live in the address after the #, which
 * browsers never send. The default chart is fixed, so the server draws it too.
 */
export default function Workspace() {
  const engineRef = useRef<Engine | null>(null);
  const toolRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const baseId = useId();

  const first = PLAYGROUND_PRESETS.find((p) => p.id === DEFAULT_PRESET_ID) ?? PLAYGROUND_PRESETS[0];

  const [activePreset, setActivePreset] = useState<string | null>(first.id);
  const [iso, setIso] = useState(first.iso);
  const [lat, setLat] = useState(first.lat);
  const [lon, setLon] = useState(first.lon);
  const [sys, setSys] = useState<HouseSystem>(first.sys);
  const [zodiac, setZodiac] = useState<Zodiac>(first.zodiac);
  const [tzMode, setTzMode] = useState<"utc" | "local">("utc");
  const [place, setPlace] = useState(first.place);
  const [label, setLabel] = useState("");
  const [docKind, setDocKind] = useState<DocKind>("birth");
  const [tradition, setTradition] = useState<Tradition>(first.tradition);
  const [timeUnknown, setTimeUnknown] = useState(false);
  const [kundliStyle, setKundliStyle] = useState<KundliStyle>("north");
  const [topocentric, setTopocentric] = useState(false);
  const [extras, setExtras] = useState(false);
  const [spatial, setSpatial] = useState(false);
  const [orbOverride, setOrbOverride] = useState("");
  const [engineTick, setEngineTick] = useState(0);
  const extraDataRef = useRef<Partial<EngineData>>({});

  const [rail, setRail] = useState<RailId>("reading");
  const [deep, setDeep] = useState(false);
  const [figure, setFigure] = useState<FigureView>("natal");
  /** Which saved chart this one is compared with. */
  const [compareIdx, setCompareIdx] = useState(0);
  const [beside, setBeside] = useState<CompanionView | null>(null);
  const [focus, setFocus] = useState<{ key: string; bodies: string[] } | null>(null);
  const [selectedBody, setSelectedBody] = useState<string | null>(null);
  const [hoveredBody, setHoveredBody] = useState<string | null>(null);

  const [copied, setCopied] = useState<"chart" | "set" | null>(null);
  const [saved, setSaved] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [set, setSet] = useState<Share[]>([]);
  // False on the server and in the first render, which must match it.
  const [mounted, setMounted] = useState(false);
  const [constraints, setConstraints] = useState<Constraint[]>(DEFAULT_FORM);
  const [targetIso, setTargetIso] = useState("");
  // Written to the address only when the reader chose the date.
  const [targetChosen, setTargetChosen] = useState(false);
  const [method, setMethod] = useState<ProgressMethod>("secondary");
  const [harmonicN, setHarmonicN] = useState(5);
  const [previewJd, setPreviewJd] = useState<number | null>(null);
  const [knownRising, setKnownRising] = useState<number | "">("");
  const [stepMin, setStepMin] = useState(20);
  const [win0, setWin0] = useState(0);
  const [win1, setWin1] = useState(24);
  const [rectifyEvents, setRectifyEvents] = useState<Array<{ date: string; note: string }>>([]);
  const [syntheticId, setSyntheticId] = useState<string | null>(null);

  const engine = () => (engineRef.current ??= new Engine(embeddedData));

  const rebuildEngine = useCallback(() => {
    engineRef.current = new Engine({
      ...embeddedData,
      ...extraDataRef.current,
      chebPacks: { ...embeddedData.chebPacks, ...extraDataRef.current.chebPacks },
    });
    setSyntheticId(null);
    setEngineTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!extras) return;
    let cancelled = false;
    loadExtraPacks().then((packs) => {
      if (cancelled) return;
      extraDataRef.current = {
        ...extraDataRef.current,
        ...packs,
        chebPacks: { ...extraDataRef.current.chebPacks, ...packs.chebPacks },
      };
      rebuildEngine();
    }).catch(() => { /* pack fetch optional */ });
    return () => { cancelled = true; };
  }, [extras, rebuildEngine]);

  useEffect(() => {
    if (rail !== "sky" && !(beside === "sky")) return;
    if (extraDataRef.current.deepStars) return;
    let cancelled = false;
    loadDeepStars().then((deepStars) => {
      if (cancelled) return;
      extraDataRef.current = { ...extraDataRef.current, deepStars };
      rebuildEngine();
    }).catch(() => { /* deep field optional */ });
    return () => { cancelled = true; };
  }, [rail, beside, rebuildEngine]);

  const chooseTarget = useCallback((v: string) => {
    setTargetIso(v);
    setTargetChosen(true);
  }, []);

  const switchTradition = (t: Tradition) => {
    if (sys === defaultHouses(tradition)) setSys(defaultHouses(t));
    if (zodiac === defaultZodiac(tradition)) setZodiac(defaultZodiac(t));
    setTradition(t);
    if (t === "vedic") setRail("vedic");
    else if (rail === "vedic") setRail("reading");
    setActivePreset(null);
  };

  const clearSelection = () => {
    setSelectedBody(null);
    setHoveredBody(null);
    setFocus(null);
  };

  const applyPreset = (p: PlaygroundPreset) => {
    setActivePreset(p.id);
    setDocKind("birth");
    setIso(p.iso);
    setLat(p.lat);
    setLon(p.lon);
    setPlace(p.place);
    setLabel("");
    setSys(p.sys);
    setZodiac(p.zodiac);
    setTradition(p.tradition);
    setTzMode("utc");
    setPreviewJd(null);
    setTimeUnknown(Boolean(p.timeUnknown));
    if (p.kundliStyle) setKundliStyle(p.kundliStyle);
    setFigure(p.figure ?? "natal");
    setBeside(null);
    setRail(p.rail ?? "reading");
    if (p.seedSet) { setSet(p.seedSet); setCompareIdx(0); }
    setTargetIso(p.targetIso ?? nowIsoMinute());
    setTargetChosen(Boolean(p.targetIso));
    clearSelection();
  };

  const useNow = () => {
    setActivePreset(null);
    setIso(nowIsoMinute());
    setTzMode("utc");
    setTimeUnknown(false);
    setPreviewJd(null);
  };

  const loadShare = useCallback((s: Share, view: ViewState = {}) => {
    setActivePreset(null);
    setSelectedBody(null);
    setHoveredBody(null);
    setFocus(null);
    setLabel(s.n ?? "");
    setPreviewJd(null);
    if (isFormShare(s)) {
      setDocKind("form");
      setConstraints(s.constraints);
      setFigure("natal");
      setBeside(null);
      setRail("compose");
      return;
    }
    if (!isBirthShare(s)) return;
    const trad = s.trad ?? "western";
    const unknown = s.time === "unknown";
    setDocKind("birth");
    setLat(String(s.la));
    setLon(String(s.lo));
    setTradition(trad);
    setSys(s.h ?? defaultHouses(trad));
    setZodiac(s.z ?? defaultZodiac(trad));
    if (s.kundli) setKundliStyle(s.kundli);
    setTimeUnknown(unknown);
    setPlace(view.place ?? "");
    // The link holds the UT instant. Local time is shown only if it still gives that instant.
    let local = false;
    const p = view.local ? parseIso(view.local) : null;
    if (p) {
      try {
        const { utc } = toUT({ year: p.y, month: p.mo, day: p.d, hour: p.h, minute: p.mi, lat: Number(s.la), lon: Number(s.lo) });
        local = fmtIso(utc.year, utc.month, utc.day, utc.hour, utc.minute) === s.t.slice(0, 16);
      } catch { /* the link's UT stands */ }
    }
    setIso(local ? view.local! : s.t);
    setTzMode(local ? "local" : "utc");

    setFigure(VIEWS.find((v) => v === view.view) ?? "natal");
    setBeside(COMPANIONS.find((v) => v === view.beside) ?? null);
    setRail(DETAILS.find((v) => v === view.detail) ?? (unknown ? "rectify" : trad === "vedic" ? "vedic" : "reading"));
    setOrbOverride(view.orb && Number(view.orb) > 0 ? view.orb : "");
    setHarmonicN(Number(view.n) >= 2 ? Math.min(12, Math.round(Number(view.n))) : 5);
    setTopocentric(Boolean(view.options?.includes("topocentric")));
    setExtras(Boolean(view.options?.includes("extras")));
    setSpatial(Boolean(view.options?.includes("spatial")));
    const at = view.at && parseIso(view.at) ? view.at : null;
    setTargetIso(at ?? nowIsoMinute());
    setTargetChosen(Boolean(at));
  }, []);

  // The address: read when the page opens and when its fragment changes, written
  // after an edit. A link is left as it came until something changes.
  const written = useRef<string | null>(null);
  useEffect(() => {
    const read = () => {
      const { set: urlSet, single } = readUrlState();
      const share = single ?? urlSet?.[0] ?? null;
      if (urlSet?.length) setSet(urlSet);
      if (share) {
        written.current = null;
        loadShare(share, readViewState());
      }
      return share !== null;
    };
    if (!read()) setTargetIso(nowIsoMinute());
    setMounted(true);
    const onHash = () => {
      if (read()) toolRef.current?.scrollIntoView({ block: "start" });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [loadShare]);

  // The chart for the current inputs, or the last good one while an input is wrong.
  const lastGood = useRef<Computed | null>(null);
  const computed = useMemo((): Computed => {
    const none: Computed = { chart: null, error: null, utIso: iso, tzStatus: "", natalJd: null, la: Number(lat), lo: Number(lon) };
    if (docKind === "form") return none;
    const la = Number(lat);
    const lo = Number(lon);
    const at = parseIso(iso);
    if (!at) return { ...none, error: "Enter the date and time in YYYY-MM-DD HH:MM format (for example, 2000-08-22 12:00)." };
    if (!lat.trim() || !Number.isFinite(la) || Math.abs(la) > 90) return { ...none, error: "Latitude must be a number between -90 and 90." };
    if (!lon.trim() || !Number.isFinite(lo) || Math.abs(lo) > 180) return { ...none, error: "Longitude must be a number between -180 and 180 (east positive)." };

    let { y, mo, d, h, mi } = at;
    if (timeUnknown) { h = 12; mi = 0; }
    let status: Computed["tzStatus"] = "";
    if (tzMode === "local" && !timeUnknown) {
      try {
        const t = toUT({ year: y, month: mo, day: d, hour: h, minute: mi, lat: la, lon: lo });
        ({ year: y, month: mo, day: d, hour: h, minute: mi } = t.utc);
        status = t.status;
      } catch {
        return { ...none, error: "Could not determine a time zone for these coordinates. Switch the time zone to UT instead." };
      }
    }
    try {
      const jd = julianDay(y, mo, d, h, mi, 0);
      const orb = Number(orbOverride);
      const orbs = orb > 0
        ? Object.fromEntries((["conjunction", "sextile", "square", "trine", "opposition"] as const).map((k) => [k, orb]))
        : undefined;
      const c = engine().chartAt(previewJd ?? jd, la, lo, {
        houseSystem: sys,
        zodiac,
        topocentric,
        observer: topocentric ? { lat: la, lonEast: lo } : undefined,
        bodies: extras ? [...new Set([...EXTRA_BODIES, ...extraBodyIds(engine())])] : undefined,
        separation: spatial ? "spatial" : undefined,
        orbs: orbs as typeof DEFAULT_ORBS | undefined,
      });
      return { chart: c as Chart, error: null, utIso: fmtIso(y, mo, d, h, mi), tzStatus: status, natalJd: jd, la, lo };
    } catch {
      return { ...none, error: "This date falls outside the engine's supported calculation range." };
    }
    // engineTick: a rebuilt engine has more bodies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso, lat, lon, sys, zodiac, tzMode, docKind, timeUnknown, previewJd, topocentric, extras, spatial, orbOverride, engineTick]);
  useEffect(() => {
    if (computed.chart) lastGood.current = computed;
  }, [computed]);
  const stale = computed.error !== null && lastGood.current !== null;
  // Everything drawn uses the place of the chart that is drawn, not a half-typed one.
  const { chart, utIso, natalJd, la, lo } = stale ? lastGood.current! : computed;
  const { error, tzStatus } = computed;

  const compiled = useMemo(() => (docKind === "form" ? compileForm(constraints) : null), [docKind, constraints]);

  const targetJd = useMemo(() => {
    if (!targetIso) return natalJd;
    try { return jdFromIso(targetIso); }
    catch { return natalJd; }
  }, [targetIso, natalJd]);

  // What the sky does now, for the Timing tab.
  const today = useMemo(() => {
    if (!mounted || rail !== "timing") return null;
    const n = new Date();
    const jd = julianDay(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate(), n.getUTCHours(), n.getUTCMinutes());
    const e = engine();
    try {
      const moon = e.longitude("moon", jd, { zodiac });
      const voc = voidOfCourse(e, jd, zodiac);
      const hour = Number.isFinite(la) ? planetaryHour(e, jd, la, lo) : null;
      const bodies: Record<string, { lon: number }> = {};
      for (const b of BODIES) bodies[b] = { lon: e.longitude(b as BodyId, jd, { zodiac }) };
      const patterns = detectPatternsIn(bodies).slice(0, 2);
      const hits = chart && natalJd != null && Math.abs(jd - natalJd) > 0.25
        ? transitAspects(chart, e, jd, { zodiac, maxOrb: 2 }).slice(0, 2)
        : [];
      const st = ["mercury", "venus", "mars", "jupiter", "saturn"].flatMap((b) =>
        stations(e, b as BodyId, jd - 0.4, jd + 1.2, 1).map(([sjd, dir]) => ({ body: b, jd: sjd, dir })),
      );
      return { jd, moon, voc, hour, patterns, hits, st };
    } catch {
      return null;
    }
  }, [mounted, rail, la, lo, zodiac, chart, natalJd]);

  const readingInputs = useMemo(() => {
    if (!chart) return null;
    try {
      return { stars: engine().starConjunctions(chart, { orb: 1 }), lots: engine().lots(chart) };
    } catch {
      return { stars: [], lots: [] };
    }
  }, [chart]);

  const transit = useMemo(() => {
    if (!chart || (figure !== "transits" && figure !== "tri")) return null;
    if (targetJd == null) return null;
    const tchart = engine().chartAt(targetJd, la, lo, { houseSystem: sys, zodiac });
    const contacts: SynContact[] = [];
    for (const nb of BODIES) {
      const np = chart.bodies[nb];
      if (!np) continue;
      for (const tb of BODIES) {
        const tp = tchart.bodies[tb];
        if (!tp) continue;
        const asp = crossAspect(np.lon, tp.lon);
        if (asp) contacts.push({ aBody: nb, bBody: tb, aspect: asp.aspect, orb: asp.orb });
      }
    }
    return { chart: tchart, contacts };
  }, [chart, figure, la, lo, sys, zodiac, targetJd]);

  const progressed = useMemo(() => {
    if (!chart || figure !== "tri" || natalJd == null || targetJd == null) return null;
    try {
      if (method === "solar-arc") {
        const arc = solarArc(engine(), natalJd, targetJd, undefined, zodiac);
        return { chart: directedChart(chart, arc), stamp: "directed" as const };
      }
      const pjd = progressedJd(natalJd, targetJd);
      return {
        chart: engine().chartAt(pjd, la, lo, { houseSystem: sys, zodiac }),
        stamp: "progressed" as const,
      };
    } catch { return null; }
  }, [chart, figure, natalJd, targetJd, method, la, lo, sys, zodiac]);

  const windows = useMemo(() => {
    if (rail !== "rectify" || docKind !== "birth" || !iso) return [];
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return [];
    try { return risingWindows(engine(), iso, la, lo, stepMin, win0, win1); }
    catch { return []; }
  }, [rail, docKind, iso, la, lo, stepMin, win0, win1]);

  useEffect(() => {
    setFocus(null);
    setSelectedBody(null);
    setHoveredBody(null);
  }, [chart]);

  const selectBody = (body: string | null) => {
    setSelectedBody(body);
    setFocus(null);
  };

  /** Show only these bodies on the wheel: an aspect or a configuration. */
  const isolate = (key: string, bodies: string[]) => {
    const off = focus?.key === key;
    setFocus(off ? null : { key, bodies });
    setSelectedBody(null);
    setFigure("natal");
  };

  const formWheel = useMemo(() => (compiled ? formAsWheel(compiled.longitudes) : null), [compiled]);
  const widgetParams = useMemo(() => {
    if (!chart) return null;
    return playgroundChartParams(chart.jdUt, la, lo, sys, place || undefined);
  }, [chart, la, lo, sys, place]);

  const figureChart = useMemo(() => {
    if (docKind === "form" && formWheel) return formWheel;
    if (!chart) return null;
    if (figure === "harmonic") return harmonicWheel(engine(), natalJd ?? chart.jdUt, harmonicN, chart, zodiac);
    if (figure === "antiscia") return antisciaWheel(chart);
    if (figure === "heliocentric") return heliocentricWheel(engine(), natalJd ?? chart.jdUt);
    return chart;
  }, [docKind, formWheel, chart, figure, natalJd, harmonicN, zodiac]);

  const births = useMemo(() => set.filter(isBirthShare), [set]);
  const other = births[compareIdx] ?? births[0];
  const otherName = other ? other.n || `${readableIso(other.t)} UT` : "";
  const otherChart = useMemo(() => {
    if (!other || (figure !== "compare" && rail !== "compare")) return null;
    try {
      return engine().chartAt(jdFromIso(other.t), Number(other.la), Number(other.lo), { houseSystem: other.h, zodiac: other.z });
    } catch { return null; }
  }, [other, figure, rail]);

  const figureOpts = useMemo(
    () => VIEWS.filter((v) => v !== "compare" || other)
      .map((v): [FigureView, string] => [v, v === "natal" && tradition === "vedic" ? "Kundli" : VIEW_LABEL[v]]),
    [tradition, other],
  );

  // The view of two charts needs a second one.
  useEffect(() => {
    if (figure === "compare" && !other) setFigure("natal");
  }, [figure, other]);

  // Four tabs, then the ones this chart calls for, then whichever the reader chose.
  const birthCount = births.length;
  const tabs = useMemo((): RailId[] => {
    if (docKind === "form") return FORM_DETAILS;
    const t: RailId[] = ["reading", "placements", "aspects", "sky"];
    if (tradition === "vedic") t.push("vedic");
    if (timeUnknown) t.push("rectify");
    if (birthCount) t.push("compare");
    return t.includes(rail) ? t : [...t, rail];
  }, [docKind, tradition, timeUnknown, birthCount, rail]);
  const moreDetails = docKind === "form" ? [] : DETAILS.filter((d) => !tabs.includes(d));
  const tab = tabs.includes(rail) ? rail : tabs[0];

  const onTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const next =
      e.key === "ArrowRight" ? (idx + 1) % tabs.length
      : e.key === "ArrowLeft" ? (idx - 1 + tabs.length) % tabs.length
      : e.key === "Home" ? 0
      : e.key === "End" ? tabs.length - 1
      : null;
    if (next === null) return;
    e.preventDefault();
    setRail(tabs[next]);
    tabRefs.current[tabs[next]]?.focus();
  };

  const payload = (): Share =>
    docKind === "form"
      ? formShareOf(constraints, label)
      : birthShareOf({ t: utIso, la: lat, lo: lon, h: sys, z: zodiac, n: label, trad: tradition, kundli: kundliStyle, timeUnknown });

  const options = [topocentric && "topocentric", extras && "extras", spatial && "spatial"].filter((o): o is string => !!o);
  const fragment = writeFragment(
    payload(),
    docKind === "form"
      ? {}
      : {
          view: figure === "natal" ? undefined : figure,
          beside: beside ?? undefined,
          detail: tab,
          at: targetChosen ? targetIso : undefined,
          orb: orbOverride || undefined,
          n: harmonicN === 5 ? undefined : String(harmonicN),
          options,
          place: place || undefined,
          local: tzMode === "local" && !timeUnknown ? iso : undefined,
        },
    set,
  );
  useEffect(() => {
    if (!mounted || error) return undefined;
    if (written.current === null) {
      written.current = fragment;
      return undefined;
    }
    if (written.current === fragment) return undefined;
    const t = window.setTimeout(() => {
      written.current = fragment;
      window.history.replaceState(window.history.state, "", `#${fragment}`);
    }, 500);
    return () => window.clearTimeout(t);
  }, [mounted, error, fragment]);

  // One spoken sentence for each new chart, after the reader stops changing it.
  const spoken = useRef<Chart | null>(null);
  useEffect(() => {
    if (!mounted || !chart) return undefined;
    if (spoken.current === null) {
      spoken.current = chart;
      return undefined;
    }
    const t = window.setTimeout(() => {
      if (spoken.current === chart) return;
      spoken.current = chart;
      setStatusMessage(
        `Chart computed. Sun ${fmtLon(chart.bodies.sun!.lon).trim()}, Moon ${fmtLon(chart.bodies.moon!.lon).trim()}, Ascendant ${fmtLon(chart.angles.asc).trim()}.`,
      );
    }, 900);
    return () => window.clearTimeout(t);
  }, [mounted, chart]);

  const flash = (what: "chart" | "set") => {
    setCopied(what);
    setStatusMessage("Link copied.");
    window.setTimeout(() => setCopied(null), 2000);
  };
  const copyLink = (what: "chart" | "set", hash: string) => {
    const url = `${window.location.origin}${window.location.pathname}#${hash}`;
    if (what === "chart") {
      written.current = fragment;
      window.history.replaceState(window.history.state, "", url);
    }
    navigator.clipboard?.writeText(url).then(() => flash(what)).catch(() => {
      setStatusMessage("Could not copy automatically. You can copy the shareable link directly from the address bar.");
    });
  };

  const changed =
    Number(docKind === "form") + Number(tradition !== "western") + Number(sys !== defaultHouses(tradition))
    + Number(zodiac !== defaultZodiac(tradition)) + Number(Number(orbOverride) > 0) + Number(beside !== null)
    + options.length + Number(label.trim() !== "");

  const where = place || `${Number(la.toFixed(2))}, ${Number(lo.toFixed(2))}`;
  const when = previewJd != null
    ? `${readableIso(isoFromJd(previewJd))} UT`
    : timeUnknown
      ? `${readableIso(utIso, false)}, time unknown`
      : `${readableIso(utIso)} UT`;
  const against = targetJd != null ? `${readableIso(isoFromJd(targetJd))} UT` : "";

  const caption = (() => {
    if (docKind === "form") {
      return <>Closest planetary longitudes matching your constraint list (no date or houses), computed with <code>compileForm</code>.</>;
    }
    const base = `${when}, ${where}`;
    switch (figure) {
      case "transits":
        return <>Inner wheel: {base}. Outer wheel: transiting sky for {against}.</>;
      case "compare":
        return <>Inner wheel: {base}. Outer wheel: {otherName}, with inter-chart aspects from <code>synastryAspects</code>.</>;
      case "tri":
        return <>Inner to outer: natal chart ({base}), progressions, and transits for {against}.</>;
      case "map":
        return <>Astrocartography lines showing where each body rises, sets, or culminates at {when}, via <code>astrocartography</code>.</>;
      case "ephemeris":
        return <>Ecliptic longitudes of seven bodies spanning 45 days before and after {against}, via <code>ephemeris</code>.</>;
      case "strip":
        return <>Ecliptic longitudes of ten bodies at {when}, via <code>engine.chart</code>.</>;
      case "harmonic":
        return <>Harmonic {harmonicN} chart for {when} (all longitudes multiplied by {harmonicN}), via <code>harmonicChart</code>.</>;
      case "antiscia":
        return <>Antiscia positions for {when}, mirrored across the solstice axis via <code>antiscion</code>.</>;
      case "heliocentric":
        return <>Heliocentric planetary positions viewed from the Sun at {when}, via <code>engine.heliocentric</code>.</>;
      default:
        return (
          <>
            {zodiac === "tropical" ? "Tropical" : "Sidereal"} chart for {base} using {houseSystemName(chart?.houseSystem ?? sys)} houses, computed with{" "}
            <code>engine.chart</code>.
          </>
        );
    }
  })();

  const note = (() => {
    if (!chart || docKind === "form") return null;
    const out: string[] = [];
    if (chart.houseSystem !== sys) {
      out.push(`${houseSystemName(sys)} houses are undefined at this latitude, so the chart falls back to ${houseSystemName(chart.houseSystem)} houses.`);
    }
    if (timeUnknown && previewJd == null) {
      out.push("Because the birth time is unknown, this chart is cast for noon UT. The Ascendant, house cusps, and exact Moon degree are approximate.");
    }
    const range = chart.warnings.flatMap((w) => (w.kind === "outside_validated_range" ? [w] : []));
    if (range.length > 2) {
      out.push(`This date falls outside the span validated against JPL Horizons (${range[0].validated.from} to ${range[0].validated.to}). Positions are still computed, though unverified against reference ephemerides.`);
    } else if (range.length) {
      out.push(`${range.map((w) => bodyName(w.body)).join(" and ")} ${range.length > 1 ? "fall" : "falls"} outside ${range.length > 1 ? "their" : "its"} validated span (${range[0].validated.from} to ${range[0].validated.to}).`);
    }
    for (const w of chart.warnings) {
      if (w.kind === "delta_t_uncertain") {
        out.push(`Historical clock offset (ΔT) this far from the present is uncertain by about ${Math.round(w.sigmaSeconds)} seconds, shifting the Ascendant by roughly ${w.angleSmearDeg}°.`);
      }
    }
    return out.length ? out.join(" ") : null;
  })();

  const code = useMemo(
    () =>
      buildPlaygroundCode({
        docKind, utIso: previewJd != null ? isoFromJd(previewJd) : utIso, targetIso: targetIso || utIso, lat: la, lon: lo, sys, zodiac, tradition,
        figure, rail: tab, topocentric, spatial, extras, orbOverride, harmonicN, selectedBody, constraints, other,
      }),
    [docKind, utIso, previewJd, targetIso, la, lo, sys, zodiac, tradition, figure, tab, topocentric, spatial, extras, orbOverride, harmonicN, selectedBody, constraints, other],
  );

  const skyExtraBodies = useMemo(
    () => [
      ...(syntheticId ? [syntheticId] : []),
      ...(extras ? extraBodyIds(engine()).filter((id) => id !== syntheticId) : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syntheticId, extras, engineTick],
  );

  const wide = docKind === "birth" && (beside !== null || WIDE_VIEWS.includes(figure));
  const datedView = docKind === "birth" && (DATED_VIEWS.includes(figure) || beside === "sky" || beside === "ephemeris");
  const datedTab = docKind === "birth" && !datedView && DATED_DETAILS.includes(tab);
  const scrubber = natalJd != null && targetJd != null ? (
    <TimeScrubber
      engine={engine()}
      natalJd={natalJd}
      targetJd={targetJd}
      targetIso={targetIso || isoFromJd(targetJd)}
      setTargetIso={chooseTarget}
      lat={la}
      lon={lo}
      zodiac={zodiac}
      chart={chart}
      selectedBody={selectedBody}
    />
  ) : null;

  const preset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setActivePreset(null);
  };

  return (
    <div className="tool chart-tool" id="playground" ref={toolRef} data-stale={stale || undefined}>
      <div className="chart-row" data-layout={docKind === "form" ? "form" : wide ? "wide" : "row"}>
        <WorkspaceControls
          summary={docKind === "form" ? label || "Archetypal form" : `${when}, ${where}`}
          tradition={tradition}
          onSwitchTradition={switchTradition}
          kundliStyle={kundliStyle}
          setKundliStyle={setKundliStyle}
          docKind={docKind}
          onSwitchDocKind={(kind) => {
            setDocKind(kind);
            setRail(kind === "form" ? "compose" : "reading");
            setFigure("natal");
            setActivePreset(null);
          }}
          iso={iso}
          utIso={utIso}
          setIso={(v) => { setIso(v); setPreviewJd(null); setActivePreset(null); }}
          setExactUt={(v) => {
            const p = parseIso(v);
            setIso(p ? fmtIso(p.y, p.mo, p.d, p.h, p.mi) : v);
            setTzMode("utc");
            setPreviewJd(null);
            setActivePreset(null);
          }}
          lat={lat}
          lon={lon}
          setCoords={(nLat, nLon, name) => { setLat(nLat); setLon(nLon); setPlace(name); setActivePreset(null); }}
          sys={sys}
          setSys={preset(setSys)}
          zodiac={zodiac}
          setZodiac={preset(setZodiac)}
          tzMode={tzMode}
          setTzMode={preset(setTzMode)}
          place={place}
          onPickCity={(c) => {
            setLat(String(c.lat));
            setLon(String(c.lon));
            setPlace(`${c.name}, ${c.country}`);
            setTzMode("local");
            setActivePreset(null);
          }}
          label={label}
          setLabel={setLabel}
          timeUnknown={timeUnknown}
          setTimeUnknown={(v) => {
            setTimeUnknown(v);
            setPreviewJd(null);
            setActivePreset(null);
            if (v) setRail("rectify");
            else if (rail === "rectify") setRail("reading");
          }}
          onUseNow={useNow}
          topocentric={topocentric}
          setTopocentric={setTopocentric}
          extras={extras}
          setExtras={setExtras}
          spatial={spatial}
          setSpatial={setSpatial}
          orbOverride={orbOverride}
          setOrbOverride={setOrbOverride}
          beside={beside}
          setBeside={setBeside}
          changed={changed}
          error={error}
          clockNote={
            tzStatus === "ambiguous"
              ? "Daylight saving ended on this date, so this local time occurred twice. Using the first occurrence."
              : tzStatus === "nonexistent"
                ? "Daylight saving began on this date and skipped this local time. Using the time immediately after the shift."
                : null
          }
          set={set}
          copied={copied}
          saved={saved}
          onShare={() => copyLink("chart", fragment)}
          onAddToSet={() => {
            setSet((prev) => [...prev, payload()]);
            setSaved(true);
            setStatusMessage("Chart added to your saved list and encoded in the URL.");
            window.setTimeout(() => setSaved(false), 2000);
          }}
          onShareSet={() => copyLink("set", `s=${b64urlEncode({ v: 1, c: set })}`)}
          onLoadShare={(s) => loadShare(s)}
          onRemoveFromSet={(i) => setSet((prev) => prev.filter((_, j) => j !== i))}
        />

        <VizStage
          engine={engine()}
          docKind={docKind}
          tradition={tradition}
          kundliStyle={kundliStyle}
          chart={chart}
          formWheel={formWheel}
          figureChart={figureChart}
          figure={figure}
          setFigure={(v) => { setFigure(v); setFocus(null); }}
          figureOpts={figureOpts}
          paired={beside !== null}
          companion={beside ?? "sphere"}
          harmonicN={harmonicN}
          setHarmonicN={setHarmonicN}
          natalJd={natalJd}
          targetJd={targetJd}
          lat={la}
          lon={lo}
          place={place}
          zodiac={zodiac}
          extraBodies={skyExtraBodies}
          widgetParams={widgetParams}
          transit={transit}
          other={otherChart ? { chart: otherChart, name: otherName } : null}
          progressed={progressed}
          focusBodies={focus?.bodies}
          selectedBody={selectedBody}
          hoveredBody={hoveredBody}
          onSelectBody={selectBody}
          onHoverBody={setHoveredBody}
          onRelocate={(nLat, nLon, name) => {
            setLat(String(nLat));
            setLon(String(nLon));
            // The clock keeps its instant when the place moves.
            setIso(utIso);
            setTzMode("utc");
            setPlace(name ?? "");
            setActivePreset(null);
          }}
          caption={caption}
          note={note}
        />

        {chart && docKind === "birth" ? (
          <Positions
            chart={chart}
            selectedBody={selectedBody}
            hoveredBody={hoveredBody}
            onSelectBody={selectBody}
            onHoverBody={setHoveredBody}
          />
        ) : null}
      </div>

      {datedView ? <div className="tool__details">{scrubber}</div> : null}

      <div className="tool__details">
        <Examples engine={engine()} active={activePreset} onSelect={applyPreset} />
      </div>

      <section className="tool__details chart-details" aria-label="Details of this chart">
        <div className="chart-details__head">
          <div className="chart-tabs" role="tablist" aria-label="Details">
            {tabs.map((d, i) => (
              <button
                key={d}
                ref={(el) => { tabRefs.current[d] = el; }}
                id={`${baseId}-${d}`}
                type="button"
                role="tab"
                aria-selected={tab === d}
                aria-controls={`${baseId}-panel`}
                tabIndex={tab === d ? 0 : -1}
                onClick={() => setRail(d)}
                onKeyDown={(e) => onTabKeyDown(e, i)}
              >
                {DETAIL_LABEL[d]}
              </button>
            ))}
          </div>
          {moreDetails.length ? (
            <div className="chart-details__more">
              <label className="sr-only" htmlFor={`${baseId}-more`}>More details</label>
              <select id={`${baseId}-more`} value="" onChange={(e) => e.target.value && setRail(e.target.value as RailId)}>
                <option value="">More details</option>
                {moreDetails.map((d) => <option key={d} value={d}>{DETAIL_LABEL[d]}</option>)}
              </select>
            </div>
          ) : null}
        </div>

        <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-${tab}`} className="chart-panel">
          {datedTab ? scrubber : null}
          {DEEP_DETAILS.includes(tab) && !(tab === "compare" && !birthCount) ? (
            <label className="chart-check">
              <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} />
              Show advanced details
            </label>
          ) : null}

          {tab === "reading" && chart && readingInputs && (
            <ReadingTab
              chart={chart}
              engine={engine()}
              lat={la}
              lonEast={lo}
              zodiac={zodiac}
              stars={readingInputs.stars}
              lots={readingInputs.lots}
              selectedBody={selectedBody}
              showIds={deep}
            />
          )}
          {tab === "placements" && chart && (
            <PlacementsPanel
              chart={chart}
              engine={engine()}
              lat={la}
              lon={lo}
              zodiac={zodiac}
              extras={extras}
              focus={focus}
              onToggle={isolate}
            />
          )}
          {tab === "aspects" && chart && (
            <Aspectarian chart={chart} onIsolate={(bodies) => isolate(bodies.join("-"), bodies)} isolated={focus?.key ?? null} />
          )}
          {tab === "timing" && chart && natalJd != null && targetJd != null && (
            <>
              {today ? (
                <section className="chart-part">
                  <h3>The sky now</h3>
                  <ul className="chart-list">
                    <li>
                      The Moon is at {fmtLon(today.moon).trim()}
                      {today.voc.isVoid ? " (void of course)" : ""}.
                    </li>
                    {today.hour ? <li>Current planetary hour: {bodyName(today.hour.ruler)}.</li> : null}
                    {today.hits.map((h, i) => (
                      <li key={i}>{bodyName(h.transit)} {h.aspect} natal {bodyName(h.natal)} (orb {h.orb}°).</li>
                    ))}
                    {today.st.map((s, i) => (
                      <li key={`st${i}`}>{bodyName(s.body)} stations {s.dir} on {readableIso(isoFromJd(s.jd))} UT.</li>
                    ))}
                    {today.patterns.map((p, i) => <li key={`p${i}`}>Active sky configuration: {PATTERN_LABEL[p.kind] ?? p.kind}.</li>)}
                  </ul>
                </section>
              ) : null}
              <TimingPanel
                engine={engine()}
                natal={chart}
                natalJd={natalJd}
                targetJd={targetJd}
                lat={la}
                lon={lo}
                zodiac={zodiac}
                advanced={deep}
                sys={sys}
                method={method}
                setMethod={setMethod}
                onSetTarget={chooseTarget}
              />
            </>
          )}
          {tab === "compose" && (
            <ComposePanel
              engine={engine()}
              natal={chart}
              natalJd={natalJd}
              lat={la}
              lon={lo}
              zodiac={zodiac}
              constraints={constraints}
              setConstraints={setConstraints}
              onDraw={docKind === "form" ? undefined : () => { setDocKind("form"); setFigure("natal"); setActivePreset(null); }}
            />
          )}
          {tab === "sky" && chart && (
            <InteractiveSkyViewTab
              engine={engine()}
              jdUt={targetJd ?? chart.jdUt}
              lat={la}
              lonEast={lo}
              extraBodies={skyExtraBodies}
              selectedBody={selectedBody}
              hoveredBody={hoveredBody}
              onSelectBody={selectBody}
              onHoverBody={setHoveredBody}
            />
          )}
          {tab === "rectify" && (
            <RectifyPanel
              windows={windows}
              knownRising={knownRising}
              setKnownRising={setKnownRising}
              stepMin={stepMin}
              setStepMin={setStepMin}
              win0={win0}
              setWin0={setWin0}
              win1={win1}
              setWin1={setWin1}
              previewStart={windows.find((w) => previewJd != null && Math.abs(w.midJd - previewJd) < 1e-6)?.startJd ?? null}
              onPreview={(w) => {
                setPreviewJd(w.midJd);
                setFigure("natal");
              }}
              onApply={(w) => {
                setIso(isoFromJd(w.midJd));
                setTzMode("utc");
                setPreviewJd(null);
                setTimeUnknown(false);
                setActivePreset(null);
              }}
              events={rectifyEvents}
              setEvents={setRectifyEvents}
              engine={engine()}
              lat={la}
              lon={lo}
              zodiac={zodiac}
              advanced={deep}
            />
          )}
          {tab === "vedic" && chart && natalJd != null && (
            <VedicPanel
              engine={engine()}
              chart={chart}
              natalJd={natalJd}
              targetJd={targetJd ?? natalJd}
              zodiac={zodiac}
              advanced={deep}
              lat={la}
              lon={lo}
            />
          )}
          {tab === "compare" && chart && (
            <ComparePanel
              engine={engine()}
              natal={chart}
              births={births}
              other={other}
              otherChart={otherChart}
              onPickOther={setCompareIdx}
              loadShare={(s) => loadShare(s)}
              loadExample={() => applyPreset(PLAYGROUND_PRESETS.find((p) => p.id === "synastry-pair")!)}
              advanced={deep}
              lat={la}
              lon={lo}
              zodiac={zodiac}
            />
          )}
          {tab === "electional" && targetJd != null && (
            <ElectionalPanel engine={engine()} targetJd={targetJd} lat={la} lon={lo} zodiac={zodiac} />
          )}
          {tab === "synthetic" && natalJd != null && (
            <SyntheticPanel engine={engine()} natalJd={natalJd} onRegistered={setSyntheticId} />
          )}
        </div>
      </section>

      <CodeCallDrawer code={code} chart={docKind === "form" ? null : chart} />
      <p className="sr-only" role="status" aria-live="polite">{statusMessage}</p>
    </div>
  );
}
