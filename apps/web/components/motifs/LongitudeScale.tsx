/**
 * The graduated scale, used as an axis: ecliptic longitude from 0 to 360
 * degrees with ticks at 5, 10, and 30, and one mark for each body.
 */
export default function LongitudeScale({
  marks,
  label,
  numbers = true,
}: {
  marks: Array<{ id: string; short: string; lon: number }>;
  label: string;
  numbers?: boolean;
}) {
  const X = (v: number) => 20 + (v / 360) * 540;
  let ticks = "M20 50H560";
  let fives = "";
  for (let v = 0; v <= 360; v += 5) {
    const seg = `M${X(v).toFixed(1)} 50v${v % 30 === 0 ? 22 : v % 10 === 0 ? 13 : 7}`;
    if (v % 10 === 0) ticks += seg;
    else fives += seg;
  }
  const sorted = [...marks].sort((a, b) => a.lon - b.lon);
  return (
    <svg className="lon-scale" viewBox={`0 0 580 ${numbers ? 96 : 76}`} role="img" aria-label={label}>
      {sorted.map((m, i) => {
        const y = i % 2 ? 22 : 38;
        return (
          <g key={m.id}>
            <line x1={X(m.lon)} y1={y} x2={X(m.lon)} y2={50} className="lon-scale__stem" />
            <circle cx={X(m.lon)} cy={y} r={3} className="lon-scale__dot" />
            <text x={X(m.lon)} y={y - 8} textAnchor="middle" className="lon-scale__name">
              {m.short}
            </text>
          </g>
        );
      })}
      <path d={fives} className="lon-scale__ticks lon-scale__minor" />
      <path d={ticks} className="lon-scale__ticks" />
      {numbers
        ? Array.from({ length: 13 }, (_, i) => i * 30).map((v) => (
            <text key={v} x={X(v)} y={90} textAnchor="middle" className="lon-scale__num">
              {v}°
            </text>
          ))
        : null}
    </svg>
  );
}
