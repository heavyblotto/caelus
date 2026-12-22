/** Server-side replacement for apps/web/components/blog/BlogToy (see plugins/web-bridge.mjs). */
import BlogToy from "@web/components/blog/BlogToy";
import { nested } from "../nested";

export default nested("BlogToy", BlogToy);
