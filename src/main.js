import { AudioController } from "./game/AudioController.js";
import { DepthsScene } from "./game/DepthsScene.js";
import { Game } from "./game/Game.js";
import { GameState } from "./game/GameState.js";
import { MenuScene } from "./game/MenuScene.js";
import { BEADS_PER_COLUMN, COLUMN_COUNT } from "./game/constants.js";
import { PUZZLES as LEVELS } from "./game/puzzles.js";

const STORAGE_KEYS = {
  settings: "obsidian-abacus-settings",
  progress: "obsidian-abacus-progress",
  scores: "obsidian-abacus-scores",
};
const DEFAULT_SETTINGS = { volume: 65, reduceMotion: false, muted: false };
const DEFAULT_PROGRESS = { level1Complete: false, level2Complete: false };
const DEFAULT_SCORES = { level1Best: 0, level2Best: 0 };

function readStoredValue(key, fallback, isValid) {
  const rawValue = window.localStorage.getItem(key);
  if (rawValue === null) {
    return { ...fallback };
  }

  let value;
  try {
    value = JSON.parse(rawValue);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    console.error(`Saved data for "${key}" is not valid JSON. Using defaults.`, error);
    return { ...fallback };
  }

  if (!isValid(value)) {
    console.error(`Saved data for "${key}" has an invalid shape. Using defaults.`);
    return { ...fallback };
  }

  return value;
}

const settings = readStoredValue(
  STORAGE_KEYS.settings,
  DEFAULT_SETTINGS,
  (value) => value
    && Number.isInteger(value.volume)
    && value.volume >= 0
    && value.volume <= 100
    && typeof value.reduceMotion === "boolean"
    && (value.muted === undefined || typeof value.muted === "boolean"),
);
settings.muted = settings.muted === true;
const savedProgress = readStoredValue(
  STORAGE_KEYS.progress,
  DEFAULT_PROGRESS,
  (value) => value
    && typeof value.level1Complete === "boolean"
    && typeof value.level2Complete === "boolean",
);
savedProgress.level2Complete = savedProgress.level1Complete && savedProgress.level2Complete;
const bestScores = readStoredValue(
  STORAGE_KEYS.scores,
  DEFAULT_SCORES,
  (value) => value
    && Number.isSafeInteger(value.level1Best)
    && value.level1Best >= 0
    && Number.isSafeInteger(value.level2Best)
    && value.level2Best >= 0,
);

const screens = new Map(
  [...document.querySelectorAll("[data-screen]")].map((screen) => [screen.dataset.screen, screen]),
);
const navigationButtons = [...document.querySelectorAll("[data-screen-target]")];
const canvas = document.querySelector("#game-canvas");
const menuCanvas = document.querySelector("#menu-canvas");
const rodControls = document.querySelector("#rod-controls");
const currentValue = document.querySelector("#current-value");
const targetValue = document.querySelector("#target-value");
const challengeTargetLabel = document.querySelector("#challenge-target-label");
const challengeCurrentLabel = document.querySelector("#challenge-current-label");
const gameFeedback = document.querySelector("#game-feedback");
const settingsStatus = document.querySelector("#settings-status");
const levelOneLabel = document.querySelector("#level-one-label");
const levelOneBest = document.querySelector("#level-one-best");
const levelTwoButton = document.querySelector("#level-two-button");
const levelTwoCard = document.querySelector("#level-two-card");
const levelTwoStatus = document.querySelector("#level-two-status");
const levelTwoBest = document.querySelector("#level-two-best");
const volumeSlider = document.querySelector("#volume-slider");
const volumeValue = document.querySelector("#volume-value");
const reduceMotionToggle = document.querySelector("#reduce-motion");
const fullscreenButton = document.querySelector("#fullscreen-button");
const stageRiskLabel = document.querySelector("#stage-risk-label");
const depthsRoute = document.querySelector("#depths-route");
const depthsMap = document.querySelector(".depths-map");
const depthsRouteStations = document.querySelector("#depths-route-stations");
const depthsCrossingElements = [];
const depthsCanvas = document.querySelector("#depths-canvas");
const depthsDirectionControls = document.querySelector("#depths-direction-controls");
const depthsCurrentSite = document.querySelector("#depths-current-site");
const depthsNextSite = document.querySelector("#depths-next-site");
const depthsNodeProgress = document.querySelector("#depths-node-progress");
const depthsNodeProgressFill = document.querySelector("#depths-node-progress-fill");
const depthsNodeProgressLabel = document.querySelector("#depths-node-progress-label");
const depthsNodeStatus = document.querySelector("#depths-node-status");
const depthsShadow = document.querySelector("#depths-shadow");
const depthsShadowStatus = document.querySelector("#depths-shadow-status");
const depthsShadowTrack = document.querySelector("#depths-shadow-track");
const depthsShadowFill = document.querySelector("#depths-shadow-fill");
const depthsWarning = document.querySelector("#depths-warning");
const depthsHazardStatus = document.querySelector("#depths-hazard-status");
const gameHud = {
  level: document.querySelector("#hud-level-name"),
  state: document.querySelector("#hud-run-state"),
  score: document.querySelector("#hud-score"),
  timer: document.querySelector("#hud-timer"),
  timerCard: document.querySelector("#hud-timer-card"),
  timerFill: document.querySelector("#hud-timer-fill"),
  balanced: document.querySelector("#hud-balanced-count"),
  progress: document.querySelector("#hud-progress"),
  progressFill: document.querySelector("#hud-progress-fill"),
  progressLabel: document.querySelector("#hud-progress-label"),
  pause: document.querySelector("#pause-game"),
  restart: document.querySelector("#restart-game"),
  sound: document.querySelector("#hud-sound"),
  overlay: document.querySelector("#game-state-overlay"),
  overlaySigil: document.querySelector("#game-overlay-sigil"),
  overlayTitle: document.querySelector("#game-overlay-title"),
  overlayMessage: document.querySelector("#game-overlay-message"),
  overlayScore: document.querySelector("#game-overlay-score"),
  overlayPrimary: document.querySelector("#game-overlay-primary"),
  overlaySecondary: document.querySelector("#game-overlay-secondary"),
  overlayTertiary: document.querySelector("#game-overlay-tertiary"),
};
const lessonGuide = document.querySelector("#lesson-guide");
const lessonStepCount = document.querySelector("#lesson-step-count");
const lessonStageTitle = document.querySelector("#lesson-stage-title");
const lessonStageInstruction = document.querySelector("#lesson-stage-instruction");
const lessonHintToggle = document.querySelector("#lesson-hint-toggle");
const lessonHint = document.querySelector("#lesson-hint");
const lessonSteps = [...document.querySelectorAll("[data-lesson-step]")];
const stageEnvironmentLabel = document.querySelector("#stage-environment-label");
const playIntroduction = document.querySelector("#play-introduction");
const playTitle = document.querySelector("#play-title");
const resetBoardButton = document.querySelector("#reset-board");
const checkAnswerButton = document.querySelector("#check-answer");
const gamePanel = document.querySelector(".game-panel");
const depthsStationElements = [];

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('The game canvas "#game-canvas" was not found.');
}
if (!(menuCanvas instanceof HTMLCanvasElement)) {
  throw new Error('The menu canvas "#menu-canvas" was not found.');
}

