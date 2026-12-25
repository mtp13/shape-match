const POINTS = 192;
const TAU = Math.PI * 2;

function regular(sides, radius, rotation = Math.PI / 2) {
  return Array.from({ length: sides }, (_, i) => {
    const a = rotation + (i / sides) * TAU;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  });
}

function roundCorners(corners, radius, steps = 16) {
  const points = [];
  corners.forEach(([x, y], i) => {
    const [px, py] = corners[(i + corners.length - 1) % corners.length];
    const [nx, ny] = corners[(i + 1) % corners.length];
    const inLength = Math.hypot(x - px, y - py);
    const outLength = Math.hypot(nx - x, ny - y);
    const ax = (x - px) / inLength;
    const ay = (y - py) / inLength;
    const bx = (nx - x) / outLength;
    const by = (ny - y) / outLength;
    const cross = ax * by - ay * bx;
    const turn = Math.atan2(cross, ax * bx + ay * by);
    const reach = radius * Math.tan(Math.abs(turn) / 2);
    const side = Math.sign(turn);
    const cx = x - ax * reach - ay * radius * side;
    const cy = y - ay * reach + ax * radius * side;
    const start = Math.atan2(y - ay * reach - cy, x - ax * reach - cx);
    for (let k = 0; k <= steps; k++) {
      const a = start + (turn * k) / steps;
      points.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
    }
  });
  return points;
}

function resample(path, count) {
  const lengths = [0];
  path.forEach(([x, y], i) => {
    const [nx, ny] = path[(i + 1) % path.length];
    lengths.push(lengths[i] + Math.hypot(nx - x, ny - y));
  });
  const total = lengths[path.length];
  let segment = 0;
  return Array.from({ length: count }, (_, i) => {
    const distance = (i / count) * total;
    while (lengths[segment + 1] < distance) segment++;
    const [x, y] = path[segment];
    const [nx, ny] = path[(segment + 1) % path.length];
    const span = lengths[segment + 1] - lengths[segment];
    const t = span ? (distance - lengths[segment]) / span : 0;
    return [x + (nx - x) * t, y + (ny - y) * t];
  });
}

function smooth(points, sigma) {
  const reach = Math.ceil(sigma * 3);
  const count = points.length;
  return points.map((_, i) => {
    let x = 0;
    let y = 0;
    let sum = 0;
    for (let k = -reach; k <= reach; k++) {
      const weight = Math.exp((-k * k) / (2 * sigma * sigma));
      const [px, py] = points[(i + k + count) % count];
      x += px * weight;
      y += py * weight;
      sum += weight;
    }
    return [x / sum, y / sum];
  });
}

function ellipse(rx, ry) {
  return Array.from({ length: POINTS * 2 }, (_, i) => {
    const a = (i / (POINTS * 2)) * TAU;
    return [Math.cos(a) * rx, Math.sin(a) * ry];
  });
}

function heart() {
  const half = Array.from({ length: 200 }, (_, i) => {
    const t = i / 200;
    const u = 1 - t;
    const mix = (a, b, c, d) =>
      u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
    return [mix(0, 1.48, 0.8, 0), mix(-1.02, -0.05, 1.18, 0.5)];
  });
  const mirrored = half
    .slice(1)
    .map(([x, y]) => [-x, y])
    .reverse();
  return smooth(resample([...half, [0, 0.5], ...mirrored], POINTS), 2.6);
}

function star() {
  return Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i / 10) * TAU;
    const radius = i % 2 ? 0.55 : 1.29;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  });
}

const PATHS = {
  circle: () => ellipse(1, 1),
  square: () => roundCorners(regular(4, 0.86 * Math.SQRT2, Math.PI / 4), 0.16),
  triangle: () =>
    roundCorners(
      regular(3, 1.27).map(([x, y]) => [x, y - 0.17]),
      0.16,
    ),
  star: () => roundCorners(star(), 0.11),
  heart,
  diamond: () =>
    roundCorners(
      [
        [0, 1.14],
        [-0.78, 0],
        [0, -1.14],
        [0.78, 0],
      ],
      0.13,
    ),
  hexagon: () => roundCorners(regular(6, 1.04, 0), 0.13),
  oval: () => ellipse(1.08, 0.68),
};

export const SHAPE_NAMES = Object.keys(PATHS);

function withNormals(points) {
  const count = points.length;
  return points.map(([x, y], i) => {
    const [ax, ay] = points[(i + count - 1) % count];
    const [bx, by] = points[(i + 1) % count];
    const length = Math.hypot(bx - ax, by - ay);
    return { x, y, nx: (by - ay) / length, ny: (ax - bx) / length };
  });
}

const cache = {};

export function shapeOutline(name) {
  cache[name] ??= withNormals(resample(PATHS[name](), POINTS));
  return cache[name];
}

export function rectOutline(width, height, radius) {
  const corners = [
    [width / 2, height / 2],
    [-width / 2, height / 2],
    [-width / 2, -height / 2],
    [width / 2, -height / 2],
  ];
  return withNormals(roundCorners(corners, radius, 9));
}

export function offsetOutline(outline, distance) {
  return outline.map(({ x, y, nx, ny }) => [
    x + nx * distance,
    y + ny * distance,
  ]);
}

export function signedDistance(outline, x, y) {
  let nearest = Infinity;
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i];
    const b = outline[j];
    nearest = Math.min(nearest, Math.hypot(a.x - x, a.y - y));
    if (
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside ? -nearest : nearest;
}
