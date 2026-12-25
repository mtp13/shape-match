import * as THREE from "../vendor/three.module.min.js";
import { arc, loft, sheetWithHoles, solid } from "./geometry.js";
import {
  offsetOutline,
  rectOutline,
  shapeOutline,
  signedDistance,
} from "./shapes.js";

export const BLOCK_HEIGHT = 0.66;
export const SLOT_DEPTH = 0.3;
export const BOARD_THICKNESS = 0.56;
export const TRAY_FLOOR = -BOARD_THICKNESS + 0.12;

const CLEARANCE = 0.045;
const LIP = 0.035;
const BLOCK_BEVEL = 0.1;
const SHADOW_SPAN = 3.6;

function softShadowTexture(size, distanceAt, reach) {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const d = distanceAt((i + 0.5) / size, (j + 0.5) / size);
      const cover = d < 0 ? 1 : Math.max(0, 1 - d / reach) ** 2.4;
      data[(j * size + i) * 4 + 3] = Math.round(cover * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function softShadow(texture, width, height, opacity) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({
      map: texture,
      color: 0x2a1408,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  mesh.renderOrder = -5;
  return mesh;
}

function boxShadow(width, height, reach, opacity) {
  const w = width + reach * 2;
  const h = height + reach * 2;
  const texture = softShadowTexture(
    128,
    (u, v) => {
      const x = Math.abs(u - 0.5) * w - width / 2 + 0.5;
      const y = Math.abs(v - 0.5) * h - height / 2 + 0.5;
      return (
        Math.hypot(Math.max(x, 0), Math.max(y, 0)) +
        Math.min(Math.max(x, y), 0) -
        0.5
      );
    },
    reach,
  );
  return softShadow(texture, w, h, opacity);
}

const blockGeometry = {};
const blockShadow = {};

function geometryFor(shape) {
  blockGeometry[shape] ??= solid(
    shapeOutline(shape),
    BLOCK_HEIGHT,
    BLOCK_BEVEL,
    0.055,
  );
  return blockGeometry[shape];
}

function shadowFor(shape) {
  blockShadow[shape] ??= softShadowTexture(
    64,
    (u, v) =>
      signedDistance(
        shapeOutline(shape),
        (u - 0.5) * SHADOW_SPAN,
        (v - 0.5) * SHADOW_SPAN,
      ),
    0.6,
  );
  return blockShadow[shape];
}

export function prepareShapes(shapes) {
  for (const shape of shapes) {
    geometryFor(shape);
    shadowFor(shape);
  }
}

export function createMaterials(textures) {
  const { wood } = textures;
  const grain = new THREE.Vector2(0.5, 0.5);
  const paint = (color, extra = {}) =>
    new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.45,
      clearcoat: 1,
      clearcoatRoughness: 0.09,
      specularIntensity: 0.45,
      normalMap: wood.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      ...extra,
    });
  return {
    paint,
    wood: new THREE.MeshPhysicalMaterial({
      map: wood.map,
      normalMap: wood.normalMap,
      normalScale: grain,
      roughness: 0.55,
      clearcoat: 0.35,
      clearcoatRoughness: 0.32,
      vertexColors: true,
    }),
    sheet: new THREE.MeshPhysicalMaterial({
      map: wood.map,
      normalMap: wood.normalMap,
      normalScale: grain,
      roughness: 0.55,
      clearcoat: 0.35,
      clearcoatRoughness: 0.32,
    }),
    liner: new THREE.MeshStandardMaterial({
      color: 0xfff3dc,
      normalMap: wood.normalMap,
      normalScale: grain,
      roughness: 0.7,
      vertexColors: true,
    }),
    slotFloor: new THREE.MeshStandardMaterial({
      map: wood.map,
      normalMap: wood.normalMap,
      normalScale: grain,
      roughness: 0.8,
      color: 0xb98d64,
      vertexColors: true,
    }),
    ink: new THREE.MeshPhysicalMaterial({
      color: 0x2b1710,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    }),
    white: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    }),
  };
}

const eyeGeometry = new THREE.SphereGeometry(1, 18, 10);
const smileGeometry = (() => {
  const points = Array.from({ length: 13 }, (_, i) => {
    const a = Math.PI * (1.17 + (0.66 * i) / 12);
    return new THREE.Vector3(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0);
  });
  const tube = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points),
    16,
    0.042,
    7,
  );
  return { tube, ends: [points[0], points.at(-1)] };
})();

