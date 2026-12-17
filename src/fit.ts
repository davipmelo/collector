// Where the single view puts an image: ZoomImage draws with it and the opening flight (hero.ts)
// lands on it, so both must use the same numbers.

/** Empty space around the image, px. */
const MARGIN = 24;
/** Space kept free under it for the bar at the bottom (16 + 40 tall + 12 of air). */
const BAR = 68;

/** The scale at which the image fits, never larger than its real size. `bar`: the bar is showing. */
export function fitScale(boxW: number, boxH: number, nw: number, nh: number, bar: boolean) {
  return Math.min((boxW - 2 * MARGIN) / nw, (boxH - MARGIN - (bar ? BAR : MARGIN)) / nh, 1);
}

/** How far above the middle the image sits, to clear the bar. An image as tall as the stage is centered. */
export function fitLift(boxH: number, h: number, bar: boolean) {
  return bar ? Math.min((BAR - MARGIN) / 2, Math.max(0, (boxH - h) / 2)) : 0;
}
