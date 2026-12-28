/**
 * Links to charts keep opening the same chart. The first link is written out as
 * it was made before the view keys existed. Run by scripts/test-web-libs.mjs.
 */
import { b64urlEncode, isBirthShare, isFormShare, readUrlState, readViewState, writeFragment, type BirthShare, type FormShare } from "./share";
import { fmtIso, isoFromJd, isoZ, jdFromIso, parseIso } from "../components/workspace/util";

let checks = 0;
let failures = 0;
function ok(cond: boolean, msg: string) {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${msg}`);
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const open = (hash: string, search = "") => {
  (globalThis as { window?: unknown }).window = { location: { hash, search } };
  return readUrlState();
};

// {"v":1,"t":"1990-06-10T18:30","la":"27.95","lo":"-82.46","h":"placidus","z":"tropical","n":"Jupiter on Sirius"}
const OLD =
  "eyJ2IjoxLCJ0IjoiMTk5MC0wNi0xMFQxODozMCIsImxhIjoiMjcuOTUiLCJsbyI6Ii04Mi40NiIsImgiOiJwbGFjaWR1cyIsInoiOiJ0cm9waWNhbCIsIm4iOiJKdXBpdGVyIG9uIFNpcml1cyJ9";
const chart: BirthShare = {
  v: 1, t: "1990-06-10T18:30", la: "27.95", lo: "-82.46", h: "placidus", z: "tropical", n: "Jupiter on Sirius",
};

ok(same(open(`#c=${OLD}`).single, chart), "an old #c= link opens its chart");
ok(same(open("", `?c=${OLD}`).single, chart), "an old ?c= link opens its chart");
ok(same(readViewState(`#c=${OLD}`), {}), "an old link carries no view keys");
ok(b64urlEncode(chart) === OLD, "the encoding of a chart has not changed");

const form: FormShare = { v: 2, kind: "form", constraints: [{ kind: "sign", body: "sun", sign: 0 }] };
const set = open(`#s=${b64urlEncode({ v: 1, c: [chart, form] })}`).set;
ok(!!set && set.length === 2 && isBirthShare(set[0]) && isFormShare(set[1]), "an old #s= link opens its set");

const view = {
  view: "transits", detail: "timing", at: "2026-12-27T09:00", place: "São Paulo, BR",
  local: "1990-06-10T14:30", orb: "4", options: ["topocentric", "extras"],
};
const written = `#${writeFragment(chart, view, [form])}`;
ok(same(open(written).single, chart), "a new link opens its chart");
ok(open(written).set?.length === 1, "a new link keeps the saved charts");
const back = readViewState(written);
ok(Object.entries(view).every(([k, v]) => same(back[k as keyof typeof back], v)), "the view keys survive a round trip");
ok(open("#c=not-a-chart").single === null, "a broken link is ignored");

ok(fmtIso(-43, 3, 15, 12, 0) === "-0043-03-15T12:00", "a year before 0 keeps its sign");
ok(same(parseIso("-0043-03-15 12:00"), { y: -43, mo: 3, d: 15, h: 12, mi: 0 }), "a year before 0 is read back");
ok(isoFromJd(jdFromIso("-0043-03-15T12:00")) === "-0043-03-15T12:00", "Julian Day round trip before 0");
ok(isoFromJd(jdFromIso("2000-08-22T12:07")) === "2000-08-22T12:07", "Julian Day round trip keeps the minute");
ok(isoZ("-0043-03-15T12:00") === "-000043-03-15T12:00:00Z", "a full ISO string before 0");
ok(parseIso("2023-02-29") === null && parseIso("2024-02-29") !== null, "leap days");

console.log(`share: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
