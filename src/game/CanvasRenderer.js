import { CANVAS_HEIGHT, CANVAS_WIDTH, COLORS } from "./constants.js";

const COLUMN_COUNT = 7;
const BEADS_PER_COLUMN = 5;

export class CanvasRenderer {
  render(context, elapsedTime = 0) {
    context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.drawBackground(context);
    this.drawAbacus(context, elapsedTime);
  }

  drawBackground(context) {
    const background = context.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    background.addColorStop(0, "#18191b");
    background.addColorStop(1, COLORS.background);
    context.fillStyle = background;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    context.strokeStyle = "rgba(255, 255, 255, 0.025)";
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

  drawAbacus(context, elapsedTime) {
    const frame = { x: 118, y: 66, width: 724, height: 408 };
    const glow = 0.12 + Math.sin(elapsedTime / 1800) * 0.025;

    context.save();
    context.shadowColor = `rgba(211, 182, 139, ${glow})`;
    context.shadowBlur = 34;
    context.fillStyle = COLORS.frame;
    this.roundRect(context, frame.x, frame.y, frame.width, frame.height, 15);
    context.fill();
    context.restore();

    context.strokeStyle = COLORS.frameEdge;
    context.lineWidth = 2;
    this.roundRect(context, frame.x, frame.y, frame.width, frame.height, 15);
    context.stroke();

    const inner = { x: 144, y: 92, width: 672, height: 356 };
    context.fillStyle = "#191a1b";
    this.roundRect(context, inner.x, inner.y, inner.width, inner.height, 8);
    context.fill();

    this.drawRail(context, inner.x + 12, 150, inner.width - 24);
    this.drawRail(context, inner.x + 12, 344, inner.width - 24);
    this.drawBeads(context, inner, elapsedTime);
  }

  drawRail(context, x, y, width) {
    const rail = context.createLinearGradient(0, y - 3, 0, y + 4);
    rail.addColorStop(0, COLORS.railHighlight);
    rail.addColorStop(0.45, COLORS.rail);
    rail.addColorStop(1, "#604a35");
    context.fillStyle = rail;
    this.roundRect(context, x, y - 3, width, 7, 3.5);
    context.fill();
  }

  drawBeads(context, inner, elapsedTime) {
    const columnSpacing = inner.width / (COLUMN_COUNT + 1);
    const beadRadius = 19;
    const rowSpacing = 34;

    for (let column = 0; column < COLUMN_COUNT; column += 1) {
      const x = inner.x + columnSpacing * (column + 1);
      const sway = Math.sin(elapsedTime / 2400 + column * 0.7) * 1.5;

      const rod = context.createLinearGradient(x - 2, 0, x + 2, 0);
      rod.addColorStop(0, "#493d30");
      rod.addColorStop(0.5, "#b18d61");
      rod.addColorStop(1, "#493d30");
      context.fillStyle = rod;
      context.fillRect(x - 2, 112, 4, 316);

      for (let bead = 0; bead < BEADS_PER_COLUMN; bead += 1) {
        const y = 202 + bead * rowSpacing + sway;
        this.drawBead(context, x, y, beadRadius);
      }
    }
  }

  drawBead(context, x, y, radius) {
    const bead = context.createRadialGradient(
      x - radius * 0.35,
      y - radius * 0.4,
      radius * 0.12,
      x,
      y,
      radius * 1.1,
    );
    bead.addColorStop(0, "#ead4ad");
    bead.addColorStop(0.38, COLORS.bead);
    bead.addColorStop(1, COLORS.beadShadow);

    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = bead;
    context.fill();
    context.strokeStyle = "rgba(255, 236, 201, 0.28)";
    context.lineWidth = 1;
    context.stroke();

    context.beginPath();
    context.arc(x - radius * 0.34, y - radius * 0.38, radius * 0.16, 0, Math.PI * 2);
    context.fillStyle = "rgba(255, 249, 232, 0.42)";
    context.fill();
  }

  roundRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  }
}
