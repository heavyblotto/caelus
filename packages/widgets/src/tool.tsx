/**
 * caelus-widgets - the shell every instrument stands in.
 *
 * From the top: the title and its question, a row of examples, then one sheet
 * with the inputs beside the answer and its figure, the details, and the code
 * that gives the same result. Under the sheet come the method, the accuracy,
 * the limits, and what to read next.
 *
 * The parts emit class names from the host's stylesheet
 * (apps/web/app/styles/components.css and instruments.css) and carry no
 * styles of their own. The state behind them is in tool-state.ts.
 */
import {
  cloneElement, isValidElement, useEffect, useId, useRef, useState,
  type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode,
} from "react";
import { placeName, readTab, withTab, type CodeBundle, type NamedPlace } from "./tool-core.js";
import type { LiveResult } from "./tool-state.js";

export { placeName, type NamedPlace };

// ---------------------------------------------------------------- code

/** One language of the code panel. */
export interface ToolCode {
  id: "ts" | "python" | "mcp" | "json";
  label: string;
  lang: "typescript" | "python" | "json";
  code: string;
}

/** A bundle as the panel's tabs, in their fixed order. */
export function codeTabs(b: CodeBundle): ToolCode[] {
  const tabs: ToolCode[] = [
    { id: "ts", label: "TypeScript", lang: "typescript", code: b.ts },
    { id: "python", label: "Python", lang: "python", code: b.python },
  ];
  if (b.mcp) tabs.push({ id: "mcp", label: "MCP", lang: "json", code: b.mcp });
  tabs.push({ id: "json", label: "JSON", lang: "json", code: JSON.stringify(b.json, null, 2) });
  return tabs;
}

function PlainCode({ tabs }: { tabs: ToolCode[] }): ReactElement {
  return <>{tabs.map((t) => <pre key={t.id} data-code={t.id}>{t.code}</pre>)}</>;
}

// ---------------------------------------------------------------- shell

export interface ToolProps {
  title: string;
  question: string;
  examples: Array<{ id: string; label: string }>;
  exampleId: string | null;
  onExample: (id: string) => void;
  onReset: () => void;
  /** The address of the present inputs and selection. */
  link: () => string;
  /** The inputs in one line, for a phone. */
  summary: string;
  /** A choice of what the tool does, in view on every screen. */
  modes?: ReactNode;
  inputs: ReactNode;
  live: Pick<LiveResult<unknown, unknown>, "stale" | "running" | "progress" | "error" | "waiting" | "run" | "stop">;
  /** The answer, as one sentence. */
  answer: string;
  figure: ReactNode;
  details?: ReactNode;
  code: ToolCode[];
  /** How the host prints code. Left out, each language is a plain block. */
  renderCode?: (tabs: ToolCode[]) => ReactNode;
  /** What the button of a search the reader has to ask for says. */
  runLabel?: string;
  /** One sentence the code needs, such as a limit of the server's search. */
  codeNote?: string;
  method: Array<{ title: string; body: ReactNode }>;
  next: Array<{ href: string; title: string; line: string }>;
  /** For a tool with rules of its own in the stylesheet. */
  className?: string;
}

function CopyLink({ link }: { link: () => string }): ReactElement {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = (): void => {
    const finish = (s: "copied" | "failed"): void => {
      setState(s);
      setTimeout(() => setState("idle"), 2000);
    };
    if (!navigator.clipboard) { finish("failed"); return; }
    navigator.clipboard.writeText(link()).then(() => finish("copied"), () => finish("failed"));
  };
  return (
    <button type="button" className="btn btn-secondary btn-sm tool-copy" onClick={copy}>
      <span aria-live="polite">
        {state === "copied" ? "Link copied" : state === "failed" ? "Copy failed" : "Copy link"}
      </span>
    </button>
  );
}

function Examples({ examples, exampleId, onExample, onReset, where }: Pick<
  ToolProps, "examples" | "exampleId" | "onExample" | "onReset"
> & { where: "top" | "inline" }): ReactElement {
  return (
    <div className={`tool-examples tool-examples--${where} chips chips--scroll`} role="group" aria-label="Examples">
      {examples.map((e) => (
        <button
          key={e.id} type="button" className="chip" aria-pressed={e.id === exampleId}
          onClick={() => onExample(e.id)}
        >
          {e.label}
        </button>
      ))}
      {exampleId === null && (
        <span className="tool-edited">
          Edited
          <button type="button" className="tool-textbtn" onClick={onReset}>Reset</button>
        </span>
      )}
    </div>
  );
}

