"use client";

import { useEffect, useState } from "react";
import type { BlogToyInnerProps } from "../BlogToy";

interface ReceiptBar {
  label: string;
  value: number;
  display: string;
  role: "baseline" | "candidate" | "winner";
}

interface KillReceipt {
  id: string;
  shortLabel: string;
  title: string;
  verdict: "killed" | "passed";
  verdictText: string;
  metricLabel: string;
  unit: string;
  maxValue: number;
  higherIsBetter: boolean;
  bars: ReceiptBar[];
  deltaLine: string;
  takeaway: string;
  receiptPath: string;
}

/**
 * Verbatim receipts sourced from:
 * - lab/graveyard/KILL-005-chart-stability-step-control.md & EXP-010/results.json
 * - lab/graveyard/KILL-006-synthetic-orbit-task-space.md & EXP-011/results.json
 * - lab/graveyard/KILL-007-pretrained-georope-adapter.md & EXP-012/results.json
 * - lab/LEDGER.md & EXP-013-typed-null-envelope/results.json
 */
const RECEIPTS: readonly KillReceipt[] = [
  {
    id: "KILL-005",
    shortLabel: "KILL-005 · Step control",
    title: "EXP-010: chartStability as adaptive sleep controller",
    verdict: "killed",
    verdictText: "Killed",
    metricLabel: "Physical twilight cliff capture rate",
    unit: "%",
    maxValue: 100,
    higherIsBetter: true,
    bars: [
      { label: "Direct sceneGeometry jump (Arm 4)", value: 100, display: "100.0%", role: "winner" },
      { label: "Unfiltered chartStability (Arm 2)", value: 43.2, display: "43.2%", role: "candidate" },
      { label: "Sect-only chartStability (Arm 3)", value: 40.5, display: "40.5%", role: "candidate" },
    ],
    deltaLine: "−59.5 pp cliff capture vs direct jump, 21.3× slower CPU (238.2 vs 11.2 ms/24 h)",
    takeaway:
      "Unfiltered flips raised 23.8 phantom zodiac alarms per day; sect-only missed civil twilight (2.6% catch). Direct minutesToNextTwilight won outright.",
    receiptPath: "/lab",
  },
  {
    id: "KILL-006",
    shortLabel: "KILL-006 · Orbit tasks",
    title: "EXP-011: synthetic.ts orbits for task deadlines",
    verdict: "killed",
    verdictText: "Killed",
    metricLabel: "Night-collision event F1 (787 events)",
    unit: "",
    maxValue: 1,
    higherIsBetter: true,
    bars: [
      { label: "Direct riseSet + modulo (Arm 3)", value: 1, display: "1.0000", role: "winner" },
      { label: "World-frame when() (Arm 2)", value: 0.9987, display: "0.9987", role: "baseline" },
      { label: "Earth-bound synthetic orbit (Arm 1)", value: 0.0255, display: "0.0255", role: "candidate" },
    ],
    deltaLine: "−0.9745 F1 on Earth-bound orbit; parallax-free when() ran 3.07× slower (2,587 vs 842 ms)",
    takeaway:
      "Kepler scaling placed a 6 h CI cadence at 0.397 AU inside Earth's orbit, so it never crossed behind the Sun. Direct riseSet won on speed and accuracy.",
    receiptPath: "/lab",
  },
  {
    id: "KILL-007",
    shortLabel: "KILL-007 · Soft tokens",
    title: "EXP-012: Geo-RoPE soft-token adapter on Qwen2.5-0.5B",
    verdict: "killed",
    verdictText: "Killed",
    metricLabel: "OOD accuracy across 1,140 prompts",
    unit: "%",
    maxValue: 100,
    higherIsBetter: true,
    bars: [
      { label: "Plain-text envelope + LoRA (Arm 1b)", value: 97.3, display: "97.3%", role: "winner" },
      { label: "Geo-RoPE soft adapter (Arm 3)", value: 88.8, display: "88.8%", role: "candidate" },
      { label: "UTC Fourier + LatLon (Arm 2b)", value: 53, display: "53.0%", role: "baseline" },
      { label: "UTC Fourier only (Arm 2)", value: 29, display: "29.0%", role: "baseline" },
    ],
    deltaLine: "−8.5 pp vs plain-text LoRA (pre-registered kill bar was −3.0 pp), despite +471,297 extra params",
    takeaway:
      "The physical clock beat UTC Fourier + LatLon by +49.8 pp on Oslo solstices, yet plain-text headers still won inside a frozen text-pretrained model.",
    receiptPath: "/lab",
  },
  {
    id: "EXP-013",
    shortLabel: "EXP-013 · Typed null",
    title: "EXP-013: Level-tagged typed-null MCP envelope",
    verdict: "passed",
    verdictText: "Passed",
    metricLabel: "Macro composite accuracy (24 tasks × 2 models)",
    unit: "%",
    maxValue: 100,
    higherIsBetter: true,
    bars: [
      { label: "Constitution + typed-null envelope (Arm 3)", value: 100, display: "100.0%", role: "winner" },
      { label: "Static constitution only (Arm 2)", value: 83.3, display: "83.3%", role: "baseline" },
      { label: "Generic abstention prompt (Arm 1)", value: 72.9, display: "72.9%", role: "baseline" },
      { label: "Raw untagged tool JSON (Arm 0)", value: 62.5, display: "62.5%", role: "baseline" },
    ],
    deltaLine: "+27.1 pp vs generic abstention, +16.7 pp vs constitution alone (+68.5 median tokens)",
    takeaway:
      "Same weights, same tools. Explicitly labeling valid_claims and typed_nulls per response stopped both 9B and 12B models from collapsing levels.",
    receiptPath: "/lab",
  },
];

