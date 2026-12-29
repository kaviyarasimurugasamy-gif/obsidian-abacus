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
      || typeof gameState.beginTrial !== "function"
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
    this.completionStartedAt = null;
    this.active = false;
    this.manualPaused = false;
    this.animationEnabled = true;
    this.selectedBeadId = this.snapshot.highlightedBeadId ?? this.state.abacus.beads[0].id;
    this.motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.loop = new GameLoop(
      (deltaTime) => this.update(deltaTime),
      (interpolation) => {
        if (this.isAnimationAllowed()) {
          this.render(interpolation);
        }
      },
    );
    this.input = new InputManager(canvas, {
      abacus: this.state.abacus,
      onActivateBead: (beadId, direction) => (
        this.isInputLocked() ? false : this.state.toggleBead(beadId, direction)
      ),
      onActivateColumn: (column, direction) => {
        if (this.isInputLocked()) {
          return;
        }
        if (direction > 0) {
          this.state.addBead(column);
        } else {
          this.state.removeBead(column);
        }
      },
      onFocusColumn: (column) => {
        if (!this.isInputLocked()) {
          this.state.setSelectedColumn(column);
        }
      },
      onSelectBead: (beadId) => {
        if (this.isInputLocked()) {
          return;
        }
        this.selectedBeadId = beadId;
        this.render(0, 0);
      },
      onDragBead: (beadId, y) => {
        if (this.isInputLocked()) {
          return;
        }
        this.state.dragBead(beadId, y);
        this.snapshot = this.state.getSnapshot();
        if (!this.active || !this.isAnimationAllowed()) {
          this.render(0, 0);
        }
      },
      onSettleBead: (beadId) => {
        if (this.isInputLocked()) {
          return;
        }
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
    if (this.snapshot.highlightedBeadId) {
      this.input.syncFocusedBead(this.snapshot.highlightedBeadId);
    }
    this.unsubscribe = this.state.subscribe((snapshot, reason) => {
      const previousStatus = this.snapshot.status;
      const previousSnapshot = this.snapshot;
      this.snapshot = snapshot;
      if (reason === "boardChanged" && this.isAnimationAllowed()) {
        snapshot.columnSums.forEach((sum, column) => {
          if (sum !== previousSnapshot.columnSums[column]) {
            this.renderer.spawnCrystalSparks(snapshot.assembly, column);
          }
        });
      }
      if (snapshot.status === "complete" && previousStatus !== "complete") {
        this.completionStartedAt = this.elapsedTime * 1000;
      } else if (snapshot.status !== "complete") {
        this.completionStartedAt = null;
      }
      if (snapshot.status === "timeup") {
        this.input.cancelDrag();
        this.state.finishAnimations();
        this.snapshot = this.state.getSnapshot();
        this.loop.pause();
      }
      if (!this.isAnimationAllowed()) {
        this.state.finishAnimations();
        this.snapshot = this.state.getSnapshot();
      }
      if (
        snapshot.highlightedBeadId
        && ["levelChanged", "levelRestarted", "stageAdvanced"].includes(reason)
      ) {
        this.input.syncFocusedBead(snapshot.highlightedBeadId);
        this.selectedBeadId = snapshot.highlightedBeadId;
      } else {
        this.input.syncFocusedColumn(snapshot.selectedColumn);
      }
      this.onStateChange(snapshot, reason, previousSnapshot);
      this.render(0, 0);
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.handleMotionPreferenceChange = () => {
      if (!this.isAnimationAllowed()) {
        this.renderer.clearFeedbackParticles();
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
    this.state.beginTrial();
    this.active = true;
    this.updateLoopState();
    this.render(0, 0);
  }

  pause() {
    this.active = false;
    this.loop.pause();
  }

  get isPaused() {
    return this.manualPaused;
  }

  setPaused(paused) {
    if (typeof paused !== "boolean") {
      throw new TypeError("Game pause state must be a boolean.");
    }
    if (this.state.isBoardLocked()) {
      return false;
    }
    this.manualPaused = paused;
    if (paused) {
      this.input.cancelDrag();
      this.state.finishAnimations();
      this.snapshot = this.state.getSnapshot();
    }
    this.updateLoopState();
    return true;
  }

  togglePause() {
    return this.setPaused(!this.manualPaused);
  }

  restart() {
    this.manualPaused = false;
    this.state.restartLevel();
    this.state.beginTrial();
    this.snapshot = this.state.getSnapshot();
    this.updateLoopState();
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
      this.renderer.clearFeedbackParticles();
      this.state.finishAnimations();
      this.snapshot = this.state.getSnapshot();
    }
    this.updateLoopState();
  }

  updateLoopState() {
    const completionAnimationActive = this.snapshot.status === "complete"
      && this.isAnimationAllowed()
      && this.completionStartedAt !== null
      && this.elapsedTime * 1000 - this.completionStartedAt < 1800;
    if (
      !this.active
      || this.manualPaused
      || this.snapshot.status === "timeup"
      || (this.snapshot.status === "complete" && !completionAnimationActive)
    ) {
      this.loop.pause();
      this.render(0, 0);
      return;
    }
    this.loop.start();
  }

  isAnimationAllowed() {
    return this.animationEnabled && !this.motionPreference.matches;
  }

  isInputLocked() {
    return this.manualPaused || this.state.isBoardLocked();
  }

  update(deltaTime) {
    this.state.update(deltaTime);
    this.snapshot = this.state.getSnapshot();
    if (this.isAnimationAllowed()) {
      this.elapsedTime += deltaTime;
    }
    if (this.snapshot.status === "complete") {
      if (
        !this.isAnimationAllowed()
        || this.completionStartedAt === null
        || this.elapsedTime * 1000 - this.completionStartedAt >= 1800
      ) {
        this.loop.pause();
      }
    }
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
      isTrialComplete: this.snapshot.status === "complete",
      columnTargets: this.snapshot.columnTargets,
      columnSums: this.snapshot.columnSums,
      columnValidation: this.snapshot.columnValidation,
      assembly: this.snapshot.assembly,
      selectedBeadId: this.selectedBeadId,
      highlightedBeadId: this.snapshot.highlightedBeadId,
      completionElapsed: this.isAnimationAllowed() && this.completionStartedAt !== null
        ? this.elapsedTime * 1000 - this.completionStartedAt
        : null,
      environment: this.snapshot.level === 1 ? "calm" : "depths",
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
