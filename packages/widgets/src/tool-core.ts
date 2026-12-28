/**
 * caelus-widgets - what an instrument needs that is not React: its examples,
 * its state as an address, and helpers for the code it generates.
 *
 * With no React here, a test can build the code of every example and check it
 * against the MCP server's own schemas.
 */

/** The code of a tool's present inputs. A tool with no MCP call leaves `mcp`
 *  out, and the panel shows no tab for it. */
export interface CodeBundle {
  ts: string;
  python: string;
  mcp?: string;
  json: unknown;
}

/** An MCP call as the text of its tab. */
export function mcpCall(tool: string, args: Record<string, unknown>): string {
  return JSON.stringify({ tool, arguments: args }, null, 2);
}

/** A date without its era where the year alone is plain: `12 Aug 2026`. */
export const shortEra = (date: string): string => date.replace(/(\d{4}) CE$/, "$1");

/** 1 January of an astronomical year as the ISO 8601 text `Date` reads. */
export function yearIso(year: number): string {
  const y = year >= 0 && year <= 9999
    ? String(year).padStart(4, "0")
    : `${year < 0 ? "-" : "+"}${String(Math.abs(year)).padStart(6, "0")}`;
  return `${y}-01-01T00:00:00Z`;
}

/** A named starting point. */
export interface ToolExample<Q> {
  id: string;
  label: string;
  query: Q;
}

/** base64url of a JSON value. */
export function encodeState(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The JSON value of {@link encodeState}, or null for anything else. */
export function decodeState(raw: string): unknown {
  try {
    const bin = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

/** Whether two plain values are the same, whatever the order of their keys. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of keys) if (!sameValue(x[k], y[k])) return false;
  return true;
}

/** What an address asks a tool to open: inputs, and perhaps a selection. */
export interface OpenedState<Q, S> {
  query: Q;
  selection: S | null;
}

export interface AddressReader<Q, S> {
  examples: Array<ToolExample<Q>>;
  /** Turn an untrusted value into a query, or null if it is not one. */
  read: (value: unknown) => Q | null;
  readSelection?: (value: unknown) => S | null;
  /** Adjust the query for search parameters older links carry. */
  legacy?: (query: Q, params: URLSearchParams) => Q;
}

/** Read an address: `#q=` first, then `?preset=` and any older parameters.
 *  Null when it asks for nothing, or for something that is not valid. */
export function readAddress<Q, S>(
  search: string, hash: string, reader: AddressReader<Q, S>,
): OpenedState<Q, S> | null {
  const raw = new URLSearchParams(hash.replace(/^#/, "")).get("q");
  if (raw) {
    const v = decodeState(raw);
    if (v && typeof v === "object") {
      const { q, s } = v as { q?: unknown; s?: unknown };
      const query = reader.read(q);
      if (query) {
        return { query, selection: s === undefined || s === null ? null : reader.readSelection?.(s) ?? null };
      }
    }
  }
  const params = new URLSearchParams(search);
  const example = reader.examples.find((e) => e.id === params.get("preset"));
  const base = example ?? reader.examples[0];
  const query = reader.legacy ? reader.legacy(base.query, params) : base.query;
  return example || !sameValue(query, base.query) ? { query, selection: null } : null;
}

/** The part of an address that opens this state, starting with `?` or `#`. */
export function writeAddress<Q, S>(
  query: Q, selection: S | null, examples: Array<ToolExample<Q>>,
): string {
  const example = examples.find((e) => sameValue(e.query, query));
  if (example && selection === null) return `?preset=${encodeURIComponent(example.id)}`;
  return `#q=${encodeState(selection === null ? { q: query } : { q: query, s: selection })}`;
}

/** Whether a value is a finite number in a range. */
export const inRange = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** A place from an untrusted value, or null. */
export function readPlace(v: unknown): { lat: number; lonEast: number } | null {
  if (!v || typeof v !== "object") return null;
  const { lat, lonEast } = v as Record<string, unknown>;
  return inRange(lat, -90, 90) && inRange(lonEast, -180, 180) ? { lat, lonEast } : null;
}

export interface NamedPlace { id: string; label: string; lat: number; lonEast: number }

/** The name of a place on the list, or its coordinates. */
export function placeName(places: readonly NamedPlace[], place: { lat: number; lonEast: number }): string {
  const hit = places.find((p) => p.lat === place.lat && p.lonEast === place.lonEast);
  if (hit) return hit.label;
  const at = (v: number, plus: string, minus: string): string => `${Math.abs(v)}°${v < 0 ? minus : plus}`;
  return `${at(place.lat, "N", "S")} ${at(place.lonEast, "E", "W")}`;
}

/** The detail tab named in the part of an address after the `#`, or null. */
export function readTab(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, "")).get("tab");
}

/** An address with its detail tab set, or taken out when `tab` is null. */
export function withTab(address: string, tab: string | null): string {
  const at = address.indexOf("#");
  const before = at < 0 ? address : address.slice(0, at);
  const kept = at < 0 ? [] : address.slice(at + 1).split("&").filter((p) => p !== "" && !p.startsWith("tab="));
  if (tab !== null) kept.push(`tab=${encodeURIComponent(tab)}`);
  return kept.length ? `${before}#${kept.join("&")}` : before;
}