/** The whole page of one instrument, inside the host's `<main>`. */
export function Tool({
  title, question, examples, exampleId, onExample, onReset, link, summary, modes, inputs,
  live, answer, figure, details, code, renderCode, runLabel = "Update results", codeNote, method, next, className,
}: ToolProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const fieldsId = useId();
  const codeId = useId();

  // Say the answer once per new result, and not on arrival.
  const [said, setSaid] = useState("");
  const last = useRef(answer);
  useEffect(() => {
    if (live.stale || live.running || last.current === answer) return;
    last.current = answer;
    setSaid(answer);
  }, [answer, live.stale, live.running]);

  const examplesProps = { examples, exampleId, onExample, onReset };
  const percent = Math.round(live.progress * 100);

  return (
    <div className={`tool-page${className ? ` ${className}` : ""}`}>
      <header className="tool-head">
        <a className="back-link" href="/instruments">
          <span aria-hidden="true">←</span> Instruments
        </a>
        <h1>{title}</h1>
        <p className="tool-head__question">{question}</p>
        <CopyLink link={link} />
      </header>

      <Examples where="top" {...examplesProps} />

      <div className="tool" data-stale={live.stale ? "true" : undefined}>
        <div className="tool__body">
          <div className="tool__inputs">
            <h2 className="tool__title">Inputs</h2>
            {modes}
            <div className="tool-change">
              <p>{summary}</p>
              <button
                type="button" className="btn btn-secondary btn-sm" aria-expanded={open}
                aria-controls={fieldsId} onClick={() => setOpen(!open)}
              >
                {open ? "Done" : "Change"}
              </button>
            </div>
            <div className="tool-fields" id={fieldsId} data-open={open ? "" : undefined}>
              {inputs}
            </div>
            {live.waiting && (
              <button type="button" className="btn btn-primary" onClick={live.run}>{runLabel}</button>
            )}
            {live.running && live.progress > 0 && live.progress < 1 && (
              <div className="tool-run">
                <progress max={100} value={percent} aria-label="Search progress" />
                <button type="button" className="btn btn-secondary btn-sm" onClick={live.stop}>Stop search</button>
              </div>
            )}
            {live.error && <p className="field__error" role="alert">The search stopped: {live.error}</p>}
          </div>
          <div className="tool__stage">
            <h2 className="tool__answer">{answer}</h2>
            <div className="tool-figure" data-figure="">{figure}</div>
          </div>
        </div>
        <Examples where="inline" {...examplesProps} />
        {details && <div className="tool__details">{details}</div>}
        <section className="tool__code">
          <div className="tool-codehead">
            <h2 className="tool__title">Code</h2>
            <button
              type="button" className="btn btn-secondary btn-sm" aria-expanded={codeOpen}
              aria-controls={codeId} onClick={() => setCodeOpen(!codeOpen)}
            >
              {codeOpen ? "Hide code" : "Show code"}
            </button>
          </div>
          <div id={codeId} className="tool-codebody" data-open={codeOpen ? "" : undefined}>
            {renderCode ? renderCode(code) : <PlainCode tabs={code} />}
            {codeNote && <p className="help">{codeNote}</p>}
          </div>
        </section>
      </div>

      <div className="tool-method">
        {method.map((m) => (
          <section key={m.title}>
            <h2>{m.title}</h2>
            {m.body}
          </section>
        ))}
      </div>

      <nav className="tool-next" aria-labelledby={`${codeId}-next`}>
        <h2 id={`${codeId}-next`}>Related</h2>
        <ul className="entries">
          {next.map((n) => (
            <li key={n.href}>
              <a className="entry" href={n.href}>
                <span className="entry__title">{n.title}</span>
                <span className="entry__line">{n.line}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <p className="tool-said" role="status">{said}</p>
    </div>
  );
}

// ---------------------------------------------------------------- fields

/** A labelled control. `help` is one line on how to fill it in. The line under
 *  the control, help or error, is also its description for a screen reader. */
export function Field({ label, htmlFor, help, error, children }: {
  label: string; htmlFor: string; help?: ReactNode; error?: string | null; children: ReactNode;
}): ReactElement {
  const noteId = `${htmlFor}-note`;
  const control = (error || help) && isValidElement<{ "aria-describedby"?: string }>(children)
    && typeof children.type === "string"
    ? cloneElement(children, { "aria-describedby": noteId }) : children;
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {control}
      {error ? <p className="field__error" id={noteId}>{error}</p>
        : help ? <p className="help" id={noteId}>{help}</p> : null}
    </div>
  );
}

/** Two fields on one line. */
export function FieldPair({ children }: { children: ReactNode }): ReactElement {
  return <div className="field-pair">{children}</div>;
}

export interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  /** Whole numbers only. */
  whole?: boolean;
  step?: number;
  onChange: (value: number) => void;
  help?: ReactNode;
  unit?: string;
  disabled?: boolean;
  /** What is wrong with a number that is in range, such as an end before its start. */
  error?: string | null;
}

/** A number the reader types. What they have typed stays on screen while it
 *  is out of range; the tool keeps the last value it could use. */
export function NumberField({
  label, value, min, max, whole, step, onChange, help, unit, disabled, error,
}: NumberFieldProps): ReactElement {
  const id = useId();
  const [text, setText] = useState(String(value));
  const parse = (s: string): number | null => {
    const n = Number(s);
    if (s.trim() === "" || !Number.isFinite(n) || n < min || n > max) return null;
    return whole && !Number.isInteger(n) ? null : n;
  };
  const sent = useRef(value);
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setText(String(value));
  }, [value]);
  const bad = parse(text) === null;
  return (
    <Field
      label={unit ? `${label}, ${unit}` : label} htmlFor={id} help={help}
      error={bad ? `Enter ${whole ? "a whole number" : "a number"} from ${min} to ${max}.` : error}
    >
      <input
        id={id} type="number" inputMode={whole && min >= 0 ? "numeric" : undefined}
        step={step ?? (whole ? 1 : "any")} min={min} max={max} value={text} disabled={disabled}
        aria-invalid={bad || Boolean(error) || undefined}
        onChange={(e) => {
          setText(e.target.value);
          const n = parse(e.target.value);
          if (n !== null) { sent.current = n; onChange(n); }
        }}
      />
    </Field>
  );
}

