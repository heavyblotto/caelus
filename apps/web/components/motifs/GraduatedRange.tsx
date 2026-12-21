import type { InputHTMLAttributes, Ref } from "react";

/**
 * The graduated scale as a range control: printed ticks with a vermilion index
 * over a native slider, which keeps keyboard and touch input. `divisions` is
 * the number of minor steps across the range; every `major` of them is a long
 * tick. On a phone the minor ticks are dropped (apps/web/DESIGN.md).
 */
export default function GraduatedRange({
  divisions = 24,
  major = 6,
  labels,
  className,
  inputRef,
  ...input
}: {
  divisions?: number;
  major?: number;
  /** Text under the long ticks, first to last. */
  labels?: string[];
  inputRef?: Ref<HTMLInputElement>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const min = Number(input.min ?? 0);
  const max = Number(input.max ?? 100);
  const value = Number(input.value ?? min);
  const frac = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const X = (f: number) => 10 + f * 560;
  let minor = "";
  let long = "M10 6H570";
  for (let i = 0; i <= divisions; i++) {
    const seg = `M${X(i / divisions).toFixed(1)} 6v${i % major === 0 ? 16 : 8}`;
    if (i % major === 0) long += seg;
    else minor += seg;
  }
  const ix = X(frac);
  const n = Math.floor(divisions / major);
  return (
    <span className={`grad-range${className ? ` ${className}` : ""}`}>
      <svg viewBox={`0 0 580 ${labels ? 48 : 34}`} aria-hidden="true">
        <path className="grad-range__minor" d={minor} />
        <path className="grad-range__major" d={long} />
        {labels?.map((t, i) => (
          <text key={i} x={X(i / n)} y={45} textAnchor="middle">
            {t}
          </text>
        ))}
        <path className="grad-range__index" d={`M${ix.toFixed(1)} 24l-5 8h10z`} />
      </svg>
      <input type="range" ref={inputRef} {...input} />
    </span>
  );
}
