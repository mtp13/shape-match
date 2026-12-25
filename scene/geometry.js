import * as THREE from "../vendor/three.module.min.js";
import { offsetOutline } from "./shapes.js";

const WOOD_SPAN = 8;

export function arc(from, to, steps = 4) {
  return Array.from({ length: steps }, (_, i) => {
    const a = ((i + 1) / steps) * (Math.PI / 2);
    const s = Math.sin(a);
    const c = 1 - Math.cos(a);
    const flatFirst = from.flatFirst;
    return {
      offset: from.offset + (to.offset - from.offset) * (flatFirst ? s : c),
      z: from.z + (to.z - from.z) * (flatFirst ? c : s),
    };
  });
}

export function loft(
  outline,
  rings,
  { cap = 0, crown = 0, base = false } = {},
) {
  const count = outline.length;
  const position = [];
  const uv = [];
  const color = [];
  const index = [];
  const add = (x, y, z, shade) => {
    const drop = crown * (x * x + y * y);
    position.push(x, y, z - drop);
    uv.push((x + z * 0.4) / WOOD_SPAN + 0.5, (y + z) / WOOD_SPAN + 0.5);
    color.push(shade, shade, shade);
  };
  for (const { offset, z, shade = 1 } of rings) {
    for (const [x, y] of offsetOutline(outline, offset)) add(x, y, z, shade);
  }
  let levels = rings.length;
  const last = rings.at(-1);
  if (cap) {
    const edge = offsetOutline(outline, last.offset);
    for (let k = 1; k < cap; k++) {
      const scale = 1 - k / cap;
      const shade = last.shadeInner ?? last.shade ?? 1;
      for (const [x, y] of edge) add(x * scale, y * scale, last.z, shade);
      levels++;
    }
  }
  for (let k = 0; k < levels - 1; k++) {
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      const a = k * count + i;
      const b = k * count + next;
      index.push(a, b, b + count, a, b + count, a + count);
    }
  }
  if (cap) {
    add(0, 0, last.z, last.shadeInner ?? last.shade ?? 1);
    const center = levels * count;
    const ring = (levels - 1) * count;
    for (let i = 0; i < count; i++) {
      index.push(ring + i, ring + ((i + 1) % count), center);
    }
  }
  if (base) {
    const start = position.length / 3;
    const { offset, z } = rings[0];
    for (const [x, y] of offsetOutline(outline, offset)) add(x, y, z, 1);
    add(0, 0, z, 1);
    for (let i = 0; i < count; i++) {
      index.push(start + ((i + 1) % count), start + i, start + count);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(position, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function solid(outline, height, bevel, crown = 0) {
  const foot = bevel * 0.5;
  return loft(
    outline,
    [
      { offset: -foot, z: 0 },
      ...arc({ offset: -foot, z: 0, flatFirst: true }, { offset: 0, z: foot }),
      { offset: 0, z: height * 0.5 },
      { offset: 0, z: height - bevel },
      ...arc(
        { offset: 0, z: height - bevel },
        { offset: -bevel, z: height },
        6,
      ),
    ],
    { cap: 5, crown, base: true },
  );
}

export function sheetWithHoles(outer, holes, z) {
  const toPath = (points, Type) =>
    new Type(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const shape = toPath(outer, THREE.Shape);
  shape.holes = holes.map((hole) => toPath(hole, THREE.Path));
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.translate(0, 0, z);
  const positions = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < positions.count; i++) {
    uv.setXY(
      i,
      (positions.getX(i) + z * 0.4) / WOOD_SPAN + 0.5,
      (positions.getY(i) + z) / WOOD_SPAN + 0.5,
    );
  }
  return geometry;
}
