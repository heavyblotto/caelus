import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import ApiMarkdown from "../../components/ApiMarkdown";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Changelog",
  description: "Release history for caelus, caelus-mcp, caelus-birth, and caelus-wheel, which share a synchronized version number.",
  path: "/changelog",
});

type Release = { version: string; title: string; date?: string; body: string };

/** CHANGELOG.md as releases: `## v1.2.3 - Title`, then a date in italics, then the notes. */
function loadReleases(): Release[] {
  const path = join(process.cwd(), "..", "..", "CHANGELOG.md");
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const end = block.indexOf("\n");
      const heading = block.slice(0, end).trim();
      const [version, ...title] = heading.split(/ [-\u2013\u2014] /);
      const date = block.slice(end).match(/^\s*\*(\d{4}-\d{2}-\d{2})\*\s*$/m);
      return {
        version,
        title: title.join(" - "),
        date: date?.[1],
        body: date ? block.slice(end).replace(date[0], "") : block.slice(end),
      };
    });
}

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function Changelog() {
  const releases = loadReleases();
  return (
    <>
      <h1>Changelog</h1>
      <p>
        <code>caelus</code>, <code>caelus-mcp</code>, <code>caelus-birth</code>, and <code>caelus-wheel</code> share the
        same version number, while <code>caelus-delineations-pd</code> is versioned separately. Measurements in each
        release note reflect the build at that time; see <Link href="/validation">Accuracy</Link> for current figures.
      </p>
      {releases.length === 0 ? <p>Could not find CHANGELOG.md.</p> : null}
      {releases.map((r, i) => (
        <details key={r.version + i} className="release" open={i === 0}>
          <summary>
            <h2 id={r.version.toLowerCase().replace(/[^a-z0-9]+/g, "-")} data-toc={r.version}>
              <span>{r.version}</span> {r.title}
            </h2>
            {r.date ? <time dateTime={r.date}>{formatDate(r.date)}</time> : null}
          </summary>
          <ApiMarkdown content={r.body} anchors={false} />
        </details>
      ))}
    </>
  );
}
