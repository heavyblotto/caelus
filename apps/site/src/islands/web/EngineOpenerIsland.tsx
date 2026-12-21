/** Server-side replacement for apps/web/components/engine/EngineOpenerIsland (see plugins/web-bridge.mjs). */
import EngineOpenerIsland from "@web/components/engine/EngineOpenerIsland";
import { nested } from "../nested";

export default nested("EngineOpener", EngineOpenerIsland);
