/**
 * Every guide and instrument belongs to exactly one group, and every address in
 * the one list has a page. Run by scripts/test-web-libs.mjs from the repo root.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CAPABILITY_GROUPS, CHART_SECTIONS, DOCS_GROUPS, docsGroupOf, docsNeighbours } from "./capabilities";
import { INSTRUMENTS } from "./instruments";
import { LAB_EXPERIMENTS } from "./lab-experiments";
import { navOwner } from "./site";

const APP = [join(process.cwd(), "apps", "web", "app"), join(process.cwd(), "app")].find(existsSync) as string;
const hasPage = (route: string) =>
  ["page.tsx", "page.mdx"].some((f) => existsSync(join(APP, ...route.split("#")[0].split("/"), f)));

let checks = 0;
let failures = 0;
function ok(cond: boolean, msg: string) {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${msg}`);
  }
}
const times = (list: string[], x: string) => list.filter((y) => y === x).length;

const listed = DOCS_GROUPS.flatMap((g) => g.items.map((i) => i.href));
for (const dir of readdirSync(join(APP, "docs"), { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  ok(times(listed, `/docs/${dir.name}`) === 1, `/docs/${dir.name} is in exactly one group`);
}
for (const href of listed) {
  ok(hasPage(href), `${href} has a page`);
  ok(times(listed, href) === 1, `${href} is listed once`);
}

const grouped = CAPABILITY_GROUPS.flatMap((g) => g.instruments);
for (const { href } of INSTRUMENTS) ok(times(grouped, href) === 1, `${href} is in exactly one group`);
ok(grouped.length === INSTRUMENTS.length, "no group names an unknown instrument");

for (const g of CAPABILITY_GROUPS) {
  for (const t of g.tools) ok(hasPage(t.href), `${g.title}: ${t.href} has a page`);
  for (const c of g.capabilities) {
    ok(listed.includes(c.guide), `${c.title}: ${c.guide} is a listed guide`);
    ok(!c.instrument || g.instruments.includes(c.instrument), `${c.title}: its instrument is in ${g.title}`);
  }
}
const chartTitles = CAPABILITY_GROUPS.find((g) => g.id === "charts")!.capabilities.map((c) => c.title);
const slug = (heading: string) => heading.trim().toLowerCase().replace(/[^\w\- ]+/g, "").replace(/\s+/g, "-");
for (const [title, href] of Object.entries(CHART_SECTIONS)) {
  const [route, id] = href.split("#");
  ok(chartTitles.includes(title), `${title} is a chart feature`);
  // API pages are generated into content/api, one Markdown file for each symbol; a fresh clone has none yet.
  if (route.startsWith("/docs/api/") && !existsSync(join(APP, "..", "content", "api"))) continue;
  const file = route.startsWith("/docs/api/")
    ? join(APP, "..", "content", "api", `${route.slice("/docs/api/".length)}.md`)
    : join(APP, ...route.split("/"), "page.mdx");
  ok(existsSync(file), `${title}: ${route} has a page`);
  const headings = existsSync(file) ? readFileSync(file, "utf8").match(/^#{2,4} .+$/gm) ?? [] : [];
  ok(headings.some((h) => slug(h.replace(/^#+ /, "")) === id), `${title}: ${href} has that section`);
}
for (const e of LAB_EXPERIMENTS) ok(hasPage(`/lab/${e.slug}`), `/lab/${e.slug} has a page`);

ok(docsGroupOf("/docs/api/Class.Engine")?.id === "start", "an API symbol belongs with the API reference");
ok(docsGroupOf("/lab/chronosense")?.id === "evidence", "an experiment belongs with Lab");
ok(docsNeighbours("/docs").previous === undefined, "the first page has nothing before it");
ok(navOwner("/") === "/" && navOwner("/games") === "/games", "a page owns itself");
ok(navOwner("/instruments/eclipses") === "/ephemeris-engine", "instruments belong to Ephemeris Engine");
ok(navOwner("/validation") === "/docs" && navOwner("/lab/guest-stars") === "/docs", "evidence belongs to Docs");
ok(navOwner("/privacy") === undefined, "a page outside every section marks nothing");

console.log(`capabilities: ${checks} checks, ${failures} failures`);
if (failures) process.exit(1);
