import WorldAlmanacIsland from "./WorldAlmanacIsland";
import { pageMetadata } from "../../../lib/seo";

export const metadata = pageMetadata({
  title: "World Almanac",
  description:
    "Explore the sky of a multi-moon world on an interactive 3D globe, with local sunrise and sunset times, eclipses, tides, and seasonal sunlight for any coordinates.",
  path: "/instruments/world-almanac",
});

export default function WorldAlmanacPage() {
  return (
    <main>
      <WorldAlmanacIsland />
    </main>
  );
}
