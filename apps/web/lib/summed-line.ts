/**
 * The summed line: a few periodic terms and their sum, the site's one
 * ornament (apps/web/DESIGN.md). The terms are real. They are the four largest
 * periodic terms of the Moon's ecliptic longitude (Meeus, Astronomical
 * Algorithms, ch. 47), evaluated from the mean elongation D and the Moon's
 * mean anomaly M' over a span of days.
 */
const RAD = Math.PI / 180;

/** Amplitude in degrees, then the multiples of D and M' in the argument. */
const TERMS: ReadonlyArray<readonly [number, number, number]> = [
  [6.288774, 0, 1],
  [1.274027, 2, -1],
  [0.658314, 2, 0],
  [0.213618, 0, 2],
];

export type SummedLine = {
  /** One SVG path per term. */
  parts: string[];
  /** The sum of the terms. */
  sum: string;
  width: number;
  height: number;
};

/**
 * Paths for `days` days starting at Julian day `jd0`, in a `width` by
 * `height` box. The vertical scale fits the largest possible sum.
 */
export function summedLine(jd0: number, days = 60, width = 1120, height = 150, step = 3): SummedLine {
  const mid = height / 2;
  const peak = TERMS.reduce((a, t) => a + t[0], 0);
  const k = (mid - 6) / peak;
  const args = (x: number) => {
    const jd = jd0 + (x / width) * days;
    const T = (jd - 2451545.0) / 36525;
    const D = (297.8501921 + 445267.1114034 * T) * RAD;
    const Mp = (134.9633964 + 477198.8675055 * T) * RAD;
    return [D, Mp] as const;
  };
  const line = (f: (D: number, Mp: number) => number) => {
    let d = "";
    for (let x = 0; x <= width; x += step) {
      const [D, Mp] = args(x);
      d += `${x ? "L" : "M"}${x} ${(mid - k * f(D, Mp)).toFixed(1)}`;
    }
    return d;
  };
  return {
    parts: TERMS.map(([a, nd, nm]) => line((D, Mp) => a * Math.sin(nd * D + nm * Mp))),
    sum: line((D, Mp) => TERMS.reduce((s, [a, nd, nm]) => s + a * Math.sin(nd * D + nm * Mp), 0)),
    width,
    height,
  };
}

/** A rosette (guilloché): `rings` closed curves of `lobes` lobes in a 200 by 200 box. */
export function rosettePath(lobes: number, rings = 12): string {
  let d = "";
  for (let j = 0; j < rings; j++) {
    const R = 88 - j * (48 / rings);
    const steps = Math.max(120, lobes * 6);
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const r = R + 8 * Math.sin(lobes * t + j * 0.26);
      d += `${i ? "L" : "M"}${(100 + r * Math.cos(t)).toFixed(1)} ${(100 + r * Math.sin(t)).toFixed(1)}`;
    }
    d += "Z";
  }
  return d;
}
