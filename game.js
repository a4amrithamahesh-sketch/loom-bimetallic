(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelLabel = document.getElementById("level-label");
  const heatValueEl = document.getElementById("heat-value");
  const thresholdValueEl = document.getElementById("threshold-value");
  const movesLeftEl = document.getElementById("moves-left");
  const terminalsLeftEl = document.getElementById("terminals-left");
  const latchesLeftEl = document.getElementById("latches-left");
  const btnMetal = document.getElementById("btn-metal");
  const btnRestart = document.getElementById("btn-restart");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayMsg = document.getElementById("overlay-msg");
  const btnNext = document.getElementById("btn-next");
  const btnRetry = document.getElementById("btn-retry");

  const CELL_EMPTY = 0;
  const CELL_COPPER = 1;
  const CELL_STEEL = 2;
  const CELL_SOURCE = 3;
  const CELL_TARGET = 4;
  const CELL_HAZARD = 5;
  const CELL_BLOCKED = 6;
  const CELL_LATCH = 7;
  const CELL_TANGLED = 8;
  const LATCH_THRESHOLD = 60;

  const LEVELS = [
    {
      name: "Level 1: The First Warp",
      hint: "Weave Copper from the Heat Source through the 60° Latch to energize both Terminals. Use Steel (Q) to insulate.",
      cols: 8,
      rows: 6,
      maxMoves: 24,
      start: { x: 1, y: 2 },
      layout: [
        [0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 5, 0, 0, 4, 0, 0],
        [3, 0, 0, 7, 0, 0, 0, 0],
        [0, 0, 6, 6, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 5, 4, 0],
        [0, 0, 0, 0, 0, 0, 0, 0],
      ],
    },
    {
      name: "Level 2: Bimetallic Cross",
      hint: "Untangle amber Warp Threads (Space/Click), route through both 60° Latches, and avoid Volatile Nodes.",
      cols: 10,
      rows: 7,
      maxMoves: 30,
      start: { x: 1, y: 3 },
      layout: [
        [0, 0, 0, 5, 0, 0, 0, 4, 0, 0],
        [0, 6, 0, 0, 0, 6, 0, 0, 0, 0],
        [0, 0, 8, 0, 5, 0, 0, 6, 0, 0],
        [3, 0, 0, 7, 0, 7, 8, 0, 0, 4],
        [0, 0, 6, 0, 0, 5, 0, 0, 0, 0],
        [0, 0, 0, 0, 6, 0, 0, 5, 4, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      ],
    },
  ];

  let currentLevelIdx = 0;
  let grid = [];
  let energized = [];
  let heatMap = [];
  let shuttle = { x: 0, y: 0, metal: CELL_COPPER };
  let shuttleVisual = { x: 0, y: 0, vx: 0, vy: 0 };
  let hoverCell = null;
  let isDragging = false;
  let weaveAnims = [];
  let dustMotes = Array.from({ length: 18 }, (_, i) => ({
    x: (i * 53) % 900,
    y: (i * 37) % 560,
    r: 1 + (i % 2),
    speed: 8 + (i % 5) * 4,
    phase: i * 0.7,
  }));
  let movesLeft = 0;
  let gameState = "playing"; // "playing" | "won" | "lost"
  let animTime = 0;
  let lastTimestamp = 0;
  let hasStarted = false;

  let gridMetrics = {
    cellSize: 64,
    offsetX: 0,
    offsetY: 0,
  };

  function loadLevel(idx) {
    currentLevelIdx = idx;
    const lvl = LEVELS[idx];
    grid = lvl.layout.map((row) => row.slice());
    shuttle = {
      x: lvl.start.x,
      y: lvl.start.y,
      metal: CELL_COPPER,
    };
    shuttleVisual = { x: lvl.start.x, y: lvl.start.y, vx: 0, vy: 0 };
    weaveAnims = [];
    movesLeft = lvl.maxMoves;
    gameState = "playing";

    const paddingX = 80;
    const paddingY = 60;
    const maxW = canvas.width - paddingX * 2;
    const maxH = canvas.height - paddingY * 2;
    const cellSize = Math.floor(Math.min(maxW / lvl.cols, maxH / lvl.rows));
    gridMetrics = {
      cellSize,
      offsetX: Math.floor((canvas.width - cellSize * lvl.cols) / 2),
      offsetY: Math.floor((canvas.height - cellSize * lvl.rows) / 2),
    };

    if (!hasStarted) {
      gameState = "start";
      overlayTitle.textContent = "LOOM BIMETALLIC";
      overlayMsg.textContent =
        "Weave Copper to conduct heat through 60° Latches to Target Terminals. Use Steel to insulate and avoid Volatile Nodes.";
      btnNext.textContent = "Start Game";
      btnNext.style.display = "inline-block";
      btnRetry.style.display = "none";
      overlay.classList.remove("hidden");
    } else {
      btnNext.textContent = "Next Level";
      btnRetry.style.display = "inline-block";
      overlay.classList.add("hidden");
    }
    evaluateCircuit();
    updateHUD();
  }

  function evaluateCircuit() {
    const lvl = LEVELS[currentLevelIdx];
    energized = Array.from({ length: lvl.rows }, () =>
      Array(lvl.cols).fill(false)
    );
    heatMap = Array.from({ length: lvl.rows }, () =>
      Array(lvl.cols).fill(0)
    );

    const queue = [];
    for (let y = 0; y < lvl.rows; y++) {
      for (let x = 0; x < lvl.cols; x++) {
        if (grid[y][x] === CELL_SOURCE) {
          energized[y][x] = true;
          heatMap[y][x] = 100;
          queue.push({ x, y, heat: 100 });
        }
      }
    }

    const dirs = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ];

    let overheated = false;
    while (queue.length > 0) {
      const curr = queue.shift();
      const nextHeat = Math.max(20, curr.heat - 10);
      for (const { dx, dy } of dirs) {
        const nx = curr.x + dx;
        const ny = curr.y + dy;
        if (nx < 0 || nx >= lvl.cols || ny < 0 || ny >= lvl.rows) continue;
        if (energized[ny][nx]) continue;

        const cell = grid[ny][nx];
        if (cell === CELL_COPPER || cell === CELL_TARGET) {
          energized[ny][nx] = true;
          heatMap[ny][nx] = nextHeat;
          queue.push({ x: nx, y: ny, heat: nextHeat });
        } else if (cell === CELL_LATCH) {
          if (nextHeat >= LATCH_THRESHOLD) {
            energized[ny][nx] = true;
            heatMap[ny][nx] = nextHeat;
            queue.push({ x: nx, y: ny, heat: nextHeat });
          }
        } else if (cell === CELL_HAZARD) {
          energized[ny][nx] = true;
          heatMap[ny][nx] = nextHeat;
          overheated = true;
        }
      }
    }

    let totalTargets = 0;
    let energizedTargets = 0;
    let totalLatches = 0;
    let activeLatches = 0;
    for (let y = 0; y < lvl.rows; y++) {
      for (let x = 0; x < lvl.cols; x++) {
        if (grid[y][x] === CELL_TARGET) {
          totalTargets++;
          if (energized[y][x]) energizedTargets++;
        } else if (grid[y][x] === CELL_LATCH) {
          totalLatches++;
          if (energized[y][x]) activeLatches++;
        }
      }
    }

    const allTargetsLit = totalTargets > 0 && energizedTargets === totalTargets;
    const allLatchesLit = activeLatches === totalLatches;

    if (overheated) {
      triggerEnd("lost", "OVERHEAT!", "Energized copper reached a Volatile Node.");
    } else if (allTargetsLit && allLatchesLit) {
      triggerEnd("won", "WEAVE COMPLETE!", "All terminals and latches energized safely.");
    } else if (movesLeft <= 0) {
      triggerEnd("lost", "OUT OF THREAD!", "No shuttle weaves remaining.");
    }
  }

  function triggerEnd(state, title, msg) {
    gameState = state;
    const isFinalWin = state === "won" && currentLevelIdx === LEVELS.length - 1;
    overlayTitle.textContent = isFinalWin ? "MASTER WEAVER!" : title;
    overlayMsg.textContent = isFinalWin
      ? "All levels completed! Press R to replay or Next to restart from Level 1."
      : msg;
    const hasNext = state === "won" && currentLevelIdx < LEVELS.length - 1;
    btnNext.style.display = hasNext ? "inline-block" : "none";
    overlay.classList.remove("hidden");
  }

  function updateHUD() {
    const lvl = LEVELS[currentLevelIdx];
    levelLabel.textContent = `${lvl.name} (${currentLevelIdx + 1}/${LEVELS.length})`;
    movesLeftEl.textContent = String(movesLeft);
    movesLeftEl.classList.toggle("low", movesLeft <= 5);
    thresholdValueEl.textContent = `${LATCH_THRESHOLD}°`;

    let totalTargets = 0;
    let energizedTargets = 0;
    let totalLatches = 0;
    let activeLatches = 0;
    let maxHeat = 0;
    for (let y = 0; y < lvl.rows; y++) {
      for (let x = 0; x < lvl.cols; x++) {
        if (heatMap[y] && heatMap[y][x] > maxHeat) {
          maxHeat = heatMap[y][x];
        }
        if (grid[y][x] === CELL_TARGET) {
          totalTargets++;
          if (energized[y][x]) energizedTargets++;
        } else if (grid[y][x] === CELL_LATCH) {
          totalLatches++;
          if (energized[y][x]) activeLatches++;
        }
      }
    }
    heatValueEl.textContent = `${maxHeat}°`;
    terminalsLeftEl.textContent = `${energizedTargets} / ${totalTargets}`;
    latchesLeftEl.textContent = `${activeLatches} / ${totalLatches}`;

    if (shuttle.metal === CELL_COPPER) {
      btnMetal.textContent = "COPPER (Q)";
      btnMetal.className = "metal-pill copper";
    } else {
      btnMetal.textContent = "STEEL (Q)";
      btnMetal.className = "metal-pill steel";
    }
  }

  function toggleMetal() {
    if (gameState !== "playing") return;
    shuttle.metal = shuttle.metal === CELL_COPPER ? CELL_STEEL : CELL_COPPER;
    updateHUD();
  }

  function isColliding(gx, gy) {
    const lvl = LEVELS[currentLevelIdx];
    if (gx < 0 || gx >= lvl.cols || gy < 0 || gy >= lvl.rows) return true;
    return grid[gy][gx] === CELL_BLOCKED;
  }

  function moveShuttle(dx, dy) {
    if (gameState !== "playing" || movesLeft <= 0) return;
    const nx = shuttle.x + dx;
    const ny = shuttle.y + dy;
    if (!isColliding(nx, ny)) {
      shuttle.x = nx;
      shuttle.y = ny;
      movesLeft--;
      evaluateCircuit();
      updateHUD();
    } else {
      // Collision recoil impulse
      shuttleVisual.vx += dx * 6;
      shuttleVisual.vy += dy * 6;
    }
  }

  function weaveAtShuttle() {
    if (gameState !== "playing" || movesLeft <= 0) return;
    const current = grid[shuttle.y][shuttle.x];
    if (
      current === CELL_SOURCE ||
      current === CELL_TARGET ||
      current === CELL_HAZARD ||
      current === CELL_BLOCKED ||
      current === CELL_LATCH
    ) {
      return;
    }
    if (current === CELL_TANGLED) {
      grid[shuttle.y][shuttle.x] = CELL_EMPTY;
      weaveAnims.push({ x: shuttle.x, y: shuttle.y, progress: 0 });
      movesLeft--;
      evaluateCircuit();
      updateHUD();
      return;
    }
    if (current === shuttle.metal) return;

    grid[shuttle.y][shuttle.x] = shuttle.metal;
    weaveAnims.push({ x: shuttle.x, y: shuttle.y, progress: 0 });
    movesLeft--;
    evaluateCircuit();
    updateHUD();
  }

  function unweaveAtShuttle() {
    if (gameState !== "playing") return;
    const current = grid[shuttle.y][shuttle.x];
    if (current === CELL_COPPER || current === CELL_STEEL) {
      grid[shuttle.y][shuttle.x] = CELL_EMPTY;
      movesLeft++;
      evaluateCircuit();
      updateHUD();
    }
  }

  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if (key === "r") {
      loadLevel(currentLevelIdx);
      return;
    }
    if (gameState !== "playing") {
      if (key === "enter" || key === " ") {
        e.preventDefault();
        if (gameState === "start") {
          hasStarted = true;
          loadLevel(0);
        } else if (gameState === "won" && currentLevelIdx < LEVELS.length - 1) {
          loadLevel(currentLevelIdx + 1);
        } else {
          loadLevel(currentLevelIdx);
        }
      }
      return;
    }

    if (key === "arrowup" || key === "w") {
      e.preventDefault();
      moveShuttle(0, -1);
    } else if (key === "arrowdown" || key === "s") {
      e.preventDefault();
      moveShuttle(0, 1);
    } else if (key === "arrowleft" || key === "a") {
      e.preventDefault();
      moveShuttle(-1, 0);
    } else if (key === "arrowright" || key === "d") {
      e.preventDefault();
      moveShuttle(1, 0);
    } else if (key === " " || key === "enter") {
      e.preventDefault();
      weaveAtShuttle();
    } else if (key === "q" || key === "tab") {
      e.preventDefault();
      toggleMetal();
    } else if (key === "backspace" || key === "x") {
      e.preventDefault();
      unweaveAtShuttle();
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    if (gameState !== "playing") return;
    if (e.button === 2) {
      toggleMetal();
      return;
    }
    isDragging = true;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const lvl = LEVELS[currentLevelIdx];
    const gx = Math.floor((mx - gridMetrics.offsetX) / gridMetrics.cellSize);
    const gy = Math.floor((my - gridMetrics.offsetY) / gridMetrics.cellSize);

    if (gx >= 0 && gx < lvl.cols && gy >= 0 && gy < lvl.rows && !isColliding(gx, gy)) {
      if (shuttle.x !== gx || shuttle.y !== gy) {
        if (movesLeft <= 0) return;
        shuttle.x = gx;
        shuttle.y = gy;
        movesLeft--;
      }
      weaveAtShuttle();
    }
  });

  window.addEventListener("mouseup", () => {
    isDragging = false;
  });

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const lvl = LEVELS[currentLevelIdx];
    const gx = Math.floor((mx - gridMetrics.offsetX) / gridMetrics.cellSize);
    const gy = Math.floor((my - gridMetrics.offsetY) / gridMetrics.cellSize);
    if (gx >= 0 && gx < lvl.cols && gy >= 0 && gy < lvl.rows) {
      hoverCell = { x: gx, y: gy };
      if (isDragging && gameState === "playing") {
        shuttle.x = gx;
        shuttle.y = gy;
        weaveAtShuttle();
      }
    } else {
      hoverCell = null;
    }
  });

  canvas.addEventListener("mouseleave", () => {
    hoverCell = null;
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  btnMetal.addEventListener("click", toggleMetal);
  btnRestart.addEventListener("click", () => loadLevel(currentLevelIdx));
  btnRetry.addEventListener("click", () => loadLevel(currentLevelIdx));
  btnNext.addEventListener("click", () => {
    if (gameState === "start") {
      hasStarted = true;
      loadLevel(0);
    } else if (currentLevelIdx < LEVELS.length - 1) {
      loadLevel(currentLevelIdx + 1);
    }
  });

  function drawLoftEnvironment(t) {
    const w = canvas.width;
    const h = canvas.height;

    // Warm industrial loft wall gradient
    const wallGrad = ctx.createLinearGradient(0, 0, 0, h);
    wallGrad.addColorStop(0, "#18141c");
    wallGrad.addColorStop(0.6, "#141822");
    wallGrad.addColorStop(1, "#0d1017");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle brick / timber loft paneling lines
    ctx.strokeStyle = "rgba(255, 220, 180, 0.03)";
    ctx.lineWidth = 1;
    for (let y = 30; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Arched loft windows (left & right) with warm light beams
    const windowXs = [70, w - 150];
    for (const wx of windowXs) {
      ctx.fillStyle = "#1f2838";
      ctx.beginPath();
      ctx.roundRect(wx, 40, 80, 150, [40, 40, 4, 4]);
      ctx.fill();
      ctx.strokeStyle = "#364156";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Window panes
      ctx.beginPath();
      ctx.moveTo(wx + 40, 40);
      ctx.lineTo(wx + 40, 190);
      ctx.moveTo(wx, 115);
      ctx.lineTo(wx + 80, 115);
      ctx.stroke();

      // Soft volumetric light beam
      const beamGrad = ctx.createLinearGradient(wx + 40, 60, wx + 80, h);
      beamGrad.addColorStop(0, "rgba(243, 179, 107, 0.09)");
      beamGrad.addColorStop(1, "rgba(243, 179, 107, 0)");
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(wx, 190);
      ctx.lineTo(wx + 80, 190);
      ctx.lineTo(wx + 150, h);
      ctx.lineTo(wx - 40, h);
      ctx.closePath();
      ctx.fill();
    }

    // Hanging tapestries on the loft walls
    const tapestries = [
      { x: 180, y: 24, w: 44, h: 110, c1: "#8f3d2e", c2: "#d97736" },
      { x: w - 224, y: 24, w: 44, h: 110, c1: "#2f4b5e", c2: "#7c98ab" },
    ];
    for (const tap of tapestries) {
      ctx.fillStyle = "#4b382a";
      ctx.fillRect(tap.x - 6, tap.y, tap.w + 12, 6);
      ctx.fillStyle = tap.c1;
      ctx.fillRect(tap.x, tap.y + 6, tap.w, tap.h);
      ctx.fillStyle = tap.c2;
      ctx.beginPath();
      ctx.moveTo(tap.x + tap.w / 2, tap.y + 24);
      ctx.lineTo(tap.x + tap.w - 8, tap.y + 58);
      ctx.lineTo(tap.x + tap.w / 2, tap.y + 92);
      ctx.lineTo(tap.x + 8, tap.y + 58);
      ctx.closePath();
      ctx.fill();
    }

    // Wooden & iron loft ledges / platforms
    const ledges = [
      { x: 20, y: 260, w: 120, h: 14 },
      { x: w - 140, y: 260, w: 120, h: 14 },
      { x: 0, y: h - 34, w: w, h: 34 },
    ];
    for (const ledge of ledges) {
      ctx.fillStyle = "#3a2b22";
      ctx.fillRect(ledge.x, ledge.y, ledge.w, ledge.h);
      ctx.fillStyle = "#594335";
      ctx.fillRect(ledge.x, ledge.y, ledge.w, 4);
    }

    // Background weaving machines: spinning bobbins on left & right ledges
    const machines = [
      { x: 55, y: 232, color: "#d97736" },
      { x: 100, y: 232, color: "#7c98ab" },
      { x: w - 100, y: 232, color: "#7c98ab" },
      { x: w - 55, y: 232, color: "#d97736" },
    ];
    for (const m of machines) {
      ctx.fillStyle = "#262d3d";
      ctx.fillRect(m.x - 14, m.y + 8, 28, 20);
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(t * 1.4);
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#141821";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 10);
      ctx.stroke();
      ctx.restore();
    }
  }

  function computeBendingAngle(x, y, heat, t) {
    if (heat <= 0) return 0;
    const lvl = LEVELS[currentLevelIdx];
    let hasSteelNeighbor = false;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < lvl.cols && ny >= 0 && ny < lvl.rows) {
        if (grid[ny][nx] === CELL_STEEL) {
          hasSteelNeighbor = true;
          break;
        }
      }
    }
    const maxAngle = hasSteelNeighbor ? 0.14 : 0.06;
    return (heat / 100) * maxAngle * Math.sin(t * 4 + x * 0.6 + y * 0.4);
  }

  function update(dt) {
    animTime += dt;

    // Spring-damped shuttle movement physics
    const stiffness = 180;
    const damping = 18;
    const ax = (shuttle.x - shuttleVisual.x) * stiffness - shuttleVisual.vx * damping;
    const ay = (shuttle.y - shuttleVisual.y) * stiffness - shuttleVisual.vy * damping;
    shuttleVisual.vx += ax * dt;
    shuttleVisual.vy += ay * dt;
    shuttleVisual.x += shuttleVisual.vx * dt;
    shuttleVisual.y += shuttleVisual.vy * dt;

    // Update weave placement animations
    for (let i = weaveAnims.length - 1; i >= 0; i--) {
      weaveAnims[i].progress += dt * 3.5;
      if (weaveAnims[i].progress >= 1) {
        weaveAnims.splice(i, 1);
      }
    }

    // Update floating loft dust motes
    for (const m of dustMotes) {
      m.y -= m.speed * dt;
      m.x += Math.sin(animTime * 1.2 + m.phase) * 6 * dt;
      if (m.y < 0) {
        m.y = canvas.height;
        m.x = (m.x + 137) % canvas.width;
      }
    }
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawLoftEnvironment(animTime);

    // Floating dust motes in loft light
    ctx.fillStyle = "rgba(243, 195, 130, 0.28)";
    for (const m of dustMotes) {
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const lvl = LEVELS[currentLevelIdx];
    const { cellSize, offsetX, offsetY } = gridMetrics;

    // Guided level instruction banner
    if (lvl.hint) {
      ctx.fillStyle = "rgba(20, 24, 33, 0.85)";
      ctx.fillRect(offsetX - 18, offsetY - 46, lvl.cols * cellSize + 36, 22);
      ctx.fillStyle = "#f3b36b";
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(lvl.hint, canvas.width / 2, offsetY - 35);
    }

    // Loom frame background
    ctx.fillStyle = "#171c26";
    ctx.fillRect(
      offsetX - 18,
      offsetY - 18,
      lvl.cols * cellSize + 36,
      lvl.rows * cellSize + 36
    );
    ctx.strokeStyle = "#364156";
    ctx.lineWidth = 2;
    ctx.strokeRect(
      offsetX - 18,
      offsetY - 18,
      lvl.cols * cellSize + 36,
      lvl.rows * cellSize + 36
    );

    // Warp (vertical) & Weft (horizontal) guide threads
    ctx.strokeStyle = "rgba(150, 170, 200, 0.14)";
    ctx.lineWidth = 2;
    for (let x = 0; x < lvl.cols; x++) {
      const cx = offsetX + x * cellSize + cellSize / 2;
      ctx.beginPath();
      ctx.moveTo(cx, offsetY - 10);
      ctx.lineTo(cx, offsetY + lvl.rows * cellSize + 10);
      ctx.stroke();
    }
    for (let y = 0; y < lvl.rows; y++) {
      const cy = offsetY + y * cellSize + cellSize / 2;
      ctx.beginPath();
      ctx.moveTo(offsetX - 10, cy);
      ctx.lineTo(offsetX + lvl.cols * cellSize + 10, cy);
      ctx.stroke();
    }

    // Cells
    for (let y = 0; y < lvl.rows; y++) {
      for (let x = 0; x < lvl.cols; x++) {
        const px = offsetX + x * cellSize;
        const py = offsetY + y * cellSize;
        const cell = grid[y][x];
        const isHot = energized[y][x];

        ctx.fillStyle = "#10141c";
        ctx.fillRect(px + 2, py + 2, cellSize - 4, cellSize - 4);

        if (cell === CELL_COPPER) {
          const heat = heatMap[y][x];
          const angle = isHot ? computeBendingAngle(x, y, heat, animTime) : 0;
          const bendOffset = isHot ? Math.sin(angle) * 12 : 0;
          const cxCell = px + cellSize / 2;
          const cyCell = py + cellSize / 2 + bendOffset;

          ctx.save();
          ctx.translate(cxCell, cyCell);
          ctx.rotate(angle);

          if (isHot) {
            const lightness = 45 + Math.round((heat / 100) * 22);
            ctx.fillStyle = `hsl(24, 95%, ${lightness}%)`;
          } else {
            ctx.fillStyle = "#b8622a";
          }
          const half = (cellSize - 16) / 2;
          ctx.fillRect(-half, -half, cellSize - 16, cellSize - 16);

          if (isHot) {
            ctx.strokeStyle = "#ffd1a8";
            ctx.lineWidth = 2;
            ctx.strokeRect(-half, -half, cellSize - 16, cellSize - 16);
            // Dynamic heat value readout
            ctx.fillStyle = "#1b120c";
            ctx.font = "bold 11px Segoe UI, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(`${heat}°`, 0, 0);
          }
          ctx.restore();

          if (isHot) {
            // Thermal strip bridges to adjacent energized copper/source/target
            ctx.fillStyle = "#ffae66";
            if (x + 1 < lvl.cols && energized[y][x + 1]) {
              ctx.fillRect(px + cellSize - 8, py + cellSize / 2 - 4 + bendOffset, 16, 8);
            }
            if (y + 1 < lvl.rows && energized[y + 1][x]) {
              ctx.fillRect(px + cellSize / 2 - 4, py + cellSize - 8 + bendOffset, 8, 16);
            }
          }
        } else if (cell === CELL_STEEL) {
          ctx.fillStyle = "#6c8496";
          ctx.fillRect(px + 8, py + 8, cellSize - 16, cellSize - 16);
          ctx.strokeStyle = "#9ab3c4";
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 10, py + 10, cellSize - 20, cellSize - 20);
          // Steel rivet detail
          ctx.fillStyle = "#c2d4e0";
          ctx.fillRect(px + cellSize / 2 - 2, py + cellSize / 2 - 2, 4, 4);
          // Bimetallic junction clasp when Steel meets Copper
          if (x + 1 < lvl.cols && grid[y][x + 1] === CELL_COPPER) {
            ctx.fillStyle = "#f3b36b";
            ctx.fillRect(px + cellSize - 5, py + cellSize / 2 - 6, 10, 12);
          }
          if (y + 1 < lvl.rows && grid[y + 1][x] === CELL_COPPER) {
            ctx.fillStyle = "#f3b36b";
            ctx.fillRect(px + cellSize / 2 - 6, py + cellSize - 5, 12, 10);
          }
        } else if (cell === CELL_BLOCKED) {
          ctx.fillStyle = "#2b3242";
          ctx.fillRect(px + 4, py + 4, cellSize - 8, cellSize - 8);
          ctx.strokeStyle = "#414b61";
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 6, py + 6, cellSize - 12, cellSize - 12);
        } else if (cell === CELL_SOURCE) {
          const pulse = 0.85 + 0.15 * Math.sin(animTime * 4);
          ctx.save();
          ctx.translate(px + cellSize / 2, py + cellSize / 2);
          ctx.rotate(animTime * 0.8);
          ctx.strokeStyle = "#ffb067";
          ctx.lineWidth = 2;
          ctx.strokeRect(-cellSize * 0.24, -cellSize * 0.24, cellSize * 0.48, cellSize * 0.48);
          ctx.restore();
          ctx.fillStyle = "#ff7b29";
          ctx.beginPath();
          ctx.arc(
            px + cellSize / 2,
            py + cellSize / 2,
            (cellSize * 0.28) * pulse,
            0,
            Math.PI * 2
          );
          ctx.fill();
        } else if (cell === CELL_TARGET) {
          ctx.fillStyle = isHot ? "#ffe066" : "#8a7024";
          ctx.beginPath();
          ctx.arc(
            px + cellSize / 2,
            py + cellSize / 2,
            cellSize * 0.28,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.strokeStyle = "#f5c542";
          ctx.lineWidth = 3;
          ctx.stroke();
        } else if (cell === CELL_HAZARD) {
          ctx.fillStyle = isHot ? "#ff3b3b" : "#992b2b";
          ctx.beginPath();
          ctx.moveTo(px + cellSize / 2, py + 10);
          ctx.lineTo(px + cellSize - 10, py + cellSize - 12);
          ctx.lineTo(px + 10, py + cellSize - 12);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "#ff8585";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else if (cell === CELL_LATCH) {
          ctx.fillStyle = isHot ? "#2e5c46" : "#242c3a";
          ctx.fillRect(px + 6, py + 6, cellSize - 12, cellSize - 12);
          ctx.strokeStyle = isHot ? "#5ee09b" : "#7c98ab";
          ctx.lineWidth = 2.5;
          ctx.strokeRect(px + 6, py + 6, cellSize - 12, cellSize - 12);
          ctx.fillStyle = isHot ? "#a8ffd0" : "#b0bec5";
          ctx.font = "bold 10px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(`${LATCH_THRESHOLD}°`, px + cellSize / 2, py + cellSize / 2);
        } else if (cell === CELL_TANGLED) {
          ctx.strokeStyle = "#e8a838";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (let i = 0; i < 3; i++) {
            const oy = py + 14 + i * ((cellSize - 28) / 2);
            ctx.moveTo(px + 10, oy);
            ctx.quadraticCurveTo(
              px + cellSize / 2 + Math.sin(animTime * 4 + i) * 6,
              oy - 8,
              px + cellSize - 10,
              oy
            );
          }
          ctx.stroke();
        }
      }
    }

    // Interactive hover preview
    if (hoverCell && gameState === "playing") {
      const hx = offsetX + hoverCell.x * cellSize;
      const hy = offsetY + hoverCell.y * cellSize;
      ctx.fillStyle =
        shuttle.metal === CELL_COPPER
          ? "rgba(217, 119, 54, 0.22)"
          : "rgba(124, 152, 171, 0.22)";
      ctx.fillRect(hx + 4, hy + 4, cellSize - 8, cellSize - 8);
    }

    // Weave placement ripple animations
    for (const anim of weaveAnims) {
      const ax = offsetX + anim.x * cellSize + cellSize / 2;
      const ay = offsetY + anim.y * cellSize + cellSize / 2;
      const radius = (cellSize * 0.45) * (0.4 + anim.progress * 0.8);
      ctx.strokeStyle = `rgba(255, 220, 160, ${1 - anim.progress})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ax, ay, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player Character: Bimetallic Shuttle (smoothly interpolated)
    const sx = offsetX + shuttleVisual.x * cellSize;
    const sy = offsetY + shuttleVisual.y * cellSize;
    const cx = sx + cellSize / 2;
    const cy = sy + cellSize / 2;
    const isCopper = shuttle.metal === CELL_COPPER;

    ctx.strokeStyle = isCopper ? "#ffb074" : "#b8d4e8";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(sx + 3, sy + 3, cellSize - 6, cellSize - 6);

    // Shuttle boat silhouette
    ctx.fillStyle = "#3d2c20";
    ctx.beginPath();
    ctx.moveTo(cx - cellSize * 0.34, cy);
    ctx.lineTo(cx, cy - cellSize * 0.16);
    ctx.lineTo(cx + cellSize * 0.34, cy);
    ctx.lineTo(cx, cy + cellSize * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isCopper ? "#ff944d" : "#9ab3c4";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Shuttle bobbin core
    ctx.fillStyle = isCopper ? "#ff8c42" : "#8fb3cc";
    ctx.beginPath();
    ctx.arc(cx, cy, cellSize * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  function loop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  loadLevel(0);
  requestAnimationFrame(loop);
})();
