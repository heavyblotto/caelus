/**
 * graduated-range checks: the scale draws the ticks it is asked for, the
 * index sits at the value, the native input keeps every attribute it is
 * given, the markup reads with no stylesheet, and the axis and in-figure
 * forms use the same classes.
 */
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  GraduatedAxis, GraduatedRange, rangeTicks, ScaleTickMarks, scaleTicks,
} from "../src/graduated-range.js";
import * as root from "../src/index.js";

let checks = 0;
let failures = 0;
function assert(cond: boolean, msg: string): void {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${msg}`);
  }
}

const pathOf = (html: string, cls: string): string =>
  new RegExp(`<path class="${cls}" d="([^"]*)"`).exec(html)?.[1] ?? "";
const segs = (d: string): number => (d.match(/M[\d.]+ [\d.]+v/g) ?? []).length;
const noop = (): void => {};

// tick counts
{
  const html = renderToStaticMarkup(<GraduatedRange min={0} max={100} value={0} onChange={noop} />);
  assert(segs(pathOf(html, "grad-range__major")) === 5, "by default 24 divisions give 5 long ticks");
  assert(segs(pathOf(html, "grad-range__minor")) === 20, "and 20 short ticks");
  assert(pathOf(html, "grad-range__major").startsWith("M10 6H570"), "the long path carries the baseline");
  assert(html.includes('viewBox="0 0 580 34"') && !html.includes("<text"), "with no labels the scale is 34 high and has no text");

  const ten = renderToStaticMarkup(<GraduatedRange min={0} max={50} value={0} divisions={10} major={5} onChange={noop} />);
  assert(segs(pathOf(ten, "grad-range__major")) === 3 && segs(pathOf(ten, "grad-range__minor")) === 8, "10 divisions with a long tick every 5");

  // steps in the control's own units, on a range they do not divide
  const t = rangeTicks(0, 359, { minorStep: 15, majorStep: 90 });
  assert(t.length === 24 && t.filter((k) => k.major).length === 4, `0 to 359 by 15 and 90: 24 ticks, 4 long (${t.length})`);
  assert(t[t.length - 1].value === 345 && Math.abs(t[6].frac - 90 / 359) < 1e-12, "ticks stay on their values, not on the ends");
  assert(rangeTicks(5, 5, {}).length === 1, "an empty range has one tick");
}

// the index at min, mid, and max
{
  const at = (value: number): string =>
    pathOf(renderToStaticMarkup(<GraduatedRange min={10} max={30} value={value} onChange={noop} />), "grad-range__index");
  assert(at(10) === "M10.0 24l-5 8h10z", `index at min (${at(10)})`);
  assert(at(20) === "M290.0 24l-5 8h10z", `index at mid (${at(20)})`);
  assert(at(30) === "M570.0 24l-5 8h10z", `index at max (${at(30)})`);
  assert(at(99) === "M570.0 24l-5 8h10z" && at(-4) === "M10.0 24l-5 8h10z", "a value outside the range is held at the end");
  const str = renderToStaticMarkup(<GraduatedRange min="0" max="10" value="5" onChange={noop} />);
  assert(pathOf(str, "grad-range__index").startsWith("M290.0 "), "string attributes are read as numbers");
}

// labels
{
  const html = renderToStaticMarkup(
    <GraduatedRange min={0} max={359} value={90} minorStep={15} majorStep={90}
      labels={["0°", "90°", "180°", "270°"]} onChange={noop} />,
  );
  assert((html.match(/<text /g) ?? []).length === 4 && html.includes(">180°</text>"), "one label under each long tick");
  assert(html.includes('viewBox="0 0 580 48"'), "with labels the scale is 48 high");
  const x90 = (10 + (90 / 359) * 560).toFixed(1);
  assert(html.includes(`<text x="${x90}" y="45" text-anchor="middle"`), "a label sits under its own tick");
  assert(pathOf(html, "grad-range__index").startsWith(`M${x90} `), "and the index at 90 sits on the 90 tick");
  const fmt = renderToStaticMarkup(
    <GraduatedRange min={0} max={24} value={0} divisions={24} major={6} formatLabel={(v) => `${v} h`} onChange={noop} />,
  );
  assert(fmt.includes(">0 h</text>") && fmt.includes(">18 h</text>") && fmt.includes(">24 h</text>"), "labels can come from the tick's value");
}

