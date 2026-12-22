import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";

let cached: Promise<Engine> | null = null;

/**
 * Memoized browser singleton for the embedded Caelus engine.
 *
 * `caelus/data-embedded` is ~162 KB gzipped, so sharing one promise guarantees
 * a blog post with multiple interactive toys downloads and constructs the
 * engine once instead of once per figure.
 */
export function getSharedEngine(): Promise<Engine> {
  if (!cached) {
    cached = Promise.resolve().then(() => new Engine(embeddedData));
  }
  return cached;
}

/** Reset hook for unit tests only. */
export function resetSharedEngineForTests(): void {
  cached = null;
}