const audio = new AudioController(settings.muted ? 0 : settings.volume / 100);
const gameState = new GameState({ levels: LEVELS, progress: savedProgress });
const menuScene = new MenuScene(menuCanvas);
let activeScreen = screens.get("home");
let activeGuideKey = null;
let depthsScene = null;
let lastShadowSoundState = null;
let lastOverlayMode = "playing";
const screenEffectTimers = new Map();

function saveStoredValue(key, value, statusElement) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    if (statusElement) {
      statusElement.textContent = "Saved on this device.";
    }
    return true;
  } catch (error) {
    console.error(`Could not save "${key}" to this device.`, error);
    if (statusElement) {
      statusElement.textContent = "Could not save this change. Check this browser's storage settings.";
    }
    return false;
  }
}

function triggerScreenEffect(effect) {
  if (
    settings.reduceMotion
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }
  const className = effect === "victory" ? "is-victorious" : "is-impacting";
  const duration = effect === "victory" ? 1250 : 360;
  const existingTimer = screenEffectTimers.get(className);
  if (existingTimer !== undefined) {
    window.clearTimeout(existingTimer);
  }
  gamePanel.classList.remove(className);
  void gamePanel.offsetWidth;
  gamePanel.classList.add(className);
  const timer = window.setTimeout(() => {
    gamePanel.classList.remove(className);
    screenEffectTimers.delete(className);
  }, duration);
  screenEffectTimers.set(className, timer);
}

function saveBestScore(board) {
  const scoreKey = `level${board.level}Best`;
  const previousBest = bestScores[scoreKey];
  if (board.score <= previousBest) {
    return { saved: true, isNewBest: false, bestScore: previousBest };
  }

  const nextScores = { ...bestScores, [scoreKey]: board.score };
  const saved = saveStoredValue(STORAGE_KEYS.scores, nextScores, null);
  if (saved) {
    bestScores[scoreKey] = board.score;
  }
  return {
    saved,
    isNewBest: saved,
    bestScore: bestScores[scoreKey],
  };
}

function formatScore(score) {
  return score.toLocaleString();
}

function applyMotionPreference() {
  document.documentElement.classList.toggle("reduce-motion", settings.reduceMotion);
  game.setAnimationEnabled(!settings.reduceMotion);
  menuScene.setAnimationEnabled(!settings.reduceMotion);
  if (depthsScene) {
    depthsScene.setAnimationEnabled(!settings.reduceMotion);
  }
}

function updateLevelSelection() {
  const progress = gameState.getSnapshot().progress;
  levelOneLabel.textContent = progress.level1Complete ? "Replay level one" : "Enter level one";
  levelOneBest.textContent = formatScore(bestScores.level1Best).padStart(4, "0");
  levelTwoButton.disabled = !progress.level1Complete;
  levelTwoButton.textContent = progress.level1Complete
    ? "Enter level two"
    : "Unseal the quarry ledger to unlock";
  levelTwoStatus.textContent = progress.level1Complete ? "UNLOCKED" : "LOCKED";
  levelTwoBest.textContent = formatScore(bestScores.level2Best).padStart(4, "0");
  levelTwoCard.classList.toggle("is-unlocked", progress.level1Complete);
  document.querySelector("#level-progress").textContent = progress.level1Complete
    ? "The quarry ledger is open. Your progress is saved on this device."
    : "Complete the Forgotten Quarry ledger to open the second path.";
}

function updateRodControls(board) {
  const controlsLocked = game.isPaused || gameState.isBoardLocked();
  for (const button of rodControls.querySelectorAll("[data-column]")) {
    const column = Number(button.dataset.column);
    const count = board.beads[column];
    const sum = board.columnSums[column];
    const target = board.columnTargets[column];
    const validation = board.columnValidation[column];
    const nodeLocked = board.level === 2
      && (!board.canWorkCurrentNode || board.lockedColumns.includes(column));
    const action = nodeLocked
      ? board.canWorkCurrentNode
        ? "This rod is locked until its node is activated."
        : `Travel to ${board.nodeName} to work on the next node.`
      : count === BEADS_PER_COLUMN
        ? "Activate to clear this rod."
        : "Activate to add a bead.";
    const validationText = ({
      pending: "not checked",
      locked: "awaiting activation",
      secured: "sealed",
    })[validation] ?? validation;
    button.setAttribute(
      "aria-label",
      `Rod ${column + 1}: ${count} of ${BEADS_PER_COLUMN} beads, sum ${sum}, target ${target}, ${validationText}. ${action}`,
    );
    button.classList.toggle("is-selected", column === board.selectedColumn);
    button.classList.toggle("is-pending", validation === "pending");
    button.classList.toggle("is-correct", validation === "correct" || validation === "secured");
    button.classList.toggle("is-incorrect", validation === "incorrect");
    button.classList.toggle("is-locked", nodeLocked);
    button.classList.toggle("is-guided", board.isGuided && board.activeColumns.includes(column));
    button.classList.toggle(
      "is-node-active",
      board.level === 2 && board.canWorkCurrentNode && board.activeColumns.includes(column),
    );
    button.disabled = controlsLocked || nodeLocked;
    button.querySelector(".rod-count").textContent = `${count} / ${BEADS_PER_COLUMN}`;
    const indicator = validation === "correct" || validation === "secured"
      ? "✓"
      : validation === "incorrect" ? "×" : validation === "locked" ? "·" : "Σ";
    button.querySelector(".rod-target").textContent = `${indicator} ${sum} / ${target}`;
    const columnBeads = board.assembly.beads.filter((bead) => bead.columnIndex === column);
    button.querySelectorAll(".rod-bead").forEach((bead, index) => {
      bead.classList.toggle("is-set", columnBeads[index].active);
    });
  }
}

