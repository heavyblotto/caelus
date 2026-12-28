import type { HouseSystem, Zodiac } from "caelus";
import type { BirthShare, KundliStyle, Share, Tradition } from "../../lib/share";
import type { FigureView, RailId } from "./util";

export interface PlaygroundPreset {
  id: string;
  label: string;
  summary: string;
  iso: string;
  lat: string;
  lon: string;
  place: string;
  sys: HouseSystem;
  zodiac: Zodiac;
  tradition: Tradition;
  kundliStyle?: KundliStyle;
  timeUnknown?: boolean;
  figure?: FigureView;
  rail?: RailId;
  /** Optional partner or collection charts loaded into "My charts". */
  seedSet?: Share[];
  /** Date to compare the chart with. */
  targetIso?: string;
}

export const DEFAULT_PRESET_ID = "royal-stars";

export const PLAYGROUND_PRESETS: PlaygroundPreset[] = [
  {
    id: "royal-stars",
    label: "Royal stars, 2000",
    summary: "Sun and Mercury conjunct Regulus, Moon on Algol, and Pluto on Antares.",
    iso: "2000-08-22T12:00",
    lat: "51.51",
    lon: "-0.13",
    place: "London, GB",
    sys: "placidus",
    zodiac: "tropical",
    tradition: "western",
    figure: "natal",
    rail: "reading",
  },
  {
    id: "eclipse-2024",
    label: "Total solar eclipse, 2024",
    summary: "Sun, Moon, and Chiron aligned in Aries over Mazatlan.",
    iso: "2024-04-08T18:17",
    lat: "23.24",
    lon: "-106.41",
    place: "Mazatlan, MX",
    sys: "placidus",
    zodiac: "tropical",
    tradition: "western",
    figure: "natal",
    rail: "placements",
    targetIso: "2024-04-08T18:17",
  },
  {
    id: "stellium-1962",
    label: "Aquarius stellium, 1962",
    summary: "Five planets gathered in Aquarius during a total solar eclipse, with Uranus conjunct Regulus.",
    iso: "1962-02-05T00:00",
    lat: "27.95",
    lon: "-82.46",
    place: "Tampa, US",
    sys: "placidus",
    zodiac: "tropical",
    tradition: "western",
    figure: "natal",
    rail: "aspects",
    targetIso: "1962-02-05T00:00",
  },
  {
    id: "uncertain-time",
    label: "Unknown birth time",
    summary: "Explore every possible rising sign across 11 June 1990, hour by hour.",
    iso: "1990-06-11T12:00",
    lat: "27.95",
    lon: "-82.46",
    place: "Tampa, US",
    sys: "placidus",
    zodiac: "tropical",
    tradition: "western",
    timeUnknown: true,
    figure: "natal",
    rail: "rectify",
  },
  {
    id: "synastry-pair",
    label: "Synastry comparison",
    summary: "Compare aspects, house overlays, and a midpoint composite between two natal charts.",
    iso: "1990-06-10T18:30",
    lat: "27.95",
    lon: "-82.46",
    place: "Tampa, US",
    sys: "placidus",
    zodiac: "tropical",
    tradition: "western",
    figure: "compare",
    rail: "compare",
    seedSet: [
      {
        v: 1,
        t: "1988-03-21T11:00",
        la: "40.71",
        lo: "-74.01",
        h: "placidus",
        z: "tropical",
        n: "New York 1988",
        trad: "western",
      } as BirthShare,
    ],
  },
  {
    id: "vedic-dashas",
    label: "Vedic chart and dashas",
    summary: "Sidereal Lahiri kundli with nakshatras, the Navamsa (D9), and active dasha periods.",
    iso: "1990-06-10T18:30",
    lat: "28.61",
    lon: "77.21",
    place: "New Delhi, IN",
    sys: "whole_sign",
    zodiac: "sidereal:lahiri",
    tradition: "vedic",
    kundliStyle: "north",
    figure: "natal",
    rail: "vedic",
  },
  {
    id: "field-sky",
    label: "Evening sky over Flagstaff",
    summary: "Western horizon view at dusk on 20 June 2026, with visible planets and stars.",
    iso: "2026-06-21T02:45",
    lat: "35.20",
    lon: "-111.65",
    place: "Flagstaff, US",
    sys: "placidus",
    zodiac: "tropical",
    tradition: "western",
    figure: "natal",
    rail: "sky",
    targetIso: "2026-06-21T02:45",
  },
  {
    id: "jupiter-sirius",
    label: "Jupiter conjunct Sirius, 1990",
    summary: "Jupiter aligned with Sirius, the brightest fixed star in the night sky.",
    iso: "1990-06-10T18:30",
    lat: "27.95",
    lon: "-82.46",
    place: "Tampa, US",
    sys: "placidus",
    zodiac: "tropical",
    tradition: "western",
    figure: "natal",
    rail: "reading",
  },
  {
    id: "star-wars",
    label: "Star Wars premiere, 1977",
    summary: "Moon conjunct Regulus and the lunar node on Spica over Los Angeles.",
    iso: "1977-05-25T19:00",
    lat: "34.05",
    lon: "-118.24",
    place: "Los Angeles, US",
    sys: "placidus",
    zodiac: "tropical",
    tradition: "western",
    figure: "natal",
    rail: "reading",
  },
];
