/** Server-side replacement for apps/web/app/worlds/WorldInside (see plugins/web-bridge.mjs). */
import WorldInside from "@web/app/worlds/WorldInside";
import { nested } from "../nested";

export default nested("WorldInside", WorldInside);
