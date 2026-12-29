import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./constants.js";
import { CanvasRenderer } from "./CanvasRenderer.js";
import { GameLoop } from "./GameLoop.js";
import { InputManager } from "./InputManager.js";

export class Game {
  constructor(canvas, gameState, onStateChange = () => {}) {
    if (
      !gameState
      || typeof gameState.getSnapshot !== "function"
      || typeof gameState.subscribe !== "function"
      || !gameState.abacus
    ) {
      throw new TypeError("Game requires a shared GameState with an abacus assembly.");
    }

    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    if (!this.context) {
      throw new Error("A 2D canvas context could not be created.");
    }

    this.state = gameState;
    this.snapshot = this.state.getSnapshot();
    this.onStateChange = onStateChange;
    this.renderer = new CanvasRenderer();
    this.elapsedTime = 0;
    this.active = false;
    this.animationEnabled = true;
    this.selectedBeadId = this.state.abacus.beads[0].id;
    this.motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.loop = new GameLoop(
      (deltaTime) => this.update(deltaTime),
      (interpolation) => this.render(interpolation),
    );
    this.input = new InputManager(canvas, {
      abacus: this.state.abacus,
      onActivateBead: (beadId, direction) => this.state.toggleBead(beadId, direction),
      onActivateColumn: (column, direction) => {
        if (direction > 0) {
          this.state.addBead(column);
        } else {
          this.state.removeBead(column);
        }
      },
      onFocusColumn: (column) => this.state.setSelectedColumn(column),
      onSelectBead: (beadId) => {
        this.selectedBeadId = beadId;
        this.render(0, 0);
      },
      onDragBead: (beadId, y) => {
        this.state.dragBead(beadId, y);
        this.snapshot = this.state.getSnapshot();
        if (!this.active || !this.isAnimationAllowed()) {
          this.render(0, 0);
        }
      },
      onSettleBead: (beadId) => {
        this.state.settleBeadDrag(beadId);
        if (!this.isAnimationAllowed()) {
          this.state.finishAnimations();
        }
        this.snapshot = this.state.getSnapshot();
        if (!this.active || !this.isAnimationAllowed()) {
          this.render(0, 0);
        }
      },
      onCancelBeadDrag: (beadId, active) => {
        this.state.cancelBeadDrag(beadId, active);
        if (!this.isAnimationAllowed()) {
          this.state.finishAnimations();
        }
        this.snapshot = this.state.getSnapshot();
        if (!this.active || !this.isAnimationAllowed()) {
          this.render(0, 0);
        }
      },
    });
    this.unsubscribe = this.state.subscribe((snapshot, reason) => {
      this.snapshot = snapshot;
      if (!this.isAnimationAllowed()) {
        this.state.finishAnimations();
        this.snapshot = this.state.getSnapshot();
      }
      this.input.syncFocusedColumn(snapshot.selectedColumn);
      this.onStateChange(snapshot, reason);
      this.render(0, 0);
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.handleMotionPreferenceChange = () => {
      if (!this.isAnimationAllowed()) {
        this.state.finishAnimations();
        this.snapshot = this.state.getSnapshot();
      }
      this.updateLoopState();
    };
    this.motionPreference.addEventListener("change", this.handleMotionPreferenceChange);
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  start() {
    if (this.active) {
      return;
    }
    this.active = true;
    this.updateLoopState();
    this.render(0, 0);
  }

  pause() {
    this.active = false;
    this.loop.pause();
  }

  stop() {
    this.pause();
    this.resizeObserver.disconnect();
    this.input.dispose();
    this.unsubscribe();
    this.motionPreference.removeEventListener("change", this.handleMotionPreferenceChange);
  }

  setAnimationEnabled(enabled) {
    this.animationEnabled = enabled;
    if (!this.isAnimationAllowed()) {
      this.state.finishAnimations();
      this.snapshot = this.state.getSnapshot();
    }
    this.updateLoopState();
  }

  updateLoopState() {
    if (!this.active || !this.isAnimationAllowed()) {
      this.loop.pause();
      this.render(0, 0);
      return;
    }
    this.loop.start();
  }

  isAnimationAllowed() {
    return this.animationEnabled && !this.motionPreference.matches;
  }

  update(deltaTime) {
    this.state.update(deltaTime);
    this.snapshot = this.state.getSnapshot();
    this.elapsedTime += deltaTime;
  }

  render(interpolation = 0) {
    const elapsedTime = this.isAnimationAllowed()
      ? (this.elapsedTime + interpolation * this.loop.fixedStep) * 1000
      : 0;
    this.renderer.render(this.context, elapsedTime, this.snapshot.beads, {
      selectedColumn: this.snapshot.selectedColumn,
      target: this.snapshot.target,
      total: this.snapshot.total,
      isComplete: this.snapshot.isComplete,
      columnTargets: this.snapshot.columnTargets,
      columnSums: this.snapshot.columnSums,
      columnValidation: this.snapshot.columnValidation,
      assembly: this.snapshot.assembly,
      selectedBeadId: this.selectedBeadId,
    });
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
    this.render(0, 0);
  }
}
