import {
  ABACUS_LAYOUT,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  COLUMN_COUNT,
} from "./constants.js";
import { clientPointToCanvas, pointInRect } from "./collision.js";

export class InputManager {
  constructor(canvas, { onActivateColumn, onFocusColumn }) {
    if (typeof onActivateColumn !== "function" || typeof onFocusColumn !== "function") {
      throw new TypeError("InputManager requires column activation and focus handlers.");
    }

    this.canvas = canvas;
    this.onActivateColumn = onActivateColumn;
    this.onFocusColumn = onFocusColumn;
    this.focusedColumn = 0;
    const spacing = ABACUS_LAYOUT.inner.width / (COLUMN_COUNT + 1);
    this.rodHitAreas = Array.from({ length: COLUMN_COUNT }, (_, column) => ({
      x: ABACUS_LAYOUT.inner.x + spacing * column + spacing / 2,
      y: ABACUS_LAYOUT.rodTop,
      width: spacing,
      height: ABACUS_LAYOUT.rodBottom - ABACUS_LAYOUT.rodTop,
    }));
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

    const column = this.rodHitAreas.findIndex((area) => pointInRect(point, area));
    if (column === -1) {
      return;
    }

    this.setFocusedColumn(column);
    this.onActivateColumn(column, event.button === 2 ? -1 : 1);
  }

  onKeyDown(event) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      this.setFocusedColumn((this.focusedColumn + direction + COLUMN_COUNT) % COLUMN_COUNT);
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
      `Interactive abacus. Rod ${this.focusedColumn + 1} of ${COLUMN_COUNT} selected. Use left and right arrows to move, Enter, Space, or Up Arrow to add a crystal, and Down Arrow to remove one.`,
    );
  }
}
