/** Room one two-letter name takes along the scale. */
const NAME_WIDTH = 24;
const ROW = 22;

/**
 * The graduated scale, used as an axis: ecliptic longitude from 0 to 360
 * degrees with ticks at 5, 10, and 30, and one mark for each body. Draw it at
 * its real width, so the names keep their size; bodies that stand close
 * together climb to a higher row.
 */
export default function LongitudeScale({
  marks,
  label,
  width = 580,
}: {
  marks: Array<{ id: string; short: string; lon: number }>;
  label: string;
  width?: number;
}) {
  const X = (v: number) => 16 + (v / 360) * (width - 32);
  const ends: number[] = [];
  const placed = [...marks].sort((a, b) => a.lon - b.lon).map((m) => {
    const x = X(m.lon);
    let row = 0;
    while (row < ends.length && ends[row] > x - NAME_WIDTH) row++;
    ends[row] = x;
    return { ...m, x, row };
  });
  const base = 34 + Math.max(0, ends.length - 1) * ROW;
  let ticks = `M${X(0)} ${base}H${X(360)}`;
  let fives = "";
  for (let v = 0; v <= 360; v += 5) {
    const seg = `M${X(v).toFixed(1)} ${base}v${v % 30 === 0 ? 20 : v % 10 === 0 ? 12 : 6}`;
    if (v % 10 === 0) ticks += seg;
    else fives += seg;
  }
  const step = width < 500 ? 90 : 30;
  return (
    <svg className="lon-scale" viewBox={`0 0 ${width} ${base + 40}`} role="img" aria-label={label}>
      {placed.map((m) => (
        <line key={m.id} x1={m.x} y1={base - 12 - m.row * ROW} x2={m.x} y2={base} className="lon-scale__stem" />
      ))}
      {placed.map((m) => {
        const y = base - 12 - m.row * ROW;
        return (
          <g key={m.id}>
            <circle cx={m.x} cy={y} r={3} className="lon-scale__dot" />
            <text x={m.x} y={y - 7} textAnchor="middle" className="lon-scale__name">
              {m.short}
            </text>
          </g>
        );
      })}
      {width < 500 ? null : <path d={fives} className="lon-scale__ticks" />}
      <path d={ticks} className="lon-scale__ticks" />
      {Array.from({ length: 360 / step + 1 }, (_, i) => i * step).map((v) => (
        <text key={v} x={X(v)} y={base + 36} textAnchor="middle" className="lon-scale__num">
          {v}°
        </text>
      ))}
    </svg>
  );
}
