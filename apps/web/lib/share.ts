/**
 * Shareable charts: the playground encodes the inputs the user typed into the
 * URL fragment and nothing more. No chart is computed, transmitted, or stored
 * server-side; whoever opens the link recomputes it locally from these
 * numbers. The fragment (`#...`) is never sent over the network, so the inputs
 * never reach a server at all.
 */
import type { Constraint, HouseSystem, Zodiac } from "caelus";

export type Tradition = "western" | "vedic";
export type KundliStyle = "north" | "south";

/**
 * A shareable birth chart is just the inputs the user typed. Keys are short to
 * keep the link compact; `n` is an optional, user-chosen nickname (not PII
 * unless the minter puts it there). `t` is the UT instant, so a link is
 * tz-unambiguous. `v: 1` birth links keep working; newer writes may add
 * `trad`, `kundli`, and `time: "unknown"`. What the page shows (the view, the
 * open tab, the comparison date) travels beside it as ViewState.
 */
export type BirthShare = {
  v: 1;
  t: string;
  la: string;
  lo: string;
  h: HouseSystem;
  z: Zodiac;
  n?: string;
  trad?: Tradition;
  kundli?: KundliStyle;
  time?: "unknown";
};

/** A compiled form: constraints only, no instant, no houses. */
export type FormShare = {
  v: 2;
  kind: "form";
  constraints: Constraint[];
  n?: string;
};

export type Share = BirthShare | FormShare;

/** base64url of any JSON value, so it is URL- and fragment-safe. */
export function b64urlEncode(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(raw: string): unknown {
  const b64 = raw.replace(/-/g, "+").replace(/\//g, "_");
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function isBirthShare(v: unknown): v is BirthShare {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  if (o.kind === "form") return false;
  return typeof o.t === "string";
}

export function isFormShare(v: unknown): v is FormShare {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return o.v === 2 && o.kind === "form" && Array.isArray(o.constraints);
}

const isShare = (v: unknown): v is Share => isBirthShare(v) || isFormShare(v);

function decShare(raw: string): Share | null {
  try {
    const s = b64urlDecode(raw);
    return isShare(s) ? s : null;
  } catch {
    return null;
  }
}

/** A set of charts ("my charts"), shared as one link. May mix births and forms. */
function decSet(raw: string): Share[] | null {
  try {
    const s = b64urlDecode(raw) as { c?: unknown };
    return s && Array.isArray(s.c) ? (s.c.filter(isShare) as Share[]) : null;
  } catch {
    return null;
  }
}

/**
 * Read the encoded chart(s) from the URL. We prefer the fragment (`#...`):
 * browsers never transmit the fragment to the server, so the inputs stay out of
 * request lines, access logs, and any infra in between. `#s=` is a set, `#c=` a
 * single chart; the query string (`?c=`) is read only as back-compat.
 */
export function readUrlState(): { set: Share[] | null; single: Share | null } {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const setRaw = hash.get("s");
  const singleRaw = hash.get("c") ?? new URLSearchParams(window.location.search).get("c");
  return {
    set: setRaw ? decSet(setRaw) : null,
    single: singleRaw ? decShare(singleRaw) : null,
  };
}

/**
 * What the chart tool is showing, written after the chart in readable keys:
 * `#c=...&view=transits&at=2026-12-27T09:00`. Links made before these keys
 * existed have none of them and open on the wheel and the reading.
 */
export type ViewState = {
  /** Figure, unless it is the wheel. */
  view?: string;
  /** Second figure. */
  beside?: string;
  /** Open tab under the chart. */
  detail?: string;
  /** Comparison date, UT, when the reader set one. */
  at?: string;
  /** One orb for all five aspects, in degrees. */
  orb?: string;
  /** Harmonic number, unless it is 5. */
  n?: string;
  /** Switched-on options: topocentric, extras, spatial. */
  options?: string[];
  /** Name of the place. */
  place?: string;
  /** The local date and time as typed, when the inputs are in local time. */
  local?: string;
};

const VIEW_KEYS = ["view", "beside", "detail", "at", "orb", "n", "place", "local"] as const;

/** The fragment, without its `#`. A set of saved charts is included when there is one. */
export function writeFragment(share: Share, view: ViewState = {}, set: Share[] = []): string {
  const parts = [`c=${b64urlEncode(share)}`];
  if (set.length) parts.push(`s=${b64urlEncode({ v: 1, c: set })}`);
  for (const k of VIEW_KEYS) {
    const v = view[k];
    if (v) parts.push(`${k}=${encodeURIComponent(v).replace(/%3A/g, ":").replace(/%2C/g, ",")}`);
  }
  if (view.options?.length) parts.push(`options=${view.options.join(",")}`);
  return parts.join("&");
}

export function readViewState(hash = window.location.hash): ViewState {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const out: ViewState = {};
  for (const k of VIEW_KEYS) {
    const v = q.get(k);
    if (v) out[k] = v;
  }
  const options = q.get("options");
  if (options) out.options = options.split(",").filter(Boolean);
  return out;
}