function createFace(materials) {
  const face = new THREE.Group();
  const eyes = [-0.235, 0.235].map((x) => {
    const eye = new THREE.Group();
    const ball = new THREE.Mesh(eyeGeometry, materials.white);
    ball.scale.set(0.135, 0.155, 0.05);
    const pupil = new THREE.Mesh(eyeGeometry, materials.ink);
    pupil.scale.set(0.085, 0.1, 0.05);
    pupil.position.set(-Math.sign(x) * 0.018, -0.01, 0.026);
    const glint = new THREE.Mesh(eyeGeometry, materials.white);
    glint.scale.set(0.028, 0.03, 0.02);
    glint.position.set(-0.03, 0.035, 0.07);
    eye.add(ball, pupil, glint);
    eye.position.set(x, 0.12, 0);
    face.add(eye);
    return eye;
  });
  const smile = new THREE.Mesh(smileGeometry.tube, materials.ink);
  smile.scale.z = 0.6;
  smile.position.y = 0.02;
  face.add(smile);
  for (const end of smileGeometry.ends) {
    const tip = new THREE.Mesh(eyeGeometry, materials.ink);
    tip.scale.set(0.042, 0.042, 0.026);
    tip.position.set(end.x, end.y + 0.02, 0);
    face.add(tip);
  }
  face.position.z = BLOCK_HEIGHT;
  face.visible = false;
  return { face, eyes };
}