function formatTime(seconds) {
  const remaining = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(remaining / 60);
  const secondsPart = remaining % 60;
  return `${String(minutes).padStart(2, "0")}:${String(secondsPart).padStart(2, "0")}`;
}

function getLessonHint(board) {
  if (board.requiresBeadInteraction && !board.guidedBeadInteractionDone) {
    return board.isComplete
      ? "The number is right, but this lesson practices a real bead slide. Move the glowing bead on the abacus, then check again."
      : "Drag the glowing bead toward the lower rail, or focus it and press Enter. Rod buttons change the count but do not complete this bead-sliding step.";
  }
  if (board.isComplete) {
    return "All targets match. Check the sum to continue.";
  }
  if (board.highlightedColumn !== null) {
    const column = board.highlightedColumn;
    const current = board.columnSums[column];
    const target = board.columnTargets[column];
    return current < target
      ? `Rod ${String(column + 1).padStart(2, "0")} is next. Add a bead to reach its target of ${target}.`
      : `Rod ${String(column + 1).padStart(2, "0")} is over its target. Slide one bead back or clear one bead from that rod.`;
  }
  return "Compare each rod's sum with its target, then check the total.";
}

function buildDepthsRoute() {
  const stations = LEVELS[2].stations;
  for (let index = 0; index < stations.length; index += 1) {
    if (index > 0) {
      const crossing = document.createElement("span");
      crossing.className = "depths-route__crossing";
      crossing.setAttribute("aria-hidden", "true");
      const bridge = document.createElement("i");
      const cleavage = document.createElement("b");
      crossing.append(bridge, cleavage);
      depthsRouteStations.append(crossing);
      depthsCrossingElements.push(crossing);
    }

    const station = stations[index];
    const card = document.createElement("article");
    card.className = "depths-station";
    card.dataset.depthStation = String(index);
    card.setAttribute("role", "listitem");

    const abacusMark = document.createElement("span");
    abacusMark.className = "depths-station__abacus";
    abacusMark.setAttribute("aria-hidden", "true");
    for (let railIndex = 0; railIndex < 3; railIndex += 1) {
      const rail = document.createElement("i");
      rail.className = "depths-station__rail";
      for (let beadIndex = 0; beadIndex < 3; beadIndex += 1) {
        const bead = document.createElement("b");
        rail.append(bead);
      }
      abacusMark.append(rail);
    }

    const location = document.createElement("span");
    location.className = "depths-station__location";
    location.textContent = station.location;
    const name = document.createElement("strong");
    name.className = "depths-station__name";
    name.textContent = station.name;
    const progress = document.createElement("span");
    progress.className = "depths-station__progress";
    progress.textContent = `0 / ${station.columns.length} RODS`;
    card.append(abacusMark, location, name, progress);
    depthsRouteStations.append(card);
    depthsStationElements.push({ card, progress });
  }
}

function updateDepthsRoute(board) {
  const isDepths = board.level === 2;
  depthsRoute.hidden = !isDepths;
  if (!isDepths) {
    return;
  }

  const stations = LEVELS[2].stations;
  if (
    !Number.isInteger(board.playerStationIndex)
    || board.playerStationIndex < 0
    || board.playerStationIndex >= stations.length
    || !Number.isInteger(board.activeNodeIndex)
    || board.activeNodeIndex < 0
    || board.activeNodeIndex >= stations.length
  ) {
    throw new RangeError("Shattered Depths station or activation order is not configured.");
  }

  for (let index = 0; index < stations.length; index += 1) {
    const station = stations[index];
    const { card, progress } = depthsStationElements[index];
    const nodeTotal = station.columns.reduce((sum, column) => sum + board.columnSums[column], 0);
    const balancedRods = station.columns.filter(
      (column) => board.columnSums[column] === board.columnTargets[column],
    ).length;
    const secured = index < board.completedNodeCount;
    const isRequired = index === board.activeNodeIndex && !secured;
    const isAtNode = index === board.playerStationIndex;
    const isActive = isRequired && isAtNode;
    card.dataset.state = secured
      ? "secured"
      : isActive
        ? "active"
        : isRequired
          ? "objective"
          : isAtNode
            ? "current"
            : "waiting";
    card.setAttribute(
      "aria-label",
      `Node ${station.activationOrder}, ${station.name}, target sum ${station.target}, ${card.dataset.state}, ${balancedRods} of ${station.columns.length} rods balanced`,
    );
    if (isAtNode) {
      card.setAttribute("aria-current", "location");
    } else {
      card.removeAttribute("aria-current");
    }
    progress.textContent = `${balancedRods}/${station.columns.length} RODS · Σ ${nodeTotal}/${station.target}`;
  }

  const activeStation = stations[board.playerStationIndex];
  const requiredStation = stations[board.activeNodeIndex];
  depthsCurrentSite.textContent = activeStation.name.toUpperCase();
  depthsNextSite.textContent = board.completedNodeCount === stations.length
    ? "ALL NODES SEALED"
    : requiredStation.name.toUpperCase();
  depthsNodeProgressLabel.textContent = `${board.completedNodeCount} / ${stations.length} NODES SEALED`;
  depthsNodeProgressFill.style.width = `${board.nodeProgressPercent}%`;
  depthsNodeProgress.setAttribute("aria-valuenow", String(board.completedNodeCount));
  depthsNodeProgress.setAttribute(
    "aria-valuetext",
    `${board.completedNodeCount} of ${stations.length} outposts sealed in activation order`,
  );
  depthsNodeStatus.textContent = board.status === "complete"
    ? "All three nodes are sealed. The Blackglass Vault is open."
    : !board.canWorkCurrentNode
      ? `Node ${requiredStation.activationOrder}: reach ${requiredStation.name} to activate its target sum of ${requiredStation.target}. Nodes must be sealed in order.`
      : board.isComplete
        ? `Node ${requiredStation.activationOrder} is balanced. Check the sum to seal it and unlock the next node.`
        : `Node ${requiredStation.activationOrder}: balance every rod in ${requiredStation.name} to reach ${requiredStation.target}.`;
  depthsRoute.classList.toggle("is-secured", board.status === "complete");
}

