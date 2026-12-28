/**
 * caelus-widgets - the interactive house comparator.
 *
 * Split from the scene/figure module because this component calls
 * hooks; hosts with React Server Components import the scene module
 * server-side and this one across a client boundary.
 *
 * Beside the wheel: a list of house systems, with the ones that are not
 * defined at the working latitude marked, a pair of buttons that move the
 * birthplace north or south, one sentence on what changes, and the cusps
 * against the reference system. Latitude is params in, scene out through the
 * host's `getEngine` loader, never widget-side maths.
 */
import type { ReactElement } from "react";
import { useEffect, useState } from "react";
import { HOUSE_SYSTEMS, type Engine, type HouseSystem } from "caelus";
import { labelScaleFor, type WheelTheme } from "caelus-wheel";
import {
  deriveComparator, HouseComparatorFigure, type HouseComparatorScene,
} from "./house-comparator.js";
import { Measured } from "./measured.js";
import { capital, inSign, listOf, nameOf, theName } from "./names.js";
import { SelectField } from "./tool.js";

/** The latitude step; a few presses reach the polar circle. */
const NUDGE_LAT = 10;

export interface HouseComparatorProps {
  scene: HouseComparatorScene;
  size?: number;
  /** Async engine loader; enables the latitude buttons. The tier loads
   *  on first use, not on render. */
  getEngine?: () => Promise<Engine>;
  /** Wheel theme; defaults to the plate theme. */
  theme?: Partial<WheelTheme>;
}

/** What changes between the reference and the chosen system, in one sentence. */
export function compareSentence(scene: HouseComparatorScene, system: HouseSystem): string {
  const sel = scene.systems.find((s) => s.id === system) ?? scene.systems[0];
  const ref = scene.systems.find((s) => s.id === scene.reference) ?? scene.systems[0];
  if (sel.fellBack) {
    return `${nameOf(sel.id)} houses are not defined at this latitude, so the engine uses ${nameOf(sel.fellBack).toLowerCase()} houses.`;
  }
  if (sel.id === ref.id) return `This chart uses ${nameOf(ref.id)} houses. Choose another system to compare.`;
  const n = moved(scene, system).length;
  return `${n === 0 ? "No body changes" : n === 1 ? "One body changes" : `${n} bodies change`} house from ${nameOf(ref.id)} to ${nameOf(sel.id)}.`;
}

/** The bodies that change house, left out when the system is not defined. */
function moved(scene: HouseComparatorScene, system: HouseSystem): Array<{ id: string; from: number; to: number }> {
  const sel = scene.systems.find((s) => s.id === system);
  const ref = scene.systems.find((s) => s.id === scene.reference);
  if (!sel || !ref || sel.fellBack) return [];
  return Object.keys(sel.houses)
    .filter((b) => b !== "mean_node" && ref.houses[b] !== undefined && sel.houses[b] !== ref.houses[b])
    .map((id) => ({ id, from: ref.houses[id], to: sel.houses[id] }));
}

/** Each of those bodies with its two houses: `Mercury from house 10 to 11`. */
export function movesText(scene: HouseComparatorScene, system: HouseSystem): string {
  const moves = moved(scene, system).map((m) => `${theName(m.id)} from house ${m.from} to ${m.to}`);
  return moves.length ? `${capital(listOf(moves))}.` : "";
}

export function HouseComparator({
  scene, size = 460, getEngine, theme,
}: HouseComparatorProps): ReactElement {
  const [system, setSystem] = useState<HouseSystem>(
    scene.params.compare ?? scene.reference,
  );
  const [dLat, setDLat] = useState(0);
  const [live, setLive] = useState<HouseComparatorScene | null>(null);

  useEffect(() => {
    if (!getEngine || dLat === 0) {
      setLive(null);
      return;
    }
    let stale = false;
    getEngine()
      .then((eng) => {
        const p = scene.params;
        const s = deriveComparator(eng, {
          ...p,
          place: { ...p.place, latDeg: Math.max(-89.9, Math.min(89.9, p.place.latDeg + dLat)) },
        });
        if (!stale) setLive(s);
      })
      .catch(() => {
        if (!stale) setLive(null);
      });
    return () => {
      stale = true;
    };
  }, [dLat, getEngine, scene]);

  const base = live ?? scene;
  const lat = Math.max(-89.9, Math.min(89.9, scene.params.place.latDeg + dLat));
  const sel = base.systems.find((s) => s.id === system) ?? base.systems[0];
  const ref = base.systems.find((s) => s.id === base.reference) ?? base.systems[0];
  const both = sel.id !== ref.id;

  return (
    <div className="lens">
      <Measured max={size} className="lens__figure">
        {(w) => (
          <HouseComparatorFigure
            scene={base} system={system} size={w} labels={w < 420 ? "active" : "full"}
            theme={theme && { ...theme, labelScale: labelScaleFor(w) }}
          />
        )}
      </Measured>
      <div className="lens__side">
        <div className="lens__controls">
          <SelectField
            label="House system" value={system} onChange={setSystem}
            options={HOUSE_SYSTEMS.map((id) => ({
              id,
              label: `${nameOf(id)}${base.systems.find((s) => s.id === id)?.fellBack ? ", not defined here" : ""}`,
            }))}
          />
          {getEngine && (
            <div className="field" role="group" aria-label="Latitude">
              <span className="field__label">Latitude, {Math.abs(lat).toFixed(1)}° {lat < 0 ? "south" : "north"}</span>
              <div className="lens__buttons">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDLat((d) => d - NUDGE_LAT)}>
                  {NUDGE_LAT}° south
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDLat((d) => d + NUDGE_LAT)}>
                  {NUDGE_LAT}° north
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={dLat === 0} onClick={() => setDLat(0)}>
                  Reset
                </button>
              </div>
            </div>
          )}
        </div>
        <p className="lens__answer" aria-live="polite">{compareSentence(base, system)}</p>
        {movesText(base, system) && <p>{movesText(base, system)}</p>}
        <table>
          <thead>
            <tr>
              <th scope="col">House</th>
              <th scope="col">{nameOf(sel.id)}</th>
              {both && <th scope="col">{nameOf(ref.id)}</th>}
            </tr>
          </thead>
          <tbody>
            {sel.cusps.map((c, k) => (
              <tr key={k}>
                <th scope="row">{k + 1}</th>
                <td>{inSign(c)}</td>
                {both && <td>{inSign(ref.cusps[k])}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
