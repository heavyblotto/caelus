import InstrumentCards from "../../components/InstrumentCards";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Instruments",
  description:
    "Interactive astronomy tools that run Caelus directly in your browser: build charts, search eclipses, date planetary alignments, test uncertain birth times, verify shadows, and explore multi-moon worlds.",
  path: "/instruments",
});

export default function InstrumentsPage() {
  return (
    <main>
      <div className="landing">
        {/* The gallery is the figure: every card is a finished picture of a result. */}
        <header className="page-opener page-opener--wide">
          <h1>Instruments</h1>
          <div className="page-opener__lead">
            <p>
              Interactive tools for exploring what Caelus can calculate. Each one runs locally in your
              browser and includes the exact TypeScript, Python, and MCP code behind the result.
            </p>
          </div>
          <div className="page-opener__figure" data-figure="">
            <InstrumentCards demos headingLevel={2} />
          </div>
        </header>
      </div>
    </main>
  );
}