function handleDepthShadowUpdate({
  warningState,
  proximity,
  remainingDelayMs,
  collisionCount,
}) {
  const warningMessages = {
    forming: `The echo wakes in ${Math.max(1, Math.ceil(remainingDelayMs / 1000))} seconds. Keep moving to avoid its first overlap.`,
    tracking: "The shadow retraces your recorded steps, three seconds behind.",
    near: "Shadow close — break away from its trail.",
    caught: `Shadow collision ${collisionCount}. Eight seconds lost; move clear.`,
    escaped: "The Blackglass Vault is secured. The shadow disperses.",
    claimed: "The shadow closes the route. Restart the trial and keep moving.",
  };
  const message = warningMessages[warningState];
  if (!message) {
    throw new Error(`Unknown Shattered Depths shadow state "${warningState}".`);
  }
  if (warningState !== lastShadowSoundState) {
    if (warningState === "near") {
      audio.playShadowWarning();
    } else if (warningState === "claimed") {
      triggerScreenEffect("impact");
    }
    lastShadowSoundState = warningState;
  }
  const safeProximity = Math.min(100, Math.max(0, Math.round(proximity)));
  depthsShadowFill.style.width = `${safeProximity}%`;
  depthsRoute.style.setProperty("--shadow-progress", `${safeProximity}%`);
  depthsShadowTrack.setAttribute("aria-valuenow", String(safeProximity));
  depthsShadowTrack.setAttribute("aria-valuetext", message);
  depthsShadowStatus.textContent = message;
  depthsWarning.textContent = message;
  depthsWarning.dataset.state = warningState;
  depthsShadow.classList.toggle("is-hunting", warningState === "near");
  depthsShadow.classList.toggle("is-claimed", warningState === "caught" || warningState === "claimed");
  depthsMap.classList.toggle(
    "is-shadow-close",
    warningState === "near" || warningState === "caught" || warningState === "claimed",
  );
  depthsMap.classList.toggle("is-colliding", warningState === "caught");
}

function handleDepthHazardUpdate({ index, label, state, remainingSeconds }) {
  const crossing = depthsCrossingElements[index];
  if (!crossing) {
    throw new RangeError(`Shattered Depths cleavage plane ${index} is not configured.`);
  }
  const messages = {
    stable: `${label} is stable. Watch for warning cracks.`,
    warning: `${label} fractures in ${remainingSeconds} ${remainingSeconds === 1 ? "second" : "seconds"}. Move clear of the glowing crack.`,
    shattered: `${label} has shattered. Stay clear until it cools.`,
    cooling: `${label} is cooling. The crossing is safe again.`,
  };
  const message = messages[state];
  if (!message) {
    throw new Error(`Unknown cleavage hazard state "${state}".`);
  }
  if (crossing.dataset.state !== state) {
    if (state === "warning") {
      audio.playHazardWarning();
    } else if (state === "shattered") {
      audio.playCrystalShatter();
      triggerScreenEffect("impact");
    }
  }
  crossing.dataset.state = state;
  depthsHazardStatus.textContent = message;
  depthsMap.classList.toggle(
    "is-cleavage-warning",
    depthsCrossingElements.some((element) => element.dataset.state === "warning"),
  );
  depthsMap.classList.toggle(
    "is-cleavage-active",
    depthsCrossingElements.some((element) => element.dataset.state === "shattered"),
  );
}

