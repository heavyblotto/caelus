/**
 * The pictures on the instrument cards. Each is drawn from the stored result
 * of that instrument's first example (lib/instrument-defaults), so a card
 * shows what its page opens with. They carry no words: the card's question,
 * name, and result sentence say what each one is, and the card hides the
 * drawing from screen readers.
 */
import type { ReactNode } from "react";
import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import {
  ECLIPSE_EXAMPLES, ECLIPSE_PLACES, eclipseAnswer, eclipseId, firstChoice, plotPath, tracePath, type EclipseSearch,
} from "caelus-widgets/eclipses";
import {
  firstEvent, twilightCurve, visibilityAnswer, VISIBILITY_EXAMPLES, VISIBILITY_PLACES, type TwilightPoint,
  type VisibilitySearch,
} from "caelus-widgets/first-visibility";
import { stabilityAnswer, STABILITY_EXAMPLES, type StabilityScan } from "caelus-widgets/chart-stability";
import { skyAnswer, SKY_EXAMPLES, type SkySearch } from "caelus-widgets/sky-dating";
import { FIELD_VERIFIER_EXAMPLES, FIELD_VERIFIER_PLACES, fieldVerifierAnswer, type FieldVerifierResult } from "caelus-widgets/field-verifier";
import { placeName } from "caelus-widgets/tool-core";
import { ChartWheel } from "caelus-wheel";
import { ALMANAC_EXAMPLES, almanacAnswer, getWorldAlmanacPreset, type WorldAlmanacSnapshot } from "../lib/planetory-almanac";
import eclipses from "../lib/instrument-defaults/eclipses.json";
import fieldVerifier from "../lib/instrument-defaults/field-verifier.json";
import firstVisibility from "../lib/instrument-defaults/first-visibility.json";
import guestStars from "../lib/instrument-defaults/guest-stars.json";
import skyDating from "../lib/instrument-defaults/sky-dating.json";
import uncertainTime from "../lib/instrument-defaults/uncertain-time.json";
import worldAlmanac from "../lib/instrument-defaults/world-almanac.json";
import { sampleChart } from "../lib/sample-chart";
import { WHEEL_THEME } from "../lib/wheelTheme";
import { WORLD_STILL } from "../app/worlds/gate";

const [W, H] = [360, 200];
const LEFT = 20;
const INNER = W - 2 * LEFT;
const tenth = (v: number): number => Math.round(v * 10) / 10;

function Frame({ children }: { children: ReactNode }) {
  return <svg className="card-drawing" viewBox={`0 0 ${W} ${H}`}>{children}</svg>;
}

/** Four rows, each keeping only the days the rows above it left. */
function skyDatingDrawing({ stages, jdStart, jdEnd }: SkySearch): ReactNode {
  const x = (jd: number): number => tenth(LEFT + ((jd - jdStart) / (jdEnd - jdStart)) * INNER);
  const pitch = (H - 40) / stages.length;
  return (
    <Frame>
      {stages.map((s, i) => {
        const y = tenth(20 + i * pitch);
        const last = i === stages.length - 1;
        return (
          <g key={i}>
            <rect className="card-drawing__ground" x={LEFT} y={y} width={INNER} height={tenth(pitch - 8)} />
            {s.spans.map(([a, b]) => (
              <rect
                key={a} className={last ? "card-drawing__ink" : "card-drawing__line"} x={x(a)} y={y}
                width={Math.max(last ? 5 : 1.5, tenth(x(b) - x(a)))} height={tenth(pitch - 8)}
              />
            ))}
          </g>
        );
      })}
    </Frame>
  );
}

/** One bar for each fact that changes, in two tones either side of the change. */
function uncertainTimeDrawing({ facts, from, to }: StabilityScan): ReactNode {
  const moving = facts.filter((f) => !f.stable);
  const x = (jd: number): number => tenth(LEFT + ((jd - from) / (to - from)) * INNER);
  const pitch = (H - 32) / moving.length;
  return (
    <Frame>
      {moving.map((f, i) => f.segments.map((s) => (
        <rect
          key={`${f.kind}${f.subject}${s.from}`} className={s.value === f.value ? "card-drawing__band" : "card-drawing__other"}
          x={x(s.from)} y={tenth(16 + i * pitch)} width={tenth(x(s.to) - x(s.from))} height={tenth(pitch - 3)}
        />
      )))}
      <line className="card-drawing__index" x1={W / 2} y1={10} x2={W / 2} y2={H - 10} />
    </Frame>
  );
}

