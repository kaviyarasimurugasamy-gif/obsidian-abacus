import { BEADS_PER_COLUMN, COLUMN_COUNT } from "./constants.js";

const UNIT_BEAD_VALUES = Object.freeze(
  Array.from(
    { length: COLUMN_COUNT },
    () => Object.freeze(Array(BEADS_PER_COLUMN).fill(1)),
  ),
);

const LEDGER_TARGETS = Object.freeze(Array(COLUMN_COUNT).fill(1));
const LEVEL_ONE_STAGES = Object.freeze([
  Object.freeze({
    title: "Slide your first bead",
    instruction: "Move one bead on Rod 01 until its target reads 1. Drag it down, or select the bead and press Enter. Then check the sum.",
    target: 1,
    columnTargets: Object.freeze(Array.from({ length: COLUMN_COUNT }, (_, column) => Number(column === 0))),
    activeColumns: Object.freeze([0]),
    requiresBeadInteraction: true,
  }),
  Object.freeze({
    title: "Balance three columns",
    instruction: "Set one bead on each of Rods 01, 02, and 03. Match every highlighted column target, then check the sum.",
    target: 3,
    columnTargets: Object.freeze(Array.from({ length: COLUMN_COUNT }, (_, column) => Number(column < 3))),
    activeColumns: Object.freeze([0, 1, 2]),
  }),
  Object.freeze({
    title: "Unlock the quarry ledger",
    instruction: "Balance all seven rods to one bead each. When every target is exact, check the sum to unseal the ledger.",
    target: COLUMN_COUNT,
    columnTargets: LEDGER_TARGETS,
    activeColumns: Object.freeze(Array.from({ length: COLUMN_COUNT }, (_, column) => column)),
  }),
]);

export const PUZZLES = Object.freeze({
  1: Object.freeze({
    name: "The Forgotten Quarry",
    roman: "I",
    target: COLUMN_COUNT,
    timeLimitSeconds: 120,
    columnTargets: LEDGER_TARGETS,
    beadValues: UNIT_BEAD_VALUES,
    stages: LEVEL_ONE_STAGES,
  }),
  2: Object.freeze({
    name: "The Shattered Depths",
    roman: "II",
    target: 23,
    timeLimitSeconds: 120,
    columnTargets: Object.freeze([3, 3, 3, 3, 3, 3, 5]),
    beadValues: UNIT_BEAD_VALUES,
    stations: Object.freeze([
      Object.freeze({
        name: "Rim Array",
        location: "The Upper Shelf",
        activationOrder: 1,
        target: 6,
        columns: Object.freeze([0, 1]),
      }),
      Object.freeze({
        name: "Cleavage Span",
        location: "The Narrow Bridge",
        activationOrder: 2,
        target: 9,
        columns: Object.freeze([2, 3, 4]),
      }),
      Object.freeze({
        name: "Blackglass Vault",
        location: "The Deep Chamber",
        activationOrder: 3,
        target: 8,
        columns: Object.freeze([5, 6]),
      }),
    ]),
  }),
});

function getReachableSums(values) {
  const sums = new Set([0]);
  for (const value of values) {
    for (const sum of [...sums]) {
      sums.add(sum + value);
    }
  }
  return [...sums].sort((first, second) => first - second);
}

function distributeTarget(target, reachableSums) {
  const cache = new Map();
  const choose = (column, remaining) => {
    if (column === reachableSums.length) {
      return remaining === 0 ? [] : null;
    }

    const key = `${column}:${remaining}`;
    if (cache.has(key)) {
      return cache.get(key);
    }

    const columnsLeft = reachableSums.length - column;
    const options = reachableSums[column]
      .filter((sum) => sum <= remaining)
      .sort((first, second) => (
        Math.abs(first - remaining / columnsLeft)
        - Math.abs(second - remaining / columnsLeft)
      ));
    for (const sum of options) {
      const rest = choose(column + 1, remaining - sum);
      if (rest) {
        const result = [sum, ...rest];
        cache.set(key, result);
        return result;
      }
    }

    cache.set(key, null);
    return null;
  };
  return choose(0, target);
}

