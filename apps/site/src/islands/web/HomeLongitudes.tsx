/** Server-side replacement for apps/web/components/home/HomeLongitudes (see plugins/web-bridge.mjs). */
import HomeLongitudesClient from "../HomeLongitudesClient";
import { nested } from "../nested";

export default nested("HomeLongitudes", HomeLongitudesClient);
