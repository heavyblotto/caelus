import { Fragment } from "react";
import {
  BODIES, nakshatra, varga,
  vimshottariDashas, vimshottariAt,
  yogasAt,
  type BodyId,
} from "caelus";
import { GLYPHS } from "caelus-wheel";
import {
  sampleEngine, SAMPLE, SAMPLE_JD, TARGET_JD, jdToDate,
} from "../../lib/sample-chart";
import { DocFigure } from "./DocFigure";

const { lat, lon } = SAMPLE;
const SID = { zodiac: "sidereal:lahiri" } as const;
const sid = (b: BodyId) => sampleEngine.longitude(b, SAMPLE_JD, SID);

/** Each body's nakshatra (Lahiri), its pada and dasha lord, and its navamsa sign. */
export function NakshatraTable() {
  const rows = BODIES.flatMap((b) => {
    const l = sid(b);
    if (!Number.isFinite(l)) return [];
    const n = nakshatra(l);
    return [{ body: b, nak: n.name, pada: n.pada, lord: n.lord, d9: varga(l, 9).sign }];
  });
  return (
    <DocFigure caption={<>Sidereal (Lahiri). Each body&rsquo;s nakshatra and pada, the nakshatra&rsquo;s dasha lord, and its navamsa (D9) sign.</>}>
      <table className="rd doc-table">
        <thead>
          <tr>
            <td /><th scope="col">nakshatra</th><th scope="col">pada</th><th scope="col">lord</th><th scope="col">D9</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.body}>
              <td className="mute">{GLYPHS[r.body] ? `${GLYPHS[r.body]} ` : ""}{r.body}</td>
              <td>{r.nak}</td>
              <td className="mute">p{r.pada}</td>
              <td className="mute">{r.lord}</td>
              <td className="mute">{r.d9}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </DocFigure>
  );
}

/** The Vimshottari mahadasha timeline, with the active maha expanded to antardashas. */
export function DashaTree() {
  const moon = sid("moon");
  const tl = vimshottariDashas(moon, SAMPLE_JD, 2);
  const active = vimshottariAt(sampleEngine, SAMPLE_JD, TARGET_JD);
  return (
    <DocFigure caption={<>Vimshottari dasha from the Moon in {active.moon_nakshatra} (pada {active.moon_pada}). The mahadasha periods over the 120-year cycle; the active one ({active.maha}) is expanded to its antardashas, with the running antar ({active.antar}) marked.</>}>
      <table className="rd doc-table">
        <tbody>
          {tl.dashas.map((m) => {
            const mActive = m.lord === active.maha && m.start <= TARGET_JD && TARGET_JD < m.end;
            return (
              <Fragment key={m.lord}>
                <tr className={mActive ? "is-current" : undefined}>
                  <td>
                    {GLYPHS[m.lord] ?? ""} {m.lord}
                  </td>
                  <td className="mute">{jdToDate(m.start)} → {jdToDate(m.end)}</td>
                  <td className="mute">{mActive ? "mahadasha now" : ""}</td>
                </tr>
                {mActive && m.sub.map((s) => {
                  const sActive = s.lord === active.antar && s.start <= TARGET_JD && TARGET_JD < s.end;
                  return (
                    <tr key={`${m.lord}-${s.lord}`} className={sActive ? "is-sub is-current" : "is-sub"}>
                      <td>
                        {s.lord}
                      </td>
                      <td className="mute">{jdToDate(s.start)} → {jdToDate(s.end)}</td>
                      <td>{sActive ? "antardasha now" : ""}</td>
                    </tr>
                  );
                })}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </DocFigure>
  );
}

/** The classical placement yogas present on the sample rasi chart. */
export function YogasList() {
  const ys = yogasAt(sampleEngine, SAMPLE_JD, lat, lon);
  return (
    <DocFigure caption={<>The placement yogas <code>yogasAt</code> detects on the sample rasi (D1) chart, judged from own-sign / exaltation and whole-sign houses.</>}>
      {ys.length === 0 ? (
        <p>No placement yogas on this chart.</p>
      ) : (
        <table className="rd doc-table">
          <tbody>
            {ys.map((y) => (
              <tr key={y.yoga}>
                <td>{y.yoga}</td>
                <td className="mute">{y.planets.map((p) => `${GLYPHS[p] ?? ""} ${p}`).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </DocFigure>
  );
}
