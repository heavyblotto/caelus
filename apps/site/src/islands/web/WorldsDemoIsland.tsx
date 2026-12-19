/** Server-side replacement for apps/web/app/worlds/WorldsDemoIsland (see plugins/web-bridge.mjs). */
import WorldsDemoIsland from "@web/app/worlds/WorldsDemoIsland";
import { nested } from "../nested";

export default nested("WorldsDemo", WorldsDemoIsland);
