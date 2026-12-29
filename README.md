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
    Game.js               Canvas lifecycle and engine composition
    GameLoop.js           Fixed-step updates, capped delta, frame scheduling
    GameState.js          Central level, board, and progress state
    AbacusAssembly.js     Reusable columns, rails, bead identities, and bounds
    InputManager.js       Keyboard and pointer input routing
    collision.js          Reusable point, rectangle, and circle tests
    CanvasRenderer.js     Cached quarry backdrop and abacus drawing
    AudioController.js    Adjustable synthesized game tones
    MenuScene.js          Parallax quarry, fog, ash, and explorer input
    Explorer.js           Animated explorer movement, facing, and rock collisions
    puzzles.js            Reusable puzzle targets and bead-value configurations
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

The app includes the cinematic main menu, level selection, play, instructions, settings, and credits screens. Level-one completion unlocks level two and is saved locally. Volume, mute, and reduced-motion preferences are also stored in browser local storage.

Music and quarry ambience are synthesized locally with the Web Audio API, so no external audio files or network requests are required. Scene-specific ambient beds and soft musical motifs follow the menu, each quarry, pause, and victory state; bead slides, node seals, hazard warnings, shattering glass, shadow collisions, and victories have distinct cues. The master slider and HUD mute control affect the whole mix. Bead sparks, hazard particles, lava shimmer, and brief impact/victory glows honor both the saved reduce-motion setting and the system preference.

In a trial, each of the seven rods holds zero to five individually identified unit beads. Build the displayed total with the rod buttons or drag an individual bead down to engage it and back up to rest; it snaps into place without crossing its neighbors. The canvas also supports touch and keyboard selection. Level one, **The Forgotten Quarry**, uses a calm playfield and three guided puzzles: slide one bead, balance three rods, then match all seven rods to unseal the quarry ledger. The field guide highlights the next bead and rod, offers contextual hints, and requires a direct bead slide in its first lesson. Only the final exact match unlocks level two, **The Shattered Depths**, with a target of 23. Its three rod-grouped outposts trace a narrow route across marked cleavage planes. Orange warning cracks and a visible countdown precede each shatter; players still in the marked zone are displaced to the nearest safe route point and normally lose six seconds. Brief collision grace prevents stacked hits. The planes cool before cycling again. A shadow records the explorer's timestamped positions and replays the trail three seconds later, including forced retreats; proximity warnings precede shadow collisions, which cost eight seconds. Pause freezes the trial, hazards, and shadow playback; restart resets all three. Level one remains replayable after unlocking. Each level has a two-minute countdown; reaching zero locks the board until restart. The HUD awards 100 points per balanced rod in each guided puzzle and 10 additional points per second remaining when the final solution is checked; personal bests and completion progress are saved on this device.

Level two is a sequential node puzzle: activate Rim Array (target 6), Cleavage Span (target 9), then Blackglass Vault (target 8). Each node must match its own column targets and subtotal before it can be sealed; the solved rods lock as the player travels onward. The overall 23-point target is independently verified across all seven rods before the vault victory and level-completion progress are saved.

The playfield has explicit active, paused, victory, and game-over result states. Pause holds the trial timer, shadow, and hazards; the overlay offers resume, restart, and level selection. Victory and timeout results show the run score and personal best with retry and level navigation, and the level-one victory can continue directly into level two. Leaving the play screen pauses both gameplay loops.

The reusable game engine uses a fixed 60 Hz simulation step with capped frame deltas, a centralized observable game state, device-pixel-ratio-aware resizing, and shared pointer hit tests. Each bead has a stable ID, configured numeric value, column and rail association, and bounded animated position. Puzzle configurations define both the overall target and each rod's target sum; live indicators mark correct and incorrect columns. A trial completes only when every column target matches. Captured Pointer Events drag beads with snapping and overlap-safe bounds; arrow-key selection and Enter/Space operate on the same weighted gameplay state.

The main-menu explorer moves smoothly with the arrow keys or WASD, idles with subtle breathing and lantern animation, and collides with quarry rocks and world boundaries. Smaller screens provide hold-to-move directional controls.

Layered obsidian ridges, lava fissures, crystal outcrops, low fog, and drifting ash shape the quarry. Menu parallax is pointer-responsive; the playfield keeps atmosphere subdued and confines drifting ash and fog to the canvas margins. Static terrain is cached, decorative motion is lightweight, and reduced-motion preferences pause the ambience.

The layout adapts to narrow screens, provides visible keyboard focus, and honors reduced-motion preferences. Keep interactive elements semantic and reuse the shared tokens and component styles when adding screens or gameplay controls.

## Development

- Keep application startup in `src/main.js`.
- Put game state and lifecycle behavior in `src/game/`.
- Keep drawing code in `CanvasRenderer.js` and shared tuning values in `constants.js`.
- Add assets to the matching `assets/` subfolder and reference them with project-relative URLs.
- The canvas is authored at 960 x 540 and scaled for the available layout and display pixel ratio.
