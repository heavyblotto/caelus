/** Server-side replacement for apps/web/app/instruments/world-almanac/WorldAlmanacIsland (see plugins/web-bridge.mjs). */
import WorldAlmanacIsland from "@web/app/instruments/world-almanac/WorldAlmanacIsland";
import { nested } from "../nested";

export default nested("WorldAlmanac", WorldAlmanacIsland);
