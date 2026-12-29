import { Game } from "./game/Game.js";

const canvas = document.querySelector("#game-canvas");

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('The game canvas "#game-canvas" was not found.');
}

const game = new Game(canvas);
game.start();
