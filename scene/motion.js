import { BLOCK_HEIGHT, SLOT_DEPTH, TRAY_FLOOR, createTile } from "./toy.js";

const GRAVITY = 42;
const LIFT = 0.8;
const HOP_TIME = 0.72;

const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const clamp = (value, limit) => Math.min(limit, Math.max(-limit, value));

function spring(state, key, target, stiffness, damping, dt) {
  const speed = `${key}Speed`;
  state[speed] +=
    ((target - state[key]) * stiffness - state[speed] * damping) * dt;
  state[key] += state[speed] * dt;
}

export function createMotion(piece, delay) {
  return {
    piece,
    x: null,
    y: null,
    z: delay === null ? TRAY_FLOOR : 5,
    zSpeed: 0,
    delay: delay ?? 0,
    tiltX: 0,
    tiltXSpeed: 0,
    tiltY: 0,
    tiltYSpeed: 0,
    face: piece.state === "placed" ? 1 : 0,
    faceSpeed: 0,
    dropping: piece.state === "placed",
    settled: piece.state === "placed",
    blink: 1 + Math.random() * 3,
  };
}

function fall(m, floor, dt, onLand) {
  m.zSpeed -= GRAVITY * dt;
  m.z += m.zSpeed * dt;
  if (m.z > floor) return;
  m.z = floor;
  const impact = -m.zSpeed;
  m.zSpeed = impact > 2.2 ? impact * 0.27 : 0;
  if (impact > 2.2) onLand(impact);
}

export function moveBlock(m, block, view, dt, onSettle) {
  const { piece } = m;
  const steps = Math.max(1, Math.ceil(dt / 0.009));
  const step = Math.max(dt, 0.001) / steps;
  if (m.delay > 0) m.delay -= dt;
  for (let i = 0; i < steps; i++) {
    const height = m.z + BLOCK_HEIGHT / 2;
    const lifted = piece.state === "drag" || piece.state === "back";
    const aim = view.toToy(piece.x, piece.y, lifted ? height : 0);
    m.x ??= aim.x;
    m.y ??= aim.y;
    const fromX = m.x;
    const fromY = m.y;
    const follow = ease(piece.state === "placed" ? 20 : 45, step);
    m.x += (aim.x - m.x) * follow;
    m.y += (aim.y - m.y) * follow;
    const gapX = aim.x - m.x;
    const gapY = aim.y - m.y;
    let leanX = 0;
    let leanY = 0;
    if (piece.state === "drag") {
      spring(m, "z", LIFT, 260, 24, step);
      leanX = clamp((-(m.y - fromY) / step) * 0.045, 0.5) - 0.13;
      leanY = clamp(((m.x - fromX) / step) * 0.045, 0.5);
      m.settled = false;
    } else if (piece.state === "back") {
      const away = Math.hypot(piece.x - view.home.x, piece.y - view.home.y);
      const target = TRAY_FLOOR + Math.min(1.2, away / view.unit);
      spring(m, "z", target, 200, 26, step);
      m.z = Math.max(m.z, TRAY_FLOOR);
    } else if (piece.state === "placed") {
      m.dropping ||= Math.hypot(gapX, gapY) < 0.03 && m.z >= 0;
      if (m.dropping) {
        if (m.z < 0) {
          m.x = aim.x;
          m.y = aim.y;
        }
        fall(m, -SLOT_DEPTH, step, (impact) => {
          m.tiltXSpeed += impact * (Math.random() < 0.5 ? -0.2 : 0.2);
          m.tiltYSpeed += impact * (Math.random() < 0.5 ? -0.2 : 0.2);
        });
        if (m.z === -SLOT_DEPTH && !m.settled) {
          m.settled = true;
          onSettle(m);
        }
      } else {
        spring(m, "z", 0.28, 240, 26, step);
      }
    } else if (m.delay <= 0) {
      fall(m, TRAY_FLOOR, step, (impact) => {
        m.tiltXSpeed += (Math.random() - 0.5) * impact * 0.5;
        m.tiltYSpeed += (Math.random() - 0.5) * impact * 0.5;
      });
    }
    const grounded = piece.state !== "drag" && m.z < 0;
    const stiffness = grounded ? 620 : 190;
    const damping = grounded ? 15 : 12;
    spring(m, "tiltX", leanX, stiffness, damping, step);
    spring(m, "tiltY", leanY, stiffness, damping, step);
    if (m.settled) spring(m, "face", 1, 300, 15, step);
  }

  let hop = 0;
  let spin = 0;
  if (view.party > 0 && m.settled && !view.reduced) {
    const wave = view.party - 0.15 - m.x * 0.045 + m.y * 0.03;
    const beat = wave / HOP_TIME;
    if (beat > 0 && beat < 3) {
      const t = beat % 1;
      hop = 4 * t * (1 - t) * 0.95;
      const turn = Math.min(1, Math.max(0, (t - 0.2) / 0.6));
      const way = Math.floor(beat) % 2 ? -1 : 1;
      spin = way * turn * turn * (3 - 2 * turn) * Math.PI * 2;
    }
  }
  const wiggle =
    piece.wiggle > 0 && !view.reduced ? Math.sin(piece.wiggle * 40) * 0.25 : 0;
  const { body, face, eyes, shadow } = block;
  body.position.set(m.x, m.y, m.z + hop);
  body.rotation.set(m.tiltX, m.tiltY, wiggle + spin);

  m.blink -= dt;
  if (m.blink < -0.16) m.blink = 1.6 + Math.random() * 3;
  const open = m.blink < 0 ? 0.12 : 1;
  face.visible = m.face > 0.02;
  face.scale.setScalar(Math.max(0.01, m.face * 1.14));
  for (const eye of eyes) eye.scale.y = open;

  const base = m.settled ? 0 : TRAY_FLOOR;
  const gap = m.settled ? hop : m.z - TRAY_FLOOR;
  shadow.position.set(m.x, m.y, base + 0.012);
  shadow.material.opacity = 0.62 * Math.max(0, 1 - gap / 0.8);
  shadow.visible = piece.state !== "drag" && gap < 0.8;
}

