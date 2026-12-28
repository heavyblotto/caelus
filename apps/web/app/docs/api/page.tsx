import Link from "next/link";
import ApiFilter, { type ApiGroup } from "../../../components/docs/ApiFilter";
import { P } from "../../../components/Prose";
import { readApiDoc } from "../../../lib/api-docs";
import { SITE } from "../../../lib/site";
import { pageMetadata } from "../../../lib/seo";

export const metadata = pageMetadata({
  title: "API reference",
  description: "Generated TypeScript API reference for the caelus package surface, grouped into recommended, advanced, and internal tiers.",
  path: "/docs/api",
});

type Ref = readonly [label: string, slug: string];

const TIERS: ReadonlyArray<{
  title: string;
  blurb: string;
  refs: ReadonlyArray<Ref>;
}> = [
  {
    title: "Recommended",
    blurb: "Primary APIs for building standard astrological applications.",
    refs: [
      ["Engine", "Class.Engine"],
      ["julianDay", "Function.julianDay"],
      ["when", "Function.when"],
      ["riseSet", "Function.riseSet"],
      ["lunarPhases", "Function.lunarPhases"],
      ["solarEclipses", "Function.solarEclipses"],
      ["solarReturn", "Function.solarReturn"],
      ["progressedLongitude", "Function.progressedLongitude"],
      ["interpretationContext", "Function.interpretationContext"],
      ["chartBrief", "Function.chartBrief"],
      ["realize", "Function.realize"],
      ["counterfactual", "Function.counterfactual"],
      ["chartDiff", "Function.chartDiff"],
      ["Chart", "Interface.Chart"],
      ["Position", "Interface.Position"],
    ],
  },
  {
    title: "Advanced",
    blurb:
      "Stable and specialized. The Engine already calls most of them for you.",
    refs: [
      ["Turbo", "Class.Turbo"],
      ["housesPlacidus", "Function.housesPlacidus"],
      ["dignities", "Function.dignities"],
      ["planetarySect", "Function.planetarySect"],
      ["harmonicChart", "Function.harmonicChart"],
      ["declinationAspects", "Function.declinationAspects"],
      ["aspect", "Function.aspect"],
      ["solarEclipseWhere", "Function.solarEclipseWhere"],
      ["interpret", "Function.interpret"],
      ["resolveTime", "Function.resolveTime"],
      ["pheno", "Function.pheno"],
      ["gauquelinSector", "Function.gauquelinSector"],
      ["deltaT", "Function.deltaT"],
      ["chartFeatures", "Function.chartFeatures"],
      ["searchConfigurations", "Function.searchConfigurations"],
      ["aspectSet", "Function.aspectSet"],
      ["matchAspects", "Function.matchAspects"],
      ["aspectPattern", "Function.aspectPattern"],
      ["aspectSimilarity", "Function.aspectSimilarity"],
      ["aspectStats", "Function.aspectStats"],
      ["compileForm", "Function.compileForm"],
    ],
  },
  {
    title: "Internal",
    blurb:
      "Low-level routines that may change (series evaluators, apparent-position builders, and physical constants) exported for tests and inspection rather than direct application use.",
    refs: [
      ["vsopHeliocentric", "Function.vsopHeliocentric"],
      ["moonGeometric", "Function.moonGeometric"],
      ["nutation", "Function.nutation"],
      ["planetApparent", "Function.planetApparent"],
      ["KeplerOrbit", "Class.KeplerOrbit"],
      ["ChebSeries", "Class.ChebSeries"],
    ],
  },
];

