/**
 * caelus-widgets - the graduated scale as a range control.
 *
 * One track, filled up to the value, over printed ticks. The ticks and labels
 * are HTML, so they keep their size however narrow the control is. The class
 * names come from the host's stylesheet (apps/web/app/styles/components.css);
 * without it the native input still works.
 */
import type { CSSProperties, InputHTMLAttributes, ReactElement, Ref } from "react";

export interface ScaleInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Minor steps across the range. */
  divisions?: number;
  /** Every this many of them is a long tick. */
  major?: number;
  /** Text under the long ticks, first to last. */
  labels?: string[];
  /** The value is a moment in time, which takes the second accent. */
  moment?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}

export function ScaleInput({
  divisions = 24, major = 6, labels, moment = false, className, inputRef, ...input
}: ScaleInputProps): ReactElement {
  const min = Number(input.min ?? 0);
  const max = Number(input.max ?? 100);
  const value = Number(input.value ?? min);
  const frac = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const n = Math.max(1, Math.floor(divisions / major));
  return (
    <span
      className={`scale-input${moment ? " scale-input--moment" : ""}${className ? ` ${className}` : ""}`}
      style={{ "--at": frac } as CSSProperties}
    >
      <input type="range" ref={inputRef} {...input} />
      <span className="scale-input__ticks" aria-hidden="true">
        {Array.from({ length: divisions + 1 }, (_, i) => (
          <i key={i} data-major={i % major === 0 ? "" : undefined} style={{ left: `${(i / divisions) * 100}%` }} />
        ))}
      </span>
      {labels ? (
        <span className="scale-input__labels" aria-hidden="true">
          {labels.map((t, i) => (t ? (
            <span key={i} data-end={i === 0 ? "first" : i === n ? "last" : undefined} style={{ left: `${(i / n) * 100}%` }}>
              {t}
            </span>
          ) : null))}
        </span>
      ) : null}
    </span>
  );
}
