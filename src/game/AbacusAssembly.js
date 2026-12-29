import { pointInCircle, pointInRect } from "./collision.js";
import {
  ABACUS_LAYOUT,
  BEADS_PER_COLUMN,
  COLUMN_COUNT,
} from "./constants.js";

const RAIL_CLEARANCE = 2;
const SLIDE_DURATION = 0.18;

export class AbacusAssembly {
  constructor({
    columnCount = COLUMN_COUNT,
    beadsPerColumn = BEADS_PER_COLUMN,
    layout = ABACUS_LAYOUT,
    beadValues,
  } = {}) {
    if (!Number.isInteger(columnCount) || columnCount < 1) {
      throw new RangeError("AbacusAssembly columnCount must be a positive integer.");
    }
    if (!Number.isInteger(beadsPerColumn) || beadsPerColumn < 1) {
      throw new RangeError("AbacusAssembly beadsPerColumn must be a positive integer.");
    }
    if (
      !layout
      || !layout.inner
      || ![
        layout.inner.x,
        layout.inner.width,
        layout.rodTop,
        layout.rodBottom,
        layout.upperRailY,
        layout.lowerRailY,
        layout.beadRadius,
        layout.beadSpacing,
        layout.activeOffset,
      ].every(Number.isFinite)
      || layout.beadRadius <= 0
      || layout.beadSpacing <= 0
      || layout.activeOffset < 0
    ) {
      throw new TypeError("AbacusAssembly requires finite dimensions and a positive bead layout.");
    }

    const columnSpacing = layout.inner.width / (columnCount + 1);
    if (columnSpacing <= layout.beadRadius * 2) {
      throw new RangeError("Abacus columns are too narrow to keep beads from overlapping.");
    }
    const furthestBead = (
      layout.upperRailY
      + layout.beadRadius
      + RAIL_CLEARANCE
      + (beadsPerColumn - 1) * layout.beadSpacing
      + layout.activeOffset
    );
    if (
      layout.beadSpacing < layout.beadRadius * 2 + layout.activeOffset
      || furthestBead > layout.lowerRailY - layout.beadRadius - RAIL_CLEARANCE
    ) {
      throw new RangeError("Abacus beads do not fit safely between the crossbars.");
    }

    this.columnCount = columnCount;
    this.beadsPerColumn = beadsPerColumn;
    this.layout = layout;
    this.beadRadius = layout.beadRadius;
    this.columns = Array.from({ length: columnCount }, (_, index) => {
      const x = layout.inner.x + columnSpacing * (index + 1);
      return {
        id: `column-${String(index + 1).padStart(2, "0")}`,
        index,
        x,
        railId: `rail-${String(index + 1).padStart(2, "0")}`,
        bounds: {
          x: x - columnSpacing / 2,
          y: layout.rodTop,
          width: columnSpacing,
          height: layout.rodBottom - layout.rodTop,
        },
      };
    });
    this.rails = this.columns.map((column) => ({
      id: column.railId,
      columnId: column.id,
      x: column.x,
      top: layout.upperRailY + this.beadRadius + RAIL_CLEARANCE,
      bottom: layout.lowerRailY - this.beadRadius - RAIL_CLEARANCE,
      bounds: {
        x: column.x - this.beadRadius,
        y: layout.upperRailY + this.beadRadius + RAIL_CLEARANCE,
        width: this.beadRadius * 2,
        height: layout.lowerRailY - layout.upperRailY - this.beadRadius * 2 - RAIL_CLEARANCE * 2,
      },
    }));
    this.crossbars = [
      { id: "crossbar-upper", y: layout.upperRailY },
      { id: "crossbar-lower", y: layout.lowerRailY },
    ];
    this.beads = this.columns.flatMap((column) => (
      Array.from({ length: beadsPerColumn }, (_, index) => ({
        id: `${column.id}-bead-${String(index + 1).padStart(2, "0")}`,
        index,
        value: 1,
        columnId: column.id,
        columnIndex: column.index,
        railId: column.railId,
        active: false,
        dragging: false,
        previewActive: false,
        position: {
          x: column.x,
          y: layout.upperRailY + this.beadRadius + RAIL_CLEARANCE + index * layout.beadSpacing,
          zone: "upper",
          slot: index,
        },
        fromY: layout.upperRailY + this.beadRadius + RAIL_CLEARANCE + index * layout.beadSpacing,
        targetY: layout.upperRailY + this.beadRadius + RAIL_CLEARANCE + index * layout.beadSpacing,
        slideElapsed: SLIDE_DURATION,
      }))
    ));

    for (let column = 0; column < this.columnCount; column += 1) {
      this.layoutColumn(column);
    }
    if (beadValues !== undefined) {
      this.setBeadValues(beadValues);
    }
    this.validate();
  }

