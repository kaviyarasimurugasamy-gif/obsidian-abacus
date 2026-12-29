import { rectsIntersect } from "./collision.js";

const BODY_WIDTH = 24;
const BODY_HEIGHT = 42;
const MOVE_SPEED = 164;
const WORLD_BOUNDS = Object.freeze({
  left: 520,
  right: 920,
  top: 300,
  bottom: 510,
});

export const EXPLORER_OBSTACLES = Object.freeze([
  Object.freeze({ x: 600, y: 440, width: 40, height: 20 }),
  Object.freeze({ x: 738, y: 374, width: 48, height: 17 }),
  Object.freeze({ x: 854, y: 426, width: 36, height: 22 }),
]);

export class Explorer {
  constructor({ x = 800, y = 454 } = {}) {
    this.x = x;
    this.y = y;
    this.velocityX = 0;
    this.velocityY = 0;
    this.facing = "down";
    this.isMoving = false;
    this.isWalking = false;
    this.walkTime = 0;
  }

  update(deltaTime, direction, animate = true) {
    const elapsed = Math.min(Math.max(deltaTime, 0), 0.05);
    const magnitude = Math.hypot(direction.x, direction.y);
    const inputX = magnitude ? direction.x / magnitude : 0;
    const inputY = magnitude ? direction.y / magnitude : 0;

    if (Math.abs(inputX) >= Math.abs(inputY) && inputX !== 0) {
      this.facing = inputX < 0 ? "left" : "right";
    } else if (inputY !== 0) {
      this.facing = inputY < 0 ? "up" : "down";
    }

    const blend = 1 - Math.exp(-(magnitude ? 13 : 17) * elapsed);
    this.velocityX += (inputX * MOVE_SPEED - this.velocityX) * blend;
    this.velocityY += (inputY * MOVE_SPEED - this.velocityY) * blend;
    this.moveAxis("x", this.velocityX * elapsed);
    this.moveAxis("y", this.velocityY * elapsed);

    if (!magnitude && Math.abs(this.velocityX) < 1 && Math.abs(this.velocityY) < 1) {
      this.velocityX = 0;
      this.velocityY = 0;
    }

    const speed = Math.hypot(this.velocityX, this.velocityY);
    this.isMoving = magnitude > 0 || speed > 3;
    this.isWalking = speed > 3;
    if (this.isWalking && animate) {
      this.walkTime += elapsed;
    }
  }

  stop() {
    this.velocityX = 0;
    this.velocityY = 0;
    this.isMoving = false;
    this.isWalking = false;
  }

  render(context, elapsedTime, animate = true) {
    const idleSway = animate && !this.isWalking ? Math.sin(elapsedTime * 2.4) * 0.7 : 0;
    const stride = animate && this.isWalking ? Math.sin(this.walkTime * 13) * 3.2 : 0;
    const directionScale = this.facing === "left" ? -1 : 1;

    context.save();
    context.translate(this.x, this.y + idleSway);
    context.scale(directionScale, 1);

    context.fillStyle = "rgba(5, 6, 8, 0.55)";
    context.beginPath();
    context.ellipse(0, -1, 16, 5, 0, 0, Math.PI * 2);
    context.fill();

    this.drawLanternGlow(context, elapsedTime, animate);
    this.drawBoots(context, stride);
    this.drawCloak(context, animate);
    this.drawHood(context, elapsedTime, animate);
    this.drawLantern(context, elapsedTime, animate);

    context.restore();
  }

  getCollisionBounds(x = this.x, y = this.y) {
    return {
      x: x - BODY_WIDTH / 2,
      y: y - BODY_HEIGHT,
      width: BODY_WIDTH,
      height: BODY_HEIGHT,
    };
  }

  moveAxis(axis, distance) {
    if (!distance) {
      return;
    }

    const steps = Math.max(1, Math.ceil(Math.abs(distance) / 4));
    const increment = distance / steps;
    for (let step = 0; step < steps; step += 1) {
      const nextX = axis === "x" ? this.x + increment : this.x;
      const nextY = axis === "y" ? this.y + increment : this.y;
      const bounds = this.getCollisionBounds(nextX, nextY);
      if (
        bounds.x < WORLD_BOUNDS.left
        || bounds.x + bounds.width > WORLD_BOUNDS.right
        || bounds.y < WORLD_BOUNDS.top
        || bounds.y + bounds.height > WORLD_BOUNDS.bottom
        || EXPLORER_OBSTACLES.some((obstacle) => rectsIntersect(bounds, obstacle))
      ) {
        if (axis === "x") {
          this.velocityX = 0;
        } else {
          this.velocityY = 0;
        }
        break;
      }

      this.x = nextX;
      this.y = nextY;
    }
  }