const ENGINE_METHODS: ReadonlyArray<{
  group: string;
  methods: ReadonlyArray<readonly [name: string, anchor: string, blurb: string]>;
}> = [
  {
    group: "Charts",
    methods: [
      ["chart()", "chart", "Full chart from calendar fields in UT (year, month, day, hour, minute, second)."],
      ["chartAt()", "chartat", "The same chart straight from a Julian Day (UT), no calendar round-trip."],
    ],
  },
  {
    group: "Positions",
    methods: [
      ["position()", "position", "Full Position at a JD: lon, speed, retrograde, sign, lat, distance, ra/dec."],
      ["longitude()", "longitude", "Apparent geocentric ecliptic longitude (deg) at a JD."],
      ["heliocentric()", "heliocentric", "Geometric heliocentric ecliptic (lon, lat, distance in AU)."],
      ["ecliptic()", "ecliptic", "Raw apparent [lon, lat, dist] building block; most callers want position()."],
    ],
  },
  {
    group: "Fixed stars and registration",
    methods: [
      ["fixedStar()", "fixedstar", "Apparent place of a catalog star: lon/lat/ra/dec, sign, magnitude."],
      ["starNames()", "starnames", "Names in the loaded fixed-star catalog."],
      ["starConjunctions()", "starconjunctions", "A chart's bodies within orb of catalog stars; feeds star fact atoms."],
      ["lots()", "lots", "The seven Hermetic lots placed by sign and house; feeds lot fact atoms."],
      ["bodies()", "bodies", "Body ids this engine can compute, given its data."],
      ["registerSource()", "registersource", "Register a runtime heliocentric xyz source under any body id."],
      ["registerRender()", "registerrender", "Author SkyView appearance (size, magnitude, colour) for a registered body."],
      ["renderFor()", "renderfor", "SkyView render attrs for a registered body, if any."],
    ],
  },
  {
    group: "Custom worlds",
    methods: [
      ["syntheticPositions()", "syntheticpositions", "World-frame positions for every body in an authored system at one instant."],
      ["syntheticEphemeris()", "syntheticephemeris", "Reusable position source with speed, retrograde, and validation diagnosis."],
      ["registerSyntheticSystem()", "registersyntheticsystem", "Drop authored bodies onto an Engine for returns, transits, SkyView."],
      ["validateSyntheticSystem()", "validatesyntheticsystem", "Flag ill-defined synthetic systems (impossible / problems)."],
    ],
  },
];

/** The rows of TypeDoc's index, one group per kind, as plain text. */
function readIndex(content: string): ApiGroup[] {
  const plain = (md: string) =>
    md === "-" ? "" : md.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, "").replace(/\\([|<>*_])/g, "$1");
  return content
    .split(/^## /m)
    .slice(1)
    .map((block) => ({
      kind: block.slice(0, block.indexOf("\n")).trim().replace("Aliases", "aliases"),
      items: [...block.matchAll(/^\| \[(.+?)\]\((.+?)\.md\) \| (.*?) \|$/gm)].map(([, name, slug, line]) => ({
        name,
        slug,
        line: plain(line),
      })),
    }))
    .filter((g) => g.items.length > 0);
}

/** Functions and classes first: they are what a reader calls. */
const KIND_ORDER = ["Functions", "Classes", "Interfaces", "Type aliases", "Variables"];

export default function ApiIndex() {
  const content = readApiDoc("index");
  const groups = content
    ? readIndex(content).sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
    : [];
  return (
    <>
      <h1>API reference</h1>
      <p>
        Every name the <code>caelus</code> package exports in version {SITE.version}, generated with TypeDoc.{" "}
        <Link href="/docs/edge-cases">Edge cases and stability</Link> says what stays the same between versions.
      </p>

      {groups.length > 0 ? (
        <ApiFilter groups={groups} />
      ) : (
        <P>Run <code>npm run docs:api</code> to generate the reference.</P>
      )}

      {TIERS.map((tier) => (
        <section key={tier.title}>
          <h2>{tier.title}</h2>
          <p>{tier.blurb}</p>
          <ul className="api-refs">
            {tier.refs.map(([label, slug]) => (
              <li key={slug}>
                <Link href={`/docs/api/${slug}`}><code>{label}</code></Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <h2>Engine methods</h2>
      <p>
        Create one <Link href="/docs/api/Class.Engine">Engine</Link> with your data, then call these.
      </p>
      {ENGINE_METHODS.map((g) => (
        <section key={g.group}>
          <h3>{g.group}</h3>
          <ul className="api-names">
            {g.methods.map(([name, anchor, blurb]) => (
              <li key={anchor}>
                <Link href={`/docs/api/Class.Engine#${anchor}`}>
                  <code>{name}</code>
                  <span>{blurb}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
