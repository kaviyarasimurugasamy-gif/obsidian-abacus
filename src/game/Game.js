import {
  BEADS_PER_COLUMN,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  COLUMN_COUNT,
} from "./constants.js";
import { CanvasRenderer } from "./CanvasRenderer.js";

export class Game {
  constructor(canvas, onChange = () => {}) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    if (!this.context) {
      throw new Error("A 2D canvas context could not be created.");
    }

    this.renderer = new CanvasRenderer();
    this.onChange = onChange;
    this.counts = Array(COLUMN_COUNT).fill(0);
    this.focusedColumn = 0;
    this.animationEnabled = true;
    this.frameId = null;
    this.startedAt = 0;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.handlePointerDown = (event) => this.onPointerDown(event);
    this.handleKeyDown = (event) => this.onKeyDown(event);
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    this.canvas.addEventListener("keydown", this.handleKeyDown);
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  start() {
    if (this.frameId !== null) {
      return;
    }

    this.startedAt = performance.now();
    this.frameId = requestAnimationFrame((time) => this.tick(time));
  }

  stop() {
    this.pause();
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("keydown", this.handleKeyDown);
  }

  pause() {
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
  }

  setAnimationEnabled(enabled) {
    this.animationEnabled = enabled;
    this.render(performance.now());
  }

  adjustColumn(column) {
    if (!Number.isInteger(column) || column < 0 || column >= COLUMN_COUNT) {
      throw new RangeError(`Abacus column must be between 0 and ${COLUMN_COUNT - 1}.`);
    }

    this.focusedColumn = column;
    this.counts[column] = (this.counts[column] + 1) % (BEADS_PER_COLUMN + 1);
    this.canvas.setAttribute(
      "aria-label",
      `Interactive abacus. Focused rod ${column + 1} of ${COLUMN_COUNT}. Use Enter or Space to add a crystal.`,
    );
    this.onChange(this.getBoardState());
    this.render(performance.now());
  }

  clearBoard() {
    this.counts.fill(0);
    this.onChange(this.getBoardState());
    this.render(performance.now());
  }

  getBoardState() {
    return {
      counts: [...this.counts],
      total: this.counts.reduce((sum, count) => sum + count, 0),
    };
  }

  onPointerDown(event) {
    const bounds = this.canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) {
      return;
    }

    const x = ((event.clientX - bounds.left) / bounds.width) * CANVAS_WIDTH;
    const y = ((event.clientY - bounds.top) / bounds.height) * CANVAS_HEIGHT;
    if (y < 110 || y > 430) {
      return;
    }

    const innerLeft = 144;
    const spacing = 672 / (COLUMN_COUNT + 1);
    const column = Math.round((x - innerLeft - spacing) / spacing);
    const center = innerLeft + spacing * (column + 1);
    if (column >= 0 && column < COLUMN_COUNT && Math.abs(center - x) <= spacing / 2) {
      this.adjustColumn(column);
    }
  }

  onKeyDown(event) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      this.focusedColumn = (this.focusedColumn + direction + COLUMN_COUNT) % COLUMN_COUNT;
      this.canvas.setAttribute(
        "aria-label",
        `Interactive abacus. Focused rod ${this.focusedColumn + 1} of ${COLUMN_COUNT}. Use Enter or Space to add a crystal.`,
      );
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.adjustColumn(this.focusedColumn);
    }
  }

  resize() {
    const bounds = this.canvas.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) {
      return;
    }

    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(bounds.width * pixelRatio);
    this.canvas.height = Math.round(bounds.height * pixelRatio);
    this.context.setTransform(
      this.canvas.width / CANVAS_WIDTH,
      0,
      0,
      this.canvas.height / CANVAS_HEIGHT,
      0,
      0,
    );
    this.render(performance.now());
  }

  tick(time) {
    this.render(time);
    this.frameId = requestAnimationFrame((nextTime) => this.tick(nextTime));
  }

  render(time) {
    const systemReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const elapsedTime = this.animationEnabled && !systemReducedMotion
      ? time - this.startedAt
      : 0;
    this.renderer.render(this.context, elapsedTime, this.counts);
  }
}
