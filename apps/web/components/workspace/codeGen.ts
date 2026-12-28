import type { Constraint, HouseSystem, Zodiac } from "caelus";
import { isoZ, parseIso, type DocKind, type FigureView, type RailId } from "./util";
import type { BirthShare } from "../../lib/share";
import type { Tradition } from "../../lib/share";

export interface CodeCallParams {
  docKind: DocKind;
  utIso: string;
  targetIso: string;
  lat: number;
  lon: number;
  sys: HouseSystem;
  zodiac: Zodiac;
  tradition: Tradition;
  figure: FigureView;
  /** The saved chart this one is compared with. */
  other?: BirthShare;
  rail: RailId;
  topocentric: boolean;
  spatial: boolean;
  extras: boolean;
  orbOverride: string;
  harmonicN: number;
  selectedBody: string | null;
  constraints: Constraint[];
}

export interface GeneratedCode {
  ts: string;
  python: string;
  mcp: string;
}

const FALLBACK = "2000-08-22T12:00";

function parseIsoParts(iso: string) {
  const text = parseIso(iso) ? iso : FALLBACK;
  return { ...parseIso(text)!, isoZ: isoZ(text) };
}

/** Generate exact reproducible TS, Python, and MCP calls for the current chart. */
export function buildPlaygroundCode(p: CodeCallParams): GeneratedCode {
  const lat = Number.isFinite(p.lat) ? Number(p.lat.toFixed(4)) : 0;
  const lon = Number.isFinite(p.lon) ? Number(p.lon.toFixed(4)) : 0;

  if (p.docKind === "form") {
    const jsonConstraints = JSON.stringify(p.constraints, null, 2);
    return {
      ts: [
        `import { compileForm } from "caelus";`,
        ``,
        `const result = compileForm(${jsonConstraints});`,
        `console.log(result.longitudes, result.residual);`,
      ].join("\n"),
      python: [
        `from astroengine.compiler import compile_form`,
        ``,
        `result = compile_form(${jsonConstraints})`,
        `print(result["longitudes"], result["residual"])`,
      ].join("\n"),
      mcp: "Archetypal forms are not exposed as an MCP tool. Call compileForm() in TypeScript or compile_form() in Python instead.",
    };
  }

  const natal = parseIsoParts(p.utIso);
  const target = parseIsoParts(p.targetIso || p.utIso);
  const optsParts: string[] = [
    `houseSystem: "${p.sys}"`,
    `zodiac: "${p.zodiac}"`,
  ];
  if (p.topocentric) {
    optsParts.push(`topocentric: true`);
    optsParts.push(`observer: { lat: ${lat}, lonEast: ${lon} }`);
  }
  if (p.spatial) {
    optsParts.push(`separation: "spatial"`);
  }
  const orbN = Number(p.orbOverride);
  if (Number.isFinite(orbN) && orbN > 0) {
    optsParts.push(
      `orbs: { conjunction: ${orbN}, sextile: ${orbN}, square: ${orbN}, trine: ${orbN}, opposition: ${orbN} }`,
    );
  }

  const tsImports = new Set<string>(["Engine"]);
  const tsTail: string[] = [];

  if (p.extras) {
    tsTail.push(``, `// Asteroids and Uranian points need the optional packs: ephemengine.com/docs/data-tiers`);
  }

  if (p.selectedBody) {
    tsTail.push(
      ``,
      `// Inspect the selected body`,
      `const body = chart.bodies.${p.selectedBody};`,
      `const bodyAspects = chart.aspects.filter((a) => a.a === "${p.selectedBody}" || a.b === "${p.selectedBody}");`,
    );
  }

  if (p.figure === "transits" || p.figure === "tri" || p.rail === "timing") {
    tsImports.add("transitAspects");
    tsImports.add("julianDay");
    tsTail.push(
      ``,
      `const targetJd = julianDay(${target.y}, ${target.mo}, ${target.d}, ${target.h}, ${target.mi}, 0);`,
      `const transits = transitAspects(chart, engine, targetJd, { zodiac: "${p.zodiac}" });`,
    );
  } else if (p.other && (p.figure === "compare" || p.rail === "compare")) {
    const o = parseIso(p.other.t);
    if (o) {
      tsImports.add("synastryAspects");
      tsTail.push(
        ``,
        `const other = engine.chart(${o.y}, ${o.mo}, ${o.d}, ${o.h}, ${o.mi}, 0, ${Number(p.other.la)}, ${Number(p.other.lo)});`,
        `const between = synastryAspects(chart, other);`,
      );
    }
  } else if (p.figure === "heliocentric") {
    tsTail.push(``, `const mars = engine.heliocentric("mars", chart.jdUt); // { lon, lat, dist }`);
  } else if (p.figure === "ephemeris") {
    tsImports.add("ephemeris");
    tsTail.push(
      ``,
      `const series = ephemeris(engine, ["sun", "mercury", "venus", "mars"], {`,
      `  start: chart.jdUt - 45, end: chart.jdUt + 45, step: 2, zodiac: "${p.zodiac}",`,
      `});`,
    );
  } else if (p.figure === "antiscia") {
    tsImports.add("antiscion");
    tsTail.push(``, `const sunAntiscion = antiscion(chart.bodies.sun.lon);`);
  } else if (p.figure === "map") {
    tsImports.add("astrocartography");
    tsTail.push(
      ``,
      `const lines = astrocartography(engine, chart.jdUt, ["sun", "moon", "venus", "jupiter"]);`,
    );
  } else if (p.rail === "sky") {
    tsImports.add("skyView");
    tsImports.add("julianDay");
    tsTail.push(
      ``,
      `const viewJd = julianDay(${target.y}, ${target.mo}, ${target.d}, ${target.h}, ${target.mi}, 0);`,
      `const frame = skyView(engine, viewJd, {`,
      `  observer: { lat: ${lat}, lonEast: ${lon} },`,
      `  aim: { azimuth: "W", altitude: 5 },`,
      `  lens: "normal",`,
      `  image: { width: 1024, height: 683 },`,
      `});`,
    );
  } else if (p.tradition === "vedic" || p.rail === "vedic") {
    tsImports.add("nakshatra");
    tsImports.add("vimshottariActive");
    tsImports.add("julianDay");
    tsTail.push(
      ``,
      `const targetJd = julianDay(${target.y}, ${target.mo}, ${target.d}, ${target.h}, ${target.mi}, 0);`,
      `const moonNak = nakshatra(chart.bodies.moon.lon);`,
      `const dasha = vimshottariActive(chart.bodies.moon.lon, chart.jdUt, targetJd);`,
    );
  } else if (p.figure === "harmonic") {
    tsImports.add("harmonicChart");
    tsImports.add("BODIES");
    tsTail.push(
      ``,
      `const harmonic = harmonicChart(engine, chart.jdUt, [...BODIES], ${p.harmonicN}, "${p.zodiac}");`,
    );
  }

  const ts = [
    `import { ${[...tsImports].join(", ")} } from "caelus";`,
    `import { embeddedData } from "caelus/data-embedded";`,
    ``,
    `const engine = new Engine(embeddedData);`,
    `const chart = engine.chart(`,
    `  ${natal.y}, ${natal.mo}, ${natal.d}, ${natal.h}, ${natal.mi}, 0,`,
    `  ${lat}, ${lon},`,
    `  { ${optsParts.join(", ")} },`,
    `);`,
    ...tsTail,
  ].join("\n");

  const pyLines = [
    `from astroengine import Engine`,
    ``,
    `engine = Engine()`,
    `chart = engine.chart(`,
    `    ${natal.y}, ${natal.mo}, ${natal.d}, ${natal.h}, ${natal.mi}, 0,`,
    `    ${lat}, ${lon},`,
    `    house_system="${p.sys}",`,
    `    zodiac="${p.zodiac}",`,
    ...(p.topocentric ? [`    topocentric=True,`] : []),
    ...(p.spatial ? [`    separation="spatial",`] : []),
    `)`,
  ];
  if (p.selectedBody) {
    pyLines.push(`body = chart["bodies"]["${p.selectedBody}"]`);
  }
  if (p.tradition === "vedic" || p.rail === "vedic") {
    pyLines.push(
      `from astroengine.vedic import nakshatra, vimshottari_active`,
      `moon_nak = nakshatra(chart["bodies"]["moon"]["lon"])`,
    );
  } else if (p.rail === "sky") {
    pyLines.push(
      `from astroengine.core import julian_day`,
      `from astroengine.skyview import sky_bodies`,
      `frame = sky_bodies(engine, julian_day(${target.y}, ${target.mo}, ${target.d}, ${target.h}, ${target.mi}), {`,
      `    "observer": {"lat": ${lat}, "lon_east": ${lon}},`,
      `    "aim": {"azimuth": "W", "altitude": 5},`,
      `    "lens": "normal",`,
      `    "image": {"width": 1024, "height": 683},`,
      `})`,
    );
  }

  let mcpObj: Record<string, unknown>;
  if (p.rail === "sky") {
    mcpObj = {
      tool: "sky_view",
      arguments: {
        date: target.isoZ,
        lat,
        lon,
        azimuth: "W",
        altitude: 5,
        lens: "normal",
        width: 1024,
        height: 683,
      },
    };
  } else if (p.figure === "transits" || p.rail === "timing") {
    mcpObj = {
      tool: "transits",
      arguments: {
        date: natal.isoZ,
        lat,
        lon,
        transit_date: target.isoZ,
        house_system: p.sys,
        zodiac: p.zodiac,
      },
    };
  } else if (p.tradition === "vedic" || p.rail === "vedic") {
    mcpObj = {
      tool: "dasha",
      arguments: {
        date: natal.isoZ,
        lat,
        lon,
        target_date: target.isoZ,
      },
    };
  } else {
    mcpObj = {
      tool: "natal_chart",
      arguments: {
        date: natal.isoZ,
        lat,
        lon,
        house_system: p.sys,
        zodiac: p.zodiac,
        ...(p.spatial ? { separation: "spatial" } : {}),
      },
    };
  }

  return {
    ts,
    python: pyLines.join("\n"),
    mcp: JSON.stringify(mcpObj, null, 2),
  };
}
