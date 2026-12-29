import { AudioController } from "./game/AudioController.js";
import { Game } from "./game/Game.js";
import { MenuScene } from "./game/MenuScene.js";
import { BEADS_PER_COLUMN, COLUMN_COUNT } from "./game/constants.js";

const STORAGE_KEYS = {
  settings: "obsidian-abacus-settings",
  progress: "obsidian-abacus-progress",
};
const DEFAULT_SETTINGS = { volume: 65, reduceMotion: false };
const DEFAULT_PROGRESS = { level1Complete: false, level2Complete: false };
const LEVELS = {
  1: { target: 7, name: "Ember Trial", roman: "I" },
  2: { target: 23, name: "Tide of Glass", roman: "II" },
};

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
    && typeof value.reduceMotion === "boolean",
);
const progress = readStoredValue(
  STORAGE_KEYS.progress,
  DEFAULT_PROGRESS,
  (value) => value
    && typeof value.level1Complete === "boolean"
    && typeof value.level2Complete === "boolean",
);
progress.level2Complete = progress.level1Complete && progress.level2Complete;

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

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('The game canvas "#game-canvas" was not found.');
}
if (!(menuCanvas instanceof HTMLCanvasElement)) {
  throw new Error('The menu canvas "#menu-canvas" was not found.');
}

const audio = new AudioController(settings.volume / 100);
const menuScene = new MenuScene(menuCanvas);
let activeScreen = screens.get("home");
let activeLevel = 1;
let activeTarget = LEVELS[activeLevel].target;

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
  levelTwoButton.disabled = !progress.level1Complete;
  levelTwoButton.textContent = progress.level1Complete ? "Enter level two" : "Complete level one to unlock";
  levelTwoStatus.textContent = progress.level1Complete ? "UNLOCKED" : "LOCKED";
  levelTwoCard.classList.toggle("is-unlocked", progress.level1Complete);
  document.querySelector("#level-progress").textContent = progress.level1Complete
    ? "The second path is open. Your first triumph is saved on this device."
    : "Complete the Ember Trial to open the second path.";
}

function updateRodControls(counts) {
  for (const button of rodControls.querySelectorAll("[data-column]")) {
    const column = Number(button.dataset.column);
    const count = counts[column];
    const action = count === BEADS_PER_COLUMN ? "Activate to clear this rod." : "Activate to add one crystal.";
    button.setAttribute(
      "aria-label",
      `Rod ${column + 1}: ${count} of ${BEADS_PER_COLUMN} crystals. ${action}`,
    );
    button.querySelector(".rod-count").textContent = `${count} / ${BEADS_PER_COLUMN}`;
    button.querySelectorAll(".rod-bead").forEach((bead, index) => {
      bead.classList.toggle("is-set", index < count);
    });
  }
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
    button.append(label, beads, count);
    rodControls.append(button);
  }
}

function handleBoardChange(board) {
  currentValue.textContent = String(board.total).padStart(2, "0");
  gameFeedback.textContent = `Current count: ${board.total}. Target: ${activeTarget}.`;
  updateRodControls(board.counts);
  audio.playCue(280 + board.total * 14, 0.075);
}

const game = new Game(canvas, handleBoardChange);
buildRodControls();
updateRodControls(game.getBoardState().counts);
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
  if (levelNumber === 2 && !progress.level1Complete) {
    navigateTo("levels");
    return;
  }
  if (!LEVELS[levelNumber]) {
    throw new RangeError(`Level ${levelNumber} is not available.`);
  }

  activeLevel = levelNumber;
  activeTarget = LEVELS[activeLevel].target;
  document.querySelector("#target-value").textContent = String(activeTarget).padStart(2, "0");
  document.querySelector("#level-eyebrow").textContent =
    `LEVEL 0${activeLevel} / ${LEVELS[activeLevel].name.toUpperCase()}`;
  document.querySelector("#challenge-level-name").textContent = LEVELS[activeLevel].name.toUpperCase();
  document.querySelector("#challenge-level-roman").textContent = LEVELS[activeLevel].roman;
  game.clearBoard();
  gameFeedback.textContent = `Set the crystals to ${activeTarget}.`;
  navigateTo("play");
}

function checkAnswer() {
  const total = game.getBoardState().total;
  if (total !== activeTarget) {
    gameFeedback.textContent = `Not quite. Your count is ${total}; the target is ${activeTarget}. Adjust the rods and try again.`;
    audio.playCue(190, 0.16);
    return;
  }

  if (activeLevel === 1 && !progress.level1Complete) {
    const nextProgress = { ...progress, level1Complete: true };
    if (!saveStoredValue(STORAGE_KEYS.progress, nextProgress, gameFeedback)) {
      gameFeedback.textContent = "Correct! Progress could not be saved, so level two remains locked.";
      return;
    }
    Object.assign(progress, nextProgress);
    updateLevelSelection();
    gameFeedback.textContent = "A perfect count. Level two is now unlocked and saved on this device.";
  } else if (activeLevel === 2 && !progress.level2Complete) {
    const nextProgress = { ...progress, level2Complete: true };
    if (!saveStoredValue(STORAGE_KEYS.progress, nextProgress, gameFeedback)) {
      gameFeedback.textContent = "Correct! This victory could not be saved on this device.";
      return;
    }
    Object.assign(progress, nextProgress);
    gameFeedback.textContent = "The Tide of Glass is mastered. Your victory is saved on this device.";
  } else {
    gameFeedback.textContent = `A perfect count. ${LEVELS[activeLevel].name} is complete.`;
  }

  audio.playCue(740, 0.22);
}

function updateSettings() {
  settings.volume = Number(volumeSlider.value);
  settings.reduceMotion = reduceMotionToggle.checked;
  volumeValue.value = `${settings.volume}%`;
  volumeValue.textContent = `${settings.volume}%`;
  audio.setVolume(settings.volume / 100);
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
      startLevel(activeLevel);
      return;
    }
    navigateTo(button.dataset.screenTarget);
  });
}

document.querySelector("#menu-play").addEventListener("click", () => startLevel(activeLevel));

for (const button of document.querySelectorAll("[data-level-choice]")) {
  button.addEventListener("click", () => startLevel(Number(button.dataset.levelChoice)));
}

rodControls.addEventListener("click", (event) => {
  const button = event.target.closest("[data-column]");
  if (button) {
    game.adjustColumn(Number(button.dataset.column));
  }
});

document.querySelector("#reset-board").addEventListener("click", () => {
  game.clearBoard();
  gameFeedback.textContent = `Board cleared. Set the crystals to ${activeTarget}.`;
  audio.playCue(330, 0.1);
});
document.querySelector("#check-answer").addEventListener("click", checkAnswer);
volumeSlider.value = String(settings.volume);
volumeValue.value = `${settings.volume}%`;
volumeValue.textContent = `${settings.volume}%`;
reduceMotionToggle.checked = settings.reduceMotion;
volumeSlider.addEventListener("input", updateSettings);
reduceMotionToggle.addEventListener("change", updateSettings);
document.querySelector("#preview-sound").addEventListener("click", () => {
  if (!audio.playCue(660, 0.2)) {
    settingsStatus.textContent = "Audio preview is not supported by this browser.";
  } else if (settings.volume === 0) {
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