// the native input and its attributes
{
  const ref = createRef<HTMLInputElement>();
  const html = renderToStaticMarkup(
    <GraduatedRange
      id="k" name="north" min={0} max={359} step={1} value={12} disabled
      aria-label="compass north offset" aria-valuetext="12 degrees" aria-describedby="hint"
      className="mine" inputRef={ref} onChange={noop}
    />,
  );
  assert(/<input type="range"/.test(html), "the input is a native range");
  for (const attr of ['id="k"', 'name="north"', 'min="0"', 'max="359"', 'step="1"', 'value="12"', "disabled",
    'aria-label="compass north offset"', 'aria-valuetext="12 degrees"', 'aria-describedby="hint"']) {
    assert(html.includes(attr), `the input keeps ${attr}`);
  }
  assert(html.includes('class="grad-range mine"'), "a class name is added to the wrapper");
  assert(/<svg[^>]*aria-hidden="true"/.test(html), "the tick row is hidden from assistive technology");
  assert((html.match(/<input/g) ?? []).length === 1, "one input");
}

// standalone: readable with no stylesheet
{
  const html = renderToStaticMarkup(<GraduatedRange min={0} max={10} value={3} labels={["0", "", ""]} onChange={noop} />);
  assert(html.includes("width:100%") && html.includes("height:auto"), "the tick row is as wide as its box");
  assert((html.match(/stroke="var\(--text, currentColor\)"/g) ?? []).length === 2, "ticks are drawn in the text colour, or currentColor");
  assert(html.includes('fill="var(--warm, #B23A22)"'), "the index is vermilion with a fallback");
  assert(html.includes('fill="var(--dim, #46505C)"'), "labels are in the label ink with a fallback");
  assert(html.includes('fill="none"') && html.includes('stroke-width="1"'), "ticks are 1 unit strokes with no fill");
  assert(!/animat|transition|infinite/.test(html), "nothing moves");
  assert((html.match(/<text /g) ?? []).length === 1, "an empty label is left out");
}

// the axis under a timeline
{
  const html = renderToStaticMarkup(
    <GraduatedAxis major={[0, 0.5, 1]} minor={[0.25, 0.5, 0.75, 1.4]} index={0.5}>
      <div className="labels">x</div>
    </GraduatedAxis>,
  );
  const long = pathOf(html, "grad-range__major");
  assert(long === "M0 0.5H1000M0.0 0v10M500.0 0v10M1000.0 0v10", `long ticks and baseline (${long})`);
  assert(pathOf(html, "grad-range__minor") === "M250.0 0v5M750.0 0v5", "a short tick under a long one, or off the scale, is dropped");
  assert(html.includes('preserveAspectRatio="none"') && (html.match(/vector-effect="non-scaling-stroke"/g) ?? []).length === 2,
    "the ticks stretch with the plot at a constant stroke");
  assert(html.includes("left:50%") && html.includes('class="grad-range__index"'), "the index sits at its fraction");
  assert(html.includes('<div class="labels">x</div>') && html.includes('data-scale="graduated"'), "the caller's labels follow the ticks");
  const bare = renderToStaticMarkup(<GraduatedAxis major={[0, 1]} />);
  assert(!bare.includes("grad-range__index") && !bare.includes("grad-range__minor"), "no index and no short ticks unless asked for");
}

// ticks inside a figure
{
  const d = scaleTicks({ major: [0, 50, 100], minor: [0, 25, 50, 75, 100] }, { at: 200 });
  assert(d.major === "M0.0 200.0v8M50.0 200.0v8M100.0 200.0v8" && d.minor === "M25.0 200.0v4M75.0 200.0v4", "a horizontal scale hangs from its baseline");
  const v = scaleTicks({ major: [10], minor: [20] }, { at: 44, long: -3, short: -1.5, vertical: true });
  assert(v.major === "M44.0 10.0h-3" && v.minor === "M44.0 20.0h-1.5", "a vertical scale runs left of its axis");
  const html = renderToStaticMarkup(<svg><ScaleTickMarks at={10} marks={{ major: [0, 10] }} index={5} /></svg>);
  assert(html.includes('class="grad-range__major"') && html.includes('class="grad-range__index"') && html.includes('data-scale="graduated"'),
    "the figure form uses the same classes");
}

// the package root exports it with the shared pieces
assert(root.GraduatedRange === GraduatedRange && root.GraduatedAxis === GraduatedAxis, "exported from the package root");

console.log(`${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
