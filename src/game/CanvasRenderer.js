import {
  ABACUS_LAYOUT,
  BEADS_PER_COLUMN,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  COLORS,
  COLUMN_COUNT,
} from "./constants.js";

const QUARRY_ASH_BANDS = [
  { x: 0, y: 0, width: 960, height: 58 },
  { x: 0, y: 482, width: 960, height: 58 },
  { x: 0, y: 58, width: 112, height: 424 },
  { x: 848, y: 58, width: 112, height: 424 },
];

export class CanvasRenderer {
  constructor() {
    this.backgroundCanvas = document.createElement("canvas");
    this.backgroundCanvas.width = CANVAS_WIDTH;
    this.backgroundCanvas.height = CANVAS_HEIGHT;
    const backgroundContext = this.backgroundCanvas.getContext("2d");
    if (!backgroundContext) {
      throw new Error("A 2D context could not be created for the cached game background.");
    }
    this.calmBackgroundCanvas = document.createElement("canvas");
    this.calmBackgroundCanvas.width = CANVAS_WIDTH;
    this.calmBackgroundCanvas.height = CANVAS_HEIGHT;
    const calmBackgroundContext = this.calmBackgroundCanvas.getContext("2d");
    if (!calmBackgroundContext) {
      throw new Error("A 2D context could not be created for the calm quarry background.");
    }
    this.depthsBackgroundCanvas = document.createElement("canvas");
    this.depthsBackgroundCanvas.width = CANVAS_WIDTH;
    this.depthsBackgroundCanvas.height = CANVAS_HEIGHT;
    const depthsBackgroundContext = this.depthsBackgroundCanvas.getContext("2d");
    if (!depthsBackgroundContext) {
      throw new Error("A 2D context could not be created for the Shattered Depths background.");
    }
    this.ashParticles = Array.from({ length: 16 }, () => {
      const band = QUARRY_ASH_BANDS[Math.floor(Math.random() * QUARRY_ASH_BANDS.length)];
      return {
        minX: band.x,
        minY: band.y,
        width: band.width,
        height: band.height,
        x: band.x + Math.random() * band.width,
        y: band.y + Math.random() * band.height,
        radius: 0.45 + Math.random() * 0.8,
        speed: 2 + Math.random() * 4,
        drift: 2 + Math.random() * 6,
        phase: Math.random() * Math.PI * 2,
      };
    });
    this.calmAshParticles = this.ashParticles.slice(0, 6);
    this.feedbackParticles = [];
    this.drawBackground(backgroundContext);
    this.drawBackground(calmBackgroundContext, { calm: true });
    this.drawDepthsBackground(depthsBackgroundContext);
  }

  render(context, elapsedTime = 0, counts = [], options = {}) {
    if (options.clear !== false) {
      context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }
    if (options.drawBackground !== false) {
      const background = options.environment === "calm"
        ? this.calmBackgroundCanvas
        : options.environment === "depths"
          ? this.depthsBackgroundCanvas
          : this.backgroundCanvas;
      context.drawImage(background, 0, 0);
      this.drawAtmosphere(context, elapsedTime, options.environment);
    }
    this.drawAbacus(context, elapsedTime, counts, options);
    this.drawFeedbackParticles(context);
    if (options.isTrialComplete) {
      this.drawCompletionBurst(context, options.completionElapsed);
    }
  }

  spawnCrystalSparks(assembly, columnIndex) {
    if (
      !assembly
      || !Array.isArray(assembly.columns)
      || !Array.isArray(assembly.beads)
      || !Number.isInteger(columnIndex)
      || !assembly.columns[columnIndex]
    ) {
      throw new TypeError("Crystal sparks require a valid abacus assembly column.");
    }

    const columnBeads = assembly.beads.filter((bead) => bead.columnIndex === columnIndex);
    const activeBead = [...columnBeads].reverse().find((bead) => bead.active);
    const origin = activeBead ?? columnBeads[columnBeads.length - 1];
    const x = assembly.columns[columnIndex].x;
    const y = origin?.position.y ?? ABACUS_LAYOUT.upperRailY;
    const now = performance.now();
    for (let index = 0; index < 8; index += 1) {
      const angle = (Math.PI * 2 * index) / 8 + (Math.random() - 0.5) * 0.38;
      const speed = 26 + Math.random() * 52;
      const life = 0.28 + Math.random() * 0.24;
      this.feedbackParticles.push({
        x,
        y,
        velocityX: Math.cos(angle) * speed,
        velocityY: Math.sin(angle) * speed - 14,
        bornAt: now,
        life,
        size: 1 + Math.random() * 1.8,
        color: index % 3 === 0 ? "#fff0c8" : index % 2 === 0 ? "#78e5ee" : "#f3bd69",
      });
    }
    if (this.feedbackParticles.length > 72) {
      this.feedbackParticles.splice(0, this.feedbackParticles.length - 72);
    }
  }

