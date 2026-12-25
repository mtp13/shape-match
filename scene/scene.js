import * as THREE from "../vendor/three.module.min.js";
import { createEffects } from "./effects.js";
import { solid } from "./geometry.js";
import {
  createMessage,
  createMotion,
  moveBlock,
  moveMessage,
} from "./motion.js";
import { createPost } from "./post.js";
import { arrangeProps, bakeRoom, createProps, createRug } from "./room.js";
import { SHAPE_NAMES, shapeOutline } from "./shapes.js";
import { createTextures } from "./textures.js";
import {
  BOARD_THICKNESS,
  createMaterials,
  createToySet,
  prepareShapes,
} from "./toy.js";

const SUN = new THREE.Vector3(-0.5, 0.52, 0.72).normalize();
const VIEW_SLOPE = 0.4;
const MIN_QUALITY = 0.5;
const OPENING_TIME = 1.3;
const SLIDE_TIME = 0.75;

THREE.ShaderChunk.shadowmap_pars_fragment =
  THREE.ShaderChunk.shadowmap_pars_fragment.replace(
    /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5[\s\S]*?\) \* 0\.2;/,
    `shadow = 0.0;
    for (int i = 0; i < 10; i++) {
      shadow += texture(shadowMap, vec3(shadowCoord.xy + vogelDiskSample(i, 10, phi) * radius, shadowCoord.z));
    }
    shadow /= 10.0;`,
  );

const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);

const LETTER_COLORS = ["#c21d1d", "#c65400", "#1b7a34", "#1a4fb8", "#5f2bb0"];

