import { BEADS_PER_COLUMN, COLUMN_COUNT } from "./constants.js";
import { AbacusAssembly } from "./AbacusAssembly.js";
import { normalizePuzzleConfig } from "./puzzles.js";

export class GameState {
  constructor({ levels, progress, columnCount = COLUMN_COUNT, beadsPerColumn = BEADS_PER_COLUMN }) {
    if (
      !levels
      || typeof levels !== "object"
      || !Object.prototype.hasOwnProperty.call(levels, 1)
    ) {
      throw new TypeError("GameState requires a level-one puzzle configuration.");
    }
    if (!Number.isInteger(columnCount) || columnCount < 1) {
      throw new RangeError("GameState columnCount must be a positive integer.");
    }
    if (!Number.isInteger(beadsPerColumn) || beadsPerColumn < 1) {
      throw new RangeError("GameState beadsPerColumn must be a positive integer.");
    }

    this.levels = {};
    for (const [levelKey, puzzle] of Object.entries(levels)) {
      const levelNumber = Number(levelKey);
      if (!Number.isInteger(levelNumber) || levelNumber < 1) {
        throw new RangeError(`Puzzle level "${levelKey}" must be a positive integer.`);
      }
      this.levels[levelNumber] = normalizePuzzleConfig(puzzle, columnCount, beadsPerColumn);
    }

    this.columnCount = columnCount;
    this.beadsPerColumn = beadsPerColumn;
    this.abacus = new AbacusAssembly({
      columnCount,
      beadsPerColumn,
      beadValues: this.levels[1].beadValues,
    });
    this.progress = {
      level1Complete: Boolean(progress && progress.level1Complete === true),
      level2Complete: Boolean(progress && progress.level1Complete === true && progress.level2Complete === true),
    };
    this.level = 1;
    this.total = 0;
    this.status = "ready";
    this.timeRemaining = this.levels[1].timeLimitSeconds;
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
    const puzzle = this.levels[this.level];
    const columnSums = this.abacus.getColumnSums();
    const balancedColumns = columnSums.reduce(
      (count, sum, index) => count + Number(sum === puzzle.columnTargets[index]),
      0,
    );
    const isComplete = balancedColumns === this.columnCount;
    return {
      level: this.level,
      target: puzzle.target,
      timeLimitSeconds: puzzle.timeLimitSeconds,
      timeRemaining: this.timeRemaining,
      beads: this.abacus.getColumnCounts(),
      assembly: this.abacus.getSnapshot(),
      columnTargets: [...puzzle.columnTargets],
      columnSums,
      balancedColumns,
      progressPercent: Math.round((balancedColumns / this.columnCount) * 100),
      score: balancedColumns * 100
        + (this.status === "complete" ? Math.ceil(this.timeRemaining) * 10 : 0),
      columnValidation: columnSums.map((sum, index) => {
        if (this.status === "ready") {
          return "pending";
        }
        return sum === puzzle.columnTargets[index] ? "correct" : "incorrect";
      }),
      isComplete,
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
    this.abacus.setBeadValues(this.levels[level].beadValues);
    this.abacus.clear();
    this.total = 0;
    this.status = "ready";
    this.timeRemaining = this.levels[level].timeLimitSeconds;
    this.emit("levelChanged");
    return true;
  }

  restartLevel() {
    this.abacus.clear();
    this.total = 0;
    this.status = "ready";
    this.timeRemaining = this.levels[this.level].timeLimitSeconds;
    this.emit("levelRestarted");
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
    if (this.isBoardLocked()) {
      return false;
    }
    this.validateColumn(column);
    this.selectedColumn = column;
    this.abacus.cycleColumn(column);
    this.recalculateTotal();
    this.status = "playing";
    this.emit("boardChanged");
  }

  removeBead(column) {
    if (this.isBoardLocked()) {
      return false;
    }
    this.validateColumn(column);
    this.selectedColumn = column;
    this.abacus.removeBead(column);
    this.recalculateTotal();
    this.status = "playing";
    this.emit("boardChanged");
  }

  toggleBead(beadId, direction = 1) {
    if (this.isBoardLocked()) {
      return false;
    }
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
    if (this.isBoardLocked()) {
      return this.abacus.getBead(beadId).position.y;
    }
    return this.abacus.dragBead(beadId, y);
  }

  settleBeadDrag(beadId, active = null) {
    if (this.isBoardLocked()) {
      return false;
    }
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
    if (this.status === "complete" || this.status === "timeup") {
      return;
    }

    const previousSecond = Math.ceil(this.timeRemaining);
    this.timeRemaining = Math.max(0, this.timeRemaining - deltaTime);
    if (this.timeRemaining === 0) {
      this.status = "timeup";
      this.emit("timeUp");
    } else if (Math.ceil(this.timeRemaining) !== previousSecond) {
      this.emit("timerChanged");
    }
  }

  finishAnimations() {
    this.abacus.finishAnimations();
  }

  clearBoard() {
    if (this.isBoardLocked()) {
      return false;
    }
    this.abacus.clear();
    this.total = 0;
    this.status = "ready";
    this.emit("boardChanged");
    return true;
  }

  checkAnswer() {
    if (this.status === "timeup") {
      return false;
    }
    const puzzle = this.levels[this.level];
    const columnSums = this.abacus.getColumnSums();
    const isCorrect = this.total === puzzle.target
      && columnSums.every((sum, index) => sum === puzzle.columnTargets[index]);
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

  isBoardLocked() {
    return this.status === "timeup" || this.status === "complete";
  }

  emit(reason) {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot, reason);
    }
  }
}
