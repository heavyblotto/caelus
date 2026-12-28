"use client";

import { useId, useMemo } from "react";
import dynamic from "next/dynamic";
import { synastryAspects } from "caelus";
import {
  angularity, dignityScore, ephemeris, fmtLon,
  type BodyId, type Chart, type Engine, type Zodiac,
} from "caelus";
import type { WheelChart } from "caelus-wheel";
import { Measured } from "caelus-widgets/measured";
import BiWheel, { type SynContact } from "../BiWheel";
import { WHEEL_LINE_COLORS, WHEEL_LINE_DASHES, WHEEL_THEME_PLOT, wheelLabelsAt, wheelThemeAt } from "../../lib/wheelTheme";
import LongitudeScale from "../motifs/LongitudeScale";
import type { KundliStyle, Tradition } from "../../lib/share";
import {
  CLASSICAL, bodyName, speedRegime,
  type CompanionView, type DocKind, type FigureView, type PlaygroundChartParams,
} from "./util";
import {
  InteractiveChartSphere,
  InteractiveChartWheel,
  InteractiveEphemerisGraph,
  InteractiveKundli,
  InteractiveSkyViewTab,
} from "./VizBridge";
import LocationalMap from "./LocationalMap";

function Loading() {
  return <p className="help">Rendering chart...</p>;
}

const HouseComparatorSlot = dynamic(() => import("./widgets/HouseComparatorSlot"), { ssr: false, loading: Loading });
const SectFlipSlot = dynamic(() => import("./widgets/SectFlipSlot"), { ssr: false, loading: Loading });
const DerivationSlot = dynamic(() => import("./widgets/DerivationSlot"), { ssr: false, loading: Loading });
const RetrogradeSlot = dynamic(() => import("./widgets/RetrogradeSlot"), { ssr: false, loading: Loading });
const AspectDialSlot = dynamic(() => import("./widgets/AspectDialSlot"), { ssr: false, loading: Loading });

/** Views in the row of buttons; the others are in the More views menu. */
const MAIN_VIEWS: FigureView[] = ["natal", "transits", "sphere", "houses"];

/** These figures are made for the tropical zodiac and do not read the zodiac option. */
const TROPICAL_ONLY: FigureView[] = ["houses", "derive", "sect", "retrograde", "dial"];

const SHORT: Record<string, string> = {
  sun: "Su", moon: "Mo", mercury: "Me", venus: "Ve", mars: "Ma",
  jupiter: "Ju", saturn: "Sa", uranus: "Ur", neptune: "Ne", pluto: "Pl",
};

/** Widest a wheel is drawn, so it and the positions beside it fit one screen. */
const WHEEL_MAX = 480;

export interface VizStageProps {
  engine: Engine;
  docKind: DocKind;
  tradition: Tradition;
  kundliStyle: KundliStyle;
  chart: Chart | null;
  formWheel: WheelChart | null;
  figureChart: WheelChart | null;
  figure: FigureView;
  setFigure: (v: FigureView) => void;
  figureOpts: Array<[FigureView, string]>;
  paired: boolean;
  companion: CompanionView;
  harmonicN: number;
  setHarmonicN: (n: number) => void;
  natalJd: number | null;
  targetJd: number | null;
  lat: number;
  lon: number;
  place: string;
  zodiac: Zodiac;
  extraBodies: string[];
  widgetParams: PlaygroundChartParams | null;
  transit: { chart: Chart; contacts: SynContact[] } | null;
  /** The saved chart this one is compared with. */
  other: { chart: Chart; name: string } | null;
  progressed: { chart: Chart; stamp: "directed" | "progressed" } | null;
  focusBodies?: string[];
  selectedBody: string | null;
  hoveredBody: string | null;
  onSelectBody: (body: string | null) => void;
  onHoverBody: (body: string | null) => void;
  onRelocate: (lat: number, lon: number, name?: string) => void;
  /** One sentence: what is drawn, for when and where, and the call that computed it. */
  caption: React.ReactNode;
  /** A limit on trusting the answer. */
  note: string | null;
}

