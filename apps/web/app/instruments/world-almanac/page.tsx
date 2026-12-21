import WorldAlmanacIsland from "./WorldAlmanacIsland";
import PageClose from "../../../components/PageClose";
import { pageMetadata } from "../../../lib/seo";

export const metadata = pageMetadata({
  title: "World Almanac",
  description:
    "Explore synthetic multi-moon worlds with a synced 3D Planetory globe, per-day sunrise and sunset tables, solar eclipse windows, equilibrium tide curves, and annual sky climate metrics.",
  path: "/instruments/world-almanac",
});

export default function WorldAlmanacPage() {
  return (
    <main>
      <WorldAlmanacIsland />
      <div className="bench">
        <PageClose
          title="Compute world almanacs and tides in your own code"
          secondaryHref="/docs/synthetic"
          secondaryLabel="Synthetic worlds guide"
        />
      </div>
    </main>
  );
}
