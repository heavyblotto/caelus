import { julianDay, sceneGeometry, type Engine } from "caelus";

/** Chamonix, France, on the afternoon of the June solstice, 2026: the scene in the stick-shadow essay. */
const SCENE = { jd: julianDay(2026, 6, 21, 15), lat: 45.9237, lonEast: 6.8694 };

export const SHADOW_START = { slopeDeg: 18, aspectDeg: 90 };

/** Lengths are in stick heights. */
export type SlopeShadow = {
  flatLength: number;
  length: number;
  horizontalLength: number;
  bearingDeg: number;
  sunAltitudeDeg: number;
  selfShadowed: boolean;
};

/** The shadow of an upright stick on ground that falls `slopeDeg` toward `aspectDeg`. */
export function shadowOnSlope(engine: Engine, slopeDeg: number, aspectDeg: number): SlopeShadow {
  const flat = sceneGeometry(engine, SCENE.jd, SCENE.lat, SCENE.lonEast);
  const sloped = sceneGeometry(engine, SCENE.jd, SCENE.lat, SCENE.lonEast, { slopeDeg, slopeAzimuthDeg: aspectDeg });
  const flatLength = flat.shadow.lengthRatio ?? 0;
  return {
    flatLength,
    length: sloped.shadow.lengthRatio ?? 0,
    horizontalLength: sloped.shadow.horizontalLengthRatio ?? flatLength,
    bearingDeg: flat.shadow.bearingDeg ?? 0,
    sunAltitudeDeg: flat.sun.altitudeApparentDeg,
    selfShadowed: sloped.shadow.selfShadowed,
  };
}
