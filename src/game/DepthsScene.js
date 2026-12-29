import { Explorer } from "./Explorer.js";

const WIDTH = 960;
const HEIGHT = 240;
const ECHO_DELAY_MS = 3000;
const HISTORY_RETENTION_MS = 6000;
const ROUTE_HALF_WIDTH = 22;
const PLAYER_HALF_WIDTH = 11;
const COLLISION_DISTANCE = 24;
const COLLISION_REARM_DISTANCE = 48;
const WARNING_DISTANCE = 156;
const COLLISION_PENALTY_SECONDS = 8;
const CLEAVAGE_WARNING_MS = 3600;
const CLEAVAGE_SHATTER_MS = 2400;
const CLEAVAGE_COOLDOWN_MS = 3200;
const CLEAVAGE_REARM_MS = 15000;
const CLEAVAGE_PENALTY_SECONDS = 6;
const CLEAVAGE_PARTICLE_COUNT = 18;
const KEY_DIRECTIONS = Object.freeze({
  arrowup: "up",
  w: "up",
  arrowdown: "down",
  s: "down",
  arrowleft: "left",
  a: "left",
  arrowright: "right",
  d: "right",
});
const ROUTE_POINTS = Object.freeze([
  Object.freeze({ x: 70, y: 151 }),
  Object.freeze({ x: 206, y: 151 }),
  Object.freeze({ x: 300, y: 77 }),
  Object.freeze({ x: 451, y: 77 }),
  Object.freeze({ x: 548, y: 151 }),
  Object.freeze({ x: 706, y: 151 }),
  Object.freeze({ x: 792, y: 77 }),
  Object.freeze({ x: 895, y: 77 }),
]);
const STATION_ANCHORS = Object.freeze([
  Object.freeze({ x: 70, y: 151 }),
  Object.freeze({ x: 451, y: 77 }),
  Object.freeze({ x: 895, y: 77 }),
]);
const CLEAVAGE_PLANES = Object.freeze([
  Object.freeze({
    label: "North Rift",
    center: Object.freeze({ x: 260, y: 110 }),
    radius: 25,
    firstWarningMs: 12000,
    points: Object.freeze([
      Object.freeze({ x: 249, y: 105 }),
      Object.freeze({ x: 266, y: 119 }),
      Object.freeze({ x: 272, y: 137 }),
      Object.freeze({ x: 288, y: 148 }),
    ]),
  }),
  Object.freeze({
    label: "Ashen Split",
    center: Object.freeze({ x: 745, y: 117 }),
    radius: 25,
    firstWarningMs: 29000,
    points: Object.freeze([
      Object.freeze({ x: 745, y: 116 }),
      Object.freeze({ x: 760, y: 130 }),
      Object.freeze({ x: 765, y: 145 }),
      Object.freeze({ x: 780, y: 151 }),
    ]),
  }),
]);

export class DepthsScene {
  constructor(
    canvas,
    controls,
    { stations, onCollision, onHazardCollision, onHazardUpdate, onShadowUpdate, onStationChange },
  ) {
    if (
      !(canvas instanceof HTMLCanvasElement)
      || !controls
      || !Array.isArray(stations)
      || stations.length !== STATION_ANCHORS.length
      || typeof onCollision !== "function"
      || typeof onHazardCollision !== "function"
      || typeof onHazardUpdate !== "function"
      || typeof onShadowUpdate !== "function"
      || typeof onStationChange !== "function"
    ) {
      throw new TypeError("DepthsScene requires route, movement, shadow, and cleavage hazard callbacks.");
    }

    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    if (!this.context) {
      throw new Error("A 2D context could not be created for the Shattered Depths route.");
    }
    this.controls = controls;
    this.stations = stations;
    this.onCollision = onCollision;
    this.onHazardCollision = onHazardCollision;
    this.onHazardUpdate = onHazardUpdate;
    this.onShadowUpdate = onShadowUpdate;
    this.onStationChange = onStationChange;
    this.player = new Explorer(STATION_ANCHORS[0]);
    this.shadow = null;
    this.elapsedMs = 0;
    this.history = [];
    this.lastShadowNotification = -Infinity;
    this.lastStationIndex = 0;
    this.collisionCount = 0;
    this.collisionLatched = false;
    this.collisionInvulnerableUntil = 0;
    this.collisionFlashUntil = 0;
    this.cleavageHazards = [];
    this.particles = [];
    this.warningState = "forming";
    this.animationEnabled = true;
    this.active = false;
    this.frameId = null;
    this.lastFrameTime = null;
    this.keyDirections = new Set();
    this.pointerDirections = new Map();
    this.tapTimeouts = new Set();
    this.motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

    this.handleFrame = (time) => this.frame(time);
    this.handleKeyDown = (event) => this.onKeyDown(event);
    this.handleKeyUp = (event) => this.onKeyUp(event);
    this.handleWindowBlur = () => this.clearInput();
    this.handlePointerDown = (event) => this.onPointerDown(event);
    this.handlePointerEnd = (event) => this.onPointerEnd(event);
    this.handleControlClick = (event) => this.onControlClick(event);
    this.handleCanvasBlur = () => {
      this.keyDirections.clear();
    };
    this.handleMotionChange = () => this.render();

    this.canvas.addEventListener("keydown", this.handleKeyDown);
    this.canvas.addEventListener("blur", this.handleCanvasBlur);
    this.controls.addEventListener("pointerdown", this.handlePointerDown);
    this.controls.addEventListener("click", this.handleControlClick);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("pointerup", this.handlePointerEnd);
    window.addEventListener("pointercancel", this.handlePointerEnd);
    window.addEventListener("blur", this.handleWindowBlur);
    this.motionPreference.addEventListener("change", this.handleMotionChange);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.reset();
  }