export default function VizStage({
  engine,
  docKind,
  tradition,
  kundliStyle,
  chart,
  formWheel,
  figureChart,
  figure,
  setFigure,
  figureOpts,
  paired,
  companion,
  harmonicN,
  setHarmonicN,
  natalJd,
  targetJd,
  lat,
  lon,
  place,
  zodiac,
  extraBodies,
  widgetParams,
  transit,
  other,
  progressed,
  focusBodies,
  selectedBody,
  hoveredBody,
  onSelectBody,
  onHoverBody,
  onRelocate,
  caption,
  note,
}: VizStageProps) {
  const id = useId();
  const mainViews = figureOpts.filter(([v]) => MAIN_VIEWS.includes(v));
  const moreViews = figureOpts.filter(([v]) => !MAIN_VIEWS.includes(v));
  const inMore = moreViews.some(([v]) => v === figure);
  const activeBody = hoveredBody ?? selectedBody;
  const activeJd = targetJd ?? natalJd ?? chart?.jdUt ?? null;

  const ephemerisSeries = useMemo(() => {
    const needsEph = figure === "ephemeris" || (paired && companion === "ephemeris");
    if (!needsEph || activeJd == null) return null;
    try {
      return ephemeris(engine, ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn"], {
        start: activeJd - 45,
        end: activeJd + 45,
        step: 2,
        zodiac,
      });
    } catch {
      return null;
    }
  }, [figure, paired, companion, activeJd, engine, zodiac]);

  const bodyTelemetry = useMemo(() => {
    if (!chart || !activeBody) return null;
    const p = chart.bodies[activeBody];
    if (!p) return null;
    const sun = chart.bodies.sun;
    const sect: "day" | "night" = sun && sun.house >= 7 ? "day" : "night";
    const isClassical = (CLASSICAL as readonly string[]).includes(activeBody);
    const dig = isClassical ? dignityScore(activeBody as BodyId, p.lon, sect) : null;
    const digLabel = dig
      ? dig.rulership
        ? "domicile"
        : dig.exaltation
          ? "exalted"
          : dig.detriment
            ? "detriment"
            : dig.fall
              ? "fall"
              : dig.peregrine
                ? "peregrine"
                : `score ${dig.total}`
      : null;
    const aspectCount = chart.aspects.filter((a) => a.a === activeBody || a.b === activeBody).length;
    return {
      body: activeBody,
      pos: p,
      digLabel,
      digScore: dig?.total ?? null,
      aspectCount,
      regime: speedRegime(p.speed, p.retrograde),
    };
  }, [chart, activeBody]);

  const handleSelectBody = (body: string | null) => {
    if (!body) {
      onSelectBody(null);
      return;
    }
    onSelectBody(selectedBody === body ? null : body);
  };

  return (
    <div className="tool__stage chart-stage">
      <div className="chart-stage__head">
        <h2 className="tool__title">Chart</h2>
        {docKind === "birth" && (
          <>
            <div className="seg" role="group" aria-label="View">
              {mainViews.map(([v, name]) => (
                <button key={v} type="button" className="seg__btn" aria-pressed={figure === v} onClick={() => setFigure(v)}>
                  {name}
                </button>
              ))}
            </div>
            <div className="chart-stage__more" data-on={inMore || undefined}>
              <label className="sr-only" htmlFor={`${id}-more`}>More views</label>
              <select id={`${id}-more`} value={inMore ? figure : ""} onChange={(e) => e.target.value && setFigure(e.target.value as FigureView)}>
                <option value="">More views</option>
                {moreViews.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
              </select>
            </div>
          </>
        )}
      </div>

        <div className={paired && docKind === "birth" ? "chart-figure chart-figure--two" : "chart-figure"}>
          <div className="chart-figure__pane">
            {docKind === "form" && formWheel && (
              <Measured max={WHEEL_MAX}>
                {(width) => (
                  <InteractiveChartWheel
                    chart={formWheel}
                    size={width}
                    theme={wheelThemeAt(width)}
                    labels={wheelLabelsAt(width)}
                    selectedBody={selectedBody}
                    hoveredBody={hoveredBody}
                    onSelectBody={handleSelectBody}
                    onHoverBody={onHoverBody}
                  />
                )}
              </Measured>
            )}

            {docKind === "birth" && chart && figure === "natal" && tradition === "western" && figureChart && (
              <Measured max={WHEEL_MAX}>
                {(width) => (
                  <InteractiveChartWheel
                    chart={figureChart === chart ? chart : figureChart}
                    size={width}
                    bodies={focusBodies}
                    theme={wheelThemeAt(width)}
                    labels={wheelLabelsAt(width)}
                    selectedBody={selectedBody}
                    hoveredBody={hoveredBody}
                    onSelectBody={handleSelectBody}
                    onHoverBody={onHoverBody}
                  />
                )}
              </Measured>
            )}

            {docKind === "birth" && chart && figure === "natal" && tradition === "vedic" && (
              <div className="stack--sm">
                <Measured max={WHEEL_MAX}>
                  {(width) => (
                    <InteractiveKundli
                      chart={chart}
                      layout={kundliStyle}
                      size={width}
                      theme={wheelThemeAt(width, "kundli")}
                      bodies={focusBodies}
                      selectedBody={selectedBody}
                      hoveredBody={hoveredBody}
                      onSelectBody={handleSelectBody}
                      onHoverBody={onHoverBody}
                    />
                  )}
                </Measured>
              </div>
            )}

            {docKind === "birth" && chart && widgetParams && figure === "houses" && (
              <HouseComparatorSlot engine={engine} params={widgetParams} />
            )}
            {docKind === "birth" && chart && widgetParams && figure === "sect" && (
              <SectFlipSlot engine={engine} params={widgetParams} />
            )}
            {docKind === "birth" && chart && widgetParams && figure === "derive" && (
              <DerivationSlot engine={engine} params={widgetParams} />
            )}
            {docKind === "birth" && chart && widgetParams && figure === "retrograde" && (
              <RetrogradeSlot engine={engine} params={widgetParams} />
            )}
            {docKind === "birth" && chart && widgetParams && figure === "dial" && (
              <AspectDialSlot engine={engine} params={widgetParams} />
            )}

            {docKind === "birth" && chart && (figure === "harmonic" || figure === "antiscia" || figure === "heliocentric") && figureChart && (
              <div className="stack--sm">
                <Measured max={WHEEL_MAX}>
                  {(width) => (
                    <InteractiveChartWheel
                      chart={figureChart}
                      size={width}
                      theme={wheelThemeAt(width)}
                      labels={wheelLabelsAt(width)}
                      selectedBody={selectedBody}
                      hoveredBody={hoveredBody}
                      onSelectBody={handleSelectBody}
                      onHoverBody={onHoverBody}
                    />
                  )}
                </Measured>
                {figure === "harmonic" && (
                  <div className="field chart-short">
                    <label htmlFor={`${id}-n`}>Harmonic</label>
                    <input
                      id={`${id}-n`}
                      type="number"
                      min={2}
                      max={12}
                      value={harmonicN}
                      onChange={(e) => setHarmonicN(Number(e.target.value) || 5)}
                    />
                  </div>
                )}
              </div>
            )}

            {figure === "sphere" && chart && (
              <Measured max={WHEEL_MAX}>
                {(width) => (
                  <InteractiveChartSphere
                    chart={chart}
                    size={width}
                    theme={wheelThemeAt(width, "sphere")}
                    showDeclinationBands
                    aspects={chart.aspects}
                    showAspects
                    selectedBody={selectedBody}
                    hoveredBody={hoveredBody}
                    onSelectBody={handleSelectBody}
                    onHoverBody={onHoverBody}
                  />
                )}
              </Measured>
            )}

            {figure === "map" && natalJd != null && (
              <LocationalMap
                engine={engine}
                natalJd={natalJd}
                lat={lat}
                lon={lon}
                place={place}
                selectedBody={selectedBody}
                hoveredBody={hoveredBody}
                onSelectBody={handleSelectBody}
                onHoverBody={onHoverBody}
                onRelocate={onRelocate}
              />
            )}

            {figure === "ephemeris" && ephemerisSeries && (
              <Measured max={880}>
                {(width) => (
                  <InteractiveEphemerisGraph
                    series={ephemerisSeries}
                    width={width}
                    height={Math.max(280, Math.round(width * 0.45))}
                    wrap={360}
                    xLabels
                    yUnit="°"
                    theme={WHEEL_THEME_PLOT}
                    colors={WHEEL_LINE_COLORS}
                    dashes={WHEEL_LINE_DASHES}
                    selectedBody={selectedBody}
                    hoveredBody={hoveredBody}
                    onSelectBody={handleSelectBody}
                    onHoverBody={onHoverBody}
                  />
                )}
              </Measured>
            )}

            {docKind === "birth" && chart && figure === "strip" && (
              <Measured max={880}>
                {(width) => (
                  <LongitudeScale
                    width={width}
                    marks={Object.keys(SHORT).flatMap((b) => {
                      const p = chart.bodies[b];
                      return p ? [{ id: b, short: SHORT[b], lon: p.lon }] : [];
                    })}
                    label="Ten bodies on a scale of ecliptic longitude from 0 to 360 degrees"
                  />
                )}
              </Measured>
            )}

            {figure === "transits" && transit && chart && (
              <BiWheel
                inner={chart}
                outer={transit.chart}
                contacts={transit.contacts}
                size={WHEEL_MAX}
                innerLabel="this chart"
                outerLabel="the comparison date"
              />
            )}

            {figure === "compare" && other && chart && (
              <BiWheel
                inner={chart}
                outer={other.chart}
                contacts={synastryAspects(chart, other.chart).slice(0, 16)
                  .map((h) => ({ aBody: h.a, bBody: h.b, aspect: h.aspect, orb: h.orb }))}
                size={WHEEL_MAX}
                innerLabel="this chart"
                outerLabel={other.name}
              />
            )}

            {figure === "tri" && transit && chart && progressed && (
              <BiWheel
                inner={chart}
                mid={progressed.chart}
                outer={transit.chart}
                contacts={transit.contacts}
                size={WHEEL_MAX}
                innerLabel="natal"
                midLabel={progressed.stamp}
                outerLabel="transit"
              />
            )}
          </div>

          {paired && docKind === "birth" && chart && (
            <div className="chart-figure__pane">
              {companion === "sphere" && (
                <Measured max={WHEEL_MAX}>
                  {(width) => (
                    <InteractiveChartSphere
                      chart={chart}
                      size={width}
                      theme={wheelThemeAt(width, "sphere")}
                      showDeclinationBands
                      aspects={chart.aspects}
                      showAspects
                      selectedBody={selectedBody}
                      hoveredBody={hoveredBody}
                      onSelectBody={handleSelectBody}
                      onHoverBody={onHoverBody}
                    />
                  )}
                </Measured>
              )}
              {companion === "sky" && (
                <InteractiveSkyViewTab
                  engine={engine}
                  jdUt={activeJd ?? chart.jdUt}
                  lat={lat}
                  lonEast={lon}
                  extraBodies={extraBodies}
                  selectedBody={selectedBody}
                  hoveredBody={hoveredBody}
                  onSelectBody={handleSelectBody}
                  onHoverBody={onHoverBody}
                />
              )}
              {companion === "map" && natalJd != null && (
                <LocationalMap
                  engine={engine}
                  natalJd={natalJd}
                  lat={lat}
                  lon={lon}
                  place={place}
                  selectedBody={selectedBody}
                  hoveredBody={hoveredBody}
                  onSelectBody={handleSelectBody}
                  onHoverBody={onHoverBody}
                  onRelocate={onRelocate}
                />
              )}
              {companion === "ephemeris" && ephemerisSeries && (
                <Measured max={880}>
                  {(width) => (
                    <InteractiveEphemerisGraph
                      series={ephemerisSeries}
                      width={width}
                      height={Math.max(280, Math.round(width * 0.45))}
                      wrap={360}
                      xLabels
                      yUnit="°"
                      theme={WHEEL_THEME_PLOT}
                      colors={WHEEL_LINE_COLORS}
                    dashes={WHEEL_LINE_DASHES}
                      selectedBody={selectedBody}
                      hoveredBody={hoveredBody}
                      onSelectBody={handleSelectBody}
                      onHoverBody={onHoverBody}
                    />
                  )}
                </Measured>
              )}
            </div>
          )}
        </div>

        {!TROPICAL_ONLY.includes(figure) && <p className="chart-readout">
          {bodyTelemetry ? (
            <>
              <strong>{bodyName(bodyTelemetry.body)}</strong> is at {fmtLon(bodyTelemetry.pos.lon).trim()} in house{" "}
              {bodyTelemetry.pos.house} ({angularity(bodyTelemetry.pos.house)}),{" "}
              {bodyTelemetry.regime === "stationary" ? "stationary" : `${bodyTelemetry.regime} at ${Math.abs(bodyTelemetry.pos.speed).toFixed(2)}°/day`},
              {bodyTelemetry.digLabel ? ` ${bodyTelemetry.digLabel} (dignity ${bodyTelemetry.digScore! >= 0 ? "+" : ""}${bodyTelemetry.digScore}),` : ""}{" "}
              forming {bodyTelemetry.aspectCount} aspect{bodyTelemetry.aspectCount === 1 ? "" : "s"}.
            </>
          ) : (
            "Click any body in the chart or table to inspect its position and highlight its aspects."
          )}
        </p>}
        <p className="caption">{caption}</p>
        {TROPICAL_ONLY.includes(figure) && zodiac !== "tropical" ? (
          <p className="help">Note: this view always uses the tropical zodiac.</p>
        ) : null}
        {note ? <p className="note">{note}</p> : null}
    </div>
  );
}
