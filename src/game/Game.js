import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./constants.js";
import { CanvasRenderer } from "./CanvasRenderer.js";

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    if (!this.context) {
      throw new Error("A 2D canvas context could not be created.");
    }

    this.renderer = new CanvasRenderer();
    this.frameId = null;
    this.startedAt = 0;
    this.resizeObserver = new ResizeObserver(() => this.resize());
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
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    this.resizeObserver.disconnect();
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
      (this.canvas.width / CANVAS_WIDTH),
      0,
      0,
      (this.canvas.height / CANVAS_HEIGHT),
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
    const elapsedTime = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : time - this.startedAt;
    this.renderer.render(this.context, elapsedTime);
  }
}
