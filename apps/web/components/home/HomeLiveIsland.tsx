"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { NycCivil } from "../../lib/nycNow";
import type { HomeLiveProps } from "./HomeLive";
import HomeSkyLoading from "./HomeSkyLoading";

const HomeLive = dynamic(() => import("./HomeLive"), {
  ssr: false,
  loading: HomeSkyLoading,
});

/**
 * The home page's sky stage sits below the first screen, so its engine, wheel,
 * and sky plate are fetched as soon as the tile approaches the viewport (with
 * a short fallback timer so it never stays stuck in headless or slow browsers).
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
    if (near) return;
    const el = holderRef.current;
    const fallback = window.setTimeout(() => setNear(true), 1500);
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return () => window.clearTimeout(fallback);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          window.clearTimeout(fallback);
          setNear(true);
        }
      },
      { rootMargin: "50% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(fallback);
    };
  }, [near]);

  return (
    <div ref={holderRef} style={{ minWidth: 0 }}>
      {near ? <HomeLive civil={civil} variant={variant} /> : <HomeSkyLoading />}
    </div>
  );
}
