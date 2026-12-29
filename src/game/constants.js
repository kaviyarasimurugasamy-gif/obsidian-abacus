export const CANVAS_WIDTH = 960;
export const CANVAS_HEIGHT = 540;
export const COLUMN_COUNT = 7;
export const BEADS_PER_COLUMN = 5;
export const ABACUS_LAYOUT = Object.freeze({
  frame: Object.freeze({ x: 118, y: 66, width: 724, height: 408 }),
  inner: Object.freeze({ x: 144, y: 92, width: 672, height: 356 }),
  rodTop: 112,
  rodBottom: 428,
  upperRailY: 150,
  lowerRailY: 344,
  beadRadius: 12,
  beadSpacing: 36,
  activeOffset: 12,
});

export const COLORS = {
  background: "#090b0e",
  frame: "#17171a",
  frameEdge: "#5b3928",
  rail: "#9b542b",
  railHighlight: "#f0b968",
  bead: "#e8a94f",
  beadShadow: "#6d321f",
  crystal: "#78dce7",
  crystalShadow: "#183f48",
  inactiveBead: "#506269",
  inactiveBeadShadow: "#18242a",
};
