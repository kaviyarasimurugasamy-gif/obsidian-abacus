const DEFAULT_STEP = 1 / 60;
const DEFAULT_MAX_DELTA = 0.1;
const DEFAULT_MAX_STEPS = 5;

export class GameLoop {
  constructor(update, render, options = {}) {
    if (typeof update !== "function" || typeof render !== "function") {
      throw new TypeError("GameLoop requires update and render callbacks.");
    }

    this.fixedStep = options.fixedStep === undefined ? DEFAULT_STEP : options.fixedStep;
    this.maxDelta = options.maxDelta === undefined ? DEFAULT_MAX_DELTA : options.maxDelta;
    this.maxSteps = options.maxSteps === undefined ? DEFAULT_MAX_STEPS : options.maxSteps;
    if (
      !Number.isFinite(this.fixedStep)
      || !Number.isFinite(this.maxDelta)
      || !Number.isInteger(this.maxSteps)
      || this.fixedStep <= 0
      || this.maxDelta <= 0
      || this.maxSteps < 1
    ) {
      throw new RangeError("GameLoop timing options must be positive.");
    }

    this.update = update;
    this.render = render;
    this.accumulator = 0;
    this.previousTime = null;
    this.frameId = null;
    this.running = false;
    this.boundFrame = (time) => this.frame(time);
  }

  start() {
    if (this.running) {
      return;
    }
    this.running = true;
    this.previousTime = null;
    this.frameId = requestAnimationFrame(this.boundFrame);
  }

  pause() {
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    this.running = false;
    this.previousTime = null;
    this.accumulator = 0;
  }

  stop() {
    this.pause();
  }

  frame(time) {
    this.frameId = null;
    if (!this.running) {
      return;
    }

    const rawDelta = this.previousTime === null ? 0 : (time - this.previousTime) / 1000;
    const frameDelta = Math.min(Math.max(rawDelta, 0), this.maxDelta);
    this.previousTime = time;
    this.accumulator += frameDelta;

    let updateCount = 0;
    while (this.running && this.accumulator >= this.fixedStep && updateCount < this.maxSteps) {
      this.update(this.fixedStep);
      if (!this.running) {
        return;
      }
      this.accumulator -= this.fixedStep;
      updateCount += 1;
    }

    if (!this.running) {
      return;
    }

    if (this.accumulator >= this.fixedStep) {
      this.accumulator %= this.fixedStep;
    }

    this.render(this.accumulator / this.fixedStep, frameDelta);
    if (this.running) {
      this.frameId = requestAnimationFrame(this.boundFrame);
    }
  }
}