  addBead(columnIndex) {
    this.validateColumn(columnIndex);
    const bead = this.beads
      .filter((entry) => entry.columnIndex === columnIndex && !entry.active)
      .sort((first, second) => second.index - first.index)[0];
    return bead ? this.setBeadActive(bead.id, true) : false;
  }

  removeBead(columnIndex) {
    this.validateColumn(columnIndex);
    const bead = this.beads
      .filter((entry) => entry.columnIndex === columnIndex && entry.active)
      .sort((first, second) => first.index - second.index)[0];
    return bead ? this.setBeadActive(bead.id, false) : false;
  }

  cycleColumn(columnIndex) {
    this.validateColumn(columnIndex);
    if (this.getColumnCount(columnIndex) === this.beadsPerColumn) {
      this.clearColumn(columnIndex);
      return;
    }
    this.addBead(columnIndex);
  }

  toggleBead(beadId, direction = 1) {
    const bead = this.getBead(beadId);
    if (direction < 0) {
      return bead.active ? this.setBeadActive(beadId, false) : false;
    }
    return this.setBeadActive(beadId, !bead.active);
  }

  dragBead(beadId, y) {
    if (!Number.isFinite(y)) {
      throw new TypeError("Bead drag position must be finite.");
    }

    const bead = this.getBead(beadId);
    const { minimum, maximum } = this.getBeadDragRange(beadId);
    bead.position.y = Math.min(Math.max(y, minimum), maximum);
    bead.dragging = true;
    bead.previewActive = bead.position.y >= minimum + this.layout.activeOffset / 2;
    this.validate();
    return bead.position.y;
  }

  snapBead(beadId, active = null) {
    const bead = this.getBead(beadId);
    const minimum = this.getBeadDragRange(beadId).minimum;
    const shouldBeActive = active === null
      ? this.layout.activeOffset > 0
        && bead.position.y >= minimum + this.layout.activeOffset / 2
      : active;
    if (typeof shouldBeActive !== "boolean") {
      throw new TypeError("Bead snap state must be a boolean or null.");
    }

    const changed = bead.active !== shouldBeActive;
    bead.active = shouldBeActive;
    bead.dragging = false;
    bead.previewActive = shouldBeActive;
    this.layoutColumn(bead.columnIndex);
    this.validate();
    return changed;
  }

  getBeadDragRange(beadId) {
    const bead = this.getBead(beadId);
    const rail = this.rails[bead.columnIndex];
    const restPosition = (
      this.layout.upperRailY
      + this.beadRadius
      + RAIL_CLEARANCE
      + bead.index * this.layout.beadSpacing
    );
    return {
      minimum: Math.max(rail.top, restPosition),
      maximum: Math.min(rail.bottom, restPosition + this.layout.activeOffset),
    };
  }

  setBeadActive(beadId, active) {
    if (typeof active !== "boolean") {
      throw new TypeError("Bead active state must be a boolean.");
    }
    const bead = this.getBead(beadId);
    if (bead.active === active) {
      return false;
    }

    bead.active = active;
    bead.dragging = false;
    bead.previewActive = active;
    this.layoutColumn(bead.columnIndex);
    this.validate();
    return true;
  }

