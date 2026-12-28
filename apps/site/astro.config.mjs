import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import mdx from "@astrojs/mdx";
import { satteri } from "@astrojs/markdown-satteri";
import { appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import webBridge from "./plugins/web-bridge.mjs";
import { satteriRunnable } from "../web/lib/runnable-mdx.mjs";

const SITE_ROOT = fileURLToPath(new URL("./", import.meta.url));
const WEB_ROOT = fileURLToPath(new URL("../web/", import.meta.url));
const shim = (name) => fileURLToPath(new URL(`./src/shims/${name}`, import.meta.url));

/**
 * Response headers for static files, appended to the `_headers` file the
 * adapter writes.
 *
 * The Open Graph image keeps its Next URL, /opengraph-image, which has no file
 * extension, so Cloudflare cannot infer a content type for it. Declare one.
 *
 * The binary packs a page fetches on demand (scripts/build-pack-manifest.mjs)
 * are published under names that carry their content hash, so a browser may
 * keep one for good. The manifest beside them is revalidated as usual.
 */
function staticHeaders() {
  return {
    name: "caelus:static-headers",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        await appendFile(
          new URL("./_headers", dir),
          "\n/opengraph-image\n  Content-Type: image/png\n  Cache-Control: public, max-age=86400\n"
            + "\n/data/packs/cpk/*\n  Cache-Control: public, max-age=31536000, immutable\n"
            // The 3D runtime and its poster stills keep their names across builds.
            + "\n/demos/*\n  Cache-Control: public, max-age=86400, stale-while-revalidate=604800\n",
        );
      },
    },
  };
}

export default defineConfig({
  site: "https://www.ephemengine.com",
  // Every page is prerendered. Only the two API endpoints opt out
  // (`export const prerender = false`) and run in the Worker.
  output: "static",
  // Match the Next URLs: /features, never /features/.
  trailingSlash: "never",
  build: { format: "file" },
  // Shared with apps/web until cutover: gazetteer, sky plates, llms.txt, and
  // the generated search-index.json and embed/chart-widget.js.
  publicDir: "../web/public",
  // No sessions, so the adapter provisions no KV namespace.
  session: false,
  // The API endpoints are public and CORS-open, as on the Next deployment.
  security: { checkOrigin: false },
  adapter: cloudflare({
    // Pages read CHANGELOG.md, the TypeDoc markdown, and git history at build
    // time, so they prerender under Node. The Worker itself runs in workerd.
    prerenderEnvironment: "node",
    // No image optimisation is used; do not provision an Images binding.
    imageService: "passthrough",
  }),
  // The guides render as they do under @next/mdx: GitHub-flavoured Markdown,
  // heading ids, no syntax highlighter on fenced blocks (CodeBlock does its
  // own), and straight quotes left as typed.
  markdown: {
    syntaxHighlight: false,
    // satteriRunnable turns a fence flagged `run` into <CodeBlock run … />,
    // the same transform apps/web applies with its remark plugin.
    processor: satteri({ features: { smartPunctuation: false }, mdastPlugins: [satteriRunnable] }),
  },
  integrations: [react(), mdx(), staticHeaders()],
  redirects: {
    "/about": { status: 307, destination: "/how-it-was-built" },
    "/favicon.ico": { status: 307, destination: "/icon.svg" },
    // The Playground is a section of the Ephemeris Engine page.
    // No fragment in the destination, so a shared chart link (#c=...) keeps its own.
    "/playground": { status: 308, destination: "/ephemeris-engine" },
    // Worlds is the live stage of the Games page.
    "/worlds": { status: 308, destination: "/games" },
    // Methods is part of Accuracy, and Build Notes part of How it was built.
    "/methods": { status: 308, destination: "/validation" },
    "/notes": { status: 308, destination: "/how-it-was-built" },
  },
  vite: {
    plugins: [
      webBridge({
        webRoot: WEB_ROOT,
        siteRoot: SITE_ROOT,
        redirects: {
          // Client components reached from server-rendered trees: hydrated
          // through the nested-island registry (src/islands).
          "components/Cta.tsx": "src/islands/web/Cta.tsx",
          "components/CodeBlock.tsx": "src/islands/web/CodeBlock.tsx",
          "components/home/HomeLiveIsland.tsx": "src/islands/web/HomeLiveIsland.tsx",
          // Not a client component in apps/web: the home page's dated line,
          // made an island here so a static page draws it for the reader's date.
          "components/home/HomeNow.tsx": "src/islands/web/HomeNow.tsx",
          "app/instruments/sky-dating/SkyDatingIsland.tsx": "src/islands/web/SkyDatingIsland.tsx",
          "app/instruments/uncertain-time/ChartStabilityIsland.tsx": "src/islands/web/ChartStabilityIsland.tsx",
          "app/instruments/eclipses/EclipsesIsland.tsx": "src/islands/web/EclipsesIsland.tsx",
          "app/instruments/first-visibility/FirstVisibilityIsland.tsx": "src/islands/web/FirstVisibilityIsland.tsx",
          "app/instruments/field-verifier/FieldVerifierIsland.tsx": "src/islands/web/FieldVerifierIsland.tsx",
          "app/instruments/world-almanac/WorldAlmanacIsland.tsx": "src/islands/web/WorldAlmanacIsland.tsx",
          "app/worlds/GamesStage.tsx": "src/islands/web/GamesStage.tsx",
          "app/worlds/WorldInside.tsx": "src/islands/web/WorldInside.tsx",
          "app/docs/game-integration/WorldKit.tsx": "src/islands/web/WorldKit.tsx",
          "components/home/WorldsMiniIsland.tsx": "src/islands/web/WorldsMiniIsland.tsx",
          "components/engine/EngineOpenerIsland.tsx": "src/islands/web/EngineOpenerIsland.tsx",
          "app/lab/guest-stars/GuestStarsIsland.tsx": "src/islands/web/GuestStarsIsland.tsx",
          "components/blog/BlogToy.tsx": "src/islands/web/BlogToy.tsx",
          "components/blog/EssayList.tsx": "src/islands/web/EssayList.tsx",
          "components/docs/ApiFilter.tsx": "src/islands/web/ApiFilter.tsx",
          // Reads apps/web/content/api relative to process.cwd() in apps/web.
          "lib/api-docs.ts": { to: "src/lib/api-docs.ts", always: true },
        },
      }),
    ],
    resolve: {
      alias: [
        { find: /^next\/link$/, replacement: shim("next-link.tsx") },
        { find: /^next\/navigation$/, replacement: shim("next-navigation.tsx") },
        { find: /^next\/dynamic$/, replacement: shim("next-dynamic.tsx") },
        { find: /^next\/server$/, replacement: shim("next-server.ts") },
        { find: /^next\/og$/, replacement: shim("next-og.ts") },
        // The Worker must not load the Node entry of caelus-mcp (node:fs,
        // node:module); the core entry registers the same tools with no
        // node:* imports.
        { find: /^caelus-mcp$/, replacement: "caelus-mcp/core" },
        { find: /^@web\//, replacement: WEB_ROOT },
      ],
    },
    server: { fs: { allow: [fileURLToPath(new URL("../../", import.meta.url))] } },
    // The playground's corpus and data-pack chunks are megabytes by nature and
    // already load on demand; the default 500 kB warning is noise here. The
    // limit that matters is Cloudflare's 25 MiB per static asset.
    build: { chunkSizeWarningLimit: 4000 },
  },
});
