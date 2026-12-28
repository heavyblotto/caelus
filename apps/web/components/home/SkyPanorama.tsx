"use client";

import { useEffect, useRef, useState } from "react";
import { azAlt, julianDay, twilightStage, type Engine } from "caelus";
import type { DerivationScene } from "caelus-widgets/derivation";

type Point = [az: number, alt: number];
type Box = { x: number; y: number; w: number; h: number };

export const SEEN = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn"] as const;
export const nameOf = (id: string) => id.replace(/^./, (c) => c.toUpperCase());

const FONT = 15;
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The lit part of the Moon as a path, the bright limb toward the Sun. */
function litMoon(r: number, lit: number, sunOnRight: boolean): string {
  const k = r * (1 - 2 * lit);
  const s = sunOnRight ? 1 : -1;
  const sweep = (right: boolean) => (right ? 1 : 0);
  return `M0 ${-r}A${r} ${r} 0 0 ${sweep(s > 0)} 0 ${r}A${Math.abs(k).toFixed(2)} ${r} 0 0 ${sweep(k > 0 ? s < 0 : s > 0)} 0 ${-r}Z`;
}

/**
 * The whole sky above the horizon, unrolled: direction across, height up. The
 * middle of the picture is where the planets cross highest, south from the
 * northern half of the Earth. Drawn at the size of its box, so the names stay
 * the size of the text around them.
 */
