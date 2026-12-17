const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// ---------- Jugador (v0.1) ----------
const START = { x: 40, y: 170 };

const player = {
  x: START.x,
  y: START.y,
  width: 26,
  height: 26,
  speed: 220, // píxeles por segundo
  color: "#67f9ef"
};

// ---------- [NUEVO v0.2] 03 / Núcleos de energía ----------
const corePositions = [
  [160, 70],
  [320, 120],
  [490, 60],
  [250, 280],
  [550, 250]
];

function createCores() {
  return corePositions.map(([x, y]) => ({
    x: x,
    y: y,
    width: 22,
    height: 22,
    collected: false
  }));
}

let energyCores = createCores();
let score = 0;
let collected = 0;
let particles = [];

// ---------- Entrada: teclado (v0.1) ----------
const keys = {};

window.addEventListener("keydown", e => {
  keys[e.key.toLowerCase()] = true;
  if (["arrowup", "arrowdown", "arrowleft", "arrowright"].includes(e.key.toLowerCase())) {
    e.preventDefault();
  }
});

window.addEventListener("keyup", e => {
  keys[e.key.toLowerCase()] = false;
});

// ---------- Entrada: controles táctiles (v0.1) ----------
const touch = { up: false, down: false, left: false, right: false };

document.querySelectorAll(".pad").forEach(btn => {
  const dir = btn.dataset.dir;

  const press = e => {
    e.preventDefault();
    touch[dir] = true;
    btn.classList.add("active");
  };

  const release = () => {
    touch[dir] = false;
    btn.classList.remove("active");
  };

  btn.addEventListener("pointerdown", press);
  btn.addEventListener("pointerup", release);
  btn.addEventListener("pointerleave", release);
  btn.addEventListener("pointercancel", release);
});

// ---------- [NUEVO v0.2] 05 / Colisiones AABB ----------
function collision(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function checkCollection() {
  energyCores.forEach(core => {
    if (!core.collected && collision(player, core)) {
      core.collected = true;
      score += 100;
      collected++;

      createBurst(
        core.x + core.width / 2,
        core.y + core.height / 2
      );

      playTone(660, 0.12);
    }
  });
}

// ---------- [NUEVO v0.2] 07 / Partículas ----------
function createBurst(x, y, color = "#ffe66d") {
  for (let i = 0; i < 20; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 40 + Math.random() * 100;

    particles.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.65,
      color: color
    });
  }
}

function updateParticles(dt) {
  particles.forEach(p => {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  });

  particles = particles.filter(p => p.life > 0);
}

function drawParticles() {
  ctx.save();

  particles.forEach(p => {
    ctx.globalAlpha = p.life / 0.65;
    ctx.fillStyle = p.color;

    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();
}

// ---------- [NUEVO v0.2] 08 / Audio (Web Audio API) ----------
let audioCtx;

function unlockAudio() {
  const AudioEngine =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioEngine) return;

  if (!audioCtx) audioCtx = new AudioEngine();

  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
}

window.addEventListener("pointerdown", unlockAudio);
window.addEventListener("keydown", unlockAudio);

function playTone(freq = 660, duration = 0.12) {
  if (!audioCtx || audioCtx.state !== "running") return;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(
    0.001, audioCtx.currentTime + duration
  );

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

// ---------- Actualización ----------
function update(dt) {
  let dx = 0;
  let dy = 0;

  if (keys["a"] || keys["arrowleft"] || touch.left) dx -= 1;
  if (keys["d"] || keys["arrowright"] || touch.right) dx += 1;
  if (keys["w"] || keys["arrowup"] || touch.up) dy -= 1;
  if (keys["s"] || keys["arrowdown"] || touch.down) dy += 1;

  // Normalizar diagonales para que no sean más rápidas
  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }

  player.x += dx * player.speed * dt;
  player.y += dy * player.speed * dt;

  // Limitar la posición del jugador al canvas (debajo del HUD de 32 px)
  player.x = Math.max(0, Math.min(canvas.width - player.width, player.x));
  player.y = Math.max(32, Math.min(canvas.height - player.height, player.y));

  // [NUEVO v0.2]
  checkCollection();
  updateParticles(dt);
}

// ---------- Dibujo ----------
function drawGrid() {
  ctx.strokeStyle = "rgba(103, 249, 239, 0.08)";
  ctx.lineWidth = 1;

  for (let x = 0; x <= canvas.width; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, canvas.height);
    ctx.stroke();
  }

  for (let y = 0; y <= canvas.height; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(canvas.width, y + 0.5);
    ctx.stroke();
  }
}

// [NUEVO v0.2] 04 / Coleccionables
function drawCores() {
  energyCores.forEach(core => {
    if (core.collected) return;

    ctx.save();
    ctx.translate(
      core.x + core.width / 2,
      core.y + core.height / 2
    );

    ctx.shadowColor = "#ffe66d";
    ctx.shadowBlur = 15;
    ctx.fillStyle = "#ffe66d";

    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(11, 0);
    ctx.lineTo(0, 11);
    ctx.lineTo(-11, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
}

function drawPlayer() {
  ctx.save();
  ctx.shadowColor = player.color;
  ctx.shadowBlur = 18;
  ctx.fillStyle = player.color;
  ctx.fillRect(player.x, player.y, player.width, player.height);

  // Visor del dron
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#080d1b";
  ctx.fillRect(player.x + 6, player.y + 8, player.width - 12, 6);
  ctx.restore();
}

// [NUEVO v0.2] 06 / HUD
function drawHUD() {
  ctx.fillStyle = "#080d1b";
  ctx.fillRect(0, 0, canvas.width, 32);

  ctx.fillStyle = "#67f9ef";
  ctx.font = "bold 14px monospace";
  ctx.fillText(
    "ENERGIA: " + collected + "/" + energyCores.length,
    12, 21
  );
  ctx.fillText("SCORE: " + score, 230, 21);

  if (collected === energyCores.length) {
    ctx.fillStyle = "#ffe66d";
    ctx.font = "bold 18px monospace";
    ctx.fillText("ENERGIA RECUPERADA", 210, 185);
  }
}

function draw() {
  ctx.fillStyle = "#050814";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawGrid();
  drawCores();     // [NUEVO v0.2] después de la cuadrícula, antes del jugador
  drawPlayer();
  drawParticles(); // [NUEVO v0.2] antes del HUD
  drawHUD();       // [NUEVO v0.2] al final
}

// ---------- Reinicio ----------
document.getElementById("reset").addEventListener("click", () => {
  // Instrucciones existentes (v0.1)
  player.x = START.x;
  player.y = START.y;

  // [NUEVO v0.2] 09 / Reiniciar el estado de la misión
  score = 0;
  collected = 0;
  particles = [];
  energyCores = createCores();
});

// ---------- Game loop (v0.1) ----------
let lastTime = performance.now();

function gameLoop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  update(dt);
  draw();

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);