export function createScene(canvas, colors) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 10, 9000);
  const textures = createTextures();
  const post = createPost();

  function bake() {
    textures.bake(renderer);
    const room = bakeRoom(renderer).texture;
    scene.environment = room;
    scene.background = room;
  }
  bake();
  scene.environmentIntensity = 0.5;
  scene.backgroundIntensity = 0.95;

  const sun = new THREE.SpotLight(0xffffff, 3.3, 0, 0.1, 0, 0);
  sun.map = textures.sun;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);

  const materials = createMaterials(textures);
  const rug = createRug(textures);
  scene.add(rug.mesh);
  const props = createProps(materials);
  const effects = createEffects(scene, colors, SUN);

  prepareShapes(SHAPE_NAMES);
  const plainSlot = new THREE.Mesh(
    solid(shapeOutline("circle"), 1, 0.1),
    materials.slotFloor,
  );
  plainSlot.receiveShadow = true;
  renderer.setRenderTarget(post.target);
  renderer.compile(plainSlot, camera, scene);
  renderer.setRenderTarget(null);
  plainSlot.geometry.dispose();

  let width = 800;
  let height = 600;
  let dpr = 1;
  let quality = 1;
  let time = 0;
  let opening = 0;
  let started = false;
  let party = 0;
  let distance = 1000;
  let unit = 50;
  let set = null;
  let leaving = null;
  let slide = 1;
  let motions = new Map();
  let message = [];
  const speed = {
    skip: 3,
    frames: [],
    total: 0,
    before: 0,
    quality: 1,
    settled: false,
  };

  function toToy(x, y, z) {
    const near = 1 - (z * unit) / distance;
    const eye = VIEW_SLOPE * distance;
    return {
      x: ((x - width / 2) * near) / unit,
      y: ((height / 2 - y + eye) * near - eye) / unit,
    };
  }

  function placeCamera() {
    const t = smootherstep(opening);
    const lerp = THREE.MathUtils.lerp;
    const aspect = width / height;
    const playFov = 2 * Math.atan(height / 2 / distance);
    const titleFov = THREE.MathUtils.degToRad(aspect > 1 ? 34 : 46);
    const fov = lerp(titleFov, playFov, t);
    const { board, tray } = set;
    const across =
      Math.max(board.width, tray.width) * unit * (aspect > 1 ? 1.6 : 1.34);
    const deep = (board.y + board.height / 2 - tray.y + tray.height / 2) * unit;
    const titleDistance = Math.max(
      across / 2 / Math.tan(titleFov / 2) / aspect,
      (deep * 0.63) / Math.tan(titleFov / 2),
    );
    const middle = ((board.y + tray.y) / 2) * unit;
    const playAngle = Math.atan(VIEW_SLOPE);
    const sway = started ? 0 : Math.sin(time * 0.22) * 0.05;
    const angle = lerp(1.08, playAngle, t);
    const pitch = lerp(1.17, 0, t);
    const reach = lerp(titleDistance, distance * Math.hypot(1, VIEW_SLOPE), t);
    const targetY = lerp(middle, 0, t);
    camera.fov = THREE.MathUtils.radToDeg(fov);
    camera.aspect = aspect;
    camera.position.set(
      Math.sin(sway) * reach * (1 - t),
      targetY - Math.sin(angle) * reach,
      Math.cos(angle) * reach,
    );
    camera.rotation.set(pitch, 0, 0);
    camera.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), sway * (1 - t));
    const focal = height / 2 / Math.tan(fov / 2);
    const shift =
      Math.tan(angle - pitch) * focal +
      lerp(aspect > 1 ? -0.05 : 0, 0, t) * height;
    camera.near = reach * 0.12;
    camera.far = reach * 12;
    camera.setViewOffset(width, height, 0, -shift, width, height);
  }

  function applySize() {
    renderer.setPixelRatio(dpr * quality);
    renderer.setSize(width, height, false);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.resize(size.x, size.y, quality < 0.7 ? 0 : 4);
  }

  function setQuality(value) {
    quality = value;
    speed.skip = 3;
    speed.frames = [];
    speed.total = 0;
    applySize();
  }

  function watchSpeed(frameSeconds) {
    if (speed.settled) return;
    if (speed.skip > 0) {
      speed.skip -= 1;
      return;
    }
    speed.frames.push(frameSeconds);
    speed.total += Math.min(0.25, frameSeconds);
    if (speed.total < 1) return;
    speed.frames.sort((a, b) => a - b);
    const typical = speed.frames[speed.frames.length >> 1];
    speed.frames = [];
    speed.total = 0;
    if (speed.before && typical > speed.before * 0.92) {
      speed.settled = true;
      setQuality(speed.quality);
      return;
    }
    speed.before = 0;
    if (typical > 0.021 && quality > MIN_QUALITY) {
      speed.before = typical;
      speed.quality = quality;
      const step = THREE.MathUtils.clamp(Math.sqrt(0.016 / typical), 0.5, 0.85);
      setQuality(Math.max(MIN_QUALITY, quality * step));
    }
  }

  function discard(old) {
    for (const prop of props) old.group.remove(prop);
    scene.remove(old.group);
    old.dispose();
  }

  function around(spots) {
    const pad = 1.5;
    const xs = spots.map((spot) => spot.x);
    const ys = spots.map((spot) => spot.y);
    const left = Math.min(...xs) - pad;
    const right = Math.max(...xs) + pad;
    const low = Math.min(...ys) - pad;
    const high = Math.max(...ys) + pad;
    return {
      x: (left + right) / 2,
      y: (low + high) / 2,
      width: right - left,
      height: high - low,
    };
  }

  canvas.addEventListener("webglcontextrestored", bake);

  return {
    resize(size) {
      ({ width, height, dpr } = size);
      distance = Math.max(width, height) * 1.55;
      const reach = Math.hypot(width, height) * 0.78;
      const away = reach * 6;
      sun.position.copy(SUN).multiplyScalar(away);
      sun.angle = Math.atan(1 / 6);
      sun.shadow.camera.near = away - reach * 1.2;
      sun.shadow.camera.far = away + reach * 1.2;
      applySize();
    },

    showLevel({ pieces, targets, layout, top, hint, arriving }) {
      unit = layout.r;
      const slots = targets.map(({ shape, slot }) => ({
        shape,
        color: pieces.find((piece) => piece.shape === shape).color,
        ...toToy(layout.targets[slot].x, layout.targets[slot].y, 0),
      }));
      const homes = layout.tray.map((spot) => toToy(spot.x, spot.y, 0));
      const board = around(slots);
      const tray = around(homes);
      if (leaving) discard(leaving);
      leaving = null;
      if (set) {
        for (const prop of props) set.group.remove(prop);
        if (arriving) leaving = set;
        else discard(set);
      }
      set = {
        ...createToySet({ slots, pieces, hint, board, tray }, materials),
        board,
        homes: layout.tray,
      };
      set.group.scale.setScalar(unit);
      scene.add(set.group);

      const box = ({ x, y, width: w, height: h }) => ({
        x: width / 2 + (x - w / 2) * unit,
        y: height / 2 - (y + h / 2) * unit,
        width: w * unit,
        height: h * unit,
      });
      const size = THREE.MathUtils.clamp(
        Math.min(width, height) * 0.082,
        30,
        74,
      );
      props.push(props.shift());
      arrangeProps(props, {
        size,
        width,
        height,
        top,
        keepOut: [box(board), box(tray)],
      });
      for (const prop of props) {
        prop.position.x /= unit;
        prop.position.y /= unit;
        prop.position.z = -BOARD_THICKNESS;
        prop.scale.setScalar(size / unit);
        set.group.add(prop);
      }
      rug.mesh.position.z = -BOARD_THICKNESS * unit;
      rug.resize(
        Math.max(width, height) * 9,
        THREE.MathUtils.clamp(size * 0.09, 3.6, 6.5),
      );

      motions = new Map(
        pieces.map((piece) => [
          piece,
          createMotion(
            piece,
            arriving ? SLIDE_TIME * 0.45 + piece.slot * 0.06 : null,
          ),
        ]),
      );
      message = [];
      party = 0;
      slide = arriving ? 0 : 1;
      if (!arriving) effects.clear();
    },

    start() {
      started = true;
    },

    isStill() {
      return opening === 1 && slide === 1;
    },

    celebrate(reduced) {
      party = 0.0001;
      message = createMessage(set, LETTER_COLORS, materials);
      effects.celebrate(width, height, Math.max(unit, 44), reduced);
    },

    render(pieces, frameSeconds, dt, reduced) {
      watchSpeed(frameSeconds);
      time += dt;
      if (started && opening < 1) {
        opening = reduced ? 1 : Math.min(1, opening + dt / OPENING_TIME);
      }
      placeCamera();

      if (slide < 1) {
        const span = width * 1.25;
        const before = 1 - (1 - slide) ** 3;
        slide = reduced ? 1 : Math.min(1, slide + dt / SLIDE_TIME);
        const after = 1 - (1 - slide) ** 3;
        set.group.position.x = span * (1 - after);
        if (leaving) leaving.group.position.x = -span * after;
        effects.slide(-span * (after - before));
        if (slide === 1) {
          if (leaving) discard(leaving);
          leaving = null;
          effects.clear();
        }
      }

      if (party > 0) party += dt;
      for (const piece of pieces) {
        const block = set.blocks.get(piece);
        moveBlock(
          motions.get(piece),
          block,
          { toToy, unit, party, reduced, home: set.homes[piece.slot] },
          dt,
          (m) =>
            effects.sparkle(
              m.x * unit,
              m.y * unit,
              unit * 0.3,
              unit,
              piece.color,
              reduced,
            ),
        );
      }
      moveMessage(message, party, dt, reduced);
      effects.update(dt, time, height);

      if (!reduced) textures.moveSun(renderer, time);
      renderer.setRenderTarget(post.target);
      renderer.clear();
      renderer.render(scene, camera);
      const glow =
        party > 0 && !reduced
          ? Math.min(1, party * 2) * Math.max(0, 1 - party / 3.4)
          : 0;
      post.render(renderer, time, glow);
    },
  };
}
