/**
 * The instruments. The gallery and anything else that lists them reads this, so
 * adding an instrument is one entry here, one in its group in
 * lib/capabilities.ts, and its page.
 */
export type Instrument = {
  href: string;
  title: string;
  /** The question a reader brings, as its card and page show it. */
  question: string;
  /** One sentence on what the instrument does. */
  line: string;
};

export const INSTRUMENTS: Instrument[] = [
  {
    href: "/instruments/sky-dating",
    title: "Sky Dating",
    question: "When did the sky look like this?",
    line: "Enter the signs, aspects, or motion of the planets and find every date from 3000 BCE to 3000 CE that matches.",
  },
  {
    href: "/instruments/uncertain-time",
    title: "Uncertain Time",
    question: "What survives if the birth time is off?",
    line: "Enter a birth time and how far it may be off, and see which facts of the chart hold and when the others change.",
  },
  {
    href: "/instruments/eclipses",
    title: "Eclipses",
    question: "Which eclipses can I see from here?",
    line: "List the solar and lunar eclipses of any years, see which are visible from a place, and map their paths.",
  },
  {
    href: "/instruments/first-visibility",
    title: "First Visibility",
    question: "When does it vanish and return?",
    line: "Find the dates in a year when a star, a planet, or the Moon is lost in the glare of the Sun and seen again.",
  },
  {
    href: "/instruments/field-verifier",
    title: "Field Verifier",
    question: "Does this shadow match the claim?",
    line: "Check a shadow, the light, or the Moon against a claimed time and place, or find the times and places that fit.",
  },
  {
    href: "/instruments/world-almanac",
    title: "World Almanac",
    question: "What happens in this world's sky?",
    line: "Turn a 3D globe with several moons and read its sunrises, eclipses, and tides from any place on it.",
  },
];
