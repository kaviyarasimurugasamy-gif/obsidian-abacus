import { AudioController } from "./game/AudioController.js";
import { Game } from "./game/Game.js";
import { GameState } from "./game/GameState.js";
import { MenuScene } from "./game/MenuScene.js";
import { BEADS_PER_COLUMN, COLUMN_COUNT } from "./game/constants.js";
import { PUZZLES as LEVELS } from "./game/puzzles.js";

const STORAGE_KEYS = {
  settings: "obsidian-abacus-settings",
  progress: "obsidian-abacus-progress",
};
const DEFAULT_SETTINGS = { volume: 65, reduceMotion: false, muted: false };
const DEFAULT_PROGRESS = { level1Complete: false, level2Complete: false };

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

const screens = new Map(
  [...document.querySelectorAll("[data-screen]")].map((screen) => [screen.dataset.screen, screen]),
);
const navigationButtons = [...document.querySelectorAll("[data-screen-target]")];
const canvas = document.querySelector("#game-canvas");
const menuCanvas = document.querySelector("#menu-canvas");
const rodControls = document.querySelector("#rod-controls");
const currentValue = document.querySelector("#current-value");
const targetValue = document.querySelector("#target-value");
const gameFeedback = document.querySelector("#game-feedback");
const settingsStatus = document.querySelector("#settings-status");
const levelTwoButton = document.querySelector("#level-two-button");
const levelTwoCard = document.querySelector("#level-two-card");
const levelTwoStatus = document.querySelector("#level-two-status");
const volumeSlider = document.querySelector("#volume-slider");
const volumeValue = document.querySelector("#volume-value");
const reduceMotionToggle = document.querySelector("#reduce-motion");
const fullscreenButton = document.querySelector("#fullscreen-button");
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
  pause: document.querySelector("#pause-game"),
  restart: document.querySelector("#restart-game"),
  sound: document.querySelector("#hud-sound"),
  overlay: document.querySelector("#game-state-overlay"),
  overlayTitle: document.querySelector("#game-overlay-title"),
  overlayMessage: document.querySelector("#game-overlay-message"),
};
const resetBoardButton = document.querySelector("#reset-board");
const checkAnswerButton = document.querySelector("#check-answer");
const gamePanel = document.querySelector(".game-panel");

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

function applyMotionPreference() {
  document.documentElement.classList.toggle("reduce-motion", settings.reduceMotion);
  game.setAnimationEnabled(!settings.reduceMotion);
  menuScene.setAnimationEnabled(!settings.reduceMotion);
}

function updateLevelSelection() {
  const progress = gameState.getSnapshot().progress;
  levelTwoButton.disabled = !progress.level1Complete;
  levelTwoButton.textContent = progress.level1Complete ? "Enter level two" : "Complete level one to unlock";
  levelTwoStatus.textContent = progress.level1Complete ? "UNLOCKED" : "LOCKED";
  levelTwoCard.classList.toggle("is-unlocked", progress.level1Complete);
  document.querySelector("#level-progress").textContent = progress.level1Complete
    ? "The second path is open. Your first triumph is saved on this device."
    : "Complete the Ember Trial to open the second path.";
}

