import SummedLine from "../motifs/SummedLine";
import { fmtDate, jdAt } from "../../lib/home-now";

/**
 * The home page's dated pieces, each drawn for one instant, `at`, in epoch
 * milliseconds. The Next page renders per request and passes the request
 * time. The static Astro build (apps/site) hydrates these and replaces the
 * build time with the reader's clock, so no stale date stays on the page.
 */

/** The summed line for the 60 days from `at`. */
export function HomeSummedLine({ at, label }: { at: number; label: string }) {
  return <SummedLine jd={jdAt(at)} label={label} />;
}

/** The date of `at`, as text. */
export function HomeDate({ at }: { at: number }) {
  return <>{fmtDate(at)}</>;
}
