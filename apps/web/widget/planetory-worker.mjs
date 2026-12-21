import { installPlanetSurfaceWorker } from "planetory/worker";

// Self-spawning nested helper factory for the esbuild-bundled surface worker.
installPlanetSurfaceWorker(() => new Worker(import.meta.url, { type: "module" }));