  start() {
    if (this.active) {
      return;
    }
    this.resize();
    this.active = true;
    this.lastFrameTime = performance.now();
    this.frameId = requestAnimationFrame(this.handleFrame);
  }

  pause() {
    this.active = false;
    this.clearInput();
    this.player.velocityX = 0;
    this.player.velocityY = 0;
    this.player.isMoving = false;
    this.player.isWalking = false;
    this.lastFrameTime = null;
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    this.render();
  }

  complete() {
    this.pause();
    this.shadow = null;
    this.warningState = "escaped";
    this.particles = [];
    for (const hazard of this.cleavageHazards) {
      hazard.state = "stable";
      hazard.stateUntil = 0;
      hazard.lastAnnouncedState = null;
      hazard.lastAnnouncedSeconds = null;
    }
    this.notifyCleavageHazards(true);
    this.onShadowUpdate({
      warningState: "escaped",
      visible: false,
      distance: WARNING_DISTANCE,
      proximity: 0,
      remainingDelayMs: 0,
      collisionCount: this.collisionCount,
    });
  }

  fail() {
    this.pause();
    this.shadow = null;
    this.warningState = "claimed";
    this.onShadowUpdate({
      warningState: "claimed",
      visible: false,
      distance: 0,
      proximity: 100,
      remainingDelayMs: 0,
      collisionCount: this.collisionCount,
    });
  }

  reset() {
    const shouldResume = this.active;
    this.pause();
    this.elapsedMs = 0;
    this.player = new Explorer(STATION_ANCHORS[0]);
    this.shadow = null;
    this.history = [];
    this.lastShadowNotification = -Infinity;
    this.lastStationIndex = 0;
    this.collisionCount = 0;
    this.collisionLatched = false;
    this.collisionInvulnerableUntil = 0;
    this.collisionFlashUntil = 0;
    this.cleavageHazards = CLEAVAGE_PLANES.map((plane, index) => ({
      ...plane,
      index,
      state: "stable",
      nextWarningAt: plane.firstWarningMs,
      stateUntil: 0,
      collisionHandled: false,
      lastAnnouncedSeconds: null,
    }));
    this.particles = [];
    this.warningState = "forming";
    this.recordPosition();
    this.onStationChange(0);
    this.notifyShadow(true);
    this.notifyCleavageHazards(true);
    this.render();
    if (shouldResume) {
      this.start();
    }
  }

  setAnimationEnabled(enabled) {
    if (typeof enabled !== "boolean") {
      throw new TypeError("DepthsScene animation preference must be a boolean.");
    }
    this.animationEnabled = enabled;
    this.render();
  }

