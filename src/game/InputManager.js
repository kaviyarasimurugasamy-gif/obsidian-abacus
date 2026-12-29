import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./constants.js";
import { clientPointToCanvas } from "./collision.js";

const DRAG_THRESHOLD = 4;

export class InputManager {
  constructor(canvas, {
    abacus,
    onActivateBead,
    onActivateColumn,
    onFocusColumn,
    onSelectBead,
    onDragBead,
    onSettleBead,
    onCancelBeadDrag,
  }) {
    if (
      !abacus
      || typeof abacus.getBeadAt !== "function"
      || typeof abacus.getColumnAt !== "function"
      || typeof onActivateBead !== "function"
      || typeof onActivateColumn !== "function"
      || typeof onFocusColumn !== "function"
      || typeof onSelectBead !== "function"
      || typeof onDragBead !== "function"
      || typeof onSettleBead !== "function"
      || typeof onCancelBeadDrag !== "function"
    ) {
      throw new TypeError("InputManager requires an abacus assembly and bead, column, selection, and drag handlers.");
    }

    this.canvas = canvas;
    this.abacus = abacus;
    this.onActivateBead = onActivateBead;
    this.onActivateColumn = onActivateColumn;
    this.onFocusColumn = onFocusColumn;
    this.onSelectBead = onSelectBead;
    this.onDragBead = onDragBead;
    this.onSettleBead = onSettleBead;
    this.onCancelBeadDrag = onCancelBeadDrag;
    this.focusedColumn = 0;
    this.selectedBeadId = abacus.beads[0].id;
    this.drag = null;
    this.handlePointerDown = (event) => this.onPointerDown(event);
    this.handlePointerMove = (event) => this.onPointerMove(event);
    this.handlePointerUp = (event) => this.onPointerUp(event);
    this.handlePointerCancel = (event) => this.cancelPointerDrag(event);
    this.handleLostPointerCapture = (event) => this.cancelPointerDrag(event);
    this.handleKeyDown = (event) => this.onKeyDown(event);
    this.handleContextMenu = (event) => event.preventDefault();
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    this.canvas.addEventListener("pointermove", this.handlePointerMove);
    this.canvas.addEventListener("pointerup", this.handlePointerUp);
    this.canvas.addEventListener("pointercancel", this.handlePointerCancel);
    this.canvas.addEventListener("lostpointercapture", this.handleLostPointerCapture);
    this.canvas.addEventListener("keydown", this.handleKeyDown);
    this.canvas.addEventListener("contextmenu", this.handleContextMenu);
    this.updateAccessibleLabel();
  }

  dispose() {
    if (this.drag) {
      this.cancelDrag();
    }
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("pointerup", this.handlePointerUp);
    this.canvas.removeEventListener("pointercancel", this.handlePointerCancel);
    this.canvas.removeEventListener("lostpointercapture", this.handleLostPointerCapture);
    this.canvas.removeEventListener("keydown", this.handleKeyDown);
    this.canvas.removeEventListener("contextmenu", this.handleContextMenu);
  }

  onPointerDown(event) {
    if (this.drag || (event.button !== 0 && event.button !== 2)) {
      return;
    }

    const point = this.canvasPoint(event);
    if (!point) {
      return;
    }

    const hitTolerance = event.pointerType === "touch" ? 16 : event.pointerType === "pen" ? 8 : 0;
    const bead = this.abacus.getBeadAt(point, hitTolerance);
    if (bead) {
      this.selectBead(bead);
      this.canvas.focus({ preventScroll: true });
      if (event.button === 2) {
        this.onActivateBead(bead.id, -1);
        return;
      }

      this.drag = {
        pointerId: event.pointerId,
        beadId: bead.id,
        pointerStartY: point.y,
        beadStartY: bead.position.y,
        activeAtStart: bead.active,
        moved: false,
      };
      this.canvas.classList.add("is-dragging");
      this.updateAccessibleLabel();
      this.canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }

    const column = this.abacus.getColumnAt(point);
    if (column < 0) {
      return;
    }

    this.setFocusedColumn(column);
    this.onActivateColumn(column, event.button === 2 ? -1 : 1);
  }

  onPointerMove(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) {
      return;
    }

