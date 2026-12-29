# Obsidian Abacus

A dependency-free HTML5 canvas starter for the Obsidian Abacus game. It uses native JavaScript modules and CSS, so there is no build step.

## Run locally

From the project directory, start a static web server:

```powershell
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in a browser. The page uses ES modules, so it must be served over HTTP rather than opened directly as a `file://` URL. A VS Code static-server extension works too.

## Project layout

```text
index.html
src/
  main.js                 Application entry point
  game/
    Game.js               Canvas lifecycle, resize handling, animation loop
    CanvasRenderer.js     Abacus scene rendering
    constants.js          Shared canvas dimensions and palette
  styles/
    main.css              Application layout and responsive styles
assets/
  audio/                  Sound effects and music
  fonts/                  Local font files
  images/                 Sprites, textures, and illustrations
```

## Development

- Keep application startup in `src/main.js`.
- Put game state and lifecycle behavior in `src/game/`.
- Keep drawing code in `CanvasRenderer.js` and shared tuning values in `constants.js`.
- Add assets to the matching `assets/` subfolder and reference them with project-relative URLs.
- The canvas is authored at 960 × 540 and scaled for the available layout and display pixel ratio.
