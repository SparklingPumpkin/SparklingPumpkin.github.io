import { createGlobePoints } from "./globe-points.js?v=1";

const TAU = Math.PI * 2;
const shades = 12;
const colors = ["#58e9fa", "#9a8ee7", "#d1faff"];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function disc(context, x, y, radius) {
  context.beginPath();
  context.arc(x, y, radius, 0, TAU);
}

function paintBody(context, x, y, radius) {
  const air = context.createRadialGradient(x, y, radius * .86, x, y, radius * 1.24);
  air.addColorStop(0, "#426bff00");
  air.addColorStop(.36, "#486aff58");
  air.addColorStop(.51, "#4560e326");
  air.addColorStop(1, "#5a46ae00");
  context.fillStyle = air;
  disc(context, x, y, radius * 1.24);
  context.fill();

  const ocean = context.createRadialGradient(x - radius * .43, y - radius * .43, 0,
    x - radius * .18, y - radius * .17, radius * 1.12);
  ocean.addColorStop(0, "#193650");
  ocean.addColorStop(.58, "#121b32");
  ocean.addColorStop(1, "#0a0b1b");
  context.fillStyle = ocean;
  disc(context, x, y, radius);
  context.fill();

  const rim = context.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
  rim.addColorStop(0, "#87f0fa");
  rim.addColorStop(.47, "#5479ca");
  rim.addColorStop(1, "#6450a7");
  context.strokeStyle = rim;
  context.lineWidth = radius < 150 ? .85 : 1.12;
  context.stroke();

  context.beginPath();
  context.arc(x, y, radius + .3, -2.95, -1.48);
  context.strokeStyle = "#8cebf6";
  context.globalAlpha = .59;
  context.lineWidth = radius < 150 ? 1 : 1.55;
  context.stroke();
  context.globalAlpha = 1;
}

export function createGlobeSurface() {
  const points = createGlobePoints(matchMedia("(max-width: 700px)").matches ? 5550 : 9650);
  const bins = Array.from({ length: colors.length * shades }, () => []);

  function paint(context, x, y, radius, yaw, pitch) {
    paintBody(context, x, y, radius);

    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    const particleScale = clamp(radius / 240, .62, 1);
    for (const [px, py, pz, color, strength, grain] of points) {
      const east = px * cosYaw - pz * sinYaw;
      const axis = pz * cosYaw + px * sinYaw;
      const north = py * cosPitch - axis * sinPitch;
      const depth = py * sinPitch + axis * cosPitch;
      if (depth < 0) continue;

      const light = clamp(-.69 * east + .45 * north + .54 * depth + .16, 0, 1);
      const shade = Math.round(clamp(strength * (.36 + .70 * light), 0, 1) * (shades - 1));
      const size = particleScale * (.62 + grain * .42 + shade * .072);
      bins[color * shades + shade].push(x + east * radius, y - north * radius, size);
    }

    for (let color = 0; color < colors.length; color++) {
      context.fillStyle = colors[color];
      for (let shade = 0; shade < shades; shade++) {
        const bin = bins[color * shades + shade];
        if (!bin.length) continue;
        if (color !== 1 && shade >= 7) {
          context.globalAlpha = .055 + (shade - 7) * .014;
          context.beginPath();
          for (let index = 0; index < bin.length; index += 3) {
            const size = bin[index + 2] * 1.85;
            context.rect(bin[index] - size / 2, bin[index + 1] - size / 2, size, size);
          }
          context.fill();
        }
        context.globalAlpha = .038 + shade * .078;
        context.beginPath();
        for (let index = 0; index < bin.length; index += 3) {
          const size = bin[index + 2];
          context.rect(bin[index] - size / 2, bin[index + 1] - size / 2, size, size);
        }
        context.fill();
        bin.length = 0;
      }
    }
    context.globalAlpha = 1;
  }

  return { paint };
}
