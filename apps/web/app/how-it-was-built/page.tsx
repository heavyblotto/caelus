import CaelusMark from "../../components/CaelusMark";
import { Figure } from "../../components/Caption";
import { DeltaTFigure } from "../../components/EvidenceFigures";
import { A, Code, H2, H3, Lead, P } from "../../components/Prose";
import { ESPENAK_MEEUS_URL, caelusDeltaT, espenakMeeus2006 } from "../../lib/delta-t-history";
import { formatGoldenChecks } from "../../lib/facts";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "How it was built",
  description:
    "How Caelus was built with AI coding agents under human review, plus four real bugs our benchmarks caught: ΔT extrapolation, a lunar node frame error, Chiron light-time, and aspect search geometry.",
  path: "/how-it-was-built",
  type: "article",
});

const old2080 = espenakMeeus2006(2080);
const gap = (year: number) => (espenakMeeus2006(year) - caelusDeltaT(year)).toFixed(0);

export default function HowItWasBuilt() {
  return (
    <>
      <h1>How it was built</h1>
      <Lead>
        Most of Caelus was written by AI coding agents under human review, with automated benchmarks
        against JPL Horizons and Swiss Ephemeris catching bugs along the way.
      </Lead>
      <Figure
        first
        number={1}
        caption={
          <>
            ΔT, the difference between uniform Terrestrial Time and Earth&apos;s rotation, from 1990
            to 2080. The chart compares the{" "}
            <A href={ESPENAK_MEEUS_URL}>2006 Espenak–Meeus polynomials</A> with Caelus&apos;s
            current <Code>deltaT()</Code> curve and the IERS measurements it interpolates.
          </>
        }
      >
        <DeltaTFigure />
      </Figure>

      <H2 id="bug-cases">Four real bugs the benchmarks caught</H2>
      <P>
        Implementing VSOP87 took only a few hundred lines of code and matched reference ephemerides
        right away. The tricky bugs showed up later in timescale conversions, coordinate frames, and
        search geometry, where sweeping thousands of test cases against Swiss Ephemeris and JPL
        Horizons surfaced them quickly.
      </P>

      <H3 id="delta-t">ΔT polynomials drifted after 2016</H3>
      <P>
        Ephemerides calculate positions in uniform Terrestrial Time (TT), whereas civil clocks track
        Earth&apos;s rotation (UT). ΔT is the offset between the two. The widely used 2006
        polynomials assume steady tidal slowing and project ΔT ≈ {old2080.toFixed(0)} s by 2080. In
        practice, Earth&apos;s rotation began{" "}
        <A href="https://www.cbsnews.com/news/earth-spinning-faster-than-usual-shortest-day-ever/">
          speeding up around 2016
        </A>
        , keeping observed ΔT near 69 s since 2020 with a slight downward drift.
      </P>
      <P>
        That puts the older polynomials roughly {gap(2026)} s above observed values in 2026 and
        about {gap(2080)} s above our curve by 2080 (Fig. 1). Because the Moon moves 0.55″ per
        second of ΔT error, extrapolating the 2006 curve adds tens of arcseconds of lunar drift
        within a few decades. Caelus interpolates IERS observations through 2025 and then gently
        blends the flat modern trend back toward long-term tidal slowing. An 80-year ΔT forecast
        carries{" "}
        <A href="https://www.ucolick.org/~sla/leapsecs/year2100.html">±37 s of uncertainty</A> (Huber
        2006), so a steeper projection would imply more precision than the physics supports.
      </P>

      <H3 id="lunar-nodes">A frame mismatch shifted the lunar nodes by 500″</H3>
      <P>
        The lunar nodes mark where the Moon&apos;s orbital plane crosses the ecliptic, and the
        ecliptic of date precesses by roughly 47″ per century. Because the lunar orbit is inclined
        by only 5.1°, any error in the reference plane gets magnified in node longitude by
        1/sin(5.1°), or roughly 11 times. Using the J2000 ecliptic instead of the ecliptic of date
        created about 500″ of node drift, even while planetary longitudes looked fine.
      </P>

      <H3 id="chiron-light-time">Light-time was counted twice in the Chiron fit</H3>
      <P>
        An early Chebyshev fit sampled JPL Horizons &ldquo;heliocentric&rdquo; states that already
        baked in light-time from the Sun to Chiron (about 6,900 seconds, or 55,000 km of orbital
        motion). When our geocentric reduction applied light-time from Earth to Chiron on top of
        that, double-counting produced a steady 9″ offset. Switching to pure geometric states and
        checking the Earth and Chiron vectors independently cleared up the bias.
      </P>

      <H3 id="aspect-search">The aspect search missed negative separations</H3>
      <P>
        During code review, we caught that <Code>find_aspect_dates</Code> was only checking positive
        separations like +90°, silently dropping half of all sextiles, squares, and trines. The
        underlying ephemeris angles were accurate, while the MCP search wrapper filtered out
        negative signed separations. A seven-year Mars sextile benchmark verified the fix, matching
        all nine hits from our reference scan to the minute, including a retrograde triple pass.
      </P>

      <H2 id="reference-first">Reference-first verification</H2>
      <P>
        AI agents wrote the Python reference engine, the TypeScript packages, the test suites, the
        documentation, and this website under human direction. Each astronomical model goes into the
        Python reference first and gets validated against JPL Horizons and Swiss Ephemeris. The
        reference then exports {formatGoldenChecks()} golden checks that CI replays against the
        TypeScript build on every commit, so any rounding or sign mistake fails the build right
        away. See <A href="/validation">Accuracy</A> for the full error table and methodology.
      </P>

      <H2 id="human-review">Human review and scope control</H2>
      <P>
        Human review guided architecture, benchmark targets, API design, edge cases, and release
        merges. Changes that hurt accuracy or bloated the browser bundle were rolled back. For
        example, we dropped an experimental lunar data pack that enlarged the bundle while slightly
        worsening reference accuracy, keeping our existing DE423 Chebyshev fit instead.
      </P>

      <H2 id="documentation-checks">Automated documentation and claim checks</H2>
      <P>
        Our CI pipeline checks the docs alongside the code. Automated scripts compare published
        bundle sizes, feature counts, and accuracy numbers against generated build artifacts, run
        every MDX code example against the compiled library, and run Vale prose checks across docs
        and website copy.
      </P>

      <H2 id="the-name">Why the name Caelus?</H2>
      <div className="ev-name">
        <figure className="figure">
          <CaelusMark size={132} />
          <figcaption className="caption">An original drawing inspired by the Carnuntum altar.</figcaption>
        </figure>
        <p>
          Caelus is the Roman god of the sky, personifying the vault of the heavens. Classical
          reliefs show him arching his cloak overhead in a gesture called <em>velificatio</em>. Our
          emblem draws from a third-century altar at Carnuntum depicting Caelus beneath the four
          seasons, a fitting mark for a library that maps positions on the celestial sphere.
        </p>
      </div>
    </>
  );
}
