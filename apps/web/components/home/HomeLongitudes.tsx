import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import LongitudeScale from "../motifs/LongitudeScale";
import { fmtStamp, jdAt } from "../../lib/home-now";

const BODIES: Array<[id: string, short: string]> = [
  ["sun", "Su"],
  ["moon", "Mo"],
  ["mercury", "Me"],
  ["venus", "Ve"],
  ["mars", "Ma"],
  ["jupiter", "Ju"],
  ["saturn", "Sa"],
  ["uranus", "Ur"],
  ["neptune", "Ne"],
  ["pluto", "Pl"],
];

let engine: Engine | undefined;

/**
 * Ten bodies on the longitude scale at `at` (epoch milliseconds). The time is
 * appended to `label`. See HomeNow.tsx for why the instant is a prop.
 */
export default function HomeLongitudes({ at, label }: { at: number; label: string }) {
  engine ??= new Engine(embeddedData);
  const jd = jdAt(at);
  const marks = BODIES.map(([id, short]) => ({ id, short, lon: engine!.position(id, jd).lon }));
  return <LongitudeScale marks={marks} numbers={false} label={`${label}, ${fmtStamp(at)}`} />;
}
