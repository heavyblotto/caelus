import SummedLine from "../motifs/SummedLine";
import { jdAt } from "../../lib/home-now";

/**
 * The home page's one dated drawing, for the instant `at` in epoch
 * milliseconds. The Next page passes the request time. The static Astro build
 * (apps/site) redraws it for the reader's clock.
 */

/** The summed line for the 60 days from `at`. */
export function HomeSummedLine({ at, label }: { at: number; label?: string }) {
  return <SummedLine jd={jdAt(at)} label={label} />;
}