function updateGameHud(board) {
  const paused = game.isPaused;
  const timeExpired = board.status === "timeup";
  const completed = board.status === "complete";
  const controlsLocked = paused || timeExpired || completed;
  const depthsControlsLocked = board.level !== 2 || controlsLocked;
  depthsMap.classList.toggle("is-paused", controlsLocked);
  const progressRatio = board.timeLimitSeconds > 0
    ? Math.max(0, Math.min(1, board.timeRemaining / board.timeLimitSeconds))
    : 0;
  const runState = paused
    ? "PAUSED"
    : ({
      ready: "READY",
      playing: "IN MOTION",
      incorrect: "CHECK THE RODS",
      complete: "SEALED",
      timeup: "TIME EXPIRED",
    }[board.status] || "READY");

  gameHud.level.textContent = board.levelName;
  gameHud.state.textContent = runState;
  gameHud.score.textContent = String(board.score).padStart(4, "0");
  gameHud.timer.textContent = formatTime(board.timeRemaining);
  gameHud.timer.setAttribute("aria-label", `${formatTime(board.timeRemaining)} remaining`);
  gameHud.timerFill.style.width = `${progressRatio * 100}%`;
  gameHud.timerCard.classList.toggle(
    "is-urgent",
    board.timeRemaining <= 20 && !timeExpired && !completed,
  );
  gameHud.timerCard.classList.toggle("is-expired", timeExpired);
  gameHud.balanced.textContent = `${board.balancedColumns} / ${board.progressColumnCount}`;
  gameHud.progressLabel.textContent = board.level === 2 ? "ACTIVE NODE RODS" : "BALANCED COLUMNS";
  gameHud.progress.setAttribute("aria-valuemax", String(board.progressColumnCount));
  gameHud.progress.setAttribute("aria-valuenow", String(board.balancedColumns));
  gameHud.progress.setAttribute(
    "aria-valuetext",
    `${board.balancedColumns} of ${board.progressColumnCount} ${board.level === 2 ? "rods in the active node" : board.isGuided ? "guided columns" : "columns"} balanced`,
  );
  gameHud.progressFill.style.width = `${board.progressPercent}%`;
  gameHud.pause.textContent = paused ? "Resume" : "Pause";
  gameHud.pause.setAttribute("aria-label", paused ? "Resume game" : "Pause game");
  gameHud.pause.setAttribute("aria-pressed", String(paused));
  gameHud.pause.disabled = timeExpired || completed;
  gameHud.restart.disabled = false;
  gameHud.sound.textContent = settings.muted ? "Sound off" : "Sound on";
  gameHud.sound.setAttribute("aria-label", settings.muted ? "Enable game sound" : "Mute game sound");
  gameHud.sound.setAttribute("aria-pressed", String(settings.muted));
  gameHud.sound.classList.toggle("is-muted", settings.muted);
  const guideKey = `${board.level}:${board.stageIndex}`;
  if (guideKey !== activeGuideKey) {
    activeGuideKey = guideKey;
    lessonHint.hidden = true;
    lessonHintToggle.setAttribute("aria-expanded", "false");
    lessonHintToggle.textContent = "Need a hint?";
  }
  const ledgerUnlocked = board.level === 1 && board.progress.level1Complete;
  const overlayMode = paused
    ? "paused"
    : timeExpired ? "gameover" : completed ? "victory" : "playing";
  const hasOverlay = overlayMode !== "playing";
  gameHud.overlay.hidden = !hasOverlay;
  gameHud.overlay.inert = !hasOverlay;
  gameHud.overlay.dataset.state = overlayMode;
  gameHud.overlay.setAttribute("aria-hidden", String(!hasOverlay));
  gameHud.overlay.classList.toggle("is-paused", paused);
  gameHud.overlay.classList.toggle("is-timeup", timeExpired);
  gameHud.overlay.classList.toggle("is-complete", completed);
  gameHud.overlaySigil.textContent = paused ? "Ⅱ" : timeExpired ? "!" : "✦";
  gameHud.overlayTitle.textContent = paused
    ? "Trial paused"
    : timeExpired
      ? board.level === 2 ? "The shadow closes the route" : "Time has run out"
      : ledgerUnlocked
        ? "The quarry ledger is open"
        : completed && board.level === 2
          ? "The Shattered Depths are secured"
          : "The trial is complete";
  gameHud.overlayMessage.textContent = paused
    ? "The countdown, shadow, and cleavage cycles are held. Resume when you are ready."
    : timeExpired
      ? board.level === 2
        ? "The echo has claimed this attempt. Retry with a fresh timer or return to level select."
        : "The countdown has ended. Retry with a fresh timer or return to level select."
      : ledgerUnlocked
        ? "Every rod is balanced. Level two is unlocked; continue into the Shattered Depths or replay this trial."
        : completed && board.level === 2
          ? `All three node targets balance to ${board.overallTarget}. The shadow recedes from the Blackglass Vault.`
          : "Every target is balanced. Restart to practice this trial again.";
  const overlayActions = overlayMode === "paused"
    ? [
      { action: "resume", label: "Resume trial" },
      { action: "restart", label: "Restart trial" },
      { action: "levels", label: "Level select" },
    ]
    : overlayMode === "gameover"
      ? [
        { action: "restart", label: "Retry trial" },
        { action: "levels", label: "Level select" },
      ]
      : overlayMode === "victory" && board.level === 1
        ? ledgerUnlocked
          ? [
            { action: "next", label: "Enter level II" },
            { action: "restart", label: "Replay level I" },
            { action: "levels", label: "Level select" },
          ]
          : [
            { action: "restart", label: "Replay level I" },
            { action: "levels", label: "Level select" },
          ]
        : overlayMode === "victory"
          ? [
            { action: "restart", label: "Replay level II" },
            { action: "levels", label: "Level select" },
          ]
          : [];
  [
    gameHud.overlayPrimary,
    gameHud.overlaySecondary,
    gameHud.overlayTertiary,
  ].forEach((button, index) => {
    const action = overlayActions[index];
    button.hidden = !action;
    if (action) {
      button.dataset.overlayAction = action.action;
      button.textContent = action.label;
    }
  });
  gameHud.overlayScore.hidden = !hasOverlay;
  if (hasOverlay) {
    const scoreKey = `level${board.level}Best`;
    const scoreLabel = paused ? "CURRENT" : "FINAL";
    gameHud.overlayScore.textContent = `${scoreLabel} SCORE ${formatScore(board.score)}  ·  PERSONAL BEST ${formatScore(bestScores[scoreKey])}`;
  }
  if (overlayMode !== lastOverlayMode) {
    if (overlayMode === "playing") {
      if (!gameHud.pause.disabled) {
        gameHud.pause.focus({ preventScroll: true });
      }
    } else {
      gameHud.overlayPrimary.focus({ preventScroll: true });
    }
    lastOverlayMode = overlayMode;
  }
  gamePanel.classList.toggle("is-paused", paused);
  gamePanel.classList.toggle("game-panel--calm", board.level === 1);
  gamePanel.classList.toggle("game-panel--depths", board.level === 2);
  stageEnvironmentLabel.textContent = board.level === 1
    ? "THE FORGOTTEN QUARRY / 07 RODS"
    : `${board.levelName.toUpperCase()} / 07 RODS`;
  stageRiskLabel.textContent = board.level === 2 ? "3 OUTPOSTS / 2 CLEAVAGES" : "35 CRYSTALS";
  updateDepthsRoute(board);
  depthsCanvas.inert = depthsControlsLocked;
  depthsCanvas.setAttribute("aria-disabled", String(depthsControlsLocked));
  for (const button of depthsDirectionControls.querySelectorAll("button")) {
    button.disabled = depthsControlsLocked;
  }
  lessonGuide.hidden = !board.isGuided;
  if (board.isGuided) {
    const levelComplete = board.status === "complete";
    lessonStepCount.textContent = levelComplete
      ? "LEDGER OPEN"
      : `STEP ${board.stageIndex + 1} / ${board.stageCount}`;
    lessonStageTitle.textContent = levelComplete
      ? "The quarry ledger is open"
      : board.stageTitle;
    lessonStageInstruction.textContent = levelComplete
      ? "You balanced every rod and unsealed the ledger. The next level is now available."
      : board.requiresBeadInteraction && !board.guidedBeadInteractionDone
        ? board.isComplete
          ? "Your count is correct. Now move the glowing bead itself to finish this practice step, then check the sum."
          : board.stageInstruction
        : board.guidedBeadInteractionDone && board.requiresBeadInteraction
          ? "Good slide. Check the exact total to continue to the next quarry lesson."
          : board.stageInstruction;
    lessonHint.textContent = getLessonHint(board);
    for (const step of lessonSteps) {
      const stepIndex = Number(step.dataset.lessonStep);
      const isDone = stepIndex < board.stageIndex || (levelComplete && stepIndex === board.stageIndex);
      const isCurrent = !levelComplete && stepIndex === board.stageIndex;
      step.classList.toggle("is-complete", isDone);
      step.classList.toggle("is-current", isCurrent);
      if (isCurrent) {
        step.setAttribute("aria-current", "step");
      } else {
        step.removeAttribute("aria-current");
      }
    }
  }
  const abacusLocked = controlsLocked || (board.level === 2 && !board.canWorkCurrentNode);
  canvas.inert = abacusLocked;
  canvas.setAttribute("aria-disabled", String(abacusLocked));
  resetBoardButton.disabled = abacusLocked;
  checkAnswerButton.disabled = controlsLocked;
  updateRodControls(board);
}