export interface SelectFieldProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string; group?: string }>;
  onChange: (value: T) => void;
  help?: ReactNode;
  disabled?: boolean;
}

export function SelectField<T extends string>({
  label, value, options, onChange, help, disabled,
}: SelectFieldProps<T>): ReactElement {
  const id = useId();
  const groups = [...new Set(options.map((o) => o.group))];
  const list = (g: string | undefined): ReactElement[] =>
    options.filter((o) => o.group === g).map((o) => <option key={o.id} value={o.id}>{o.label}</option>);
  return (
    <Field label={label} htmlFor={id} help={help}>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {groups.map((g) => (g ? <optgroup key={g} label={g}>{list(g)}</optgroup> : list(g)))}
      </select>
    </Field>
  );
}

/** A place by name or by coordinates. */
export function PlaceFields<P extends { lat: number; lonEast: number }>({ places, value, onChange }: {
  places: readonly NamedPlace[]; value: P; onChange: (place: { lat: number; lonEast: number }) => void;
}): ReactElement {
  const hit = places.find((p) => p.lat === value.lat && p.lonEast === value.lonEast);
  const options = places.map((p) => ({ id: p.id, label: p.label }));
  return (
    <>
      <SelectField
        label="Place" value={hit?.id ?? "custom"}
        options={hit ? options : [...options, { id: "custom", label: "Coordinates below" }]}
        onChange={(id) => {
          const p = places.find((x) => x.id === id);
          if (p) onChange({ lat: p.lat, lonEast: p.lonEast });
        }}
      />
      <FieldPair>
        <NumberField
          label="Latitude" value={value.lat} min={-90} max={90}
          onChange={(lat) => onChange({ lat, lonEast: value.lonEast })}
        />
        <NumberField
          label="Longitude" value={value.lonEast} min={-180} max={180}
          onChange={(lonEast) => onChange({ lat: value.lat, lonEast })}
        />
      </FieldPair>
      <p className="help">North and east are positive.</p>
    </>
  );
}

/** An input the reader can take out again. */
export function Removable({ name, onRemove, children }: {
  name: string; onRemove: () => void; children: ReactNode;
}): ReactElement {
  return (
    <div className="tool-removable">
      <div className="tool-removable__fields">{children}</div>
      <button type="button" className="tool-textbtn" onClick={onRemove} aria-label={`Remove ${name}`}>Remove</button>
    </div>
  );
}