export default function SkyPanorama({
  scene,
  engine,
  moonLit,
  label,
}: {
  scene: DerivationScene;
  engine: Engine;
  moonLit: number;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const { latDeg: lat, lonEastDeg: lon } = scene.params.place;
  const { y, mo, d, h, mi } = scene.params.instant;
  const phone = width < 600;
  const height = phone ? 300 : width < 900 ? 360 : 440;
  const ground = 40;
  const horizon = height - ground;
  const middle = lat >= 0 ? 180 : 0;
  // Degrees from the middle of the picture, -180 to 180.
  const across = (az: number) => ((az - middle + 540) % 360) - 180;
  const px = ([az, alt]: Point): [number, number] => [
    width / 2 + (across(az) / 360) * width,
    horizon - (alt / 90) * (horizon - 16),
  ];
  const jd = julianDay(y, mo, d, h, mi, 0);
  const hor = (l: number, b: number, at = jd): Point => {
    const [az, alt] = azAlt(engine.data, l, b, at, lat, lon);
    return [az, alt];
  };

  /** Join points into a path, lifting the pen below the horizon and where the picture wraps round. */
  const path = (points: Point[]) => {
    let out = "";
    let last: [number, number] | null = null;
    for (const p of points) {
      const [x, yy] = px(p);
      if (p[1] < -2) {
        last = null;
        continue;
      }
      out += `${last && Math.abs(x - last[0]) < width / 3 ? "L" : "M"}${x.toFixed(1)} ${yy.toFixed(1)}`;
      last = [x, yy];
    }
    return out;
  };

  const ecliptic = path(Array.from({ length: 181 }, (_, i) => hor(i * 2, 0)));
  const start = julianDay(y, mo, d, h, mi, 0) - 0.5;
  const sunPath = path(
    Array.from({ length: 97 }, (_, i) => {
      const at = start + i / 96;
      const s = engine.position("sun", at);
      return hor(s.lon, s.lat, at);
    }),
  );
  const figures = scene.figures.map((f) => f.segs.map((seg) => path(seg.map(([l, b]) => hor(l, b)))).join("")).join("");
  const stars = scene.figures.flatMap((f) => f.segs.flat().map(([l, b]) => hor(l, b))).filter((p) => p[1] > 0);

  const bodies = SEEN.flatMap((id) => {
    const b = scene.bodies.find((x) => x.id === id);
    return b && b.altDeg > 0 ? [{ id, at: px([b.azDeg, b.altDeg]) }] : [];
  });
  const sun = scene.bodies.find((b) => b.id === "sun");
  const moon = scene.bodies.find((b) => b.id === "moon");
  // The lit side faces the Sun along the ecliptic. East is at the left of a picture that faces south.
  const sunIsEast = ((sun?.lon ?? 0) - (moon?.lon ?? 0) + 360) % 360 < 180;
  const sunOnRight = lat >= 0 ? !sunIsEast : sunIsEast;
  const stage = twilightStage(sun?.altDeg ?? 0);
  const sky = stage === "day" ? "day" : stage === "night" || stage === "astronomical" ? "night" : "dusk";
  const radius = (id: string) => (id === "sun" || id === "moon" ? 13 : 5);

  // Put each name beside its body, on the first side that is free.
  const taken: Box[] = bodies.map(({ id, at: [x, yy] }) => {
    const r = radius(id) + 2;
    return { x: x - r, y: yy - r, w: 2 * r, h: 2 * r };
  });
  const names = bodies.map(({ id, at: [x, yy] }) => {
    const w = nameOf(id).length * FONT * 0.56 + 4;
    const r = radius(id) + 7;
    const h = 16;
    const sides: Box[] = [
      { x: x + r, y: yy - 8, w, h },
      { x: x - r - w, y: yy - 8, w, h },
      { x: x - w / 2, y: yy - r - h, w, h },
      { x: x - w / 2, y: yy + r, w, h },
      ...[-8, 8, -16, 16, -24, 24, -34, 34].flatMap((dy) => [
        { x: x + r, y: yy - 8 + dy, w, h },
        { x: x - r - w, y: yy - 8 + dy, w, h },
      ]),
    ];
    const inside = (b: Box) => b.x > 2 && b.x + b.w < width - 2 && b.y > 2 && b.y + b.h < horizon;
    const spot =
      sides.find((b) => inside(b) && !taken.some((t) => overlaps(b, t))) ?? sides.find(inside) ?? sides[0];
    taken.push(spot);
    return { id, x: spot.x + 2, y: spot.y + 13 };
  });

  // Constellation names fill in only where nothing else is.
  const groups = phone
    ? []
    : scene.figureLabels.flatMap((f) => {
        const p = hor(f.lon, f.lat);
        if (p[1] < 6 || p[1] > 74) return [];
        const [x, yy] = px(p);
        const w = f.name.length * 7;
        const b = { x: x - w / 2 - 12, y: yy - 16, w: w + 24, h: 32 };
        if (b.x < 4 || b.x + b.w > width - 4 || taken.some((t) => overlaps(b, t))) return [];
        taken.push(b);
        return [{ name: f.name, x, y: yy + 4 }];
      });

  const compass: Array<[number, string]> = phone
    ? [[0, "N"], [90, "E"], [180, "S"], [270, "W"]]
    : [[0, "North"], [45, "Northeast"], [90, "East"], [135, "Southeast"], [180, "South"], [225, "Southwest"], [270, "West"], [315, "Northwest"]];

  return (
    <div ref={box} className="sky-panorama" data-sky={sky} style={{ height }}>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label}>
        {[30, 60].map((alt) => {
          const yy = px([0, alt])[1];
          return (
            <g key={alt}>
              <path className="sky-panorama__grid" d={`M0 ${yy.toFixed(1)}H${width}`} />
              <text className="sky-panorama__small" x={8} y={yy - 6}>{`${alt}°`}</text>
            </g>
          );
        })}
        <path className="sky-panorama__figure" d={figures} />
        <g className="sky-panorama__stars">
          {stars.map((p, i) => {
            const [x, yy] = px(p);
            return <circle key={i} cx={x.toFixed(1)} cy={yy.toFixed(1)} r={1.3} />;
          })}
        </g>
        {groups.map((g) => (
          <text key={g.name} className="sky-panorama__small sky-panorama__group" x={g.x} y={g.y} textAnchor="middle">
            {g.name}
          </text>
        ))}
        <path className="sky-panorama__ecliptic" d={ecliptic} />
        <path className="sky-panorama__sunpath" d={sunPath} />
        {bodies.map(({ id, at: [x, yy] }) => (
          <g key={id} transform={`translate(${x.toFixed(1)} ${yy.toFixed(1)})`}>
            {id === "moon" ? (
              <>
                <circle className="sky-panorama__moon-dark" r={13} />
                <path
                  className="sky-panorama__moon"
                  d={litMoon(13, moonLit, sunOnRight)}
                />
              </>
            ) : (
              <circle className={id === "sun" ? "sky-panorama__sun" : "sky-panorama__planet"} r={radius(id)} />
            )}
          </g>
        ))}
        {names.map((n) => (
          <text key={n.id} className="sky-panorama__name" x={n.x} y={n.y} fontSize={FONT}>
            {nameOf(n.id)}
          </text>
        ))}
        <rect className="sky-panorama__ground" x={0} y={horizon} width={width} height={ground} />
        {compass.map(([az, text]) => {
          const x = px([az, 0])[0];
          const edge = x < 30 ? "start" : x > width - 30 ? "end" : "middle";
          return (
            <text
              key={az}
              className="sky-panorama__compass"
              x={edge === "start" ? 8 : edge === "end" ? width - 8 : x}
              y={horizon + 25}
              textAnchor={edge}
            >
              {text}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
