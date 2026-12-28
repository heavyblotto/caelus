import type { ReactNode } from "react";
import { A } from "./Prose";
import Section from "./Section";

/**
 * Each item carries the display answer (with links) and a plain-text twin for
 * the FAQPage structured data. They must stay in sync; the schema text mirrors
 * what a visitor reads, which is what Google expects for rich results.
 */
type QA = { q: string; a: ReactNode; text: string };

const ITEMS: QA[] = [
  {
    q: "How accurate is it?",
    a: (
      <>
        Every planetary position is checked against JPL Horizons and Swiss
        Ephemeris, and verified in CI against thousands of golden test cases. You
        can review the full accuracy tables and test setup on the{" "}
        <A href="/validation">Accuracy</A> page.
      </>
    ),
    text:
      "Every planetary position is checked against JPL Horizons and Swiss Ephemeris, and verified in CI against thousands of golden test cases. You can review the full accuracy tables and test setup on the Accuracy page.",
  },
  {
    q: "What date range does it cover?",
    a: (
      <>
        The standard ephemeris covers the Sun, Moon, major planets, and Pluto
        across AD 1000&ndash;3000, and major asteroids plus Chiron across
        1600&ndash;2484. If you query a body outside its valid range, Caelus omits
        it from <code>bodies</code> and notes the reason in{" "}
        <code>unavailable</code> rather than returning extrapolated coordinates.
        See <A href="/docs/edge-cases">Edge Cases</A> or{" "}
        <A href="/docs/deep-time">Deep Time</A> for the 3000 BC&ndash;AD 3000 pack.
      </>
    ),
    text:
      "The standard ephemeris covers the Sun, Moon, major planets, and Pluto across AD 1000-3000, and major asteroids plus Chiron across 1600-2484. If you query a body outside its valid range, Caelus omits it from bodies and notes the reason in unavailable rather than returning extrapolated coordinates.",
  },
  {
    q: "Does it support Vedic astrology, or only Western?",
    a: (
      <>
        It supports both. Alongside Western tropical charts, Caelus calculates
        sidereal positions, nakshatras, Vimshottari, Yogini, and Ashtottari
        dashas, divisional charts (vargas), Ashtakavarga, and classical yogas. See
        the <A href="/docs/vedic">Vedic &amp; Jyotish</A> guide for details.
      </>
    ),
    text:
      "It supports both. Alongside Western tropical charts, Caelus calculates sidereal positions, nakshatras, Vimshottari, Yogini, and Ashtottari dashas, divisional charts (vargas), Ashtakavarga, and classical yogas.",
  },
  {
    q: "Can charts be computed without sending birth data to a server?",
    a: (
      <>
        Yes. The engine has no network or filesystem dependencies, so your app can
        calculate charts completely offline in the browser without sending birth
        details to a server. You can try it in the{" "}
        <A href="#playground">chart tool</A> on this page or read our{" "}
        <A href="/privacy">Privacy</A> page for details.
      </>
    ),
    text:
      "Yes. The engine has no network or filesystem dependencies, so your app can calculate charts completely offline in the browser without sending birth details to a server.",
  },
  {
    q: "Does it interpret a chart, or just compute it?",
    a: (
      <>
        By default, Caelus calculates astronomical positions, houses, and aspects
        without bundling any interpretive text. If you want written
        interpretations, the optional{" "}
        <A href="/docs/interpretation">interpretation layer</A> turns a chart into
        structured facts that you can match against your own rule corpus or pass
        to an LLM with citation checks, so every claim in a reading traces back to
        a real placement.
      </>
    ),
    text:
      "By default, Caelus calculates astronomical positions, houses, and aspects without bundling any interpretive text. If you want written interpretations, the optional interpretation layer turns a chart into structured facts that you can match against your own rule corpus or pass to an LLM with citation checks, so every claim in a reading traces back to a real placement.",
  },
  {
    q: "Can it chart a forecast, a fictional character, or an archetype?",
    a: (
      <>
        Yes. With the <A href="/docs/provenance">provenance layer</A>, you can tag
        a chart with its context (<code>Realm</code>) and mark how precise the
        date, time, and location are. Calling <code>realize()</code> routes the
        request to either the real ephemeris or the synthetic chart compiler and
        passes those precision flags to the{" "}
        <A href="/docs/interpretation">interpretation layer</A>, so forecasts are
        framed appropriately and uncertain birth times give less weight to
        fast-moving angles and the Moon.
      </>
    ),
    text:
      "Yes. With the provenance layer, you can tag a chart with its context (Realm) and mark how precise the date, time, and location are. Calling realize() routes the request to either the real ephemeris or the synthetic chart compiler and passes those precision flags to the interpretation layer, so forecasts are framed appropriately and uncertain birth times give less weight to fast-moving angles and the Moon.",
  },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: ITEMS.map(({ q, text }) => ({
    "@type": "Question",
    name: q,
    acceptedAnswer: { "@type": "Answer", text },
  })),
};

export default function FAQ() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <Section id="faq" title="Common questions" className="faq">
        {ITEMS.map(({ q, a }) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </Section>
    </>
  );
}
