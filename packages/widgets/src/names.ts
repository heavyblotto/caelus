/** caelus-widgets - plain names for what the interactive tools print. */
import { dm } from "./format.js";

export const SIGN_NAMES = [
  "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
  "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
];

/** An engine id as a name: `whole_sign` reads "Whole sign". */
export function nameOf(id: string): string {
  if (id === "true_node" || id === "mean_node") return "Node";
  return id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** The same inside a sentence, where the two lights take an article. */
export function theName(id: string): string {
  return id === "sun" || id === "moon" || id.endsWith("_node") ? `the ${nameOf(id)}` : nameOf(id);
}

/** A longitude in words: `19°27′ Gemini`. */
export function inSign(lon: number): string {
  const l = Math.round((((lon % 360) + 360) % 360) * 60) / 60 % 360;
  const [d, m] = dm(l % 30);
  return `${d}°${m}′ ${SIGN_NAMES[Math.floor(l / 30)]}`;
}

/** A UT calendar date in words: `17 June 1990`. */
export function dayOf(jdUt: number): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date((jdUt - 2440587.5) * 86400000));
}

/** "a", "a and b", "a, b, and c". */
export function listOf(items: string[]): string {
  if (items.length < 3) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

export const capital = (s: string): string => s.replace(/^./, (c) => c.toUpperCase());
