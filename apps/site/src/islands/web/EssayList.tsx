/** Server-side replacement for apps/web/components/blog/EssayList (see plugins/web-bridge.mjs). */
import EssayList from "@web/components/blog/EssayList";
import { nested } from "../nested";

export default nested("EssayList", EssayList);
