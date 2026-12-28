"use client";

import { useEffect, useMemo, useState } from "react";
import { Engine, julianDay, pheno, twilightStage } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { deriveScene } from "caelus-widgets/derivation";
import GraduatedRange from "../motifs/GraduatedRange";
import { WHEEL_THEME } from "../../lib/wheelTheme";
import { pickPlate } from "./skyPlates";
import { scenicAim } from "./scenicAim";
import HomeSkyStage from "./HomeSkyStage";
import SkyPanorama, { SEEN, nameOf } from "./SkyPanorama";

const CITIES = [
  { id: "new-york", label: "New York", lat: 40.7128, lon: -74.006, zone: "America/New_York" },
  { id: "london", label: "London", lat: 51.5074, lon: -0.1278, zone: "Europe/London" },
  { id: "tokyo", label: "Tokyo", lat: 35.6762, lon: 139.6503, zone: "Asia/Tokyo" },
  { id: "san-francisco", label: "San Francisco", lat: 37.7749, lon: -122.4194, zone: "America/Los_Angeles" },
  { id: "reykjavik", label: "Reykjavik", lat: 64.1466, lon: -21.9426, zone: "Atlantic/Reykjavik" },
  { id: "sydney", label: "Sydney", lat: -33.8688, lon: 151.2093, zone: "Australia/Sydney" },
];

const LIGHT: Record<string, string> = {
  day: "It's daylight",
  civil: "It's early twilight",
  nautical: "It's twilight",
  astronomical: "It's late twilight",
  night: "It's night",
};

const list = (items: string[]) =>
  items.length < 2
    ? items.join("")
    : items.length === 2
      ? `${items[0]} and ${items[1]}`
      : `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
const theName = (id: string) => (id === "sun" || id === "moon" ? `the ${nameOf(id)}` : nameOf(id));

/** The sky over a city, now or up to half a day either way, and the same sky folded into a chart wheel. */
export default function HomeLive() {
  const [opened] = useState(() => Date.now());
  const [cityId, setCityId] = useState(CITIES[0].id);
  const [minutes, setMinutes] = useState(0);
  const [folding, setFolding] = useState(false);
  const [t, setT] = useState(0);
  const engine = useMemo(() => new Engine(embeddedData), []);
  const city = CITIES.find((c) => c.id === cityId) ?? CITIES[0];

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("city");
    if (CITIES.some((c) => c.id === asked)) setCityId(asked!);
  }, []);
  const choose = (id: string) => {
    setCityId(id);
    const url = new URL(window.location.href);
    if (id === CITIES[0].id) url.searchParams.delete("city");
    else url.searchParams.set("city", id);
    window.history.replaceState(null, "", url);
  };

  const at = useMemo(() => new Date(opened + minutes * 60000), [opened, minutes]);
  const { scene, moonLit } = useMemo(() => {
    const [y, mo, d, h, mi] = [
      at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate(), at.getUTCHours(), at.getUTCMinutes(),
    ];
    return {
      scene: deriveScene(engine, {
        instant: { y, mo, d, h, mi, s: 0 },
        place: { latDeg: city.lat, lonEastDeg: city.lon, label: city.label },
        houseSystem: "placidus",
      }),
      moonLit: pheno(engine, "moon", julianDay(y, mo, d, h, mi, 0)).phase,
    };
  }, [engine, at, city]);

  const height = (id: string) => scene.bodies.find((b) => b.id === id)?.altDeg ?? -90;
  const up = SEEN.filter((id) => height(id) > 0);
  const down = SEEN.filter((id) => height(id) <= 0);
  const stamp = new Intl.DateTimeFormat("en-GB", {
    timeZone: city.zone, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
  }).format(at).replace(" at ", ", ");
  const aim = useMemo(() => scenicAim(scene), [scene]);
  const plate = city.id === "new-york" ? pickPlate(height("sun"), height("moon"), moonLit, aim.az) : undefined;

  const above = up.length
    ? `with ${list(up.map(theName))} above the horizon`
    : "with all seven tracked bodies below the horizon";
  const below =
    up.length && down.length
      ? ` ${list(down.map(theName)).replace(/^t/, "T")} ${down.length > 1 ? "are" : "is"} below the horizon.`
      : "";
  const answer = `${LIGHT[twilightStage(height("sun"))]} in ${city.label}, ${above}.${below} The Moon is ${Math.round(moonLit * 100)}% lit.`;

  return (
    <div className="home-sky-now">
      <div className="home-sky-now__controls">
        <div className="chips chips--scroll" role="group" aria-label="City">
          {CITIES.map((c) => (
            <button key={c.id} type="button" className="chip" aria-pressed={c.id === city.id} onClick={() => choose(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <SkyPanorama scene={scene} engine={engine} moonLit={moonLit} label={answer} />
      <div className="home-sky-now__under">
        <p className="home-sky-now__answer" aria-live="polite">{answer}</p>
        <div className="field home-sky-now__time">
          <label htmlFor="sky-now-time">Local time: {stamp}</label>
          <GraduatedRange
            id="sky-now-time"
            moment
            divisions={24}
            major={6}
            labels={["−12h", "−6h", "Now", "+6h", "+12h"]}
            min={-720}
            max={720}
            step={10}
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
          />
        </div>
      </div>
      <ul className="key">
        <li>
          <svg width="28" height="8" aria-hidden="true"><path className="sky-panorama__sunpath" d="M0 4H28" /></svg>
          Sun&rsquo;s path across the day
        </li>
        <li>
          <svg width="28" height="8" aria-hidden="true"><path className="sky-panorama__ecliptic" d="M0 4H28" /></svg>
          The ecliptic (the plane the planets travel along)
        </li>
      </ul>
      <details className="home-fold" onToggle={(e) => setFolding(e.currentTarget.open)}>
        <summary>See how this sky maps onto a chart wheel</summary>
        {folding ? (
          <HomeSkyStage scene={scene} openingAim={aim} plate={plate} t={t} onScrub={setT} theme={WHEEL_THEME} />
        ) : null}
      </details>
    </div>
  );
}
