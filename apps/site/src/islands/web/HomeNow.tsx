/** Server-side replacement for apps/web/components/home/HomeNow (see plugins/web-bridge.mjs). */
import { HomeSummedLineClient } from "../HomeNowClient";
import { nested } from "../nested";

export const HomeSummedLine = nested("HomeSummedLine", HomeSummedLineClient);