/** A date and time in UT, to the second. */
export function DateTimeField({ label, value, onChange, help }: {
  label: string;
  /** ISO 8601 with a closing `Z`. */
  value: string;
  onChange: (iso: string) => void; help?: ReactNode;
}): ReactElement {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} help={help}>
      <input
        id={id} type="datetime-local" step={1} required value={value.replace(/Z$/, "")}
        onChange={(e) => {
          const v = e.target.value;
          if (v) onChange(`${v.length === 16 ? `${v}:00` : v.slice(0, 19)}Z`);
        }}
      />
    </Field>
  );
}

/** Settings most readers leave alone, with a count of the ones they changed. */
export function MoreOptions({ changed, children }: { changed: number; children: ReactNode }): ReactElement {
  return (
    <details className="tool-more">
      <summary>More options{changed > 0 ? `, ${changed} changed` : ""}</summary>
      <div className="tool-more__body">{children}</div>
    </details>
  );
}

/** One choice out of a few, all of them in view. */
export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: ReadonlyArray<{ id: T; label: string }>; onChange: (value: T) => void;
}): ReactElement {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field__label">{label}</span>
      <div className="seg tool-seg">
        {options.map((o) => (
          <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- figures

/** One drawing in two proportions: `wide` for a sheet, `narrow` for a phone.
 *  The stylesheet shows the one that fits, so both keep readable labels. */
export function TwoWidths({ wide, narrow }: { wide: ReactNode; narrow: ReactNode }): ReactElement {
  return (
    <>
      <div className="fig-wide">{wide}</div>
      <div className="fig-narrow">{narrow}</div>
    </>
  );
}

/** The caption under a tool's figure: one sentence. */
export function FigCaption({ children, live }: {
  children: ReactNode;
  /** Read the caption out when it changes, where a selection rewrites it. */
  live?: boolean;
}): ReactElement {
  return <p className="caption" role={live ? "status" : undefined}>{children}</p>;
}

export interface TrackMark {
  id: string;
  /** Position along the track, from 0 to 1. */
  at: number;
  /** What the mark is, read out when it is selected. */
  label: string;
  className?: string;
}

/** The mark a key moves to, or null for a key that moves nothing. */
export function stepTo(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  if (key === "ArrowRight" || key === "ArrowDown") return Math.min(count - 1, index + 1);
  if (key === "ArrowLeft" || key === "ArrowUp") return Math.max(0, index - 1);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/** A row of marks along a scale. A click selects the nearest mark, and the
 *  arrow keys move along the row, so a mark can be thin and still be easy to
 *  hit. */
export function MarkTrack({ label, marks, picked, onPick, children }: {
  label: string; marks: TrackMark[]; picked: string | null;
  onPick: (id: string) => void; children?: ReactNode;
}): ReactElement {
  const base = useId();
  const index = marks.findIndex((m) => m.id === picked);
  const click = (e: MouseEvent<HTMLDivElement>): void => {
    if (marks.length === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const at = (e.clientX - box.left) / box.width;
    onPick(marks.reduce((a, b) => (Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a)).id);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    const to = stepTo(e.key, index, marks.length);
    if (to === null) return;
    e.preventDefault();
    onPick(marks[to].id);
  };
  return (
    <div
      className="mark-track" role="listbox" tabIndex={marks.length ? 0 : -1} aria-label={label}
      aria-activedescendant={index >= 0 ? `${base}${index}` : undefined}
      onClick={click} onKeyDown={key}
    >
      {children}
      {marks.map((m, i) => (
        <span
          key={m.id} id={`${base}${i}`} role="option" aria-selected={m.id === picked} aria-label={m.label}
          title={m.label} className={`mark${m.className ? ` ${m.className}` : ""}`}
          style={{ left: `calc(4px + (100% - 8px) * ${m.at.toFixed(4)})` }}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- details

/** A titled block of the details. */
export function Panel({ title, aside, children }: {
  title: string; aside?: ReactNode; children: ReactNode;
}): ReactElement {
  return (
    <section className="tool-panel">
      <div className="tool-panel__head">
        <h2 className="tool__title">{title}</h2>
        {aside && <p className="help">{aside}</p>}
      </div>
      {children}
    </section>
  );
}

/** Several detail blocks in one place, one shown at a time. The address keeps
 *  the open one, after the `#`, unless it is the first. */
export function DetailTabs({ tabs }: {
  tabs: Array<{ id: string; title: string; content: ReactNode }>;
}): ReactElement {
  const [active, setActive] = useState(tabs[0]?.id);
  const base = useId();
  const row = useRef<HTMLDivElement>(null);
  const index = Math.max(0, tabs.findIndex((t) => t.id === active));
  const current = tabs[index];

  const ids = tabs.map((t) => t.id).join(" ");
  useEffect(() => {
    const restore = (): void => {
      const id = readTab(window.location.hash);
      if (id !== null && ids.split(" ").includes(id)) setActive(id);
    };
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, [ids]);
  const show = (id: string): void => {
    setActive(id);
    const { pathname, search, hash } = window.location;
    window.history.replaceState(
      window.history.state, "", withTab(pathname + search + hash, id === tabs[0].id ? null : id),
    );
  };

  const key = (e: KeyboardEvent): void => {
    const to = stepTo(e.key, index, tabs.length);
    if (to === null) return;
    e.preventDefault();
    show(tabs[to].id);
    row.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[to]?.focus();
  };
  return (
    <section className="tool-panel">
      <div className="tool-panel__head">
        <h2 className="tool__title">Details</h2>
      </div>
      <div className="tool-tabs" role="tablist" aria-label="Details" ref={row} onKeyDown={key}>
        {tabs.map((t) => (
          <button
            key={t.id} type="button" role="tab" id={`${base}-${t.id}`} aria-selected={t === current}
            aria-controls={`${base}-panel`} tabIndex={t === current ? 0 : -1} onClick={() => show(t.id)}
          >
            {t.title}
          </button>
        ))}
      </div>
      <div className="tool-panel__body" role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${current.id}`}>
        {current.content}
      </div>
    </section>
  );
}

export interface PickColumn<T> {
  head: string;
  cell: (row: T) => ReactNode;
  /** Numbers line up on the right. */
  number?: boolean;
}

/** A table whose rows can be selected. The first column names the row and
 *  holds its button; a click anywhere on the row does the same, and the up
 *  and down keys move between rows. On a phone each row stacks. */
export function PickTable<T>({ label, columns, rows, rowId, picked, onPick, limit = 10 }: {
  label: string; columns: Array<PickColumn<T>>; rows: readonly T[]; rowId: (row: T) => string;
  picked?: string | null; onPick?: (row: T) => void; limit?: number;
}): ReactElement {
  const [all, setAll] = useState(false);
  const body = useRef<HTMLTableSectionElement>(null);
  const at = rows.findIndex((r) => rowId(r) === picked);
  // The first rows, and as many more as it takes to show the selected one.
  const count = all ? rows.length : Math.min(rows.length, Math.max(limit, at + 1));
  const key = (e: KeyboardEvent, i: number): void => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    const to = stepTo(e.key, i, rows.length);
    if (to === null || !onPick) return;
    e.preventDefault();
    onPick(rows[to]);
    requestAnimationFrame(() => body.current?.querySelectorAll<HTMLButtonElement>("th button")[to]?.focus());
  };
  return (
    <>
      <table className="pick-table" aria-label={label}>
        <thead>
          <tr>
            {columns.map((c) => <th key={c.head} scope="col" className={c.number ? "num" : undefined}>{c.head}</th>)}
          </tr>
        </thead>
        <tbody ref={body}>
          {rows.slice(0, count).map((r, i) => {
            const on = rowId(r) === picked;
            return (
              <tr
                key={rowId(r)} className={onPick ? "pickable" : undefined} data-picked={on ? "" : undefined}
                onClick={onPick ? () => onPick(r) : undefined}
              >
                {columns.map((c, k) => (k === 0
                  ? (
                    <th key={c.head} scope="row">
                      {onPick
                        ? <button type="button" aria-pressed={on} onKeyDown={(e) => key(e, i)}>{c.cell(r)}</button>
                        : c.cell(r)}
                    </th>
                  )
                  : <td key={c.head} data-label={c.head} className={c.number ? "num" : undefined}>{c.cell(r)}</td>))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > Math.max(limit, at + 1) && (
        <button type="button" className="btn btn-secondary btn-sm tool-showmore" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </>
  );
}