    const point = this.canvasPoint(event);
    if (!point) {
      return;
    }
    const deltaY = point.y - this.drag.pointerStartY;
    if (!this.drag.moved && Math.abs(deltaY) < DRAG_THRESHOLD) {
      return;
    }

    this.drag.moved = true;
    this.onDragBead(this.drag.beadId, this.drag.beadStartY + deltaY);
    event.preventDefault();
  }

  onPointerUp(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) {
      return;
    }

    this.onPointerMove(event);
    const drag = this.drag;
    this.drag = null;
    this.canvas.classList.remove("is-dragging");
    if (drag.moved) {
      this.onSettleBead(drag.beadId);
    } else {
      this.onActivateBead(drag.beadId, 1);
    }
    this.updateAccessibleLabel();
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
  }

  cancelPointerDrag(event) {
    if (this.drag && event.pointerId === this.drag.pointerId) {
      this.cancelDrag();
    }
  }

  cancelDrag() {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    this.drag = null;
    this.canvas.classList.remove("is-dragging");
    this.onCancelBeadDrag(drag.beadId, drag.activeAtStart);
    this.updateAccessibleLabel();
    if (this.canvas.hasPointerCapture(drag.pointerId)) {
      this.canvas.releasePointerCapture(drag.pointerId);
    }
  }

  onKeyDown(event) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      const column = (this.focusedColumn + direction + this.abacus.columnCount) % this.abacus.columnCount;
      this.selectColumn(column);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const selected = this.abacus.getBead(this.selectedBeadId);
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const index = Math.min(
        Math.max(selected.index + direction, 0),
        this.abacus.beadsPerColumn - 1,
      );
      this.selectBead(this.abacus.beads.find(
        (bead) => bead.columnIndex === this.focusedColumn && bead.index === index,
      ));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.onActivateBead(this.selectedBeadId, 1);
    }
  }

  selectColumn(column) {
    const selected = this.abacus.getBead(this.selectedBeadId);
    const bead = this.abacus.beads.find(
      (entry) => entry.columnIndex === column && entry.index === selected.index,
    );
    this.selectBead(bead);
  }

  selectBead(bead) {
    if (!bead) {
      return;
    }
    this.focusedColumn = bead.columnIndex;
    this.selectedBeadId = bead.id;
    this.onFocusColumn(bead.columnIndex);
    this.onSelectBead(bead.id);
    this.updateAccessibleLabel();
  }

  setFocusedColumn(column) {
    const selected = this.abacus.getBead(this.selectedBeadId);
    const bead = this.abacus.beads.find(
      (entry) => entry.columnIndex === column && entry.index === selected.index,
    );
    this.selectBead(bead);
  }

  syncFocusedColumn(column) {
    this.focusedColumn = column;
    const selected = this.abacus.getBead(this.selectedBeadId);
    if (selected.columnIndex !== column) {
      const bead = this.abacus.beads.find(
        (entry) => entry.columnIndex === column && entry.index === selected.index,
      );
      this.selectedBeadId = bead.id;
      this.onSelectBead(bead.id);
    }
    this.updateAccessibleLabel();
  }

  syncFocusedBead(beadId) {
    const bead = this.abacus.getBead(beadId);
    this.focusedColumn = bead.columnIndex;
    this.selectedBeadId = bead.id;
    this.updateAccessibleLabel();
  }

  canvasPoint(event) {
    return clientPointToCanvas(
      event.clientX,
      event.clientY,
      this.canvas.getBoundingClientRect(),
      CANVAS_WIDTH,
      CANVAS_HEIGHT,
    );
  }

  updateAccessibleLabel() {
    const bead = this.abacus.getBead(this.selectedBeadId);
    const action = this.drag
      ? "Dragging. Release to snap the bead into place."
      : "Use Left or Right to choose a rod, Up or Down to select a bead, and Enter or Space to slide it.";
    this.canvas.setAttribute(
      "aria-label",
      `Interactive abacus. Rod ${bead.columnIndex + 1} of ${this.abacus.columnCount}, bead ${bead.index + 1} of ${this.abacus.beadsPerColumn}, ${bead.active ? "engaged" : "resting"}. ${action}`,
    );
  }
}
