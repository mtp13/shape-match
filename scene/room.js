import * as THREE from "../vendor/three.module.min.js";
import { solid } from "./geometry.js";
import { rectOutline } from "./shapes.js";
import { createTile } from "./toy.js";

function glowBox(room, color, [w, d, h], [x, y, z]) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, d, h),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(...color) }),
  );
  mesh.position.set(x, y, z);
  room.add(mesh);
}

const WINDOW = -0.35;

function addWindow(room, x, y) {
  glowBox(room, [2.2, 2.9, 3.6], [2.3, 0.05, 2.5], [x, y, WINDOW]);
  glowBox(
    room,
    [0.62, 1.05, 0.42],
    [2.3, 0.05, 0.6],
    [x, y - 0.02, WINDOW - 0.95],
  );
  for (const side of [-1, 0, 1]) {
    glowBox(
      room,
      [1.25, 1.2, 1.1],
      [0.09, 0.08, 2.6],
      [x + side * 1.15, y - 0.06, WINDOW],
    );
    glowBox(
      room,
      [1.25, 1.2, 1.1],
      [2.4, 0.08, 0.09],
      [x, y - 0.06, WINDOW + side * 1.25],
    );
  }
  for (const side of [-1, 1]) {
    glowBox(
      room,
      [1.5, 0.95, 0.5],
      [0.5, 0.12, 3],
      [x + side * 1.45, y - 0.12, WINDOW - 0.15],
    );
  }
}

function addShelf(room, x, y) {
  const books = [
    [0.95, 0.24, 0.18],
    [0.98, 0.62, 0.12],
    [0.2, 0.55, 0.85],
    [0.25, 0.68, 0.4],
    [0.55, 0.35, 0.8],
    [0.96, 0.45, 0.62],
  ];
  for (const level of [-1.75, -1.05, -0.35, 0.35]) {
    glowBox(
      room,
      [0.78, 0.55, 0.34],
      [2.7, 0.5, 0.09],
      [x, y - 0.25, level - 0.05],
    );
    for (let i = 0; i < 8; i++) {
      const tall = 0.28 + ((i * 7 + level * 11) % 5) * 0.05;
      const color = books[Math.abs(Math.round(i * 5 + level * 9)) % 6];
      if (level < 0.35) {
        glowBox(
          room,
          color,
          [0.2, 0.3, tall],
          [x - 1.1 + i * 0.31, y - 0.35, level + tall / 2],
        );
      }
    }
  }
  for (const side of [-1, 1]) {
    glowBox(
      room,
      [0.7, 0.48, 0.3],
      [0.09, 0.5, 2.2],
      [x + side * 1.35, y - 0.25, -0.75],
    );
  }
}

export function bakeRoom(renderer) {
  const room = new THREE.Scene();
  const wall = [1.0, 0.82, 0.58];
  glowBox(room, [0.6, 0.4, 0.23], [14, 14, 0.1], [0, 0, -2.05]);
  glowBox(room, [1.05, 1.0, 0.92], [14, 14, 0.1], [0, 0, 3.2]);
  glowBox(room, wall, [14, 0.1, 6], [0, 4.2, 0.5]);
  glowBox(room, wall, [0.1, 14, 6], [-5, 0, 0.5]);
  glowBox(room, [0.85, 0.7, 0.52], [0.1, 14, 6], [5, 0, 0.5]);
  glowBox(room, [0.6, 0.48, 0.38], [14, 0.1, 6], [0, -5, 0.5]);
  glowBox(room, [1.15, 1.08, 0.98], [14, 0.14, 0.3], [0, 4.1, -1.85]);
  addWindow(room, -1.7, 4.12);
  addShelf(room, 1.9, 4.15);
  for (const [x, y] of [
    [-0.65, 1.15],
    [0.65, 1.15],
    [-0.65, 2.15],
    [0.65, 2.15],
  ]) {
    glowBox(room, [3.5, 3.0, 2.1], [1.1, 0.8, 0.02], [x - 0.5, y, 3.12]);
  }
  glowBox(room, [9, 7.4, 5.2], [0.05, 2.6, 2], [-4.9, 1.2, 1]);
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(room, 0.012, 0.1, 40, { size: 512 });
  generator.dispose();
  for (const { geometry, material } of room.children) {
    geometry.dispose();
    material.dispose();
  }
  return target;
}