  clearFeedbackParticles() {
    this.feedbackParticles = [];
  }

  drawFeedbackParticles(context) {
    if (this.feedbackParticles.length === 0) {
      return;
    }
    const now = performance.now();
    this.feedbackParticles = this.feedbackParticles.filter(
      (particle) => (now - particle.bornAt) / 1000 < particle.life,
    );
    for (const particle of this.feedbackParticles) {
      const age = (now - particle.bornAt) / 1000;
      const fade = 1 - age / particle.life;
      const x = particle.x + particle.velocityX * age;
      const y = particle.y + particle.velocityY * age + 22 * age * age;
      context.save();
      context.globalAlpha = fade;
      context.strokeStyle = particle.color;
      context.fillStyle = particle.color;
      context.lineWidth = particle.size;
      context.shadowColor = particle.color;
      context.shadowBlur = 7 * fade;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x - particle.velocityX * 0.045, y - particle.velocityY * 0.045);
      context.stroke();
      context.beginPath();
      context.arc(x, y, particle.size * 0.55, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
  }

  drawBackground(context, { calm = false } = {}) {
    const background = context.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    background.addColorStop(0, calm ? "#141a1d" : "#141116");
    background.addColorStop(0.52, calm ? "#0e1215" : "#0b0d11");
    background.addColorStop(1, COLORS.background);
    context.fillStyle = background;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const emberGlow = context.createRadialGradient(170, 450, 8, 170, 450, 390);
    emberGlow.addColorStop(0, calm ? "rgba(214, 174, 116, 0.035)" : "rgba(255, 91, 48, 0.12)");
    emberGlow.addColorStop(1, calm ? "rgba(214, 174, 116, 0)" : "rgba(255, 91, 48, 0)");
    context.fillStyle = emberGlow;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const crystalGlow = context.createRadialGradient(810, 85, 5, 810, 85, 350);
    crystalGlow.addColorStop(0, calm ? "rgba(132, 190, 193, 0.065)" : "rgba(89, 205, 220, 0.09)");
    crystalGlow.addColorStop(1, "rgba(89, 205, 220, 0)");
    context.fillStyle = crystalGlow;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    context.strokeStyle = calm ? "rgba(178, 191, 194, 0.022)" : "rgba(178, 191, 194, 0.035)";
    context.lineWidth = 1;
    for (let x = 0; x <= CANVAS_WIDTH; x += 48) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, CANVAS_HEIGHT);
      context.stroke();
    }
    for (let y = 0; y <= CANVAS_HEIGHT; y += 48) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(CANVAS_WIDTH, y);
      context.stroke();
    }

    this.drawQuarryEnvironment(context, { calm });
  }

  drawDepthsBackground(context) {
    const darkness = context.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    darkness.addColorStop(0, "#17121c");
    darkness.addColorStop(0.42, "#0b0c13");
    darkness.addColorStop(1, "#080a0f");
    context.fillStyle = darkness;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const abyss = context.createRadialGradient(484, 276, 24, 484, 276, 510);
    abyss.addColorStop(0, "rgba(4, 6, 12, 0.96)");
    abyss.addColorStop(0.58, "rgba(17, 14, 24, 0.65)");
    abyss.addColorStop(1, "rgba(87, 43, 36, 0.12)");
    context.fillStyle = abyss;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const wall = context.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    wall.addColorStop(0, "#27212a");
    wall.addColorStop(0.45, "#14131a");
    wall.addColorStop(1, "#100f15");
    context.fillStyle = wall;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(224, 0);
    context.lineTo(171, 37);
    context.lineTo(194, 77);
    context.lineTo(139, 120);
    context.lineTo(164, 177);
    context.lineTo(121, 218);
    context.lineTo(152, 270);
    context.lineTo(106, 317);
    context.lineTo(143, 374);
    context.lineTo(95, 424);
    context.lineTo(128, 476);
    context.lineTo(76, 540);
    context.lineTo(0, 540);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(CANVAS_WIDTH, 0);
    context.lineTo(736, 0);
    context.lineTo(789, 37);
    context.lineTo(766, 77);
    context.lineTo(821, 120);
    context.lineTo(796, 177);
    context.lineTo(839, 218);
    context.lineTo(808, 270);
    context.lineTo(854, 317);
    context.lineTo(817, 374);
    context.lineTo(865, 424);
    context.lineTo(832, 476);
    context.lineTo(884, 540);
    context.lineTo(CANVAS_WIDTH, 540);
    context.closePath();
    context.fill();

    context.save();
    context.strokeStyle = "rgba(152, 130, 151, 0.15)";
    context.lineWidth = 1;
    for (const points of [
      [[0, 84], [54, 75], [107, 92], [155, 81]],
      [[0, 146], [48, 132], [94, 148], [137, 137]],
      [[0, 326], [42, 315], [91, 331], [123, 320]],
      [[960, 82], [906, 73], [853, 91], [805, 80]],
      [[960, 148], [912, 134], [866, 150], [823, 138]],
      [[960, 329], [918, 317], [869, 333], [837, 322]],
    ]) {
      context.beginPath();
      points.forEach(([x, y], index) => {
        if (index === 0) {
          context.moveTo(x, y);
        } else {
          context.lineTo(x, y);
        }
      });
      context.stroke();
    }
    context.restore();

    this.drawDepthsCleavagePlane(context, [
      [18, 188], [40, 205], [46, 232], [71, 247], [77, 278], [108, 296],
    ]);
    this.drawDepthsCleavagePlane(context, [
      [942, 350], [916, 363], [906, 387], [881, 403], [871, 429], [844, 448],
    ]);
    this.drawDepthsCleavagePlane(context, [
      [272, 21], [297, 37], [305, 58], [332, 70],
    ]);
    this.drawDepthsCleavagePlane(context, [
      [688, 520], [666, 505], [655, 483], [629, 471],
    ]);

    context.save();
    context.lineCap = "round";
    context.strokeStyle = "rgba(125, 196, 203, 0.18)";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(8, 389);
    context.lineTo(46, 379);
    context.lineTo(82, 388);
    context.lineTo(113, 372);
    context.moveTo(950, 129);
    context.lineTo(911, 139);
    context.lineTo(879, 128);
    context.lineTo(849, 144);
    context.stroke();
    context.strokeStyle = "rgba(243, 189, 105, 0.15)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(6, 394);
    context.lineTo(112, 377);
    context.moveTo(954, 134);
    context.lineTo(850, 149);
    context.stroke();
    context.restore();

    this.drawCrystalCluster(context, 94, 456, 0.92, 0.78);
    this.drawCrystalCluster(context, 871, 464, 0.82, 0.72);
    this.drawCrystalCluster(context, 48, 66, 0.58, 0.52);
    this.drawCrystalCluster(context, 916, 74, 0.62, 0.58);
  }

  drawDepthsCleavagePlane(context, points) {
    context.save();
    context.lineJoin = "round";
    context.lineCap = "round";
    context.strokeStyle = "rgba(255, 104, 57, 0.76)";
    context.shadowColor = "#ff5935";
    context.shadowBlur = 12;
    context.lineWidth = 2;
    context.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    });
    context.stroke();
    context.shadowBlur = 0;
    context.strokeStyle = "rgba(255, 202, 132, 0.32)";
    context.lineWidth = 0.7;
    context.stroke();
    context.restore();
  }

  drawQuarryEnvironment(context, { calm = false } = {}) {
    context.save();
    const upperRidge = context.createLinearGradient(0, 0, 0, 68);
    upperRidge.addColorStop(0, calm ? "rgba(30, 39, 43, 0.72)" : "rgba(26, 29, 34, 0.82)");
    upperRidge.addColorStop(1, calm ? "rgba(19, 27, 30, 0.14)" : "rgba(19, 20, 24, 0.18)");
    context.fillStyle = upperRidge;
    context.beginPath();
    context.moveTo(0, 42);
    context.lineTo(27, 24);
    context.lineTo(54, 39);
    context.lineTo(82, 16);
    context.lineTo(116, 46);
    context.lineTo(153, 27);
    context.lineTo(192, 49);
    context.lineTo(228, 32);
    context.lineTo(265, 50);
    context.lineTo(312, 22);
    context.lineTo(356, 47);
    context.lineTo(402, 30);
    context.lineTo(445, 53);
    context.lineTo(493, 24);
    context.lineTo(548, 47);
    context.lineTo(594, 29);
    context.lineTo(642, 50);
    context.lineTo(696, 21);
    context.lineTo(748, 48);
    context.lineTo(802, 28);
    context.lineTo(850, 51);
    context.lineTo(901, 22);
    context.lineTo(960, 45);
    context.lineTo(960, 0);
    context.lineTo(0, 0);
    context.closePath();
    context.fill();

    const lowerShelf = context.createLinearGradient(0, 480, 0, CANVAS_HEIGHT);
    lowerShelf.addColorStop(0, calm ? "#121719" : "#111316");
    lowerShelf.addColorStop(0.55, calm ? "#0c1113" : "#0b0d10");
    lowerShelf.addColorStop(1, "#08090c");
    context.fillStyle = lowerShelf;
    context.beginPath();
    context.moveTo(0, 516);
    context.lineTo(24, 503);
    context.lineTo(52, 512);
    context.lineTo(83, 488);
    context.lineTo(112, 502);
    context.lineTo(144, 494);
    context.lineTo(176, 511);
    context.lineTo(212, 500);
    context.lineTo(248, 520);
    context.lineTo(291, 504);
    context.lineTo(334, 518);
    context.lineTo(381, 497);
    context.lineTo(430, 519);
    context.lineTo(479, 501);
    context.lineTo(528, 518);
    context.lineTo(581, 496);
    context.lineTo(633, 514);
    context.lineTo(684, 503);
    context.lineTo(734, 521);
    context.lineTo(786, 497);
    context.lineTo(837, 516);
    context.lineTo(884, 499);
    context.lineTo(930, 515);
    context.lineTo(960, 501);
    context.lineTo(960, CANVAS_HEIGHT);
    context.lineTo(0, CANVAS_HEIGHT);
    context.closePath();
    context.fill();

    if (!calm) {
      this.drawLavaFissure(context, [
        [18, 531], [36, 525], [47, 530], [59, 518], [78, 522], [102, 505],
      ]);
      this.drawLavaFissure(context, [
        [858, 524], [875, 516], [888, 521], [901, 508], [919, 512], [941, 499],
      ]);
    }
    this.drawCrystalCluster(context, 34, 526, 0.75, calm ? 0.24 : 0.45);
    this.drawCrystalCluster(context, 894, 526, 0.68, calm ? 0.24 : 0.45);
    context.restore();
  }

  drawLavaFissure(context, points) {
    context.save();
    context.strokeStyle = "rgba(255, 104, 49, 0.48)";
    context.shadowColor = "#ff5935";
    context.shadowBlur = 7;
    context.lineWidth = 1.2;
    context.lineJoin = "round";
    context.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    });
    context.stroke();
    context.restore();
  }

  drawCrystalCluster(context, x, baseline, scale, opacity = 0.45) {
    context.save();
    context.globalAlpha = opacity;
    context.shadowColor = COLORS.crystal;
    context.shadowBlur = 11;
    for (const crystal of [
      { offset: 0, width: 8, height: 25 },
      { offset: 7, width: 7, height: 17 },
      { offset: -7, width: 6, height: 14 },
    ]) {
      const left = x + crystal.offset * scale;
      const width = crystal.width * scale;
      const height = crystal.height * scale;
      const glass = context.createLinearGradient(left, baseline - height, left + width, baseline);
      glass.addColorStop(0, "#b8fbf2");
      glass.addColorStop(0.3, COLORS.crystal);
      glass.addColorStop(1, "#244e55");
      context.fillStyle = glass;
      context.beginPath();
      context.moveTo(left + width / 2, baseline - height);
      context.lineTo(left + width, baseline - height * 0.62);
      context.lineTo(left + width * 0.72, baseline);
      context.lineTo(left + width * 0.18, baseline);
      context.lineTo(left, baseline - height * 0.62);
      context.closePath();
      context.fill();
    }
    context.restore();
  }

  drawAtmosphere(context, elapsedTime, environment = "standard") {
    const calm = environment === "calm";
    const depths = environment === "depths";
    const drift = Math.sin(elapsedTime * 0.00012) * 18;
    context.save();
    context.globalAlpha = calm ? 0.16 : depths ? 0.22 : 0.28;

    const lowFog = context.createRadialGradient(477 + drift, 510, 5, 477 + drift, 510, 270);
    lowFog.addColorStop(
      0,
      calm
        ? "rgba(112, 145, 145, 0.13)"
        : depths
          ? "rgba(87, 54, 84, 0.22)"
          : "rgba(142, 71, 54, 0.23)",
    );
    lowFog.addColorStop(0.55, depths ? "rgba(53, 58, 80, 0.12)" : "rgba(89, 87, 100, 0.1)");
    lowFog.addColorStop(1, depths ? "rgba(10, 10, 17, 0)" : "rgba(20, 25, 30, 0)");
    context.fillStyle = lowFog;
    context.fillRect(0, 474, CANVAS_WIDTH, CANVAS_HEIGHT - 474);

    const sideFog = context.createRadialGradient(55, 277 - drift * 0.35, 3, 55, 277 - drift * 0.35, 115);
    sideFog.addColorStop(0, depths ? "rgba(90, 119, 152, 0.1)" : "rgba(104, 130, 137, 0.13)");
    sideFog.addColorStop(1, depths ? "rgba(11, 12, 19, 0)" : "rgba(18, 22, 27, 0)");
    context.fillStyle = sideFog;
    context.fillRect(0, 66, 118, 408);
    const rightFog = context.createRadialGradient(
      CANVAS_WIDTH - 55,
      277 - drift * 0.35,
      3,
      CANVAS_WIDTH - 55,
      277 - drift * 0.35,
      115,
    );
    rightFog.addColorStop(0, depths ? "rgba(90, 119, 152, 0.1)" : "rgba(104, 130, 137, 0.13)");
    rightFog.addColorStop(1, depths ? "rgba(11, 12, 19, 0)" : "rgba(18, 22, 27, 0)");
    context.fillStyle = rightFog;
    context.fillRect(CANVAS_WIDTH - 118, 66, 118, 408);

    context.globalAlpha = 1;
    context.fillStyle = "#d6c9b8";
    const particles = calm ? this.calmAshParticles : this.ashParticles;
    for (const ash of particles) {
      const horizontal = (
        ash.x - ash.minX
        + ash.width
        + Math.sin(elapsedTime * 0.00015 + ash.phase) * ash.drift
      ) % ash.width;
      const vertical = (
        (ash.y - ash.minY - elapsedTime * 0.001 * ash.speed) % ash.height
        + ash.height
      ) % ash.height;
      const particleOpacity = 0.08 + (Math.sin(elapsedTime * 0.001 + ash.phase) + 1) * 0.025;
      context.globalAlpha = calm ? particleOpacity * 0.45 : particleOpacity;
      context.beginPath();
      context.ellipse(
        ash.minX + horizontal,
        ash.minY + vertical,
        ash.radius * 1.5,
        ash.radius * 0.65,
        -0.3,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
    context.restore();
  }

  drawAbacus(context, elapsedTime, counts, options) {
    const frame = ABACUS_LAYOUT.frame;
    const calm = options.environment === "calm";
    const glow = calm
      ? 0.055 + Math.sin(elapsedTime / 2400) * 0.01
      : 0.12 + Math.sin(elapsedTime / 1800) * 0.025;

    context.save();
    context.shadowColor = calm ? `rgba(120, 190, 193, ${glow})` : `rgba(255, 108, 57, ${glow})`;
    context.shadowBlur = 34;
    context.fillStyle = COLORS.frame;
    this.roundRect(context, frame.x, frame.y, frame.width, frame.height, 15);
    context.fill();
    context.restore();

    const frameEdge = context.createLinearGradient(frame.x, frame.y, frame.x + frame.width, frame.y + frame.height);
    frameEdge.addColorStop(0, calm ? "rgba(165, 195, 188, 0.3)" : "rgba(255, 149, 83, 0.48)");
    frameEdge.addColorStop(0.48, COLORS.frameEdge);
    frameEdge.addColorStop(1, "rgba(109, 200, 210, 0.34)");
    context.strokeStyle = frameEdge;
    context.lineWidth = 2;
    this.roundRect(context, frame.x, frame.y, frame.width, frame.height, 15);
    context.stroke();

    const inner = ABACUS_LAYOUT.inner;
    context.fillStyle = "#0d1013";
    this.roundRect(context, inner.x, inner.y, inner.width, inner.height, 8);
    context.fill();

    this.drawTargetIndicator(
      context,
      inner,
      options.target,
      options.total || 0,
      options.isComplete === true,
    );
    this.drawRail(context, inner.x + 12, ABACUS_LAYOUT.upperRailY, inner.width - 24);
    this.drawRail(context, inner.x + 12, ABACUS_LAYOUT.lowerRailY, inner.width - 24);
    this.drawBeads(
      context,
      elapsedTime,
      inner,
      counts,
      options.selectedColumn,
      options.selectedBeadId,
      options.assembly,
      options.highlightedBeadId,
    );
    this.drawColumnIndicators(
      context,
      options.assembly,
      options.columnTargets,
      options.columnSums,
      options.columnValidation,
    );
  }

  drawTargetIndicator(context, inner, target, total, isComplete) {
    if (!Number.isInteger(target)) {
      return;
    }

    const centerX = inner.x + inner.width / 2;
    const plate = { x: centerX - 76, y: 99, width: 152, height: 41 };
    context.save();
    context.fillStyle = "rgba(5, 8, 11, 0.88)";
    this.roundRect(context, plate.x, plate.y, plate.width, plate.height, 5);
    context.fill();
    context.strokeStyle = "rgba(243, 189, 105, 0.28)";
    context.lineWidth = 1;
    this.roundRect(context, plate.x, plate.y, plate.width, plate.height, 5);
    context.stroke();

    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "7px monospace";
    context.fillStyle = "rgba(224, 214, 194, 0.76)";
    context.fillText("TARGET SUM", centerX, 109);
    context.font = "bold 11px monospace";
    context.fillStyle = isComplete ? COLORS.crystal : COLORS.railHighlight;
    context.fillText(String(target).padStart(2, "0"), centerX, 120);

    const meter = { x: centerX - 52, y: 132, width: 104, height: 2 };
    context.fillStyle = "rgba(226, 222, 214, 0.16)";
    this.roundRect(context, meter.x, meter.y, meter.width, meter.height, 1);
    context.fill();
    const progress = Math.min(Math.max(total / Math.max(target, 1), 0), 1);
    const progressColor = isComplete ? COLORS.crystal : COLORS.bead;
    context.fillStyle = progressColor;
    context.shadowColor = progressColor;
    context.shadowBlur = 5;
    if (progress > 0) {
      this.roundRect(context, meter.x, meter.y, meter.width * progress, meter.height, 1);
      context.fill();
    }
    context.restore();
  }

  drawColumnIndicators(context, assembly, targets, sums, validation) {
    if (
      !assembly
      || !Array.isArray(targets)
      || !Array.isArray(sums)
      || !Array.isArray(validation)
    ) {
      return;
    }

    const columnSpacing = ABACUS_LAYOUT.inner.width / (assembly.columns.length + 1);
    context.save();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "7px monospace";
    for (const column of assembly.columns) {
      const state = validation[column.index];
      const color = state === "correct" || state === "secured"
        ? COLORS.crystal
        : state === "incorrect"
          ? COLORS.bead
          : state === "locked"
            ? "rgba(224, 214, 194, 0.34)"
            : "rgba(224, 214, 194, 0.62)";
      context.fillStyle = "rgba(5, 8, 11, 0.78)";
      this.roundRect(context, column.x - columnSpacing * 0.31, 451, columnSpacing * 0.62, 13, 3);
      context.fill();
      context.fillStyle = color;
      context.fillText(
        `Σ ${sums[column.index]}/${targets[column.index]}`,
        column.x,
        457.5,
      );
    }
    context.restore();
  }

  drawRail(context, x, y, width) {
    const rail = context.createLinearGradient(0, y - 3, 0, y + 4);
    rail.addColorStop(0, "#ffd28c");
    rail.addColorStop(0.45, COLORS.rail);
    rail.addColorStop(1, "#43221c");
    context.fillStyle = rail;
    this.roundRect(context, x, y - 3, width, 7, 3.5);
    context.fill();

    context.save();
    context.shadowColor = "rgba(255, 111, 58, 0.45)";
    context.shadowBlur = 9;
    context.fillStyle = "rgba(255, 164, 87, 0.7)";
    for (const capX of [x + 5, x + width - 5]) {
      context.beginPath();
      context.arc(capX, y, 2, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  drawBeads(context, elapsedTime, inner, counts, selectedColumn, selectedBeadId, assembly, highlightedBeadId) {
    const columnCount = assembly ? assembly.columns.length : COLUMN_COUNT;
    const beadsPerColumn = assembly ? assembly.beadsPerColumn : BEADS_PER_COLUMN;
    const columnSpacing = inner.width / (columnCount + 1);
    const beadRadius = assembly ? assembly.beadRadius : ABACUS_LAYOUT.beadRadius;
    const upperStart = ABACUS_LAYOUT.upperRailY + beadRadius + 2;
    const rowSpacing = assembly ? assembly.beadSpacing : ABACUS_LAYOUT.beadSpacing;
    const activeOffset = assembly ? assembly.activeOffset : ABACUS_LAYOUT.activeOffset;
    const beadsByColumn = Array.from({ length: columnCount }, () => []);
    if (assembly) {
      for (const bead of assembly.beads) {
        beadsByColumn[bead.columnIndex].push(bead);
      }
    }

    for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
      const column = assembly
        ? assembly.columns[columnIndex]
        : { x: inner.x + columnSpacing * (columnIndex + 1) };
      const x = column.x;
      const sway = assembly ? 0 : Math.sin(elapsedTime / 2400 + columnIndex * 0.7) * 1.5;
      const beads = assembly
        ? beadsByColumn[columnIndex]
        : Array.from({ length: beadsPerColumn }, (_, index) => {
          const active = index >= beadsPerColumn - (counts[columnIndex] || 0);
          return {
            value: 1,
            active,
            position: {
              x,
              y: upperStart + index * rowSpacing + (active ? activeOffset : 0) + sway,
            },
          };
        });

      if (columnIndex === selectedColumn) {
        context.save();
        context.strokeStyle = "rgba(120, 229, 238, 0.25)";
        context.shadowColor = COLORS.crystal;
        context.shadowBlur = 12;
        this.roundRect(
          context,
          x - columnSpacing * 0.34,
          ABACUS_LAYOUT.upperRailY + 8,
          columnSpacing * 0.68,
          ABACUS_LAYOUT.lowerRailY - ABACUS_LAYOUT.upperRailY - 16,
          8,
        );
        context.stroke();
        context.restore();
      }

      const rod = context.createLinearGradient(x - 2, 0, x + 2, 0);
      rod.addColorStop(0, COLORS.crystalShadow);
      rod.addColorStop(0.5, COLORS.crystal);
      rod.addColorStop(1, COLORS.crystalShadow);
      context.fillStyle = rod;
      context.fillRect(
        x - 2,
        ABACUS_LAYOUT.rodTop,
        4,
        ABACUS_LAYOUT.rodBottom - ABACUS_LAYOUT.rodTop,
      );

      context.save();
      context.globalAlpha = 0.28;
      context.shadowColor = COLORS.crystal;
      context.shadowBlur = 7;
      context.fillStyle = COLORS.crystal;
      context.beginPath();
      context.arc(x, ABACUS_LAYOUT.rodTop, 2.5, 0, Math.PI * 2);
      context.fill();
      context.restore();

      for (const bead of beads) {
        this.drawBead(
          context,
          bead.position.x,
          bead.position.y,
          beadRadius,
          bead.dragging ? bead.previewActive : bead.active,
          bead.value,
          bead.id === selectedBeadId,
          bead.id === highlightedBeadId,
          elapsedTime,
        );
      }
    }
  }

  drawBead(context, x, y, radius, active, value, selected = false, highlighted = false, elapsedTime = 0) {
    const baseColor = active ? COLORS.bead : COLORS.inactiveBead;
    const shadowColor = active ? COLORS.beadShadow : COLORS.inactiveBeadShadow;
    if (highlighted) {
      const pulse = 0.55 + (Math.sin(elapsedTime / 240) + 1) * 0.2;
      context.save();
      context.beginPath();
      context.arc(x, y, radius + 7 + pulse * 2, 0, Math.PI * 2);
      context.strokeStyle = `rgba(243, 189, 105, ${pulse})`;
      context.lineWidth = 2;
      context.shadowColor = COLORS.railHighlight;
      context.shadowBlur = 10 + pulse * 8;
      context.stroke();
      context.restore();
    }
    const bead = context.createRadialGradient(
      x - radius * 0.35,
      y - radius * 0.4,
      radius * 0.12,
      x,
      y,
      radius * 1.1,
    );
    bead.addColorStop(0, active ? "#fff0c8" : "#b2c2c2");
    bead.addColorStop(0.38, baseColor);
    bead.addColorStop(1, shadowColor);

    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = bead;
    context.fill();
    context.strokeStyle = active ? "rgba(255, 222, 169, 0.42)" : "rgba(160, 194, 198, 0.18)";
    context.lineWidth = 1;
    context.stroke();

    if (selected) {
      context.save();
      context.beginPath();
      context.arc(x, y, radius + 4, 0, Math.PI * 2);
      context.strokeStyle = "rgba(120, 229, 238, 0.92)";
      context.lineWidth = 1.5;
      context.shadowColor = COLORS.crystal;
      context.shadowBlur = 9;
      context.stroke();
      context.restore();
    }

    if (active) {
      context.beginPath();
      context.arc(x - radius * 0.34, y - radius * 0.38, radius * 0.16, 0, Math.PI * 2);
      context.fillStyle = "rgba(255, 249, 232, 0.52)";
      context.fill();
    }

    context.fillStyle = active ? "rgba(31, 20, 15, 0.72)" : "rgba(223, 236, 235, 0.58)";
    context.font = "bold 8px monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(value), x, y + 1);
  }

  drawCompletionBurst(context, elapsedTime) {
    if (!Number.isFinite(elapsedTime) || elapsedTime < 0 || elapsedTime >= 1800) {
      return;
    }

    const progress = elapsedTime / 1800;
    const fade = 1 - progress;
    const centerX = CANVAS_WIDTH / 2;
    const centerY = CANVAS_HEIGHT / 2;
    context.save();
    context.globalAlpha = fade * 0.7;
    context.beginPath();
    context.arc(centerX, centerY, 26 + progress * 225, 0, Math.PI * 2);
    context.strokeStyle = "#78e5ee";
    context.lineWidth = 1.5 + fade;
    context.shadowColor = "#78e5ee";
    context.shadowBlur = 18 * fade;
    context.stroke();

    for (let index = 0; index < 18; index += 1) {
      const angle = index * 2.399963229728653;
      const distance = 18 + progress * (105 + (index % 4) * 24);
      const x = centerX + Math.cos(angle) * distance;
      const y = centerY + Math.sin(angle) * distance * 0.58;
      const radius = 1.2 + ((index % 3) * 0.45) * fade;
      context.globalAlpha = fade * (0.5 + (index % 3) * 0.12);
      context.fillStyle = index % 2 === 0 ? "#f3bd69" : "#b7f5f2";
      context.shadowColor = context.fillStyle;
      context.shadowBlur = 10 * fade;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  roundRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  }
}