function updateRodControls(board) {
  const controlsLocked = game.isPaused || gameState.isBoardLocked();
  for (const button of rodControls.querySelectorAll("[data-column]")) {
    const column = Number(button.dataset.column);
    const count = board.beads[column];
    const sum = board.columnSums[column];
    const target = board.columnTargets[column];
    const validation = board.columnValidation[column];
    const action = count === BEADS_PER_COLUMN ? "Activate to clear this rod." : "Activate to add a bead.";
    const validationText = validation === "pending"
      ? "not checked"
      : validation;
    button.setAttribute(
      "aria-label",
      `Rod ${column + 1}: ${count} of ${BEADS_PER_COLUMN} beads, sum ${sum}, target ${target}, ${validationText}. ${action}`,
    );
    button.classList.toggle("is-selected", column === board.selectedColumn);
    button.classList.toggle("is-pending", validation === "pending");
    button.classList.toggle("is-correct", validation === "correct");
    button.classList.toggle("is-incorrect", validation === "incorrect");
    button.disabled = controlsLocked;
    button.querySelector(".rod-count").textContent = `${count} / ${BEADS_PER_COLUMN}`;
    const indicator = validation === "correct"
      ? "✓"
      : validation === "incorrect" ? "×" : "Σ";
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

function updateGameHud(board) {
  const paused = game.isPaused;
  const timeExpired = board.status === "timeup";
  const completed = board.status === "complete";
  const controlsLocked = paused || timeExpired || completed;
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

  gameHud.level.textContent = LEVELS[board.level].name;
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
  gameHud.balanced.textContent = `${board.balancedColumns} / ${COLUMN_COUNT}`;
  gameHud.progress.setAttribute("aria-valuemax", String(COLUMN_COUNT));
  gameHud.progress.setAttribute("aria-valuenow", String(board.balancedColumns));
  gameHud.progress.setAttribute(
    "aria-valuetext",
    `${board.balancedColumns} of ${COLUMN_COUNT} columns balanced`,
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
  gameHud.overlay.hidden = !paused && !timeExpired;
  gameHud.overlay.setAttribute("aria-hidden", String(!paused && !timeExpired));
  gameHud.overlay.classList.toggle("is-timeup", timeExpired);
  gameHud.overlayTitle.textContent = timeExpired ? "Time has run out" : "Trial paused";
  gameHud.overlayMessage.textContent = timeExpired
    ? "This attempt is over. Restart the trial to set the board again."
    : "The countdown is held. Resume when you are ready.";
  gamePanel.classList.toggle("is-paused", paused);
  canvas.inert = controlsLocked;
  canvas.setAttribute("aria-disabled", String(controlsLocked));
  resetBoardButton.disabled = controlsLocked;
  checkAnswerButton.disabled = controlsLocked;
  updateRodControls(board);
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

function handleBoardChange(board, reason) {
  currentValue.textContent = String(board.total).padStart(2, "0");
  updateGameHud(board);
  if (reason === "timeUp") {
    gameFeedback.textContent = "Time is up. Restart the trial to try again.";
    audio.playCue(150, 0.32);
    return;
  }
  if (reason === "boardChanged") {
    gameFeedback.textContent = board.isComplete
      ? "Every column matches its target. Check the sum to seal the trial."
      : `Current sum: ${board.total}. Target: ${board.target}.`;
    audio.playCue(280 + board.total * 14, 0.075);
  }
}

const game = new Game(canvas, gameState, handleBoardChange);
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
  } else {
    game.pause();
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

  game.setPaused(false);
  const level = LEVELS[levelNumber];
  targetValue.textContent = String(level.target).padStart(2, "0");
  document.querySelector("#level-eyebrow").textContent =
    `LEVEL 0${levelNumber} / ${level.name.toUpperCase()}`;
  document.querySelector("#challenge-level-name").textContent = level.name.toUpperCase();
  document.querySelector("#challenge-level-roman").textContent = level.roman;
  gameFeedback.textContent = `Set the crystals to ${level.target}.`;
  navigateTo("play");
}

function checkAnswer() {
  if (gameState.isBoardLocked()) {
    return;
  }
  const isCorrect = gameState.checkAnswer();
  const board = gameState.getSnapshot();
  if (!isCorrect) {
    const incorrectColumns = board.columnValidation.filter((status) => status === "incorrect").length;
    const rodMessage = incorrectColumns === 1
      ? "1 rod still misses its target."
      : `${incorrectColumns} rods still miss their targets.`;
    const totalMessage = board.total === board.target
      ? "The overall sum is right, but"
      : `Overall sum ${board.total} / ${board.target};`;
    gameFeedback.textContent = `${totalMessage} ${rodMessage} Adjust the highlighted rods and try again.`;
    audio.playCue(190, 0.16);
    return;
  }

  if (board.level === 1 && !board.progress.level1Complete) {
    const nextProgress = { ...board.progress, level1Complete: true };
    if (!saveStoredValue(STORAGE_KEYS.progress, nextProgress, gameFeedback)) {
      gameFeedback.textContent = "Correct! Progress could not be saved, so level two remains locked.";
      return;
    }
    gameState.setProgress(nextProgress);
    updateLevelSelection();
    gameFeedback.textContent = "A perfect count. Level two is now unlocked and saved on this device.";
  } else if (board.level === 2 && !board.progress.level2Complete) {
    const nextProgress = { ...board.progress, level2Complete: true };
    if (!saveStoredValue(STORAGE_KEYS.progress, nextProgress, gameFeedback)) {
      gameFeedback.textContent = "Correct! This victory could not be saved on this device.";
      return;
    }
    gameState.setProgress(nextProgress);
    gameFeedback.textContent = "The Tide of Glass is mastered. Your victory is saved on this device.";
  } else {
    gameFeedback.textContent = `A perfect count. ${LEVELS[board.level].name} is complete.`;
  }

  audio.playCue(740, 0.22);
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
  audio.playCue(330, 0.1);
});
checkAnswerButton.addEventListener("click", checkAnswer);
gameHud.pause.addEventListener("click", () => {
  const shouldPause = !game.isPaused;
  if (!game.setPaused(shouldPause)) {
    return;
  }
  updateGameHud(gameState.getSnapshot());
  gameFeedback.textContent = shouldPause
    ? "Trial paused. The countdown will resume with the board."
    : "Trial resumed. Keep an eye on the countdown.";
  audio.playCue(shouldPause ? 200 : 560, 0.1);
});
gameHud.restart.addEventListener("click", () => {
  game.restart();
  gameFeedback.textContent = `Trial restarted. Set the crystals to ${gameState.getSnapshot().target}.`;
  audio.playCue(340, 0.12);
});
gameHud.sound.addEventListener("click", () => {
  settings.muted = !settings.muted;
  audio.setVolume(settings.muted ? 0 : settings.volume / 100);
  updateGameHud(gameState.getSnapshot());
  saveStoredValue(STORAGE_KEYS.settings, settings, settingsStatus);
  if (!settings.muted) {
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
