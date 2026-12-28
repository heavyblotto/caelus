/** Text for a world's readings. No engine import, so the stage can use it before the engine loads. */

import type { EvaluatedWorldSky } from "../../lib/astrobotany-worlds";

const J2000 = 2451545;
const part = (x: number) => ((x % 1) + 1) % 1;

/**
 * How far through its day a site is, 0 to 1 from midnight, told by its first
 * sun: half when the sun crosses highest. Null where the sun stands still, on a
 * world that keeps one face to its star.
 */
export function dayFraction(now: EvaluatedWorldSky, lat: number): number | null {
  const sun = now.suns[0];
  if (!sun || now.horizonRegime.startsWith("tidally_locked")) return null;
  const rad = Math.PI / 180;
  const [az, alt, phi] = [sun.azimuthDeg * rad, sun.altitudeApparentDeg * rad, lat * rad];
  const hourAngle = Math.atan2(
    -Math.sin(az) * Math.cos(alt),
    Math.sin(alt) * Math.cos(phi) - Math.cos(alt) * Math.cos(az) * Math.sin(phi),
  );
  return part(0.5 + hourAngle / (2 * Math.PI));
}

/** How far through its year a world is, 0 to 1. */
export const yearFraction = (jd: number, yearDays: number): number => part((jd - J2000) / yearDays);

/** A clock of 24 hours for a day of any length: 0.5 is "12:00". */
export function clockOf(fraction: number): string {
  const minutes = Math.floor(fraction * 24 * 60) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** "54° N", "Equator". */
export const latitudeOf = (lat: number): string =>
  lat === 0 ? "Equator" : `${Math.abs(lat)}° ${lat < 0 ? "S" : "N"}`;

export const words = (s: string): string => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