function updatePuzzlePresentation(board) {
  targetValue.textContent = String(board.target).padStart(2, "0");
  challengeTargetLabel.textContent = board.level === 2 ? "NODE TARGET SUM" : "THE REQUIRED SUM";
  challengeCurrentLabel.textContent = board.level === 2 ? "NODE SUBTOTAL" : "YOUR COUNT";
  playTitle.firstChild.textContent = board.level === 2 ? "Enter the " : "Shape the ";
  playTitle.querySelector("span").textContent = board.level === 2 ? "depths." : "sum.";
  document.querySelector("#level-eyebrow").textContent = board.isGuided
    ? `LEVEL 01 / THE FORGOTTEN QUARRY · STEP ${board.stageIndex + 1} OF ${board.stageCount}`
    : `LEVEL 0${board.level} / ${board.levelName.toUpperCase()}`;
  document.querySelector("#challenge-level-name").textContent = (
    board.isGuided ? board.stageTitle : board.level === 2 ? board.nodeName : board.levelName
  ).toUpperCase();
  document.querySelector("#challenge-level-roman").textContent = board.isGuided
    ? `${board.stageIndex + 1} / ${board.stageCount}`
    : board.level === 2
      ? `NODE ${board.nodeActivationOrder} / ${board.nodeCount}`
      : LEVELS[board.level].roman;
  playIntroduction.textContent = board.isGuided
    ? "Follow the quarry field guide. Each completed puzzle unlocks the next lesson."
    : board.level === 2
      ? board.status === "complete"
        ? "Every node is balanced in order. The Blackglass Vault is secured."
        : board.canWorkCurrentNode
          ? `Activate node ${board.nodeActivationOrder}: balance its rods to the independent target sum ${board.nodeTarget}, then check the node before moving on.`
          : `Travel to ${board.nodeName} to activate node ${board.nodeActivationOrder}. Sealed nodes cannot be changed; keep clear of warning cracks and the delayed shadow.`
      : "Drag individual beads to shape the sum, or choose a crystal from the rod controls below.";
}

function buildRodControls() {
  for (let column = 0; column < COLUMN_COUNT; column += 1) {
    const button = document.createElement("button");
    button.className = "rod-button";
    button.type = "button";
    button.dataset.column = String(column);

    const label = document.createElement("span");
    label.className = "rod-label";
    label.textContent = `ROD 0${column + 1}`;

    const target = document.createElement("span");
    target.className = "rod-target";

    const beads = document.createElement("span");
    beads.className = "rod-beads";
    beads.setAttribute("aria-hidden", "true");
    for (let index = 0; index < BEADS_PER_COLUMN; index += 1) {
      const bead = document.createElement("i");
      bead.className = "rod-bead";
      beads.append(bead);
    }

    const count = document.createElement("span");
    count.className = "rod-count";
    button.append(label, target, beads, count);
    rodControls.append(button);
  }
}

buildDepthsRoute();

function handleBoardChange(board, reason, previousBoard) {
  currentValue.textContent = String(board.total).padStart(2, "0");
  updatePuzzlePresentation(board);
  updateGameHud(board);
  if (board.level === 2 && depthsScene && (board.status === "complete" || board.status === "timeup")) {
    if (board.status === "complete") {
      depthsScene.complete();
    } else {
      depthsScene.fail();
    }
  }
  if (reason === "timeUp") {
    gameFeedback.textContent = board.level === 2
      ? "The shadow closes the route. Restart and break away from its recorded path."
      : "Time is up. Restart the trial to try again.";
    if (board.level === 2) {
      audio.playShadowCatch();
    } else {
      audio.playIncorrect();
    }
    return;
  }
  if (reason === "boardChanged") {
    const changedColumn = previousBoard
      ? board.columnSums.findIndex((sum, column) => sum !== previousBoard.columnSums[column])
      : -1;
    if (changedColumn >= 0) {
      const direction = Math.sign(
        board.columnSums[changedColumn] - previousBoard.columnSums[changedColumn],
      );
      audio.playBeadSlide(board.columnSums[changedColumn], direction);
    }
    if (board.isComplete && board.isGuided) {
      gameFeedback.textContent = board.stageIndex === board.stageCount - 1
        ? "All seven rods are balanced. Check the sum to unseal the quarry ledger."
        : `Lesson ${board.stageIndex + 1} is balanced. Check the sum to continue.`;
    } else if (board.level === 2) {
      gameFeedback.textContent = board.isComplete
        ? `${board.nodeName} is balanced. Check this node to seal it in the required order.`
        : `${board.nodeName}: subtotal ${board.total} / ${board.target}. Balance every rod in this node.`;
    } else {
      gameFeedback.textContent = board.isComplete
        ? "Every column matches its target. Check the sum to seal the trial."
        : `Current sum: ${board.total}. Target: ${board.target}.`;
    }
  } else if (reason === "stageAdvanced") {
    gameFeedback.textContent = `Lesson ${board.stageIndex} complete. ${board.stageTitle}: ${board.stageInstruction}`;
    audio.playNodeSeal();
  } else if (reason === "nodeAdvanced") {
    gameFeedback.textContent = board.status === "complete"
      ? "Every node is sealed. The Blackglass Vault is secured."
      : `Node ${board.completedNodeCount} sealed. Travel to ${board.nodeName} to activate the next target.`;
    audio.playNodeSeal();
  } else if (reason === "stationChanged") {
    const station = LEVELS[2].stations[board.playerStationIndex];
    gameFeedback.textContent = board.canWorkCurrentNode
      ? `Reached ${station.name}. Balance its rods to ${board.nodeTarget}, then seal this node.`
      : `Reached ${station.name}, but ${board.nodeName} is the next node in order.`;
  } else if (reason === "nodeLocationRequired") {
    gameFeedback.textContent = `Travel to ${board.nodeName} before activating its node target.`;
  } else if (reason === "tutorialHintRequired") {
    lessonHint.hidden = false;
    lessonHintToggle.setAttribute("aria-expanded", "true");
    lessonHintToggle.textContent = "Hide hint";
    gameFeedback.textContent = "For this lesson, slide the glowing bead itself. Rod controls alone do not complete the bead practice.";
  }
}

