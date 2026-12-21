/**
 * The home page's dated pieces, kept current in a static build.
 *
 * The Next page renders per request, so its Fig. 1, the date in that caption,
 * and the longitude scale always show the request time. Here the page is
 * built once: each piece is prerendered with the build time, then redrawn for
 * the reader's clock when it hydrates.
 */
import { useEffect, useState } from "react";
import { HomeDate, HomeSummedLine } from "@web/components/home/HomeNow";

export function useNow(at: number): number {
  const [now, setNow] = useState(at);
  useEffect(() => {
    setNow(Date.now());
  }, []);
  return now;
}

export function HomeSummedLineClient({ at, label }: { at: number; label: string }) {
  return <HomeSummedLine at={useNow(at)} label={label} />;
}

export function HomeDateClient({ at }: { at: number }) {
  return <HomeDate at={useNow(at)} />;
}
