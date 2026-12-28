import InstrumentCards from "../../components/InstrumentCards";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Instruments",
  description:
    "Interactive tools that run Caelus in your browser: compute a chart, search eclipses, date a sky, test an uncertain birth time, check a shadow, and explore an invented world.",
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
              Each instrument answers one question about the sky from a small input, runs in your
              browser, and shows the call it used.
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
