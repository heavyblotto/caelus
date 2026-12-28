"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

/** The section at its finished size while the engine loads. */
function HomeSkyWaiting() {
  return (
    <div className="home-sky-now home-sky-now--waiting" aria-busy="true">
      <p className="help">Loading the live sky view for New York.</p>
    </div>
  );
}

const HomeLive = dynamic(() => import("./HomeLive"), { ssr: false, loading: HomeSkyWaiting });

/**
 * The sky now is below the first screen, so its engine is fetched as the
 * section comes near. It reads the reader's own clock, never the server's.
 */
export default function HomeLiveIsland() {
  const [near, setNear] = useState(false);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!holder.current || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setNear(true);
      },
      { rootMargin: "50% 0px" },
    );
    io.observe(holder.current);
    return () => io.disconnect();
  }, []);

  return <div ref={holder}>{near ? <HomeLive /> : <HomeSkyWaiting />}</div>;
}
