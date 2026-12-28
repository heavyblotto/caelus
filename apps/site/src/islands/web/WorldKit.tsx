/** Server-side replacement for apps/web/app/docs/game-integration/WorldKit (see plugins/web-bridge.mjs). */
import WorldKit from "@web/app/docs/game-integration/WorldKit";
import { nested } from "../nested";

export default nested("WorldKit", WorldKit);
