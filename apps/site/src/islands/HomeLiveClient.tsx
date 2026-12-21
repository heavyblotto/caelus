/**
 * The home page's live sky, rendered only in the browser.
 *
 * On the Next deployment the server read the New York wall clock on every
 * request and passed it down, which forced the home page to be dynamic. Here
 * the page is static and the clock is read on mount instead, so the reader
 * always sees the sky for the moment they opened the page.
 */
import { useEffect, useState } from "react";
import { nycCivilNow, type NycCivil } from "@web/lib/nycNow";
import type { HomeLiveProps } from "@web/components/home/HomeLive";
import HomeLiveIsland from "@web/components/home/HomeLiveIsland";
import HomeSkyLoading from "@web/components/home/HomeSkyLoading";

export default function HomeLiveClient({ variant }: { variant?: HomeLiveProps["variant"] }) {
  const [civil, setCivil] = useState<NycCivil | null>(null);
  useEffect(() => {
    setCivil(nycCivilNow());
  }, []);
  // HomeLiveIsland holds the engine, wheel, and sky plate back until the tile
  // is near the viewport and the page is idle, as on the Next build.
  return civil ? <HomeLiveIsland civil={civil} variant={variant} /> : <HomeSkyLoading />;
}
