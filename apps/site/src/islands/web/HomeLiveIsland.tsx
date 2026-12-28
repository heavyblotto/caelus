/** Server-side replacement for apps/web/components/home/HomeLiveIsland (see plugins/web-bridge.mjs). */
import HomeLiveIsland from "@web/components/home/HomeLiveIsland";
import { nested } from "../nested";

export default nested("HomeLive", HomeLiveIsland);
