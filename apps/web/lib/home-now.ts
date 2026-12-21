/** Time helpers for the home page's dated pieces (components/home/HomeNow.tsx). `at` is epoch milliseconds. */

/** Julian day of `at`, to the minute. */
export function jdAt(at: number): number {
  return 2440587.5 + Math.floor(at / 60000) / 1440;
}

/** "21 December 2026", in UT. */
export function fmtDate(at: number): string {
  const d = new Date(at);
  return `${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })} ${d.getUTCFullYear()}`;
}

/** "21 December 2026, 04:05 UT". */
export function fmtStamp(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${fmtDate(at)}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UT`;
}
