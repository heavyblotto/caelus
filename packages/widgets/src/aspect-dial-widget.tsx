/**
 * caelus-widgets - the interactive aspect dial.
 *
 * Split from the scene/figure module because this component calls
 * hooks; hosts with React Server Components import the scene module
 * server-side and this one across a client boundary.
 *
 * Beside the dial: a sentence that reads the pair, a scale that moves the
 * second body (as does dragging it on the dial), the widest orb to list, and
 * the pairs inside it. No engine round-trip anywhere: the list filters the
 * scene's rows, and the reading is arithmetic on the scene's positions and
 * speeds.
 */
import type { ReactElement } from "react";
import { useId, useState } from "react";
import type { WheelTheme } from "caelus-wheel";
import {
  ASPECTARIAN_ORB, AspectDialFigure, DEFAULT_DIAL_ORB, dialReadout, type AspectDialScene,
} from "./aspect-dial.js";
import { dm } from "./format.js";
import { Measured } from "./measured.js";
import { capital, dayOf, inSign, nameOf, theName } from "./names.js";
import { ScaleInput } from "./scale-input.js";
import { PickTable } from "./tool.js";

export interface AspectDialProps {
  scene: AspectDialScene;
  size?: number;
  theme?: Partial<WheelTheme>;
}

const arc = (deg: number): string => { const [d, m] = dm(deg); return `${d}°${m}′`; };

/** The pair in one or two sentences, for the sky or for a moved second body. */
export function dialSentence(scene: AspectDialScene, movedLon?: number): string {
  const { a, b } = scene.pair;
  const lonB = movedLon ?? scene.bodies.find((x) => x.id === b)?.lon ?? 0;
  const r = dialReadout(scene, lonB);
  if (!r) return "";
  const inOrb = Math.abs(r.orb) <= (scene.orbs[r.aspect] ?? 0);
  const head = inOrb
    ? `${capital(theName(a))} and ${theName(b)} are in ${r.aspect}, ${arc(r.orb)} from exact and ${r.phase === "exact" ? "exact now" : r.phase}.`
    : `${capital(theName(a))} and ${theName(b)} are ${arc(r.sep)} apart, in no major aspect. The nearest is the ${r.aspect}, ${arc(r.orb)} away.`;
  if (movedLon !== undefined) return head;
  if (scene.nextExact) return `${head} The next exact ${scene.nextExact.aspect} is on ${dayOf(scene.nextExact.jdUt)}.`;
  return `${head} None is exact within ${Math.round(scene.windowDays / 365.25)} years.`;
}

export function AspectDial({ scene, size = 460, theme }: AspectDialProps): ReactElement {
  const [moved, setMoved] = useState<number | null>(null);
  const [orb, setOrb] = useState(scene.params.orb ?? DEFAULT_DIAL_ORB);
  const id = useId();
  const second = scene.pair.b;
  const lon = moved ?? scene.bodies.find((x) => x.id === second)?.lon ?? 0;
  const all = scene.aspectarian.filter((r) => r.a !== "mean_node" && r.b !== "mean_node");
  const rows = all.filter((r) => Math.abs(r.orb) <= orb);

  return (
    <div className="lens">
      <Measured max={size} className="lens__figure">
        {(w) => (
          <AspectDialFigure scene={scene} dragLonB={moved ?? undefined} size={w} onDrag={setMoved} theme={theme} />
        )}
      </Measured>
      <div className="lens__side">
        <p className="lens__answer" aria-live="polite">{dialSentence(scene, moved ?? undefined)}</p>
        <div className="field">
          <label htmlFor={`${id}-lon`}>{nameOf(second)} at {inSign(lon)}</label>
          <ScaleInput
            id={`${id}-lon`} min={0} max={359.5} step={0.5} value={lon} divisions={12} major={3}
            labels={["Aries", "Cancer", "Libra", "Capricorn", ""]}
            aria-valuetext={inSign(lon)} onChange={(e) => setMoved(Number(e.target.value))}
          />
        </div>
        <div className="lens__buttons">
          <button type="button" className="btn btn-secondary btn-sm" disabled={moved === null} onClick={() => setMoved(null)}>
            Return {nameOf(second)} to the chart
          </button>
        </div>
        <div className="field">
          <label htmlFor={`${id}-orb`}>Aspects within {orb}° of exact, {rows.length} of {all.length}</label>
          <ScaleInput
            id={`${id}-orb`} min={0} max={ASPECTARIAN_ORB} step={0.5} value={orb} divisions={10} major={5}
            labels={["0°", "5°", "10°"]} onChange={(e) => setOrb(Number(e.target.value))}
          />
        </div>
        <PickTable
          label="Aspects inside the orb" rows={rows} rowId={(r) => `${r.a}-${r.b}`}
          columns={[
            { head: "Pair", cell: (r) => `${nameOf(r.a)} and ${nameOf(r.b)}` },
            { head: "Aspect", cell: (r) => nameOf(r.aspect) },
            { head: "From exact", cell: (r) => arc(r.orb) },
            { head: "Phase", cell: (r) => nameOf(r.phase) },
          ]}
        />
      </div>
    </div>
  );
}
