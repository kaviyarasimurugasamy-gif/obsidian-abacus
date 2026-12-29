import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./constants.js";
import { clientPointToCanvas } from "./collision.js";

export class InputManager {
  constructor(canvas, { abacus, onActivateBead, onActivateColumn, onFocusColumn }) {
    if (
      !abacus
      || typeof abacus.getBeadAt !== "function"
      || typeof abacus.getColumnAt !== "function"
      || typeof onActivateBead !== "function"
      || typeof onActivateColumn !== "function"
      || typeof onFocusColumn !== "function"
    ) {
      throw new TypeError("InputManager requires an abacus assembly and bead, column, and focus handlers.");
    }

    this.canvas = canvas;
    this.abacus = abacus;
    this.onActivateBead = onActivateBead;
    this.onActivateColumn = onActivateColumn;
    this.onFocusColumn = onFocusColumn;
    this.focusedColumn = 0;
    this.handlePointerDown = (event) => this.onPointerDown(event);
    this.handleKeyDown = (event) => this.onKeyDown(event);
    this.handleContextMenu = (event) => event.preventDefault();
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    this.canvas.addEventListener("keydown", this.handleKeyDown);
    this.canvas.addEventListener("contextmenu", this.handleContextMenu);
    this.updateAccessibleLabel();
  }

  dispose() {
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("keydown", this.handleKeyDown);
    this.canvas.removeEventListener("contextmenu", this.handleContextMenu);
  }

  onPointerDown(event) {
    const point = clientPointToCanvas(
      event.clientX,
      event.clientY,
      this.canvas.getBoundingClientRect(),
      CANVAS_WIDTH,
      CANVAS_HEIGHT,
    );
    if (!point) {
      return;
    }

    const bead = this.abacus.getBeadAt(point, event.pointerType === "touch" ? 16 : 0);
    if (bead) {
      this.setFocusedColumn(bead.columnIndex);
      this.onActivateBead(bead.id, event.button === 2 ? -1 : 1);
      return;
    }

    const column = this.abacus.getColumnAt(point);
    if (column < 0) {
      return;
    }

    this.setFocusedColumn(column);
    this.onActivateColumn(column, event.button === 2 ? -1 : 1);
  }

  onKeyDown(event) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      this.setFocusedColumn(
        (this.focusedColumn + direction + this.abacus.columnCount) % this.abacus.columnCount,
      );
    } else if (event.key === "Enter" || event.key === " " || event.key === "ArrowUp") {
      event.preventDefault();
      this.onActivateColumn(this.focusedColumn, 1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      this.onActivateColumn(this.focusedColumn, -1);
    }
  }

  setFocusedColumn(column) {
    this.focusedColumn = column;
    this.onFocusColumn(column);
    this.updateAccessibleLabel();
  }

  syncFocusedColumn(column) {
    this.focusedColumn = column;
    this.updateAccessibleLabel();
  }

  updateAccessibleLabel() {
    this.canvas.setAttribute(
      "aria-label",
      `Interactive abacus. Rod ${this.focusedColumn + 1} of ${this.abacus.columnCount} selected. Use left and right arrows to move, Enter, Space, or Up Arrow to add a crystal, and Down Arrow to remove one. Individual beads can also be clicked.`,
    );
  }
}