const game = new Game(canvas, gameState, handleBoardChange);
depthsScene = new DepthsScene(depthsCanvas, depthsDirectionControls, {
  stations: LEVELS[2].stations,
  onHazardCollision: ({ label, penaltySeconds, protectedFromStackedHit }) => {
    if (penaltySeconds > 0 && !gameState.applyHazardPenalty(penaltySeconds)) {
      return;
    }
    triggerScreenEffect("impact");
    const timeExpired = gameState.getSnapshot().status === "timeup";
    gameFeedback.textContent = timeExpired
      ? `${label} shattered the route. Restart the trial to try again.`
      : protectedFromStackedHit
        ? `${label} shattered beneath you. You were forced to a safe ledge; your recent collision protected you from another time penalty.`
        : `${label} shattered beneath you. You were forced to a safe ledge; ${penaltySeconds} seconds lost.`;
  },
  onHazardUpdate: handleDepthHazardUpdate,
  onCollision: ({ penaltySeconds }) => {
    if (!gameState.applyHazardPenalty(penaltySeconds)) {
      return;
    }
    gameFeedback.textContent = gameState.getSnapshot().status === "timeup"
      ? "The shadow closes the route after the collision. Restart to try again."
      : `The shadow caught your echo. ${penaltySeconds} seconds lost; move clear.`;
    audio.playShadowCatch();
    triggerScreenEffect("impact");
  },
  onShadowUpdate: handleDepthShadowUpdate,
  onStationChange: (stationIndex) => {
    const board = gameState.getSnapshot();
    if (board.level === 2) {
      gameState.setPlayerStation(stationIndex);
    }
  },
});
buildRodControls();
updateGameHud(gameState.getSnapshot());
menuScene.start();
applyMotionPreference();

function navigateTo(screenName) {
  const nextScreen = screens.get(screenName);
  if (!nextScreen) {
    throw new Error(`Unknown application screen "${screenName}".`);
  }
  if (nextScreen === activeScreen) {
    return;
  }

  audio.unlock();
  audio.setScene(
    screenName === "play"
      ? game.isPaused
        ? "paused"
        : gameState.getSnapshot().level === 2 ? "depths" : "quarry"
      : "menu",
  );
  const previousScreen = activeScreen;
  activeScreen = nextScreen;
  nextScreen.hidden = false;
  nextScreen.inert = false;
  nextScreen.setAttribute("aria-hidden", "false");
  nextScreen.classList.remove("is-leaving");
  if (nextScreen === screens.get("home")) {
    menuScene.start();
  } else {
    menuScene.pause();
  }
  if (nextScreen === screens.get("play")) {
    game.start();
    if (game.isPaused) {
      depthsScene.pause();
    } else if (gameState.getSnapshot().level === 2) {
      depthsScene.start();
    } else {
      depthsScene.pause();
    }
  } else {
    game.pause();
    depthsScene.pause();
  }

  for (const button of navigationButtons) {
    if (button.classList.contains("nav-button") && button.dataset.screenTarget === screenName) {
      button.setAttribute("aria-current", "page");
    } else if (button.classList.contains("nav-button")) {
      button.removeAttribute("aria-current");
    }
  }

  requestAnimationFrame(() => {
    if (activeScreen === nextScreen) {
      nextScreen.classList.add("is-active");
    }
  });

  if (previousScreen) {
    previousScreen.inert = true;
    previousScreen.setAttribute("aria-hidden", "true");
    previousScreen.classList.remove("is-active");
    previousScreen.classList.add("is-leaving");
    window.setTimeout(() => {
      if (activeScreen !== previousScreen) {
        previousScreen.hidden = true;
        previousScreen.classList.remove("is-leaving");
      }
    }, settings.reduceMotion ? 0 : 240);
  }

  const heading = nextScreen.querySelector("h1");
  if (heading) {
    heading.focus({ preventScroll: true });
  }
  window.scrollTo({
    top: 0,
    behavior: settings.reduceMotion ? "auto" : "smooth",
  });
  audio.playCue(520, 0.08);
}

function startLevel(levelNumber) {
  if (!gameState.selectLevel(levelNumber)) {
    navigateTo("levels");
    return;
  }

  audio.unlock();
  audio.setScene(levelNumber === 2 ? "depths" : "quarry");
  depthsScene.reset();
  game.setPaused(false);
  const board = gameState.getSnapshot();
  updatePuzzlePresentation(board);
  updateGameHud(board);
  gameFeedback.textContent = board.isGuided
    ? board.stageInstruction
    : `Set the crystals to ${board.target}.`;
  if (levelNumber === 2) {
    depthsScene.start();
  } else {
    depthsScene.pause();
  }
  if (activeScreen === screens.get("play")) {
    game.start();
  } else {
    navigateTo("play");
  }
}

function setTrialPaused(paused) {
  if (!game.setPaused(paused)) {
    return false;
  }
  const board = gameState.getSnapshot();
  if (paused || board.level !== 2) {
    depthsScene.pause();
  } else {
    depthsScene.start();
  }
  audio.setScene(paused ? "paused" : board.level === 2 ? "depths" : "quarry");
  updateGameHud(board);
  gameFeedback.textContent = paused
    ? "Trial paused. The countdown and hazards are held."
    : "Trial resumed. Keep an eye on the countdown.";
  audio.playCue(paused ? 200 : 560, 0.1);
  return true;
}

function restartTrial() {
  game.restart();
  depthsScene.reset();
  const board = gameState.getSnapshot();
  if (board.level === 2) {
    depthsScene.start();
  }
  audio.setScene(board.level === 2 ? "depths" : "quarry");
  updateGameHud(board);
  gameFeedback.textContent = board.isGuided
    ? board.stageInstruction
    : `Trial restarted. Set the crystals to ${board.target}.`;
  gameHud.pause.focus({ preventScroll: true });
  audio.playCue(340, 0.12);
}

function handleOverlayAction(event) {
  const button = event.target.closest("[data-overlay-action]");
  if (!button || button.hidden) {
    return;
  }
  switch (button.dataset.overlayAction) {
    case "resume":
      setTrialPaused(false);
      break;
    case "restart":
      restartTrial();
      break;
    case "next":
      startLevel(2);
      break;
    case "levels":
      navigateTo("levels");
      break;
    default:
      throw new Error(`Unknown trial overlay action "${button.dataset.overlayAction}".`);
  }
}

