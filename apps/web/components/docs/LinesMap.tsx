import { Engine, astrocartography, julianDay } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { AstroMap } from "caelus-wheel";
import { WHEEL_LINE_COLORS, WHEEL_THEME_PLOT } from "../../lib/wheelTheme";
import PlotSizes from "./PlotSizes";

/**
 * The map in the astrocartography guide. It lives here, not in the MDX file:
 * Astro cannot pass JSX written in MDX to a React component as a prop.
 */
export default function LinesMap() {
  const lines = astrocartography(new Engine(embeddedData), julianDay(1990, 6, 10, 14, 30), [
    "sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn",
  ]);
  return (
    <PlotSizes draw={(width, height) => (
      <AstroMap lines={lines} width={width} height={height} theme={WHEEL_THEME_PLOT} colors={WHEEL_LINE_COLORS} />
    )} />
  );
}
