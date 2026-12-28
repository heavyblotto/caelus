"use client";

import type { ComponentProps, ReactNode } from "react";
import GraduatedRange from "../../motifs/GraduatedRange";

/** Shared parts of the essay figures: the answer, the choices, and the scale. */

export const signed = (v: number, digits: number) =>
  `${v < 0 && Number(v.toFixed(digits)) !== 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(digits)}`;

export const degrees = (v: number, digits = 1) => `${signed(v, digits).replace("+", "")}°`;

export function Toy({ answer, detail, children }: { answer: ReactNode; detail?: ReactNode; children: ReactNode }) {
  return (
    <div className="toy">
      <div aria-live="polite">
        <p className="toy__answer">{answer}</p>
        {detail ? <p className="toy__detail">{detail}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function ToyChoice<T extends string>({
  legend, options, value, onChange,
}: {
  legend: string;
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="field toy__choice">
      <legend>{legend}</legend>
      <div className="chips">
        {options.map(([id, label]) => (
          <button key={id} type="button" className="chip" aria-pressed={id === value} onClick={() => onChange(id)}>
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function ToyRange({
  label, name, ...range
}: Omit<ComponentProps<typeof GraduatedRange>, "aria-label"> & { label: string; name: string }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <GraduatedRange {...range} aria-label={name} />
    </label>
  );
}

/** What each mark in the drawing means. */
export function ToyKey({ items }: { items: ReadonlyArray<readonly [ReactNode, string]> }) {
  return (
    <div className="key">
      {items.map(([mark, text]) => (
        <span key={text}>
          <svg viewBox="0 0 24 10" width="24" height="10" aria-hidden="true">{mark}</svg> {text}
        </span>
      ))}
    </div>
  );
}

export function ToyStatus({ error, children }: { error?: string | null; children: ReactNode }) {
  return error
    ? <p className="blog-toy__error" role="status">The figure could not be computed: {error}</p>
    : <div className="blog-toy__loading" role="status">{children}</div>;
}