const BAR_COLORS: Record<ReceiptBar["role"], string> = {
  winner: "var(--ok, #4F7355)",
  candidate: "var(--warm, #B23A22)",
  baseline: "var(--line2, #A9B4AB)",
};

export default function KillBench({
  spec,
  resetSignal,
  onDirtyChange,
}: BlogToyInnerProps) {
  const initialId =
    typeof spec?.initialId === "string" && RECEIPTS.some((r) => r.id === spec.initialId)
      ? spec.initialId
      : "KILL-005";
  const initialMode: "bars" | "delta" = spec?.mode === "delta" ? "delta" : "bars";

  const [selectedId, setSelectedId] = useState<string>(initialId);
  const [mode, setMode] = useState<"bars" | "delta">(initialMode);

  useEffect(() => {
    setSelectedId(initialId);
    setMode(initialMode);
  }, [resetSignal, initialId, initialMode]);

  useEffect(() => {
    onDirtyChange(selectedId !== initialId || mode !== initialMode);
  }, [selectedId, mode, initialId, initialMode, onDirtyChange]);

  const item = RECEIPTS.find((r) => r.id === selectedId) ?? RECEIPTS[0];
  const winnerVal = item.bars[0].value;
  const W = 640;
  const labelW = 240;
  const barX = labelW + 10;
  const barMaxW = W - barX - 72;
  const rowH = 38;
  const topPad = 24;
  const H = topPad + item.bars.length * rowH + 14;

  const segBtn = (active: boolean) => ({
    minHeight: "34px",
    padding: "0 12px",
    borderRadius: "var(--r-pill, 999px)",
    border: active ? "1px solid var(--line2, #A9B4AB)" : "1px solid transparent",
    background: active ? "var(--panel, #FCFCF9)" : "transparent",
    color: active ? "var(--text, #1C2530)" : "var(--dim, #46505C)",
    fontFamily: "var(--sans, system-ui, sans-serif)",
    fontSize: "13px",
    fontWeight: active ? 600 : 500,
    cursor: "pointer" as const,
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div
        role="tablist"
        aria-label="Experiment receipts"
        style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
      >
        {RECEIPTS.map((r) => {
          const active = r.id === item.id;
          return (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedId(r.id)}
              style={{
                minHeight: "38px",
                padding: "0 12px",
                borderRadius: "var(--r-ctl, 8px)",
                border: active
                  ? `1px solid ${r.verdict === "passed" ? "var(--ok, #4F7355)" : "var(--accent, #2F4A8A)"}`
                  : "1px solid var(--line, #D5DCD3)",
                background: active ? "var(--panel2, #F4F6F1)" : "var(--panel, #FCFCF9)",
                color: active ? "var(--text, #1C2530)" : "var(--dim, #46505C)",
                fontFamily: "var(--sans, system-ui, sans-serif)",
                fontSize: "13px",
                fontWeight: active ? 600 : 500,
                cursor: "pointer",
              }}
            >
              {r.shortLabel}
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          fontFamily: "var(--sans, system-ui, sans-serif)",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
          <span style={{ fontSize: "15px", fontWeight: 600, color: "var(--text, #1C2530)" }}>
            {item.title}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "13px",
              fontWeight: 600,
              color: item.verdict === "passed" ? "var(--ok, #4F7355)" : "var(--warm, #B23A22)",
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "999px",
                background:
                  item.verdict === "passed" ? "var(--ok, #4F7355)" : "var(--warm, #B23A22)",
              }}
            />
            {item.verdictText}
          </span>
        </div>

        <div
          role="group"
          aria-label="Metric display mode"
          style={{
            display: "inline-flex",
            padding: "3px",
            borderRadius: "var(--r-pill, 999px)",
            background: "var(--panel2, #F4F6F1)",
            border: "1px solid var(--line, #D5DCD3)",
          }}
        >
          <button
            type="button"
            aria-pressed={mode === "bars"}
            onClick={() => setMode("bars")}
            style={segBtn(mode === "bars")}
          >
            Score
          </button>
          <button
            type="button"
            aria-pressed={mode === "delta"}
            onClick={() => setMode("delta")}
            style={segBtn(mode === "delta")}
          >
            Gap vs best
          </button>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${item.title}: ${item.metricLabel}`}
        style={{
          width: "100%",
          height: "auto",
          display: "block",
          background: "var(--panel2, #F4F6F1)",
          border: "1px solid var(--line, #D5DCD3)",
          borderRadius: "var(--r-fig, 10px)",
        }}
      >
        <text
          x={14}
          y={16}
          fill="var(--faint, #5E6873)"
          fontSize={11}
          fontFamily="var(--sans, system-ui, sans-serif)"
        >
          {mode === "bars" ? item.metricLabel : `Delta against winning arm (${winnerVal}${item.unit})`}
        </text>
        <line
          x1={barX}
          y1={topPad - 4}
          x2={barX}
          y2={H - 12}
          stroke="var(--line2, #A9B4AB)"
          strokeWidth={1}
        />

        {item.bars.map((b, i) => {
          const y = topPad + i * rowH;
          const delta = b.value - winnerVal;
          const w =
            mode === "bars"
              ? Math.max(2, (b.value / item.maxValue) * barMaxW)
              : Math.max(2, (Math.abs(delta) / item.maxValue) * barMaxW);
          const display =
            mode === "bars"
              ? b.display
              : i === 0
                ? "0 (best)"
                : item.unit === "%"
                  ? `${delta.toFixed(1)} pp`
                  : delta.toFixed(4);
          return (
            <g key={b.label}>
              <text
                x={labelW}
                y={y + 21}
                textAnchor="end"
                fill="var(--text, #1C2530)"
                fontSize={12.5}
                fontFamily="var(--sans, system-ui, sans-serif)"
              >
                {b.label}
              </text>
              <rect
                x={barX}
                y={y + 8}
                width={mode === "delta" && i === 0 ? 2 : w}
                height={18}
                rx={3}
                fill={
                  mode === "delta"
                    ? i === 0
                      ? "var(--ok, #4F7355)"
                      : b.role === "candidate"
                        ? "var(--warm, #B23A22)"
                        : "var(--line2, #A9B4AB)"
                    : BAR_COLORS[b.role]
                }
              />
              <text
                x={barX + (mode === "delta" && i === 0 ? 10 : w + 8)}
                y={y + 21}
                fill="var(--dim, #46505C)"
                fontSize={12.5}
                fontWeight={600}
                fontFamily="var(--sans, system-ui, sans-serif)"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {display}
              </text>
            </g>
          );
        })}
      </svg>

      <div
        style={{
          padding: "10px 14px",
          borderRadius: "var(--r-fig, 10px)",
          background:
            item.verdict === "passed" ? "var(--panel2, #F4F6F1)" : "var(--marker, #F6E9B0)",
          border:
            item.verdict === "passed"
              ? "1px solid var(--ok, #4F7355)"
              : "1px solid var(--line2, #A9B4AB)",
          fontFamily: "var(--sans, system-ui, sans-serif)",
          fontSize: "13.5px",
          lineHeight: 1.45,
          color: "var(--text, #1C2530)",
        }}
      >
        <strong style={{ fontWeight: 600 }}>{item.deltaLine}.</strong>{" "}
        <span style={{ color: "var(--dim, #46505C)" }}>{item.takeaway}</span>
      </div>
    </div>
  );
}
