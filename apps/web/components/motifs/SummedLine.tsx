import { summedLine } from "../../lib/summed-line";

/**
 * The summed line: periodic terms in grey and their sum in indigo. Used as a
 * page opener and a section divider, never as wallpaper. It draws itself once
 * on arrival unless the reader asks for reduced motion.
 */
export default function SummedLine({
  jd,
  days = 60,
  height = 150,
  label,
}: {
  jd: number;
  days?: number;
  height?: number;
  /** Set when the line is the subject of a caption; otherwise it is decorative. */
  label?: string;
}) {
  const { parts, sum, width } = summedLine(jd, days, 1120, height);
  return (
    <svg
      className="summed-line"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      style={{ height }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {parts.map((d, i) => (
        <path key={i} className="summed-line__part" d={d} />
      ))}
      <path className="summed-line__sum" d={sum} pathLength={1} />
    </svg>
  );
}