  drawLanternGlow(context, elapsedTime, animate) {
    const pulse = animate ? 0.8 + (Math.sin(elapsedTime * 3.2) + 1) * 0.12 : 0.9;
    const glow = context.createRadialGradient(13, -22, 1, 13, -22, 29 * pulse);
    glow.addColorStop(0, "rgba(111, 230, 238, 0.36)");
    glow.addColorStop(0.35, "rgba(255, 166, 75, 0.14)");
    glow.addColorStop(1, "rgba(255, 125, 53, 0)");
    context.fillStyle = glow;
    context.fillRect(-18, -52, 62, 58);
  }

  drawBoots(context, stride) {
    context.lineCap = "round";
    context.strokeStyle = "#141419";
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(-5, -12);
    context.lineTo(-6 - stride, -4);
    context.moveTo(5, -12);
    context.lineTo(6 + stride, -4);
    context.stroke();

    context.fillStyle = "#9c5432";
    for (const x of [-6 - stride, 6 + stride]) {
      context.beginPath();
      context.ellipse(x, -3, 5, 2.6, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  drawCloak(context, animate) {
    const hemShift = animate && this.isWalking ? Math.sin(this.walkTime * 8) * 1.4 : 0;
    const cloak = context.createLinearGradient(-12, -32, 12, -5);
    cloak.addColorStop(0, "#394146");
    cloak.addColorStop(0.55, "#202329");
    cloak.addColorStop(1, "#111317");
    context.fillStyle = cloak;
    context.strokeStyle = "rgba(220, 147, 80, 0.58)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(-8, -31);
    context.quadraticCurveTo(0, -35, 8, -31);
    context.lineTo(10 + hemShift, -13);
    context.lineTo(13 + hemShift, -4);
    context.quadraticCurveTo(0, -1, -13 + hemShift, -4);
    context.lineTo(-9, -15);
    context.closePath();
    context.fill();
    context.stroke();

    if (this.facing === "up") {
      context.fillStyle = "#503225";
      context.fillRect(-7, -27, 14, 11);
      context.strokeStyle = "rgba(120, 229, 238, 0.5)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(-4, -23);
      context.lineTo(4, -23);
      context.stroke();
    } else {
      const scarf = context.createLinearGradient(-6, -29, 8, -24);
      scarf.addColorStop(0, "#a94e31");
      scarf.addColorStop(1, "#e29c50");
      context.fillStyle = scarf;
      context.beginPath();
      context.moveTo(-7, -29);
      context.lineTo(7, -29);
      context.lineTo(6, -25);
      context.lineTo(-6, -25);
      context.closePath();
      context.fill();
    }

    context.fillStyle = "rgba(232, 169, 79, 0.8)";
    context.beginPath();
    context.arc(0, -21, 1.5, 0, Math.PI * 2);
    context.fill();
  }

  drawHood(context, elapsedTime, animate) {
    const breath = animate && !this.isWalking ? Math.sin(elapsedTime * 2.4) * 0.45 : 0;
    context.fillStyle = "#17191e";
    context.strokeStyle = "rgba(217, 153, 85, 0.62)";
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(0, -36 + breath, 9.5, 10.5, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    context.fillStyle = this.facing === "up" ? "#101317" : "#090c10";
    context.beginPath();
    context.ellipse(0, -35 + breath, 6, 6, 0, 0, Math.PI * 2);
    context.fill();

    if (this.facing !== "up") {
      context.save();
      context.shadowColor = "#78dce7";
      context.shadowBlur = animate ? 7 : 3;
      context.fillStyle = "#8aeaf0";
      context.fillRect(-4, -36 + breath, 8, 1.7);
      context.restore();
    } else {
      context.fillStyle = "#5b3928";
      context.beginPath();
      context.arc(0, -36 + breath, 3, Math.PI, Math.PI * 2);
      context.fill();
    }
  }

  drawLantern(context, elapsedTime, animate) {
    const flicker = animate ? Math.sin(elapsedTime * 9) * 0.8 : 0;
    context.strokeStyle = "#a76b3c";
    context.lineWidth = 1.7;
    context.beginPath();
    context.moveTo(8, -27);
    context.lineTo(13, -21);
    context.stroke();

    context.save();
    context.shadowColor = "#78dce7";
    context.shadowBlur = animate ? 9 + flicker : 4;
    context.fillStyle = "#b2fbf1";
    context.beginPath();
    context.arc(14, -20, 3, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }
}
