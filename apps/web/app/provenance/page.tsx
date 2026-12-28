import type { ReactNode } from "react";
import { Figure } from "../../components/Caption";
import { SourceSpansFigure } from "../../components/EvidenceFigures";
import { A, Code, H2, Lead, P } from "../../components/Prose";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Sources and licensing",
  description:
    "Where every Caelus coefficient comes from, which years each source covers, and why the MIT license carries no Swiss Ephemeris AGPL obligations.",
  path: "/provenance",
});

const SOURCES: Array<[string, string, ReactNode]> = [
  ["Planets (full data)", "Chebyshev fits of JPL Horizons DE441", "NASA JPL (public domain); one pack per body, with its residual recorded in the file"],
  ["Planets (embedded)", "VSOP87D analytical theory", "Bretagnon & Francou, 1988, Bureau des Longitudes"],
  ["Moon (full data)", "Chebyshev fit of JPL Horizons DE441", "NASA JPL (public domain)"],
  ["Moon (precise, 1920–2080)", "Chebyshev fit of JPL DE423 (2010)", "NASA JPL (public domain); differs from DE440 by <0.1″ here"],
  ["Moon (embedded)", "ELP2000-82 abridged series", "Chapront-Touzé & Chapront, as published in Meeus ch. 47"],
  ["Pluto", "Published periodic series and Horizons barycenter pack", "Meeus, Astronomical Algorithms, ch. 37; JPL Horizons DE441 pack"],
  ["Chiron", "Chebyshev fit of JPL Horizons", "NASA JPL small-body system (public domain); raw Horizons samples committed in the repository"],
  ["Nutation", "IAU 1980 theory, 63-term abridged table", "Meeus ch. 22; terms ≥ 0.0003″ of the 106-term series"],
  ["Precession", "IAU 1976 / Vondrák 2011 formulations", "Lieske et al.; Vondrák, Capitaine & Wallace (2011)"],
  ["ΔT", "IERS observed values; spline and tidal forecast", <>International Earth Rotation Service; see <A href="/how-it-was-built#delta-t">How it was built</A></>],
  ["Houses", "Spherical trigonometry from first principles", "Semi-arc definitions, closed-form angles"],
];

export default function Sources() {
  return (
    <>
      <h1>Sources and licensing</h1>
      <Lead>
        Caelus is MIT licensed and built from published astronomy and public-domain NASA/JPL data.
      </Lead>
      <Figure
        first
        number={1}
        caption={
          <>
            Years covered by each source, as <Code>engineCapabilities</Code> reports them: the thick
            bar is the full data loaded from disk, and the thin bar is the data embedded for browsers.
          </>
        }
      >
        <SourceSpansFigure />
      </Figure>

      <H2 id="astronomical-sources">Astronomical sources</H2>
      <P>
        Every coefficient table and reduction formula traces to published literature or to
        public-domain NASA/JPL data.
      </P>
      <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="Astronomical sources">
        <table className="data-table">
          <caption className="caption">Table 1. The model and reference behind each component.</caption>
          <thead>
            <tr>
              <th scope="col">Component</th>
              <th scope="col">Model</th>
              <th scope="col">Reference</th>
            </tr>
          </thead>
          <tbody>
            {SOURCES.map(([what, model, reference]) => (
              <tr key={what}>
                <th scope="row">{what}</th>
                <td>{model}</td>
                <td>{reference}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <H2 id="license">What the license allows</H2>
      <P>
        You can ship Caelus in commercial SaaS, mobile, browser, and edge applications without AGPL
        obligations or external ephemeris files. The engine and its embedded data measure ~162 KB
        gzipped, which is enough for charts in the browser, the edge API, and the{" "}
        <A href="https://www.npmjs.com/package/caelus-mcp">MCP server</A>.
      </P>
      <P>
        Because the whole library runs in the browser, an application can compute charts on the
        user&apos;s device without sending birth times or coordinates to a server. The{" "}
        <A href={SITE.starter}>caelus-starter</A> template is built this way, which reduces backend
        storage and the scope of GDPR compliance.
      </P>

      <H2 id="why-independent-sources-matter">Why independent sources matter</H2>
      <P>
        Most astrology software computes positions with{" "}
        <A href="https://www.astro.com/swisseph/swephinfo_e.htm">Swiss Ephemeris</A>. Since v2.10.1
        (June 2021) it is AGPL-3.0, dual-licensed at{" "}
        <A href="https://www.astro.com/swisseph/swephprice_e.htm">700 CHF</A> for closed source.{" "}
        <A href="https://groups.io/g/swisseph/topic/change_of_license_from_gpl_to/82255295">
          Astrodienst&apos;s stated position
        </A>{" "}
        is that an application serving its results over a network must open-source the complete stack
        or buy the license. Open-source astrology libraries such as kerykeion, immanuel, and flatlib
        have been built on it and take on those terms when they use it. Most commercial astrology
        APIs do not say what engine they run. Stacks built on it also rely on large ephemeris files
        on disk for full precision.
      </P>
      <P>
        <A href="/features#compare">Features</A> compares Caelus with Swiss Ephemeris and other
        libraries by license, accuracy, coverage, and size.
      </P>

      <H2 id="swiss-ephemeris-as-a-benchmark">Swiss Ephemeris as a test benchmark</H2>
      <P>
        Swiss Ephemeris 2.10 is used in development and CI to check longitudes across 1001–2999. None
        of its code or coefficients are in the distributed packages. An early prototype sampled Chiron
        from the Swiss asteroid file, but the released fit comes directly from JPL Horizons. The two
        integrations agree within 0.85″ in the worst case across 1900–2099.{" "}
        <A href="/validation">Accuracy</A> lists the measured errors.
      </P>
    </>
  );
}
