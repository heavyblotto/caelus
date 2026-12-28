import WorldAlmanacIsland from "./WorldAlmanacIsland";
import { pageMetadata } from "../../../lib/seo";

export const metadata = pageMetadata({
  title: "World Almanac",
  description:
    "See the sky of a world with several moons: a 3D globe with sunrise and sunset times, eclipses, tides, and the seasons of the place you choose.",
  path: "/instruments/world-almanac",
});

export default function WorldAlmanacPage() {
  return (
    <main>
      <WorldAlmanacIsland />
    </main>
  );
}
