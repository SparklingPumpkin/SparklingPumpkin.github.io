import { createGlobeMap } from "./globe-map.js?v=1";

const TAU = 2 * Math.PI;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createGlobeSurface() {
  const map = createGlobeMap();
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  let image;
  let coordinates;
  let points;
  let longitude;
  let latitude;
  let ocean;
  let light;
  let size;
  let lastPitch;

  function resize(diameter) {
    size = Math.max(2, Math.round(diameter * 1.11));
    canvas.width = canvas.height = size;
    image = context.createImageData(size, size);
    const radius = diameter / 2;
    const xyz = [];
    const indices = [];
    const sea = [];
    const illumination = [];

    for (let row = 0; row < size; row++) {
      const y = (size / 2 - (row + .5)) / radius;
      for (let column = 0; column < size; column++) {
        const x = (column + .5 - size / 2) / radius;
        const r = Math.hypot(x, y);
        const offset = 4 * (row * size + column);
        if (r > 1) {
          const rimLight = clamp((-.78 * x + .47 * y) * .85 + .31, 0, 1);
          const distance = r - 1;
          const halo = .08 * Math.exp(-distance / .022) + .68 * Math.exp(-distance / .004);
          image.data[offset] = 94;
          image.data[offset + 1] = 206;
          image.data[offset + 2] = 205;
          image.data[offset + 3] = 255 * halo * rimLight;
          continue;
        }

        const z = Math.sqrt(Math.max(0, 1 - r * r));
        const incidence = -.78 * x + .47 * y + .38 * z;
        const daylight = clamp((incidence + .13) / 1.04, 0, 1);
        const limb = Math.pow(1 - z, 5) * clamp((incidence + .11) * 1.28, 0, 1);
        const reflection = Math.pow(Math.max(0, -.32 * x + .18 * y + .93 * z), 13);
        xyz.push(x, y, z);
        indices.push(offset);
        illumination.push(daylight);
        sea.push(9 + 19 * daylight + 11 * limb,
          14 + 36 * daylight + 45 * limb + 3 * reflection,
          26 + 48 * daylight + 45 * limb + 6 * reflection);
        image.data[offset + 3] = 255 * clamp((1 - r) * radius * 1.6 + .35, 0, 1);
      }
    }

    coordinates = new Float32Array(xyz);
    points = new Uint32Array(indices);
    ocean = new Float32Array(sea);
    light = new Float32Array(illumination);
    longitude = new Float32Array(points.length);
    latitude = new Uint32Array(points.length);
    lastPitch = undefined;
  }

  function tilt(pitch) {
    const cos = Math.cos(pitch);
    const sin = Math.sin(pitch);
    for (let index = 0; index < points.length; index++) {
      const x = coordinates[3 * index];
      const y = coordinates[3 * index + 1];
      const z = coordinates[3 * index + 2];
      const phi = Math.asin(clamp(y * cos + z * sin, -1, 1));
      const lambda = Math.atan2(x, z * cos - y * sin);
      latitude[index] = clamp(Math.round((.5 - phi / Math.PI) * map.height), 0, map.height - 1) * map.width;
      longitude[index] = (lambda / TAU + .5) * map.width;
    }
    lastPitch = pitch;
  }

  function paint(target, x, y, radius, yaw, pitch) {
    if (pitch !== lastPitch) tilt(pitch);
    const rotation = (yaw / TAU + 1) * map.width;
    const { pixels, width } = map;
    const data = image.data;
    for (let index = 0; index < points.length; index++) {
      const sample = (latitude[index] + ((longitude[index] + rotation) & (width - 1))) * 4;
      const land = pixels[sample] / 255;
      const dots = pixels[sample + 1] / 255;
      const coast = pixels[sample + 2] / 255;
      const day = light[index];
      const shore = coast * (11 + 31 * day);
      const texture = dots * (8 + 42 * day);
      const output = points[index];
      const background = index * 3;
      data[output] = ocean[background] + land * (11 + 27 * day) + shore + texture;
      data[output + 1] = ocean[background + 1] + land * (15 + 31 * day) + shore * 1.35 + texture * 1.48;
      data[output + 2] = ocean[background + 2] + land * (18 + 11 * day) + shore * 1.36 + texture * 1.49;
    }
    context.putImageData(image, 0, 0);
    const diameter = radius * 2 * 1.11;
    target.drawImage(canvas, x - diameter / 2, y - diameter / 2, diameter, diameter);
  }

  return { resize, paint };
}
