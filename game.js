"use strict";

// Shape Match: drag each colored shape into the outline with the same shape.
// Each level adds a shape. From level 3 the outlines are gray, so the shape is
// the only clue.
function initGame(createScene) {
  const canvas = document.getElementById("game");
  const bar = document.querySelector(".bar");
  const overlay = document.getElementById("overlay");
  const startBtn = document.getElementById("start-btn");
  const muteBtn = document.getElementById("mute-btn");
  const voiceBtn = document.getElementById("voice-btn");
  const levelEl = document.getElementById("level");

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const shuffle = (list) => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const store = {
    get(key, fallback) {
      try {
        return localStorage.getItem(key) ?? fallback;
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, String(value));
      } catch {
        // storage blocked
      }
    },
  };

  // ---------- shapes ----------
  // The order new shapes are introduced, easiest first.
  const SHAPE_ORDER = [
    "circle",
    "square",
    "triangle",
    "star",
    "heart",
    "diamond",
    "hexagon",
    "oval",
  ];
  const COLORS = [
    ["red", "#e02020"],
    ["orange", "#ff8c00"],
    ["yellow", "#ffd800"],
    ["green", "#1fab45"],
    ["blue", "#1f66e5"],
    ["purple", "#7433cf"],
    ["pink", "#f9459d"],
  ];

  // ---------- sound and speech ----------
  let audio = null;
  let muted = store.get("shape-match-muted", "0") === "1";
  let talking = store.get("shape-match-voice", "1") === "1";

  function tone(freq, duration = 0.3, type = "sine", volume = 0.15, delay = 0) {
    if (muted) return;
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const t = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + duration);
    } catch {
      // no audio
    }
  }

  function boing() {
    if (muted) return;
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      const t = audio.currentTime;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(300, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.3);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    } catch {
      // no audio
    }
  }

  let utterance = null;
  let speechReady = false;
  function say(text) {
    if (muted || !talking || !("speechSynthesis" in window)) return;
    try {
      if (speechSynthesis.speaking || speechSynthesis.pending) {
        speechSynthesis.cancel();
      }
      // iOS can leave the queue paused after an interruption (a call, the
      // screen locking), which silently swallows everything after it.
      speechSynthesis.resume();
      // Keep a reference: Safari can drop an utterance that gets
      // garbage-collected before it finishes.
      utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.9;
      utterance.pitch = 1.2;
      speechSynthesis.speak(utterance);
    } catch {
      // no speech
    }
  }

  function updateButtons() {
    muteBtn.textContent = muted ? "🔇" : "🔊";
    muteBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
    voiceBtn.textContent = talking ? "🗣️" : "🤐";
    voiceBtn.setAttribute(
      "aria-label",
      talking ? "Turn off talking" : "Turn on talking",
    );
  }
  function stopTalking() {
    try {
      speechSynthesis.cancel();
    } catch {
      // no speech
    }
  }
  muteBtn.addEventListener("click", () => {
    muted = !muted;
    store.set("shape-match-muted", muted ? "1" : "0");
    updateButtons();
    if (muted) stopTalking();
    else tone(660, 0.15); // confirm straight away, mid-game too
  });
  voiceBtn.addEventListener("click", () => {
    talking = !talking;
    store.set("shape-match-voice", talking ? "1" : "0");
    if (talking && muted) {
      // Talking is a sound, so turning it on turns the sound back on too.
      muted = false;
      store.set("shape-match-muted", "0");
    }
    updateButtons();
    if (!talking) {
      stopTalking();
      return;
    }
    // Speak right away, from this tap. That confirms it works, and on an
    // iPhone it is what allows the game to talk again mid-game.
    say("Talking is on!");
  });

  // ---------- level state ----------
  let width = 0;
  let height = 0;
  let top = 0;
  // Always start at level 1: siblings share the device.
  let level = 1;
  let targets = []; // { shape, slot }
  let pieces = []; // { shape, color, colorName, slot, state, x, y, ... }
  let layout = { targets: [], tray: [], r: 40 };
  let drag = null;
  let doneTimer = 0;
  const scene = createScene(
    canvas,
    COLORS.map(([, color]) => color),
  );

  const shapesForLevel = (n) => Math.min(SHAPE_ORDER.length, n + 2);

  function newLevel(arriving) {
    levelEl.textContent = `Level ${level}`;
    const count = shapesForLevel(level);
    // Introduce new shapes in order, but mix which ones appear on later levels.
    const pool = SHAPE_ORDER.slice(0, Math.min(SHAPE_ORDER.length, count + 1));
    const shapes = shuffle(pool).slice(0, count);
    const colors = shuffle(COLORS);
    targets = shapes.map((shape, i) => ({ shape, slot: i }));
    const traySlots = shuffle(shapes.map((_, i) => i));
    pieces = shapes.map((shape, i) => ({
      shape,
      colorName: colors[i % colors.length][0],
      color: colors[i % colors.length][1],
      slot: traySlots[i],
      state: "tray", // tray | drag | placed | back
      x: 0,
      y: 0,
      wiggle: 0,
    }));
    computeLayout();
    for (const p of pieces) {
      const home = layout.tray[p.slot];
      p.x = home.x;
      p.y = home.y;
    }
    showLevel(arriving);
  }

  function showLevel(arriving) {
    const hint = level <= 2;
    scene.showLevel({ pieces, targets, layout, top, hint, arriving });
  }

  // Grid positions for n items inside a box.
  function grid(n, box) {
    const cols = Math.min(n, box.w > box.h * 1.4 ? 4 : 3);
    const rows = Math.ceil(n / cols);
    const cell = Math.min(box.w / cols, box.h / rows);
    const place = (spacing) => {
      const cw = Math.min(box.w / cols, spacing);
      const ch = Math.min(box.h / rows, spacing);
      return Array.from({ length: n }, (_, i) => {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, n - row * cols);
        return {
          x: box.x + box.w / 2 + cw * ((i % cols) - (inRow - 1) / 2),
          y: box.y + box.h / 2 + ch * (row - (rows - 1) / 2),
        };
      });
    };
    return { cell, place };
  }

  function computeLayout() {
    const n = targets.length;
    const h = height - top;
    const t = grid(n, { x: 0, y: top, w: width, h: h * 0.56 });
    const b = grid(n, { x: 0, y: top + h * 0.6, w: width, h: h * 0.4 });
    const r = Math.max(26, Math.min(t.cell, b.cell, 220) * 0.32);
    layout = { targets: t.place(r * 3.4), tray: b.place(r * 3.4), r };
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    top = bar.offsetHeight;
    scene.resize({ width, height, dpr });
    if (targets.length) {
      computeLayout();
      for (const p of pieces) {
        if (p.state === "tray" || p.state === "back")
          Object.assign(p, layout.tray[p.slot]);
      }
      showLevel(false);
    }
  }
  window.addEventListener("resize", resize);

  // ---------- input ----------
  function pos(ev) {
    const rect = canvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }

  canvas.addEventListener("pointerdown", (ev) => {
    if (drag || doneTimer > 0 || !scene.isStill()) return;
    const p = pos(ev);
    let found = null;
    let best = Infinity;
    for (const piece of pieces) {
      if (piece.state !== "tray" && piece.state !== "back") continue;
      const d = Math.hypot(piece.x - p.x, piece.y - p.y);
      if (d < layout.r * 1.4 && d < best) {
        found = piece;
        best = d;
      }
    }
    if (!found) return;
    ev.preventDefault();
    canvas.setPointerCapture(ev.pointerId);
    found.state = "drag";
    drag = {
      piece: found,
      id: ev.pointerId,
      dx: found.x - p.x,
      dy: found.y - p.y,
    };
    // Draw the dragged piece on top.
    pieces.splice(pieces.indexOf(found), 1);
    pieces.push(found);
    tone(660, 0.12, "triangle", 0.1);
  });

  canvas.addEventListener("pointermove", (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const p = pos(ev);
    drag.piece.x = p.x + drag.dx;
    drag.piece.y = p.y + drag.dy;
  });

  function drop(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    const piece = drag.piece;
    drag = null;
    const r = layout.r;
    const match = targets.find((t) => t.shape === piece.shape);
    const spot = layout.targets[match.slot];
    if (Math.hypot(spot.x - piece.x, spot.y - piece.y) < r * 1.3) {
      piece.state = "placed";
      piece.x = spot.x;
      piece.y = spot.y;
      tone(784, 0.15, "triangle", 0.15);
      tone(1047, 0.3, "triangle", 0.15, 0.1);
      say(`${piece.colorName} ${piece.shape}!`);
      if (pieces.every((p) => p.state === "placed")) levelDone();
      return;
    }
    // Dropped on the wrong outline: wiggle and slide back home.
    const wrong = targets.some((t) => {
      const s = layout.targets[t.slot];
      return Math.hypot(s.x - piece.x, s.y - piece.y) < r * 1.3;
    });
    if (wrong) {
      boing();
      say(`Find the ${piece.shape}!`);
    }
    piece.state = "back";
    piece.wiggle = wrong ? 0.4 : 0;
  }
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);
  canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());

  const PRAISE = [
    "Great job!",
    "You did it!",
    "Awesome!",
    "Super!",
    "Way to go!",
  ];

  function levelDone() {
    doneTimer = 2.8;
    setTimeout(
      () => say(PRAISE[Math.floor(Math.random() * PRAISE.length)]),
      600,
    );
    [523, 659, 784, 1047].forEach((f, i) =>
      tone(f, 0.35, "triangle", 0.15, 0.25 + i * 0.12),
    );
    scene.celebrate(reducedMotion.matches);
  }

  startBtn.addEventListener("click", () => {
    overlay.hidden = true;
    guardHistory();
    scene.start();
    say("Match the shapes!");
  });

  // ---------- loop ----------
  function update(dt) {
    for (const p of pieces) {
      p.wiggle = Math.max(0, p.wiggle - dt);
      if (p.state === "back") {
        const home = layout.tray[p.slot];
        const k = Math.min(1, dt * 10);
        p.x += (home.x - p.x) * k;
        p.y += (home.y - p.y) * k;
        if (Math.hypot(home.x - p.x, home.y - p.y) < 1) {
          p.state = "tray";
          p.x = home.x;
          p.y = home.y;
        }
      } else if (p.state === "placed") {
        const t = targets.find((tt) => tt.shape === p.shape);
        Object.assign(p, {
          x: layout.targets[t.slot].x,
          y: layout.targets[t.slot].y,
        });
      }
    }
    if (doneTimer > 0) {
      doneTimer -= dt;
      if (doneTimer <= 0) {
        level++;
        newLevel(true);
      }
    }
  }

  let last = performance.now();
  function frame(now) {
    const elapsed = (now - last) / 1000;
    const dt = Math.min(0.05, elapsed);
    last = now;
    update(dt);
    scene.render(pieces, elapsed, dt, reducedMotion.matches);
    requestAnimationFrame(frame);
  }

  updateButtons();
  resize();
  newLevel(false);
  startBtn.disabled = false;
  startBtn.textContent = "Play";
  startBtn.focus({ preventScroll: true });
  requestAnimationFrame(frame);

  // ---------- touch-screen kid-proofing ----------
  // Little hands tap fast and start swipes at the very edge of the screen. On
  // an iPhone that zooms the page, or swipes back through history mid-game.
  // style.css also sets `touch-action: manipulation` to stop double-tap zoom.
  let lastTouchEnd = 0;
  document.addEventListener(
    "touchend",
    (ev) => {
      // A second tap within 350 ms is a double tap: don't let it zoom. Links
      // and buttons are left alone so they still click.
      const onControl = ev.target.closest?.("a, button");
      if (ev.timeStamp - lastTouchEnd < 350 && !onControl) ev.preventDefault();
      lastTouchEnd = ev.timeStamp;
    },
    { passive: false },
  );
  // Safari's pinch zoom.
  document.addEventListener("gesturestart", (ev) => ev.preventDefault());
  document.addEventListener(
    "touchstart",
    (ev) => {
      // Safari's back/forward swipe starts with a touch at the very edge.
      const x = ev.touches[0]?.clientX ?? window.innerWidth / 2;
      const atEdge = x < 24 || x > window.innerWidth - 24;
      if (atEdge && !ev.target.closest?.("a, button")) ev.preventDefault();
    },
    { passive: false },
  );

  // Once a game starts, a back swipe that still gets through lands back on the
  // game instead of leaving it. The ← link still leaves.
  let guardingHistory = false;
  function guardHistory() {
    if (guardingHistory) return;
    guardingHistory = true;
    try {
      history.pushState({ inGame: true }, "");
      window.addEventListener("popstate", () =>
        history.pushState({ inGame: true }, ""),
      );
    } catch {
      // history unavailable
    }
  }

  // iPhones only let sound start from a finished tap (touchend or click), not
  // from pointerdown, so wake the audio on every finished tap and key press.
  function wakeAudio() {
    if (muted) return;
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state !== "running") audio.resume();
    } catch {
      // no audio
    }
    // Speech has the same rule: the first words must come from a finished tap.
    if (!speechReady && "speechSynthesis" in window) {
      speechReady = true;
      try {
        const u = new SpeechSynthesisUtterance(" ");
        u.volume = 0;
        speechSynthesis.speak(u);
      } catch {
        // no speech
      }
    }
  }
  for (const type of ["touchend", "click", "keydown"]) {
    document.addEventListener(type, wakeAudio, true);
  }
}

Promise.all([
  import("./scene/scene.js"),
  document.fonts.load("700 100px 'Roboto Mono'"),
])
  .then(([{ createScene }]) => initGame(createScene))
  .catch((err) => {
    console.error("Shape Match could not start:", err);
    document.getElementById("how-to").textContent =
      "The 3D graphics could not start. Try reloading the page.";
    document.getElementById("start-btn").textContent = "Unavailable";
  });