export function normalizePuzzleConfig(puzzle, columnCount, beadsPerColumn) {
  if (!puzzle || typeof puzzle !== "object") {
    throw new TypeError("Each puzzle must be a configuration object.");
  }
  const timeLimitSeconds = puzzle.timeLimitSeconds ?? 120;
  if (!Number.isSafeInteger(timeLimitSeconds) || timeLimitSeconds <= 0) {
    throw new RangeError("Puzzle timeLimitSeconds must be a positive safe integer.");
  }

  const beadValues = puzzle.beadValues ?? Array.from(
    { length: columnCount },
    () => Array(beadsPerColumn).fill(1),
  );
  if (
    !Array.isArray(beadValues)
    || beadValues.length !== columnCount
    || beadValues.some((column) => (
      !Array.isArray(column)
      || column.length !== beadsPerColumn
      || column.some((value) => !Number.isSafeInteger(value) || value < 1)
    ))
  ) {
    throw new RangeError("Puzzle beadValues must provide a positive integer value for every bead.");
  }

  const normalizedBeadValues = beadValues.map((column) => [...column]);
  const capacities = normalizedBeadValues.map(
    (column) => column.reduce((sum, value) => sum + value, 0),
  );
  if (
    capacities.some((capacity) => !Number.isSafeInteger(capacity))
    || !Number.isSafeInteger(capacities.reduce((sum, capacity) => sum + capacity, 0))
  ) {
    throw new RangeError("Puzzle bead values exceed safe integer arithmetic.");
  }
  const reachableSums = normalizedBeadValues.map(getReachableSums);
  const target = puzzle.target;
  if (target !== undefined && (!Number.isSafeInteger(target) || target < 0)) {
    throw new RangeError("Puzzle target must be a non-negative integer.");
  }

  let columnTargets;
  if (puzzle.columnTargets === undefined) {
    if (target === undefined) {
      throw new TypeError("Puzzle configuration requires a target or columnTargets.");
    }

    columnTargets = distributeTarget(target, reachableSums);
    if (!columnTargets) {
      throw new RangeError("Puzzle target cannot be distributed across the configured bead values.");
    }
  } else {
    columnTargets = puzzle.columnTargets;
  }

  if (
    !Array.isArray(columnTargets)
    || columnTargets.length !== columnCount
    || columnTargets.some((value, column) => (
      !Number.isSafeInteger(value)
      || value < 0
      || value > capacities[column]
      || !reachableSums[column].includes(value)
    ))
  ) {
    throw new RangeError("Puzzle columnTargets must fit the configured bead values.");
  }

  const columnTargetTotal = columnTargets.reduce((sum, value) => sum + value, 0);
  if (target !== undefined && target !== columnTargetTotal) {
    throw new RangeError("Puzzle target must equal the sum of its columnTargets.");
  }

  let stations = puzzle.stations;
  if (stations !== undefined) {
    if (!Array.isArray(stations) || stations.length === 0) {
      throw new TypeError("Puzzle stations must be a non-empty array.");
    }

    const assignedColumns = new Set();
    stations = stations.map((station, index) => {
      if (
        !station
        || typeof station !== "object"
        || typeof station.name !== "string"
        || station.name.trim().length === 0
        || typeof station.location !== "string"
        || station.location.trim().length === 0
        || station.activationOrder !== index + 1
        || !Number.isSafeInteger(station.target)
        || station.target < 0
        || !Array.isArray(station.columns)
        || station.columns.length === 0
        || new Set(station.columns).size !== station.columns.length
        || station.columns.some((column) => (
          !Number.isInteger(column) || column < 0 || column >= columnCount
        ))
      ) {
        throw new TypeError(`Puzzle station ${index + 1} has invalid node configuration.`);
      }

      for (const column of station.columns) {
        if (assignedColumns.has(column)) {
          throw new RangeError(`Puzzle column ${column} is assigned to more than one station.`);
        }
        assignedColumns.add(column);
      }

      const stationTarget = station.columns.reduce((sum, column) => sum + columnTargets[column], 0);
      if (station.target !== stationTarget) {
        throw new RangeError(
          `Puzzle station ${station.name} target must equal its column targets (${stationTarget}).`,
        );
      }
      return { ...station, columns: [...station.columns] };
    });

    if (
      assignedColumns.size !== columnCount
      || Array.from({ length: columnCount }, (_, column) => column)
        .some((column) => !assignedColumns.has(column))
      || stations.reduce((sum, station) => sum + station.target, 0) !== columnTargetTotal
    ) {
      throw new RangeError("Puzzle stations must partition every column and match the overall target.");
    }
  }

  return {
    ...puzzle,
    stations,
    target: target ?? columnTargetTotal,
    timeLimitSeconds,
    columnTargets: [...columnTargets],
    beadValues: normalizedBeadValues,
  };
}
