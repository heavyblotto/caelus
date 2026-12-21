/**
 * Server-side replacement for apps/web/components/home/HomeNow (see
 * plugins/web-bridge.mjs). Each piece is prerendered with the build time and
 * hydrated, so the browser can redraw it for the current time.
 */
import { HomeDateClient, HomeSummedLineClient } from "../HomeNowClient";
import { nested } from "../nested";

export const HomeSummedLine = nested("HomeSummedLine", HomeSummedLineClient);
export const HomeDate = nested("HomeDate", HomeDateClient);
