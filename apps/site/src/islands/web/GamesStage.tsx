/** Server-side replacement for apps/web/app/worlds/GamesStage (see plugins/web-bridge.mjs). */
import GamesStage from "@web/app/worlds/GamesStage";
import { nested } from "../nested";

export default nested("GamesStage", GamesStage);