function createBlock(piece, materials) {
  const body = new THREE.Group();
  const mesh = new THREE.Mesh(
    geometryFor(piece.shape),
    materials.paint(piece.color),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const { face, eyes } = createFace(materials);
  body.add(mesh, face);
  const shadow = softShadow(
    shadowFor(piece.shape),
    SHADOW_SPAN,
    SHADOW_SPAN,
    0.6,
  );
  shadow.renderOrder = -3;
  return { body, mesh, face, eyes, shadow };
}

function receive(mesh, cast = false) {
  mesh.receiveShadow = true;
  mesh.castShadow = cast;
  return mesh;
}

function createBoard(rect, slots, hint, materials) {
  const group = new THREE.Group();
  const outline = rectOutline(rect.width, rect.height, 0.5);
  const edge = 0.1;
  const holes = slots.map(({ shape, x, y }) =>
    offsetOutline(shapeOutline(shape), CLEARANCE + LIP).map(([px, py]) => [
      px + x - rect.x,
      py + y - rect.y,
    ]),
  );
  const top = receive(
    new THREE.Mesh(
      sheetWithHoles(offsetOutline(outline, -edge), holes, 0),
      materials.sheet,
    ),
  );
  const side = receive(
    new THREE.Mesh(
      loft(outline, [
        { offset: -0.03, z: -BOARD_THICKNESS, shade: 0.6 },
        { offset: 0, z: -BOARD_THICKNESS + 0.03, shade: 0.75 },
        { offset: 0, z: -edge },
        ...arc({ offset: 0, z: -edge }, { offset: -edge, z: 0 }),
      ]),
      materials.wood,
    ),
    true,
  );
  group.add(top, side);

  for (const slot of slots) {
    const shape = shapeOutline(slot.shape);
    const well = new THREE.Group();
    const walls = receive(
      new THREE.Mesh(
        loft(shape, [
          { offset: CLEARANCE + LIP, z: 0 },
          ...arc(
            { offset: CLEARANCE + LIP, z: 0, flatFirst: true },
            { offset: CLEARANCE, z: -LIP },
          ),
          { offset: CLEARANCE, z: -SLOT_DEPTH * 0.6, shade: 0.72 },
          { offset: CLEARANCE, z: -SLOT_DEPTH, shade: 0.45 },
        ]),
        materials.wood,
      ),
    );
    const floorMaterial = hint
      ? materials.slotFloor.clone()
      : materials.slotFloor;
    if (hint) {
      floorMaterial.map = null;
      floorMaterial.color
        .set(slot.color)
        .lerp(new THREE.Color(1, 0.8, 0.5), 0.2);
    }
    const floor = receive(
      new THREE.Mesh(
        loft(
          shape,
          [
            { offset: CLEARANCE, z: -SLOT_DEPTH, shade: 0.5 },
            { offset: -0.05, z: -SLOT_DEPTH, shade: 0.78 },
            { offset: -0.1, z: -SLOT_DEPTH, shade: 0.88, shadeInner: 1 },
          ],
          { cap: 4 },
        ),
        floorMaterial,
      ),
    );
    const band = receive(
      new THREE.Mesh(
        loft(shape, [
          { offset: hint ? 0.23 : 0.17, z: 0.004 },
          { offset: CLEARANCE + LIP + 0.012, z: 0.004 },
        ]),
        hint
          ? materials.paint(slot.color)
          : new THREE.MeshStandardMaterial({
              color: 0x5a3218,
              vertexColors: true,
              normalMap: materials.sheet.normalMap,
              roughness: 0.75,
            }),
      ),
    );
    well.add(walls, floor, band);
    well.position.set(slot.x - rect.x, slot.y - rect.y, 0);
    group.add(well);
  }
  const shadow = boxShadow(rect.width, rect.height, 0.9, 0.62);
  shadow.position.z = -BOARD_THICKNESS + 0.012;
  group.add(shadow);
  group.position.set(rect.x, rect.y, 0);
  return group;
}

function createTray(rect, materials) {
  const group = new THREE.Group();
  const outline = rectOutline(rect.width, rect.height, 0.62);
  const rim = 0.24;
  const top = -0.06;
  const round = 0.1;
  const frame = receive(
    new THREE.Mesh(
      loft(outline, [
        { offset: -0.03, z: -BOARD_THICKNESS, shade: 0.6 },
        { offset: 0, z: -BOARD_THICKNESS + 0.03, shade: 0.75 },
        { offset: 0, z: top - round },
        ...arc({ offset: 0, z: top - round }, { offset: -round, z: top }),
        { offset: -rim + round, z: top },
        ...arc(
          { offset: -rim + round, z: top, flatFirst: true },
          { offset: -rim, z: top - round },
        ),
        { offset: -rim, z: TRAY_FLOOR, shade: 0.6 },
      ]),
      materials.wood,
    ),
    true,
  );
  const floor = receive(
    new THREE.Mesh(
      loft(
        outline,
        [
          { offset: -rim, z: TRAY_FLOOR, shade: 0.55 },
          { offset: -rim - 0.08, z: TRAY_FLOOR, shade: 0.76 },
          { offset: -rim - 0.22, z: TRAY_FLOOR, shade: 0.92 },
          { offset: -rim - 0.36, z: TRAY_FLOOR, shade: 1 },
        ],
        { cap: 3 },
      ),
      materials.liner,
    ),
  );
  const shadow = boxShadow(rect.width, rect.height, 0.9, 0.62);
  shadow.position.z = -BOARD_THICKNESS + 0.012;
  group.add(frame, floor, shadow);
  group.position.set(rect.x, rect.y, 0);
  return group;
}

const TILE_HEIGHT = 0.6;
let tileGeometry;

export function createTile(letter, color, materials) {
  tileGeometry ??= solid(rectOutline(1.7, 1.7, 0.26), TILE_HEIGHT, 0.1);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.strokeStyle = color;
  ctx.lineWidth = 15;
  ctx.lineJoin = "round";
  ctx.strokeRect(18, 18, 220, 220);
  ctx.fillStyle = color;
  ctx.font = "700 196px 'Roboto Mono', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const box = ctx.measureText(letter);
  ctx.fillText(
    letter,
    128,
    128 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2,
  );
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const tile = new THREE.Group();
  const body = receive(new THREE.Mesh(tileGeometry, materials.wood), true);
  const print = receive(
    new THREE.Mesh(
      new THREE.PlaneGeometry(1.42, 1.42),
      materials.paint(0xffffff, { map: texture, transparent: true }),
    ),
  );
  print.position.z = TILE_HEIGHT + 0.004;
  tile.add(body, print);
  return tile;
}

export function createToySet({ slots, pieces, hint, board, tray }, materials) {
  const group = new THREE.Group();
  group.add(createBoard(board, slots, hint, materials));
  group.add(createTray(tray, materials));
  const blocks = new Map();
  for (const piece of pieces) {
    const block = createBlock(piece, materials);
    group.add(block.body, block.shadow);
    blocks.set(piece, block);
  }
  const shared = new Set([
    ...Object.values(materials),
    ...Object.values(blockGeometry),
    ...Object.values(blockShadow),
    eyeGeometry,
    smileGeometry.tube,
  ]);
  return {
    group,
    blocks,
    tray,
    dispose() {
      shared.add(tileGeometry);
      group.traverse(({ geometry, material }) => {
        if (geometry && !shared.has(geometry)) geometry.dispose();
        if (material && !shared.has(material)) {
          const { map } = material;
          if (map && map !== materials.wood.map && !shared.has(map))
            map.dispose();
          material.dispose();
        }
      });
    },
  };
}
