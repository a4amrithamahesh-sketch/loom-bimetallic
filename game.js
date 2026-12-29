(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelLabel = document.getElementById("level-label");
  const movesLeftEl = document.getElementById("moves-left");
  const terminalsLeftEl = document.getElementById("terminals-left");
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

  const LEVELS = [
    {
      name: "Level 1: The First Warp",
      cols: 8,
      rows: 6,
      maxMoves: 14,
      start: { x: 1, y: 2 },
      layout: [
        [0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 5, 0, 0, 4, 0, 0],
        [3, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 6, 6, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 5, 4, 0],
        [0, 0, 0, 0, 0, 0, 0, 0],
      ],
    },
    {
      name: "Level 2: Bimetallic Cross",
      cols: 10,
      rows: 7,
      maxMoves: 20,
      start: { x: 1, y: 3 },
      layout: [
        [0, 0, 0, 5, 0, 0, 0, 4, 0, 0],
        [0, 6, 0, 0, 0, 6, 0, 0, 0, 0],
        [0, 0, 0, 0, 5, 0, 0, 6, 0, 0],
        [3, 0, 0, 0, 0, 0, 0, 0, 0, 4],
        [0, 0, 6, 0, 0, 5, 0, 0, 0, 0],
        [0, 0, 0, 0, 6, 0, 0, 5, 4, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      ],
    },
  ];

  let currentLevelIdx = 0;
  let grid = [];
  let energized = [];
  let shuttle = { x: 0, y: 0, metal: CELL_COPPER };
  let movesLeft = 0;
  let gameState = "playing"; // "playing" | "won" | "lost"
  let animTime = 0;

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

    overlay.classList.add("hidden");
    evaluateCircuit();
    updateHUD();
  }

  function evaluateCircuit() {
    const lvl = LEVELS[currentLevelIdx];
    energized = Array.from({ length: lvl.rows }, () =>
      Array(lvl.cols).fill(false)
    );

    const queue = [];
    for (let y = 0; y < lvl.rows; y++) {
      for (let x = 0; x < lvl.cols; x++) {
        if (grid[y][x] === CELL_SOURCE) {
          energized[y][x] = true;
          queue.push({ x, y });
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
      for (const { dx, dy } of dirs) {
        const nx = curr.x + dx;
        const ny = curr.y + dy;
        if (nx < 0 || nx >= lvl.cols || ny < 0 || ny >= lvl.rows) continue;
        if (energized[ny][nx]) continue;

        const cell = grid[ny][nx];
        if (cell === CELL_COPPER || cell === CELL_TARGET) {
          energized[ny][nx] = true;
          queue.push({ x: nx, y: ny });
        } else if (cell === CELL_HAZARD) {
          energized[ny][nx] = true;
          overheated = true;
        }
      }
    }

    let totalTargets = 0;
    let energizedTargets = 0;
    for (let y = 0; y < lvl.rows; y++) {
      for (let x = 0; x < lvl.cols; x++) {
        if (grid[y][x] === CELL_TARGET) {
          totalTargets++;
          if (energized[y][x]) energizedTargets++;
        }
      }
    }

    if (overheated) {
      triggerEnd("lost", "OVERHEAT!", "Energized copper reached a Volatile Node.");
    } else if (totalTargets > 0 && energizedTargets === totalTargets) {
      triggerEnd("won", "WEAVE COMPLETE!", "All target terminals energized safely.");
    } else if (movesLeft <= 0) {
      triggerEnd("lost", "OUT OF THREAD!", "No shuttle weaves remaining.");
    }
  }

  function triggerEnd(state, title, msg) {
    gameState = state;
    overlayTitle.textContent = title;
    overlayMsg.textContent = msg;
    const hasNext = state === "won" && currentLevelIdx < LEVELS.length - 1;
    btnNext.style.display = hasNext ? "inline-block" : "none";
    overlay.classList.remove("hidden");
  }

  function updateHUD() {
    const lvl = LEVELS[currentLevelIdx];
    levelLabel.textContent = lvl.name;
    movesLeftEl.textContent = String(movesLeft);

    let totalTargets = 0;
    let energizedTargets = 0;
    for (let y = 0; y < lvl.rows; y++) {
      for (let x = 0; x < lvl.cols; x++) {
        if (grid[y][x] === CELL_TARGET) {
          totalTargets++;
          if (energized[y][x]) energizedTargets++;
        }
      }
    }
    terminalsLeftEl.textContent = `${energizedTargets} / ${totalTargets}`;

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

  function moveShuttle(dx, dy) {
    if (gameState !== "playing") return;
    const lvl = LEVELS[currentLevelIdx];
    const nx = shuttle.x + dx;
    const ny = shuttle.y + dy;
    if (nx >= 0 && nx < lvl.cols && ny >= 0 && ny < lvl.rows) {
      shuttle.x = nx;
      shuttle.y = ny;
    }
  }

  function weaveAtShuttle() {
    if (gameState !== "playing" || movesLeft <= 0) return;
    const current = grid[shuttle.y][shuttle.x];
    if (
      current === CELL_SOURCE ||
      current === CELL_TARGET ||
      current === CELL_HAZARD ||
      current === CELL_BLOCKED
    ) {
      return;
    }
    if (current === shuttle.metal) return;

    grid[shuttle.y][shuttle.x] = shuttle.metal;
    movesLeft--;
    evaluateCircuit();
    updateHUD();
  }

  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if (key === "r") {
      loadLevel(currentLevelIdx);
      return;
    }
    if (gameState !== "playing") return;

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
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    if (gameState !== "playing") return;
    if (e.button === 2) {
      toggleMetal();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const lvl = LEVELS[currentLevelIdx];
    const gx = Math.floor((mx - gridMetrics.offsetX) / gridMetrics.cellSize);
    const gy = Math.floor((my - gridMetrics.offsetY) / gridMetrics.cellSize);

    if (gx >= 0 && gx < lvl.cols && gy >= 0 && gy < lvl.rows) {
      shuttle.x = gx;
      shuttle.y = gy;
      weaveAtShuttle();
    }
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  btnMetal.addEventListener("click", toggleMetal);
  btnRestart.addEventListener("click", () => loadLevel(currentLevelIdx));
  btnRetry.addEventListener("click", () => loadLevel(currentLevelIdx));
  btnNext.addEventListener("click", () => {
    if (currentLevelIdx < LEVELS.length - 1) {
      loadLevel(currentLevelIdx + 1);
    }
  });

  function draw(timestamp) {
    animTime = timestamp * 0.001;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const lvl = LEVELS[currentLevelIdx];
    const { cellSize, offsetX, offsetY } = gridMetrics;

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
          ctx.fillStyle = isHot ? "#ff944d" : "#b8622a";
          ctx.fillRect(px + 8, py + 8, cellSize - 16, cellSize - 16);
          if (isHot) {
            ctx.strokeStyle = "#ffd1a8";
            ctx.lineWidth = 2;
            ctx.strokeRect(px + 8, py + 8, cellSize - 16, cellSize - 16);
          }
        } else if (cell === CELL_STEEL) {
          ctx.fillStyle = "#6c8496";
          ctx.fillRect(px + 8, py + 8, cellSize - 16, cellSize - 16);
          ctx.strokeStyle = "#9ab3c4";
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 10, py + 10, cellSize - 20, cellSize - 20);
        } else if (cell === CELL_BLOCKED) {
          ctx.fillStyle = "#2b3242";
          ctx.fillRect(px + 4, py + 4, cellSize - 8, cellSize - 8);
        } else if (cell === CELL_SOURCE) {
          const pulse = 0.85 + 0.15 * Math.sin(animTime * 4);
          ctx.fillStyle = "#ff7b29";
          ctx.beginPath();
          ctx.arc(
            px + cellSize / 2,
            py + cellSize / 2,
            (cellSize * 0.32) * pulse,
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
            cellSize * 0.3,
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
        }
      }
    }

    // Shuttle cursor
    const sx = offsetX + shuttle.x * cellSize;
    const sy = offsetY + shuttle.y * cellSize;
    ctx.strokeStyle = shuttle.metal === CELL_COPPER ? "#ffb074" : "#b8d4e8";
    ctx.lineWidth = 3;
    ctx.strokeRect(sx + 3, sy + 3, cellSize - 6, cellSize - 6);

    requestAnimationFrame(draw);
  }

  loadLevel(0);
  requestAnimationFrame(draw);
})();
