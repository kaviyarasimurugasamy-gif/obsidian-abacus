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
    this.levelStages = {};
    for (const [levelKey, puzzle] of Object.entries(levels)) {
      const levelNumber = Number(levelKey);
      if (!Number.isInteger(levelNumber) || levelNumber < 1) {
        throw new RangeError(`Puzzle level "${levelKey}" must be a positive integer.`);
      }
      if (!puzzle || typeof puzzle !== "object") {
        throw new TypeError("Each puzzle must be a configuration object.");
      }

      const { stages, ...puzzleConfig } = puzzle;
      this.levels[levelNumber] = normalizePuzzleConfig(puzzleConfig, columnCount, beadsPerColumn);
      if (stages !== undefined) {
        if (!Array.isArray(stages) || stages.length === 0) {
          throw new TypeError(`Puzzle level ${levelNumber} stages must be a non-empty array.`);
        }
        this.levelStages[levelNumber] = stages.map((stage, index) => {
          if (
            !stage
            || typeof stage !== "object"
            || typeof stage.title !== "string"
            || stage.title.trim().length === 0
            || typeof stage.instruction !== "string"
            || stage.instruction.trim().length === 0
            || (stage.requiresBeadInteraction !== undefined
              && typeof stage.requiresBeadInteraction !== "boolean")
            || !Array.isArray(stage.activeColumns)
            || stage.activeColumns.length === 0
            || new Set(stage.activeColumns).size !== stage.activeColumns.length
            || stage.activeColumns.some((column) => (
              !Number.isInteger(column) || column < 0 || column >= columnCount
            ))
          ) {
            throw new TypeError(`Puzzle level ${levelNumber} stage ${index + 1} has invalid guidance.`);
          }

          const { title, instruction, activeColumns, ...stagePuzzle } = stage;
          const normalizedStage = normalizePuzzleConfig(
            {
              ...puzzleConfig,
              ...stagePuzzle,
              timeLimitSeconds: puzzleConfig.timeLimitSeconds,
              beadValues: puzzleConfig.beadValues,
            },
            columnCount,
            beadsPerColumn,
          );
          if (
            normalizedStage.columnTargets.some(
              (target, column) => (target > 0) !== activeColumns.includes(column),
            )
          ) {
            throw new RangeError(
              `Puzzle level ${levelNumber} stage ${index + 1} activeColumns must match its positive targets.`,
            );
          }

          return {
            ...normalizedStage,
            title,
            instruction,
            activeColumns: [...activeColumns],
          };
        });
      }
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
    this.playerStationIndex = 0;
    this.nextNodeIndex = 0;
    this.total = 0;
    this.status = "ready";
    this.timeRemaining = this.levels[1].timeLimitSeconds;
    this.stageIndex = 0;
    this.earnedScore = 0;
    this.guidedBeadInteractionDone = false;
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

  beginTrial() {
    if (this.status !== "ready") {
      return false;
    }
    this.status = "playing";
    this.emit("trialStarted");
    return true;
  }

  getSnapshot() {
    const levelPuzzle = this.levels[this.level];
    const stages = this.levelStages[this.level];
    const puzzle = stages ? stages[this.stageIndex] : levelPuzzle;
    const columnSums = this.abacus.getColumnSums();
    const stations = levelPuzzle.stations;
    const activeNodeIndex = stations
      ? Math.min(this.nextNodeIndex, stations.length - 1)
      : null;
    const activeNode = stations ? stations[activeNodeIndex] : null;
    const activeColumns = activeNode
      ? activeNode.columns
      : puzzle.activeColumns ?? Array.from({ length: this.columnCount }, (_, column) => column);
    const target = activeNode ? activeNode.target : puzzle.target;
    const total = activeNode
      ? activeColumns.reduce((sum, column) => sum + columnSums[column], 0)
      : this.total;
    const completedNodeColumns = stations
      ? stations.slice(0, this.nextNodeIndex).flatMap((station) => station.columns)
      : [];
    const balancedColumns = activeColumns.reduce(
      (count, column) => count + Number(columnSums[column] === puzzle.columnTargets[column]),
      0,
    );
    const isComplete = activeNode
      ? activeColumns.every((column) => columnSums[column] === puzzle.columnTargets[column])
      : columnSums.every((sum, index) => sum === puzzle.columnTargets[index]);
    const allTargetsMatch = columnSums.every(
      (sum, index) => sum === levelPuzzle.columnTargets[index],
    );
    const canWorkCurrentNode = !stations
      || (
        this.nextNodeIndex < stations.length
        && this.playerStationIndex === this.nextNodeIndex
        && !this.isBoardLocked()
      );
    const completedNodeCount = stations ? Math.min(this.nextNodeIndex, stations.length) : 0;
    return {
      level: this.level,
      levelName: levelPuzzle.name,
      stageIndex: this.stageIndex,
      stageCount: stages ? stages.length : 1,
      stageTitle: puzzle.title ?? "",
      stageInstruction: puzzle.instruction ?? "",
      requiresBeadInteraction: puzzle.requiresBeadInteraction === true,
      guidedBeadInteractionDone: this.guidedBeadInteractionDone,
      isGuided: Boolean(stages),
      activeColumns: [...activeColumns],
      lockedColumns: stations
        ? Array.from({ length: this.columnCount }, (_, column) => column)
          .filter((column) => !activeColumns.includes(column))
        : [],
      playerStationIndex: this.playerStationIndex,
      activeNodeIndex,
      nextNodeIndex: stations ? this.nextNodeIndex : null,
      nodeCount: stations ? stations.length : 0,
      completedNodeCount,
      nodeProgressPercent: stations
        ? Math.round((completedNodeCount / stations.length) * 100)
        : 0,
      nodeName: activeNode?.name ?? "",
      nodeLocation: activeNode?.location ?? "",
      nodeActivationOrder: activeNode?.activationOrder ?? 0,
      nodeTarget: activeNode?.target ?? 0,
      canWorkCurrentNode,
      highlightedColumn: stages ? this.getHighlightedColumn(puzzle, columnSums) : null,
      highlightedBeadId: stages ? this.getHighlightedBeadId(puzzle, columnSums) : null,
      target,
      overallTarget: levelPuzzle.target,
      timeLimitSeconds: puzzle.timeLimitSeconds,
      timeRemaining: this.timeRemaining,
      beads: this.abacus.getColumnCounts(),
      assembly: this.abacus.getSnapshot(),
      columnTargets: [...puzzle.columnTargets],
      columnSums,
      overallTotal: this.total,
      balancedColumns,
      progressColumnCount: activeColumns.length,
      progressPercent: Math.round((balancedColumns / activeColumns.length) * 100),
      score: this.earnedScore + balancedColumns * 100
        + (this.status === "complete" ? Math.ceil(this.timeRemaining) * 10 : 0),
      columnValidation: columnSums.map((sum, index) => {
        if (stations && !activeColumns.includes(index)) {
          return completedNodeColumns.includes(index) ? "secured" : "locked";
        }
        if (this.status === "ready") {
          return "pending";
        }
        return sum === puzzle.columnTargets[index] ? "correct" : "incorrect";
      }),
      isComplete,
      allTargetsMatch,
      total,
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
    this.playerStationIndex = 0;
    this.nextNodeIndex = 0;
    this.abacus.setBeadValues(this.levels[level].beadValues);
    this.abacus.clear();
    this.total = 0;
    this.status = "ready";
    this.timeRemaining = this.levels[level].timeLimitSeconds;
    this.stageIndex = 0;
    this.earnedScore = 0;
    this.guidedBeadInteractionDone = false;
    this.selectedColumn = this.levelStages[level]?.[0].activeColumns[0] ?? 0;
    this.emit("levelChanged");
    return true;
  }

  restartLevel() {
    this.abacus.clear();
    this.playerStationIndex = 0;
    this.nextNodeIndex = 0;
    this.total = 0;
    this.status = "ready";
    this.timeRemaining = this.levels[this.level].timeLimitSeconds;
    this.stageIndex = 0;
    this.earnedScore = 0;
    this.guidedBeadInteractionDone = false;
    this.selectedColumn = this.levelStages[this.level]?.[0].activeColumns[0] ?? 0;
    this.emit("levelRestarted");
  }

  setSelectedColumn(column) {
    this.validateColumn(column);
    if (!this.canEditColumn(column)) {
      return false;
    }
    if (this.selectedColumn === column) {
      return;
    }
    this.selectedColumn = column;
    this.emit("selectionChanged");
  }

  setPlayerStation(index) {
    const stations = this.levels[this.level].stations;
    if (!stations) {
      return false;
    }
    if (!Number.isInteger(index) || index < 0 || index >= stations.length) {
      throw new RangeError(`Shattered Depths station must be between 0 and ${stations.length - 1}.`);
    }
    if (this.playerStationIndex === index) {
      return false;
    }
    this.playerStationIndex = index;
    const requiredNode = stations[this.nextNodeIndex];
    if (requiredNode?.activationOrder === index + 1) {
      this.selectedColumn = requiredNode.columns[0];
    }
    this.emit("stationChanged");
    return true;
  }

  addBead(column) {
    if (this.isBoardLocked()) {
      return false;
    }
    this.validateColumn(column);
    if (!this.canEditColumn(column)) {
      return false;
    }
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
    if (!this.canEditColumn(column)) {
      return false;
    }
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
    if (!this.canEditColumn(bead.columnIndex)) {
      return false;
    }
    const puzzle = this.levelStages[this.level]?.[this.stageIndex] ?? this.levels[this.level];
    const completesGuidedAction = puzzle.requiresBeadInteraction === true
      && beadId === this.getHighlightedBeadId(puzzle);
    if (!this.abacus.toggleBead(beadId, direction)) {
      return false;
    }

    if (completesGuidedAction) {
      this.guidedBeadInteractionDone = true;
    }
    this.selectedColumn = bead.columnIndex;
    this.recalculateTotal();
    this.status = "playing";
    this.emit("boardChanged");
    return true;
  }

  dragBead(beadId, y) {
    const bead = this.abacus.getBead(beadId);
    if (!this.canEditColumn(bead.columnIndex)) {
      return bead.position.y;
    }
    return this.abacus.dragBead(beadId, y);
  }

  settleBeadDrag(beadId, active = null) {
    const bead = this.abacus.getBead(beadId);
    if (!this.canEditColumn(bead.columnIndex)) {
      this.abacus.snapBead(beadId, bead.active);
      return false;
    }
    const puzzle = this.levelStages[this.level]?.[this.stageIndex] ?? this.levels[this.level];
    const completesGuidedAction = puzzle.requiresBeadInteraction === true
      && beadId === this.getHighlightedBeadId(puzzle);
    if (!this.abacus.snapBead(beadId, active)) {
      return false;
    }

    if (completesGuidedAction) {
      this.guidedBeadInteractionDone = true;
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

  applyHazardPenalty(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) {
      throw new RangeError("Hazard time penalties must be positive finite seconds.");
    }
    if (this.level !== 2 || this.isBoardLocked()) {
      return false;
    }

    this.timeRemaining = Math.max(0, this.timeRemaining - seconds);
    if (this.timeRemaining === 0) {
      this.status = "timeup";
      this.emit("timeUp");
      return true;
    }
    this.emit("hazardCollision");
    return true;
  }

  finishAnimations() {
    this.abacus.finishAnimations();
  }

  clearBoard() {
    if (this.isBoardLocked()) {
      return false;
    }
    const station = this.levels[this.level].stations?.[this.nextNodeIndex];
    if (this.levels[this.level].stations && !this.canWorkCurrentNode()) {
      return false;
    }
    const columns = station
      ? station.columns
      : Array.from({ length: this.columnCount }, (_, column) => column);
    for (const column of columns) {
      this.abacus.clearColumn(column);
    }
    this.recalculateTotal();
    this.status = "ready";
    this.guidedBeadInteractionDone = false;
    this.emit("boardChanged");
    return true;
  }

  checkAnswer() {
    if (this.isBoardLocked()) {
      return false;
    }
    if (this.level === 2 && this.levels[this.level].stations) {
      return this.checkNodeAnswer();
    }
    const stages = this.levelStages[this.level];
    const puzzle = stages ? stages[this.stageIndex] : this.levels[this.level];
    const columnSums = this.abacus.getColumnSums();
    const isCorrect = this.total === puzzle.target
      && columnSums.every((sum, index) => sum === puzzle.columnTargets[index]);

    if (isCorrect && puzzle.requiresBeadInteraction && !this.guidedBeadInteractionDone) {
      this.status = "playing";
      this.emit("tutorialHintRequired");
      return false;
    }

    if (isCorrect && stages && this.stageIndex < stages.length - 1) {
      this.earnedScore += puzzle.activeColumns.length * 100;
      this.stageIndex += 1;
      this.guidedBeadInteractionDone = false;
      this.selectedColumn = stages[this.stageIndex].activeColumns[0];
      this.abacus.clear();
      this.total = 0;
      this.status = "ready";
      this.emit("stageAdvanced");
      return true;
    }

    this.status = isCorrect ? "complete" : "incorrect";
    this.emit("answerChecked");
    return isCorrect;
  }

  checkNodeAnswer() {
    const puzzle = this.levels[this.level];
    const stations = puzzle.stations;
    if (!this.canWorkCurrentNode()) {
      this.emit("nodeLocationRequired");
      return false;
    }

    const node = stations[this.nextNodeIndex];
    const columnSums = this.abacus.getColumnSums();
    const nodeTotal = node.columns.reduce((sum, column) => sum + columnSums[column], 0);
    const nodeIsCorrect = nodeTotal === node.target
      && node.columns.every((column) => columnSums[column] === puzzle.columnTargets[column]);
    if (!nodeIsCorrect) {
      this.status = "incorrect";
      this.emit("answerChecked");
      return false;
    }

    if (this.nextNodeIndex < stations.length - 1) {
      this.earnedScore += node.columns.length * 100;
      this.nextNodeIndex += 1;
      this.selectedColumn = stations[this.nextNodeIndex].columns[0];
      this.status = "ready";
      this.emit("nodeAdvanced");
      return true;
    }

    const everyNodeIsExact = stations.every((station) => (
      station.columns.reduce((sum, column) => sum + columnSums[column], 0) === station.target
      && station.columns.every((column) => columnSums[column] === puzzle.columnTargets[column])
    ));
    const everyColumnIsExact = columnSums.every(
      (sum, column) => sum === puzzle.columnTargets[column],
    );
    if (!everyNodeIsExact || !everyColumnIsExact || this.total !== puzzle.target) {
      this.status = "incorrect";
      this.emit("answerChecked");
      return false;
    }

    this.nextNodeIndex += 1;
    this.status = "complete";
    this.emit("answerChecked");
    return true;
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

  canWorkCurrentNode() {
    const stations = this.levels[this.level].stations;
    return !this.isBoardLocked()
      && (
        !stations
        || (
          this.nextNodeIndex < stations.length
          && this.playerStationIndex === this.nextNodeIndex
        )
      );
  }

  canEditColumn(column) {
    if (!this.canWorkCurrentNode()) {
      return false;
    }
    const station = this.levels[this.level].stations?.[this.nextNodeIndex];
    return !station || station.columns.includes(column);
  }

  recalculateTotal() {
    this.total = this.abacus.getTotal();
  }

  getHighlightedColumn(puzzle, columnSums = this.abacus.getColumnSums()) {
    const activeColumns = puzzle.activeColumns
      ?? Array.from({ length: this.columnCount }, (_, column) => column);
    const unbalancedColumn = activeColumns.find(
      (column) => columnSums[column] !== puzzle.columnTargets[column],
    );
    if (
      unbalancedColumn === undefined
      && puzzle.requiresBeadInteraction
      && !this.guidedBeadInteractionDone
    ) {
      return activeColumns[0];
    }
    return unbalancedColumn ?? null;
  }

  getHighlightedBeadId(puzzle, columnSums = this.abacus.getColumnSums()) {
    const column = this.getHighlightedColumn(puzzle, columnSums);
    if (column === null) {
      return null;
    }

    const isBelowTarget = columnSums[column] < puzzle.columnTargets[column];
    const candidates = this.abacus.beads
      .filter((bead) => bead.columnIndex === column && bead.active !== isBelowTarget)
      .sort((first, second) => second.index - first.index);
    return candidates[0]?.id ?? null;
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