function checkAnswer() {
  if (gameState.isBoardLocked()) {
    return;
  }
  const previousStageIndex = gameState.getSnapshot().stageIndex;
  const isCorrect = gameState.checkAnswer();
  const board = gameState.getSnapshot();
  if (isCorrect && board.stageIndex > previousStageIndex) {
    gameFeedback.textContent = `Lesson ${previousStageIndex + 1} complete. ${board.stageTitle}: ${board.stageInstruction}`;
    return;
  }
  if (board.level === 2 && !isCorrect && !board.canWorkCurrentNode) {
    return;
  }
  if (board.level === 2 && isCorrect && board.status !== "complete") {
    return;
  }
  if (!isCorrect) {
    if (
      board.isComplete
      && board.requiresBeadInteraction
      && !board.guidedBeadInteractionDone
    ) {
      lessonHint.hidden = false;
      lessonHintToggle.setAttribute("aria-expanded", "true");
      lessonHintToggle.textContent = "Hide hint";
      gameFeedback.textContent = "The target is right, but this step asks you to slide the highlighted bead itself.";
      return;
    }
    const incorrectColumns = board.columnValidation.filter((status) => status === "incorrect").length;
    const rodMessage = incorrectColumns === 1
      ? "1 active rod still misses its target."
      : `${incorrectColumns} active rods still miss their targets.`;
    const totalMessage = board.level === 2
      ? board.total === board.target
        ? `Node subtotal ${board.total} / ${board.target} is right, but`
        : `Node subtotal ${board.total} / ${board.target};`
      : board.total === board.target
        ? "The overall sum is right, but"
        : `Overall sum ${board.total} / ${board.target};`;
    gameFeedback.textContent = `${totalMessage} ${rodMessage} Adjust the highlighted rods and try again.`;
    audio.playIncorrect();
    return;
  }

  let nextProgress = null;
  let completionMessage;
  if (board.level === 1 && !board.progress.level1Complete) {
    nextProgress = { ...board.progress, level1Complete: true };
    if (!saveStoredValue(STORAGE_KEYS.progress, nextProgress, null)) {
      gameFeedback.textContent = "The ledger is balanced, but progress could not be saved. Level two remains locked.";
      return;
    }
    completionMessage = "The Forgotten Quarry ledger is unsealed. Level two is unlocked and your progress is saved.";
  } else if (board.level === 2 && !board.progress.level2Complete) {
    nextProgress = { ...board.progress, level2Complete: true };
    if (!saveStoredValue(STORAGE_KEYS.progress, nextProgress, null)) {
      gameFeedback.textContent = "Correct! This victory could not be saved on this device.";
      return;
    }
    completionMessage = `The Shattered Depths are mastered. All three nodes balance to ${board.overallTarget}. Your progress is saved on this device.`;
  } else if (board.level === 1) {
    completionMessage = "The quarry ledger remains open. Level one is ready to replay.";
  } else {
    completionMessage = `${LEVELS[board.level].name} is complete. All node targets balance to ${board.overallTarget}.`;
  }

  const scoreRecord = saveBestScore(board);
  if (nextProgress) {
    gameState.setProgress(nextProgress);
  }
  updateLevelSelection();
  updateGameHud(gameState.getSnapshot());
  const scoreMessage = scoreRecord.saved
    ? scoreRecord.isNewBest
      ? ` Final score ${formatScore(board.score)} — a new personal best!`
      : ` Final score ${formatScore(board.score)}. Personal best: ${formatScore(scoreRecord.bestScore)}.`
    : ` Final score ${formatScore(board.score)}; the personal best could not be saved.`;
  gameFeedback.textContent = `${completionMessage}${scoreMessage}`;
  audio.setScene("victory");
  audio.playVictory();
  triggerScreenEffect("victory");
}

function updateSettings() {
  settings.volume = Number(volumeSlider.value);
  settings.reduceMotion = reduceMotionToggle.checked;
  volumeValue.value = `${settings.volume}%`;
  volumeValue.textContent = `${settings.volume}%`;
  audio.setVolume(settings.muted ? 0 : settings.volume / 100);
  applyMotionPreference();
  saveStoredValue(STORAGE_KEYS.settings, settings, settingsStatus);
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    if (!document.documentElement.requestFullscreen) {
      settingsStatus.textContent = "Fullscreen is not supported by this browser.";
      return;
    }
    await document.documentElement.requestFullscreen();
  } catch (error) {
    console.error("Could not change fullscreen mode.", error);
    settingsStatus.textContent = "Fullscreen could not be changed. Check browser permissions.";
  }
}

for (const button of navigationButtons) {
  button.addEventListener("click", () => {
    if (button.dataset.screenTarget === "play") {
      startLevel(gameState.getSnapshot().level);
      return;
    }
    navigateTo(button.dataset.screenTarget);
  });
}

document.querySelector("#menu-play").addEventListener("click", () => {
  startLevel(gameState.getSnapshot().level);
});

for (const button of document.querySelectorAll("[data-level-choice]")) {
  button.addEventListener("click", () => startLevel(Number(button.dataset.levelChoice)));
}

rodControls.addEventListener("click", (event) => {
  const button = event.target.closest("[data-column]");
  if (button) {
    gameState.addBead(Number(button.dataset.column));
  }
});

resetBoardButton.addEventListener("click", () => {
  gameState.clearBoard();
  gameFeedback.textContent = `Board cleared. Set the crystals to ${gameState.getSnapshot().target}.`;
});
checkAnswerButton.addEventListener("click", checkAnswer);
lessonHintToggle.addEventListener("click", () => {
  const isExpanded = lessonHintToggle.getAttribute("aria-expanded") === "true";
  lessonHint.hidden = isExpanded;
  lessonHintToggle.setAttribute("aria-expanded", String(!isExpanded));
  lessonHintToggle.textContent = isExpanded ? "Need a hint?" : "Hide hint";
});
gameHud.pause.addEventListener("click", () => {
  setTrialPaused(!game.isPaused);
});
gameHud.restart.addEventListener("click", () => {
  restartTrial();
});
gameHud.overlay.addEventListener("click", handleOverlayAction);
gameHud.sound.addEventListener("click", () => {
  settings.muted = !settings.muted;
  audio.setVolume(settings.muted ? 0 : settings.volume / 100);
  updateGameHud(gameState.getSnapshot());
  saveStoredValue(STORAGE_KEYS.settings, settings, settingsStatus);
  if (!settings.muted) {
    audio.unlock();
    audio.playCue(580, 0.1);
  }
});
volumeSlider.value = String(settings.volume);
volumeValue.value = `${settings.volume}%`;
volumeValue.textContent = `${settings.volume}%`;
reduceMotionToggle.checked = settings.reduceMotion;
volumeSlider.addEventListener("input", updateSettings);
reduceMotionToggle.addEventListener("change", updateSettings);
document.querySelector("#preview-sound").addEventListener("click", () => {
  if (!audio.playCue(660, 0.2)) {
    settingsStatus.textContent = "Audio preview is not supported by this browser.";
  } else if (settings.muted || settings.volume === 0) {
    settingsStatus.textContent = "Volume is muted. Raise the master volume to hear the preview.";
  } else {
    settingsStatus.textContent = "Playing a short volume preview.";
  }
});
fullscreenButton.addEventListener("click", toggleFullscreen);
document.addEventListener("fullscreenchange", () => {
  fullscreenButton.textContent = document.fullscreenElement ? "Exit fullscreen" : "Enter fullscreen";
});
updateLevelSelection();
