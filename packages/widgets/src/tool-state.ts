/**
 * caelus-widgets - the state behind an instrument, without markup.
 *
 * `useToolState` holds what the reader entered and what they selected, keeps
 * both in the page address, and knows which example the inputs came from.
 * `useLiveResult` turns the inputs into a result: it waits for a pause in
 * editing, runs the calculation, and keeps the old result until the new one
 * is ready.
 *
 * Inputs go after the `#` in the address. A browser never sends that part to
 * a server, so a birth time in a shared link stays between the two readers.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { readAddress, readTab, sameValue, withTab, writeAddress, type AddressReader } from "./tool-core.js";

export interface ToolState<Q, S> {
  query: Q;
  /** Change the inputs by hand. Clears the selection, which belonged to the
   *  old result. */
  edit: (query: Q) => void;
  /** What the reader selected, or null while the tool's own choice stands. */
  selection: S | null;
  select: (selection: S | null) => void;
  /** The example the inputs match, or null once they are edited. */
  exampleId: string | null;
  /** Load an example. `adapt` can carry a choice over to it. */
  open: (id: string, adapt?: (query: Q) => Q) => void;
  /** The example the inputs started from. */
  from: string;
  /** Go back to the example the inputs started from. */
  reset: () => void;
  /** The full address of the present inputs and selection. */
  link: () => string;
  /** True when the last change was a whole new query and not a keystroke, so
   *  there is no pause in editing to wait for. */
  whole: boolean;
}

/** The inputs and selection of a tool, kept in step with the address. */
export function useToolState<Q, S = never>(
  reader: AddressReader<Q, S>, initialId?: string,
): ToolState<Q, S> {
  const { examples } = reader;
  const first = examples.find((e) => e.id === initialId) ?? examples[0];
  const [state, setState] = useState<{
    query: Q; selection: S | null; from: string; whole: boolean;
  }>({ query: first.query, selection: null, from: first.id, whole: true });
  const touched = useRef(false);
  const readerRef = useRef(reader);
  readerRef.current = reader;

  // The address is read after the first render, because a page rendered on a
  // server or at build time has none.
  useEffect(() => {
    const restore = (): void => {
      const r = readerRef.current;
      const found = readAddress(window.location.search, window.location.hash, r);
      if (!found) return;
      const example = r.examples.find((e) => sameValue(e.query, found.query));
      touched.current = false;
      setState((s) => ({ ...found, from: example?.id ?? s.from, whole: true }));
    };
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, []);

  const { query, selection } = state;
  useEffect(() => {
    if (!touched.current) return;
    const id = setTimeout(() => {
      window.history.replaceState(
        window.history.state, "",
        window.location.pathname + withTab(writeAddress(query, selection, examples), readTab(window.location.hash)),
      );
    }, 300);
    return () => clearTimeout(id);
  }, [query, selection, examples]);

  const change = useCallback((f: (s: typeof state) => typeof state): void => {
    touched.current = true;
    setState(f);
  }, []);
  const edit = useCallback(
    (q: Q) => change((s) => ({ ...s, query: q, selection: null, whole: false })), [change],
  );
  const select = useCallback(
    (sel: S | null) => change((s) => ({ ...s, selection: sel })), [change],
  );
  const open = useCallback((id: string, adapt?: (query: Q) => Q) => {
    const e = readerRef.current.examples.find((x) => x.id === id);
    if (e) change(() => ({ query: adapt ? adapt(e.query) : e.query, selection: null, from: e.id, whole: true }));
  }, [change]);
  const { from } = state;
  const reset = useCallback(() => open(from), [open, from]);
  const link = useCallback(
    () => window.location.origin + window.location.pathname
      + withTab(writeAddress(query, selection, examples), readTab(window.location.hash)),
    [query, selection, examples],
  );

  return {
    query, edit, selection, select, open, from, reset, link, whole: state.whole,
    exampleId: examples.find((e) => sameValue(e.query, query))?.id ?? null,
  };
}

/** What a calculation can use while it runs. */
export interface RunContext {
  cancelled: () => boolean;
  /** Report how far it has run, from 0 to 1. */
  progress: (fraction: number) => void;
}

export interface LiveResultOptions<Q, R> {
  query: Q;
  /** False while the inputs cannot be run; the last result stays. */
  ok: boolean;
  /** Start at once instead of waiting for a pause in editing. */
  whole?: boolean;
  /** False for a query too slow to run on every edit: it waits for `run`. */
  auto?: boolean;
  /** A result computed ahead of time, so the first drawing needs no wait. */
  initial?: { query: Q; result: R } | null;
  compute: (query: Q, ctx: RunContext) => Promise<R> | R;
  /** How long a pause in editing is, in milliseconds. */
  delay?: number;
}

export interface LiveResult<Q, R> {
  /** The newest finished result and the query it answers. */
  done: { query: Q; result: R } | null;
  /** The inputs have changed since that result. */
  stale: boolean;
  running: boolean;
  progress: number;
  error: string | null;
  /** True when the reader has to ask for this one. */
  waiting: boolean;
  run: () => void;
  stop: () => void;
}

/** Run a calculation whenever its inputs settle. */
export function useLiveResult<Q, R>({
  query, ok, whole = false, auto = true, initial = null, compute, delay = 500,
}: LiveResultOptions<Q, R>): LiveResult<Q, R> {
  const [done, setDone] = useState<{ query: Q; result: R } | null>(initial);
  const [status, setStatus] = useState<{ running: boolean; progress: number; error: string | null }>(
    { running: false, progress: 0, error: null },
  );
  const [stopped, setStopped] = useState<Q | null>(null);
  const runId = useRef(0);
  const computeRef = useRef(compute);
  computeRef.current = compute;

  const start = useCallback(async (q: Q) => {
    const id = ++runId.current;
    const live = (): boolean => runId.current === id;
    setStopped(null);
    setStatus({ running: true, progress: 0, error: null });
    try {
      const result = await computeRef.current(q, {
        cancelled: () => !live(),
        progress: (f) => { if (live()) setStatus({ running: true, progress: f, error: null }); },
      });
      if (!live()) return;
      setDone({ query: q, result });
      setStatus({ running: false, progress: 1, error: null });
    } catch (e) {
      if (!live()) return;
      setStopped(q);
      setStatus({ running: false, progress: 0, error: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  const stale = done === null || !sameValue(done.query, query);
  const held = stopped !== null && sameValue(stopped, query);
  useEffect(() => {
    // Whatever was running answers inputs the reader has since changed.
    runId.current++;
    setStatus((s) => (s.running ? { ...s, running: false } : s));
    if (!stale || !ok || !auto || held) return;
    if (whole) {
      void start(query);
      return;
    }
    const id = setTimeout(() => { void start(query); }, delay);
    return () => clearTimeout(id);
    // `stale` and `held` follow from the query and the finished result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, ok, auto]);
  useEffect(() => () => { runId.current++; }, []);

  return {
    done, stale, ...status,
    waiting: ok && stale && !status.running && (!auto || held),
    run: useCallback(() => { void start(query); }, [start, query]),
    stop: useCallback(() => {
      runId.current++;
      setStopped(query);
      setStatus({ running: false, progress: 0, error: null });
    }, [query]),
  };
}
