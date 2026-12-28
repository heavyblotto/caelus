/** The address of an instrument: what it stores comes back, old links work,
 *  and anything else is refused. */
import { ECLIPSE_EXAMPLES, readEclipseQuery } from "../src/eclipses.js";
import { readVisibilityQuery, VISIBILITY_EXAMPLES } from "../src/first-visibility.js";
import { readStabilityQuery, STABILITY_EXAMPLES } from "../src/chart-stability.js";
import { readSkyQuery, SKY_EXAMPLES } from "../src/sky-dating.js";
import { FIELD_VERIFIER_EXAMPLES, legacyMode, readFieldVerifierQuery } from "../src/field-verifier.js";
import { readAddress, readTab, sameValue, withTab, writeAddress, type AddressReader } from "../src/tool-core.js";

let checks = 0;
let failures = 0;
function assert(cond: boolean, msg: string) {
  checks++;
  if (!cond) { failures++; console.error(`FAIL ${msg}`); }
}

const readSelection = (v: unknown): string | null => (typeof v === "string" ? v : null);
const parts = (a: string): [string, string] => [/\?[^#]*/.exec(a)?.[0] ?? "", /#.*/.exec(a)?.[0] ?? ""];

function check<Q>(name: string, reader: AddressReader<Q, string>, change: (q: Q) => Q): void {
  const { examples } = reader;
  for (const e of examples) {
    const old = readAddress(`?preset=${e.id}`, "", reader);
    assert(old !== null && sameValue(old.query, e.query), `${name}: ?preset=${e.id} opens its example`);
    const [search, hash] = parts(writeAddress(e.query, "a-1", examples));
    const back = readAddress(search, hash, reader);
    assert(back !== null && sameValue(back.query, e.query) && back.selection === "a-1", `${name}: ${e.id} and its selection come back`);
    const edited = change(e.query);
    const address = writeAddress(edited, null, examples);
    const [s2, h2] = parts(address);
    const again = readAddress(s2, h2, reader);
    assert(again !== null && sameValue(again.query, edited) && again.selection === null, `${name}: edited inputs come back`);
    assert(s2 === "" && h2.length > 1, `${name}: edited inputs stay after the # (${address.slice(0, 60)})`);
  }
  for (const bad of ["#%%%", "#q=notjson", "#{}", "#q=%7B%22a%22%3A1%7D"]) {
    assert(readAddress("", bad, reader) === null, `${name}: ${bad} is refused`);
  }
  for (const v of [null, 1, "x", [], {}]) assert(reader.read(v) === null, `${name}: ${JSON.stringify(v)} is not a query`);
}

for (const [address, tab, want] of [
  ["/x?preset=a", "tides", "/x?preset=a#tab=tides"],
  ["/x#q=abc", "tides", "/x#q=abc&tab=tides"],
  ["/x#q=abc&tab=days", "tides", "/x#q=abc&tab=tides"],
  ["/x#q=abc&tab=days", null, "/x#q=abc"],
  ["/x?preset=a#tab=days", null, "/x?preset=a"],
] as const) {
  const got = withTab(address, tab);
  assert(got === want, `withTab(${address}, ${tab}) gives ${got}`);
  assert(readTab(parts(got)[1]) === tab, `the tab in ${got} reads back`);
}
const tabbed: AddressReader<(typeof ECLIPSE_EXAMPLES)[number]["query"], string> = { examples: ECLIPSE_EXAMPLES, read: readEclipseQuery, readSelection };
const tabbedQuery = { ...ECLIPSE_EXAMPLES[0].query, endYear: ECLIPSE_EXAMPLES[0].query.endYear + 1 };
assert(
  sameValue(readAddress("", parts(withTab(writeAddress(tabbedQuery, null, ECLIPSE_EXAMPLES), "days"))[1], tabbed)?.query, tabbedQuery),
  "inputs come back from an address that also names a tab",
);

check("eclipses", { examples: ECLIPSE_EXAMPLES, read: readEclipseQuery, readSelection }, (q) => ({ ...q, endYear: q.endYear + 1 }));
check("first visibility", { examples: VISIBILITY_EXAMPLES, read: readVisibilityQuery, readSelection }, (q) => ({ ...q, year: q.year + 1 }));
check("uncertain time", { examples: STABILITY_EXAMPLES, read: readStabilityQuery, readSelection }, (q) => ({ ...q, minute: 7 }));
check("sky dating", { examples: SKY_EXAMPLES, read: readSkyQuery, readSelection }, (q) => ({ ...q, endYear: q.endYear - 1 }));
const verifier = { examples: FIELD_VERIFIER_EXAMPLES, read: readFieldVerifierQuery, readSelection, legacy: legacyMode };
check("field verifier", verifier, (q) => ({ ...q, timeToleranceMin: 30, observed: { ...q.observed, moonWaxing: true } }));
assert(readAddress("?mode=geolocate", "", verifier)?.query.mode === "geolocate"
  && readAddress("?preset=sloped-alpine&mode=chronolocate", "", verifier)?.query.mode === "chronolocate", "the field verifier's ?mode= still works");
{
  const q = FIELD_VERIFIER_EXAMPLES[0].query;
  assert(readFieldVerifierQuery({ ...q, place: { ...q.place, lat: 91 } }) === null
    && readFieldVerifierQuery({ ...q, observed: { shadowBearingDeg: "x" } }) === null
    && readFieldVerifierQuery({ ...q, utc: "yesterday" }) === null, "values out of range are refused");
}

console.log(`${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
