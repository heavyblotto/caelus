#!/usr/bin/env node
/**
 * Real browser WebGL2 verification runner using local Google Chrome via CDP
 * over Node's built-in WebSocket (zero extra browser-driver npm dependencies).
 *
 * Serves lab/experiments/exp-planet-renderer-spike/ over localhost HTTP,
 * opens planetory-harness.html and procedural-planets-harness.html in Chrome,
 * executes terminator + eclipse + multi-body checks against the live WebGL2
 * framebuffer, captures canvas PNGs into dist/, and writes results-browser.json.
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const DIR = dirname(fileURLToPath(import.meta.url));
const DIST = join(DIR, "dist");
mkdirSync(DIST, { recursive: true });

const CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];
const chromePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!chromePath) {
  console.error("No local Chrome/Chromium binary found.");
  process.exit(1);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

function startServer() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      const rel = urlPath === "/" ? "/planetory-harness.html" : urlPath;
      const full = join(DIR, rel);
      if (!full.startsWith(DIR) || !existsSync(full)) {
        res.writeHead(404);
        res.end("Not found: " + rel);
        return;
      }
      res.writeHead(200, {
        "Content-Type": MIME[extname(full)] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(readFileSync(full));
    });
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function launchChrome(port, userDataDir) {
  const args = [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-extensions",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--use-gl=angle",
    "--use-angle=metal",
    "--window-size=640,640",
    "about:blank",
  ];
  return spawn(chromePath, args, { stdio: ["ignore", "pipe", "pipe"] });
}

async function waitForDebugger(debugPort, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Timed out waiting for Chrome DevTools endpoint");
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", (e) => reject(e));
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJson(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression: `(async () => { const __v = await (${expression}); return JSON.stringify(__v); })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result.value === undefined ? undefined : JSON.parse(res.result.value);
  }
  close() {
    this.ws.close();
  }
}

async function runHarness(cdp, url, harnessName, extraExpr) {
  cdp.events.length = 0;
  await cdp.send("Page.navigate", { url });
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    const st = await cdp.evalJson(`({ ready: !!window.__spikeReady, error: window.__spikeError || null })`);
    if (st.error) throw new Error(`${harnessName} boot error: ${st.error}`);
    if (st.ready) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const stFinal = await cdp.evalJson(`({ ready: !!window.__spikeReady, error: window.__spikeError || null })`);
  if (!stFinal.ready) throw new Error(`${harnessName} timed out waiting for __spikeReady`);

  const info = await cdp.evalJson(`({
    rendererName: window.__spike.rendererName,
    webglInfo: window.__spike.webglInfo,
    readyMs: window.__spike.readyMs,
    initialErrors: window.__spike.getErrors(),
  })`);

  const terminator = await cdp.evalJson(`window.__spike.verifyTerminator()`);
  const extra = extraExpr ? await cdp.evalJson(extraExpr) : null;
  const finalErrors = await cdp.evalJson(`window.__spike.getErrors()`);

  // Capture screenshot of canvas
  const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(DIST, `${harnessName}.png`), Buffer.from(shot.data, "base64"));

  const cdpExceptions = cdp.events
    .filter((e) => e.method === "Runtime.exceptionThrown")
    .map((e) => e.params?.exceptionDetails?.exception?.description || e.params?.exceptionDetails?.text);

  await cdp.evalJson(`(window.__spike.dispose(), true)`);

  return {
    ...info,
    terminator,
    extra,
    finalErrors,
    cdpExceptions,
  };
}

const { server, port } = await startServer();
const debugPort = 9222 + Math.floor(Math.random() * 500);
const userDataDir = join(tmpdir(), `caelus-renderer-spike-${Date.now()}`);
mkdirSync(userDataDir, { recursive: true });
const chrome = launchChrome(debugPort, userDataDir);
let chromeStderr = "";
chrome.stderr.on("data", (d) => { chromeStderr += d.toString(); });

try {
  const wsUrl = await waitForDebugger(debugPort);
  const cdp = new CdpClient(wsUrl);
  await cdp.ready;
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Console.enable");

  console.log("Running Planetory 0.2.0 in headless Chrome WebGL2...");
  const planetory = await runHarness(
    cdp,
    `http://127.0.0.1:${port}/planetory-harness.html`,
    "planetory",
    `window.__spike.verifyEclipse()`,
  );
  console.log(
    `  Planetory: ready=${planetory.readyMs.toFixed(0)}ms  maxTermErr=${planetory.terminator.maxErrorDeg.toFixed(4)} deg  visualOk=${planetory.terminator.allVisualOk}  eclipseFound=${planetory.extra.found}  eclipseCenterErr=${planetory.extra.peak?.centerAlignmentErrorDeg?.toFixed(4)} deg  pixelDrop=${(planetory.extra.peak?.pixelDropFraction * 100)?.toFixed(1)}%  errors=${planetory.finalErrors.errors.length}`,
  );

  console.log("Running Procedural Planets 0.7.0 in headless Chrome WebGL2...");
  const pp = await runHarness(
    cdp,
    `http://127.0.0.1:${port}/procedural-planets-harness.html`,
    "procedural-planets",
    `window.__spike.verifyMultiBody()`,
  );
  console.log(
    `  Procedural Planets: ready=${pp.readyMs.toFixed(0)}ms  maxTermErr=${pp.terminator.maxErrorDeg.toFixed(4)} deg  visualOk=${pp.terminator.allVisualOk}  multiBody=${pp.extra.multiBodyRendered}  errors=${pp.finalErrors.errors.length}`,
  );

  cdp.close();

  const out = {
    chromePath,
    timestamp: new Date().toISOString(),
    planetory,
    proceduralPlanets: pp,
  };
  writeFileSync(join(DIST, "results-browser.json"), JSON.stringify(out, null, 2));
  console.log("Saved dist/results-browser.json and PNG screenshots.");
} catch (err) {
  console.error("VERIFY FAILED:", err?.stack || err);
  if (chromeStderr) console.error("CHROME STDERR (last 1000 chars):", chromeStderr.slice(-1000));
  process.exitCode = 1;
} finally {
  chrome.kill("SIGKILL");
  server.close();
  setTimeout(() => {
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }, 300);
}