  clearColumn(columnIndex) {
    this.validateColumn(columnIndex);
    for (const bead of this.beads) {
      if (bead.columnIndex === columnIndex) {
        bead.active = false;
        bead.dragging = false;
        bead.previewActive = false;
      }
    }
    this.layoutColumn(columnIndex);
    this.validate();
  }

  clear() {
    for (let columnIndex = 0; columnIndex < this.columnCount; columnIndex += 1) {
      this.clearColumn(columnIndex);
    }
  }

  setBeadValues(beadValues) {
    if (
      !Array.isArray(beadValues)
      || beadValues.length !== this.columnCount
      || beadValues.some((column) => (
        !Array.isArray(column)
        || column.length !== this.beadsPerColumn
        || column.some((value) => !Number.isSafeInteger(value) || value < 1)
      ))
    ) {
      throw new RangeError("Bead values must provide a positive integer value for every bead.");
    }

    for (const bead of this.beads) {
      bead.value = beadValues[bead.columnIndex][bead.index];
    }
    this.validate();
  }

  update(deltaTime) {
    if (!Number.isFinite(deltaTime) || deltaTime < 0) {
      throw new RangeError("AbacusAssembly update delta must be a non-negative finite number.");
    }
    const elapsed = Math.min(Math.max(deltaTime, 0), 0.05);
    for (const bead of this.beads) {
      if (bead.slideElapsed >= SLIDE_DURATION) {
        continue;
      }
      bead.slideElapsed = Math.min(bead.slideElapsed + elapsed, SLIDE_DURATION);
      const progress = bead.slideElapsed / SLIDE_DURATION;
      const eased = 1 - (1 - progress) ** 3;
      bead.position.y = bead.fromY + (bead.targetY - bead.fromY) * eased;
      if (progress === 1) {
        bead.position.y = bead.targetY;
      }
    }
  }

  finishAnimations() {
    for (const bead of this.beads) {
      bead.position.y = bead.targetY;
      bead.slideElapsed = SLIDE_DURATION;
    }
    this.validate();
  }

  getBeadAt(point, tolerance = 0) {
    if (!Number.isFinite(tolerance) || tolerance < 0) {
      throw new RangeError("Bead hit-test tolerance must be a non-negative finite number.");
    }

    let nearestBead = null;
    let nearestDistance = Infinity;
    for (const bead of this.beads) {
      const deltaX = point.x - bead.position.x;
      const deltaY = point.y - bead.position.y;
      const distance = deltaX * deltaX + deltaY * deltaY;
      if (
        pointInCircle(point, {
          x: bead.position.x,
          y: bead.position.y,
          radius: this.beadRadius + tolerance,
        })
        && distance < nearestDistance
      ) {
        nearestBead = bead;
        nearestDistance = distance;
      }
    }
    return nearestBead;
  }

  getColumnAt(point) {
    const column = this.columns.find((entry) => pointInRect(point, entry.bounds));
    return column ? column.index : -1;
  }

  getBead(beadId) {
    const bead = this.beads.find((entry) => entry.id === beadId);
    if (!bead) {
      throw new RangeError(`Abacus bead "${beadId}" does not exist.`);
    }
    return bead;
  }

  getColumnCount(columnIndex) {
    this.validateColumn(columnIndex);
    return this.beads.reduce(
      (count, bead) => count + Number(bead.columnIndex === columnIndex && bead.active),
      0,
    );
  }

  getColumnCounts() {
    return this.columns.map((column) => this.getColumnCount(column.index));
  }

  getColumnSum(columnIndex) {
    this.validateColumn(columnIndex);
    return this.beads.reduce(
      (sum, bead) => sum + (bead.columnIndex === columnIndex && bead.active ? bead.value : 0),
      0,
    );
  }

  getColumnSums() {
    return this.columns.map((column) => this.getColumnSum(column.index));
  }

  getTotal() {
    return this.beads.reduce((sum, bead) => sum + (bead.active ? bead.value : 0), 0);
  }

