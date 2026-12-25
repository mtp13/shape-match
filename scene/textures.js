import * as THREE from "../vendor/three.module.min.js";
import { createPass } from "./passes.js";

const NOISE = `
  varying vec2 vUv;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      sum += noise(p) * amp;
      p = p * 2.03 + 17.0;
      amp *= 0.5;
    }
    return sum;
  }
`;

const WOOD_FRAGMENT = `
  ${NOISE}
  uniform float uNormal;

  vec4 wood(vec2 uv) {
    vec2 p = uv * vec2(2.0, 4.0);
    float plank = floor(uv.y * 5.0);
    float pick = hash(vec2(plank, 3.7));
    p.x += pick * 31.0;
    float bend = fbm(vec2(p.x * 0.55, p.y * 0.9 + pick * 9.0));
    float rings = p.y * 3.4 + bend * 5.5 + pick * 7.0;
    float ring = fract(rings);
    float band = smoothstep(0.0, 0.78, ring) * (1.0 - smoothstep(0.86, 1.0, ring));
    float fibre = noise(vec2(p.x * 9.0, p.y * 190.0));
    float fine = noise(vec2(p.x * 26.0, p.y * 420.0));
    float broad = fbm(vec2(p.x * 0.8, p.y * 7.0));
    float pore = smoothstep(0.8, 0.93, noise(vec2(p.x * 16.0, p.y * 150.0)));
    float seam = min(fract(uv.y * 5.0), 1.0 - fract(uv.y * 5.0)) / 5.0;
    float gap = 1.0 - smoothstep(0.0, 0.0011, seam);
    float dark = band * 0.36 + (fibre - 0.5) * 0.2 + (fine - 0.5) * 0.13
      + (broad - 0.5) * 0.6 + pore * 0.18 + (pick - 0.5) * 0.24 + 0.14;
    float height = 0.6 - pore * 0.5 - gap * 0.9 + (fibre - 0.5) * 0.3 + (fine - 0.5) * 0.2 - band * 0.12;
    return vec4(clamp(dark, 0.0, 1.0), height, gap, pore);
  }

  void main() {
    vec4 here = wood(vUv);
    if (uNormal > 0.5) {
      vec2 e = vec2(1.0 / 1024.0, 1.0 / 2048.0);
      float dx = wood(vUv + vec2(e.x, 0.0)).y - wood(vUv - vec2(e.x, 0.0)).y;
      float dy = wood(vUv + vec2(0.0, e.y)).y - wood(vUv - vec2(0.0, e.y)).y;
      gl_FragColor = vec4(normalize(vec3(-dx * 0.9, -dy * 0.9, 1.0)) * 0.5 + 0.5, 1.0);
      return;
    }
    vec3 color = mix(vec3(0.76, 0.52, 0.285), vec3(0.42, 0.205, 0.075), here.x);
    color *= 1.0 - here.z * 0.45;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const RUG_FRAGMENT = `
  ${NOISE}
  uniform float uNormal;
  const float CELLS = 16.0;

  float loops(vec2 uv) {
    vec2 g = uv * CELLS;
    float best = 0.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 cell = floor(g) + vec2(float(i), float(j));
        vec2 id = mod(cell, CELLS);
        vec2 wobble = vec2(hash(id + 4.1), hash(id + 9.3)) - 0.5;
        vec2 d = g - cell - 0.5 - wobble * 0.26;
        float turn = (mod(id.x + id.y, 2.0) - 0.5) * 1.3 + wobble.x * 0.6;
        float c = cos(turn);
        float s = sin(turn);
        d = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
        float r = length(d * vec2(1.25, 1.75));
        float dome = sqrt(max(1.0 - r * r, 0.0));
        float twist = 0.5 + 0.5 * sin((d.x * 0.8 + d.y * 1.4) * 21.0);
        best = max(best, dome * (0.86 + 0.14 * twist) * (0.88 + hash(id) * 0.12));
      }
    }
    float fuzz = noise(mod(uv, 1.0) * 230.0) - 0.5;
    return best + fuzz * 0.16;
  }

  void main() {
    float h = loops(vUv);
    if (uNormal > 0.5) {
      float e = 1.0 / 1024.0;
      float dx = loops(vUv + vec2(e, 0.0)) - loops(vUv - vec2(e, 0.0));
      float dy = loops(vUv + vec2(0.0, e)) - loops(vUv - vec2(0.0, e));
      gl_FragColor = vec4(normalize(vec3(-dx * 7.0, -dy * 7.0, 1.0)) * 0.5 + 0.5, 1.0);
      return;
    }
    float tone = 0.42 + 0.58 * smoothstep(0.05, 0.85, h);
    tone *= 0.93 + 0.14 * hash(floor(vUv * CELLS));
    gl_FragColor = vec4(vec3(clamp(tone, 0.0, 1.0)), 1.0);
  }
