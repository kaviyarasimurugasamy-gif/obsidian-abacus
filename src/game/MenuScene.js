import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./constants.js";
import { CanvasRenderer } from "./CanvasRenderer.js";

const MENU_BEADS = [4, 2, 5, 3, 4, 2, 5];
const PARTICLE_COUNT = 58;

export class MenuScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    if (!this.context) {
      throw new Error("A 2D canvas context could not be created for the main menu.");
    }

    this.renderer = new CanvasRenderer();
    this.particles = Array.from({ length: PARTICLE_COUNT }, (_, index) => ({
      x: Math.random() * CANVAS_WIDTH,
      y: Math.random() * CANVAS_HEIGHT,
      radius: 0.7 + Math.random() * 1.8,
      speed: 0.0004 + Math.random() * 0.0011,
      drift: 6 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
      color: index % 6 === 0 ? "#78e5ee" : index % 3 === 0 ? "#ff663b" : "#f3bd69",
    }));
    this.frameId = null;
    this.startedAt = performance.now();
    this.animationEnabled = true;
    this.active = false;
    this.motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.handleMotionPreferenceChange = () => this.updateLoopState();
    this.motionPreference.addEventListener("change", this.handleMotionPreferenceChange);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  start() {
    if (this.active) {
      return;
    }
    this.active = true;
    this.startedAt = performance.now();
    this.updateLoopState();
  }

  pause() {
    this.active = false;
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
  }

  stop() {
    this.pause();
    this.resizeObserver.disconnect();
    this.motionPreference.removeEventListener("change", this.handleMotionPreferenceChange);
  }

  setAnimationEnabled(enabled) {
    this.animationEnabled = enabled;
    this.updateLoopState();
  }

  updateLoopState() {
    if (this.active && this.animationEnabled && !this.motionPreference.matches) {
      if (this.frameId === null) {
        this.startedAt = performance.now();
        this.frameId = requestAnimationFrame((time) => this.tick(time));
      }
      return;
    }

    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    this.render(performance.now());
  }

  resize() {
    const bounds = this.canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) {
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
    this.frameId = null;
    if (!this.active || !this.animationEnabled || this.motionPreference.matches) {
      this.render(time);
      return;
    }
    this.render(time);
    this.frameId = requestAnimationFrame((nextTime) => this.tick(nextTime));
  }

  render(time) {
    const systemReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const elapsedTime = this.animationEnabled && !systemReducedMotion
      ? time - this.startedAt
      : 0;
    this.context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.drawParticles(elapsedTime);
    this.renderer.render(this.context, elapsedTime, MENU_BEADS, {
      clear: false,
      drawBackground: false,
    });
    this.drawForegroundSparks(elapsedTime);
  }

  drawParticles(elapsedTime) {
    for (const particle of this.particles) {
      const x = particle.x + Math.sin(elapsedTime * particle.speed + particle.phase) * particle.drift;
      const y = (
        (particle.y - elapsedTime * particle.speed * particle.drift) % CANVAS_HEIGHT
        + CANVAS_HEIGHT
      ) % CANVAS_HEIGHT;
      const shimmer = this.animationEnabled
        ? 0.45 + (Math.sin(elapsedTime * particle.speed * 2 + particle.phase) + 1) * 0.22
        : 0.5;
      this.context.globalAlpha = shimmer;
      this.context.fillStyle = particle.color;
      this.context.shadowColor = particle.color;
      this.context.shadowBlur = particle.radius * 5;
      this.context.beginPath();
      this.context.arc(x, y, particle.radius, 0, Math.PI * 2);
      this.context.fill();
    }
    this.context.globalAlpha = 1;
    this.context.shadowBlur = 0;
  }

  drawForegroundSparks(elapsedTime) {
    for (let index = 0; index < 8; index += 1) {
      const phase = index * 1.7;
      const x = 170 + index * 91 + Math.sin(elapsedTime * 0.001 + phase) * 13;
      const y = (
        (500 - elapsedTime * (0.008 + (index % 3) * 0.002) + phase * 70) % CANVAS_HEIGHT
        + CANVAS_HEIGHT
      ) % CANVAS_HEIGHT;
      this.context.globalAlpha = 0.28 + (index % 3) * 0.12;
      this.context.fillStyle = index % 4 === 0 ? "#78e5ee" : "#ff9a4f";
      this.context.beginPath();
      this.context.arc(x, y, 1.2 + (index % 2) * 0.5, 0, Math.PI * 2);
      this.context.fill();
    }
    this.context.globalAlpha = 1;
  }
}
