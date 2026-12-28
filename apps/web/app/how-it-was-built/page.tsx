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
    "How Caelus was built with AI coding agents under human review, and four bugs the checks caught: ΔT extrapolation, a lunar node frame error, Chiron light-time, and aspect search geometry.",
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
        AI agents wrote most of Caelus under human review. Checks against other ephemerides caught
        their bugs.
      </Lead>
      <Figure
        first
        number={1}
        caption={
          <>
            ΔT, the gap between uniform time and Earth&apos;s rotation, from 1990 to 2080: the{" "}
            <A href={ESPENAK_MEEUS_URL}>Espenak–Meeus polynomials</A> and <Code>deltaT()</Code> in
            Caelus today, with the measured values it interpolates.
          </>
        }
      >
        <DeltaTFigure />
      </Figure>

      <H2 id="bug-cases">Four bugs the checks caught</H2>
      <P>
        Implementing VSOP87 took a few hundred lines of code and matched reference ephemerides right
        away. The harder bugs showed up later in timescale conversions, coordinate frames, and search
        geometry. Sweeping thousands of test cases against Swiss Ephemeris and JPL Horizons caught
        them.
      </P>

      <H3 id="delta-t">ΔT polynomials drifted after 2016</H3>
      <P>
        Ephemerides compute positions in Terrestrial Time (TT), while civil timestamps follow
        Earth&apos;s rotation (UT). ΔT is the difference between the two. The widely copied 2006
        polynomials assume steady tidal deceleration and predict ΔT ≈ {old2080.toFixed(0)} s by 2080.
        In reality, Earth&apos;s rotation began{" "}
        <A href="https://www.cbsnews.com/news/earth-spinning-faster-than-usual-shortest-day-ever/">
          speeding up around 2016
        </A>
        , holding observed ΔT near 69 s since 2020 with a slight downward trend.
      </P>
      <P>
        That puts the older curve roughly {gap(2026)} s above the current one in 2026 and about{" "}
        {gap(2080)} s above it by 2080 (Fig. 1). Because the Moon moves 0.55″ per second of ΔT error,
        extrapolating the old curve introduces tens of arcseconds of lunar error within a few decades.
        Caelus interpolates IERS measurements through 2025 and then brings the flat modern trend
        gradually back toward long-term tidal slowing. An 80-year ΔT forecast carries{" "}
        <A href="https://www.ucolick.org/~sla/leapsecs/year2100.html">±37 s of uncertainty</A> (Huber
        2006), so a steeper curve would be false precision.
      </P>

      <H3 id="lunar-nodes">A frame mismatch shifted the lunar nodes by 500″</H3>
      <P>
        The lunar nodes mark where the Moon&apos;s orbital plane crosses the ecliptic, and the
        ecliptic of date precesses at roughly 47″ per century. Because the lunar orbit is inclined by
        only 5.1°, any mistake in the reference plane amplifies the error in node longitude by
        1/sin(5.1°), or about 11 times. Using J2000 instead of the ecliptic of date caused about 500″
        of drift in the nodes, even though planetary longitudes barely showed a difference.
      </P>

      <H3 id="chiron-light-time">Light-time was counted twice in the Chiron fit</H3>
      <P>
        An early Chebyshev fit sampled JPL Horizons &ldquo;heliocentric&rdquo; states that already
        included light-time from the Sun to the body (about 6,900 seconds, or 55,000 km of motion).
        When the geocentric reduction applied light-time from Earth to the body on top, the double
        subtraction produced a steady 9″ offset. Fitting pure geometric states and verifying the Earth
        and Chiron vectors independently resolved the bias.
      </P>

      <H3 id="aspect-search">The aspect search missed negative separations</H3>
      <P>
        A code review found that <Code>find_aspect_dates</Code> was solving only for positive
        separations such as +90°, so it missed half of all sextiles, squares, and trines. The
        underlying ephemeris angles were exact, but the MCP search wrapper filtered out negative
        signed separations. A seven-year Mars sextile benchmark confirmed the fix: all nine hits
        matched the reference scan to the minute, including a retrograde triple pass.
      </P>

      <H2 id="reference-first">Reference-first verification</H2>
      <P>
        Agents wrote the Python reference engine, the TypeScript library, the tests, the
        documentation, and this website under human direction. Each astronomical model is built in the
        Python reference first and verified against published benchmarks. The reference then exports{" "}
        {formatGoldenChecks()} golden checks, and CI replays them against the TypeScript engine on
        every commit. That made it safe to write the TypeScript port with agents, because a rounding
        or sign error fails the build immediately. <A href="/validation">Accuracy</A> gives the
        measured errors and the method.
      </P>

      <H2 id="human-review">Human review and scope control</H2>
      <P>
        Architectural decisions, benchmark targets, and release merges stayed under human review,
        which concentrated on interface design, edge cases, and the automated benchmarks. Approaches
        that made accuracy worse or bloated the browser bundle were reverted. An
        experimental lunar data pack increased bundle size while degrading reference accuracy, so it
        was dropped in favor of the existing DE423 Chebyshev fit.
      </P>

      <H2 id="documentation-checks">Documentation and claim checks</H2>
      <P>
        Automated checks also cover the documentation. CI compares bundle sizes, supported counts, and
        accuracy figures in the text with generated build artifacts, runs the MDX code examples
        against the compiled library, and runs Vale prose checks across docs and website copy.
      </P>

      <H2 id="the-name">Why the name Caelus?</H2>
      <div className="ev-name">
        <figure className="figure">
          <CaelusMark size={132} />
          <figcaption className="caption">An original drawing based on the Carnuntum altar.</figcaption>
        </figure>
        <p>
          Caelus is the Roman god of the sky, representing the vault of the heavens. Roman reliefs
          depict him holding his cloak in an arch above his head, a gesture known as{" "}
          <em>velificatio</em>. The emblem is drawn from a third-century altar at Carnuntum that shows
          Caelus beneath the four seasons, which suits a library that computes positions on the
          celestial sphere.
        </p>
      </div>
    </>
  );
}