`;

const SUN_FRAGMENT = `
  ${NOISE}
  uniform float uTime;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    vec2 q = vec2(p.x * 0.97 + p.y * 0.26, p.y * 0.97 - p.x * 0.26);
    float cells = 2.35;
    vec2 g = q * cells + vec2(0.18, 0.32);
    vec2 bar = abs(fract(g) - 0.5);
    float soft = 0.045;
    float light = (1.0 - smoothstep(0.45 - soft, 0.45 + soft, bar.x))
      * (1.0 - smoothstep(0.455 - soft, 0.455 + soft, bar.y));
    vec2 sway = vec2(sin(uTime * 0.5), cos(uTime * 0.37)) * 0.05;
    float leaves = fbm(p * 3.1 + sway + 4.0);
    float twigs = fbm(p * 6.5 - sway * 1.8 + 11.0);
    float canopy = max(0.16 - 0.15 * length(p - vec2(-0.85, 0.85)), -0.25);
    float shade = smoothstep(0.52, 0.66, leaves * 0.65 + twigs * 0.35 + canopy);
    light *= 1.0 - shade * 0.8;
    float level = mix(0.5, 1.0, light);
    float edge = 1.0 - smoothstep(0.72, 1.0, length(p));
    vec3 color = mix(vec3(1.0, 0.87, 0.72), vec3(1.0, 0.94, 0.82), light) * level * edge;
    gl_FragColor = vec4(color, 1.0);
  }
`;

function bakedPair(fragment, width, height, wrap) {
  const targets = [0, 1].map(
    () =>
      new THREE.WebGLRenderTarget(width, height, {
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: wrap,
        wrapT: wrap,
        anisotropy: 8,
      }),
  );
  const pass = createPass(fragment, { uNormal: { value: 0 } });
  return {
    map: targets[0].texture,
    normalMap: targets[1].texture,
    bake(renderer) {
      targets.forEach((target, i) => {
        pass.uniforms.uNormal.value = i;
        pass.render(renderer, target);
      });
    },
  };
}

export function createTextures() {
  const wood = bakedPair(
    WOOD_FRAGMENT,
    1024,
    2048,
    THREE.MirroredRepeatWrapping,
  );
  const rug = bakedPair(RUG_FRAGMENT, 1024, 1024, THREE.RepeatWrapping);
  const sunTarget = new THREE.WebGLRenderTarget(512, 512, {
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const sunPass = createPass(SUN_FRAGMENT, { uTime: { value: 0 } });

  function moveSun(renderer, time) {
    sunPass.uniforms.uTime.value = time;
    sunPass.render(renderer, sunTarget);
  }

  return {
    wood,
    rug,
    sun: sunTarget.texture,
    moveSun,
    bake(renderer) {
      wood.bake(renderer);
      rug.bake(renderer);
      moveSun(renderer, 0);
      renderer.setRenderTarget(null);
    },
  };
}