/** The path of the eclipse the page opens on. */
function eclipsesDrawing({ rows }: EclipseSearch, engine: Engine): ReactNode {
  const row = firstChoice(rows);
  const trace = row?.kind === "solar" ? tracePath(engine, row.eclipse) : null;
  if (!trace) throw new Error(`the first eclipse on the card has no central path: ${row && eclipseId(row)}`);
  const plot = plotPath(trace, ECLIPSE_EXAMPLES[0].query.place, W, H);
  return (
    <Frame>
      {plot.meridians.map((m) => <line key={m.x} className="card-drawing__grid" x1={m.x} y1={0} x2={m.x} y2={H} />)}
      {plot.parallels.map((p) => <line key={p.y} className="card-drawing__grid" x1={0} y1={p.y} x2={W} y2={p.y} />)}
      <polygon className="card-drawing__band" points={plot.band} />
      <polyline className="card-drawing__curve" points={plot.center} />
      <circle className="card-drawing__line" cx={plot.greatest[0]} cy={plot.greatest[1]} r={4} />
      {plot.place && <rect className="card-drawing__ink" x={plot.place[0] - 4} y={plot.place[1] - 4} width={8} height={8} />}
    </Frame>
  );
}

/** The first morning the star rises above the limit of the eye, and the day before. */
function firstVisibilityDrawing(search: VisibilitySearch, engine: Engine): ReactNode {
  const { query } = VISIBILITY_EXAMPLES[0];
  const ev = firstEvent(query, search.events);
  if (!ev) throw new Error("the first visibility on the card has no event");
  const curve = twilightCurve(engine, query, ev);
  const y = (margin: number): number => tenth(Math.min(H, 70 - margin * 36));
  const line = (pts: TwilightPoint[]): string => pts
    .filter((p) => p.margin !== null && p.margin > -3.6)
    .map((p) => `${tenth(W / 2 + p.minutes * (INNER / 120))},${y(p.margin!)}`).join(" ");
  return (
    <Frame>
      <rect className="card-drawing__band" x={0} y={0} width={W} height={y(0)} />
      <polyline className="card-drawing__beside" points={line(curve.beside)} />
      <polyline className="card-drawing__curve" points={line(curve.day)} />
      <line className="card-drawing__index" x1={0} y1={y(0)} x2={W} y2={y(0)} />
      <rect className="card-drawing__ink" x={W / 2 - 4} y={y(curve.best ?? 0) - 4} width={8} height={8} />
    </Frame>
  );
}

/** The object, its shadow, and the directions the shadow may take. */
function fieldVerifierDrawing({ verify }: FieldVerifierResult): ReactNode {
  const { shadowBearingDeg, shadowLengthRatio } = FIELD_VERIFIER_EXAMPLES[0].query.observed;
  const shadow = verify?.scene.shadow;
  if (shadowBearingDeg === undefined || shadowLengthRatio === undefined || shadow?.bearingDeg == null) {
    throw new Error("the claim on the card has no shadow");
  }
  const [cx, cy, r] = [W / 2, H / 2, 84];
  const at = (deg: number, length: number): string =>
    `${tenth(cx + length * Math.sin((deg * Math.PI) / 180))} ${tenth(cy - length * Math.cos((deg * Math.PI) / 180))}`;
  const allowed = verify?.checks.find((c) => c.field === "shadowBearingDeg")?.tolerance ?? 10;
  const [seen, sun] = [at(shadowBearingDeg, 62 * shadowLengthRatio), at(verify!.scene.sun.azimuthDeg, r).split(" ")];
  return (
    <Frame>
      <circle className="card-drawing__ring" cx={cx} cy={cy} r={r} />
      <path
        className="card-drawing__band"
        d={`M${cx} ${cy}L${at(shadow.bearingDeg - allowed, r)}A${r} ${r} 0 0 1 ${at(shadow.bearingDeg + allowed, r)}Z`}
      />
      <path className="card-drawing__stroke" d={`M${cx} ${cy}L${seen}`} />
      <circle className="card-drawing__ink" cx={cx} cy={cy} r={6} />
      <circle className="card-drawing__ink" cx={sun[0]} cy={sun[1]} r={8} />
    </Frame>
  );
}

