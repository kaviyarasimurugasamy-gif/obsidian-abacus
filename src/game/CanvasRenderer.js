import {
  ABACUS_LAYOUT,
  BEADS_PER_COLUMN,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  COLORS,
  COLUMN_COUNT,
} from "./constants.js";

export class CanvasRenderer {
  constructor() {
    this.backgroundCanvas = document.createElement("canvas");
    this.backgroundCanvas.width = CANVAS_WIDTH;
    this.backgroundCanvas.height = CANVAS_HEIGHT;
    const backgroundContext = this.backgroundCanvas.getContext("2d");
    if (!backgroundContext) {
      throw new Error("A 2D context could not be created for the cached game background.");
    }
    this.drawBackground(backgroundContext);
  }

  render(context, elapsedTime = 0, counts = [], options = {}) {
    if (options.clear !== false) {
      context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }
    if (options.drawBackground !== false) {
      context.drawImage(this.backgroundCanvas, 0, 0);
    }
    this.drawAbacus(context, elapsedTime, counts, options.selectedColumn);
  }

  drawBackground(context) {
    const background = context.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    background.addColorStop(0, "#141116");
    background.addColorStop(0.52, "#0b0d11");
    background.addColorStop(1, COLORS.background);
    context.fillStyle = background;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const emberGlow = context.createRadialGradient(170, 450, 8, 170, 450, 390);
    emberGlow.addColorStop(0, "rgba(255, 91, 48, 0.12)");
    emberGlow.addColorStop(1, "rgba(255, 91, 48, 0)");
    context.fillStyle = emberGlow;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const crystalGlow = context.createRadialGradient(810, 85, 5, 810, 85, 350);
    crystalGlow.addColorStop(0, "rgba(89, 205, 220, 0.09)");
    crystalGlow.addColorStop(1, "rgba(89, 205, 220, 0)");
    context.fillStyle = crystalGlow;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    context.strokeStyle = "rgba(178, 191, 194, 0.035)";
    context.lineWidth = 1;
    for (let x = 0; x <= CANVAS_WIDTH; x += 48) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, CANVAS_HEIGHT);
      context.stroke();
    }
    for (let y = 0; y <= CANVAS_HEIGHT; y += 48) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(CANVAS_WIDTH, y);
      context.stroke();
    }
  }

  drawAbacus(context, elapsedTime, counts, selectedColumn) {
    const frame = ABACUS_LAYOUT.frame;
    const glow = 0.12 + Math.sin(elapsedTime / 1800) * 0.025;

    context.save();
    context.shadowColor = `rgba(255, 108, 57, ${glow})`;
    context.shadowBlur = 34;
    context.fillStyle = COLORS.frame;
    this.roundRect(context, frame.x, frame.y, frame.width, frame.height, 15);
    context.fill();
    context.restore();

    const frameEdge = context.createLinearGradient(frame.x, frame.y, frame.x + frame.width, frame.y + frame.height);
    frameEdge.addColorStop(0, "rgba(255, 149, 83, 0.48)");
    frameEdge.addColorStop(0.48, COLORS.frameEdge);
    frameEdge.addColorStop(1, "rgba(109, 200, 210, 0.34)");
    context.strokeStyle = frameEdge;
    context.lineWidth = 2;
    this.roundRect(context, frame.x, frame.y, frame.width, frame.height, 15);
    context.stroke();

    const inner = ABACUS_LAYOUT.inner;
    context.fillStyle = "#0d1013";
    this.roundRect(context, inner.x, inner.y, inner.width, inner.height, 8);
    context.fill();

    this.drawRail(context, inner.x + 12, 150, inner.width - 24);
    this.drawRail(context, inner.x + 12, 344, inner.width - 24);
    this.drawBeads(context, inner, elapsedTime, counts, selectedColumn);
  }

  drawRail(context, x, y, width) {
    const rail = context.createLinearGradient(0, y - 3, 0, y + 4);
    rail.addColorStop(0, "#ffd28c");
    rail.addColorStop(0.45, COLORS.rail);
    rail.addColorStop(1, "#43221c");
    context.fillStyle = rail;
    this.roundRect(context, x, y - 3, width, 7, 3.5);
    context.fill();

    context.save();
    context.shadowColor = "rgba(255, 111, 58, 0.45)";
    context.shadowBlur = 9;
    context.fillStyle = "rgba(255, 164, 87, 0.7)";
    for (const capX of [x + 5, x + width - 5]) {
      context.beginPath();
      context.arc(capX, y, 2, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  drawBeads(context, inner, elapsedTime, counts, selectedColumn) {
    const columnSpacing = inner.width / (COLUMN_COUNT + 1);
    const beadRadius = 19;
    const rowSpacing = ABACUS_LAYOUT.beadSpacing;

    for (let column = 0; column < COLUMN_COUNT; column += 1) {
      const x = inner.x + columnSpacing * (column + 1);
      const sway = Math.sin(elapsedTime / 2400 + column * 0.7) * 1.5;

      if (column === selectedColumn) {
        context.save();
        context.strokeStyle = "rgba(120, 229, 238, 0.25)";
        context.shadowColor = COLORS.crystal;
        context.shadowBlur = 12;
        this.roundRect(context, x - 29, 181, 58, 174, 8);
        context.stroke();
        context.restore();
      }

      const rod = context.createLinearGradient(x - 2, 0, x + 2, 0);
      rod.addColorStop(0, COLORS.crystalShadow);
      rod.addColorStop(0.5, COLORS.crystal);
      rod.addColorStop(1, COLORS.crystalShadow);
      context.fillStyle = rod;
      context.fillRect(
        x - 2,
        ABACUS_LAYOUT.rodTop,
        4,
        ABACUS_LAYOUT.rodBottom - ABACUS_LAYOUT.rodTop,
      );

      context.save();
      context.globalAlpha = 0.28;
      context.shadowColor = COLORS.crystal;
      context.shadowBlur = 7;
      context.fillStyle = COLORS.crystal;
      context.beginPath();
      context.arc(x, 112, 2.5, 0, Math.PI * 2);
      context.fill();
      context.restore();

      for (let bead = 0; bead < BEADS_PER_COLUMN; bead += 1) {
        const y = ABACUS_LAYOUT.beadStartY + bead * rowSpacing + sway;
        const active = bead >= BEADS_PER_COLUMN - (counts[column] || 0);
        this.drawBead(context, x, y, beadRadius, active);
      }
    }
  }

  drawBead(context, x, y, radius, active) {
    const baseColor = active ? COLORS.bead : COLORS.inactiveBead;
    const shadowColor = active ? COLORS.beadShadow : COLORS.inactiveBeadShadow;
    const bead = context.createRadialGradient(
      x - radius * 0.35,
      y - radius * 0.4,
      radius * 0.12,
      x,
      y,
      radius * 1.1,
    );
    bead.addColorStop(0, active ? "#fff0c8" : "#b2c2c2");
    bead.addColorStop(0.38, baseColor);
    bead.addColorStop(1, shadowColor);

    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = bead;
    context.fill();
    context.strokeStyle = active ? "rgba(255, 222, 169, 0.42)" : "rgba(160, 194, 198, 0.18)";
    context.lineWidth = 1;
    context.stroke();

    if (active) {
      context.beginPath();
      context.arc(x - radius * 0.34, y - radius * 0.38, radius * 0.16, 0, Math.PI * 2);
      context.fillStyle = "rgba(255, 249, 232, 0.52)";
      context.fill();
    }
  }

  roundRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  }
}
