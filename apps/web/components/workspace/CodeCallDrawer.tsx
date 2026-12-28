"use client";

import { useId, useMemo, useRef, useState } from "react";
import { chartDigest, type Chart } from "caelus";
import type { GeneratedCode } from "./codeGen";

type CodeLang = "ts" | "python" | "mcp" | "json";

const LANG_TABS: Array<{ id: CodeLang; label: string }> = [
  { id: "ts", label: "TypeScript" },
  { id: "python", label: "Python" },
  { id: "mcp", label: "MCP" },
  { id: "json", label: "Result as JSON" },
];

/** The result is about a thousand lines, so it opens on the first of them. */
const JSON_LINES = 24;

export default function CodeCallDrawer({
  code,
  chart,
}: {
  code: GeneratedCode;
  chart: Chart | null;
}) {
  const [lang, setLang] = useState<CodeLang>("ts");
  const [statusMsg, setStatusMsg] = useState("");
  const tabBaseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [wholeResult, setWholeResult] = useState(false);
  const digest = useMemo(() => {
    if (!chart || lang !== "json") return null;
    try { return chartDigest(chart); }
    catch { return null; }
  }, [chart, lang]);
  const jsonText = chart ? JSON.stringify(chart, null, 2) : "{}";
  const activeText =
    lang === "ts"
      ? code.ts
      : lang === "python"
        ? code.python
        : lang === "mcp"
          ? code.mcp
          : jsonText;

  function selectLang(next: CodeLang) {
    setLang(next);
    setStatusMsg("");
  }

  function onTabKeyDown(e: React.KeyboardEvent, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % LANG_TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + LANG_TABS.length) % LANG_TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = LANG_TABS.length - 1;
    if (nextIdx != null) {
      e.preventDefault();
      selectLang(LANG_TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  }

  async function copyActive() {
    try {
      await navigator.clipboard.writeText(activeText);
      setStatusMsg("Copied");
      setTimeout(() => setStatusMsg(""), 2200);
    } catch {
      setStatusMsg("The browser did not allow copying.");
    }
  }

  function downloadJson() {
    if (!chart) return;
    try {
      const blob = new Blob([jsonText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `caelus-chart-${chart.jdUt.toFixed(2)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg("Downloaded");
      setTimeout(() => setStatusMsg(""), 2200);
    } catch {
      setStatusMsg("The browser did not allow the download.");
    }
  }

  const lines = activeText.split("\n");
  const cut = lang === "json" && !wholeResult && lines.length > JSON_LINES;
  return (
    <section className="tool__code chart-code" aria-labelledby={`${tabBaseId}-h`}>
      <div className="chart-code__head">
        <h2 className="tool__title" id={`${tabBaseId}-h`}>The call that made it</h2>
        <div className="btn-row">
          <span className="help" role="status">{statusMsg}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyActive()}>
            {lang === "json" ? "Copy result" : "Copy code"}
          </button>
          {chart && lang === "json" ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={downloadJson}>Download JSON</button>
          ) : null}
        </div>
      </div>
      <div className="chart-tabs" role="tablist" aria-label="Language">
        {LANG_TABS.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => { tabRefs.current[i] = el; }}
            id={`${tabBaseId}-${t.id}`}
            type="button"
            role="tab"
            aria-selected={lang === t.id}
            aria-controls={`${tabBaseId}-panel`}
            tabIndex={lang === t.id ? 0 : -1}
            onClick={() => selectLang(t.id)}
            onKeyDown={(e) => onTabKeyDown(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${tabBaseId}-panel`} aria-labelledby={`${tabBaseId}-${lang}`} tabIndex={0} className="chart-code__panel">
        <pre><code>{cut ? lines.slice(0, JSON_LINES).join("\n") : activeText}</code></pre>
      </div>
      {digest ? <p className="help chart-code__digest">Digest of the canonical form: <code>{digest}</code></p> : null}
      {cut ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setWholeResult(true)}>
          Show all {lines.length} lines
        </button>
      ) : null}
    </section>
  );
}
