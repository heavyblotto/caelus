/**
 * The delta-T error told on How it was built: the polynomials Caelus used to
 * extrapolate, beside the deltaT() it ships now.
 *
 * Old curve: F. Espenak and J. Meeus, "Polynomial Expressions for Delta T",
 * NASA/TP-2006-214141, https://eclipse.gsfc.nasa.gov/SEcat5/deltatpoly.html,
 * the expressions for 1986 to 2005, 2005 to 2050, and 2050 to 2150.
 */
import { deltaT, julianDay } from "caelus";

export const ESPENAK_MEEUS_URL = "https://eclipse.gsfc.nasa.gov/SEcat5/deltatpoly.html";

/** Delta T in seconds from the 2006 polynomials, for a decimal year from 1986 to 2150. */
export function espenakMeeus2006(year: number): number {
  if (year < 1986 || year > 2150) throw new RangeError(`espenakMeeus2006 covers 1986 to 2150, not ${year}`);
  const t = year - 2000;
  if (year < 2005) {
    return (
      63.86 + 0.3345 * t - 0.060374 * t ** 2 + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5
    );
  }
  if (year < 2050) return 62.92 + 0.32217 * t + 0.005589 * t ** 2;
  return -20 + 32 * ((year - 1820) / 100) ** 2 - 0.5628 * (2150 - year);
}

/** Delta T in seconds from the shipped engine, on 1 January of a year. */
export const caelusDeltaT = (year: number): number => deltaT(julianDay(year, 1, 1));
