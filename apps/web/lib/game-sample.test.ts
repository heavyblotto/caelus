/**
 * Runs the home page's game-developer example the way the site does, so it
 * cannot rot while the site still builds. Run by scripts/test-web-libs.mjs.
 */
import * as caelus from "caelus";
import * as embedded from "caelus/data-embedded";
import { GAME_SAMPLE } from "./game-sample";
import { execute } from "./runnable-core.mjs";

let checks = 0;
let failures = 0;
function ok(cond: boolean, msg: string) {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${msg}`);
  }
}

const { value } = execute([GAME_SAMPLE], { caelus, "caelus/data-embedded": embedded });
const v = value as Record<string, unknown>;

ok(v.valid === true, "the sample world passes diagnosis");
ok(typeof v.sunAltitudeDeg === "number" && v.sunAltitudeDeg > 0, "the sample instant is daytime");
ok(v.twilightStage === "day", `twilight stage is day, got ${String(v.twilightStage)}`);
ok(typeof v.eclipsesIn30Days === "number" && v.eclipsesIn30Days > 0, "the search finds eclipses");
ok(typeof v.yearlyLight === "number" && v.yearlyLight > 0 && v.yearlyLight < 1, "yearly light is a fraction of full sun");
ok(typeof v.lightLostToEclipses === "number" && v.lightLostToEclipses >= 0, "eclipse loss is reported");

console.log(`game-sample: ${checks} checks, ${failures} failures`);
if (failures) process.exit(1);
