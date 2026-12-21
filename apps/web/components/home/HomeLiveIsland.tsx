"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { NycCivil } from "../../lib/nycNow";
import type { HomeLiveProps } from "./HomeLive";
import HomeSkyLoading from "./HomeSkyLoading";
import { whenLoadedAndIdle } from "./worldsMiniGate";

const HomeLive = dynamic(() => import("./HomeLive"), {
  ssr: false,
  loading: HomeSkyLoading,
});

/**
 * The home page's sky stage sits well below the first screen, so its engine,
 * wheel, and sky plate are fetched only once the page is loaded and idle and
 * the tile is within half a screen of the viewport. Until then the tile at rest
 * holds its place.
 */
export default function HomeLiveIsland({
  civil,
  variant,
}: {
  civil: NycCivil;
  variant?: HomeLiveProps["variant"];
}) {
  const [near, setNear] = useState<boolean>(false);
  const holderRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = holderRef.current?.firstElementChild;
    if (near || !el) return;
    let cancelIdle: (() => void) | null = null;
    const arm = () => {
      cancelIdle ??= whenLoadedAndIdle(() => setNear(true));
    };
    if (typeof IntersectionObserver === "undefined") {
      arm();
      return () => cancelIdle?.();
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          arm();
        }
      },
      { rootMargin: "50% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelIdle?.();
    };
  }, [near]);

  return (
    <div ref={holderRef} style={{ display: "contents" }}>
      {near ? <HomeLive civil={civil} variant={variant} /> : <HomeSkyLoading />}
    </div>
  );
}