  getSnapshot() {
    return {
      columnCount: this.columnCount,
      beadsPerColumn: this.beadsPerColumn,
      beadRadius: this.beadRadius,
      beadSpacing: this.layout.beadSpacing,
      activeOffset: this.layout.activeOffset,
      columns: this.columns.map((column) => ({
        ...column,
        bounds: { ...column.bounds },
      })),
      rails: this.rails.map((rail) => ({
        ...rail,
        bounds: { ...rail.bounds },
      })),
      crossbars: this.crossbars.map((crossbar) => ({ ...crossbar })),
      beads: this.beads.map((bead) => ({
        id: bead.id,
        index: bead.index,
        value: bead.value,
        columnId: bead.columnId,
        columnIndex: bead.columnIndex,
        railId: bead.railId,
        active: bead.active,
        dragging: bead.dragging,
        previewActive: bead.previewActive,
        position: { ...bead.position },
      })),
    };
  }

  validate() {
    const beadIds = new Set();
    for (const bead of this.beads) {
      const column = this.columns[bead.columnIndex];
      const rail = this.rails[bead.columnIndex];
      if (
        beadIds.has(bead.id)
        || !Number.isSafeInteger(bead.value)
        || bead.value < 1
        || !column
        || bead.columnId !== column.id
        || bead.railId !== rail.id
        || bead.active !== (bead.position.zone === "engaged")
        || typeof bead.dragging !== "boolean"
        || typeof bead.previewActive !== "boolean"
        || !["rest", "engaged"].includes(bead.position.zone)
        || !Number.isInteger(bead.position.slot)
        || bead.position.slot < 0
        || bead.position.slot >= this.beadsPerColumn
        || !Number.isFinite(bead.position.x)
        || !Number.isFinite(bead.position.y)
        || Math.abs(bead.position.x - rail.x) > 0.001
        || bead.position.x - this.beadRadius < column.bounds.x
        || bead.position.x + this.beadRadius > column.bounds.x + column.bounds.width
        || bead.position.y < rail.top
        || bead.position.y > rail.bottom
      ) {
        throw new Error(`Abacus bead "${bead.id}" has an invalid identity, association, or position.`);
      }
      beadIds.add(bead.id);
    }

    for (const column of this.columns) {
      const columnBeads = this.beads.filter((bead) => bead.columnId === column.id);
      for (let index = 1; index < columnBeads.length; index += 1) {
        if (
          Math.abs(columnBeads[index].position.y - columnBeads[index - 1].position.y)
          < this.beadRadius * 2 - 0.0001
        ) {
          throw new Error(`Beads on "${column.id}" overlap.`);
        }
      }
    }
    return true;
  }

  validateColumn(columnIndex) {
    if (!Number.isInteger(columnIndex) || columnIndex < 0 || columnIndex >= this.columnCount) {
      throw new RangeError(`Abacus column must be between 0 and ${this.columnCount - 1}.`);
    }
  }

  layoutColumn(columnIndex) {
    const columnBeads = this.beads.filter((bead) => bead.columnIndex === columnIndex);
    const upperStart = this.layout.upperRailY + this.beadRadius + RAIL_CLEARANCE;
    columnBeads.forEach((bead) => {
      const targetY = upperStart
        + bead.index * this.layout.beadSpacing
        + (bead.active ? this.layout.activeOffset : 0);
      this.setBeadPosition(bead, targetY, bead.active ? "engaged" : "rest", bead.index);
    });
  }

  setBeadPosition(bead, targetY, zone, slot) {
    if (
      bead.targetY === targetY
      && bead.position.zone === zone
      && bead.position.slot === slot
      && Math.abs(bead.position.y - targetY) < 0.001
    ) {
      return;
    }

    bead.fromY = bead.position.y;
    bead.targetY = targetY;
    bead.slideElapsed = bead.position.y === targetY ? SLIDE_DURATION : 0;
    bead.position.zone = zone;
    bead.position.slot = slot;
    if (bead.slideElapsed === SLIDE_DURATION) {
      bead.position.y = targetY;
    }
  }
}
