import * as THREE from "../vendor/three.module.min.js";

const CAPACITY = 420;
const PAPERS = 320;
const BUBBLES = 16;
const KIND = { twinkle: 0, star: 1, ring: 2 };

const SPRITE_VERTEX = `
  attribute vec3 iPosition;
  attribute vec3 iShape;
  attribute vec4 iColor;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vKind;
  void main() {
    vUv = uv * 2.0 - 1.0;
    vColor = iColor;
    vKind = iShape.z;
    float c = cos(iShape.y);
    float s = sin(iShape.y);
    vec2 p = position.xy * iShape.x;
    vec3 world = iPosition + vec3(p.x * c - p.y * s, p.x * s + p.y * c, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const SPRITE_FRAGMENT = `
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vKind;
  void main() {
    float r = length(vUv);
    float light = 0.0;
    float cover = 0.0;
    if (vKind < 0.5) {
      vec2 q = abs(vUv);
      float rays = exp(-q.x * 26.0) * (1.0 - smoothstep(0.0, 1.0, q.y))
        + exp(-q.y * 26.0) * (1.0 - smoothstep(0.0, 1.0, q.x));
      light = rays + exp(-r * r * 60.0) * 1.6;
      cover = clamp(light, 0.0, 1.0) * 0.5;
    } else if (vKind < 1.5) {
      float a = atan(vUv.x, vUv.y + 0.00001);
      float sector = 6.2831853 / 5.0;
      a = abs(mod(a + sector * 0.5, sector) - sector * 0.5);
      vec2 p = r * vec2(cos(a), sin(a));
      vec2 tip = vec2(0.92, 0.0);
      vec2 dip = 0.46 * vec2(cos(sector * 0.5), sin(sector * 0.5));
      vec2 side = dip - tip;
      float d = dot(p - tip, normalize(vec2(-side.y, side.x)));
      float w = 0.03;
      cover = smoothstep(-w, w, d);
      light = cover * (0.85 + 0.5 * smoothstep(0.0, 0.4, d));
    } else {
      float t = (r - 0.8) / 0.1;
      light = exp(-t * t);
      cover = light * 0.35;
    }
    gl_FragColor = vec4(vColor.rgb * light * vColor.a, cover * vColor.a);
  }
`;

const BUBBLE_VERTEX = `
  varying vec3 vN;
  varying vec3 vV;
  varying float vSeed;
  void main() {
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vN = normalize(mat3(instanceMatrix) * normal);
    vV = normalize(cameraPosition - world.xyz);
    vSeed = float(gl_InstanceID);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const BUBBLE_FRAGMENT = `
  varying vec3 vN;
  varying vec3 vV;
  varying float vSeed;
  uniform float uTime;
  uniform vec3 uSun;
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(vV);
    float facing = clamp(dot(n, v), 0.0, 1.0);
    float rim = pow(1.0 - facing, 2.2);
    float film = n.y * 3.2 + sin(n.x * 4.0 + vSeed + uTime * 0.9) * 0.8 + rim * 5.0;
    vec3 hue = 0.5 + 0.5 * cos(film + vec3(0.0, 2.1, 4.2));
    vec3 color = mix(vec3(1.0), hue, 0.75) * rim * 1.5 + hue * 0.07;
    vec3 h = normalize(uSun + v);
    float shine = pow(clamp(dot(n, h), 0.0, 1.0), 380.0);
    float back = pow(clamp(dot(-n, normalize(uSun * vec3(1.0, 1.0, 0.3) - v * 0.4)), 0.0, 1.0), 60.0);
    color += vec3(7.0, 6.6, 6.0) * shine + vec3(0.9) * back;
    gl_FragColor = vec4(color, clamp(rim * 0.55 + shine, 0.0, 1.0));
  }
`;

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const range = (low, high) => low + Math.random() * (high - low);

function createSprites(scene) {
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  geometry.setIndex(quad.getIndex());
  geometry.setAttribute("position", quad.getAttribute("position"));
  geometry.setAttribute("uv", quad.getAttribute("uv"));
  const attribute = (name, size) => {
    const buffer = new THREE.InstancedBufferAttribute(
      new Float32Array(CAPACITY * size),
      size,
    );
    buffer.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, buffer);
    return buffer;
  };
  const iPosition = attribute("iPosition", 3);
  const iShape = attribute("iShape", 3);
  const iColor = attribute("iColor", 4);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: SPRITE_VERTEX,
      fragmentShader: SPRITE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  scene.add(mesh);
  let sprites = [];
  return {
    add(sprite) {
      if (sprites.length < CAPACITY) {
        sprites.push({ age: 0, spin: 0, turn: 0, drag: 2, ...sprite });
      }
    },
    update(dt) {
      for (const s of sprites) {
        s.age += dt;
        const slow = Math.exp(-s.drag * dt);
        s.vx *= slow;
        s.vy *= slow;
        s.vz = s.vz * slow - (s.fall ?? 0) * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z = Math.max(s.z + s.vz * dt, s.floor ?? -Infinity);
        s.turn += s.spin * dt;
      }
      sprites = sprites.filter((s) => s.age < s.life);
      sprites.forEach((s, i) => {
        const t = Math.max(0, s.age / s.life);
        const waiting = s.age < 0;
        const grow =
          s.kind === KIND.ring
            ? 0.3 + 0.7 * (1 - (1 - t) ** 3)
            : Math.min(1, t * 9) * (1 - t * t * 0.7);
        const shimmer =
          s.kind === KIND.twinkle ? 0.65 + 0.35 * Math.sin(s.age * 26) : 1;
        iPosition.setXYZ(i, s.x, s.y, s.z);
        iShape.setXYZ(i, waiting ? 0 : s.size * grow, s.turn, s.kind);
        iColor.setXYZW(i, ...s.color, (1 - t ** 2.4) * shimmer);
      });
      if (!sprites.length) iShape.setX(0, 0);
      geometry.instanceCount = Math.max(1, sprites.length);
      iPosition.needsUpdate = true;
      iShape.needsUpdate = true;
      iColor.needsUpdate = true;
    },
  };
}