const MESSAGE = ["GREAT", "JOB!"];

export function createMessage(set, colors, materials) {
  const { tray } = set;
  const width = tray.width - 0.9;
  const height = tray.height - 0.8;
  const options = [[MESSAGE.join(" ")], MESSAGE].map((rows) => {
    const columns = Math.max(...rows.map((row) => row.length));
    return { rows, cell: Math.min(width / columns, height / rows.length, 2.5) };
  });
  const { rows, cell } =
    options[0].cell > options[1].cell * 0.8 ? options[0] : options[1];
  const tiles = [];
  rows.forEach((row, j) => {
    [...row].forEach((letter, i) => {
      if (letter === " ") return;
      const tile = createTile(
        letter,
        colors[tiles.length % colors.length],
        materials,
      );
      tile.scale.setScalar((cell / 1.7) * 0.9);
      tile.position.set(
        tray.x + (i - (row.length - 1) / 2) * cell,
        tray.y + ((rows.length - 1) / 2 - j) * cell,
        TRAY_FLOOR,
      );
      tile.visible = false;
      set.group.add(tile);
      tiles.push({
        tile,
        z: 6,
        zSpeed: 0,
        turn: (Math.random() - 0.5) * 1.6,
        rest: (Math.random() - 0.5) * 0.14,
        tiltX: 0,
        tiltXSpeed: 0,
      });
    });
  });
  return tiles;
}

export function moveMessage(tiles, party, dt, reduced) {
  tiles.forEach((t, i) => {
    if (party < 0.35 + i * 0.07) return;
    t.tile.visible = true;
    if (reduced) {
      t.tile.position.z = TRAY_FLOOR;
      return;
    }
    const steps = Math.max(1, Math.ceil(dt / 0.009));
    const step = dt / steps;
    for (let k = 0; k < steps; k++) {
      fall(t, TRAY_FLOOR, step, (impact) => {
        t.tiltXSpeed += impact * 0.22 * (i % 2 ? 1 : -1);
      });
      spring(t, "tiltX", 0, 420, 13, step);
    }
    t.turn += (t.rest - t.turn) * ease(7, dt);
    t.tile.position.z = t.z;
    t.tile.rotation.set(t.tiltX, 0, t.turn);
  });
}
