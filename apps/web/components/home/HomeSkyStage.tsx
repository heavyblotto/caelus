"use client";

import { useEffect } from "react";
import { DerivationFigure, HOME_DERIVATION_STATIONS, STEP_HINTS } from "caelus-widgets/derivation";
import type { DerivationScene } from "caelus-widgets/derivation";
import { Measured } from "caelus-widgets/measured";
import { StepConsole, useJourney } from "caelus-widgets/step-console";
import { labelScaleFor, type WheelTheme } from "caelus-wheel";
import type { SkyPlate } from "./skyPlates";

const PLAY_MS = 11000;

/** The local sky folding, step by step, into the flat chart wheel drawn for the same moment. */
export default function HomeSkyStage({ scene, openingAim, plate, t, onScrub, theme }: {
  scene: DerivationScene;
  openingAim: { az: number; alt: number };
  plate?: SkyPlate;
  t: number;
  onScrub: (t: number) => void;
  theme?: Partial<WheelTheme>;
}) {
  const { playing, play, stop } = useJourney(t, onScrub, PLAY_MS);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) onScrub(1);
    // Once, as the figure opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="home-sky">
      <Measured max={720} className="home-sky__stage">
        {(w) => (
          <>
            {plate && (
              <img
                className="home-sky__plate"
                src={plate.src}
                alt=""
                style={{ opacity: Math.max(0, 1 - Math.max(0, t - 0.2) * 5) }}
              />
            )}
            {/* Over the photograph the drawing is light; on the page it is ink. */}
            <div data-over-photo={plate && t < 0.3 ? "" : undefined}>
            <DerivationFigure
              scene={scene}
              t={t}
              size={w}
              openingAim={openingAim}
              overlays
              theme={theme && { ...theme, labelScale: labelScaleFor(w, t >= 1 ? undefined : 0.022) }}
            />
            </div>
          </>
        )}
      </Measured>
      <StepConsole
        t={t}
        stations={HOME_DERIVATION_STATIONS}
        hints={STEP_HINTS}
        label="From the sky to the chart wheel"
        playing={playing}
        onPlay={play}
        onStop={stop}
        onChange={onScrub}
      />
    </div>
  );
}
