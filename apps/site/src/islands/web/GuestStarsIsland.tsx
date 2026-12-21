/** Server-side replacement for apps/web/app/lab/guest-stars/GuestStarsIsland (see plugins/web-bridge.mjs). */
import GuestStarsIsland from "@web/app/lab/guest-stars/GuestStarsIsland";
import { nested } from "../nested";

export default nested("GuestStars", GuestStarsIsland);
