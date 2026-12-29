import { BEADS_PER_COLUMN, COLUMN_COUNT } from "./constants.js";
import { AbacusAssembly } from "./AbacusAssembly.js";

export class GameState {
  constructor({ levels, progress, columnCount = COLUMN_COUNT, beadsPerColumn = BEADS_PER_COLUMN }) {
    if (
      !levels
      || !Object.prototype.hasOwnProperty.call(levels, 1)
      || !Object.values(levels).every((level) => Number.isInteger(level.target) && level.target >= 0)
    ) {
      throw new TypeError("GameState requires level one and non-negative integer level targets.");
    }
    if (!Number.isInteger(columnCount) || columnCount < 1) {
      throw new RangeError("GameState columnCount must be a positive integer.");
    }
    if (!Number.isInteger(beadsPerColumn) || beadsPerColumn < 1) {
      throw new RangeError("GameState beadsPerColumn must be a positive integer.");
    }

    this.levels = levels;
    this.columnCount = columnCount;
    this.beadsPerColumn = beadsPerColumn;
    this.abacus = new AbacusAssembly({ columnCount, beadsPerColumn });
    this.progress = {
      level1Complete: Boolean(progress && progress.level1Complete === true),
      level2Complete: Boolean(progress && progress.level1Complete === true && progress.level2Complete === true),
    };
    this.level = 1;
    this.total = 0;
    this.status = "ready";
    this.selectedColumn = 0;
    this.listeners = new Set();
  }

  subscribe(listener) {
    if (typeof listener !== "function") {
      throw new TypeError("GameState listeners must be functions.");
    }
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot() {
    return {
      level: this.level,
      target: this.levels[this.level].target,
      beads: this.abacus.getColumnCounts(),
      assembly: this.abacus.getSnapshot(),
      total: this.total,
      status: this.status,
      selectedColumn: this.selectedColumn,
      progress: { ...this.progress },
    };
  }

  selectLevel(level) {
    if (!Number.isInteger(level) || !Object.prototype.hasOwnProperty.call(this.levels, level)) {
      throw new RangeError(`Level ${level} is not configured.`);
    }
    if (level > 1 && !this.progress.level1Complete) {
      return false;
    }

    this.level = level;
    this.abacus.clear();
    this.total = 0;
    this.status = "ready";
    this.emit("levelChanged");
    return true;
  }

  setSelectedColumn(column) {
    this.validateColumn(column);
    if (this.selectedColumn === column) {
      return;
    }
    this.selectedColumn = column;
    this.emit("selectionChanged");
  }

  addBead(column) {
    this.validateColumn(column);
    this.selectedColumn = column;
    this.abacus.cycleColumn(column);
    this.recalculateTotal();
    this.status = "playing";
    this.emit("boardChanged");
  }

  removeBead(column) {
    this.validateColumn(column);
    this.selectedColumn = column;
    this.abacus.removeBead(column);
    this.recalculateTotal();
    this.status = "playing";
    this.emit("boardChanged");
  }

  toggleBead(beadId, direction = 1) {
    const bead = this.abacus.getBead(beadId);
    if (!this.abacus.toggleBead(beadId, direction)) {
      return false;
    }

    this.selectedColumn = bead.columnIndex;
    this.recalculateTotal();
    this.status = "playing";
    this.emit("boardChanged");
    return true;
  }

  dragBead(beadId, y) {
    return this.abacus.dragBead(beadId, y);
  }

  settleBeadDrag(beadId, active = null) {
    const bead = this.abacus.getBead(beadId);
    if (!this.abacus.snapBead(beadId, active)) {
      return false;
    }

    this.selectedColumn = bead.columnIndex;
    this.recalculateTotal();
    this.status = "playing";
    this.emit("boardChanged");
    return true;
  }

  cancelBeadDrag(beadId, active) {
    this.abacus.snapBead(beadId, active);
  }

  update(deltaTime) {
    this.abacus.update(deltaTime);
  }

  finishAnimations() {
    this.abacus.finishAnimations();
  }

  clearBoard() {
    this.abacus.clear();
    this.total = 0;
    this.status = "ready";
    this.emit("boardChanged");
  }

  checkAnswer() {
    const isCorrect = this.total === this.levels[this.level].target;
    this.status = isCorrect ? "complete" : "incorrect";
    this.emit("answerChecked");
    return isCorrect;
  }

  setProgress(progress) {
    if (!progress || typeof progress.level1Complete !== "boolean" || typeof progress.level2Complete !== "boolean") {
      throw new TypeError("Progress must include boolean completion values for levels one and two.");
    }
    this.progress = {
      level1Complete: progress.level1Complete,
      level2Complete: progress.level1Complete && progress.level2Complete,
    };
    this.emit("progressChanged");
  }

  validateColumn(column) {
    if (!Number.isInteger(column) || column < 0 || column >= this.columnCount) {
      throw new RangeError(`Abacus column must be between 0 and ${this.columnCount - 1}.`);
    }
  }

  recalculateTotal() {
    this.total = this.abacus.getTotal();
  }

  emit(reason) {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot, reason);
    }
  }
}
