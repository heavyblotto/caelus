import Link from "next/link";
import { CAPABILITY_GROUPS } from "../lib/capabilities";
import { INSTRUMENTS } from "../lib/instruments";
import { CARD_PICTURES } from "./InstrumentDrawings";

type InstrumentCard = { href: string; question: string; name: string };

type InstrumentCardsProps = {
  /** Show the chart tool as the full-width first card. */
  chartTool?: boolean;
  /** Add the Guest Stars and Worlds demos after the instruments. */
  demos?: boolean;
  /** On a phone, a small picture beside the words, where the gallery is one part of a longer page. */
  compact?: boolean;
  /** Only these instruments, by address. Default: all of them. */
  only?: string[];
  /** Level of each card's heading. */
  headingLevel?: 2 | 3;
};

const CHART_TOOL: InstrumentCard = {
  href: "/ephemeris-engine#playground",
  question: "What does this chart look like?",
  name: "Ephemeris Engine",
};

const DEMOS: InstrumentCard[] = [
  {
    href: "/lab/guest-stars",
    question: "Could ancient observers have seen that guest star?",
    name: "Guest Stars demo",
  },
  {
    href: "/games",
    question: "What does another world's sky look like?",
    name: "Worlds stage",
  },
];

// The gallery runs in the order of the six groups, as every list on the site does.
const ORDER = CAPABILITY_GROUPS.flatMap((g) => g.instruments);

const CARDS: InstrumentCard[] = ORDER.map((href) => {
  const inst = INSTRUMENTS.find((i) => i.href === href);
  if (!inst) throw new Error(`${href} is in lib/capabilities.ts but not in lib/instruments.ts`);
  return { href, question: inst.question, name: inst.title };
});

function Card({ card, wide, level }: { card: InstrumentCard; wide?: boolean; level: 2 | 3 }) {
  const Heading = level === 2 ? "h2" : "h3";
  const { drawing, result } = CARD_PICTURES[card.href];
  return (
    <li className={wide ? "cards__wide" : undefined}>
      <Link href={card.href} className="card-link">
        <div className="card-link__drawing" aria-hidden="true">
          {drawing}
        </div>
        <Heading className="card-link__question">{card.question}</Heading>
        <span className="card-link__name">{card.name}</span>
        <p className="card-link__result">{result}</p>
      </Link>
    </li>
  );
}

/** The instrument gallery, shown on /instruments and on Ephemeris Engine. */
export default function InstrumentCards({
  chartTool = true,
  compact = false,
  demos = false,
  only,
  headingLevel = 3,
}: InstrumentCardsProps) {
  const cards = only ? CARDS.filter((c) => only.includes(c.href)) : CARDS;
  return (
    <ul className={compact ? "cards cards--compact" : "cards"}>
      {chartTool ? <Card card={CHART_TOOL} wide level={headingLevel} /> : null}
      {cards.map((card) => (
        <Card key={card.href} card={card} level={headingLevel} />
      ))}
      {demos ? DEMOS.map((card) => <Card key={card.href} card={card} level={headingLevel} />) : null}
    </ul>
  );
}