function createPaper(scene, colors) {
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 0.62),
    new THREE.MeshStandardMaterial({
      roughness: 0.4,
      side: THREE.DoubleSide,
    }),
    PAPERS,
  );
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.count = 0;
  for (let i = 0; i < PAPERS; i++) {
    mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
  }
  scene.add(mesh);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const place = new THREE.Vector3();
  const stretch = new THREE.Vector3();
  let papers = [];
  return {
    throwFrom(x, y, vx, vy, unit, count) {
      for (let i = 0; i < count && papers.length < PAPERS; i++) {
        const power = range(0.45, 1.15);
        papers.push({
          x,
          y,
          z: unit * 0.5,
          vx: vx * power + range(-1.6, 1.6) * unit,
          vy: vy * power + range(-1.6, 1.6) * unit,
          vz: range(5, 10.5) * unit,
          a: range(0, 6),
          b: range(0, 6),
          c: range(0, 6),
          sa: range(-9, 9),
          sb: range(-9, 9),
          size: unit * range(0.13, 0.23),
          phase: range(0, 6),
          unit,
          landed: false,
        });
      }
    },
    slide(distance) {
      for (const p of papers) p.x += distance;
    },
    clear() {
      papers = [];
    },
    update(dt, time) {
      papers.forEach((p, i) => {
        if (!p.landed) {
          const slow = Math.exp(-1.5 * dt);
          p.vx *= slow;
          p.vy *= slow;
          p.vz = Math.max(p.vz - 13 * p.unit * dt, -2.7 * p.unit);
          p.x += (p.vx + Math.sin(time * 5 + p.phase) * p.unit * 0.7) * dt;
          p.y += (p.vy + Math.cos(time * 4 + p.phase) * p.unit * 0.5) * dt;
          p.z += p.vz * dt;
          p.a += p.sa * dt;
          p.b += p.sb * dt;
          if (p.z < p.unit * 0.05 && p.vz < 0) {
            p.landed = true;
            p.z = p.unit * (0.02 + 0.03 * ((i % 7) / 7));
            p.a = range(-0.12, 0.12);
            p.b = range(-0.12, 0.12);
          }
        }
        matrix.compose(
          place.set(p.x, p.y, p.z),
          quaternion.setFromEuler(euler.set(p.a, p.b, p.c)),
          stretch.set(p.size, p.size, p.size),
        );
        mesh.setMatrixAt(i, matrix);
      });
      if (!papers.length) mesh.setMatrixAt(0, HIDDEN);
      mesh.count = Math.max(1, papers.length);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function createBubbles(scene, sun) {
  const material = new THREE.ShaderMaterial({
    vertexShader: BUBBLE_VERTEX,
    fragmentShader: BUBBLE_FRAGMENT,
    uniforms: { uTime: { value: 0 }, uSun: { value: sun } },
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 28, 18),
    material,
    BUBBLES,
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  mesh.count = 0;
  scene.add(mesh);
  const matrix = new THREE.Matrix4();
  let bubbles = [];
  return {
    blow(width, height, unit) {
      bubbles = Array.from({ length: BUBBLES }, (_, i) => ({
        x: ((i + 0.5) / BUBBLES - 0.5) * width * 1.05 + range(-0.5, 0.5) * unit,
        y: -height / 2 - range(0.5, 5) * unit,
        z: range(1.4, 3.4) * unit,
        rise: range(0.32, 0.55) * height,
        size: range(0.22, 0.62) * unit,
        phase: range(0, 6),
      }));
    },
    update(dt, time, height) {
      material.uniforms.uTime.value = time;
      bubbles = bubbles.filter((b) => b.y < height * 0.5 + b.size * 4);
      bubbles.forEach((b, i) => {
        b.y += b.rise * dt;
        const wobble = Math.sin(time * 7 + b.phase) * 0.03;
        matrix.makeScale(b.size * (1 + wobble), b.size * (1 - wobble), b.size);
        matrix.setPosition(
          b.x + Math.sin(time * 1.7 + b.phase) * b.size * 0.9,
          b.y,
          b.z,
        );
        mesh.setMatrixAt(i, matrix);
      });
      if (!bubbles.length) mesh.setMatrixAt(0, HIDDEN);
      mesh.count = Math.max(1, bubbles.length);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createEffects(scene, colors, sun) {
  const sprites = createSprites(scene);
  const paper = createPaper(scene, colors);
  const bubbles = createBubbles(scene, sun);
  const gold = [
    [2.1, 1.25, 0.2],
    [2.3, 1.7, 0.6],
    [2.2, 0.95, 0.25],
  ];

  return {
    slide: paper.slide,
    clear: paper.clear,
    sparkle(x, y, z, unit, color, reduced) {
      const tint = new THREE.Color(color);
      sprites.add({
        kind: KIND.ring,
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        size: unit * 2.1,
        life: 0.55,
        color: [1.6 + tint.r, 1.3 + tint.g, 0.8 + tint.b],
      });
      const count = reduced ? 6 : 16;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + range(-0.15, 0.15);
        const speed = range(2.6, 5.4) * unit;
        const star = i % 2 === 0;
        sprites.add({
          kind: star ? KIND.star : KIND.twinkle,
          x: x + Math.cos(a) * unit * 0.9,
          y: y + Math.sin(a) * unit * 0.9,
          z: z + unit * 0.2,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          vz: range(1, 4) * unit,
          drag: 3.4,
          fall: unit * 4,
          floor: z + unit * 0.05,
          spin: range(-5, 5),
          turn: range(0, 6),
          size: unit * (star ? range(0.12, 0.22) : range(0.28, 0.5)),
          life: range(0.6, 1.05),
          color: star ? gold[i % 3] : [3.2, 3, 2.4],
        });
      }
    },
    celebrate(width, height, unit, reduced) {
      if (reduced) return;
      const aim = Math.min(width * 0.85, height * 1.3);
      const each = Math.floor(PAPERS / 4);
      for (const side of [-1, 1]) {
        paper.throwFrom(
          side * width * 0.52,
          -height * 0.4,
          -side * aim * 0.85,
          height * 0.85,
          unit,
          each,
        );
        paper.throwFrom(
          side * width * 0.52,
          height * 0.2,
          -side * aim * 0.8,
          -height * 0.1,
          unit,
          each,
        );
      }
      bubbles.blow(width, height, unit);
      for (let i = 0; i < 46; i++) {
        sprites.add({
          kind: i % 3 ? KIND.twinkle : KIND.star,
          x: range(-0.48, 0.48) * width,
          y: range(-0.45, 0.45) * height,
          z: unit * range(0.9, 2),
          vx: 0,
          vy: unit * 0.3,
          vz: 0,
          spin: range(-1, 1),
          size: unit * range(0.16, 0.55) * (i % 3 ? 1 : 0.6),
          age: -range(0, 1.9),
          life: range(0.5, 1),
          color: i % 3 ? [3.4, 3.1, 2.4] : gold[i % 3],
        });
      }
    },
    update(dt, time, height) {
      sprites.update(dt);
      paper.update(dt, time);
      bubbles.update(dt, time, height);
    },
  };
}
