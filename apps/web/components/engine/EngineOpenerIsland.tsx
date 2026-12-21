"use client";

import dynamic from "next/dynamic";

const EngineOpener = dynamic(() => import("./EngineOpener"), {
  ssr: false,
  loading: () => (
    <div className="engine-opener">
      <div className="sheet engine-form">
        <h2>Moment and place</h2>
        <p className="engine-form__foot">Loading the engine in your browser.</p>
      </div>
    </div>
  ),
});

/** The Ephemeris Engine page's opener, rendered only in the browser. */
export default function EngineOpenerIsland() {
  return <EngineOpener />;
}
