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
    line: "Pick sign placements, aspects, or retrograde states and search 6,000 years (3000 BCE to 3000 CE) for every matching date range.",
  },
  {
    href: "/instruments/uncertain-time",
    title: "Uncertain Time",
    question: "What changes if the birth time is uncertain?",
    line: "Enter an approximate birth time and an uncertainty window to see which placements stay steady and when houses, signs, or aspects shift.",
  },
  {
    href: "/instruments/eclipses",
    title: "Eclipses",
    question: "Which eclipses can I see from here?",
    line: "Browse solar and lunar eclipses across any range of years, check local visibility from your coordinates, and map their central paths.",
  },
  {
    href: "/instruments/first-visibility",
    title: "First Visibility",
    question: "When is a star, planet, or crescent first visible?",
    line: "Find heliacal risings, heliacal settings, and first lunar crescents for any year and location.",
  },
  {
    href: "/instruments/field-verifier",
    title: "Field Verifier",
    question: "Does this shadow or sky match the claimed date and location?",
    line: "Verify a shadow angle, daylight level, or Moon position against a claimed timestamp and location, or search for matching dates and coordinates.",
  },
  {
    href: "/instruments/world-almanac",
    title: "World Almanac",
    question: "What happens in this world's sky?",
    line: "Explore a 3D multi-moon globe and inspect its sunrises, eclipses, tides, and seasons from any location on the surface.",
  },
];
