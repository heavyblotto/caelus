import { installPlanetSurfaceWorker } from "planetory/worker";

// Self-spawning nested helper factory for esbuild-bundled worker.
installPlanetSurfaceWorker(() => new Worker(import.meta.url, { type: "module" }));