/** Records for every 50 years. */
function guestStarsDrawing({ counts }: { counts: number[] }): ReactNode {
  const most = Math.max(...counts);
  const pitch = INNER / counts.length;
  return (
    <Frame>
      {counts.map((n, i) => {
        const h = tenth((n / most) * (H - 48));
        return <rect key={i} className="card-drawing__ink" x={tenth(LEFT + i * pitch)} y={H - 24 - h} width={tenth(pitch - 1.5)} height={h} />;
      })}
      <line className="card-drawing__index" x1={LEFT} y1={H - 24} x2={W - LEFT} y2={H - 24} />
    </Frame>
  );
}

export interface CardPicture { drawing: ReactNode; result: string }

function build(): Record<string, CardPicture> {
  const engine = new Engine(embeddedData);
  const sky = skyDating as unknown as SkySearch;
  const scan = uncertainTime as unknown as StabilityScan;
  const list = eclipses as unknown as EclipseSearch;
  const seen = firstVisibility as unknown as VisibilitySearch;
  const claim = fieldVerifier as unknown as FieldVerifierResult;
  const { query: place } = ECLIPSE_EXAMPLES[0];
  const { query: shadow } = FIELD_VERIFIER_EXAMPLES[0];
  const { query: star } = VISIBILITY_EXAMPLES[0];
  const world = getWorldAlmanacPreset(ALMANAC_EXAMPLES[0].query.world);
  return {
    "/ephemeris-engine#playground": {
      drawing: <ChartWheel chart={sampleChart} size={360} theme={WHEEL_THEME} labels="none" />,
      result: "Enter any date and location to view the chart as a wheel, 3D sphere, astrocartography map, or ephemeris graph.",
    },
    "/instruments/sky-dating": { drawing: skyDatingDrawing(sky), result: skyAnswer(SKY_EXAMPLES[0].query, sky) },
    "/instruments/uncertain-time": {
      drawing: uncertainTimeDrawing(scan), result: stabilityAnswer(STABILITY_EXAMPLES[0].query, scan),
    },
    "/instruments/eclipses": {
      drawing: eclipsesDrawing(list, engine),
      result: eclipseAnswer(list.rows, place, place.place ? placeName(ECLIPSE_PLACES, place.place) : ""),
    },
    "/instruments/first-visibility": {
      drawing: firstVisibilityDrawing(seen, engine),
      result: visibilityAnswer(star, seen, firstEvent(star, seen.events), placeName(VISIBILITY_PLACES, star.place)),
    },
    "/instruments/field-verifier": {
      drawing: fieldVerifierDrawing(claim),
      result: `${fieldVerifierAnswer(claim)}: a shadow in ${placeName(FIELD_VERIFIER_PLACES, shadow.place)} at ${shadow.utc.slice(11, 16)} UT on ${new Date(shadow.utc).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`,
    },
    "/instruments/world-almanac": {
      drawing: <img className="card-globe" src={`/demos/posters/almanac-${world.id}.webp`} width={1690} height={880} alt="" loading="lazy" />,
      result: `${almanacAnswer(world, worldAlmanac as unknown as WorldAlmanacSnapshot)} on ${world.planetName}`,
    },
    "/lab/guest-stars": {
      drawing: guestStarsDrawing(guestStars),
      result: `${guestStars.total.toLocaleString("en-US")} historical sky records (687 BCE to 1900 CE) verified against computed planetary and lunar positions`,
    },
    "/games": {
      drawing: (
        <img
          src={WORLD_STILL.src("red-dwarf-eclipse")} srcSet={WORLD_STILL.srcSet("red-dwarf-eclipse")} sizes="400px"
          width={WORLD_STILL.width} height={WORLD_STILL.height} alt="" loading="lazy"
        />
      ),
      result: "Custom star systems running live with real-time lighting, eclipses, and seasonal cycles",
    },
  };
}

/** The picture and result of each card, by the address the card leads to. */
export const CARD_PICTURES = build();
