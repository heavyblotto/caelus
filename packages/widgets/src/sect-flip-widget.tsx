/**
 * caelus-widgets - the interactive sect flip.
 *
 * Split from the scene/figure module because this component calls
 * hooks; hosts with React Server Components import the scene module
 * server-side and this one across a client boundary.
 *
 * Beside the wheel: a choice of day or night, one sentence that places the two
 * lots and says how they are found, and each body's condition. Flipping
 * selects precomputed scene longitudes, so the widget never loads an engine
 * or a data tier.
 */
import type { ReactElement } from "react";
import { useState } from "react";
import { labelScaleFor, type WheelTheme } from "caelus-wheel";
import { Measured } from "./measured.js";
import { inSign, nameOf } from "./names.js";
import { restMode, SectFlipFigure, type SectMode, type SectScene } from "./sect-flip.js";
import { Choice } from "./tool.js";

export interface SectFlipProps {
  scene: SectScene;
  size?: number;
  theme?: Partial<WheelTheme>;
}

const MODES: ReadonlyArray<{ id: SectMode; label: string }> = [
  { id: "day", label: "Day chart" },
  { id: "night", label: "Night chart" },
];

/** Whose chart it is, and where the lots fall. */
export function sectSentence(scene: SectScene, mode: SectMode): string {
  const own = (mode === "day") === scene.day;
  const lots = scene.lots[mode];
  return `${own ? `This is a ${mode} chart: the Sun is ${scene.day ? "above" : "below"} the horizon.`
    : `This is a ${scene.day ? "day" : "night"} chart, read here as if it were a ${mode} chart.`} `
    + `Fortune falls at ${inSign(lots.fortune)} and Spirit at ${inSign(lots.spirit)}.`;
}

/** The rule that puts the lots there. */
export function sectRule(mode: SectMode): string {
  const [gain, less] = mode === "day" ? ["Moon", "Sun"] : ["Sun", "Moon"];
  return `By ${mode}, Fortune is the Ascendant plus the ${gain} minus the ${less}, and Spirit is the reverse.`;
}

export function SectFlip({ scene, size = 460, theme }: SectFlipProps): ReactElement {
  const [mode, setMode] = useState<SectMode>(restMode(scene));
  const word = (v: boolean | null): string => (v === null ? "Neither" : v ? "In sect" : "Out of sect");
  return (
    <div className="lens">
      <Measured max={size} className="lens__figure">
        {(w) => (
          <SectFlipFigure
            scene={scene} mode={mode} size={w} labels={w < 420 ? "active" : "full"}
            theme={theme && { ...theme, labelScale: labelScaleFor(w) }}
          />
        )}
      </Measured>
      <div className="lens__side">
        <Choice label="Read as" value={mode} options={MODES} onChange={setMode} />
        <p className="lens__answer" aria-live="polite">{sectSentence(scene, mode)}</p>
        <p>{sectRule(mode)}</p>
        <table>
          <thead>
            <tr>
              <th scope="col">Body</th>
              <th scope="col">Belongs to</th>
              <th scope="col">In a {mode} chart</th>
            </tr>
          </thead>
          <tbody>
            {scene.sectTable.map((r) => (
              <tr key={r.body}>
                <th scope="row">{nameOf(r.body)}</th>
                <td>{r.sect === "diurnal" ? "Day" : r.sect === "nocturnal" ? "Night" : "Neither"}</td>
                <td>{word(mode === "day" ? r.inDay : r.inNight)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
