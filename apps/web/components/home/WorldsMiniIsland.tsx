"use client";

import dynamic from "next/dynamic";

const WorldsMini = dynamic(() => import("./WorldsMini"), {
  ssr: false,
  loading: () => (
    <section className="tile tile--live worlds-mini" aria-label="A live alien world driven by Caelus">
      <div className="tile__h">
        <b>WORLD</b>
        <span>Alien world, driven by Caelus</span>
        <i>Loading</i>
      </div>
      <div className="worlds-stage-wrap worlds-stage-wrap--mini" />
    </section>
  ),
});

/** The home page's compact /worlds stage, rendered only in the browser. */
export default function WorldsMiniIsland() {
  return <WorldsMini />;
}
