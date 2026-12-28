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
    summary: "Sun and Mercury on Regulus, Moon on Algol, Pluto on Antares.",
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
    summary: "Sun, Moon, and Chiron together in Aries over Mazatlan.",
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
    summary: "Five bodies in Aquarius during a total solar eclipse, with Uranus on Regulus.",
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
    label: "Birth time unknown",
    summary: "The rising signs a birth on 11 June 1990 could have, hour by hour.",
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
    label: "Two births compared",
    summary: "The aspects between two charts, with house overlays and a composite.",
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
    label: "Vedic chart with dashas",
    summary: "A sidereal kundli with nakshatras, the Navamsa, and the running dasha.",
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
    label: "Evening sky at Flagstaff",
    summary: "What stands in the west at dusk on 20 June 2026.",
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
    label: "Jupiter on Sirius, 1990",
    summary: "Jupiter beside the brightest fixed star.",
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
    label: "Star Wars opening, 1977",
    summary: "The Moon on Regulus and the lunar node on Spica over Los Angeles.",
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
