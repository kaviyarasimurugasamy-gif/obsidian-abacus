import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./constants.js";
import { CanvasRenderer } from "./CanvasRenderer.js";
import { EXPLORER_OBSTACLES, Explorer } from "./Explorer.js";

const MENU_BEADS = [4, 2, 5, 3, 4, 2, 5];
const PARTICLE_COUNT = 42;
const ASH_COUNT = 22;
const ASH_BANDS = [
  { x: 0, y: 0, width: CANVAS_WIDTH, height: 58 },
  { x: 0, y: CANVAS_HEIGHT - 58, width: CANVAS_WIDTH, height: 58 },
  { x: 0, y: 58, width: 112, height: CANVAS_HEIGHT - 116 },
  { x: CANVAS_WIDTH - 112, y: 58, width: 112, height: CANVAS_HEIGHT - 116 },
];
const KEY_DIRECTIONS = {
  arrowup: "up",
  w: "up",
  arrowdown: "down",
  s: "down",
  arrowleft: "left",
  a: "left",
  arrowright: "right",
  d: "right",
};

export class MenuScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    if (!this.context) {
      throw new Error("A 2D canvas context could not be created for the main menu.");
    }

    this.renderer = new CanvasRenderer();
    this.explorer = new Explorer();
    this.menuScreen = canvas.closest(".menu-screen");
    if (!this.menuScreen) {
      throw new Error('The menu canvas must be inside a ".menu-screen" element.');
    }
    this.pressedKeys = new Set();
    this.pointerDirections = new Map();
    this.tapDirections = new Map();
    this.tapTimeouts = new Set();
    this.directionControls = document.querySelector("#explorer-controls");
    if (!this.directionControls) {
      throw new Error('The explorer direction controls "#explorer-controls" were not found.');
    }
    this.particles = Array.from({ length: PARTICLE_COUNT }, (_, index) => ({
      x: Math.random() * CANVAS_WIDTH,
      y: Math.random() * CANVAS_HEIGHT,
      radius: 0.7 + Math.random() * 1.8,
      speed: 0.0004 + Math.random() * 0.0011,
      drift: 6 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
      color: index % 6 === 0 ? "#78e5ee" : index % 3 === 0 ? "#ff663b" : "#f3bd69",
    }));
    this.ashParticles = Array.from({ length: ASH_COUNT }, () => {
      const band = ASH_BANDS[Math.floor(Math.random() * ASH_BANDS.length)];
      return {
        minX: band.x,
        minY: band.y,
        width: band.width,
        height: band.height,
        x: band.x + Math.random() * band.width,
        y: band.y + Math.random() * band.height,
        radius: 0.45 + Math.random() * 0.85,
        speed: 2 + Math.random() * 5,
        drift: 2 + Math.random() * 8,
        phase: Math.random() * Math.PI * 2,
      };
    });
    this.frameId = null;
    this.startedAt = performance.now();
    this.lastFrameTime = this.startedAt;
    this.animationEnabled = true;
    this.active = false;
    this.handleKeyDown = (event) => this.onKeyDown(event);
    this.handleKeyUp = (event) => this.onKeyUp(event);
    this.handleWindowBlur = () => this.clearInput();
    this.handlePointerDown = (event) => this.onDirectionPointerDown(event);
    this.handlePointerEnd = (event) => this.onDirectionPointerEnd(event);
    this.handleDirectionClick = (event) => this.onDirectionClick(event);
    this.handleParallaxMove = (event) => this.onParallaxMove(event);
    this.handleParallaxLeave = () => this.resetParallax();
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleWindowBlur);
    this.directionControls.addEventListener("pointerdown", this.handlePointerDown);
    this.directionControls.addEventListener("click", this.handleDirectionClick);
    this.menuScreen.addEventListener("pointermove", this.handleParallaxMove);
    this.menuScreen.addEventListener("pointerleave", this.handleParallaxLeave);
    window.addEventListener("pointerup", this.handlePointerEnd);
    window.addEventListener("pointercancel", this.handlePointerEnd);
    this.motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.handleMotionPreferenceChange = () => {
      if (!this.isAmbientMotionEnabled()) {
        this.resetParallax();
      }
      this.updateLoopState();
    };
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
    this.lastFrameTime = this.startedAt;
    this.updateLoopState();
  }

  pause() {
    this.active = false;
    this.clearInput();
    this.resetParallax();
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
  }

  stop() {
    this.pause();
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleWindowBlur);
    this.directionControls.removeEventListener("pointerdown", this.handlePointerDown);
    this.directionControls.removeEventListener("click", this.handleDirectionClick);
    window.removeEventListener("pointerup", this.handlePointerEnd);
    window.removeEventListener("pointercancel", this.handlePointerEnd);
    this.menuScreen.removeEventListener("pointermove", this.handleParallaxMove);
    this.menuScreen.removeEventListener("pointerleave", this.handleParallaxLeave);
    this.resizeObserver.disconnect();
    this.motionPreference.removeEventListener("change", this.handleMotionPreferenceChange);
  }

  setAnimationEnabled(enabled) {
    this.animationEnabled = enabled;
    if (!enabled) {
      this.resetParallax();
    }
    this.updateLoopState();
  }

  updateLoopState() {
    if (this.shouldRunLoop()) {
      if (this.frameId === null) {
        this.lastFrameTime = performance.now();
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
    if (!this.active) {
      this.render(time);
      return;
    }

    const deltaTime = Math.min(Math.max((time - this.lastFrameTime) / 1000, 0), 0.05);
    this.lastFrameTime = time;
    this.explorer.update(deltaTime, this.getDirection(), this.isAmbientMotionEnabled());
    this.render(time);
    if (this.shouldRunLoop()) {
      this.frameId = requestAnimationFrame((nextTime) => this.tick(nextTime));
    }
  }

  render(time) {
    const elapsedTime = this.isAmbientMotionEnabled()
      ? time - this.startedAt
      : 0;
    this.context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.drawParticles(elapsedTime);
    this.renderer.render(this.context, elapsedTime, MENU_BEADS, {
      clear: false,
      drawBackground: false,
    });
    this.drawAsh(elapsedTime);
    this.drawQuarryRocks();
    this.explorer.render(this.context, elapsedTime / 1000, this.isAmbientMotionEnabled());
    this.drawForegroundSparks(elapsedTime);
  }

  drawAsh(elapsedTime) {
    this.context.save();
    this.context.fillStyle = "#d6c9b8";
    for (const ash of this.ashParticles) {
      const horizontal = (
        (ash.x - ash.minX + Math.sin(elapsedTime * 0.00017 + ash.phase) * ash.drift) % ash.width
        + ash.width
      ) % ash.width;
      const vertical = (
        (ash.y - ash.minY - elapsedTime * 0.001 * ash.speed) % ash.height
        + ash.height
      ) % ash.height;
      this.context.globalAlpha = 0.08 + (Math.sin(elapsedTime * 0.001 + ash.phase) + 1) * 0.035;
      this.context.beginPath();
      this.context.ellipse(
        ash.minX + horizontal,
        ash.minY + vertical,
        ash.radius * 1.6,
        ash.radius * 0.65,
        -0.35,
        0,
        Math.PI * 2,
      );
      this.context.fill();
    }
    this.context.restore();
  }

  shouldRunLoop() {
    return this.active && (this.isAmbientMotionEnabled() || this.explorer.isMoving);
  }

  isAmbientMotionEnabled() {
    return this.animationEnabled && !this.motionPreference.matches;
  }

  onParallaxMove(event) {
    if (!this.active || event.pointerType !== "mouse" || !this.isAmbientMotionEnabled()) {
      return;
    }
    const bounds = this.menuScreen.getBoundingClientRect();
    const horizontal = (event.clientX - bounds.left) / bounds.width - 0.5;
    const vertical = (event.clientY - bounds.top) / bounds.height - 0.5;
    for (const [layer, depth] of [["far", 5], ["glass", 10], ["near", 16]]) {
      this.menuScreen.style.setProperty(`--quarry-${layer}-x`, `${-horizontal * depth}px`);
      this.menuScreen.style.setProperty(`--quarry-${layer}-y`, `${-vertical * depth * 0.45}px`);
    }
  }

  resetParallax() {
    for (const layer of ["far", "glass", "near"]) {
      this.menuScreen.style.setProperty(`--quarry-${layer}-x`, "0px");
      this.menuScreen.style.setProperty(`--quarry-${layer}-y`, "0px");
    }
  }

  onKeyDown(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!this.active || (target && target.closest("input, textarea, select, [contenteditable='true']"))) {
      return;
    }

    const key = event.key.toLowerCase();
    if (!KEY_DIRECTIONS[key]) {
      return;
    }
    if (key.startsWith("arrow")) {
      event.preventDefault();
    }
    this.pressedKeys.add(key);
    this.syncExplorerInput();
  }

  onKeyUp(event) {
    if (this.pressedKeys.delete(event.key.toLowerCase())) {
      this.syncExplorerInput();
    }
  }

  onDirectionPointerDown(event) {
    const target = event.target instanceof Element ? event.target : null;
    const button = target && target.closest("[data-explorer-direction]");
    if (!button || !this.active) {
      return;
    }
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    this.pointerDirections.set(event.pointerId, button.dataset.explorerDirection);
    this.syncExplorerInput();
  }

  onDirectionPointerEnd(event) {
    if (this.pointerDirections.delete(event.pointerId)) {
      this.syncExplorerInput();
    }
  }

  onDirectionClick(event) {
    if (event.detail !== 0 || !this.active) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const button = target && target.closest("[data-explorer-direction]");
    if (!button) {
      return;
    }

    const direction = button.dataset.explorerDirection;
    const previousTimeout = this.tapDirections.get(direction);
    if (previousTimeout) {
      window.clearTimeout(previousTimeout);
      this.tapTimeouts.delete(previousTimeout);
    }
    const timeout = window.setTimeout(() => {
      this.tapDirections.delete(direction);
      this.tapTimeouts.delete(timeout);
      this.syncExplorerInput();
    }, 180);
    this.tapDirections.set(direction, timeout);
    this.tapTimeouts.add(timeout);
    this.syncExplorerInput();
  }

  getDirection() {
    const directions = new Set([
      ...[...this.pressedKeys].map((key) => KEY_DIRECTIONS[key]),
      ...this.pointerDirections.values(),
      ...this.tapDirections.keys(),
    ]);
    return {
      x: Number(directions.has("right")) - Number(directions.has("left")),
      y: Number(directions.has("down")) - Number(directions.has("up")),
    };
  }

  syncExplorerInput() {
    this.explorer.update(0, this.getDirection(), this.isAmbientMotionEnabled());
    this.updateLoopState();
  }

  clearInput() {
    this.pressedKeys.clear();
    this.pointerDirections.clear();
    this.tapDirections.clear();
    for (const timeout of this.tapTimeouts) {
      window.clearTimeout(timeout);
    }
    this.tapTimeouts.clear();
    this.explorer.stop();
    this.updateLoopState();
  }

  drawQuarryRocks() {
    for (const rock of EXPLORER_OBSTACLES) {
      const { x, y, width, height } = rock;
      this.context.save();
      this.context.shadowColor = "rgba(255, 104, 51, 0.42)";
      this.context.shadowBlur = 9;
      const stone = this.context.createLinearGradient(x, y, x + width, y + height);
      stone.addColorStop(0, "#574039");
      stone.addColorStop(0.52, "#29262a");
      stone.addColorStop(1, "#17171b");
      this.context.fillStyle = stone;
      this.context.strokeStyle = "rgba(224, 153, 94, 0.42)";
      this.context.lineWidth = 1;
      this.context.beginPath();
      this.context.moveTo(x + 2, y + height * 0.8);
      this.context.lineTo(x + width * 0.19, y + height * 0.2);
      this.context.lineTo(x + width * 0.62, y);
      this.context.lineTo(x + width - 2, y + height * 0.44);
      this.context.lineTo(x + width - 4, y + height);
      this.context.lineTo(x + 4, y + height);
      this.context.closePath();
      this.context.fill();
      this.context.stroke();
      this.context.restore();
    }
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
