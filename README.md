# Obsidian Abacus

A dependency-free HTML5 canvas experience with a dark-fantasy visual system. Native JavaScript modules and CSS keep the project easy to extend without a build step.

## Run locally

From the project directory, start a static web server:

```powershell
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in a browser. The page uses ES modules, so serve it over HTTP rather than opening it as a `file://` URL.

## Project layout

```text
index.html
src/
  main.js                 Application entry point
  game/
    Game.js               Abacus input, canvas lifecycle, animation loop
    CanvasRenderer.js     Abacus scene rendering
    AudioController.js    Adjustable synthesized game tones
    MenuScene.js          Quarry atmosphere, animated abacus, ember particles
    constants.js          Shared canvas dimensions and game palette
  styles/
    main.css              Design tokens, components, responsive styles
assets/
  audio/                  Sound effects and music
  fonts/                  Local font files
  images/                 Sprites, textures, and illustrations
```

## Design system

The interface uses obsidian black as its base, lava orange and golden amber for emphasis, and crystal cyan for cool highlights. Shared colors, typography, and panel treatments are defined in `src/styles/main.css`; the canvas palette lives in `src/game/constants.js`.

The app includes Sanctum, level selection, play, instructions, settings, and credits screens. Level-one completion unlocks level two and is saved locally. Volume and reduced-motion preferences are also stored in browser local storage.

In a trial, each of the seven rods holds zero to five crystals. Build the displayed total with the rod buttons or click a rod on the canvas, then check your answer. The Ember Trial target is 7; completing it unlocks the Tide of Glass target of 23.

The layout adapts to narrow screens, provides visible keyboard focus, and honors reduced-motion preferences. Keep interactive elements semantic and reuse the shared tokens and component styles when adding screens or gameplay controls.

## Development

- Keep application startup in `src/main.js`.
- Put game state and lifecycle behavior in `src/game/`.
- Keep drawing code in `CanvasRenderer.js` and shared tuning values in `constants.js`.
- Add assets to the matching `assets/` subfolder and reference them with project-relative URLs.
- The canvas is authored at 960 x 540 and scaled for the available layout and display pixel ratio.