  stop() {
    this.pause();
    this.canvas.removeEventListener("keydown", this.handleKeyDown);
    this.canvas.removeEventListener("blur", this.handleCanvasBlur);
    this.controls.removeEventListener("pointerdown", this.handlePointerDown);
    this.controls.removeEventListener("click", this.handleControlClick);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("pointerup", this.handlePointerEnd);
    window.removeEventListener("pointercancel", this.handlePointerEnd);
    window.removeEventListener("blur", this.handleWindowBlur);
    this.motionPreference.removeEventListener("change", this.handleMotionChange);
    this.resizeObserver.disconnect();
    for (const timeout of this.tapTimeouts) {
      window.clearTimeout(timeout);
    }
    this.tapTimeouts.clear();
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
      this.canvas.width / WIDTH,
      0,
      0,
      this.canvas.height / HEIGHT,
      0,
      0,
    );
    this.render();
  }

  frame(time) {
    this.frameId = null;
    if (!this.active) {
      return;
    }
    const deltaTime = this.lastFrameTime === null
      ? 0
      : Math.min(Math.max((time - this.lastFrameTime) / 1000, 0), 0.05);
    this.lastFrameTime = time;
    this.update(deltaTime);
    this.render();
    if (this.active) {
      this.frameId = requestAnimationFrame(this.handleFrame);
    }
  }

  update(deltaTime) {
    const input = this.getDirection();
    const magnitude = Math.hypot(input.x, input.y);
    const targetX = magnitude ? (input.x / magnitude) * 172 : 0;
    const targetY = magnitude ? (input.y / magnitude) * 172 : 0;
    const blend = 1 - Math.exp(-(magnitude ? 13 : 17) * deltaTime);
    this.player.velocityX += (targetX - this.player.velocityX) * blend;
    this.player.velocityY += (targetY - this.player.velocityY) * blend;
    if (Math.abs(this.player.velocityX) >= Math.abs(this.player.velocityY) && this.player.velocityX !== 0) {
      this.player.facing = this.player.velocityX < 0 ? "left" : "right";
    } else if (this.player.velocityY !== 0) {
      this.player.facing = this.player.velocityY < 0 ? "up" : "down";
    }
    const previousX = this.player.x;
    const previousY = this.player.y;
    this.moveAxis("x", this.player.velocityX * deltaTime);
    this.moveAxis("y", this.player.velocityY * deltaTime);
    const distanceMoved = Math.hypot(this.player.x - previousX, this.player.y - previousY);
    this.player.isWalking = distanceMoved > 0.08;
    this.player.isMoving = magnitude > 0 || Math.hypot(this.player.velocityX, this.player.velocityY) > 3;
    if (this.player.isWalking && this.isAnimationAllowed()) {
      this.player.walkTime += deltaTime;
    }

    this.elapsedMs += deltaTime * 1000;
    this.recordPosition();
    this.shadow = this.positionAt(this.elapsedMs - ECHO_DELAY_MS);
    this.updateCurrentStation();
    this.updateCleavageHazards(deltaTime);
    if (!this.active) {
      return;
    }
    this.updateCollision();
    if (this.elapsedMs - this.lastShadowNotification >= 100) {
      this.notifyShadow();
    }
  }

  updateCleavageHazards(deltaTime) {
    this.updateParticles(deltaTime);
    for (const hazard of this.cleavageHazards) {
      if (hazard.state === "stable" && this.elapsedMs >= hazard.nextWarningAt) {
        hazard.state = "warning";
        hazard.stateUntil = this.elapsedMs + CLEAVAGE_WARNING_MS;
        hazard.lastAnnouncedState = null;
        hazard.lastAnnouncedSeconds = null;
      } else if (hazard.state === "warning" && this.elapsedMs >= hazard.stateUntil) {
        hazard.state = "shattered";
        hazard.stateUntil = this.elapsedMs + CLEAVAGE_SHATTER_MS;
        hazard.collisionHandled = false;
        hazard.lastAnnouncedState = null;
        hazard.lastAnnouncedSeconds = null;
        this.spawnShatterParticles(hazard);
      } else if (hazard.state === "shattered" && this.elapsedMs >= hazard.stateUntil) {
        hazard.state = "cooling";
        hazard.stateUntil = this.elapsedMs + CLEAVAGE_COOLDOWN_MS;
        hazard.lastAnnouncedState = null;
        hazard.lastAnnouncedSeconds = null;
      } else if (hazard.state === "cooling" && this.elapsedMs >= hazard.stateUntil) {
        hazard.state = "stable";
        hazard.nextWarningAt = this.elapsedMs + CLEAVAGE_REARM_MS;
        hazard.lastAnnouncedState = null;
        hazard.lastAnnouncedSeconds = null;
      }

      if (hazard.state === "shattered" && !hazard.collisionHandled) {
        this.resolveCleavageContact(hazard);
        if (!this.active) {
          return;
        }
      }
      this.announceHazard(hazard);
    }
  }

  announceHazard(hazard, force = false) {
    const remainingMs = hazard.state === "warning" || hazard.state === "shattered"
      ? Math.max(0, hazard.stateUntil - this.elapsedMs)
      : 0;
    const remainingSeconds = hazard.state === "warning"
      ? Math.ceil(remainingMs / 1000)
      : null;
    if (
      !force
      && hazard.lastAnnouncedState === hazard.state
      && hazard.lastAnnouncedSeconds === remainingSeconds
    ) {
      return;
    }
    hazard.lastAnnouncedState = hazard.state;
    hazard.lastAnnouncedSeconds = remainingSeconds;
    this.onHazardUpdate({
      index: hazard.index,
      label: hazard.label,
      state: hazard.state,
      remainingMs,
      remainingSeconds,
      collisionCount: hazard.collisionHandled ? 1 : 0,
    });
  }

  notifyCleavageHazards(force = false) {
    for (const hazard of this.cleavageHazards) {
      this.announceHazard(hazard, force);
    }
  }

  resolveCleavageContact(hazard) {
    const dangerRadius = hazard.radius + PLAYER_HALF_WIDTH;
    if (Math.hypot(this.player.x - hazard.center.x, this.player.y - hazard.center.y) > dangerRadius) {
      return;
    }

    const safePosition = this.findNearestSafePosition();
    if (!safePosition) {
      throw new Error(`No safe route position is available after ${hazard.label} shatters.`);
    }
    const previousPosition = { x: this.player.x, y: this.player.y };
    const protectedFromStackedHit = this.elapsedMs < this.collisionInvulnerableUntil;
    hazard.collisionHandled = true;
    this.player.x = safePosition.x;
    this.player.y = safePosition.y;
    this.player.velocityX = 0;
    this.player.velocityY = 0;
    this.player.isMoving = false;
    this.player.isWalking = false;
    this.clearInput();
    this.collisionLatched = true;
    this.collisionInvulnerableUntil = Math.max(
      this.collisionInvulnerableUntil,
      this.elapsedMs + 1600,
    );
    this.recordPosition(true);
    this.updateCurrentStation();
    this.spawnShatterParticles(hazard, previousPosition);
    this.onHazardCollision({
      label: hazard.label,
      penaltySeconds: protectedFromStackedHit ? 0 : CLEAVAGE_PENALTY_SECONDS,
      protectedFromStackedHit,
      from: previousPosition,
      to: { x: safePosition.x, y: safePosition.y },
    });
  }

  findNearestSafePosition() {
    let nearestPosition = null;
    let nearestDistance = Infinity;
    for (let index = 0; index < ROUTE_POINTS.length - 1; index += 1) {
      const start = ROUTE_POINTS[index];
      const end = ROUTE_POINTS[index + 1];
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      const steps = Math.ceil(length / 4);
      for (let step = 0; step <= steps; step += 1) {
        const blend = step / steps;
        const candidate = {
          x: start.x + (end.x - start.x) * blend,
          y: start.y + (end.y - start.y) * blend,
        };
        if (
          this.cleavageHazards.some((hazard) => (
            (hazard.state === "warning" || hazard.state === "shattered")
            && Math.hypot(candidate.x - hazard.center.x, candidate.y - hazard.center.y)
              <= hazard.radius + PLAYER_HALF_WIDTH + 4
          ))
        ) {
          continue;
        }
        const distance = Math.hypot(candidate.x - this.player.x, candidate.y - this.player.y);
        if (distance < nearestDistance) {
          nearestPosition = candidate;
          nearestDistance = distance;
        }
      }
    }
    return nearestPosition;
  }

  spawnShatterParticles(hazard, origin = hazard.center) {
    if (!this.isAnimationAllowed()) {
      return;
    }
    for (let index = 0; index < CLEAVAGE_PARTICLE_COUNT; index += 1) {
      const angle = (Math.PI * 2 * index) / CLEAVAGE_PARTICLE_COUNT
        + (Math.random() - 0.5) * 0.3;
      const speed = 26 + Math.random() * 76;
      const life = 0.35 + Math.random() * 0.5;
      this.particles.push({
        x: origin.x,
        y: origin.y,
        velocityX: Math.cos(angle) * speed,
        velocityY: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 1.4 + Math.random() * 2.2,
        color: index % 3 === 0 ? "#e5f7f0" : "#ff9861",
      });
    }
  }

  updateParticles(deltaTime) {
    if (!this.isAnimationAllowed()) {
      this.particles = [];
      return;
    }
    for (const particle of this.particles) {
      particle.life -= deltaTime;
      particle.x += particle.velocityX * deltaTime;
      particle.y += particle.velocityY * deltaTime;
      particle.velocityY += 34 * deltaTime;
    }
    this.particles = this.particles.filter((particle) => particle.life > 0);
  }

  moveAxis(axis, distance) {
    if (!distance) {
      return;
    }
    const steps = Math.max(1, Math.ceil(Math.abs(distance) / 2));
    const increment = distance / steps;
    for (let step = 0; step < steps; step += 1) {
      const nextX = axis === "x" ? this.player.x + increment : this.player.x;
      const nextY = axis === "y" ? this.player.y + increment : this.player.y;
      if (!this.isOnPath(nextX, nextY)) {
        if (axis === "x") {
          this.player.velocityX = 0;
        } else {
          this.player.velocityY = 0;
        }
        break;
      }
      this.player.x = nextX;
      this.player.y = nextY;
    }
  }

  isOnPath(x, y) {
    const routeMargin = ROUTE_HALF_WIDTH - PLAYER_HALF_WIDTH;
    if (x < 15 || x > WIDTH - 15 || y < 15 || y > HEIGHT - 15) {
      return false;
    }
    return this.distanceToPath(x, y) <= routeMargin;
  }

  distanceToPath(x, y) {
    let nearestDistance = Infinity;
    for (let index = 0; index < ROUTE_POINTS.length - 1; index += 1) {
      const start = ROUTE_POINTS[index];
      const end = ROUTE_POINTS[index + 1];
      const segmentX = end.x - start.x;
      const segmentY = end.y - start.y;
      const lengthSquared = segmentX * segmentX + segmentY * segmentY;
      const projection = Math.min(
        1,
        Math.max(0, ((x - start.x) * segmentX + (y - start.y) * segmentY) / lengthSquared),
      );
      const nearestX = start.x + projection * segmentX;
      const nearestY = start.y + projection * segmentY;
      nearestDistance = Math.min(nearestDistance, Math.hypot(x - nearestX, y - nearestY));
    }
    return nearestDistance;
  }

  recordPosition(discontinuity = false) {
    const sample = {
      time: this.elapsedMs,
      x: this.player.x,
      y: this.player.y,
      facing: this.player.facing,
      walking: this.player.isWalking,
      discontinuity,
    };
    const lastIndex = this.history.length - 1;
    if (lastIndex >= 0 && this.history[lastIndex].time === sample.time) {
      this.history[lastIndex] = sample;
    } else {
      this.history.push(sample);
    }
    while (
      this.history.length > 2
      && this.history[1].time < this.elapsedMs - HISTORY_RETENTION_MS
    ) {
      this.history.shift();
    }
  }

  positionAt(time) {
    if (time < 0 || this.history.length === 0 || time > this.history[this.history.length - 1].time) {
      return null;
    }
    let low = 0;
    let high = this.history.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (this.history[middle].time < time) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    const next = this.history[low];
    if (low === 0 || next.time === time) {
      return { x: next.x, y: next.y, facing: next.facing, walking: next.walking };
    }
    const previous = this.history[low - 1];
    if (next.discontinuity) {
      return {
        x: previous.x,
        y: previous.y,
        facing: previous.facing,
        walking: false,
      };
    }
    const span = next.time - previous.time;
    const blend = span > 0 ? (time - previous.time) / span : 0;
    return {
      x: previous.x + (next.x - previous.x) * blend,
      y: previous.y + (next.y - previous.y) * blend,
      facing: blend < 0.5 ? previous.facing : next.facing,
      walking: previous.walking || next.walking,
    };
  }

  updateCurrentStation() {
    let nearestIndex = -1;
    let nearestDistance = 56;
    for (let index = 0; index < STATION_ANCHORS.length; index += 1) {
      const anchor = STATION_ANCHORS[index];
      const distance = Math.hypot(this.player.x - anchor.x, this.player.y - anchor.y);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    }
    if (nearestIndex >= 0 && nearestIndex !== this.lastStationIndex) {
      this.lastStationIndex = nearestIndex;
      this.onStationChange(nearestIndex);
    }
  }

  updateCollision() {
    if (!this.shadow) {
      return;
    }
    const distance = Math.hypot(this.player.x - this.shadow.x, this.player.y - this.shadow.y);
    if (distance > COLLISION_REARM_DISTANCE) {
      this.collisionLatched = false;
    }
    if (
      distance <= COLLISION_DISTANCE
      && !this.collisionLatched
      && this.elapsedMs >= this.collisionInvulnerableUntil
    ) {
      this.collisionLatched = true;
      this.collisionCount += 1;
      this.collisionInvulnerableUntil = this.elapsedMs + 900;
      this.collisionFlashUntil = this.elapsedMs + 540;
      this.onCollision({
        penaltySeconds: COLLISION_PENALTY_SECONDS,
        collisionCount: this.collisionCount,
        player: { x: this.player.x, y: this.player.y },
        shadow: { x: this.shadow.x, y: this.shadow.y },
      });
    }
  }

  notifyShadow(force = false) {
    const visible = Boolean(this.shadow);
    const distance = visible
      ? Math.hypot(this.player.x - this.shadow.x, this.player.y - this.shadow.y)
      : WARNING_DISTANCE;
    const remainingDelayMs = Math.max(0, ECHO_DELAY_MS - this.elapsedMs);
    const isNear = visible && distance <= WARNING_DISTANCE;
    if (this.elapsedMs < this.collisionFlashUntil) {
      this.warningState = "caught";
    } else if (!visible) {
      this.warningState = "forming";
    } else if (isNear) {
      this.warningState = "near";
    } else {
      this.warningState = "tracking";
    }
    if (force || this.active || this.elapsedMs === 0) {
      this.lastShadowNotification = this.elapsedMs;
      this.onShadowUpdate({
        warningState: this.warningState,
        visible,
        distance,
        proximity: visible
          ? Math.round((1 - Math.min(distance / WARNING_DISTANCE, 1)) * 100)
          : 0,
        remainingDelayMs,
        collisionCount: this.collisionCount,
      });
    }
  }

  getDirection() {
    const directions = new Set(this.keyDirections);
    for (const direction of this.pointerDirections.values()) {
      directions.add(direction);
    }
    const x = Number(directions.has("right")) - Number(directions.has("left"));
    const y = Number(directions.has("down")) - Number(directions.has("up"));
    return { x, y };
  }

  onKeyDown(event) {
    if (!this.active) {
      return;
    }
    const direction = KEY_DIRECTIONS[event.key.toLowerCase()];
    if (!direction) {
      return;
    }
    event.preventDefault();
    this.keyDirections.add(direction);
  }

  onKeyUp(event) {
    const direction = KEY_DIRECTIONS[event.key.toLowerCase()];
    if (direction) {
      this.keyDirections.delete(direction);
    }
  }

  onPointerDown(event) {
    const button = event.target.closest("[data-depth-direction]");
    if (!button || !this.active || (event.button !== 0 && event.pointerType !== "touch")) {
      return;
    }
    this.pointerDirections.set(event.pointerId, button.dataset.depthDirection);
    if (button.setPointerCapture) {
      button.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
  }

  onPointerEnd(event) {
    this.pointerDirections.delete(event.pointerId);
  }

  onControlClick(event) {
    if (event.detail !== 0 || !this.active) {
      return;
    }
    const button = event.target.closest("[data-depth-direction]");
    if (!button) {
      return;
    }
    const direction = button.dataset.depthDirection;
    this.pointerDirections.set("keyboard", direction);
    const timeout = window.setTimeout(() => {
      this.pointerDirections.delete("keyboard");
      this.tapTimeouts.delete(timeout);
    }, 240);
    this.tapTimeouts.add(timeout);
  }

  clearInput() {
    this.keyDirections.clear();
    this.pointerDirections.clear();
  }

  isAnimationAllowed() {
    return this.animationEnabled && !this.motionPreference.matches;
  }

  drawBackground() {
    const context = this.context;
    const gradient = context.createLinearGradient(0, 0, WIDTH, HEIGHT);
    gradient.addColorStop(0, "#11101a");
    gradient.addColorStop(0.5, "#080a10");
    gradient.addColorStop(1, "#171018");
    context.fillStyle = gradient;
    context.fillRect(0, 0, WIDTH, HEIGHT);

    const abyss = context.createRadialGradient(495, 112, 6, 495, 112, 480);
    abyss.addColorStop(0, "rgba(10, 12, 19, 0.05)");
    abyss.addColorStop(1, "rgba(2, 4, 9, 0.9)");
    context.fillStyle = abyss;
    context.fillRect(0, 0, WIDTH, HEIGHT);

    context.fillStyle = "rgba(44, 35, 47, 0.82)";
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(WIDTH, 0);
    context.lineTo(WIDTH, 36);
    context.lineTo(823, 28);
    context.lineTo(743, 41);
    context.lineTo(657, 27);
    context.lineTo(573, 43);
    context.lineTo(486, 28);
    context.lineTo(385, 44);
    context.lineTo(287, 28);
    context.lineTo(188, 42);
    context.lineTo(97, 27);
    context.lineTo(0, 42);
    context.closePath();
    context.fill();

    context.fillStyle = "rgba(33, 27, 38, 0.92)";
    context.beginPath();
    context.moveTo(0, 208);
    context.lineTo(109, 190);
    context.lineTo(178, 209);
    context.lineTo(279, 196);
    context.lineTo(373, 213);
    context.lineTo(482, 198);
    context.lineTo(585, 212);
    context.lineTo(693, 194);
    context.lineTo(799, 210);
    context.lineTo(875, 192);
    context.lineTo(WIDTH, 205);
    context.lineTo(WIDTH, HEIGHT);
    context.lineTo(0, HEIGHT);
    context.closePath();
    context.fill();

    context.save();
    context.strokeStyle = "rgba(167, 130, 151, 0.13)";
    context.lineWidth = 1;
    for (const y of [20, 33, 201, 216, 229]) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(WIDTH, y + (y % 2 ? -7 : 6));
      context.stroke();
    }
    context.restore();

    context.save();
    context.fillStyle = "rgba(120, 229, 238, 0.6)";
    for (const crystal of [
      { x: 185, y: 178, size: 8 },
      { x: 326, y: 48, size: 7 },
      { x: 665, y: 179, size: 8 },
      { x: 823, y: 45, size: 6 },
    ]) {
      this.drawCrystal(crystal.x, crystal.y, crystal.size);
    }
    context.restore();
  }

  drawCrystal(x, y, size) {
    const context = this.context;
    context.save();
    context.shadowColor = "#78dce7";
    context.shadowBlur = 12;
    const crystal = context.createLinearGradient(x, y - size, x, y + size);
    crystal.addColorStop(0, "#e0ffff");
    crystal.addColorStop(0.4, "#78dce7");
    crystal.addColorStop(1, "#27626c");
    context.fillStyle = crystal;
    context.beginPath();
    context.moveTo(x, y - size);
    context.lineTo(x + size * 0.55, y - size * 0.18);
    context.lineTo(x + size * 0.36, y + size);
    context.lineTo(x - size * 0.36, y + size);
    context.lineTo(x - size * 0.55, y - size * 0.18);
    context.closePath();
    context.fill();
    context.restore();
  }

  drawPath() {
    const context = this.context;
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    ROUTE_POINTS.forEach((point, index) => {
      if (index === 0) {
        context.moveTo(point.x, point.y);
      } else {
        context.lineTo(point.x, point.y);
      }
    });
    context.strokeStyle = "rgba(2, 4, 9, 0.95)";
    context.lineWidth = ROUTE_HALF_WIDTH * 2 + 8;
    context.stroke();
    context.strokeStyle = "rgba(84, 83, 101, 0.64)";
    context.lineWidth = ROUTE_HALF_WIDTH * 2;
    context.stroke();
    context.strokeStyle = "rgba(155, 159, 177, 0.36)";
    context.lineWidth = ROUTE_HALF_WIDTH * 2 - 4;
    context.stroke();
    context.strokeStyle = "rgba(16, 16, 24, 0.96)";
    context.lineWidth = ROUTE_HALF_WIDTH * 2 - 7;
    context.stroke();
    context.strokeStyle = "rgba(120, 229, 238, 0.22)";
    context.lineWidth = 1;
    context.setLineDash([5, 7]);
    context.stroke();
    context.setLineDash([]);
    context.restore();
  }

  drawCleavagePlanes() {
    const context = this.context;
    for (const hazard of this.cleavageHazards) {
      const warning = hazard.state === "warning";
      const shattered = hazard.state === "shattered";
      const cooling = hazard.state === "cooling";
      const pulse = this.isAnimationAllowed()
        ? 0.58 + (Math.sin(this.elapsedMs / 105 + hazard.index) + 1) * 0.2
        : 0.78;
      context.save();
      context.lineJoin = "round";
      context.lineCap = "round";
      if (warning || shattered) {
        context.beginPath();
        context.arc(
          hazard.center.x,
          hazard.center.y,
          hazard.radius + (warning ? 12 + pulse * 3 : 7),
          0,
          Math.PI * 2,
        );
        context.strokeStyle = warning
          ? `rgba(255, 171, 92, ${pulse})`
          : "rgba(255, 94, 62, 0.86)";
        context.fillStyle = shattered
          ? "rgba(255, 72, 49, 0.16)"
          : "rgba(255, 131, 72, 0.08)";
        context.lineWidth = warning ? 1.2 : 2;
        if (warning) {
          context.setLineDash([3, 5]);
        }
        context.fill();
        context.stroke();
        context.setLineDash([]);
      }

      context.strokeStyle = cooling
        ? "rgba(160, 143, 151, 0.48)"
        : shattered
          ? "#fff0ce"
          : warning
            ? `rgba(255, 151, 81, ${pulse})`
            : "rgba(205, 91, 62, 0.48)";
      context.shadowColor = warning || shattered ? "#ff5935" : "#8e433b";
      context.shadowBlur = shattered ? 20 : warning ? 11 + pulse * 8 : 5;
      context.lineWidth = shattered ? 3.2 : warning ? 2.6 : 1.5;
      context.beginPath();
      hazard.points.forEach((point, index) => {
        if (index === 0) {
          context.moveTo(point.x, point.y);
        } else {
          context.lineTo(point.x, point.y);
        }
      });
      context.stroke();
      context.shadowBlur = 0;
      context.strokeStyle = shattered
        ? "rgba(255, 245, 204, 0.94)"
        : warning
          ? "rgba(255, 220, 159, 0.74)"
          : "rgba(255, 208, 143, 0.28)";
      context.lineWidth = shattered ? 1 : 0.8;
      context.stroke();

      if (shattered) {
        context.strokeStyle = "rgba(255, 225, 175, 0.8)";
        context.lineWidth = 1;
        for (const direction of [-1, 1]) {
          context.beginPath();
          context.moveTo(hazard.center.x, hazard.center.y);
          context.lineTo(hazard.center.x + direction * 13, hazard.center.y - 8);
          context.lineTo(hazard.center.x + direction * 19, hazard.center.y - 17);
          context.stroke();
        }
      }

      if (warning) {
        const countdown = Math.max(1, Math.ceil((hazard.stateUntil - this.elapsedMs) / 1000));
        context.fillStyle = "rgba(14, 8, 10, 0.88)";
        context.beginPath();
        context.arc(hazard.center.x, hazard.center.y - hazard.radius - 19, 9, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "#ffe1aa";
        context.font = "bold 10px monospace";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(String(countdown), hazard.center.x, hazard.center.y - hazard.radius - 19);
        context.fillStyle = "#ffb17a";
        context.font = "5px monospace";
        context.fillText("MOVE", hazard.center.x, hazard.center.y - hazard.radius - 31);
      } else if (shattered) {
        context.fillStyle = "#ffc28a";
        context.font = "bold 7px monospace";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText("SHATTER", hazard.center.x, hazard.center.y - hazard.radius - 12);
      }
      context.restore();
    }
  }

  drawShatterParticles() {
    const context = this.context;
    for (const particle of this.particles) {
      context.save();
      context.globalAlpha = Math.min(1, particle.life / particle.maxLife);
      context.translate(particle.x, particle.y);
      context.rotate(Math.atan2(particle.velocityY, particle.velocityX));
      context.fillStyle = particle.color;
      context.shadowColor = particle.color;
      context.shadowBlur = 6;
      context.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
      context.restore();
    }
  }

  drawStations() {
    const context = this.context;
    for (let index = 0; index < STATION_ANCHORS.length; index += 1) {
      const anchor = STATION_ANCHORS[index];
      const active = index === this.lastStationIndex;
      const pulse = this.isAnimationAllowed()
        ? 0.65 + (Math.sin(this.elapsedMs / 290 + index) + 1) * 0.16
        : 0.8;
      context.save();
      context.globalAlpha = active ? 0.95 : 0.68;
      context.beginPath();
      context.arc(anchor.x, anchor.y, 18 + pulse * 2, 0, Math.PI * 2);
      context.strokeStyle = active ? "rgba(243, 189, 105, 0.76)" : "rgba(120, 229, 238, 0.46)";
      context.shadowColor = active ? "#f3bd69" : "#78dce7";
      context.shadowBlur = 8 + pulse * 5;
      context.lineWidth = 1;
      context.stroke();
      context.fillStyle = "rgba(8, 10, 16, 0.9)";
      context.beginPath();
      context.arc(anchor.x, anchor.y, 12, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = active ? "#f3bd69" : "#78dce7";
      context.font = "bold 7px monospace";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(String(index + 1).padStart(2, "0"), anchor.x, anchor.y);
      context.fillStyle = active ? "#e4d5b9" : "#92949b";
      context.font = "6px monospace";
      const label = this.stations[index].name.toUpperCase();
      const labelY = anchor.y < HEIGHT / 2 ? anchor.y - 27 : anchor.y + 28;
      context.fillText(label, anchor.x, labelY);
      context.restore();
    }
  }

  drawShadow() {
    if (!this.shadow) {
      return;
    }
    const context = this.context;
    const pulse = this.isAnimationAllowed() ? Math.sin(this.elapsedMs / 100) * 1.8 : 0;
    const crossingShatter = this.cleavageHazards.some((hazard) => (
      hazard.state === "shattered"
      && Math.hypot(this.shadow.x - hazard.center.x, this.shadow.y - hazard.center.y) <= hazard.radius
    ));
    context.save();
    context.translate(this.shadow.x, this.shadow.y - 20);
    context.globalAlpha = crossingShatter ? 0.34 : 0.68;
    context.shadowColor = crossingShatter ? "#ff8e64" : "#a34fa5";
    context.shadowBlur = this.warningState === "near" ? 22 : 14;
    context.fillStyle = "#100b18";
    context.strokeStyle = "rgba(171, 108, 187, 0.7)";
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(0, 17, 15, 4, 0, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.moveTo(-11, 12);
    context.lineTo(-8, -8);
    context.quadraticCurveTo(-7, -20, 0, -23 + pulse);
    context.quadraticCurveTo(8, -19, 9, -8);
    context.lineTo(12, 12);
    context.quadraticCurveTo(0, 17, -11, 12);
    context.closePath();
    context.fill();
    context.stroke();
    context.beginPath();
    context.ellipse(0, -17 + pulse, 7, 7, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "rgba(178, 226, 239, 0.86)";
    context.shadowColor = "#9c66c4";
    context.shadowBlur = 7;
    context.fillRect(-4, -18 + pulse, 2, 1.4);
    context.fillRect(2, -18 + pulse, 2, 1.4);
    context.restore();
  }

  drawThreatWarning() {
    if (!this.shadow || this.warningState === "tracking" || this.warningState === "forming") {
      return;
    }
    const context = this.context;
    const pulse = this.isAnimationAllowed()
      ? 0.5 + (Math.sin(this.elapsedMs / 90) + 1) * 0.2
      : 0.7;
    context.save();
    context.globalAlpha = pulse;
    context.strokeStyle = this.warningState === "caught" ? "#ff725e" : "#ffb66d";
    context.shadowColor = context.strokeStyle;
    context.shadowBlur = 12;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(this.player.x, this.player.y - 20, 19 + pulse * 4, 0, Math.PI * 2);
    context.stroke();
    if (this.warningState === "near") {
      context.setLineDash([3, 5]);
      context.beginPath();
      context.moveTo(this.player.x, this.player.y - 20);
      context.lineTo(this.shadow.x, this.shadow.y - 20);
      context.stroke();
      context.setLineDash([]);
    }
    context.restore();
  }

  render() {
    if (!this.context || !this.canvas.width || !this.canvas.height) {
      return;
    }
    const context = this.context;
    context.clearRect(0, 0, WIDTH, HEIGHT);
    this.drawBackground();
    this.drawPath();
    this.drawCleavagePlanes();
    this.drawShatterParticles();
    this.drawStations();
    this.drawShadow();
    this.drawThreatWarning();
    this.player.render(context, this.elapsedMs / 1000, this.isAnimationAllowed());
  }
}
