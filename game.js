(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const CELL = 20,
    ROUND_TIME = 60;
  let COLS = 48,
    ROWS = 30;

  const DRIFT_EVERY = 6,
    HOSTILE_MOVE_CHANCE = 0.18;
  const CHERRY_COOLDOWN = 15.0,
    CHERRY_FIRST = 4.0;
  const CELEBRATION_TIME = 6.0,
    CANNIBAL_BITE_COOLDOWN = 1.0,
    CANNIBAL_STEAL = 3,
    CANNIBAL_STUN = 1.2;
  const BOUNCE_TILES = 2.6,
    BOUNCE_DECAY = 7.5,
    SCRAP_SLOW = 0.28;
  const SPRINT_DURATION = 3.0,
    WALL_HIT_REWARD_EVERY = 3,
    WALL_HIT_BONUS = 5;
  const NIGHTMARE_INTERVAL = 0.055;
  const BOMB_SCRAPS_PER_CHARGE = 4;
  const BOMB_COOLDOWN = 3.0;
  const BOMB_FUSE = 12.0;
  const BOMB_RADIUS = 2;
  const BOMB_STUN = 1.0;
  const BOMB_DAMAGE = 2;

  const TELEMETRY_URL =
    "https://script.google.com/macros/s/AKfycbxJfmgldBK-EE47IEXcNM-uNJQsLJeqvdJ_KPQEsEBJHtJU5W_6LD4pw6-MEKDu2aZ9iQ/exec";
  const GAME_VERSION = "v7.5.5"; // la version
  document.title = `Life Harvest ${GAME_VERSION} — Arenas, Mapa Aleatorio, BFS + Sprint, Minas & Wrap`;

  document.querySelectorAll("[data-game-version]").forEach((element) => {
    element.textContent = GAME_VERSION;
  });

  let runId = "",
    inputUsed = "unknown",
    bonusSack = null, // { x, y, pulse: 0 }
    bonusSackSpawned = false;
  let wineBottle = null,
    wineSpawned = false,
    dizzyTimer = 0, // cuenta hasta 1 segundo
    dizzyMode = 0; // 0..3: distintas transformaciones de dirección

  const roundStats = {
    stunHits: 0,
    cherriesJ1: 0,
    cherriesBot: 0,
    bombsJ1: 0,
    bombsBot: 0,
    bonusSackTaken: 0, // 1 = J1, -1 = Bot, 0 = nadie
    bonusSackGain: 0, // +pts si J1, -pts si Bot
    wineTaken: 0, // 1 = J1, -1 = Bot, 0 = nadie
  };

  // === Declaradas arriba para evitar ReferenceError (TDZ) en clearInputs() ===
  const keys = {};
  let joyPointerId = null,
    joyOriginX = 0,
    joyOriginY = 0,
    joyDx = 0,
    joyDy = 0,
    activeDpadPointerId = null;
  const fJoy = document.getElementById("floatingJoy");
  const fKnob = document.getElementById("floatingKnob");
  const wrap = document.getElementById("wrap");
  const bombHintEl = document.getElementById("bombHint");
  let bombHintShown = false;
  let bombHintTimer = 0;

  function clearInputs() {
    joyPointerId = null;
    activeDpadPointerId = null;
    joyDx = 0;
    joyDy = 0;
    if (fJoy) fJoy.classList.remove("visible");
    if (fKnob) fKnob.style.transform = "translate(0,0)";
    for (const k of Object.keys(keys)) keys[k] = false;
  }

  function showBombHint() {
    if (bombHintShown || !bombHintEl) return;
    bombHintShown = true;
    const isMobile = getDeviceType() === "mobile";
    bombHintEl.textContent = isMobile
      ? "💣 Un toque planta; doble toque detona"
      : "💣 Pulsá B para plantar la mina";
    bombHintEl.classList.remove("hidden");
    bombHintTimer = 6.0;
  }

  function hideBombHint() {
    bombHintTimer = 0;
    if (bombHintEl) bombHintEl.classList.add("hidden");
  }

  function createTelemetryId() {
    return (
      globalThis.crypto?.randomUUID?.() ||
      `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  }
  function getPlayerId() {
    let id = localStorage.getItem("lh-player-id");
    if (!id) {
      id = createTelemetryId();
      localStorage.setItem("lh-player-id", id);
    }
    return id;
  }
  function getDeviceType() {
    const ua = navigator.userAgent;
    const isMobile =
      /Android|iPhone|iPad|iPod/i.test(ua) ||
      (/Macintosh/.test(ua) && navigator.maxTouchPoints > 0);
    return isMobile ? "mobile" : "desktop";
  }

  function getOrientation() {
    return window.innerHeight > window.innerWidth ? "portrait" : "landscape";
  }
  function enviarMetricas(payload) {
    if (!TELEMETRY_URL || TELEMETRY_URL.includes("PEGÁ_ACÁ")) return;
    fetch(TELEMETRY_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }

  const UPGRADE_DEF = {
    core: {
      name: "🌀 Núcleo de Recolección",
      desc: "Fusiona imán + combo: +radio de atracción y +0.4s de ventana de combo por nivel.",
      max: 3,
      costs: [70, 150, 280],
    },
    shield: {
      name: "🛡 Escudo Anti-Roja",
      desc: "Bloquea 1 choque con hostil por nivel sin aturdirte.",
      max: 2,
      costs: [80, 200],
    },
    cherryEco: {
      name: "🍒 Eco de Cereza",
      desc: "Extiende el Modo Caníbal (+2s por nivel).",
      max: 3,
      costs: [70, 150, 300],
    },
  };
  const SKIN_DEF = [
    { id: "default", name: "Clásico", desc: "Aspecto neón original.", cost: 0 },
    {
      id: "cyber",
      name: "Cyberpunk",
      desc: "Aura y contorno magenta/cian brillante.",
      cost: 120,
    },
    {
      id: "gameboy",
      name: "LCD Verde",
      desc: "Paleta retro monocromática verde en el mapa.",
      cost: 250,
    },
    {
      id: "crown",
      name: "Corona Dorada",
      desc: "Corona animada sobre J1 y más celebración.",
      cost: 400,
    },
  ];
  const DEFAULT_SAVE = {
    bio: 0,
    totalGames: 0,
    totalWins: 0,
    totalScraps: 0,
    record: null,
    upgrades: { core: 0, shield: 0, cherryEco: 0 },
    skins: ["default"],
    activeSkin: "default",
    firstVisitDone: false,
    tutorialDone: false,
    wrapEdges: false,
  };

  function loadSave() {
    try {
      const raw = JSON.parse(localStorage.getItem("lh-save") || "null");
      if (!raw) return structuredClone(DEFAULT_SAVE);
      const oldMag = raw.upgrades?.magnet || 0;
      const oldCombo = raw.upgrades?.comboTime || 0;
      const mergedCore = Math.min(3, Math.max(oldMag, oldCombo));
      return {
        ...DEFAULT_SAVE,
        ...raw,
        upgrades: {
          core: raw.upgrades?.core ?? mergedCore,
          shield: raw.upgrades?.shield || 0,
          cherryEco: raw.upgrades?.cherryEco || 0,
        },
        skins: Array.isArray(raw.skins) ? raw.skins : ["default"],
        wrapEdges: Boolean(raw.wrapEdges),
      };
    } catch {
      return structuredClone(DEFAULT_SAVE);
    }
  }
  function writeSave() {
    localStorage.setItem("lh-save", JSON.stringify(save));
  }
  let save = loadSave();

  let wrapEdges = save.wrapEdges;
  const wrapToggle = document.getElementById("wrapToggle");
  wrapToggle.checked = wrapEdges;

  function applyWrapClass() {
    document.body.classList.toggle("wrap-on", wrapEdges);
  }
  applyWrapClass();
  wrapToggle.onchange = () => {
    wrapEdges = wrapToggle.checked;
    save.wrapEdges = wrapEdges;
    writeSave();
    applyWrapClass();
    if (!running) {
      initGrid();
      draw();
    }
  };

  let padMode = localStorage.getItem("lh-pad-mode") || "dpad";
  const padSelect = document.getElementById("padSelect");
  const dpadEl = document.querySelector(".dpad");

  function applyPadMode() {
    if (padSelect) padSelect.value = padMode;
    if (dpadEl) dpadEl.style.display = padMode === "dpad" ? "grid" : "none";
    clearInputs();
  }

  if (padSelect) {
    padSelect.onchange = () => {
      padMode = padSelect.value;
      localStorage.setItem("lh-pad-mode", padMode);
      applyPadMode();
    };
  }
  applyPadMode();

  let tutorial = {
    active: false,
    step: 0,
    moveProgress: 0,
    scrapProgress: 0,
    cherryDone: false,
  };
  function startTutorial() {
    if (save.tutorialDone) return;
    tutorial = {
      active: true,
      step: 0,
      moveProgress: 0,
      scrapProgress: 0,
      cherryDone: false,
    };
    renderTutorialHud();
    document.getElementById("tutorialHud").classList.add("visible");
  }
  function finishTutorial(skipped = false) {
    tutorial.active = false;
    save.tutorialDone = true;
    writeSave();
    document.getElementById("tutorialHud").classList.remove("visible");
    if (!skipped)
      addFloat(p1.x, p1.y - 1, "¡TUTORIAL LISTO!", cssVar("--cell"));
  }
  function advanceTutorialTo(step) {
    if (!tutorial.active || step <= tutorial.step) return;
    tutorial.step = step;
    renderTutorialHud();
    if (tutorial.step >= 3) finishTutorial();
  }
  function renderTutorialHud() {
    const els = [
      [document.getElementById("tut1"), document.getElementById("tutDot1"), 0],
      [document.getElementById("tut2"), document.getElementById("tutDot2"), 1],
      [document.getElementById("tut3"), document.getElementById("tutDot3"), 2],
    ];
    els.forEach(([el, dot, idx]) => {
      el.classList.remove("done", "active");
      dot.textContent = idx + 1;
      if (tutorial.step > idx) {
        el.classList.add("done");
        dot.textContent = "✓";
      } else if (tutorial.step === idx) el.classList.add("active");
    });
  }

  function getComboWindow(p) {
    return p === p1 ? 1.5 + (save.upgrades.core || 0) * 0.4 : 1.5;
  }
  function getCannibalDuration(p) {
    return p === p1 ? 8.0 + (save.upgrades.cherryEco || 0) * 2.0 : 8.0;
  }
  function calcBioReward({ scraps, score, won, mode, isNewRecord }) {
    const base = Math.floor(scraps / 3) + Math.floor(score / 15);
    const winBonus = !won
      ? 0
      : mode === "bot-nightmare"
        ? 45
        : mode === "bot-hard"
          ? 30
          : mode === "bot-med"
            ? 15
            : 8;
    const recordBonus = isNewRecord ? 15 : 0;
    const nightmareMult = mode === "bot-nightmare" ? 1.5 : 1;
    const total = Math.round((base + winBonus + recordBonus) * nightmareMult);
    return { total, base, winBonus, recordBonus, nightmareMult };
  }

  let grid = [],
    nextGrid = [],
    scrapLife = [],
    nextScrapLife = [];
  let particles = [],
    floats = [],
    rings = [];
  let running = false,
    paused = false,
    timeLeft = ROUND_TIME,
    lastTick = 0,
    lastFrame = 0;
  let shake = 0,
    flash = 0,
    muted = false,
    mode = "bot-med",
    arena = "random",
    hunterMode = "none";
  let currentPhase = 1,
    bannerText = "",
    bannerTimer = 0;
  let autoAttack = true,
    audioCtx = null,
    conwayGen = 0,
    gliderTimer = 0;
  let cherry = { x: -1, y: -1, cooldown: CHERRY_FIRST, active: false };
  let bombs = [];
  let celebration = { active: false, timer: 0, winner: null };
  let lastRewardInfo = null;

  const p1 = {
    x: 8,
    y: 15,
    score: 0,
    combo: 0,
    comboCount: 0,
    comboTimer: 0,
    stun: 0,
    atkCd: 0,
    color: "#00e5ff",
    maxCombo: 0,
    kills: 0,
    scraps: 0,
    cannibalTimer: 0,
    biteCd: 0,
    bites: 0,
    shields: 0,
    rvx: 0,
    rvy: 0,
    bounceAccX: 0,
    bounceAccY: 0,
    spin: 0,
    sprintTimer: 0,
    wallHits: 0,
    wallBonusCount: 0,
    bombAmmo: 0,
    bombCd: 0,
  };
  const p2 = {
    x: 39,
    y: 15,
    score: 0,
    combo: 0,
    comboCount: 0,
    comboTimer: 0,
    stun: 0,
    atkCd: 0,
    color: "#ff6b4a",
    maxCombo: 0,
    kills: 0,
    scraps: 0,
    cannibalTimer: 0,
    biteCd: 0,
    bites: 0,
    shields: 0,
    rvx: 0,
    rvy: 0,
    bounceAccX: 0,
    bounceAccY: 0,
    spin: 0,
    sprintTimer: 0,
    wallHits: 0,
    wallBonusCount: 0,
    bombAmmo: 0,
    bombCd: 0,
  };

  function cssVar(n) {
    return getComputedStyle(document.documentElement)
      .getPropertyValue(n)
      .trim();
  }
  function vibrate(pattern) {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) {}
  }

  // Congela COLS/ROWS durante una partida activa o celebración
  function detectOrientationGrid() {
    if (running || celebration.active) return;
    const isPortrait = window.innerHeight > window.innerWidth;
    const newCols = isPortrait ? 30 : 48,
      newRows = isPortrait ? 48 : 30;
    if (newCols !== COLS || newRows !== ROWS) {
      COLS = newCols;
      ROWS = newRows;
      initGrid();
    }
  }

  function applyHunterColors() {
    document.body.classList.remove("mode-hunter-p1", "mode-hunter-p2");
    if (hunterMode === "p1") {
      document.body.classList.add("mode-hunter-p1");
      p1.color = cssVar("--hunter");
      p2.color = cssVar("--muted");
    } else if (hunterMode === "p2") {
      document.body.classList.add("mode-hunter-p2");
      p1.color = cssVar("--muted");
      p2.color = cssVar("--hunter");
    } else {
      p1.color = cssVar("--p1");
      p2.color = cssVar("--p2");
    }
  }

  let isLight = localStorage.getItem("lh-theme") === "light";
  function applyTheme() {
    document.body.classList.toggle(
      "light",
      isLight && save.activeSkin !== "gameboy",
    );
    document.body.classList.toggle(
      "skin-gameboy",
      save.activeSkin === "gameboy",
    );
    document.getElementById("themeBtn").textContent = isLight
      ? "☀️ Claro"
      : "🌙 Oscuro";
    document.getElementById("themeFooterBtn").textContent = isLight
      ? "☀️"
      : "🌙";
    applyHunterColors();
    draw();
  }
  function toggleTheme() {
    isLight = !isLight;
    localStorage.setItem("lh-theme", isLight ? "light" : "dark");
    applyTheme();
  }

  function renderBioAndRecord() {
    document.getElementById("menuBio").textContent = `🪙 Biomasa: ${save.bio}`;
    document.getElementById("labBio").textContent = `🪙 Biomasa: ${save.bio}`;
    const r = save.record;
    document.getElementById("recordBox").innerHTML = r
      ? `🏆 Récord: <b>${r.score} pts</b> · combo x${r.combo} · ${r.scraps} restos<br>Partidas: <b>${save.totalGames}</b> · Victorias: <b>${save.totalWins}</b>`
      : `Récord: <b>—</b> · Partidas: <b>${save.totalGames}</b>`;
  }

  function renderLab() {
    renderBioAndRecord();
    const uWrap = document.getElementById("labUpgrades");
    uWrap.innerHTML = "";
    Object.entries(UPGRADE_DEF).forEach(([key, def]) => {
      const lvl = save.upgrades[key] || 0;
      const isMax = lvl >= def.max;
      const cost = isMax ? 0 : def.costs[lvl];
      const card = document.createElement("div");
      card.className = "lab-card";
      card.innerHTML = `
        <div><h3>${def.name}</h3><p>${def.desc}</p></div>
        <div><div class="lab-lvl">Nivel ${lvl}/${def.max}</div>
        <button ${isMax || save.bio < cost ? "disabled" : ""}>${isMax ? "MÁXIMO" : `Mejorar (${cost}🪙)`}</button></div>`;
      card.querySelector("button").onclick = () => {
        if (isMax || save.bio < cost) return;
        save.bio -= cost;
        save.upgrades[key] = lvl + 1;
        writeSave();
        beep(660, 0.1, "triangle", 0.08, 990);
        renderLab();
      };
      uWrap.appendChild(card);
    });

    const sWrap = document.getElementById("labSkins");
    sWrap.innerHTML = "";
    SKIN_DEF.forEach((sk) => {
      const owned = save.skins.includes(sk.id);
      const active = save.activeSkin === sk.id;
      const card = document.createElement("div");
      card.className = "lab-card";
      card.innerHTML = `
        <div><h3>🎨 ${sk.name}</h3><p>${sk.desc}</p></div>
        <button class="${active ? "primary" : ""}" ${!owned && save.bio < sk.cost ? "disabled" : ""}>
          ${active ? "EQUIPADA" : owned ? "Equipar" : `Comprar (${sk.cost}🪙)`}
        </button>`;
      card.querySelector("button").onclick = () => {
        if (active) return;
        if (!owned) {
          if (save.bio < sk.cost) return;
          save.bio -= sk.cost;
          save.skins.push(sk.id);
          beep(740, 0.12, "sine", 0.09, 1080);
        }
        save.activeSkin = sk.id;
        writeSave();
        applyTheme();
        renderLab();
      };
      sWrap.appendChild(card);
    });
  }

  function resizeCanvas() {
    detectOrientationGrid();
    const rect = wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(1, rect.width),
      cssH = Math.max(1, rect.height);
    const targetRatio = COLS / ROWS;
    let drawW = cssW,
      drawH = cssW / targetRatio;
    if (drawH > cssH) {
      drawH = cssH;
      drawW = cssH * targetRatio;
    }
    canvas.style.width = `${drawW}px`;
    canvas.style.height = `${drawH}px`;
    canvas.width = Math.round(drawW * dpr);
    canvas.height = Math.round(drawH * dpr);
    ctx.setTransform(
      canvas.width / (COLS * CELL),
      0,
      0,
      canvas.height / (ROWS * CELL),
      0,
      0,
    );
    canvas.style.left = `${(cssW - drawW) / 2}px`;
    canvas.style.top = `${(cssH - drawH) / 2}px`;
  }
  window.addEventListener("resize", () => {
    resizeCanvas();
    draw();
  });
  window.addEventListener("orientationchange", () => {
    clearInputs();
    setTimeout(() => {
      resizeCanvas();
      draw();
    }, 180);
  });
  window.addEventListener("blur", clearInputs);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearInputs();
  });
  if (window.ResizeObserver)
    new ResizeObserver(() => {
      resizeCanvas();
      draw();
    }).observe(wrap);

  function initAudio() {
    if (!audioCtx)
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  }
  function beep(freq, dur = 0.08, type = "square", vol = 0.06, slide = null) {
    if (muted || !audioCtx) return;
    const osc = audioCtx.createOscillator(),
      gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    if (slide)
      osc.frequency.exponentialRampToValueAtTime(
        slide,
        audioCtx.currentTime + dur,
      );
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + dur);
  }
  function bounceSfx(i = 1) {
    beep(120, 0.16, "sawtooth", 0.09 * i, 55);
    setTimeout(() => beep(180, 0.08, "square", 0.06 * i, 70), 30);
    vibrate(30);
  }
  function victorySfx() {
    [523, 659, 784, 1046].forEach((f, i) =>
      setTimeout(() => beep(f, 0.15, "triangle", 0.09, f * 1.02), i * 110),
    );
    vibrate([40, 40, 80]);
  }
  function phaseSfx(p) {
    if (p === 2) {
      beep(320, 0.14, "sawtooth", 0.07, 480);
      vibrate(35);
    } else if (p === 3) {
      [440, 587, 880].forEach((f, i) =>
        setTimeout(() => beep(f, 0.12, "sawtooth", 0.08, f * 1.08), i * 90),
      );
      vibrate([45, 30, 60]);
    }
  }
  function sprintRewardSfx() {
    beep(540, 0.11, "triangle", 0.09, 980);
    setTimeout(() => beep(760, 0.12, "sine", 0.08, 1200), 60);
    vibrate([25, 20, 35]);
  }

  function gridDist(x1, y1, x2, y2) {
    let dx = Math.abs(x1 - x2),
      dy = Math.abs(y1 - y2);
    if (wrapEdges) {
      dx = Math.min(dx, COLS - dx);
      dy = Math.min(dy, ROWS - dy);
    }
    return dx + dy;
  }

  function makeZeroGrid() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  }

  function createRNG(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function ensureConnectivityBFS(grid, cols, rows, wrap = wrapEdges) {
    let start = null;
    let totalOpen = 0;

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (grid[y][x] === 0) {
          totalOpen++;
          if (!start) start = { x, y };
        }
      }
    }

    if (!start) return false;

    const visited = Array.from({ length: rows }, () => new Uint8Array(cols));
    const queue = [start];
    visited[start.y][start.x] = 1;
    let reached = 0;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    let head = 0;
    while (head < queue.length) {
      const { x, y } = queue[head++];
      reached++;

      for (const [dx, dy] of dirs) {
        let nx = x + dx;
        let ny = y + dy;

        if (wrap) {
          nx = (nx + cols) % cols;
          ny = (ny + rows) % rows;
        } else if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) {
          continue;
        }

        if (grid[ny][nx] === 0 && !visited[ny][nx]) {
          visited[ny][nx] = 1;
          queue.push({ x: nx, y: ny });
        }
      }
    }

    return reached === totalOpen;
  }

  function generateOrigamiArena(cols, rows, options = {}) {
    const {
      seed = Math.floor(Math.random() * 999999),
      density = 0.08,
      mode = "quad",
      wrap = wrapEdges,
      safeSpawns = [{ x: Math.floor(cols / 2), y: Math.floor(rows / 2), r: 3 }],
      maxAttempts = 12,
    } = options;

    const halfW = Math.ceil(cols / 2);
    const halfH = Math.ceil(rows / 2);

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const activeSeed = seed + attempt;
      const rng = createRNG(activeSeed);
      const g = Array.from({ length: rows }, () => new Uint8Array(cols));

      for (let y = 0; y < halfH; y++) {
        for (let x = 0; x < halfW; x++) {
          const onCenterSeam = x === halfW - 1 || y === halfH - 1;
          const p = onCenterSeam ? density * 0.4 : density;
          let isWall = rng() < p ? 1 : 0;

          if (mode === "octo" && x > y && y < halfW && x < halfH) {
            isWall = g[x][y];
          }

          const mx = cols - 1 - x;
          const my = rows - 1 - y;

          g[y][x] = isWall;
          g[y][mx] = isWall;
          g[my][x] = isWall;
          g[my][mx] = isWall;
        }
      }

      for (const sp of safeSpawns) {
        const r = sp.r ?? 1;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const sx = wrap ? (sp.x + dx + cols) % cols : sp.x + dx;
            const sy = wrap ? (sp.y + dy + rows) % rows : sp.y + dy;
            if (sx >= 0 && sx < cols && sy >= 0 && sy < rows) {
              g[sy][sx] = 0;
            }
          }
        }
      }

      if (ensureConnectivityBFS(g, cols, rows, wrap)) {
        const walls = [];
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            if (g[y][x] === 1) walls.push({ x, y });
          }
        }

        return { seed: activeSeed, mode, grid: g, walls };
      }
    }

    return {
      seed,
      mode: "empty-fallback",
      grid: Array.from({ length: rows }, () => new Uint8Array(cols)),
      walls: [],
    };
  }

  function stampArenaWalls() {
    if (arena === "open") return;
    const fillRect = (x0, y0, w, h) => {
      for (let y = y0; y < y0 + h; y++)
        for (let x = x0; x < x0 + w; x++) {
          if (x >= 0 && x < COLS && y >= 0 && y < ROWS) {
            grid[y][x] = 4;
            scrapLife[y][x] = 0;
          }
        }
    };
    const mx = Math.floor(COLS / 2),
      my = Math.floor(ROWS / 2);
    if (arena === "pillars") {
      const dx = Math.floor(COLS * 0.28),
        dy = Math.floor(ROWS * 0.28);
      fillRect(dx - 1, dy - 1, 3, 3);
      fillRect(COLS - dx - 2, dy - 1, 3, 3);
      fillRect(dx - 1, ROWS - dy - 2, 3, 3);
      fillRect(COLS - dx - 2, ROWS - dy - 2, 3, 3);
    } else if (arena === "corridor") {
      const yTop = Math.floor(ROWS * 0.34),
        yBot = Math.floor(ROWS * 0.66);
      fillRect(Math.floor(COLS * 0.28), yTop, Math.floor(COLS * 0.44), 2);
      fillRect(Math.floor(COLS * 0.28), yBot, Math.floor(COLS * 0.44), 2);
    } else if (arena === "fortress") {
      fillRect(mx - 6, my - 5, 4, 2);
      fillRect(mx + 2, my - 5, 4, 2);
      fillRect(mx - 6, my + 3, 4, 2);
      fillRect(mx + 2, my + 3, 4, 2);
      fillRect(mx - 6, my - 3, 2, 6);
      fillRect(mx + 4, my - 3, 2, 6);
    } else if (arena === "random") {
      const map = generateOrigamiArena(COLS, ROWS, {
        seed: Math.floor(Math.random() * 999999),
        density: 0.08,
        mode: "quad",
        wrap: wrapEdges,
        safeSpawns: [
          { x: mx, y: my, r: 4 },
          { x: 2, y: 2, r: 1 },
          { x: COLS - 3, y: ROWS - 3, r: 1 },
        ],
      });
      for (const w of map.walls) {
        grid[w.y][w.x] = 4;
        scrapLife[w.y][w.x] = 0;
      }
      window.lastOrigamiSeed = map.seed;

      // Suavizado: borra paredes aisladas (sin paredes vecinas)
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (grid[y][x] === 4) {
            let neighbors = 0;
            if (y > 0 && grid[y - 1][x] === 4) neighbors++;
            if (y < ROWS - 1 && grid[y + 1][x] === 4) neighbors++;
            if (x > 0 && grid[y][x - 1] === 4) neighbors++;
            if (x < COLS - 1 && grid[y][x + 1] === 4) neighbors++;
            if (neighbors === 0) grid[y][x] = 0;
          }
        }
      }
    }
  }

  function initGrid() {
    grid = makeZeroGrid();
    nextGrid = makeZeroGrid();
    scrapLife = makeZeroGrid();
    nextScrapLife = makeZeroGrid();
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++)
        if (Math.random() < 0.24) grid[y][x] = Math.random() < 0.06 ? 3 : 1;
    stampArenaWalls();
    clearArea(p1.x, p1.y, 2);
    clearArea(p2.x, p2.y, 2);
  }
  function clearArea(cx, cy, r) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const nx = cx + dx,
          ny = cy + dy;
        if (
          nx >= 0 &&
          nx < COLS &&
          ny >= 0 &&
          ny < ROWS &&
          grid[ny][nx] !== 4
        ) {
          grid[ny][nx] = 0;
          scrapLife[ny][nx] = 0;
        }
      }
  }
  function spawnParticles(x, y, color, count = 6, power = 1) {
    for (let i = 0; i < count; i++)
      particles.push({
        x: x * CELL + CELL / 2,
        y: y * CELL + CELL / 2,
        vx: (Math.random() - 0.5) * 160 * power,
        vy: (Math.random() - 0.5) * 160 * power,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        color,
        size: 2.5 + Math.random() * 4,
      });
  }
  function addFloat(x, y, text, color) {
    floats.push({
      x: x * CELL + CELL / 2,
      y: y * CELL,
      text,
      color,
      life: 0.9,
    });
  }
  function addRing(x, y, color, maxR = 1.6) {
    rings.push({
      x: x * CELL + CELL / 2,
      y: y * CELL + CELL / 2,
      r: 0.2,
      maxR: maxR * CELL,
      life: 0.45,
      maxLife: 0.45,
      color,
    });
  }

  function stepConway() {
    const pressure = 1 - timeLeft / ROUND_TIME;
    const hostileChance =
      (currentPhase === 1 ? 0.05 : currentPhase === 2 ? 0.11 : 0.16) +
      pressure * 0.06;
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        nextGrid[y][x] = grid[y][x] === 4 ? 4 : 0;
        nextScrapLife[y][x] = 0;
      }
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const cur = grid[y][x];
        if (cur === 4) continue;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = (x + dx + COLS) % COLS,
              ny = (y + dy + ROWS) % ROWS;
            if (grid[ny][nx] === 1 || grid[ny][nx] === 3) n++;
          }
        if (cur === 1 || cur === 3) {
          if (n === 2 || n === 3)
            nextGrid[y][x] =
              cur === 3 || (pressure > 0.4 && Math.random() < 0.015) ? 3 : 1;
          else if (Math.random() < 0.35) {
            nextGrid[y][x] = 2;
            nextScrapLife[y][x] = 8.0;
          }
        } else if (cur === 2) {
          nextGrid[y][x] = 2;
          nextScrapLife[y][x] = scrapLife[y][x];
        } else {
          nextGrid[y][x] =
            n === 3 ? (Math.random() < hostileChance ? 3 : 1) : 0;
        }
      }
    [grid, nextGrid] = [nextGrid, grid];
    [scrapLife, nextScrapLife] = [nextScrapLife, scrapLife];
    conwayGen++;

    const hostiles = [];
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++)
        if (grid[y][x] === 3) hostiles.push({ x, y });
    for (const h of hostiles) {
      if (Math.random() > HOSTILE_MOVE_CHANCE) continue;
      const d1 = gridDist(h.x, h.y, p1.x, p1.y),
        d2 = gridDist(h.x, h.y, p2.x, p2.y);
      const t = d1 < d2 ? p1 : p2;
      let nx = h.x,
        ny = h.y;
      if (Math.abs(t.x - h.x) > Math.abs(t.y - h.y)) nx += Math.sign(t.x - h.x);
      else ny += Math.sign(t.y - h.y);
      nx = (nx + COLS) % COLS;
      ny = (ny + ROWS) % ROWS;
      if (grid[ny][nx] === 0) {
        grid[ny][nx] = 3;
        grid[h.y][h.x] = 0;
      }
    }
    if (conwayGen % DRIFT_EVERY === 0) {
      const [ddx, ddy] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ][Math.floor(Math.random() * 4)];
      const ng = makeZeroGrid(),
        ns = makeZeroGrid();
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++) if (grid[y][x] === 4) ng[y][x] = 4;
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++) {
          if (grid[y][x] === 4 || grid[y][x] === 0) continue;
          const tx = (x + ddx + COLS) % COLS,
            ty = (y + ddy + ROWS) % ROWS;
          if (ng[ty][tx] === 0) {
            ng[ty][tx] = grid[y][x];
            ns[ty][tx] = scrapLife[y][x];
          } else if (ng[y][x] === 0) {
            ng[y][x] = grid[y][x];
            ns[y][x] = scrapLife[y][x];
          }
        }
      grid = ng;
      scrapLife = ns;
    }
  }

  function spawnGlider() {
    const g = [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 1],
      [2, 2],
    ];
    const ox = Math.floor(Math.random() * Math.max(1, COLS - 6)) + 2;
    const oy = Math.floor(Math.random() * Math.max(1, ROWS - 6)) + 2;
    for (const [dr, dc] of g) {
      const r = (oy + dr) % ROWS,
        c = (ox + dc) % COLS;
      if (grid[r][c] === 0) grid[r][c] = 1;
    }
  }

  function spawnCherry() {
    if (cherry.active) return;
    for (let i = 0; i < 30; i++) {
      const x = Math.floor(Math.random() * (COLS - 4)) + 2;
      const y = Math.floor(Math.random() * (ROWS - 4)) + 2;
      if (grid[y][x] === 0) {
        cherry = { x, y, cooldown: CHERRY_COOLDOWN, active: true };
        return;
      }
    }
  }

  function spawnBonusSack() {
    if (bonusSackSpawned) return;
    for (let i = 0; i < 30; i++) {
      const x = Math.floor(Math.random() * (COLS - 4)) + 2;
      const y = Math.floor(Math.random() * (ROWS - 4)) + 2;
      if (grid[y][x] === 0 && Math.hypot(x - p1.x, y - p1.y) >= 6) {
        bonusSack = { x, y, pulse: 0 };
        bonusSackSpawned = true;
        return;
      }
    }
  }

  function spawnWineBottle() {
    if (wineSpawned) return;
    for (let i = 0; i < 30; i++) {
      const x = Math.floor(Math.random() * (COLS - 4)) + 2;
      const y = Math.floor(Math.random() * (ROWS - 4)) + 2;
      if (grid[y][x] === 0 && Math.hypot(x - p1.x, y - p1.y) >= 5) {
        wineBottle = { x, y };
        wineSpawned = true;
        return;
      }
    }
  }

  function tryPickCherry(p) {
    if (cherry.active && p.x === cherry.x && p.y === cherry.y) {
      cherry.active = false;
      cherry.cooldown = CHERRY_COOLDOWN;
      if (p === p1) roundStats.cherriesJ1++;
      else roundStats.cherriesBot++;
      p.cannibalTimer = getCannibalDuration(p);
      p.score += 1;
      spawnParticles(cherry.x, cherry.y, cssVar("--cherry"), 22, 1.4);
      addRing(cherry.x, cherry.y, cssVar("--cherry"), 2.2);
      addFloat(cherry.x, cherry.y, "¡CANÍBAL!", cssVar("--cherry"));
      beep(700, 0.15, "sine", 0.1, 1100);
      vibrate(50);
      flash = 0.5;
      if (p === p1 && tutorial.active && tutorial.step === 2) {
        tutorial.cherryDone = true;
        advanceTutorialTo(3);
      }
    }
  }

  function tryCannibalBite(att, vic) {
    if (att.cannibalTimer <= 0 || att.biteCd > 0 || att.stun > 0) return false;
    if (gridDist(att.x, att.y, vic.x, vic.y) > 1) return false;
    att.biteCd = CANNIBAL_BITE_COOLDOWN;
    vic.stun = CANNIBAL_STUN;
    vic.combo = 0;
    vic.comboCount = 0;
    vic.comboTimer = 0;
    vic.score = Math.max(0, vic.score - CANNIBAL_STEAL);
    att.score += CANNIBAL_STEAL;
    att.bites++;
    shake = 16;
    flash = 0.9;
    vibrate([60, 30, 80]);
    spawnParticles(vic.x, vic.y, cssVar("--cherry"), 24, 1.6);
    addRing(vic.x, vic.y, cssVar("--cherry"), 2.5);
    addFloat(vic.x, vic.y, "¡DEVORADO!", cssVar("--cherry"));
    bounceSfx(1.2);
    return true;
  }

  function hitHostile(p, nx, ny) {
    grid[ny][nx] = 0;
    if (p.shields > 0) {
      p.shields--;
      spawnParticles(nx, ny, "#00e5ff", 14, 1.3);
      addRing(nx, ny, "#00e5ff", 2.0);
      addFloat(nx, ny, "🛡 ESCUDO!", "#00e5ff");
      beep(620, 0.12, "triangle", 0.08, 360);
      vibrate(25);
    } else {
      p.stun = 0.9;
      if (p === p1) roundStats.stunHits++;
      p.combo = 0;
      p.comboCount = 0;
      p.comboTimer = 0;
      shake = 12;
      vibrate([40, 30, 50]);
      spawnParticles(nx, ny, cssVar("--hostile"), 16, 1.5);
      addRing(nx, ny, cssVar("--hostile"), 2.0);
      addFloat(nx, ny, "ATURDIDO!", cssVar("--hostile"));
      beep(130, 0.25, "sawtooth", 0.09, 60);
    }
  }

  function registerWallHit(p, dx, dy) {
    p.wallHits = (p.wallHits || 0) + 1;
    if (p.wallHits >= WALL_HIT_REWARD_EVERY) {
      p.wallHits = 0;
      p.score += WALL_HIT_BONUS;
      p.sprintTimer = SPRINT_DURATION;
      p.wallBonusCount = (p.wallBonusCount || 0) + 1;
      flash = Math.max(flash, 0.45);
      shake = Math.max(shake, 7);
      spawnParticles(p.x, p.y, cssVar("--scrap"), 14, 1.3);
      addRing(p.x, p.y, cssVar("--scrap"), 2.0);
      addFloat(p.x, p.y, `¡SPRINT +${WALL_HIT_BONUS}!`, cssVar("--scrap"));
      sprintRewardSfx();
      if (dx || dy) startBounce(p, -dx, -dy, BOUNCE_TILES * 1.6);
    }
  }

  function applyMagnet(p) {
    const lvl = save.upgrades.core || 0;
    if (p !== p1 || lvl <= 0) return;
    const lim = 0.9 + lvl * 0.35;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const nx = wrapEdges ? (p.x + dx + COLS) % COLS : p.x + dx;
        const ny = wrapEdges ? (p.y + dy + ROWS) % ROWS : p.y + dy;
        if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
        if (grid[ny][nx] === 2 && Math.hypot(dx, dy) <= lim)
          collectScrapAt(p, nx, ny);
      }
  }

  function hasTargetInRadius(p, r = 1) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        let nx = p.x + dx,
          ny = p.y + dy;
        if (wrapEdges) {
          nx = (nx + COLS) % COLS;
          ny = (ny + ROWS) % ROWS;
        } else if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
        if (grid[ny][nx] === 1 || grid[ny][nx] === 3) return true;
      }
    return false;
  }

  function attack(p) {
    if (p.atkCd > 0 || p.stun > 0) return;
    p.atkCd = 0.35;
    shake = Math.max(shake, 5);
    beep(240, 0.07, "sawtooth", 0.05, 90);
    const radius = p.cannibalTimer > 0 ? 2 : 1;
    let hits = 0;
    for (let dy = -radius; dy <= radius; dy++)
      for (let dx = -radius; dx <= radius; dx++) {
        let nx = p.x + dx,
          ny = p.y + dy;
        if (wrapEdges) {
          nx = (nx + COLS) % COLS;
          ny = (ny + ROWS) % ROWS;
        } else if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
        if (grid[ny][nx] === 1 || grid[ny][nx] === 3) {
          const isH = grid[ny][nx] === 3;
          grid[ny][nx] = 2;
          scrapLife[ny][nx] = 7.5;
          hits++;
          p.kills++;
          spawnParticles(
            nx,
            ny,
            isH ? cssVar("--hostile") : cssVar("--cell"),
            6,
            1.1,
          );
        }
      }
    if (hits > 0) {
      beep(420, 0.06, "triangle", 0.07, 620);
      vibrate(15);
    }
    if (p.cannibalTimer > 0) tryCannibalBite(p, p === p1 ? p2 : p1);
  }

  function collectScrapAt(p, x, y) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS || grid[y][x] !== 2)
      return false;
    grid[y][x] = 0;
    scrapLife[y][x] = 0;
    p.comboCount = (p.comboTimer > 0 ? p.comboCount || 0 : 0) + 1;
    if (p.comboCount >= 10) p.combo = 4;
    else if (p.comboCount >= 6) p.combo = 3;
    else if (p.comboCount >= 3) p.combo = 2;
    else p.combo = 1;
    p.comboTimer = getComboWindow(p);
    if (p.combo > p.maxCombo) p.maxCombo = p.combo;
    const pts =
      p.combo * (currentPhase === 3 ? 2 : 1) + (p.invertTimer > 0 ? 2 : 0);
    p.score += pts;
    p.scraps++;
    if (p.scraps % BOMB_SCRAPS_PER_CHARGE === 0) {
      p.bombAmmo = (p.bombAmmo || 0) + 1;
      addFloat(p.x, p.y - 1, "💣 +1", cssVar("--scrap"));
      beep(880, 0.06, "square", 0.05, 1320);
      if (p === p1) showBombHint();
    }
    spawnParticles(x, y, cssVar("--scrap"), 8, 1.0);
    addFloat(
      x,
      y,
      `+${pts}${p.invertTimer > 0 ? "🍷" : currentPhase === 3 ? "!" : ""}`,
      p.invertTimer > 0
        ? "#c084fc"
        : currentPhase === 3
          ? "#ffeb3b"
          : p.combo > 1
            ? cssVar("--scrap")
            : p.color,
    );
    beep(520 + p.combo * 110, 0.08, "sine", 0.07, 760 + p.combo * 110);
    if (p === p1 && tutorial.active) {
      tutorial.scrapProgress++;
      if (tutorial.step === 1 && tutorial.scrapProgress >= 3)
        advanceTutorialTo(2);
    }
    return true;
  }

  function plantBomb(p) {
    if ((p.bombAmmo || 0) <= 0) return false;
    if ((p.bombCd || 0) > 0) return false;
    if (grid[p.y][p.x] === 4) return false;
    if (bombs.some((b) => b.x === p.x && b.y === p.y)) return false;

    p.bombAmmo--;
    p.bombCd = BOMB_COOLDOWN;
    if (p === p1) {
      roundStats.bombsJ1++;
      hideBombHint();
    } else {
      roundStats.bombsBot++;
    }
    bombs.push({
      x: p.x,
      y: p.y,
      owner: p === p1 ? "p1" : "p2",
      fuse: BOMB_FUSE,
    });
    spawnParticles(p.x, p.y, cssVar("--scrap"), 8, 1.0);
    addRing(p.x, p.y, cssVar("--scrap"), 1.6);
    addFloat(p.x, p.y - 1, "💣 MINA", cssVar("--scrap"));
    beep(440, 0.06, "square", 0.06, 220);
    return true;
  }

  function explodeBomb(bomb, trigger) {
    const owner = bomb.owner === "p1" ? p1 : p2;
    const other = owner === p1 ? p2 : p1;

    for (let dy = -BOMB_RADIUS; dy <= BOMB_RADIUS; dy++) {
      for (let dx = -BOMB_RADIUS; dx <= BOMB_RADIUS; dx++) {
        if (dx * dx + dy * dy > BOMB_RADIUS * BOMB_RADIUS) continue;
        let nx = bomb.x + dx,
          ny = bomb.y + dy;
        if (wrapEdges) {
          nx = (nx + COLS) % COLS;
          ny = (ny + ROWS) % ROWS;
        } else if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
        const tile = grid[ny][nx];
        if (tile === 1 || tile === 3) {
          grid[ny][nx] = 2;
          scrapLife[ny][nx] = 7.5;
          owner.kills++;
          spawnParticles(
            nx,
            ny,
            tile === 3 ? cssVar("--hostile") : cssVar("--cell"),
            5,
            1.1,
          );
        } else if (tile === 4) {
          grid[ny][nx] = 2;
          scrapLife[ny][nx] = 7.5;
          owner.score += 1;
          owner.kills++;
          spawnParticles(nx, ny, cssVar("--wall"), 8, 1.4);
          addFloat(nx, ny, "¡ESTRUCTURA!", cssVar("--wall"));
        }
      }
    }

    const d = gridDist(other.x, other.y, bomb.x, bomb.y);
    if (d <= BOMB_RADIUS) {
      other.score = Math.max(0, other.score - BOMB_DAMAGE);
      other.stun = Math.max(other.stun, BOMB_STUN);
      other.combo = 0;
      other.comboCount = 0;
      other.comboTimer = 0;
      addFloat(other.x, other.y, `-${BOMB_DAMAGE}`, cssVar("--hostile"));
      spawnParticles(other.x, other.y, cssVar("--hostile"), 14, 1.4);
    }

    const dOwn = gridDist(owner.x, owner.y, bomb.x, bomb.y);
    if (dOwn <= BOMB_RADIUS) {
      owner.stun = Math.max(owner.stun, BOMB_STUN * 0.7);
      owner.combo = 0;
      owner.comboCount = 0;
      owner.comboTimer = 0;
      addFloat(owner.x, owner.y, "AUTODAÑO", cssVar("--hostile"));
    }

    shake = Math.max(shake, 14);
    flash = Math.max(flash, 0.8);
    addRing(bomb.x, bomb.y, cssVar("--scrap"), 2.6);
    addRing(bomb.x, bomb.y, "#ffffff", 1.8);
    beep(140, 0.18, "sawtooth", 0.12, 50);
    beep(520, 0.1, "square", 0.06, 120);
    vibrate([40, 20, 40]);
  }

  function isHunter(p) {
    return (
      (p === p1 && hunterMode === "p1") || (p === p2 && hunterMode === "p2")
    );
  }
  function startBounce(p, dx, dy, spd) {
    p.rvx = dx * spd;
    p.rvy = dy * spd;
    p.spin = (Math.random() < 0.5 ? -1 : 1) * 10;
  }
  function bounceOffWall(p) {
    p.rvx = -p.rvx * 0.85;
    p.rvy = -p.rvy * 0.85;
    p.spin *= -1;
    shake = Math.max(shake, 6);
    spawnParticles(p.x, p.y, "#fff", 8, 1.2);
    addRing(p.x, p.y, "#fff", 1.4);
  }

  function updateBouncePhysics(p, dt) {
    if (p.stun > 0) {
      p.rvx = 0;
      p.rvy = 0;
      p.spin = 0;
      return;
    }
    if (Math.abs(p.rvx) < 0.05 && Math.abs(p.rvy) < 0.05) {
      p.rvx = 0;
      p.rvy = 0;
      p.spin = 0;
      return;
    }
    const decay = Math.exp(-BOUNCE_DECAY * dt);
    p.rvx *= decay;
    p.rvy *= decay;
    p.spin *= Math.exp(-3 * dt);
    p.bounceAccX = (p.bounceAccX || 0) + p.rvx * dt;
    p.bounceAccY = (p.bounceAccY || 0) + p.rvy * dt;
    if (Math.random() < dt * 40) spawnParticles(p.x, p.y, p.color, 1, 0.7);
    while (Math.abs(p.bounceAccX) >= 1 || Math.abs(p.bounceAccY) >= 1) {
      const sx =
        Math.sign(p.bounceAccX) * (Math.abs(p.bounceAccX) >= 1 ? 1 : 0);
      const sy =
        Math.sign(p.bounceAccY) * (Math.abs(p.bounceAccY) >= 1 ? 1 : 0);
      p.bounceAccX -= sx;
      p.bounceAccY -= sy;
      let rawX = p.x + sx,
        rawY = p.y + sy;
      if (wrapEdges) {
        rawX = (rawX + COLS) % COLS;
        rawY = (rawY + ROWS) % ROWS;
      } else {
        if (rawX < 0 || rawX >= COLS) {
          bounceOffWall(p);
          p.bounceAccX = 0;
          continue;
        }
        if (rawY < 0 || rawY >= ROWS) {
          bounceOffWall(p);
          p.bounceAccY = 0;
          continue;
        }
      }
      const tile = grid[rawY][rawX];
      if (tile === 4) {
        bounceOffWall(p);
        p.bounceAccX = 0;
        p.bounceAccY = 0;
        break;
      }
      if (tile === 1) {
        p.x = rawX;
        p.y = rawY;
        p.rvx = 0;
        p.rvy = 0;
        grid[rawY][rawX] = 2;
        scrapLife[rawY][rawX] = 7.0;
        p.kills++;
        spawnParticles(rawX, rawY, cssVar("--cell"), 10, 1.4);
        addFloat(rawX, rawY, "¡FRENO!", cssVar("--cell"));
        break;
      } else if (tile === 2) {
        p.x = rawX;
        p.y = rawY;
        collectScrapAt(p, rawX, rawY);
        p.rvx *= SCRAP_SLOW;
        p.rvy *= SCRAP_SLOW;
      } else if (tile === 3) {
        p.x = rawX;
        p.y = rawY;
        p.rvx = 0;
        p.rvy = 0;
        hitHostile(p, rawX, rawY);
        break;
      } else {
        p.x = rawX;
        p.y = rawY;
      }
    }
  }

  function movePlayer(p, dx, dy) {
    if (p.stun > 0 || (!dx && !dy)) return false;
    const ox = p.x,
      oy = p.y;
    let nx = p.x + dx,
      ny = p.y + dy;
    if (wrapEdges) {
      nx = (nx + COLS) % COLS;
      ny = (ny + ROWS) % ROWS;
    } else {
      nx = Math.max(0, Math.min(COLS - 1, nx));
      ny = Math.max(0, Math.min(ROWS - 1, ny));
    }
    if (grid[ny][nx] === 4) {
      registerWallHit(p, dx, dy);
      return false;
    }
    const other = p === p1 ? p2 : p1;
    if (nx === other.x && ny === other.y && !isHunter(p)) {
      const bx = dx || -Math.sign(other.x - ox) || -1;
      const by = dy || -Math.sign(other.y - oy) || -1;
      const norm = Math.hypot(-bx, -by) || 1;
      startBounce(p, -bx / norm, -by / norm, BOUNCE_TILES * 2.2);
      shake = Math.max(shake, 12);
      flash = Math.max(flash, 0.4);
      spawnParticles(ox, oy, "#fff", 14, 1.4);
      addRing(ox, oy, "#fff", 2.0);
      addFloat(ox, oy, "¡REBOTE!", "#fff");
      bounceSfx(1.1);
      return true;
    }
    p.x = nx;
    p.y = ny;
    if (p.cannibalTimer > 0) tryCannibalBite(p, other);
    const tile = grid[ny][nx];
    if (tile === 2) collectScrapAt(p, nx, ny);
    else if (tile === 3) hitHostile(p, nx, ny);
    else if (tile === 1) {
      grid[ny][nx] = 2;
      scrapLife[ny][nx] = 7.0;
      p.kills++;
      spawnParticles(nx, ny, cssVar("--cell"), 5, 0.9);
      beep(300, 0.04, "square", 0.03, 180);
    }
    applyMagnet(p);
    if (p === p1 && tutorial.active && tutorial.step === 0) {
      tutorial.moveProgress++;
      if (tutorial.moveProgress >= 3) advanceTutorialTo(1);
    }
    return true;
  }

  let moveTimer1 = 0,
    botTimer = 0;

  function nextStepBFS(sx, sy, tx, ty, avoidX = -1, avoidY = -1) {
    if (sx === tx && sy === ty) return [0, 0];
    const visited = new Uint8Array(COLS * ROWS);
    const q = [[sx, sy, -1, -1]];
    visited[sy * COLS + sx] = 1;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let head = 0;
    while (head < q.length) {
      const [x, y, firstDx, firstDy] = q[head++];
      for (const [dx, dy] of dirs) {
        let nx = x + dx,
          ny = y + dy;
        if (wrapEdges) {
          nx = (nx + COLS) % COLS;
          ny = (ny + ROWS) % ROWS;
        } else if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
        if (grid[ny][nx] === 4) continue;
        if (nx === avoidX && ny === avoidY) continue;
        const idx = ny * COLS + nx;
        if (visited[idx]) continue;
        visited[idx] = 1;
        const fDx = firstDx === -1 ? dx : firstDx;
        const fDy = firstDy === -1 ? dy : firstDy;
        if (nx === tx && ny === ty) return [fDx, fDy];
        q.push([nx, ny, fDx, fDy]);
      }
    }
    return [0, 0];
  }

  function fallbackStep(p, tx, ty) {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let best = null,
      bestD = Infinity;
    for (const [dx, dy] of dirs) {
      let nx = p.x + dx,
        ny = p.y + dy;
      if (wrapEdges) {
        nx = (nx + COLS) % COLS;
        ny = (ny + ROWS) % ROWS;
      } else if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
      if (grid[ny][nx] === 4) continue;
      const d = gridDist(nx, ny, tx, ty);
      if (d < bestD) {
        bestD = d;
        best = [dx, dy];
      }
    }
    return best || [0, 0];
  }

  let botStuckTicks = 0,
    botSkipTarget = null,
    botSprintCount = 0;

  function updateBot(dt) {
    if (p2.stun > 0) {
      botStuckTicks = 0;
      return;
    }
    const p1UpgTotal = Object.values(save.upgrades).reduce((a, b) => a + b, 0);
    let interval =
      mode === "bot-easy"
        ? 0.2
        : mode === "bot-med"
          ? 0.095
          : mode === "bot-hard"
            ? 0.065
            : NIGHTMARE_INTERVAL;

    if (mode === "bot-med" && p1UpgTotal >= 5) interval *= 0.85;
    if (mode === "bot-med" && p1UpgTotal >= 8) interval *= 0.85;
    if (mode === "bot-hard" && p1UpgTotal >= 4) interval *= 0.8;
    if (mode === "bot-hard" && p1UpgTotal >= 7) interval *= 0.9;

    if (hunterMode === "p2") interval *= 0.85;
    if (p2.sprintTimer > 0) interval *= 0.65;
    botTimer -= dt;
    if (botTimer > 0) return;
    botTimer = interval;

    let target = null;
    if (
      bonusSack &&
      p2.cannibalTimer <= 0 &&
      gridDist(bonusSack.x, bonusSack.y, p2.x, p2.y) <= 18
    ) {
      target = { x: bonusSack.x, y: bonusSack.y, t: "bonus" };
    } else if (
      cherry.active &&
      p2.cannibalTimer <= 0 &&
      gridDist(cherry.x, cherry.y, p2.x, p2.y) <= 14
    ) {
      target = { x: cherry.x, y: cherry.y, t: "cherry" };
    } else if (p2.cannibalTimer > 0) {
      target = { x: p1.x, y: p1.y, t: "hunt" };
    }
    if ((p2.bombAmmo || 0) > 0 && (p2.bombCd || 0) <= 0) {
      let hayCel = false;
      for (let dy = -1; dy <= 1 && !hayCel; dy++) {
        for (let dx = -1; dx <= 1 && !hayCel; dx++) {
          const nx = p2.x + dx,
            ny = p2.y + dy;
          if (
            nx >= 0 &&
            nx < COLS &&
            ny >= 0 &&
            ny < ROWS &&
            (grid[ny][nx] === 1 || grid[ny][nx] === 3)
          )
            hayCel = true;
        }
      }
      const nightmareHunt =
        mode === "bot-nightmare" && gridDist(p2.x, p2.y, p1.x, p1.y) <= 3;
      if (hayCel || nightmareHunt) plantBomb(p2);
    }
    if (!target) {
      let bestCost = Infinity;
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++) {
          if (grid[y][x] === 2) {
            if (botSkipTarget && botSkipTarget.x === x && botSkipTarget.y === y)
              continue;
            const c = gridDist(x, y, p2.x, p2.y);
            if (c < bestCost) {
              bestCost = c;
              target = { x, y, t: 2 };
            }
          }
        }
      if (!target)
        for (let y = 0; y < ROWS; y++)
          for (let x = 0; x < COLS; x++) {
            if (grid[y][x] === 1) {
              if (
                botSkipTarget &&
                botSkipTarget.x === x &&
                botSkipTarget.y === y
              )
                continue;
              const c = gridDist(x, y, p2.x, p2.y);
              if (c < bestCost) {
                bestCost = c;
                target = { x, y, t: 1 };
              }
            }
          }
    }
    if (!target) return;
    const dist = gridDist(target.x, target.y, p2.x, p2.y);
    if ((target.t === 1 || target.t === "hunt") && dist <= 1) {
      attack(p2);
      return;
    }

    const avoidX = !isHunter(p2) && p2.cannibalTimer <= 0 ? p1.x : -1;
    const avoidY = !isHunter(p2) && p2.cannibalTimer <= 0 ? p1.y : -1;
    let [dx, dy] = nextStepBFS(p2.x, p2.y, target.x, target.y, avoidX, avoidY);
    if (!dx && !dy) [dx, dy] = fallbackStep(p2, target.x, target.y);

    if (p2.invertTimer > 0 && (dx || dy)) {
      [dx, dy] = applyDizzy(dx, dy, dizzyMode);
    }

    const beforeX = p2.x,
      beforeY = p2.y;
    let moved = false;
    if (dx || dy) moved = movePlayer(p2, dx, dy);
    if (!moved) {
      const [fx, fy] = fallbackStep(p2, target.x, target.y);
      if (fx || fy) movePlayer(p2, fx, fy);
    }

    if (p2.x === beforeX && p2.y === beforeY) {
      botStuckTicks++;
      if (botStuckTicks >= 2) {
        p2.sprintTimer = SPRINT_DURATION;
        botSprintCount++;
        botSkipTarget = { x: target.x, y: target.y };
        botStuckTicks = 0;
        addFloat(p2.x, p2.y - 1, "⚡ RÁFAGA", cssVar("--scrap"));
        setTimeout(() => {
          botSkipTarget = null;
        }, 1200);
      }
    } else {
      botStuckTicks = 0;
    }
  }

  function updatePhase() {
    const newPhase = timeLeft > 40 ? 1 : timeLeft > 20 ? 2 : 3;
    if (newPhase !== currentPhase) {
      currentPhase = newPhase;
      document.body.classList.toggle("phase-pressure", currentPhase === 2);
      document.body.classList.toggle("phase-fever", currentPhase === 3);
      if (currentPhase === 2) {
        bannerText = "⚡ FASE 2: GLIDERS DOBLES";
        bannerTimer = 2.0;
        phaseSfx(2);
        spawnGlider();
        spawnGlider();
      } else if (currentPhase === 3) {
        bannerText = "🔥 FASE 3: ¡FIEBRE x2 PUNTOS!";
        bannerTimer = 2.4;
        phaseSfx(3);
        flash = 0.6;
      }
    }
  }

  function applyDizzy(dx, dy, mode) {
    switch (mode) {
      case 0:
        return [-dx, -dy]; // invertido total
      case 1:
        return [dy, -dx]; // rotado 90° horario
      case 2:
        return [-dy, dx]; // rotado 90° antihorario
      case 3:
        return [-dx, dy]; // espejo horizontal
      default:
        return [dx, dy];
    }
  }

  function update(dt) {
    if (celebration.active) {
      celebration.timer -= dt;
      if (
        celebration.winner &&
        Math.random() < dt * (save.activeSkin === "crown" ? 40 : 22)
      ) {
        spawnParticles(
          celebration.winner.x,
          celebration.winner.y,
          ["#ff3b6b", "#f2cc60", "#39d353", "#00e5ff"][
            Math.floor(Math.random() * 4)
          ],
          1,
          1.2,
        );
      }
      particles.forEach((pt) => {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
      });
      particles = particles.filter((pt) => pt.life > 0);
      floats.forEach((f) => {
        f.y -= 28 * dt;
        f.life -= dt;
      });
      floats = floats.filter((f) => f.life > 0);
      rings.forEach((r) => {
        r.r += (r.maxR - r.r) * dt * 8;
        r.life -= dt;
      });
      rings = rings.filter((r) => r.life > 0);
      if (celebration.timer <= 0) {
        celebration.active = false;
        showEndScreen();
      }
      return;
    }
    if (!running || paused) return;
    timeLeft = Math.max(0, timeLeft - dt);
    if (timeLeft <= 0) {
      endGame();
      return;
    }
    updatePhase();
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);
    if (bombHintTimer > 0) {
      bombHintTimer -= dt;
      if (bombHintTimer <= 0) hideBombHint();
    }

    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++)
        if (grid[y][x] === 2) {
          scrapLife[y][x] -= dt;
          if (scrapLife[y][x] <= 0) grid[y][x] = 0;
        }

    [p1, p2].forEach((p) => {
      if (p.atkCd > 0) p.atkCd -= dt;
      if (p.biteCd > 0) p.biteCd -= dt;
      if (p.stun > 0) p.stun -= dt;
      if (p.comboTimer > 0) {
        p.comboTimer -= dt;
        if (p.comboTimer <= 0) {
          p.combo = 0;
          p.comboCount = 0;
        }
      }
      if (p.cannibalTimer > 0)
        p.cannibalTimer = Math.max(0, p.cannibalTimer - dt);
      if (p.sprintTimer > 0) p.sprintTimer = Math.max(0, p.sprintTimer - dt);
      if (p.invertTimer > 0) p.invertTimer = Math.max(0, p.invertTimer - dt);
      if (p1.invertTimer > 0 || p2.invertTimer > 0) {
        dizzyTimer -= dt;
        if (dizzyTimer <= 0) {
          dizzyTimer = 1.0;
          dizzyMode = (dizzyMode + 1 + Math.floor(Math.random() * 3)) % 4;
          const targetP = p1.invertTimer > 0 ? p1 : p2;
          addFloat(targetP.x, targetP.y - 1, "🌀!", "#c084fc");
        }
      }
      if (p.bombCd > 0) p.bombCd -= dt;
      updateBouncePhysics(p, dt);
    });

    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i];
      b.fuse -= dt;
      const p1On = p1.x === b.x && p1.y === b.y;
      const p2On = p2.x === b.x && p2.y === b.y;

      const armedForOwner = b.fuse < BOMB_FUSE - 1.5;
      const triggerByP1 = p1On && (b.owner !== "p1" || armedForOwner);
      const triggerByP2 = p2On && (b.owner !== "p2" || armedForOwner);
      const trigger = triggerByP1 || triggerByP2;

      if (b.fuse <= 0 || trigger) {
        explodeBomb(b, triggerByP1 && b.owner === "p1" ? "self" : "other");
        bombs.splice(i, 1);
      }
    }

    if (autoAttack && p1.atkCd <= 0 && p1.stun <= 0 && hasTargetInRadius(p1, 1))
      attack(p1);
    if (p2.atkCd <= 0 && p2.stun <= 0 && hasTargetInRadius(p2, 1)) attack(p2);

    if (Math.abs(p1.rvx) < 0.05 && Math.abs(p1.rvy) < 0.05) {
      moveTimer1 -= dt;
      if (moveTimer1 <= 0) {
        let dx = 0,
          dy = 0;
        if (keys["KeyW"] || keys["ArrowUp"] || joyDy < -0.35) dy = -1;
        else if (keys["KeyS"] || keys["ArrowDown"] || joyDy > 0.35) dy = 1;
        if (keys["KeyA"] || keys["ArrowLeft"] || joyDx < -0.35) dx = -1;
        else if (keys["KeyD"] || keys["ArrowRight"] || joyDx > 0.35) dx = 1;
        if (dx || dy) {
          if (p1.invertTimer > 0) {
            [dx, dy] = applyDizzy(dx, dy, dizzyMode);
          }
          movePlayer(p1, dx, dy);
          let baseInt = hunterMode === "p1" ? 0.065 : 0.085;
          if (p1.sprintTimer > 0) baseInt *= 0.65;
          moveTimer1 = baseInt;
        }
      }
    }
    updateBot(dt);

    const gEvery = currentPhase === 1 ? 9.0 : currentPhase === 2 ? 7.5 : 5.5;
    gliderTimer += dt;
    if (gliderTimer >= gEvery) {
      gliderTimer = 0;
      spawnGlider();
      if (currentPhase >= 2) spawnGlider();
    }
    if (!cherry.active) {
      cherry.cooldown -= dt;
      if (cherry.cooldown <= 0) spawnCherry();
    } else {
      tryPickCherry(p1);
      tryPickCherry(p2);
    }

    // --- BONUSSACK ---
    if (!bonusSackSpawned && (timeLeft <= 30 || p1.score >= 150)) {
      spawnBonusSack();
    }
    if (bonusSack) {
      for (const p of [p1, p2]) {
        if (Math.hypot(p.x - bonusSack.x, p.y - bonusSack.y) < 0.85) {
          const gained = Math.round(p.score * 0.5);
          p.score += gained;
          if (p === p1) {
            roundStats.bonusSackTaken = 1;
            roundStats.bonusSackGain = gained;
            beep(880, 0.12, "triangle", 0.1, 1320);
          } else {
            roundStats.bonusSackTaken = -1; // se lo robó el bot
            roundStats.bonusSackGain = -gained;
            beep(320, 0.14, "sawtooth", 0.08, 180);
          }
          floats.push({
            x: bonusSack.x,
            y: bonusSack.y,
            text: `x1.5! (+${gained})`,
            color: p === p1 ? "#FFD700" : "#ff3b6b",
            life: 1.2,
          });
          bonusSack = null;
          break;
        }
      }
    }
    // --- WEINFLASCHE (Fernando Fernet) ---
    if (!wineSpawned && timeLeft <= 40) {
      spawnWineBottle();
    }
    if (wineBottle) {
      for (const p of [p1, p2]) {
        if (Math.hypot(p.x - wineBottle.x, p.y - wineBottle.y) < 0.85) {
          p.invertTimer = 6.0;
          dizzyTimer = 1.0;
          dizzyMode = Math.floor(Math.random() * 4);
          roundStats.wineTaken = p === p1 ? 1 : -1;
          floats.push({
            x: wineBottle.x * CELL + CELL / 2,
            y: wineBottle.y * CELL,
            text: "🍷 ¡MAREO!",
            color: "#c084fc",
            life: 1.2,
          });
          beep(300, 0.14, "sine", 0.09, 520);
          wineBottle = null;
          break;
        }
      }
    }
    // -----------------

    if (tutorial.active && timeLeft <= 2) finishTutorial(true);

    lastTick += dt;
    if (lastTick >= 0.38) {
      lastTick = 0;
      stepConway();
    }
    particles.forEach((pt) => {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
    });
    particles = particles.filter((pt) => pt.life > 0);
    floats.forEach((f) => {
      f.y -= 28 * dt;
      f.life -= dt;
    });
    floats = floats.filter((f) => f.life > 0);
    rings.forEach((r) => {
      r.r += (r.maxR - r.r) * dt * 8;
      r.life -= dt;
    });
    rings = rings.filter((r) => r.life > 0);
    shake = Math.max(0, shake - dt * 25);
    flash = Math.max(0, flash - dt * 3);
    updateHUD();
  }

  function updateHUD() {
    document.getElementById("s1").textContent = p1.score;
    document.getElementById("s2").textContent = p2.score;
    document.getElementById("c1").textContent =
      (p1.shields > 0 ? `🛡${p1.shields} ` : "") +
      (p1.combo > 1
        ? `x${p1.combo} `
        : p1.comboCount > 0
          ? `${p1.comboCount}/3 `
          : "") +
      (p1.sprintTimer > 0 ? `⚡${p1.sprintTimer.toFixed(0)}s ` : "") +
      (p1.cannibalTimer > 0 ? `🍒${p1.cannibalTimer.toFixed(0)}s ` : "") +
      ((p1.bombAmmo || 0) > 0 ? `💣${p1.bombAmmo}` : "");
    document.getElementById("c2").textContent =
      (p2.combo > 1 ? `x${p2.combo} ` : "") +
      (p2.sprintTimer > 0 ? `⚡${p2.sprintTimer.toFixed(0)}s ` : "") +
      (p2.cannibalTimer > 0 ? `🍒${p2.cannibalTimer.toFixed(0)}s ` : "") +
      ((p2.bombAmmo || 0) > 0 ? `💣${p2.bombAmmo}` : "");
    document.getElementById("timer").textContent = Math.ceil(timeLeft);
    document.getElementById("phaseTag").textContent =
      currentPhase === 1
        ? "FASE 1 · INICIO"
        : currentPhase === 2
          ? "FASE 2 · PRESIÓN"
          : "🔥 FIEBRE x2";
    const bar = document.getElementById("timeBar");
    bar.style.width = `${(timeLeft / ROUND_TIME) * 100}%`;
    bar.style.background =
      timeLeft > 40
        ? cssVar("--cell")
        : timeLeft > 20
          ? cssVar("--scrap")
          : cssVar("--hostile");
    let alive = 0;
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++)
        if (grid[y][x] === 1 || grid[y][x] === 3) alive++;
    document.getElementById("cellCount").textContent =
      `Vivas: ${alive} · 🪙${save.bio}${wrapEdges ? " · 🔁" : ""}`;

    if (mobileBombCount && btnBombMobile) {
      mobileBombCount.textContent = p1.bombAmmo || 0;
      btnBombMobile.classList.toggle(
        "disabled",
        (p1.bombAmmo || 0) <= 0 || (p1.bombCd || 0) > 0,
      );
    }
  }

  function draw() {
    if (!grid.length || grid.length !== ROWS) return;
    const LW = COLS * CELL,
      LH = ROWS * CELL,
      danger = hunterMode !== "none",
      now = performance.now();
    ctx.save();
    if (shake > 0)
      ctx.translate(
        (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake,
      );
    ctx.fillStyle = danger ? cssVar("--board-danger") : cssVar("--board-bg");
    ctx.fillRect(0, 0, LW, LH);
    ctx.strokeStyle = danger ? cssVar("--grid-danger") : cssVar("--grid-line");
    ctx.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
      ctx.beginPath();
      ctx.moveTo(x * CELL, 0);
      ctx.lineTo(x * CELL, LH);
      ctx.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * CELL);
      ctx.lineTo(LW, y * CELL);
      ctx.stroke();
    }

    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const t = grid[y][x];
        if (!t) continue;
        const px = x * CELL,
          py = y * CELL;
        if (t === 4) {
          ctx.fillStyle = cssVar("--wall");
          ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
          ctx.strokeStyle = "rgba(255,255,255,0.18)";
          ctx.strokeRect(px + 2, py + 2, CELL - 4, CELL - 4);
        } else if (t === 1) {
          ctx.fillStyle = cssVar("--cell");
          ctx.fillRect(px + 2, py + 2, CELL - 4, CELL - 4);
        } else if (t === 3) {
          ctx.fillStyle = cssVar("--hostile");
          ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
          ctx.strokeStyle = "#fff";
          ctx.globalAlpha = 0.6;
          ctx.strokeRect(px + 2, py + 2, CELL - 4, CELL - 4);
          ctx.globalAlpha = 1;
        } else if (t === 2) {
          if (scrapLife[y][x] < 2.0 && Math.floor(now / 120) % 2 === 0)
            continue;
          ctx.fillStyle = currentPhase === 3 ? "#ffeb3b" : cssVar("--scrap");
          ctx.beginPath();
          ctx.arc(
            px + CELL / 2,
            py + CELL / 2,
            currentPhase === 3 ? 6 : 5,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }

    if (cherry.active) {
      const cx = cherry.x * CELL + CELL / 2,
        cy = cherry.y * CELL + CELL / 2;
      const pulse = 1 + Math.sin(now / 180) * 0.18;
      ctx.save();
      ctx.fillStyle = cssVar("--cherry");
      ctx.shadowColor = cssVar("--cherry");
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(cx, cy, 7 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = cssVar("--cell");
      ctx.fillRect(cx - 1, cy - 10, 2, 4);

      if (tutorial.active && tutorial.step === 2) {
        const px = p1.x * CELL + CELL / 2,
          py = p1.y * CELL + CELL / 2;
        const ang = Math.atan2(cy - py, cx - px);
        if (Math.hypot(cx - px, cy - py) > 30) {
          const ax = px + Math.cos(ang) * 28,
            ay = py + Math.sin(ang) * 28;
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = cssVar("--cherry");
          ctx.globalAlpha = 0.7 + Math.sin(now / 150) * 0.3;
          ctx.beginPath();
          ctx.moveTo(10, 0);
          ctx.lineTo(-6, -6);
          ctx.lineTo(-6, 6);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    if (bonusSack) {
      const bx = bonusSack.x * CELL + CELL / 2,
        by = bonusSack.y * CELL + CELL / 2;
      const pulse = 1 + Math.sin(now / 160) * 0.16;
      ctx.save();
      ctx.fillStyle = "#f2cc60";
      ctx.shadowColor = "#f2cc60";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(bx, by, 8 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#0d1117";
      ctx.font = `bold ${Math.max(9, Math.floor(CELL * 0.48))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("x1.5", bx, by + 0.5);
      ctx.restore();
    }

    for (const b of bombs) {
      const bx = b.x * CELL + CELL / 2;
      const by = b.y * CELL + CELL / 2;
      const ownerColor = b.owner === "p1" ? p1.color : p2.color;
      const blinkRate = b.fuse < 3 ? 110 : 320;
      const blink = Math.floor(now / blinkRate) % 2 === 0;

      ctx.save();
      ctx.strokeStyle = ownerColor;
      ctx.lineWidth = 2;
      ctx.globalAlpha = blink ? 0.95 : 0.4;
      ctx.beginPath();
      ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = b.fuse < 3 && blink ? cssVar("--hostile") : "#1f2937";
      ctx.beginPath();
      ctx.arc(bx, by, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = cssVar("--scrap");
      ctx.fillRect(bx - 1, by - 9, 2, 3);
      ctx.restore();
    }

    [p1, p2].forEach((p) => {
      const cx = p.x * CELL + CELL / 2,
        cy = p.y * CELL + CELL / 2;
      const inBounce = Math.abs(p.rvx) > 0.2 || Math.abs(p.rvy) > 0.2;
      const isCeleb = celebration.active && celebration.winner === p;
      const isCyber = p === p1 && save.activeSkin === "cyber";
      const isCrown = p === p1 && save.activeSkin === "crown";

      if (p.sprintTimer > 0) {
        ctx.save();
        ctx.strokeStyle = cssVar("--scrap");
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.55 + Math.sin(now / 80) * 0.3;
        ctx.beginPath();
        ctx.arc(cx, cy, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (p.cannibalTimer > 0 || isCyber) {
        const r = 18 + Math.sin(now / 120) * 5;
        ctx.save();
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
        grad.addColorStop(0, isCyber ? "#ff2e88" : cssVar("--cherry"));
        grad.addColorStop(1, "rgba(255,59,107,0)");
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (inBounce) {
        ctx.save();
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - p.rvx * 10, cy - p.rvy * 10);
        ctx.stroke();
        ctx.restore();
      }
      let bounceY = 0,
        scale = 1,
        rot = 0;
      if (isCeleb) {
        const t = now / 1000;
        bounceY = Math.abs(Math.sin(t * 6)) * 10;
        scale = 1 + Math.sin(t * 10) * 0.18;
        rot = t * 6;
      }

      ctx.save();
      ctx.translate(cx, cy - bounceY);
      ctx.scale(scale, scale);
      if (inBounce) ctx.rotate(p.spin * 0.12);
      if (isCeleb) ctx.rotate(rot);
      ctx.fillStyle = p.stun > 0 ? cssVar("--muted") : p.color;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isCyber
        ? "#ff2e88"
        : p.cannibalTimer > 0
          ? cssVar("--cherry")
          : "#fff";
      ctx.lineWidth =
        p.cannibalTimer > 0 || isCyber ? 3.2 : p.combo > 1 ? 2.5 : 1.2;
      ctx.stroke();
      ctx.restore();

      if (p.shields > 0) {
        ctx.save();
        ctx.strokeStyle = "#00e5ff";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(cx, cy - bounceY, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (isCrown) {
        ctx.font = "bold 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("👑", cx, cy - 13 - bounceY);
      } else if (p.cannibalTimer > 0 && !isCeleb) {
        ctx.font = "bold 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("🍒", cx, cy - 13);
      }
    });

    rings.forEach((r) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.life / r.maxLife) * 0.8;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });
    particles.forEach((pt) => {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      const s = pt.size || 4;
      ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s);
    });
    ctx.globalAlpha = 1;
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    floats.forEach((f) => {
      ctx.globalAlpha = Math.max(0, f.life / 0.9);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    });
    ctx.globalAlpha = 1;

    if (bannerTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, bannerTimer);
      ctx.font = "900 24px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = currentPhase === 3 ? "#ffeb3b" : "#ffffff";
      ctx.shadowColor = "#000";
      ctx.shadowBlur = 12;
      ctx.fillText(bannerText, LW / 2, 54);
      ctx.restore();
    }

    if (celebration.active) {
      for (let i = 0; i < 60; i++) {
        const t = now / 1000 + i;
        ctx.fillStyle = ["#ff3b6b", "#f2cc60", "#39d353", "#00e5ff"][i % 4];
        ctx.fillRect((i * 37 + t * 90) % LW, (i * 53 + t * 140) % LH, 4, 4);
      }
      ctx.save();
      ctx.font = "900 36px system-ui, sans-serif";
      ctx.textAlign = "center";
      const winnerColor = celebration.winner
        ? celebration.winner.color
        : cssVar("--p1");
      ctx.fillStyle = winnerColor;
      ctx.shadowColor = winnerColor;
      ctx.shadowBlur = 18;
      ctx.fillText(
        celebration.winner === p1 ? "¡VICTORIA J1!" : "GANÓ EL BOT",
        LW / 2,
        90,
      );
      ctx.restore();
    }
    if (danger) {
      const vg = ctx.createRadialGradient(
        LW / 2,
        LH / 2,
        Math.min(LW, LH) * 0.25,
        LW / 2,
        LH / 2,
        Math.max(LW, LH) * 0.75,
      );
      vg.addColorStop(0, "rgba(255,46,136,0)");
      vg.addColorStop(1, "rgba(255,20,70,0.35)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, LW, LH);
    }
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,59,107,${flash * 0.25})`;
      ctx.fillRect(0, 0, LW, LH);
    }
    ctx.restore();
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastFrame) / 1000 || 0.016);
    lastFrame = ts;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function startGame(withTutorial = false) {
    initAudio();
    clearInputs();
    runId = createTelemetryId();
    inputUsed = "unknown";
    roundStats.stunHits = 0;
    roundStats.cherriesJ1 = 0;
    roundStats.cherriesBot = 0;
    roundStats.bombsJ1 = 0;
    roundStats.bombsBot = 0;
    roundStats.bonusSackTaken = 0;
    roundStats.bonusSackGain = 0;
    roundStats.wineTaken = 0;
    bonusSack = null;
    bonusSackSpawned = false;
    bombs = [];
    bombHintShown = false;
    wineBottle = null;
    wineSpawned = false;
    dizzyTimer = 0;
    dizzyMode = 0;
    p1.invertTimer = 0;
    p2.invertTimer = 0;
    p1.invertTimer = 0;
    p2.invertTimer = 0;
    hideBombHint();
    p1.bombAmmo = 0;
    p1.bombCd = 0;
    p2.bombAmmo = 0;
    p2.bombCd = 0;
    resizeCanvas();
    mode = document.getElementById("modeSelect").value;
    arena = document.getElementById("arenaSelect").value;
    applyHunterColors();
    wrapEdges = wrapToggle.checked;
    applyWrapClass();

    p1.x = Math.floor(COLS * 0.16);
    p1.y = Math.floor(ROWS / 2);
    p1.score = 0;
    p1.combo = 0;
    p1.comboCount = 0;
    p1.comboTimer = 0;
    p1.stun = 0;
    p1.maxCombo = 0;
    p1.kills = 0;
    p1.scraps = 0;
    p1.cannibalTimer = 0;
    p1.biteCd = 0;
    p1.bites = 0;
    p1.shields = save.upgrades.shield || 0;
    p1.rvx = 0;
    p1.rvy = 0;
    p1.bounceAccX = 0;
    p1.bounceAccY = 0;
    p1.sprintTimer = 0;
    p1.wallHits = 0;
    p1.wallBonusCount = 0;

    p2.x = Math.floor(COLS * 0.84);
    p2.y = Math.floor(ROWS / 2);
    p2.score = 0;
    p2.combo = 0;
    p2.comboCount = 0;
    p2.comboTimer = 0;
    p2.stun = 0;
    p2.maxCombo = 0;
    p2.kills = 0;
    p2.scraps = 0;
    p2.cannibalTimer = 0;
    p2.biteCd = 0;
    p2.bites = 0;
    p2.shields = 0;
    p2.rvx = 0;
    p2.rvy = 0;
    p2.bounceAccX = 0;
    p2.bounceAccY = 0;
    p2.sprintTimer = 0;
    p2.wallHits = 0;
    p2.wallBonusCount = 0;

    timeLeft = ROUND_TIME;
    currentPhase = 1;
    bannerTimer = 0;
    bannerText = "";
    document.body.classList.remove("phase-pressure", "phase-fever");
    lastTick = 0;
    particles = [];
    floats = [];
    rings = [];
    paused = false;
    conwayGen = 0;
    gliderTimer = 0;
    flash = 0;
    cherry = { x: -1, y: -1, cooldown: CHERRY_FIRST, active: false };
    celebration = { active: false, timer: 0, winner: null };
    botStuckTicks = 0;
    botSkipTarget = null;
    botSprintCount = 0;

    document.getElementById("pauseOverlay").classList.add("hidden");
    document.getElementById("menu").classList.add("hidden");
    document.getElementById("firstVisitOverlay").classList.add("hidden");
    document.getElementById("labOverlay").classList.add("hidden");
    document.getElementById("endScreen").classList.add("hidden");
    document.body.classList.add("playing");
    initGrid();
    running = true;
    beep(440, 0.1, "triangle", 0.08, 660);
    if (withTutorial) startTutorial();
  }

  function endGame() {
    if (!running) return;
    running = false;
    clearInputs();
    hideBombHint();
    document.body.classList.remove("playing");
    if (tutorial.active) finishTutorial(true);

    const won = p1.score > p2.score;
    const isNewRecord = !save.record || p1.score > save.record.score;

    if (isNewRecord) {
      save.record = {
        score: p1.score,
        combo: Math.max(p1.maxCombo, save.record ? save.record.combo : 0),
        kills: p1.kills,
        scraps: p1.scraps,
        date: new Date().toLocaleDateString("es-AR"),
      };
    }
    save.totalGames++;
    if (won) save.totalWins++;
    save.totalScraps += p1.scraps;

    lastRewardInfo = calcBioReward({
      scraps: p1.scraps,
      score: p1.score,
      won,
      mode,
      isNewRecord,
    });
    save.bio += lastRewardInfo.total;
    writeSave();
    renderBioAndRecord();

    enviarMetricas({
      timestamp: new Date().toISOString(),
      game_version: GAME_VERSION,
      player_id: getPlayerId(),
      run_id: runId,
      device: getDeviceType(),
      orientation: getOrientation(),
      input: inputUsed,
      mode,
      arena,
      arena_seed: window.lastOrigamiSeed || "",
      wrap_edges: wrapEdges ? 1 : 0,
      hunter_mode: hunterMode,
      won: won ? 1 : 0,
      score_j1: p1.score,
      score_bot: p2.score,
      scraps_j1: p1.scraps,
      scraps_bot: p2.scraps,
      kills_j1: p1.kills,
      kills_bot: p2.kills,
      max_combo_j1: p1.maxCombo,
      stun_hits: roundStats.stunHits,
      cherries_j1: roundStats.cherriesJ1,
      cherries_bot: roundStats.cherriesBot,
      bombs_j1: roundStats.bombsJ1,
      bombs_bot: roundStats.bombsBot,
      bonus_sack_taken: roundStats.bonusSackTaken,
      bonus_sack_gain: roundStats.bonusSackGain,
      wine_taken: roundStats.wineTaken,
    });

    if (p1.score !== p2.score) {
      celebration.active = true;
      celebration.timer = CELEBRATION_TIME;
      celebration.winner = won ? p1 : p2;
      victorySfx();
      return;
    }
    showEndScreen();
  }

  function showEndScreen() {
    document.getElementById("winnerTitle").textContent =
      p1.score > p2.score
        ? "¡GANÓ J1!"
        : p2.score > p1.score
          ? "GANÓ EL BOT"
          : "¡EMPATE!";
    document.getElementById("endStats").innerHTML =
      `<b>J1:</b> ${p1.score} pts · ${p1.scraps} restos · ${p1.kills} bajas · combo x${p1.maxCombo}<br>` +
      `<b>Bot:</b> ${p2.score} pts · ${p2.scraps} restos · ${p2.kills} bajas`;
    if (lastRewardInfo) {
      document.getElementById("endBioBox").innerHTML =
        `🪙 <b>+${lastRewardInfo.total} Biomasa</b> (Restos/Pts: +${lastRewardInfo.base}` +
        (lastRewardInfo.winBonus
          ? ` · Victoria: +${lastRewardInfo.winBonus}`
          : "") +
        (lastRewardInfo.recordBonus
          ? ` · Récord: +${lastRewardInfo.recordBonus}`
          : "") +
        `) — Total: <b>${save.bio}🪙</b>`;
    }
    document.getElementById("endRecord").innerHTML = save.record
      ? `🏆 Récord: <b>${save.record.score} pts</b> · combo x${save.record.combo}`
      : "";
    document.getElementById("endScreen").classList.remove("hidden");
  }

  function togglePause() {
    if (!running) return;
    paused = !paused;
    if (paused) clearInputs();
    document.getElementById("pauseOverlay").classList.toggle("hidden", !paused);
  }
  function openLab() {
    clearInputs();
    renderLab();
    document.getElementById("menu").classList.add("hidden");
    document.getElementById("endScreen").classList.add("hidden");
    document.getElementById("firstVisitOverlay").classList.add("hidden");
    document.getElementById("labOverlay").classList.remove("hidden");
  }
  function openMenu() {
    clearInputs();
    document.getElementById("menu").classList.remove("hidden");
    document.getElementById("firstVisitOverlay").classList.add("hidden");
    document.getElementById("endScreen").classList.add("hidden");
    resizeCanvas();
    draw();
  }

  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (
      [
        "KeyW",
        "KeyA",
        "KeyS",
        "KeyD",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Space",
      ].includes(e.code)
    )
      inputUsed = "keyboard";
    if (e.code === "Space") {
      e.preventDefault();
      if (running && !paused) attack(p1);
    }
    if (e.code === "KeyB") {
      e.preventDefault();
      if (running && !paused) plantBomb(p1);
    }
    if (e.code === "KeyP" || e.code === "Escape") togglePause();
    if (e.code === "KeyT") toggleTheme();
    if (e.code === "KeyM") {
      muted = !muted;
      document.getElementById("muteBtn").textContent = muted ? "🔇" : "🔊";
    }
    // Evita que las flechas desplacen la página contenedora.
    const blockedScrollKeys = new Set([
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "Space",
    ]);

    window.addEventListener(
      "keydown",
      (event) => {
        if (!blockedScrollKeys.has(event.code)) return;
        event.preventDefault();
      },
      { capture: true, passive: false },
    );
  });
  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  // === Joystick flotante con captura y liberación robusta ===
  wrap.addEventListener("pointerdown", (e) => {
    if (
      !running ||
      paused ||
      e.target.closest(
        "button, select, label, .overlay, .pause-overlay, .tutorial-box, .mobile-controls",
      )
    )
      return;
    if (padMode === "dpad") return;
    if (joyPointerId !== null) return;
    inputUsed = e.pointerType === "touch" ? "touch" : "mouse";
    joyPointerId = e.pointerId;
    try {
      wrap.setPointerCapture(e.pointerId);
    } catch (_) {}
    const rect = wrap.getBoundingClientRect();
    joyOriginX = e.clientX - rect.left;
    joyOriginY = e.clientY - rect.top;
    fJoy.style.left = `${joyOriginX}px`;
    fJoy.style.top = `${joyOriginY}px`;
    fJoy.classList.add("visible");
    fKnob.style.transform = "translate(0,0)";
  });
  wrap.addEventListener("pointermove", (e) => {
    if (e.pointerId !== joyPointerId) return;
    const rect = wrap.getBoundingClientRect();
    let dx = e.clientX - rect.left - joyOriginX,
      dy = e.clientY - rect.top - joyOriginY;
    const max = 42,
      len = Math.hypot(dx, dy);
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    fKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    joyDx = dx / max;
    joyDy = dy / max;
  });
  function endJoy(e) {
    if (e && e.pointerId !== undefined && e.pointerId !== joyPointerId) return;
    try {
      if (joyPointerId !== null && wrap.hasPointerCapture(joyPointerId)) {
        wrap.releasePointerCapture(joyPointerId);
      }
    } catch (_) {}
    joyPointerId = null;
    joyDx = 0;
    joyDy = 0;
    fJoy.classList.remove("visible");
    fKnob.style.transform = "translate(0,0)";
  }
  wrap.addEventListener("pointerup", endJoy);
  wrap.addEventListener("pointercancel", endJoy);
  wrap.addEventListener("lostpointercapture", endJoy);

  document.getElementById("arenaSelect").onchange = (e) => {
    arena = e.target.value;
    initGrid();
    draw();
  };
  document.getElementById("startBtn").onclick = () => startGame(false);
  document.getElementById("replayBtn").onclick = () => startGame(false);
  document.getElementById("fvPlayBtn").onclick = () => {
    save.firstVisitDone = true;
    writeSave();
    startGame(true);
  };
  document.getElementById("fvLabBtn").onclick = () => {
    save.firstVisitDone = true;
    writeSave();
    openLab();
  };
  document.getElementById("tutSkipBtn").onclick = () => finishTutorial(true);
  document.getElementById("openLabBtn").onclick = openLab;
  document.getElementById("endLabBtn").onclick = openLab;
  document.getElementById("closeLabBtn").onclick = () => {
    document.getElementById("labOverlay").classList.add("hidden");
    document.getElementById("menu").classList.remove("hidden");
    resizeCanvas();
    draw();
  };
  document.getElementById("resetSaveBtn").onclick = () => {
    if (!confirm("¿Borrar toda tu Biomasa, mejoras, skins y récord?")) return;
    save = structuredClone(DEFAULT_SAVE);
    writeSave();
    wrapEdges = false;
    wrapToggle.checked = false;
    applyWrapClass();
    applyTheme();
    renderLab();
  };
  document.getElementById("menuBtn").onclick = openMenu;
  document.getElementById("resumeBtn").onclick = togglePause;
  document.getElementById("pauseBtn").onclick = togglePause;
  document.getElementById("quitBtn").onclick = () => {
    paused = false;
    running = false;
    clearInputs();
    hideBombHint();
    document.body.classList.remove("playing");
    celebration.active = false;
    document.body.classList.remove("phase-pressure", "phase-fever");
    document.getElementById("pauseOverlay").classList.add("hidden");
    document.getElementById("menu").classList.remove("hidden");
    resizeCanvas();
    draw();
  };
  document.getElementById("themeBtn").onclick = toggleTheme;
  document.getElementById("themeFooterBtn").onclick = toggleTheme;
  document.getElementById("muteBtn").onclick = () => {
    muted = !muted;
    document.getElementById("muteBtn").textContent = muted ? "🔇" : "🔊";
  };
  document.getElementById("fullscreenBtn").onclick = () => {
    const el = document.documentElement;
    if (!document.fullscreenElement)
      (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(
        el,
      );
    else
      (
        document.exitFullscreen ||
        document.webkitExitFullscreen ||
        (() => {})
      ).call(el);
  };
  document.getElementById("autoAtkBtn").onclick = (e) => {
    autoAttack = !autoAttack;
    e.target.textContent = autoAttack ? "Auto-ataque: SÍ" : "Auto-ataque: NO";
    e.target.classList.toggle("auto-on", autoAttack);
  };
  const hBtns = {
    none: document.getElementById("hunterNoneBtn"),
    p1: document.getElementById("hunterP1Btn"),
    p2: document.getElementById("hunterP2Btn"),
  };

  // === D-Pad con captura y liberación robusta ===
  const dpadButtons = document.querySelectorAll(".dpad-btn");
  dpadButtons.forEach((btn) => {
    const dx = Number(btn.dataset.dx);
    const dy = Number(btn.dataset.dy);

    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      inputUsed = e.pointerType === "touch" ? "touch" : "mouse";
      activeDpadPointerId = e.pointerId;
      try {
        btn.setPointerCapture(e.pointerId);
      } catch (_) {}
      joyDx = dx;
      joyDy = dy;
    });

    const stop = (e) => {
      if (
        e &&
        e.pointerId !== undefined &&
        activeDpadPointerId !== null &&
        e.pointerId !== activeDpadPointerId
      )
        return;
      try {
        if (
          activeDpadPointerId !== null &&
          btn.hasPointerCapture(activeDpadPointerId)
        ) {
          btn.releasePointerCapture(activeDpadPointerId);
        }
      } catch (_) {}
      if (joyDx === dx && joyDy === dy) {
        joyDx = 0;
        joyDy = 0;
      }
      activeDpadPointerId = null;
    };
    btn.addEventListener("pointerup", stop);
    btn.addEventListener("pointercancel", stop);
    btn.addEventListener("pointerleave", stop);
    btn.addEventListener("lostpointercapture", stop);
  });

  const btnBombMobile = document.getElementById("btn-bomb-mobile");
  const mobileBombCount = document.getElementById("mobile-bomb-count");
  let lastBombTap = 0;

  function detonateOwnBombs(ownerKey = "p1") {
    let detonated = 0;
    for (let i = bombs.length - 1; i >= 0; i--) {
      if (bombs[i].owner === ownerKey) {
        explodeBomb(bombs[i], "manual");
        bombs.splice(i, 1);
        detonated++;
      }
    }
    if (detonated > 0) {
      addFloat(p1.x, p1.y - 1, `💥 x${detonated}`, cssVar("--scrap"));
    }
    return detonated > 0;
  }

  if (btnBombMobile) {
    btnBombMobile.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      inputUsed = e.pointerType === "touch" ? "touch" : "mouse";
      if (!running || paused) return;

      const now = performance.now();
      const isDoubleTap = now - lastBombTap < 300;
      lastBombTap = now;

      if (isDoubleTap) {
        detonateOwnBombs("p1");
      } else {
        plantBomb(p1);
      }
    });
  }

  function setHunter(m) {
    hunterMode = m;
    Object.entries(hBtns).forEach(([k, b]) =>
      b.classList.toggle("hunter-active", k === m),
    );
    applyHunterColors();
    draw();
  }
  hBtns.none.onclick = () => setHunter("none");
  hBtns.p1.onclick = () => setHunter("p1");
  hBtns.p2.onclick = () => setHunter("p2");

  applyTheme();
  setHunter("none");
  renderBioAndRecord();
  resizeCanvas();
  initGrid();
  updateHUD();
  draw();
  requestAnimationFrame(loop);

  if (!save.firstVisitDone) {
    document.getElementById("firstVisitOverlay").classList.remove("hidden");
    document.getElementById("menu").classList.add("hidden");
  } else {
    document.getElementById("menu").classList.remove("hidden");
  }
})();