export function createRug(textures) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    map: textures.rug.map,
    normalMap: textures.rug.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    transparent: true,
  });
  const uniforms = { uStitch: { value: 7 } };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStitch = uniforms.uStitch;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGround;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vGround;
        uniform float uStitch;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float row = mod(floor(vGround.y / uStitch), 34.0);
        float cream = step(row, 2.5) + step(5.5, row) * step(row, 6.5) + step(29.5, row) * step(row, 30.5);
        vec3 wool = mix(vec3(0.15, 0.42, 0.48), vec3(0.80, 0.70, 0.53), min(cream, 1.0));
        diffuseColor.rgb *= wool;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        float away = length(vGround.xy - cameraPosition.xy) / (cameraPosition.z - vGround.z);
        gl_FragColor.a = 1.0 - smoothstep(2.3, 4.0, away);`,
      );
  };
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  rug.receiveShadow = true;
  rug.renderOrder = -10;
  return {
    mesh: rug,
    resize(size, stitch) {
      rug.scale.set(size, size, 1);
      uniforms.uStitch.value = stitch;
      const repeat = size / (stitch * 16);
      for (const texture of [textures.rug.map, textures.rug.normalMap]) {
        texture.repeat.set(repeat, repeat);
        texture.offset.set(-repeat / 2, -repeat / 2);
      }
    },
  };
}

function part(group, geometry, material, [x, y, z] = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

export function createProps(materials) {
  const red = materials.paint(0xe0665c);
  const yellow = materials.paint(0xf3c860);
  const green = materials.paint(0x86c08a);
  const blue = materials.paint(0x7fb2dc);
  const cream = materials.paint(0xfbeed4);
  const pink = materials.paint(0xeda3b6);

  const rings = () => {
    const group = new THREE.Group();
    part(group, solid(rectOutline(1.9, 1.9, 0.94), 0.18, 0.07), materials.wood);
    [
      [0.66, 0.24, blue],
      [0.55, 0.22, green],
      [0.44, 0.2, yellow],
      [0.33, 0.18, red],
    ].reduce((z, [radius, tube, material]) => {
      part(group, new THREE.TorusGeometry(radius, tube, 12, 40), material, [
        0,
        0,
        z + tube * 0.85,
      ]);
      return z + tube * 1.6;
    }, 0.18);
    part(group, new THREE.SphereGeometry(0.24, 18, 12), cream, [0, 0, 1.62]);
    return group;
  };

  const car = () => {
    const group = new THREE.Group();
    part(
      group,
      solid(rectOutline(2.1, 1.02, 0.3), 0.46, 0.12),
      red,
      [0, 0, 0.18],
    );
    part(
      group,
      solid(rectOutline(1.02, 0.82, 0.24), 0.4, 0.12),
      cream,
      [-0.14, 0, 0.62],
    );
    for (const x of [-0.62, 0.62]) {
      for (const y of [-0.56, 0.56]) {
        const wheel = part(
          group,
          new THREE.CylinderGeometry(0.3, 0.3, 0.2, 16),
          materials.wood,
          [x, y, 0.3],
        );
        part(wheel, new THREE.CylinderGeometry(0.12, 0.12, 0.24, 12), yellow);
      }
    }
    for (const y of [-0.3, 0.3]) {
      part(group, new THREE.SphereGeometry(0.1, 10, 8), yellow, [
        1.04,
        y,
        0.42,
      ]);
    }
    group.rotation.z = 0.5;
    return group;
  };

  const crayons = () => {
    const group = new THREE.Group();
    [
      [green, -0.38, 0.35],
      [pink, 0.02, 0.05],
      [blue, 0.42, -0.4],
    ].forEach(([material, x, turn]) => {
      const crayon = new THREE.Group();
      part(crayon, new THREE.CylinderGeometry(0.15, 0.15, 1.5, 16), material);
      part(crayon, new THREE.CylinderGeometry(0.158, 0.158, 1.06, 16), cream);
      for (const y of [-0.42, 0.42]) {
        part(
          crayon,
          new THREE.CylinderGeometry(0.162, 0.162, 0.05, 16),
          material,
          [0, y, 0],
        );
      }
      part(
        crayon,
        new THREE.CylinderGeometry(0.045, 0.12, 0.26, 16),
        material,
        [0, 0.88, 0],
      );
      crayon.position.set(x, 0, 0.16);
      crayon.rotation.z = turn;
      group.add(crayon);
    });
    return group;
  };

  const cubes = () => {
    const group = new THREE.Group();
    [
      ["A", "#d6574c", -0.5, -0.3, 0, 0.2],
      ["B", "#3f86c4", 0.52, -0.22, 0, -0.16],
      ["C", "#4d9a5b", 0.02, 0.62, 0, 0.5],
    ].forEach(([letter, color, x, y, z, turn]) => {
      const tile = createTile(letter, color, materials);
      tile.scale.setScalar(0.5);
      tile.scale.z = 0.95;
      tile.position.set(x, y, z);
      tile.rotation.z = turn;
      group.add(tile);
    });
    return group;
  };

  const ball = () => {
    const group = new THREE.Group();
    const wedge = Math.PI / 3;
    [red, cream, blue, cream, yellow, cream].forEach((material, i) => {
      part(
        group,
        new THREE.SphereGeometry(0.85, 6, 24, i * wedge, wedge),
        material,
      );
    });
    part(
      group,
      new THREE.SphereGeometry(0.853, 32, 8, 0, Math.PI * 2, 0, 0.26),
      cream,
    );
    group.rotation.set(1.15, 0.3, 0.4);
    const holder = new THREE.Group();
    group.position.z = 0.85;
    holder.add(group);
    return holder;
  };

  return [rings, car, crayons, cubes, ball].map((make) => make());
}

export function arrangeProps(props, { size, width, height, top, keepOut }) {
  const spots = [];
  const reach = size * 1.25;
  const blocked = [
    ...keepOut,
    { x: 0, y: 0, width: 80, height: top },
    { x: width - 130, y: 0, width: 130, height: top },
    { x: width / 2 - 70, y: 0, width: 140, height: top },
  ];
  for (const prop of props) {
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i <= 28; i++) {
      for (let j = 0; j <= 28; j++) {
        const x = (i / 28) * width;
        const y = (j / 28) * height;
        const clear = blocked.every((box) => {
          const dx = Math.max(box.x - x, 0, x - box.x - box.width);
          const dy = Math.max(box.y - y, 0, y - box.y - box.height);
          return Math.hypot(dx, dy) > reach;
        });
        const nearest = Math.min(
          ...spots.map((spot) => Math.hypot(spot.x - x, spot.y - y)),
          size * 9,
        );
        if (!clear || nearest < reach * 2.1) continue;
        const edge = Math.min(x, y - top * 0.4, width - x, height - y);
        const score = nearest * 0.5 - Math.abs(edge - size * 0.95) * 1.4;
        if (score > bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    prop.visible = Boolean(best);
    if (best) {
      spots.push(best);
      prop.position.x = best.x - width / 2;
      prop.position.y = height / 2 - best.y;
      prop.scale.setScalar(size);
    }
  }
}
