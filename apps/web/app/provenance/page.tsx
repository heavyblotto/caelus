import type { ReactNode } from "react";
import { Figure } from "../../components/Caption";
import { SourceSpansFigure } from "../../components/EvidenceFigures";
import { A, Code, H2, Lead, P } from "../../components/Prose";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Sources and licensing",
  description:
    "See where every Caelus data table comes from, which years each source covers, and how the MIT license avoids Swiss Ephemeris AGPL obligations.",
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
        Caelus is released under the MIT license and built from published astronomical models and
        public-domain NASA/JPL data.
      </Lead>
      <Figure
        first
        number={1}
        caption={
          <>
            Date ranges covered by each data source as reported by <Code>engineCapabilities</Code>.
            The thicker bars show full datasets loaded from disk, and the thinner bars show the
            compact data embedded for browsers.
          </>
        }
      >
        <SourceSpansFigure />
      </Figure>

      <H2 id="astronomical-sources">Astronomical sources</H2>
      <P>
        Every coefficient table and reduction formula in Caelus comes from published astronomical
        literature or public-domain NASA/JPL ephemeris data.
      </P>
      <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="Astronomical sources">
        <table className="data-table">
          <caption className="caption">Table 1. Astronomical models and references behind each component.</caption>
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

      <H2 id="license">What the MIT license allows</H2>
      <P>
        You can ship Caelus inside commercial SaaS, mobile, browser, and edge applications without
        AGPL requirements or external ephemeris files. The engine and its embedded data weigh ~162 KB
        gzipped, covering browser charts, the hosted edge API, and the{" "}
        <A href="https://www.npmjs.com/package/caelus-mcp">MCP server</A>.
      </P>
      <P>
        Because the library runs directly in the browser, your app can compute charts on the
        user&apos;s device without sending birth dates, times, or coordinates to a backend server.
        The <A href={SITE.starter}>caelus-starter</A> template follows this client-side pattern,
        reducing backend data storage and simplifying privacy compliance.
      </P>

      <H2 id="why-independent-sources-matter">Why independent sources matter</H2>
      <P>
        Most astrology software relies on{" "}
        <A href="https://www.astro.com/swisseph/swephinfo_e.htm">Swiss Ephemeris</A>. Since v2.10.1
        (June 2021), it has been dual-licensed under AGPL-3.0 or a{" "}
        <A href="https://www.astro.com/swisseph/swephprice_e.htm">700 CHF</A> commercial license.{" "}
        <A href="https://groups.io/g/swisseph/topic/change_of_license_from_gpl_to/82255295">
          Astrodienst&apos;s stated position
        </A>{" "}
        is that any network service serving its output must either open-source the full stack or buy
        a commercial license. Open-source libraries such as kerykeion, immanuel, and flatlib inherit
        those terms when backed by Swiss Ephemeris, and full-precision deployments also depend on
        large ephemeris files on disk.
      </P>
      <P>
        See <A href="/features#compare">Features</A> for a side-by-side comparison of Caelus, Swiss
        Ephemeris, and eight other libraries by license, accuracy, coverage, and bundle size.
      </P>

      <H2 id="swiss-ephemeris-as-a-benchmark">Using Swiss Ephemeris as a test benchmark</H2>
      <P>
        We use Swiss Ephemeris 2.10 during development and in CI to verify planetary longitudes
        across 1001–2999. None of its code or data tables are included in any Caelus package. An
        early prototype sampled Chiron from the Swiss asteroid file, and the released fit was rebuilt
        directly from JPL Horizons. Across 1900–2099, the two agree within 0.85″ at worst. Full
        measured errors are published on the <A href="/validation">Accuracy</A> page.
      </P>
    </>
  );
}
