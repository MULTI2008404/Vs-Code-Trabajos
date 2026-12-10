/* =====================================================================
   PIXEL WILDS — game.js
   Videojuego 2D de supervivencia, exploración y construcción.
   HTML5 Canvas + Web Audio API + JavaScript puro (sin librerías).

   Índice rápido (busca estos rótulos para modificar el juego):
   ⇩ TAMAÑO DEL MUNDO ............ CONFIG.WORLD_WIDTH / WORLD_HEIGHT
   ⇩ VIDA DEL PERSONAJE .......... CONFIG.PLAYER_MAX_HP
   ⇩ VELOCIDAD DE MOVIMIENTO ..... CONFIG.PLAYER_SPEED / JUMP_VELOCITY
   ⇩ TAMAÑO DEL VIDEOJUEGO ....... CONFIG.VIEW_HEIGHT (y variables CSS en style.css)
   ⇩ CONTROLES ................... KEYBINDS
   ⇩ TEXTURAS .................... sección "TEXTURAS"
   ⇩ DAÑO DE LAS ARMAS ........... sección "OBJETOS" (propiedad damage)
   ⇩ RECETAS DE FABRICACIÓN ...... RECIPES
   ⇩ APARICIÓN DE ENEMIGOS ....... CONFIG.MAX_ENEMIES_* y Game.spawnEnemies()
   ⇩ LOGROS ...................... ACHIEVEMENTS
   ===================================================================== */
(() => {
'use strict';

/* =====================================================================
   CONFIGURACIÓN GENERAL
   ===================================================================== */
const TILE = 16; // Tamaño de los bloques en píxeles (16 × 16)

const CONFIG = {
  // ⇩ TAMAÑO DEL MUNDO (en bloques)
  WORLD_WIDTH: 350,
  WORLD_HEIGHT: 100,

  // ⇩ VIDA DEL PERSONAJE
  PLAYER_MAX_HP: 100,
  INVULNERABILITY_TIME: 0.8,   // segundos de invulnerabilidad tras recibir daño
  FALL_SAFE_TILES: 11,         // bloques de caída sin daño
  FALL_DAMAGE_PER_TILE: 7,

  // ⇩ VELOCIDAD DE MOVIMIENTO
  PLAYER_SPEED: 118,           // píxeles por segundo
  PLAYER_ACCEL: 1300,
  JUMP_VELOCITY: 445,
  GRAVITY: 1350,
  MAX_FALL_SPEED: 900,
  REACH_TILES: 5.5,            // alcance para picar y colocar bloques

  // ⇩ TAMAÑO DEL VIDEOJUEGO: altura aproximada del mundo visible (en píxeles de juego).
  // Un valor menor acerca la cámara; uno mayor la aleja.
  VIEW_HEIGHT: 420,

  // Ciclo de día y noche (segundos por ciclo completo)
  DAY_LENGTH: 300,

  // ⇩ APARICIÓN DE ENEMIGOS
  MAX_ENEMIES_DAY: 6,
  MAX_ENEMIES_NIGHT: 8,
  MAX_ENEMIES_UNDERGROUND: 9,
  SPAWN_INTERVAL: 2.2,         // segundos (aproximados) entre intentos de aparición
  SPAWN_MIN_DIST: 24,          // en bloques: nunca aparecen encima del jugador
  DESPAWN_DIST: 75,

  AUTOSAVE_INTERVAL: 20,
  MAX_PARTICLES: 450,
  SAVE_KEY: 'pixelwilds_save_v1',
  ACH_KEY: 'pixelwilds_achievements_v1',
  SETTINGS_KEY: 'pixelwilds_settings_v1',
};

// ⇩ CONTROLES: códigos de tecla (KeyboardEvent.code) asociados a cada acción
const KEYBINDS = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space', 'KeyW', 'ArrowUp'],
  inventory: ['KeyE'],
  crafting: ['KeyC'],
  chest: ['KeyF'],
  achievements: ['KeyL'],
  pause: ['KeyP'],
  fullscreen: ['F11'],
  close: ['Escape'],
};

/* =====================================================================
   UTILIDADES
   ===================================================================== */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const randRange = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Generador pseudoaleatorio con semilla (mulberry32)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash determinista de coordenadas → [0, 1)
function hash2(x, y, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

// Ruido de valor 1D y 2D (suave) para el terreno y las cuevas
function noise1(x, seed) {
  const i = Math.floor(x), f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash2(i, 0, seed), hash2(i + 1, 0, seed), u);
}
function noise2(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

// Colores
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
}
function rgbToHex(r, g, b) {
  const c = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
function shade(hex, f) { const [r, g, b] = hexToRgb(hex); return rgbToHex(r * f, g * f, b * f); }
function mixColor(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t));
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return c;
}

// Cuadrícula de píxeles para crear sprites e iconos pixel art por código
class PixelGrid {
  constructor(w = 16, h = 16) { this.w = w; this.h = h; this.p = new Array(w * h).fill(null); }
  set(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.p[y * this.w + x] = c; }
  get(x, y) { if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null; return this.p[y * this.w + x]; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let guard = 0; guard < 200; guard++) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  circle(cx, cy, r, c) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r * r) this.set(x, y, c);
    }
  }
  outline(c) {
    const copy = this.p.slice();
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (copy[y * this.w + x]) continue;
      const n = (xx, yy) => xx >= 0 && yy >= 0 && xx < this.w && yy < this.h && copy[yy * this.w + xx];
      if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) this.p[y * this.w + x] = c;
    }
    return this;
  }
  map(fn) { for (let i = 0; i < this.p.length; i++) if (this.p[i]) this.p[i] = fn(this.p[i], i % this.w, (i / this.w) | 0); return this; }
  clone() { const g = new PixelGrid(this.w, this.h); g.p = this.p.slice(); return g; }
  toCanvas() {
    const c = makeCanvas(this.w, this.h), ctx = c.getContext('2d');
    for (let i = 0; i < this.p.length; i++) {
      if (!this.p[i]) continue;
      ctx.fillStyle = this.p[i];
      ctx.fillRect(i % this.w, (i / this.w) | 0, 1, 1);
    }
    return c;
  }
}

/* =====================================================================
   TEXTURAS (generadas por código; modifica paletas y patrones aquí)
   ===================================================================== */
const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, TRUNK: 4, LEAVES: 5, SAND: 6, COAL: 7, IRON: 8,
  GOLD: 9, DIAMOND: 10, PLANKS: 11, BRICK: 12, TORCH: 13, CHEST: 14, BENCH: 15,
  BEDROCK: 16, WOOD: 17, TALLGRASS: 18, FLOWER: 19,
};

// Rellena con ruido agrupado usando una paleta ordenada de oscuro a claro
function noiseFill(g, rnd, pal, cell = 4, fine = 0.5) {
  const cw = Math.ceil(g.w / cell) + 1, ch = Math.ceil(g.h / cell) + 1;
  const coarse = [];
  for (let i = 0; i < cw * ch; i++) coarse.push(rnd());
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    const v = coarse[cy * cw + cx] * (1 - fine) + rnd() * fine;
    g.set(x, y, pal[clamp(Math.floor(v * pal.length), 0, pal.length - 1)]);
  }
  return g;
}

const Textures = {
  dirt(rnd) {
    const g = noiseFill(new PixelGrid(), rnd, ['#6f4528', '#7e512e', '#8b5a33', '#966239'], 4, 0.55);
    for (let k = 0; k < 4; k++) {
      const x = Math.floor(rnd() * 14), y = Math.floor(rnd() * 14);
      g.set(x, y, '#a97c50'); g.set(x + 1, y, '#9c7046'); g.set(x, y + 1, '#5a3820'); g.set(x + 1, y + 1, '#5a3820');
    }
    for (let k = 0; k < 5; k++) g.set(rnd() * 16, rnd() * 16, '#5e3b22');
    return g;
  },
  grass(rnd, variant) {
    const g = Textures.dirt(rnd);
    const palettes = [
      ['#3f8529', '#4e9a32', '#5bb03a', '#6cc447'],
      ['#46892c', '#579f36', '#66b53f', '#7acb50'],
      ['#357a25', '#43922f', '#4fa63a', '#61b947'],
    ];
    const pal = palettes[variant % palettes.length];
    for (let x = 0; x < 16; x++) {
      const depth = 3 + Math.floor(rnd() * 2.6);
      for (let y = 0; y < depth; y++) {
        const v = y === 0 ? 3 : clamp(Math.floor(rnd() * 3.2), 0, 3);
        g.set(x, y, pal[v]);
      }
      g.set(x, depth, '#2f6b1f');
      if (rnd() < 0.25) g.set(x, depth + 1, '#2f6b1f');
    }
    for (let k = 0; k < 3; k++) g.set(rnd() * 16, 0, '#9be06f');
    return g;
  },
  stone(rnd) {
    const g = noiseFill(new PixelGrid(), rnd, ['#66686f', '#72747c', '#7d7f87', '#888a92'], 4, 0.45);
    for (let k = 0; k < 2; k++) {
      let x = Math.floor(rnd() * 12) + 2, y = Math.floor(rnd() * 12) + 2;
      for (let s = 0; s < 4; s++) { g.set(x, y, '#505259'); x += rnd() < 0.5 ? 1 : -1; y += rnd() < 0.6 ? 1 : 0; }
    }
    for (let k = 0; k < 4; k++) g.set(rnd() * 16, rnd() * 16, '#9b9da5');
    return g;
  },
  ore(rnd, colors) {
    const g = Textures.stone(rnd);
    for (let c = 0; c < 4; c++) {
      const cx = 2 + Math.floor(rnd() * 11), cy = 2 + Math.floor(rnd() * 11);
      const pts = [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]];
      for (const [dx, dy] of pts) if (rnd() < 0.8) g.set(cx + dx, cy + dy, colors[rnd() < 0.6 ? 0 : 1]);
      g.set(cx, cy, colors[2]);
      g.set(cx + 1, cy + 2, '#45474d');
    }
    return g;
  },
  sand(rnd) {
    const g = noiseFill(new PixelGrid(), rnd, ['#c9b46f', '#d6c381', '#e0cf8f', '#e9dba3'], 3, 0.6);
    for (let k = 0; k < 8; k++) g.set(rnd() * 16, rnd() * 16, rnd() < 0.5 ? '#b49e5e' : '#f3e8bd');
    return g;
  },
  trunk(rnd) {
    const g = new PixelGrid();
    for (let x = 2; x <= 13; x++) for (let y = 0; y < 16; y++) {
      let c = (x % 3 === 0) ? '#55361b' : (rnd() < 0.5 ? '#6e4626' : '#7c5030');
      if (x === 2 || x === 13) c = '#3f2812';
      if (x === 4 && rnd() < 0.3) c = '#8d5d38';
      g.set(x, y, c);
    }
    if (rnd() < 0.6) { const ky = 3 + Math.floor(rnd() * 9); g.rect(6, ky, 3, 3, '#4a2f17'); g.set(7, ky + 1, '#2f1d0d'); }
    return g;
  },
  woodBlock(rnd) {
    const g = new PixelGrid();
    for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) {
      let c = (x % 4 === 1) ? '#55361b' : (rnd() < 0.5 ? '#74492a' : '#805233');
      if (x === 0 || x === 15) c = '#3f2812';
      g.set(x, y, c);
    }
    g.rect(0, 0, 16, 1, '#93643c'); g.rect(0, 15, 16, 1, '#3f2812');
    return g;
  },
  leaves(rnd) {
    const g = noiseFill(new PixelGrid(), rnd, ['#2f7425', '#3e8e2f', '#4fa53b', '#5fb847'], 3, 0.5);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      if (rnd() < (edge ? 0.3 : 0.06)) g.set(x, y, null);
    }
    for (let k = 0; k < 6; k++) g.set(rnd() * 16, rnd() * 16, '#245c1c');
    for (let k = 0; k < 3; k++) g.set(rnd() * 16, rnd() * 16, '#86d16a');
    return g;
  },
  planks(rnd) {
    const g = new PixelGrid();
    const boards = ['#b88449', '#a97a42', '#c3915a', '#b07d46'];
    for (let b = 0; b < 4; b++) {
      const base = boards[(b + Math.floor(rnd() * 4)) % 4];
      const joint = (b * 7 + 3 + Math.floor(rnd() * 3)) % 16;
      for (let y = b * 4; y < b * 4 + 4; y++) for (let x = 0; x < 16; x++) {
        let c = rnd() < 0.15 ? shade(base, 0.9) : base;
        if (y === b * 4) c = shade(base, 1.1);
        if (y === b * 4 + 3) c = '#6a4524';
        if (x === joint) c = '#6a4524';
        g.set(x, y, c);
      }
      g.set((joint + 2) % 16, b * 4 + 1, '#4a3420');
    }
    return g;
  },
  brick(rnd) {
    const g = new PixelGrid();
    g.rect(0, 0, 16, 16, '#4b4c52');
    for (let r = 0; r < 4; r++) {
      const off = (r % 2) * 4;
      for (let bx = -1; bx < 3; bx++) {
        const x0 = bx * 8 + off;
        const tint = 0.9 + rnd() * 0.2;
        const base = shade('#8e9098', tint);
        for (let y = r * 4; y < r * 4 + 3; y++) for (let x = x0; x < x0 + 7; x++) {
          let c = base;
          if (y === r * 4) c = shade(base, 1.15);
          if (y === r * 4 + 2 || x === x0 + 6) c = shade(base, 0.82);
          g.set(x, y, c);
        }
      }
    }
    return g;
  },
  bedrock(rnd) { return noiseFill(new PixelGrid(), rnd, ['#1f1f23', '#2c2c31', '#3a3a41', '#46464e'], 3, 0.6); },
  torch() {
    const g = new PixelGrid();
    g.rect(7, 7, 2, 9, '#7a5230'); g.rect(7, 7, 1, 9, '#5d3d22');
    g.rect(6, 6, 4, 2, '#4a3a2a');
    g.rect(6, 3, 4, 3, '#ffc23d'); g.rect(7, 1, 2, 3, '#ffef8a'); g.set(7, 0, '#ffef8a');
    g.set(6, 5, '#ff7a1a'); g.set(9, 5, '#ff7a1a'); g.set(8, 2, '#ffffff');
    return g;
  },
  chest() {
    const g = new PixelGrid();
    g.rect(1, 3, 14, 13, '#8a5a2c');
    g.rect(1, 3, 14, 5, '#9a6332');
    g.rect(2, 4, 12, 1, '#b47a42');
    for (let y = 10; y < 16; y += 3) g.rect(2, y, 12, 1, '#6e4521');
    g.rect(1, 3, 14, 1, '#d8a63a'); g.rect(1, 8, 14, 1, '#d8a63a');
    g.rect(1, 3, 1, 13, '#d8a63a'); g.rect(14, 3, 1, 13, '#d8a63a');
    g.rect(1, 15, 14, 1, '#5a3a1a');
    g.rect(7, 7, 2, 3, '#f2d16b'); g.set(7, 9, '#3a2410');
    return g;
  },
  bench() {
    const g = new PixelGrid();
    g.rect(0, 6, 16, 3, '#b07a43'); g.rect(0, 6, 16, 1, '#c99159'); g.rect(0, 8, 16, 1, '#7a5230');
    g.rect(2, 9, 2, 7, '#8a5a2c'); g.rect(12, 9, 2, 7, '#8a5a2c');
    g.rect(2, 9, 1, 7, '#6e4521'); g.rect(12, 9, 1, 7, '#6e4521');
    g.rect(4, 12, 8, 1, '#7a5230');
    g.rect(3, 4, 6, 1, '#7a5230'); g.rect(8, 2, 2, 4, '#9a9ca4'); g.set(8, 2, '#c8cad2');
    g.rect(11, 3, 3, 3, '#a8743e'); g.rect(11, 3, 3, 1, '#c99159');
    return g;
  },
  tallgrass(rnd) {
    const g = new PixelGrid();
    for (let b = 0; b < 6; b++) {
      const x = 2 + Math.floor(rnd() * 12), h = 4 + Math.floor(rnd() * 7);
      const lean = rnd() < 0.5 ? -1 : 1;
      for (let i = 0; i < h; i++) g.set(x + (i > h * 0.6 ? lean : 0), 15 - i, i === h - 1 ? '#8fd46a' : (i % 2 ? '#4fa53b' : '#5fb847'));
    }
    return g;
  },
  flower(rnd, variant) {
    const g = new PixelGrid();
    const petals = [['#e0493c', '#ff8a7a'], ['#f2d14b', '#fff3a6'], ['#a46be0', '#d3b0ff']][variant % 3];
    g.rect(7, 8, 1, 8, '#3f8e2f'); g.set(6, 12, '#4fa53b'); g.set(8, 11, '#4fa53b'); g.set(5, 11, '#4fa53b');
    g.set(7, 4, petals[0]); g.set(6, 5, petals[0]); g.set(8, 5, petals[0]); g.set(7, 6, petals[0]);
    g.set(6, 4, petals[1]); g.set(8, 6, petals[1]);
    g.set(7, 5, '#f2a93b');
    for (let b = 0; b < 3; b++) { const x = 3 + Math.floor(rnd() * 10); g.set(x, 15, '#4fa53b'); g.set(x, 14, '#5fb847'); }
    return g;
  },
  cracks(stage) {
    const g = new PixelGrid();
    const rnd = mulberry32(777);
    const segs = 3 + stage * 4;
    for (let s = 0; s < segs; s++) {
      let x = 8, y = 8;
      const ang = rnd() * Math.PI * 2, len = 2 + Math.floor(rnd() * (3 + stage * 1.5));
      for (let i = 0; i < len; i++) {
        x += Math.cos(ang) + (rnd() - 0.5); y += Math.sin(ang) + (rnd() - 0.5);
        g.set(x, y, 'rgba(0,0,0,0.6)');
      }
    }
    return g;
  },
};

/* =====================================================================
   BLOQUES
   ===================================================================== */
// hardness: segundos para romperlo con la mano (velocidad 1).
// tool: herramienta adecuada ('pick' o 'axe'). minTier: nivel mínimo de pico requerido.
const BLOCKS = [];
function defBlock(id, o) {
  BLOCKS[id] = Object.assign({
    id, name: '', solid: true, opaque: true, hardness: 1, tool: null, minTier: 0,
    drop: null, color: '#888888', light: 0, textures: [], replaceable: false,
  }, o);
}
defBlock(B.AIR, { name: 'Aire', solid: false, opaque: false, hardness: 0 });
defBlock(B.GRASS, { name: 'Césped', hardness: 1.0, tool: 'pick', drop: 'dirt', color: '#5bb03a' });
defBlock(B.DIRT, { name: 'Tierra', hardness: 0.9, tool: 'pick', drop: 'dirt', color: '#8b5a33' });
defBlock(B.STONE, { name: 'Piedra', hardness: 2.4, tool: 'pick', minTier: 1, drop: 'stone', color: '#7d7f87' });
defBlock(B.TRUNK, { name: 'Tronco', solid: false, opaque: false, hardness: 2.2, tool: 'axe', drop: 'wood', color: '#6e4626' });
defBlock(B.LEAVES, { name: 'Hojas', solid: false, opaque: false, hardness: 0.15, tool: 'axe', drop: null, color: '#3e8e2f' });
defBlock(B.SAND, { name: 'Arena', hardness: 0.8, tool: 'pick', drop: 'sand', color: '#e0cf8f' });
defBlock(B.COAL, { name: 'Carbón', hardness: 2.8, tool: 'pick', minTier: 1, drop: 'coal', color: '#2a2a2e' });
defBlock(B.IRON, { name: 'Mineral de hierro', hardness: 3.6, tool: 'pick', minTier: 1, drop: 'iron', color: '#d6a98a' });
defBlock(B.GOLD, { name: 'Mineral de oro', hardness: 4.4, tool: 'pick', minTier: 2, drop: 'gold', color: '#f2c94c' });
defBlock(B.DIAMOND, { name: 'Mineral de diamante', hardness: 6, tool: 'pick', minTier: 3, drop: 'diamond', color: '#5ef0f0' });
defBlock(B.PLANKS, { name: 'Tablones de madera', hardness: 1.5, tool: 'axe', drop: 'planks', color: '#b88449' });
defBlock(B.BRICK, { name: 'Ladrillos de piedra', hardness: 3.0, tool: 'pick', minTier: 1, drop: 'stone_brick', color: '#8e9098' });
defBlock(B.TORCH, { name: 'Antorcha', solid: false, opaque: false, hardness: 0.05, drop: 'torch', color: '#ffc23d', light: 1 });
defBlock(B.CHEST, { name: 'Cofre', solid: false, opaque: false, hardness: 1.2, tool: 'axe', drop: 'chest', color: '#9a6332' });
defBlock(B.BENCH, { name: 'Mesa de fabricación', solid: false, opaque: false, hardness: 1.2, tool: 'axe', drop: 'workbench', color: '#b07a43' });
defBlock(B.BEDROCK, { name: 'Lecho de roca', hardness: Infinity, color: '#2c2c31' });
defBlock(B.WOOD, { name: 'Bloque de madera', hardness: 2.0, tool: 'axe', drop: 'wood', color: '#74492a' });
defBlock(B.TALLGRASS, { name: 'Hierba alta', solid: false, opaque: false, hardness: 0.05, drop: null, color: '#5fb847', replaceable: true });
defBlock(B.FLOWER, { name: 'Flor', solid: false, opaque: false, hardness: 0.05, drop: null, color: '#e0493c', replaceable: true });

const WALLS = { dirt: [], stone: [] };
const CRACKS = [];

function buildTextures() {
  const rnd = mulberry32(20240607);
  const variants = (fn, n = 3) => { const out = []; for (let i = 0; i < n; i++) out.push(fn(rnd, i).toCanvas()); return out; };
  BLOCKS[B.GRASS].textures = variants(Textures.grass);
  BLOCKS[B.DIRT].textures = variants(Textures.dirt);
  BLOCKS[B.STONE].textures = variants(Textures.stone);
  BLOCKS[B.TRUNK].textures = variants(Textures.trunk);
  BLOCKS[B.LEAVES].textures = variants(Textures.leaves);
  BLOCKS[B.SAND].textures = variants(Textures.sand);
  BLOCKS[B.COAL].textures = variants((r) => Textures.ore(r, ['#2a2a2e', '#3c3c42', '#111114']));
  BLOCKS[B.IRON].textures = variants((r) => Textures.ore(r, ['#d6a98a', '#c28d6c', '#f3d6c0']));
  BLOCKS[B.GOLD].textures = variants((r) => Textures.ore(r, ['#f2c94c', '#d9a72c', '#fff3b0']));
  BLOCKS[B.DIAMOND].textures = variants((r) => Textures.ore(r, ['#5ef0f0', '#2fbfd0', '#ffffff']));
  BLOCKS[B.PLANKS].textures = variants(Textures.planks);
  BLOCKS[B.BRICK].textures = variants(Textures.brick, 2);
  BLOCKS[B.TORCH].textures = [Textures.torch().toCanvas()];
  BLOCKS[B.CHEST].textures = [Textures.chest().toCanvas()];
  BLOCKS[B.BENCH].textures = [Textures.bench().toCanvas()];
  BLOCKS[B.BEDROCK].textures = variants(Textures.bedrock);
  BLOCKS[B.WOOD].textures = variants(Textures.woodBlock, 2);
  BLOCKS[B.TALLGRASS].textures = variants(Textures.tallgrass, 4);
  BLOCKS[B.FLOWER].textures = variants(Textures.flower, 3);
  // Paredes de fondo (versiones oscurecidas)
  for (let i = 0; i < 3; i++) {
    WALLS.dirt.push(Textures.dirt(rnd).map((c) => shade(c, 0.42)).toCanvas());
    WALLS.stone.push(Textures.stone(rnd).map((c) => shade(c, 0.4)).toCanvas());
  }
  for (let s = 0; s < 4; s++) CRACKS.push(Textures.cracks(s).toCanvas());
}

/* =====================================================================
   OBJETOS (Item)
   ⇩ DAÑO DE LAS ARMAS: propiedad `damage`. Velocidad de uso: `useTime`.
   ⇩ HERRAMIENTAS: `toolPower` (velocidad de recolección) y `tier` (nivel del pico).
   ===================================================================== */
class Item {
  constructor(id, o) {
    Object.assign(this, {
      id, name: '', desc: '', category: 'Recurso', kind: 'resource', maxStack: 999,
      places: null, toolType: null, toolPower: 1, tier: 0, damage: 2, useTime: 0.3,
      range: 22, knockback: 140, heal: 0,
    }, o);
    this.icon = null;      // canvas 16 × 16
    this.iconURL = '';     // dataURL para la interfaz HTML
  }
  get isPlaceable() { return this.places !== null; }
}

const ITEMS = {};
function defItem(id, o) { ITEMS[id] = new Item(id, o); }

// --- Recursos y bloques ---
defItem('wood', { name: 'Madera', desc: 'Material básico para fabricar. Se puede colocar como bloque.', category: 'Recurso · Bloque', kind: 'block', places: B.WOOD });
defItem('dirt', { name: 'Tierra', desc: 'Bloque blando y fácil de colocar.', category: 'Bloque', kind: 'block', places: B.DIRT });
defItem('stone', { name: 'Piedra', desc: 'Bloque resistente. Útil para herramientas y flechas.', category: 'Recurso · Bloque', kind: 'block', places: B.STONE });
defItem('sand', { name: 'Arena', desc: 'Bloque de arena fina de las zonas áridas.', category: 'Bloque', kind: 'block', places: B.SAND });
defItem('coal', { name: 'Carbón', desc: 'Combustible. Necesario para fabricar antorchas.', category: 'Recurso' });
defItem('iron', { name: 'Hierro', desc: 'Metal resistente para armas y herramientas avanzadas.', category: 'Recurso' });
defItem('gold', { name: 'Oro', desc: 'Metal precioso. Forja la espada más poderosa.', category: 'Recurso' });
defItem('diamond', { name: 'Diamante', desc: 'Gema rarísima que brilla en lo más profundo.', category: 'Recurso' });
defItem('gel', { name: 'Gel de monstruo', desc: 'Sustancia pegajosa que sueltan los slimes.', category: 'Recurso' });
defItem('planks', { name: 'Tablones de madera', desc: 'Bloque de construcción de madera trabajada.', category: 'Bloque', kind: 'block', places: B.PLANKS });
defItem('stone_brick', { name: 'Ladrillos de piedra', desc: 'Bloque de construcción elegante y duro.', category: 'Bloque', kind: 'block', places: B.BRICK });

// --- Consumibles y objetos especiales ---
defItem('torch', { name: 'Antorcha', desc: 'Ilumina la oscuridad a su alrededor. Sostenerla también da luz.', category: 'Especial', kind: 'block', places: B.TORCH, maxStack: 99 });
defItem('chest', { name: 'Cofre', desc: 'Almacena hasta 18 pilas de objetos.', category: 'Especial', kind: 'block', places: B.CHEST, maxStack: 20 });
defItem('workbench', { name: 'Mesa de fabricación', desc: 'Permite fabricar objetos de hierro, oro y el arco.', category: 'Especial', kind: 'block', places: B.BENCH, maxStack: 20 });
defItem('apple', { name: 'Manzana', desc: 'Restaura 15 puntos de vida.', category: 'Consumible', kind: 'food', heal: 15, maxStack: 99, useTime: 0.6 });
defItem('potion', { name: 'Poción de curación', desc: 'Restaura 50 puntos de vida.', category: 'Consumible', kind: 'food', heal: 50, maxStack: 30, useTime: 1.0 });
defItem('arrow', { name: 'Flecha', desc: 'Munición para el arco. +4 de daño.', category: 'Munición', kind: 'ammo', damage: 4, maxStack: 999 });
defItem('coin', { name: 'Moneda', desc: 'Moneda de oro antigua. Señal de tus hazañas.', category: 'Especial', maxStack: 9999 });

// --- Herramientas ---
defItem('wood_pick', { name: 'Pico de madera', desc: 'Pica piedra, carbón y hierro.', category: 'Herramienta', kind: 'tool', toolType: 'pick', toolPower: 2, tier: 1, damage: 4, useTime: 0.32, maxStack: 1 });
defItem('stone_pick', { name: 'Pico de piedra', desc: 'Más rápido. Puede extraer oro.', category: 'Herramienta', kind: 'tool', toolType: 'pick', toolPower: 3, tier: 2, damage: 6, useTime: 0.28, maxStack: 1 });
defItem('iron_pick', { name: 'Pico de hierro', desc: 'El mejor pico. Puede extraer diamantes.', category: 'Herramienta', kind: 'tool', toolType: 'pick', toolPower: 4.6, tier: 3, damage: 8, useTime: 0.24, maxStack: 1 });
defItem('wood_axe', { name: 'Hacha de madera', desc: 'Tala árboles y rompe madera con rapidez.', category: 'Herramienta', kind: 'tool', toolType: 'axe', toolPower: 2.5, damage: 5, useTime: 0.34, maxStack: 1 });
defItem('iron_axe', { name: 'Hacha de hierro', desc: 'Tala árboles en un abrir y cerrar de ojos.', category: 'Herramienta', kind: 'tool', toolType: 'axe', toolPower: 4.6, damage: 9, useTime: 0.28, maxStack: 1 });

// --- Armas ---
defItem('wood_sword', { name: 'Espada de madera', desc: 'Un arma sencilla para empezar.', category: 'Arma', kind: 'sword', damage: 8, useTime: 0.42, range: 26, maxStack: 1 });
defItem('stone_sword', { name: 'Espada de piedra', desc: 'Pesada y contundente.', category: 'Arma', kind: 'sword', damage: 12, useTime: 0.40, range: 28, knockback: 170, maxStack: 1 });
defItem('iron_sword', { name: 'Espada de hierro', desc: 'Filo templado de gran alcance.', category: 'Arma', kind: 'sword', damage: 18, useTime: 0.36, range: 31, knockback: 190, maxStack: 1 });
defItem('gold_sword', { name: 'Espada de oro', desc: 'Brillante, veloz y letal.', category: 'Arma', kind: 'sword', damage: 26, useTime: 0.32, range: 34, knockback: 210, maxStack: 1 });
defItem('bow', { name: 'Arco', desc: 'Dispara flechas a distancia (requiere flechas).', category: 'Arma', kind: 'bow', damage: 10, useTime: 0.55, maxStack: 1 });

// Iconos pixel art de los objetos
const Icons = {
  handle(g) {
    g.line(3, 13, 10, 6, '#9a6838');
    g.line(2, 13, 9, 6, '#6e4521');
  },
  pick(head, light) {
    const g = new PixelGrid();
    Icons.handle(g);
    for (let t = -5; t <= 5; t += 0.25) {
      const k = (t * t) / 12;
      const px = 11 + t * 0.75 - k * 0.7, py = 4 + t * 0.75 + k * 0.7;
      g.set(px, py, head);
      if (Math.abs(t) < 3.6) g.set(px + 0.7, py - 0.7, light);
    }
    return g.outline('#1e1a16');
  },
  axe(head, light) {
    const g = new PixelGrid();
    Icons.handle(g);
    g.line(10, 6, 12, 3, '#9a6838');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const u = ((x - 10) - (y - 5)) / Math.SQRT2;
      const v = ((x - 10) + (y - 5)) / Math.SQRT2;
      if (v <= 0.2 && v >= -5.2 && Math.abs(u + 0.3) <= 1.4 + (-v) * 0.38) g.set(x, y, v < -3.8 ? light : head);
    }
    return g.outline('#1e1a16');
  },
  sword(blade, light, guard) {
    const g = new PixelGrid();
    g.line(5, 10, 13, 2, light);
    g.line(6, 10, 14, 2, blade);
    g.line(5, 11, 13, 3, blade);
    g.set(14, 1, light);
    g.line(3, 8, 7, 12, guard);
    g.line(4, 11, 2, 13, '#6e4521');
    g.set(1, 14, guard);
    return g.outline('#1e1a16');
  },
  bow() {
    const g = new PixelGrid();
    for (let y = 1; y <= 14; y++) {
      const x = 4 + Math.round(7 * Math.sin(Math.PI * (y - 1) / 13));
      g.set(x, y, '#9a6838'); g.set(x - 1, y, '#6e4521');
    }
    g.line(4, 1, 4, 14, '#e8e0d0');
    g.set(4, 1, '#6e4521'); g.set(4, 14, '#6e4521');
    return g.outline('#1e1a16');
  },
  arrow() {
    const g = new PixelGrid();
    g.line(3, 12, 12, 3, '#a87a46');
    g.set(12, 3, '#c8cad2'); g.set(13, 2, '#e8eaf0'); g.set(12, 2, '#c8cad2'); g.set(13, 3, '#c8cad2'); g.set(14, 1, '#e8eaf0');
    g.set(2, 13, '#f0f0f0'); g.set(3, 13, '#e0493c'); g.set(2, 12, '#e0493c'); g.set(1, 14, '#f0f0f0');
    return g.outline('#1e1a16');
  },
  potion() {
    const g = new PixelGrid();
    g.rect(7, 1, 2, 1, '#8a5a2c');
    g.rect(7, 2, 2, 3, '#cfe8f0');
    g.circle(8, 10.5, 4.7, '#e0303c');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (g.get(x, y) === '#e0303c' && x + y > 20) g.set(x, y, '#a01f2a');
    g.rect(5, 7, 6, 1, '#ff6a6a');
    g.set(6, 9, '#ffffff'); g.set(6, 10, '#ffd0d0');
    return g.outline('#2a1416');
  },
  apple() {
    const g = new PixelGrid();
    g.circle(8, 9.5, 5.2, '#d8322c');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (g.get(x, y) === '#d8322c' && x + y > 19) g.set(x, y, '#a8221e');
    g.set(5, 8, '#ff8a7a'); g.set(6, 7, '#ff8a7a'); g.set(5, 9, '#ff6a5a');
    g.set(8, 5, '#8a1a16');
    g.rect(8, 2, 1, 3, '#6b4423');
    g.set(9, 3, '#4fa53b'); g.set(10, 2, '#4fa53b'); g.set(10, 3, '#5fb847'); g.set(11, 2, '#3f8e2f');
    return g.outline('#2a1416');
  },
  coin() {
    const g = new PixelGrid();
    g.circle(8, 8, 5.6, '#d9a72c');
    g.circle(8, 8, 4.4, '#f2c14e');
    g.line(8, 5, 8, 11, '#fff0a0'); g.set(7, 6, '#fff0a0'); g.set(9, 10, '#b8861c');
    g.set(5, 6, '#ffffff');
    return g.outline('#4a3410');
  },
  gel() {
    const g = new PixelGrid();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = (x + 0.5 - 8) / 6, dy = (y + 0.5 - 10) / 4.6;
      if (dx * dx + dy * dy <= 1 && y >= 5) g.set(x, y, y > 11 ? '#3a8fd0' : '#5ab8f0');
    }
    g.set(5, 8, '#ffffff'); g.set(6, 7, '#d8f2ff'); g.set(10, 11, '#2a6fa8');
    return g.outline('#123048');
  },
  log() {
    const g = new PixelGrid();
    g.rect(2, 5, 11, 7, '#7c5030');
    g.rect(2, 6, 11, 1, '#5a381c'); g.rect(2, 9, 11, 1, '#5a381c'); g.rect(2, 5, 11, 1, '#93643c');
    g.rect(12, 5, 3, 7, '#c8965a'); g.rect(13, 7, 1, 3, '#a87a46'); g.set(13, 8, '#7c5030');
    return g.outline('#2a1c10');
  },
  lump(main, light) {
    const g = new PixelGrid();
    g.circle(8, 9, 5, main);
    g.set(6, 7, light); g.set(7, 6, light); g.set(9, 8, light); g.set(5, 9, light);
    g.set(10, 11, shade(main, 0.7)); g.set(11, 10, shade(main, 0.7));
    return g.outline('#141416');
  },
  ingot(top, mid, dark) {
    const g = new PixelGrid();
    g.rect(5, 6, 8, 1, top);
    g.rect(4, 7, 10, 4, mid);
    g.rect(3, 11, 12, 2, dark);
    g.rect(5, 8, 3, 1, top);
    g.set(12, 9, dark);
    return g.outline('#1e1a16');
  },
  diamond() {
    const g = new PixelGrid();
    const rows = [[6, 9], [4, 11], [3, 12], [4, 11], [5, 10], [6, 9], [7, 8]];
    rows.forEach(([a, b], i) => { for (let x = a; x <= b; x++) g.set(x, 4 + i + (i > 2 ? i - 2 : 0), i < 2 ? '#bff8ff' : '#5ef0f0'); });
    for (let y = 7; y < 14; y++) for (let x = 3; x < 13; x++) {
      const w = 13 - y;
      if (Math.abs(x + 0.5 - 8) <= w * 0.75 && y >= 7) g.set(x, y, x < 8 ? '#5ef0f0' : '#2fbfd0');
    }
    g.set(6, 5, '#ffffff'); g.set(5, 6, '#ffffff');
    return g.outline('#103038');
  },
  // Iconos especiales para logros e interfaz
  sun() {
    const g = new PixelGrid();
    g.circle(8, 8, 4.2, '#ffd34d'); g.circle(7.5, 7.5, 2.2, '#fff3a6');
    [[8, 1], [8, 14], [1, 8], [14, 8], [3, 3], [13, 3], [3, 13], [13, 13]].forEach(([x, y]) => g.set(x, y, '#ffb31a'));
    [[8, 2], [8, 13], [2, 8], [13, 8]].forEach(([x, y]) => g.set(x, y, '#ffc94d'));
    return g;
  },
  moon() {
    const g = new PixelGrid();
    g.circle(8, 8, 5.5, '#e8ecf5');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = x + 0.5 - 11, dy = y + 0.5 - 6;
      if (dx * dx + dy * dy < 20) g.set(x, y, null);
    }
    g.set(5, 9, '#c0c6d6'); g.set(6, 11, '#c0c6d6');
    return g.outline('#2a3050');
  },
  skull() {
    const g = new PixelGrid();
    g.circle(8, 7, 5, '#ece6d6');
    g.rect(5, 11, 6, 3, '#ece6d6');
    g.rect(5, 6, 2, 2, '#1a1414'); g.rect(9, 6, 2, 2, '#1a1414');
    g.set(8, 9, '#1a1414'); g.set(6, 13, '#8a8478'); g.set(8, 13, '#8a8478'); g.set(10, 13, '#8a8478');
    return g.outline('#1a1414');
  },
  crown() {
    const g = new PixelGrid();
    g.rect(3, 8, 10, 5, '#f2c14e');
    [[3, 5], [8, 4], [12, 5]].forEach(([x, y]) => { g.rect(x, y, 1, 4, '#f2c14e'); g.set(x, y - 1, '#ff5a5a'); });
    g.rect(5, 6, 1, 2, '#f2c14e'); g.rect(10, 6, 1, 2, '#f2c14e');
    g.rect(3, 12, 10, 1, '#b8861c'); g.set(7, 10, '#5ef0f0'); g.set(8, 10, '#5ef0f0');
    return g.outline('#3a2a08');
  },
  heart() {
    const g = new PixelGrid();
    g.circle(5.5, 6, 3.2, '#e0303c'); g.circle(10.5, 6, 3.2, '#e0303c');
    for (let y = 6; y < 14; y++) for (let x = 2; x < 14; x++) if (Math.abs(x + 0.5 - 8) <= (14 - y) * 0.85) g.set(x, y, '#e0303c');
    g.set(4, 5, '#ff9a9a');
    return g.outline('#3a0c10');
  },
  compass() {
    const g = new PixelGrid();
    g.circle(8, 8, 6, '#c8a060'); g.circle(8, 8, 4.6, '#f4ead2');
    g.line(8, 4, 8, 8, '#e0303c'); g.line(8, 8, 8, 12, '#3a3a48');
    g.set(8, 8, '#f2c14e');
    return g.outline('#3a2a10');
  },
};

function buildIcons() {
  const set = (id, grid) => { ITEMS[id].icon = grid instanceof PixelGrid ? grid.toCanvas() : grid; };
  set('wood', Icons.log());
  set('dirt', BLOCKS[B.DIRT].textures[0]);
  set('stone', BLOCKS[B.STONE].textures[0]);
  set('sand', BLOCKS[B.SAND].textures[0]);
  set('planks', BLOCKS[B.PLANKS].textures[0]);
  set('stone_brick', BLOCKS[B.BRICK].textures[0]);
  set('coal', Icons.lump('#2e2e34', '#5a5a66'));
  set('iron', Icons.ingot('#eef0f4', '#b4b8c2', '#7e828c'));
  set('gold', Icons.ingot('#fff3b0', '#f2c14e', '#b8861c'));
  set('diamond', Icons.diamond());
  set('gel', Icons.gel());
  set('torch', BLOCKS[B.TORCH].textures[0]);
  set('chest', BLOCKS[B.CHEST].textures[0]);
  set('workbench', BLOCKS[B.BENCH].textures[0]);
  set('apple', Icons.apple());
  set('potion', Icons.potion());
  set('arrow', Icons.arrow());
  set('coin', Icons.coin());
  set('wood_pick', Icons.pick('#a8743e', '#c99159'));
  set('stone_pick', Icons.pick('#7d7f87', '#a3a5ad'));
  set('iron_pick', Icons.pick('#c8ccd6', '#f0f2f6'));
  set('wood_axe', Icons.axe('#a8743e', '#c99159'));
  set('iron_axe', Icons.axe('#c8ccd6', '#f0f2f6'));
  set('wood_sword', Icons.sword('#a8743e', '#c99159', '#6e4521'));
  set('stone_sword', Icons.sword('#7d7f87', '#a3a5ad', '#5a3a1e'));
  set('iron_sword', Icons.sword('#c0c4ce', '#f0f2f6', '#7a5a2a'));
  set('gold_sword', Icons.sword('#f2c14e', '#fff3b0', '#8a3a1e'));
  set('bow', Icons.bow());
  for (const id in ITEMS) {
    const big = makeCanvas(32, 32);
    big.getContext('2d').drawImage(ITEMS[id].icon, 0, 0, 32, 32);
    ITEMS[id].iconURL = big.toDataURL();
  }
  SPECIAL_ICONS.sun = Icons.sun().toCanvas();
  SPECIAL_ICONS.moon = Icons.moon().toCanvas();
  SPECIAL_ICONS.skull = Icons.skull().toCanvas();
  SPECIAL_ICONS.crown = Icons.crown().toCanvas();
  SPECIAL_ICONS.heart = Icons.heart().toCanvas();
  SPECIAL_ICONS.compass = Icons.compass().toCanvas();
  for (const k in SPECIAL_ICONS) {
    const big = makeCanvas(32, 32);
    big.getContext('2d').drawImage(SPECIAL_ICONS[k], 0, 0, 32, 32);
    SPECIAL_URLS[k] = big.toDataURL();
  }
}
const SPECIAL_ICONS = {};
const SPECIAL_URLS = {};
function iconURL(key) { return ITEMS[key] ? ITEMS[key].iconURL : SPECIAL_URLS[key] || ''; }

/* =====================================================================
   ⇩ RECETAS DE FABRICACIÓN
   bench: true → hay que estar cerca de una mesa de fabricación.
   ===================================================================== */
const RECIPES = [
  { result: 'planks', count: 4, ingredients: [['wood', 2]] },
  { result: 'workbench', count: 1, ingredients: [['wood', 10]] },
  { result: 'torch', count: 4, ingredients: [['wood', 1], ['coal', 1]] },
  { result: 'wood_sword', count: 1, ingredients: [['wood', 5]] },
  { result: 'wood_pick', count: 1, ingredients: [['wood', 6]] },
  { result: 'wood_axe', count: 1, ingredients: [['wood', 6]] },
  { result: 'stone_pick', count: 1, ingredients: [['wood', 3], ['stone', 5]] },
  { result: 'stone_sword', count: 1, ingredients: [['wood', 3], ['stone', 7]] },
  { result: 'chest', count: 1, ingredients: [['planks', 10]] },
  { result: 'stone_brick', count: 2, ingredients: [['stone', 2]], bench: true },
  { result: 'arrow', count: 10, ingredients: [['wood', 1], ['stone', 1]] },
  { result: 'potion', count: 1, ingredients: [['gel', 3], ['apple', 1]] },
  { result: 'bow', count: 1, ingredients: [['wood', 10], ['gel', 2]], bench: true },
  { result: 'iron_sword', count: 1, ingredients: [['wood', 3], ['iron', 6]], bench: true },
  { result: 'iron_pick', count: 1, ingredients: [['wood', 3], ['iron', 8]], bench: true },
  { result: 'iron_axe', count: 1, ingredients: [['wood', 3], ['iron', 6]], bench: true },
  { result: 'gold_sword', count: 1, ingredients: [['wood', 2], ['gold', 8]], bench: true },
];

/* =====================================================================
   ⇩ LOGROS
   stat: estadística que se comprueba; goal: valor necesario.
   ===================================================================== */
const ACHIEVEMENTS = [
  { id: 'start', name: 'El comienzo', desc: 'Inicia tu primera partida.', stat: 'gamesStarted', goal: 1, icon: 'compass' },
  { id: 'lumberjack', name: 'Leñador', desc: 'Recolecta 20 unidades de madera.', stat: 'woodCollected', goal: 20, icon: 'wood' },
  { id: 'miner', name: 'Minero principiante', desc: 'Rompe 30 bloques de piedra.', stat: 'stoneMined', goal: 30, icon: 'stone_pick' },
  { id: 'firstblood', name: 'Primera sangre', desc: 'Derrota a tu primer monstruo.', stat: 'kills', goal: 1, icon: 'wood_sword' },
  { id: 'hunter', name: 'Cazador', desc: 'Derrota a 25 enemigos.', stat: 'kills', goal: 25, icon: 'skull' },
  { id: 'survivor', name: 'Superviviente', desc: 'Sobrevive a una noche completa.', stat: 'nightsSurvived', goal: 1, icon: 'moon' },
  { id: 'smith', name: 'Herrero', desc: 'Fabrica una espada de hierro.', stat: 'ironSwordsCrafted', goal: 1, icon: 'iron_sword' },
  { id: 'architect', name: 'Arquitecto', desc: 'Coloca 50 bloques.', stat: 'blocksPlaced', goal: 50, icon: 'stone_brick' },
  { id: 'explorer', name: 'Explorador', desc: 'Descubre una cueva profunda.', stat: 'deepCaves', goal: 1, icon: 'torch' },
  { id: 'gold', name: 'Brilla como el oro', desc: 'Encuentra mineral de oro.', stat: 'goldFound', goal: 1, icon: 'gold' },
  { id: 'treasure', name: 'Tesoro oculto', desc: 'Abre un cofre.', stat: 'chestsOpened', goal: 1, icon: 'chest' },
  { id: 'diamonds', name: 'Diamantes', desc: 'Consigue tu primer diamante.', stat: 'diamondsFound', goal: 1, icon: 'diamond' },
  { id: 'king', name: 'Rey de las profundidades', desc: 'Derrota al Guardián de las profundidades.', stat: 'bossKills', goal: 1, icon: 'crown' },
  { id: 'veteran', name: 'Veterano', desc: 'Sobrevive cinco ciclos completos de día y noche.', stat: 'cycles', goal: 5, icon: 'sun' },
];

function freshStats() {
  return {
    gamesStarted: 0, woodCollected: 0, stoneMined: 0, kills: 0, nightsSurvived: 0,
    ironSwordsCrafted: 0, blocksPlaced: 0, deepCaves: 0, goldFound: 0, chestsOpened: 0,
    diamondsFound: 0, bossKills: 0, cycles: 0, deaths: 0, blocksBroken: 0,
  };
}

/* =====================================================================
   MUNDO (World): generación procedural, bloques, cofres y cambios
   ===================================================================== */
const CHEST_SIZE = 18;

class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.W = CONFIG.WORLD_WIDTH;
    this.H = CONFIG.WORLD_HEIGHT;
    this.tiles = new Uint8Array(this.W * this.H);
    this.surface = new Int16Array(this.W);     // superficie original (para paredes de fondo)
    this.heightMap = new Int16Array(this.W);   // primer bloque opaco de cada columna (luz del cielo)
    this.chests = new Map();                   // índice → array de 18 pilas
    this.diffs = new Map();                    // cambios del jugador (índice → bloque)
    this.torches = new Set();
    this.bossArena = null;
    this.spawnX = 0; this.spawnY = 0;
    this.version = 0;                          // se incrementa en cada cambio
    this.generate();
  }

  idx(x, y) { return y * this.W + x; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H; }
  get(x, y) {
    if (x < 0 || x >= this.W) return B.BEDROCK;   // paredes invisibles en los bordes
    if (y < 0) return B.AIR;
    if (y >= this.H) return B.BEDROCK;
    return this.tiles[y * this.W + x];
  }
  isSolid(x, y) { return BLOCKS[this.get(x, y)].solid; }

  set(x, y, id, record = true) {
    if (!this.inBounds(x, y)) return;
    const i = this.idx(x, y);
    const old = this.tiles[i];
    if (old === id) return;
    this.tiles[i] = id;
    if (old === B.TORCH) this.torches.delete(i);
    if (id === B.TORCH) this.torches.add(i);
    if (old === B.CHEST && id !== B.CHEST) this.chests.delete(i);
    if (id === B.CHEST && !this.chests.has(i)) this.chests.set(i, new Array(CHEST_SIZE).fill(null));
    if (record) this.diffs.set(i, id);
    this.updateHeight(x);
    this.version++;
  }

  updateHeight(x) {
    let y = 0;
    while (y < this.H && !BLOCKS[this.tiles[y * this.W + x]].opaque) y++;
    this.heightMap[x] = y;
  }

  // Primer bloque sólido desde arriba (para colocar enemigos en la superficie)
  topSolid(x) {
    for (let y = 0; y < this.H; y++) if (this.isSolid(x, y)) return y;
    return this.H;
  }

  /* ------------------------- GENERACIÓN ------------------------- */
  generate() {
    const { W, H } = this;
    const seed = this.seed;
    const rng = mulberry32(seed);
    const T = this.tiles;
    const S = (x, y, id) => { if (x >= 0 && y >= 0 && x < W && y < H) T[y * W + x] = id; };
    const G = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? T[y * W + x] : B.BEDROCK);

    this.spawnX = Math.floor(W / 2);

    // 1) Altura de la superficie con colinas
    const surf = new Array(W);
    for (let x = 0; x < W; x++) {
      const h = 32
        + (noise1(x * 0.022, seed + 1) - 0.5) * 22
        + (noise1(x * 0.07, seed + 2) - 0.5) * 9
        + (noise1(x * 0.18, seed + 3) - 0.5) * 3;
      surf[x] = Math.round(clamp(h, 16, 50));
    }
    // Zona de aparición llana y segura
    const sx = this.spawnX, baseH = surf[sx];
    for (let x = sx - 10; x <= sx + 10; x++) {
      const t = clamp(1 - Math.abs(x - sx) / 10, 0, 1);
      surf[x] = Math.round(lerp(surf[x], baseH, Math.min(1, t * 1.6)));
    }
    for (let x = 0; x < W; x++) this.surface[x] = surf[x];

    // 2) Zonas arenosas
    const sandMask = new Uint8Array(W);
    for (let k = 0; k < 2; k++) {
      let start, tries = 0;
      do { start = Math.floor(rng() * (W - 40)) + 10; tries++; } while (Math.abs(start + 12 - sx) < 40 && tries < 50);
      const len = 16 + Math.floor(rng() * 14);
      for (let x = start; x < start + len && x < W; x++) sandMask[x] = 1;
    }

    // 3) Capas de tierra y piedra
    for (let x = 0; x < W; x++) {
      const dirtDepth = 4 + Math.floor(noise1(x * 0.15, seed + 4) * 4);
      for (let y = 0; y < H; y++) {
        let id = B.AIR;
        if (y === surf[x]) id = sandMask[x] ? B.SAND : B.GRASS;
        else if (y > surf[x] && y <= surf[x] + dirtDepth) id = sandMask[x] ? B.SAND : B.DIRT;
        else if (y > surf[x]) id = B.STONE;
        S(x, y, id);
      }
    }

    // Bolsas de tierra dentro de la piedra
    const blob = (cx, cy, size, id, only) => {
      let x = cx, y = cy;
      for (let i = 0; i < size; i++) {
        if (!only || only.includes(G(x, y))) S(x, y, id);
        x += Math.floor(rng() * 3) - 1; y += Math.floor(rng() * 3) - 1;
      }
    };
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(rng() * W), y = surf[clamp(x, 0, W - 1)] + 8 + Math.floor(rng() * 50);
      blob(x, y, 6 + Math.floor(rng() * 10), B.DIRT, [B.STONE]);
    }

    // 4) Cuevas: ruido 2D + gusanos excavadores
    const protect = (x, y) => Math.abs(x - sx) < 7 && y < surf[sx] + 9;
    const carve = (cx, cy, r) => {
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (y >= H - 4 || x < 1 || x >= W - 1 || y < 1) continue;
        if (protect(x, y)) continue;
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy <= r * r) S(x, y, B.AIR);
      }
    };
    for (let x = 1; x < W - 1; x++) for (let y = 0; y < H - 4; y++) {
      if (y < surf[x] + 12 || protect(x, y)) continue;
      const n = noise2(x * 0.085, y * 0.12, seed + 10);
      const r = noise2(x * 0.045, y * 0.06, seed + 11);
      if (n > 0.7 || (y > surf[x] + 18 && Math.abs(r - 0.5) < 0.03)) S(x, y, B.AIR);
    }
    const worm = (x, y, steps, angle, radius, down) => {
      for (let i = 0; i < steps; i++) {
        carve(x, y, radius + (rng() < 0.15 ? 1 : 0));
        angle += (rng() - 0.5) * 0.7;
        if (down) angle = lerp(angle, Math.PI / 2, 0.08);
        x += Math.cos(angle); y += Math.sin(angle) * 0.8;
        if (y > H - 6) { y = H - 6; angle = -angle; }
        if (x < 3 || x > W - 4) angle = Math.PI - angle;
      }
    };
    for (let i = 0; i < 30; i++) {
      const x = 5 + rng() * (W - 10);
      const y = surf[Math.floor(x)] + 10 + rng() * (H - surf[Math.floor(x)] - 18);
      worm(x, y, 50 + Math.floor(rng() * 120), rng() * Math.PI * 2, 1 + rng() * 1.6, false);
    }
    for (let i = 0; i < 5; i++) { // entradas desde la superficie
      let x;
      do { x = 8 + Math.floor(rng() * (W - 16)); } while (Math.abs(x - sx) < 25);
      worm(x, surf[x], 35 + Math.floor(rng() * 40), Math.PI / 2 + (rng() - 0.5), 1.3, true);
    }

    // 5) Minerales
    const ores = [
      { id: B.COAL, n: 150, min: 4, size: [3, 8] },
      { id: B.IRON, n: 95, min: 14, size: [3, 6] },
      { id: B.GOLD, n: 55, min: 30, size: [2, 5] },
      { id: B.DIAMOND, n: 26, min: 48, size: [1, 3] },
    ];
    for (const o of ores) for (let i = 0; i < o.n; i++) {
      const x = Math.floor(rng() * W);
      const minY = surf[x] + o.min;
      if (minY >= H - 4) continue;
      const y = minY + Math.floor(rng() * (H - 4 - minY));
      blob(x, y, o.size[0] + Math.floor(rng() * (o.size[1] - o.size[0] + 1)), o.id, [B.STONE, B.DIRT]);
    }

    // 6) Lecho de roca
    for (let x = 0; x < W; x++) {
      S(x, H - 1, B.BEDROCK); S(x, H - 2, B.BEDROCK);
      if (rng() < 0.5) S(x, H - 3, B.BEDROCK);
    }

    // 7) Arena del minijefe (caverna de ladrillos en lo más profundo)
    let ax;
    do { ax = 40 + Math.floor(rng() * (W - 80)); } while (Math.abs(ax - sx) < 45);
    const ay0 = H - 17, ay1 = H - 7;
    for (let x = ax - 22; x <= ax + 22; x++) for (let y = ay0 - 1; y <= ay1 + 2; y++) {
      const edge = x === ax - 22 || x === ax + 22 || y === ay0 - 1 || y >= ay1 + 1;
      S(x, y, edge ? B.BRICK : B.AIR);
    }
    for (let y = ay1 - 3; y <= ay1; y++) { S(ax - 22, y, B.AIR); S(ax + 22, y, B.AIR); } // puertas
    for (const px of [ax - 12, ax + 12]) for (let y = ay0 + 5; y <= ay1; y++) if (y < ay0 + 7) S(px, y, B.BRICK);
    worm(ax - 23, ay1 - 1, 60, Math.PI, 1.4, false);
    worm(ax + 23, ay1 - 1, 60, 0, 1.4, false);
    worm(ax, ay0 - 2, 70, -Math.PI / 2, 1.3, false);
    this.bossArena = { x0: ax - 21, x1: ax + 21, y0: ay0, y1: ay1, cx: ax };
    for (const tx of [ax - 18, ax - 7, ax + 7, ax + 18]) S(tx, ay0 + 2, B.TORCH);

    // 8) Árboles y vegetación
    let lastTree = -10;
    for (let x = 3; x < W - 3; x++) {
      const y = surf[x];
      if (G(x, y) !== B.GRASS || G(x, y - 1) !== B.AIR) continue;
      const nearSpawn = Math.abs(x - sx) < 6;
      if (!nearSpawn && x - lastTree >= 4 && rng() < 0.22) {
        const h = 5 + Math.floor(rng() * 5);
        let ok = true;
        for (let i = 1; i <= h + 3; i++) if (G(x, y - i) !== B.AIR) ok = false;
        if (ok) {
          for (let i = 1; i <= h; i++) S(x, y - i, B.TRUNK);
          const top = y - h;
          const r = 2 + (h > 7 ? 1 : 0);
          for (let dy = -r - 1; dy <= 1; dy++) for (let dx = -r; dx <= r; dx++) {
            if (dx * dx + (dy + 0.5) * (dy + 0.5) * 1.3 > r * r + 1) continue;
            if (G(x + dx, top + dy) === B.AIR) S(x + dx, top + dy, B.LEAVES);
          }
          lastTree = x;
          continue;
        }
      }
      if (G(x, y - 1) === B.AIR) {
        const v = rng();
        if (v < 0.32) S(x, y - 1, B.TALLGRASS);
        else if (v < 0.38) S(x, y - 1, B.FLOWER);
      }
    }

    // 9) Cofres ocultos en las cuevas
    let placed = 0;
    for (let tries = 0; tries < 4000 && placed < 11; tries++) {
      const x = 4 + Math.floor(rng() * (W - 8));
      const y = surf[x] + 12 + Math.floor(rng() * (H - surf[x] - 18));
      if (y >= H - 4) continue;
      if (G(x, y) === B.AIR && G(x, y - 1) === B.AIR && BLOCKS[G(x, y + 1)].solid && G(x, y + 1) !== B.BEDROCK) {
        const a = this.bossArena;
        if (x >= a.x0 - 2 && x <= a.x1 + 2 && y >= a.y0 - 2) continue;
        S(x, y, B.CHEST);
        this.chests.set(this.idx(x, y), this.makeLoot(rng, y));
        placed++;
      }
    }

    // 10) Punto de aparición seguro
    for (let y = 0; y < H; y++) if (BLOCKS[G(sx, y)].solid) { this.spawnY = y; break; }
    for (let x = sx - 1; x <= sx + 1; x++) for (let y = this.spawnY - 4; y < this.spawnY; y++) if (G(x, y) !== B.AIR) S(x, y, B.AIR);

    for (let x = 0; x < W; x++) this.updateHeight(x);
    for (let i = 0; i < T.length; i++) if (T[i] === B.TORCH) this.torches.add(i);
  }

  makeLoot(rng, depth) {
    const slots = new Array(CHEST_SIZE).fill(null);
    const loot = [];
    const add = (id, a, b, chance = 1) => { if (rng() < chance) loot.push({ id, count: a + Math.floor(rng() * (b - a + 1)) }); };
    add('coin', 5, 25);
    add('torch', 4, 12, 0.8);
    add('iron', 3, 8, 0.6);
    add('apple', 1, 3, 0.6);
    add('potion', 1, 2, 0.5);
    add('arrow', 10, 25, 0.5);
    add('gold', 2, 6, depth > 50 ? 0.6 : 0.25);
    add('diamond', 1, 2, depth > 70 ? 0.35 : 0.06);
    add('coal', 3, 9, 0.5);
    if (rng() < 0.18) loot.push({ id: 'bow', count: 1 });
    else if (rng() < 0.2) loot.push({ id: 'stone_pick', count: 1 });
    loot.forEach((s, i) => { slots[(i * 5) % CHEST_SIZE] = s; });
    return slots;
  }

  // Aplica los cambios guardados del jugador sobre el mundo regenerado
  applyDiffs(list) {
    for (const [i, id] of list) {
      const x = i % this.W, y = Math.floor(i / this.W);
      this.set(x, y, id, true);
    }
  }
}

/* =====================================================================
   CÁMARA (Camera): sigue suavemente al jugador
   ===================================================================== */
class Camera {
  constructor() { this.x = 0; this.y = 0; this.w = 320; this.h = 200; this.shake = 0; }
  follow(target, world, dt, instant = false) {
    const tx = target.x + target.w / 2 - this.w / 2;
    const ty = target.y + target.h / 2 - this.h / 2 - 20;
    const k = instant ? 1 : 1 - Math.exp(-7 * dt);
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
    this.x = clamp(this.x, 0, Math.max(0, world.W * TILE - this.w));
    this.y = clamp(this.y, -TILE * 6, Math.max(0, world.H * TILE - this.h));
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 18);
  }
  get ix() { return Math.round(this.x + (this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0)); }
  get iy() { return Math.round(this.y + (this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0)); }
}

/* =====================================================================
   INVENTARIO (Inventory): 36 espacios, los 9 primeros forman la barra rápida
   ===================================================================== */
class Inventory {
  constructor() {
    this.slots = new Array(36).fill(null);
    this.selected = 0;
    this.onChange = null;
  }
  changed() { if (this.onChange) this.onChange(); }
  selectedStack() { return this.slots[this.selected]; }
  selectedItem() { const s = this.slots[this.selected]; return s ? ITEMS[s.id] : null; }
  count(id) { let n = 0; for (const s of this.slots) if (s && s.id === id) n += s.count; return n; }
  canAdd(id, count = 1) {
    const max = ITEMS[id].maxStack;
    let room = 0;
    for (const s of this.slots) {
      if (!s) room += max; else if (s.id === id) room += max - s.count;
      if (room >= count) return true;
    }
    return room >= count;
  }
  // Devuelve la cantidad que no cupo
  add(id, count) {
    const max = ITEMS[id].maxStack;
    for (const s of this.slots) {
      if (count <= 0) break;
      if (s && s.id === id && s.count < max) { const n = Math.min(max - s.count, count); s.count += n; count -= n; }
    }
    for (let i = 0; i < this.slots.length && count > 0; i++) {
      if (!this.slots[i]) { const n = Math.min(max, count); this.slots[i] = { id, count: n }; count -= n; }
    }
    this.changed();
    return count;
  }
  remove(id, count) {
    if (this.count(id) < count) return false;
    for (let i = this.slots.length - 1; i >= 0 && count > 0; i--) {
      const s = this.slots[i];
      if (s && s.id === id) {
        const n = Math.min(s.count, count);
        s.count -= n; count -= n;
        if (s.count <= 0) this.slots[i] = null;
      }
    }
    this.changed();
    return true;
  }
  consumeSelected(n = 1) {
    const s = this.slots[this.selected];
    if (!s) return;
    s.count -= n;
    if (s.count <= 0) this.slots[this.selected] = null;
    this.changed();
  }
  serialize() { return this.slots.map((s) => (s ? [s.id, s.count] : null)); }
  load(arr) {
    this.slots = new Array(36).fill(null);
    if (Array.isArray(arr)) arr.forEach((s, i) => { if (s && ITEMS[s[0]] && i < 36) this.slots[i] = { id: s[0], count: s[1] }; });
    this.changed();
  }
}

/* =====================================================================
   FABRICACIÓN (Crafting)
   ===================================================================== */
class Crafting {
  constructor(game) { this.game = game; }
  nearBench() {
    const p = this.game.player, w = this.game.world;
    const cx = Math.floor((p.x + p.w / 2) / TILE), cy = Math.floor((p.y + p.h / 2) / TILE);
    for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 5; x <= cx + 5; x++) if (w.get(x, y) === B.BENCH) return true;
    return false;
  }
  hasMaterials(r) { return r.ingredients.every(([id, n]) => this.game.inventory.count(id) >= n); }
  status(r) {
    if (r.bench && !this.nearBench()) return 'bench';
    if (!this.hasMaterials(r)) return 'materials';
    return 'ok';
  }
  craft(r) {
    if (this.status(r) !== 'ok') return false;
    const inv = this.game.inventory;
    for (const [id, n] of r.ingredients) inv.remove(id, n);
    const left = inv.add(r.result, r.count);
    if (left > 0) this.game.dropItem(r.result, left, this.game.player.x + 6, this.game.player.y);
    if (r.result === 'iron_sword') this.game.stats.ironSwordsCrafted++;
    this.game.audio.play('craft');
    this.game.ui.message('Has fabricado: ' + ITEMS[r.result].name + (r.count > 1 ? ' ×' + r.count : ''));
    this.game.achievements.check();
    return true;
  }
}

/* =====================================================================
   PARTÍCULAS (Particle)
   ===================================================================== */
class Particle {
  constructor(x, y, vx, vy, color, life, size = 1, gravity = 600) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.color = color; this.life = life; this.maxLife = life; this.size = size; this.gravity = gravity;
  }
  update(dt) {
    this.vy += this.gravity * dt;
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.vx *= 0.985;
    this.life -= dt;
    return this.life > 0;
  }
  draw(ctx, cx, cy) {
    ctx.globalAlpha = clamp(this.life / this.maxLife * 1.5, 0, 1);
    ctx.fillStyle = this.color;
    ctx.fillRect(Math.round(this.x - cx), Math.round(this.y - cy), this.size, this.size);
    ctx.globalAlpha = 1;
  }
}

/* =====================================================================
   ENTIDADES: física con colisiones contra el terreno
   ===================================================================== */
class Entity {
  constructor(x, y, w, h) {
    this.x = x; this.y = y; this.w = w; this.h = h;
    this.vx = 0; this.vy = 0;
    this.onGround = false; this.hitWall = 0; this.stepUp = false;
    this.removed = false;
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  overlaps(world) {
    const x0 = Math.floor(this.x / TILE), x1 = Math.floor((this.x + this.w - 0.01) / TILE);
    const y0 = Math.floor(this.y / TILE), y1 = Math.floor((this.y + this.h - 0.01) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (world.isSolid(tx, ty)) return true;
    return false;
  }
  intersects(o) { return this.x < o.x + o.w && this.x + this.w > o.x && this.y < o.y + o.h && this.y + this.h > o.y; }
  // Movimiento por subpasos (evita atravesar bloques a altas velocidades)
  move(world, dt) {
    const mx = this.vx * dt, my = this.vy * dt;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(my)) / 5));
    const sx = mx / steps, sy = my / steps;
    const wasGround = this.onGround;
    this.onGround = false; this.hitWall = 0;
    let blockX = false, blockY = false;
    for (let i = 0; i < steps; i++) {
      if (!blockX && sx !== 0) {
        this.x += sx;
        if (this.overlaps(world)) {
          let stepped = false;
          if (this.stepUp && (wasGround || this.onGround)) {
            const oldY = this.y;
            const bottom = this.y + this.h;
            const row = Math.floor((bottom - 0.01) / TILE);
            const lift = bottom - row * TILE + 0.01;
            if (lift <= TILE + 0.5) {
              this.y -= lift;
              if (!this.overlaps(world)) { stepped = true; this.stepped = 0.12; } else this.y = oldY;
            }
          }
          if (!stepped) {
            if (sx > 0) this.x = Math.floor((this.x + this.w) / TILE) * TILE - this.w - 0.001;
            else this.x = (Math.floor(this.x / TILE) + 1) * TILE + 0.001;
            this.hitWall = Math.sign(sx); blockX = true; this.vx = 0;
          }
        }
      }
      if (!blockY && sy !== 0) {
        this.y += sy;
        if (this.overlaps(world)) {
          if (sy > 0) { this.y = Math.floor((this.y + this.h) / TILE) * TILE - this.h - 0.001; this.onGround = true; }
          else this.y = (Math.floor(this.y / TILE) + 1) * TILE + 0.001;
          this.vy = 0; blockY = true;
        }
      }
    }
    // Si por cualquier motivo queda incrustado (p. ej. se colocó un bloque), se le empuja hacia arriba
    if (this.overlaps(world)) {
      for (let k = 1; k <= 3; k++) { this.y -= TILE; if (!this.overlaps(world)) break; }
    }
  }
}

/* --------- Dibujo de humanoides (jugador, zombis y esqueletos) --------- */
function plotArm(ctx, px, py, angDeg, len, sleeve, hand, width = 3) {
  const a = angDeg * Math.PI / 180;
  const dx = Math.sin(a), dy = Math.cos(a);
  const nx = Math.cos(a), ny = -Math.sin(a);
  for (let i = 0; i < len; i += 0.5) {
    for (let j = 0; j < width; j++) {
      const o = j - (width - 1) / 2;
      ctx.fillStyle = i >= len - 2.5 ? hand : sleeve;
      ctx.fillRect(Math.round(px + dx * i + nx * o - 0.5), Math.round(py + dy * i + ny * o - 0.5), 1, 1);
    }
  }
  return { x: px + dx * (len - 1.5), y: py + dy * (len - 1.5), angle: Math.atan2(dy, dx) };
}

// x, y: esquina superior izquierda del sprite (16 × 28)
function drawHumanoid(ctx, x, y, facing, pal, o = {}) {
  ctx.save();
  ctx.translate(facing < 0 ? x + 16 : x, y);
  ctx.scale(facing < 0 ? -1 : 1, 1);
  const R = (a, b, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(a, b, w, h); };
  const lo = Math.round(o.legOffset || 0);
  const bob = o.bob || 0;

  // Brazo trasero
  plotArm(ctx, 7, 11 + bob, o.backArm !== undefined ? o.backArm : 8, 9, pal.sleeveDark, pal.skinDark, o.thin ? 2 : 3);

  // Piernas
  const legW = o.thin ? 2 : 3;
  R(5 - lo, 19, legW, 7, pal.pantsDark); R(5 - lo, 26, legW + 1, 2, pal.boots);
  R(8 + lo, 19, legW, 7, pal.pants); R(8 + lo, 26, legW + 1, 2, pal.bootsLight || pal.boots);

  // Torso
  if (o.skeleton) {
    R(6, 10 + bob, 4, 9, pal.shirtDark);
    for (let r = 0; r < 4; r++) R(4, 11 + r * 2 + bob, 8, 1, pal.shirt);
    R(7, 10 + bob, 2, 9, pal.shirt);
  } else {
    R(4, 10 + bob, 8, 9, pal.shirt);
    R(4, 10 + bob, 1, 9, pal.shirtDark);
    R(4, 17 + bob, 8, 2, pal.belt);
    if (o.torn) { R(6, 15 + bob, 1, 2, pal.skin); R(10, 12 + bob, 1, 2, pal.skinDark); }
    else R(9, 17 + bob, 1, 2, '#e0c060');
  }

  // Cabeza
  const hy = 2 + bob;
  R(4, hy, 8, 8, pal.skin);
  R(4, hy + 7, 8, 1, pal.skinDark);
  if (pal.hair) {
    R(3, hy - 2, 10, 3, pal.hair);
    R(3, hy, 3, 6, pal.hair);
    R(9, hy + 1, 3, 1, pal.hair);
    R(4, hy - 2, 7, 1, pal.hairLight || pal.hair);
  }
  if (o.skeleton) {
    R(8, hy + 2, 3, 3, '#1a1414'); ctx.fillStyle = pal.eye; ctx.fillRect(9, hy + 3, 1, 1);
    R(8, hy + 6, 4, 1, '#3a3430'); R(9, hy + 6, 1, 1, pal.skin);
  } else {
    R(9, hy + 3, 2, 2, '#ffffff'); R(10, hy + 3, 1, 2, pal.eye);
    R(6, hy + 4, 1, 2, pal.skinDark);
    R(9, hy + 6, 2, 1, pal.mouth || pal.skinDark);
  }

  // Brazo delantero + objeto en la mano
  const hand = plotArm(ctx, 8, 11 + bob, o.frontArm !== undefined ? o.frontArm : -6, 9, pal.sleeve, pal.skin, o.thin ? 2 : 3);
  if (o.held) {
    ctx.save();
    ctx.translate(Math.round(hand.x), Math.round(hand.y));
    if (o.heldMode === 'swing') {
      ctx.rotate(hand.angle + Math.PI / 4);
      ctx.drawImage(o.held, -3, -13);
    } else if (o.heldMode === 'bow') {
      ctx.rotate(hand.angle);
      ctx.drawImage(o.held, -5, -8);
    } else {
      ctx.drawImage(o.held, -5, -12, 12, 12);
    }
    ctx.restore();
  }
  ctx.restore();
}

const PALETTES = {
  player: {
    skin: '#f1c27d', skinDark: '#d39f5e', hair: '#6b3e1e', hairLight: '#8a5530', eye: '#2a2a3a',
    shirt: '#2e9a8b', shirtDark: '#1f6f64', sleeve: '#2e9a8b', sleeveDark: '#1f6f64', belt: '#5a3a1e',
    pants: '#3b4a7a', pantsDark: '#2c3860', boots: '#4a2f17', bootsLight: '#5a3a1e', mouth: '#b5784a',
  },
  zombie: {
    skin: '#7fae5f', skinDark: '#5d8a45', hair: '#2c3a22', eye: '#ff3a2a',
    shirt: '#4a5f7a', shirtDark: '#34465c', sleeve: '#7fae5f', sleeveDark: '#5d8a45', belt: '#3a2a1e',
    pants: '#4a3f5a', pantsDark: '#3a3048', boots: '#2a2018', mouth: '#3a2a20',
  },
  skeleton: {
    skin: '#e6e2d3', skinDark: '#b8b2a0', hair: null, eye: '#ff4a3a',
    shirt: '#e6e2d3', shirtDark: '#8a8476', sleeve: '#e6e2d3', sleeveDark: '#b8b2a0', belt: '#6a6458',
    pants: '#d6d2c3', pantsDark: '#aaa494', boots: '#8a8476',
  },
};

/* =====================================================================
   JUGADOR (Player)
   ===================================================================== */
class Player extends Entity {
  constructor() {
    super(0, 0, 12, 28);
    this.stepUp = true;
    this.maxHp = CONFIG.PLAYER_MAX_HP;
    this.hp = this.maxHp;
    this.facing = 1;
    this.invuln = 0;
    this.swing = 0; this.swingDur = 0.3; this.swingMode = null; this.swingHit = new Set();
    this.aimAngle = 90;
    this.walkPhase = 0; this.stepTimer = 0;
    this.fallStartY = null; this.coyote = 0; this.jumpHeld = false; this.knockTimer = 0;
    this.dead = false;
    this.useCooldown = 0;
  }
  spawnAt(world) {
    this.x = world.spawnX * TILE + 2;
    this.y = world.spawnY * TILE - this.h - 1;
    this.vx = 0; this.vy = 0; this.fallStartY = null;
  }
  update(dt, game) {
    const inp = game.input;
    let dir = 0;
    if (!this.dead) dir = (inp.isDown('right') ? 1 : 0) - (inp.isDown('left') ? 1 : 0);
    const target = dir * CONFIG.PLAYER_SPEED;
    const accel = this.onGround ? CONFIG.PLAYER_ACCEL : CONFIG.PLAYER_ACCEL * 0.65;
    if (this.knockTimer > 0) this.knockTimer -= dt;
    else if (this.vx < target) this.vx = Math.min(target, this.vx + accel * dt);
    else if (this.vx > target) this.vx = Math.max(target, this.vx - accel * dt);
    if (dir !== 0 && this.swing <= 0) this.facing = dir;

    // Salto (con margen de "coyote time" y altura variable)
    if (this.onGround) this.coyote = 0.09; else this.coyote -= dt;
    const jumpDown = !this.dead && inp.isDown('jump');
    if (jumpDown && !this.jumpHeld && this.coyote > 0) {
      this.vy = -CONFIG.JUMP_VELOCITY; this.coyote = 0; this.fallStartY = null;
      game.audio.play('jump');
    }
    if (!jumpDown && this.vy < -150 && this.knockTimer <= 0) this.vy = -150;
    this.jumpHeld = jumpDown;

    this.vy = Math.min(this.vy + CONFIG.GRAVITY * dt, CONFIG.MAX_FALL_SPEED);
    this.move(game.world, dt);
    this.x = clamp(this.x, 0, game.world.W * TILE - this.w);

    // Daño por caída
    if (!this.onGround) {
      if (this.vy > 0 && this.fallStartY === null) this.fallStartY = this.y;
    } else {
      if (this.fallStartY !== null) {
        const tiles = (this.y - this.fallStartY) / TILE;
        if (tiles > CONFIG.FALL_SAFE_TILES) {
          this.hurt(game, Math.round((tiles - CONFIG.FALL_SAFE_TILES) * CONFIG.FALL_DAMAGE_PER_TILE), null, 'Una caída desde demasiada altura.');
          game.spawnParticles(this.cx, this.y + this.h, '#8b5a33', 10, 120);
        }
      }
      this.fallStartY = null;
    }

    // Animaciones y pasos
    if (this.onGround && Math.abs(this.vx) > 10) {
      this.walkPhase += Math.abs(this.vx) * dt * 0.11;
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) { this.stepTimer = 0.32; game.audio.play('step'); }
    } else if (this.onGround) this.walkPhase = 0;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.swing > 0) this.swing -= dt;
    if (this.useCooldown > 0) this.useCooldown -= dt;
  }
  startSwing(duration, mode) {
    this.swing = duration; this.swingDur = duration; this.swingMode = mode; this.swingHit.clear();
  }
  swingProgress() { return this.swingDur > 0 ? clamp(1 - this.swing / this.swingDur, 0, 1) : 1; }
  hurt(game, dmg, srcX, cause) {
    if (this.dead || this.invuln > 0 || dmg <= 0) return false;
    this.hp = Math.max(0, this.hp - dmg);
    this.invuln = CONFIG.INVULNERABILITY_TIME;
    if (srcX !== null && srcX !== undefined) {
      const d = Math.sign(this.cx - srcX) || 1;
      this.vx = d * 230; this.vy = -240; this.knockTimer = 0.2;
    }
    game.audio.play('hurt');
    game.addText(this.cx, this.y - 4, '-' + dmg, '#ff5a5a');
    game.spawnParticles(this.cx, this.cy, '#d8322c', 8, 140);
    game.camera.shake = Math.max(game.camera.shake, 4);
    if (this.hp <= 0) game.onPlayerDeath(cause || 'El mundo salvaje no perdona.');
    return true;
  }
  draw(ctx, cx, cy, game) {
    if (this.dead) return;
    if (this.invuln > 0 && Math.floor(this.invuln * 14) % 2 === 0) return;
    const item = game.inventory.selectedItem();
    const o = {};
    if (!this.onGround) o.legOffset = this.vy < 0 ? 2 : -1;
    else o.legOffset = Math.sin(this.walkPhase) * 2;
    o.backArm = this.onGround ? -Math.sin(this.walkPhase) * 25 + 5 : 30;
    o.frontArm = this.onGround ? Math.sin(this.walkPhase) * 25 - 5 : 150;
    if (this.swing > 0 && item) {
      const p = this.swingProgress();
      if (this.swingMode === 'bow') {
        o.frontArm = this.aimAngle; o.held = item.icon; o.heldMode = 'bow';
      } else if (this.swingMode === 'use') {
        o.frontArm = 120 - p * 60; o.held = item.icon; o.heldMode = 'hold';
      } else {
        const e = 1 - Math.pow(1 - p, 2);
        o.frontArm = lerp(205, 30, e); o.held = item.icon; o.heldMode = 'swing';
      }
    } else if (item && item.id === 'torch') {
      o.frontArm = 120; o.held = item.icon; o.heldMode = 'hold';
    }
    drawHumanoid(ctx, Math.round(this.x - 2 - cx), Math.round(this.y - cy), this.facing, PALETTES.player, o);
  }
}

/* =====================================================================
   ENEMIGOS (Enemy) y sus variantes
   ⇩ Ajusta vida, daño y velocidad en ENEMY_TYPES
   ===================================================================== */
const ENEMY_TYPES = {
  slime: { name: 'Slime verde', hp: 20, damage: 5, w: 16, h: 12 },
  redslime: { name: 'Slime rojo', hp: 40, damage: 10, w: 16, h: 12 },
  zombie: { name: 'Zombi', hp: 60, damage: 12, w: 12, h: 28 },
  bat: { name: 'Murciélago', hp: 25, damage: 8, w: 14, h: 10 },
  skeleton: { name: 'Esqueleto', hp: 80, damage: 15, w: 12, h: 28 },
  boss: { name: 'Guardián de las profundidades', hp: 350, damage: 25, w: 36, h: 46 },
};

class Enemy extends Entity {
  constructor(type, x, y) {
    const t = ENEMY_TYPES[type];
    super(x, y, t.w, t.h);
    this.type = type; this.name = t.name;
    this.maxHp = t.hp; this.hp = t.hp; this.damage = t.damage;
    this.facing = 1; this.anim = Math.random() * 10;
    this.hurtFlash = 0; this.hpBarTimer = 0; this.knockTimer = 0;
    this.stepUp = false;
  }
  distTo(p) { return Math.hypot(p.cx - this.cx, p.cy - this.cy); }
  applyGravity(dt) { this.vy = Math.min(this.vy + CONFIG.GRAVITY * dt, CONFIG.MAX_FALL_SPEED); }
  update(dt, game) {
    this.anim += dt;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    if (this.hpBarTimer > 0) this.hpBarTimer -= dt;
    if (this.knockTimer > 0) this.knockTimer -= dt;
    this.ai(dt, game);
  }
  ai() {}
  takeHit(game, dmg, fromX, kb = 160) {
    if (this.removed) return;
    this.hp -= dmg;
    this.hurtFlash = 0.14; this.hpBarTimer = 3;
    const d = Math.sign(this.cx - fromX) || 1;
    const resist = this.type === 'boss' ? 0.15 : 1;
    this.vx = d * kb * resist; this.vy = -150 * resist; this.knockTimer = 0.25 * resist;
    game.addText(this.cx, this.y - 2, String(dmg), '#ffe066');
    game.spawnParticles(this.cx, this.cy, this.bloodColor(), 7, 150);
    game.audio.play('hit');
    if (this.hp <= 0) game.killEnemy(this);
  }
  bloodColor() { return { slime: '#5fd35a', redslime: '#e8503c', zombie: '#7fae5f', bat: '#7a4a9a', skeleton: '#e6e2d3', boss: '#8a857e' }[this.type]; }
  drops() { return []; }
  drawHpBar(ctx, cx, cy) {
    if (this.hpBarTimer <= 0 || this.type === 'boss') return;
    const w = Math.max(16, this.w + 4);
    const x = Math.round(this.cx - w / 2 - cx), y = Math.round(this.y - 6 - cy);
    ctx.fillStyle = '#000'; ctx.fillRect(x - 1, y - 1, w + 2, 4);
    ctx.fillStyle = '#4a0f0f'; ctx.fillRect(x, y, w, 2);
    ctx.fillStyle = this.hp / this.maxHp > 0.4 ? '#5fd35a' : '#e8503c';
    ctx.fillRect(x, y, Math.max(0, Math.round(w * this.hp / this.maxHp)), 2);
  }
}

class Slime extends Enemy {
  constructor(x, y, red = false) {
    super(red ? 'redslime' : 'slime', x, y);
    this.red = red; this.jumpTimer = randRange(0.5, 1.5);
  }
  ai(dt, game) {
    const p = game.player;
    this.applyGravity(dt);
    if (this.onGround && this.knockTimer <= 0) {
      this.vx *= Math.pow(0.0005, dt);
      this.jumpTimer -= dt;
      if (this.jumpTimer <= 0) {
        const chase = !p.dead && this.distTo(p) < TILE * (this.red ? 26 : 18);
        const dir = chase ? Math.sign(p.cx - this.cx) || 1 : (Math.random() < 0.5 ? -1 : 1);
        this.facing = dir;
        this.vy = -(this.red ? randRange(340, 420) : randRange(250, 330));
        this.vx = dir * (this.red ? randRange(110, 150) : randRange(60, 90));
        this.jumpTimer = this.red ? randRange(0.45, 1.0) : randRange(1.0, 2.2);
      }
    }
    if (this.hitWall && !this.onGround) this.vx = -this.vx * 0.3;
    this.move(game.world, dt);
  }
  drops() {
    const d = [{ id: 'gel', count: this.red ? randInt(2, 4) : randInt(1, 3) }];
    if (this.red) d.push({ id: 'coin', count: randInt(2, 5) });
    else if (Math.random() < 0.25) d.push({ id: 'coin', count: 1 });
    return d;
  }
  draw(ctx, cx, cy) {
    const squash = this.onGround ? (Math.sin(this.anim * 6) * 0.06) : clamp(-this.vy / 1400, -0.2, 0.25);
    const w = Math.round(this.w * (1 - squash)), h = Math.round(this.h * (1 + squash));
    const x0 = Math.round(this.cx - w / 2 - cx), y0 = Math.round(this.y + this.h - h - cy);
    const body = this.hurtFlash > 0 ? '#ffffff' : (this.red ? '#e8503c' : '#5fd35a');
    const dark = this.red ? '#a8281c' : '#2f9a3a';
    const light = this.red ? '#ff9a8a' : '#a8f5a0';
    for (let r = 0; r < h; r++) {
      const t = (h - r) / h;
      const half = Math.round((w / 2) * Math.sqrt(clamp(1 - Math.pow(Math.max(0, t - 0.25) / 0.75, 2), 0, 1)));
      if (half <= 0) continue;
      ctx.fillStyle = dark; ctx.fillRect(x0 + Math.round(w / 2) - half, y0 + r, half * 2, 1);
      if (half > 1) { ctx.fillStyle = body; ctx.fillRect(x0 + Math.round(w / 2) - half + 1, y0 + r, half * 2 - 2, 1); }
    }
    ctx.fillStyle = dark; ctx.fillRect(x0 + 1, y0 + h - 1, w - 2, 1);
    ctx.fillStyle = shade(this.red ? '#e8503c' : '#5fd35a', 0.8);
    ctx.fillRect(x0 + Math.round(w / 2) - 2, y0 + Math.round(h * 0.55), 4, 3);
    ctx.fillStyle = light; ctx.fillRect(x0 + 3, y0 + 3, 2, 1); ctx.fillRect(x0 + 3, y0 + 4, 1, 1);
    const ex = this.facing > 0 ? 2 : -2;
    ctx.fillStyle = '#10161a';
    ctx.fillRect(x0 + Math.round(w / 2) - 3 + ex, y0 + Math.round(h * 0.35), 2, 2);
    ctx.fillRect(x0 + Math.round(w / 2) + 1 + ex, y0 + Math.round(h * 0.35), 2, 2);
  }
}

class Walker extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.stepUp = true; this.wanderDir = Math.random() < 0.5 ? -1 : 1; this.wanderTimer = randRange(2, 5);
    this.speed = type === 'skeleton' ? 68 : 46; this.walk = 0; this.stuck = 0;
  }
  ai(dt, game) {
    const p = game.player;
    this.applyGravity(dt);
    const chaseRange = this.type === 'skeleton' ? 22 : 18;
    let dir;
    if (!p.dead && this.distTo(p) < TILE * chaseRange) dir = Math.abs(p.cx - this.cx) > 4 ? Math.sign(p.cx - this.cx) : 0;
    else {
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) { this.wanderDir = Math.random() < 0.3 ? 0 : (Math.random() < 0.5 ? -1 : 1); this.wanderTimer = randRange(2, 5); }
      dir = this.wanderDir;
    }
    if (this.knockTimer <= 0) {
      const target = dir * this.speed;
      this.vx += (target - this.vx) * Math.min(1, dt * 6);
      if (dir) this.facing = dir;
    }
    this.move(game.world, dt);
    if (this.hitWall && this.onGround) {
      this.vy = -400; this.stuck += 1;
      if (this.stuck > 4) { this.wanderDir = -this.wanderDir; this.stuck = 0; }
    } else if (this.onGround) this.stuck = Math.max(0, this.stuck - dt);
    if (this.onGround && Math.abs(this.vx) > 5) this.walk += Math.abs(this.vx) * dt * 0.12;
  }
  drops() {
    if (this.type === 'skeleton') {
      const d = [{ id: 'coin', count: randInt(3, 7) }];
      if (Math.random() < 0.55) d.push({ id: 'iron', count: randInt(1, 3) });
      if (Math.random() < 0.6) d.push({ id: 'arrow', count: randInt(3, 8) });
      if (Math.random() < 0.3) d.push({ id: 'coal', count: randInt(1, 3) });
      return d;
    }
    const d = [{ id: 'coin', count: randInt(1, 4) }];
    if (Math.random() < 0.2) d.push({ id: 'torch', count: 2 });
    if (Math.random() < 0.15) d.push({ id: 'apple', count: 1 });
    return d;
  }
  draw(ctx, cx, cy) {
    const isSk = this.type === 'skeleton';
    const pal = this.hurtFlash > 0 ? Object.fromEntries(Object.entries(PALETTES[this.type]).map(([k, v]) => [k, v ? '#ffffff' : v])) : PALETTES[this.type];
    const o = {
      legOffset: this.onGround ? Math.sin(this.walk) * 2 : 1,
      frontArm: isSk ? 60 + Math.sin(this.walk) * 30 : 95 + Math.sin(this.anim * 3) * 6,
      backArm: isSk ? 120 - Math.sin(this.walk) * 30 : 100 + Math.sin(this.anim * 3 + 1) * 6,
      bob: this.onGround && Math.sin(this.walk * 2) > 0.5 ? 1 : 0,
      skeleton: isSk, thin: isSk, torn: !isSk,
    };
    drawHumanoid(ctx, Math.round(this.x - 2 - cx), Math.round(this.y - cy), this.facing, pal, o);
  }
}

class Bat extends Enemy {
  constructor(x, y) { super('bat', x, y); this.wobble = Math.random() * 10; this.dirX = Math.random() < 0.5 ? -1 : 1; }
  ai(dt, game) {
    const p = game.player;
    let tx, ty;
    if (!p.dead && this.distTo(p) < TILE * 16) { tx = p.cx - this.cx; ty = p.cy - 6 - this.cy; }
    else { tx = this.dirX * 50; ty = Math.sin(this.anim * 0.7) * 30; if (Math.random() < dt * 0.3) this.dirX *= -1; }
    const len = Math.hypot(tx, ty) || 1;
    const sp = 95;
    if (this.knockTimer <= 0) {
      this.vx += ((tx / len) * sp - this.vx) * Math.min(1, dt * 2.5);
      this.vy += ((ty / len) * sp + Math.sin(this.anim * 7 + this.wobble) * 70 - this.vy) * Math.min(1, dt * 3);
    } else this.vy += 300 * dt;
    this.facing = this.vx >= 0 ? 1 : -1;
    this.move(game.world, dt);
    if (this.hitWall) { this.vx = -this.hitWall * 60; this.dirX = -this.hitWall; }
    if (this.onGround) this.vy = -80;
  }
  drops() { const d = [{ id: 'coin', count: randInt(1, 3) }]; if (Math.random() < 0.25) d.push({ id: 'gel', count: 1 }); return d; }
  draw(ctx, cx, cy) {
    const x = Math.round(this.x - cx), y = Math.round(this.y - cy);
    const body = this.hurtFlash > 0 ? '#ffffff' : '#5a3a6e', wing = this.hurtFlash > 0 ? '#ffffff' : '#3e2650';
    const up = Math.sin(this.anim * 18) > 0;
    ctx.fillStyle = wing;
    if (up) {
      ctx.fillRect(x - 2, y, 5, 2); ctx.fillRect(x - 4, y - 2, 3, 2); ctx.fillRect(x + 11, y, 5, 2); ctx.fillRect(x + 15, y - 2, 3, 2);
      ctx.fillRect(x + 1, y + 2, 3, 2); ctx.fillRect(x + 10, y + 2, 3, 2);
    } else {
      ctx.fillRect(x - 2, y + 4, 5, 2); ctx.fillRect(x - 4, y + 6, 3, 3); ctx.fillRect(x + 11, y + 4, 5, 2); ctx.fillRect(x + 15, y + 6, 3, 3);
      ctx.fillRect(x + 1, y + 3, 3, 2); ctx.fillRect(x + 10, y + 3, 3, 2);
    }
    ctx.fillStyle = body;
    ctx.fillRect(x + 4, y + 2, 6, 6); ctx.fillRect(x + 5, y + 8, 4, 1);
    ctx.fillRect(x + 4, y, 1, 2); ctx.fillRect(x + 9, y, 1, 2);
    ctx.fillStyle = '#ff3a3a'; ctx.fillRect(x + 5, y + 4, 1, 1); ctx.fillRect(x + 8, y + 4, 1, 1);
    ctx.fillStyle = '#f0f0f0'; ctx.fillRect(x + 6, y + 7, 1, 1); ctx.fillRect(x + 7, y + 7, 1, 1);
  }
}

/* --------------- Minijefe: Guardián de las profundidades --------------- */
class Boss extends Enemy {
  constructor(x, y) {
    super('boss', x, y);
    this.stepUp = true;
    this.state = 'idle'; this.stateTimer = 1.5; this.pattern = 0;
    this.wasAir = false; this.throwCount = 0;
  }
  get enraged() { return this.hp < this.maxHp * 0.5; }
  ai(dt, game) {
    const p = game.player;
    this.applyGravity(dt);
    const dir = Math.sign(p.cx - this.cx) || 1;
    this.stateTimer -= dt;
    const speedMul = this.enraged ? 1.45 : 1;
    switch (this.state) {
      case 'idle':
        this.vx *= Math.pow(0.001, dt);
        if (this.stateTimer <= 0) this.nextState(game);
        break;
      case 'walk':
        this.facing = dir;
        if (this.knockTimer <= 0) this.vx += (dir * 55 * speedMul - this.vx) * Math.min(1, dt * 4);
        if (this.hitWall && this.onGround) this.vy = -470;
        if (this.stateTimer <= 0) this.nextState(game);
        break;
      case 'leap':
        if (this.onGround && !this.wasAir) {
          this.facing = dir;
          this.vy = -600;
          this.vx = clamp((p.cx - this.cx) * 1.1, -260, 260);
          this.wasAir = true;
          game.audio.play('bossjump');
        } else if (this.onGround && this.wasAir && this.vy >= 0) {
          this.wasAir = false;
          this.vx = 0;
          this.slam(game);
          this.state = 'idle'; this.stateTimer = this.enraged ? 0.5 : 0.9;
        }
        break;
      case 'throw':
        this.vx *= Math.pow(0.001, dt);
        this.facing = dir;
        if (this.stateTimer <= 0) {
          this.throwRocks(game);
          this.throwCount++;
          if (this.throwCount < (this.enraged ? 2 : 1)) this.stateTimer = 0.7;
          else { this.state = 'idle'; this.stateTimer = 0.8; }
        }
        break;
      case 'charge':
        if (this.knockTimer <= 0) this.vx = this.facing * 240;
        if (this.hitWall || this.stateTimer <= 0) {
          if (this.hitWall) { game.camera.shake = 6; game.audio.play('slam'); game.spawnParticles(this.cx + this.facing * 18, this.cy, '#7d7f87', 14, 160); }
          this.state = 'idle'; this.stateTimer = 0.9; this.vx = 0;
        }
        break;
    }
    if (!this.onGround && this.state !== 'leap') this.wasAir = false;
    this.move(game.world, dt);
  }
  nextState(game) {
    const options = this.enraged ? ['walk', 'leap', 'throw', 'charge', 'leap'] : ['walk', 'leap', 'throw', 'walk'];
    this.pattern = (this.pattern + 1 + Math.floor(Math.random() * 2)) % options.length;
    this.state = options[this.pattern];
    if (this.state === 'walk') this.stateTimer = randRange(1.6, 2.8);
    if (this.state === 'throw') { this.stateTimer = 0.7; this.throwCount = 0; }
    if (this.state === 'charge') { this.stateTimer = 1.3; this.facing = Math.sign(game.player.cx - this.cx) || 1; game.audio.play('roar'); }
    if (this.state === 'leap') this.wasAir = false;
  }
  slam(game) {
    game.camera.shake = 10;
    game.audio.play('slam');
    for (let i = 0; i < 26; i++) game.particles.push(new Particle(this.cx + randRange(-26, 26), this.y + this.h - 2, randRange(-160, 160), randRange(-220, -60), pick(['#7d7f87', '#5a5753', '#8b5a33']), randRange(0.4, 0.9), 2));
    const p = game.player;
    if (p.onGround && Math.abs(p.cx - this.cx) < TILE * 7 && Math.abs((p.y + p.h) - (this.y + this.h)) < TILE * 2) {
      p.hurt(game, 20, this.cx, 'Aplastado por el Guardián de las profundidades.');
    }
  }
  throwRocks(game) {
    const p = game.player;
    const n = this.enraged ? 5 : 3;
    game.audio.play('throw');
    for (let i = 0; i < n; i++) {
      const t = 0.75 + i * 0.12;
      const tx = p.cx + (i - (n - 1) / 2) * 22, ty = p.cy;
      const sx = this.cx, sy = this.y + 8;
      const vx = (tx - sx) / t;
      const vy = (ty - sy) / t - 0.5 * CONFIG.GRAVITY * 0.7 * t;
      game.projectiles.push(new Projectile(sx, sy, vx, vy, { owner: 'enemy', kind: 'rock', damage: 15, gravity: CONFIG.GRAVITY * 0.7 }));
    }
  }
  drops() {
    return [
      { id: 'gold', count: 15 }, { id: 'iron', count: 12 }, { id: 'diamond', count: 4 },
      { id: 'coin', count: 60 }, { id: 'potion', count: 3 },
    ];
  }
  draw(ctx, cx, cy, game) {
    const x = Math.round(this.x - cx), y = Math.round(this.y - cy);
    const f = this.hurtFlash > 0;
    const c1 = f ? '#ffffff' : '#6d6a66', c2 = f ? '#ffffff' : '#5a5753', c3 = f ? '#ffffff' : '#87837d';
    const moss = f ? '#ffffff' : '#4e7a3a';
    const glow = this.enraged ? '#ff5a3a' : '#7ff9ff';
    const t = this.anim;
    const bob = this.onGround ? Math.round(Math.sin(t * 4)) : 0;
    const arm = this.state === 'throw' ? -6 : Math.round(Math.sin(t * 3) * 2);
    const R = (a, b, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x + a, y + b, w, h); };
    // Piernas
    R(6, 34, 9, 12, c2); R(21, 34, 9, 12, c2); R(6, 43, 10, 3, c1); R(21, 43, 10, 3, c1);
    // Cuerpo
    R(3, 14 + bob, 30, 22, c1); R(3, 14 + bob, 30, 3, c3); R(3, 33 + bob, 30, 3, c2);
    R(9, 20 + bob, 6, 5, c2); R(20, 25 + bob, 7, 4, c2); R(14, 29 + bob, 4, 3, c3);
    R(5, 14 + bob, 8, 2, moss); R(24, 15 + bob, 6, 2, moss); R(4, 16 + bob, 2, 3, moss);
    // Núcleo brillante
    const pulse = 0.6 + Math.sin(t * 5) * 0.4;
    ctx.globalAlpha = pulse; R(15, 21 + bob, 6, 6, glow); ctx.globalAlpha = 1;
    R(16, 22 + bob, 4, 4, '#ffffff');
    // Cabeza
    R(8, 0 + bob, 20, 15, c1); R(8, 0 + bob, 20, 2, c3); R(10, 0 + bob, 6, 1, moss);
    R(12, 5 + bob, 4, 3, glow); R(21, 5 + bob, 4, 3, glow);
    R(13, 6 + bob, 2, 1, '#ffffff'); R(22, 6 + bob, 2, 1, '#ffffff');
    R(13, 11 + bob, 10, 2, '#1e1c1a'); ctx.globalAlpha = 0.7; R(14, 11 + bob, 8, 1, glow); ctx.globalAlpha = 1;
    // Brazos de roca
    R(-6, 16 + arm + bob, 10, 16, c2); R(-7, 28 + arm + bob, 12, 8, c1); R(-6, 16 + arm + bob, 10, 2, c3);
    R(32, 16 - arm + bob, 10, 16, c2); R(31, 28 - arm + bob, 12, 8, c1); R(32, 16 - arm + bob, 10, 2, c3);
    if (this.state === 'throw' && this.stateTimer < 0.5) { R(-4, 6 + bob, 8, 7, '#7d7f87'); R(-3, 6 + bob, 6, 2, '#9a9ca4'); }
  }
}

/* =====================================================================
   PROYECTILES: flechas del jugador y rocas del minijefe
   ===================================================================== */
class Projectile {
  constructor(x, y, vx, vy, o) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.owner = o.owner; this.kind = o.kind; this.damage = o.damage;
    this.gravity = o.gravity !== undefined ? o.gravity : 500;
    this.life = 5; this.removed = false;
  }
  update(dt, game) {
    this.vy += this.gravity * dt;
    this.life -= dt;
    if (this.life <= 0) { this.removed = true; return; }
    const steps = Math.max(1, Math.ceil(Math.hypot(this.vx, this.vy) * dt / 4));
    for (let i = 0; i < steps; i++) {
      this.x += this.vx * dt / steps; this.y += this.vy * dt / steps;
      if (game.world.isSolid(Math.floor(this.x / TILE), Math.floor(this.y / TILE))) {
        this.removed = true;
        game.spawnParticles(this.x, this.y, this.kind === 'rock' ? '#7d7f87' : '#a87a46', 5, 80);
        return;
      }
      if (this.owner === 'player') {
        for (const e of game.enemies) {
          if (!e.removed && this.x > e.x - 2 && this.x < e.x + e.w + 2 && this.y > e.y - 2 && this.y < e.y + e.h + 2) {
            e.takeHit(game, this.damage, this.x - this.vx * 0.01, 120);
            this.removed = true; return;
          }
        }
      } else {
        const p = game.player;
        if (!p.dead && this.x > p.x && this.x < p.x + p.w && this.y > p.y && this.y < p.y + p.h) {
          p.hurt(game, this.damage, this.x - this.vx * 0.01, 'Golpeado por una roca del Guardián.');
          this.removed = true; return;
        }
      }
    }
  }
  draw(ctx, cx, cy) {
    const x = this.x - cx, y = this.y - cy;
    if (this.kind === 'rock') {
      ctx.fillStyle = '#5a5753'; ctx.fillRect(Math.round(x - 3), Math.round(y - 3), 6, 6);
      ctx.fillStyle = '#87837d'; ctx.fillRect(Math.round(x - 3), Math.round(y - 3), 4, 2);
      return;
    }
    const len = Math.hypot(this.vx, this.vy) || 1;
    const dx = this.vx / len, dy = this.vy / len;
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = i < 2 ? '#d8dae2' : (i > 7 ? '#f0f0f0' : '#a87a46');
      ctx.fillRect(Math.round(x - dx * i), Math.round(y - dy * i), 1, 1);
    }
  }
}

/* =====================================================================
   OBJETOS EN EL SUELO
   ===================================================================== */
class ItemDrop extends Entity {
  constructor(id, count, x, y) {
    super(x - 5, y - 5, 10, 10);
    this.id = id; this.count = count;
    this.vx = randRange(-60, 60); this.vy = randRange(-160, -60);
    this.pickupDelay = 0.5; this.age = 0;
  }
  update(dt, game) {
    this.age += dt;
    if (this.pickupDelay > 0) this.pickupDelay -= dt;
    const p = game.player;
    const dx = p.cx - this.cx, dy = p.cy - this.cy;
    const d = Math.hypot(dx, dy);
    if (!p.dead && this.pickupDelay <= 0 && d < TILE * 3.2 && game.inventory.canAdd(this.id, 1)) {
      this.vx += (dx / d) * 900 * dt; this.vy += (dy / d) * 900 * dt;
      this.vx *= 0.9; this.vy *= 0.9;
      this.x += this.vx * dt; this.y += this.vy * dt;
      if (d < 10) game.pickUp(this);
    } else {
      this.vy = Math.min(this.vy + CONFIG.GRAVITY * 0.8 * dt, 500);
      if (this.onGround) this.vx *= Math.pow(0.01, dt);
      this.move(game.world, dt);
    }
    if (this.age > 300) this.removed = true;
  }
  draw(ctx, cx, cy) {
    const bob = Math.round(Math.sin(this.age * 4) * 1.5);
    ctx.drawImage(ITEMS[this.id].icon, Math.round(this.x - 1 - cx), Math.round(this.y - 2 - cy + bob), 12, 12);
  }
}

/* =====================================================================
   AUDIO (AudioManager): efectos retro generados con Web Audio API
   ===================================================================== */
class AudioManager {
  constructor() {
    this.ctx = null; this.master = null; this.noiseBuf = null;
    this.enabled = true; this.last = {};
  }
  // Solo se crea tras una interacción del usuario (restricción de los navegadores)
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.32 : 0;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { this.ctx = null; }
  }
  setEnabled(v) {
    this.enabled = v;
    if (this.master) this.master.gain.value = v ? 0.32 : 0;
  }
  tone(freq, dur, type = 'square', vol = 0.25, slideTo = null, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur, vol = 0.2, freq = 1200, delay = 0, type = 'lowpass') {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  play(name) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = performance.now();
    if (this.last[name] && now - this.last[name] < 45) return;
    this.last[name] = now;
    switch (name) {
      case 'jump': this.tone(220, 0.14, 'square', 0.12, 480); break;
      case 'step': this.noise(0.035, 0.07, 700); break;
      case 'dig': this.noise(0.05, 0.13, 1500); this.tone(140, 0.04, 'square', 0.04, 100); break;
      case 'break': this.noise(0.14, 0.3, 1800); this.tone(120, 0.1, 'square', 0.1, 60); break;
      case 'place': this.tone(160, 0.07, 'triangle', 0.3, 90); this.noise(0.05, 0.12, 600); break;
      case 'pickup': this.tone(880, 0.05, 'square', 0.09); this.tone(1320, 0.07, 'square', 0.09, null, 0.045); break;
      case 'swing': this.noise(0.1, 0.12, 2600, 0, 'bandpass'); break;
      case 'hit': this.tone(210, 0.08, 'square', 0.18, 90); this.noise(0.06, 0.16, 2500); break;
      case 'hurt': this.tone(330, 0.22, 'sawtooth', 0.2, 110); break;
      case 'kill': [523, 392, 262].forEach((f, i) => this.tone(f, 0.09, 'square', 0.12, null, i * 0.06)); this.noise(0.2, 0.15, 900); break;
      case 'craft': [523, 659, 784].forEach((f, i) => this.tone(f, 0.08, 'square', 0.12, null, i * 0.06)); break;
      case 'chest': this.tone(330, 0.1, 'triangle', 0.25); this.tone(440, 0.12, 'triangle', 0.25, null, 0.08); this.tone(660, 0.18, 'triangle', 0.22, null, 0.16); break;
      case 'achievement': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, i === 4 ? 0.35 : 0.1, 'square', 0.13, null, i * 0.09)); break;
      case 'eat': [0, 0.08, 0.16].forEach((d) => this.noise(0.05, 0.15, 1100, d)); this.tone(500, 0.2, 'triangle', 0.15, 800, 0.2); break;
      case 'bow': this.tone(640, 0.1, 'triangle', 0.2, 220); this.noise(0.08, 0.1, 3000, 0, 'highpass'); break;
      case 'slam': this.noise(0.45, 0.5, 380); this.tone(70, 0.4, 'sine', 0.5, 30); break;
      case 'bossjump': this.tone(90, 0.28, 'sawtooth', 0.25, 200); break;
      case 'roar': this.tone(120, 0.7, 'sawtooth', 0.3, 55); this.noise(0.6, 0.2, 500); break;
      case 'throw': this.noise(0.18, 0.25, 1000); break;
      case 'death': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.22, 'square', 0.15, null, i * 0.16)); break;
      case 'error': this.tone(140, 0.12, 'square', 0.12); break;
      case 'ui': this.tone(720, 0.035, 'square', 0.06); break;
    }
  }
}

/* =====================================================================
   LOGROS (AchievementManager)
   ===================================================================== */
class AchievementManager {
  constructor(game) {
    this.game = game;
    this.unlocked = new Set();
    try {
      const raw = localStorage.getItem(CONFIG.ACH_KEY);
      if (raw) JSON.parse(raw).forEach((id) => this.unlocked.add(id));
    } catch (e) { /* almacenamiento no disponible */ }
  }
  persist() { try { localStorage.setItem(CONFIG.ACH_KEY, JSON.stringify([...this.unlocked])); } catch (e) { /* ignorar */ } }
  progress(def) { return clamp((this.game.stats[def.stat] || 0) / def.goal, 0, 1); }
  check() {
    for (const def of ACHIEVEMENTS) {
      if (!this.unlocked.has(def.id) && (this.game.stats[def.stat] || 0) >= def.goal) this.unlock(def);
    }
  }
  unlock(def) {
    this.unlocked.add(def.id);
    this.persist();
    this.game.ui.toast(def);
    this.game.audio.play('achievement');
    this.game.ui.renderAchievements();
  }
  reset() { this.unlocked.clear(); this.persist(); }
}

/* =====================================================================
   GUARDADO (SaveManager): localStorage
   ===================================================================== */
class SaveManager {
  constructor(game) { this.game = game; }
  exists() { try { return !!localStorage.getItem(CONFIG.SAVE_KEY); } catch (e) { return false; } }
  save() {
    const g = this.game;
    if (!g.world || g.state !== 'playing') return false;
    const chests = [];
    g.world.chests.forEach((slots, idx) => chests.push([idx, slots.map((s) => (s ? [s.id, s.count] : null))]));
    const data = {
      v: 1,
      savedAt: Date.now(),
      seed: g.world.seed,
      diffs: [...g.world.diffs.entries()],
      chests,
      player: { x: g.player.x, y: g.player.y, hp: g.player.dead ? g.player.maxHp : g.player.hp, dead: false },
      inventory: g.inventory.serialize(),
      selected: g.inventory.selected,
      stats: g.stats,
      time: g.time,
      nightWatched: g.nightWatched,
      diedThisNight: g.diedThisNight,
      bossDefeated: g.bossDefeated,
      achievements: [...g.achievements.unlocked],
    };
    try { localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(data)); return true; }
    catch (e) { console.warn('No se pudo guardar la partida', e); return false; }
  }
  load() {
    try {
      const raw = localStorage.getItem(CONFIG.SAVE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      return d && d.v === 1 ? d : null;
    } catch (e) { return null; }
  }
  clear() {
    try { localStorage.removeItem(CONFIG.SAVE_KEY); localStorage.removeItem(CONFIG.ACH_KEY); } catch (e) { /* ignorar */ }
  }
}

/* =====================================================================
   ENTRADA (teclado)
   ===================================================================== */
class Input {
  constructor() { this.down = new Set(); }
  isDown(action) { return KEYBINDS[action].some((c) => this.down.has(c)); }
  is(action, code) { return KEYBINDS[action].includes(code); }
  clear() { this.down.clear(); }
}

/* =====================================================================
   INTERFAZ (UI): HUD, inventario, cofres, fabricación y logros
   ===================================================================== */
class UI {
  constructor(game) {
    this.game = game;
    const $ = (id) => document.getElementById(id);
    this.$ = $;
    this.container = $('game-container');
    this.canvas = $('game-canvas');
    this.hotbarEl = $('hotbar');
    this.invGrid = $('inventory-grid');
    this.chestGrid = $('chest-grid');
    this.chestInvGrid = $('chest-inv-grid');
    this.craftList = $('crafting-list');
    this.tooltip = $('tooltip');
    this.heldEl = $('held-item');
    this.msgEl = $('message');
    this.toastsEl = $('toasts');
    this.panels = { inventory: $('panel-inventory'), chest: $('panel-chest'), crafting: $('panel-crafting'), achievements: $('panel-achievements') };
    this.openPanel = null;
    this.chestKey = null;
    this.held = null;
    this.dragFrom = null;
    this.mouse = { x: 0, y: 0 };
    this.selectedNameTimer = 0;
    this.lastSelectedId = null;
    this.hoverSlot = null;
    this.confirmCb = null;

    this.hotbarSlots = [];
    for (let i = 0; i < 9; i++) {
      const el = this.makeSlotEl(i + 1);
      el.addEventListener('mousedown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (this.openPanel === 'inventory' || this.openPanel === 'chest') this.slotDown(e, 'inv', i);
        else { this.game.inventory.selected = i; this.refresh(); this.game.audio.play('ui'); }
      });
      el.addEventListener('mouseup', (e) => { if (this.openPanel === 'inventory' || this.openPanel === 'chest') this.slotUp(e, 'inv', i); });
      this.bindTooltip(el, 'inv', i);
      this.hotbarEl.appendChild(el);
      this.hotbarSlots.push(el);
    }
    this.invSlots = this.buildGrid(this.invGrid, 'inv', 36, true);
    this.chestSlots = this.buildGrid(this.chestGrid, 'chest', CHEST_SIZE, false);
    this.chestInvSlots = this.buildGrid(this.chestInvGrid, 'inv', 36, true);

    this.container.addEventListener('mousemove', (e) => {
      const r = this.container.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left; this.mouse.y = e.clientY - r.top;
      this.positionFloating();
    });
    this.container.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.dragFrom && this.held && e.target === this.canvas) { this.throwHeld(); }
      if (e.button === 0) this.dragFrom = null;
    });
    this.container.addEventListener('contextmenu', (e) => e.preventDefault());
    Object.values(this.panels).forEach((p) => p.addEventListener('mousedown', (e) => e.stopPropagation()));
    $('btn-confirm-yes').addEventListener('click', () => { const cb = this.confirmCb; this.closeConfirm(); if (cb) cb(); });
    $('btn-confirm-no').addEventListener('click', () => this.closeConfirm());
    this.renderAchievements();
  }

  /* ---------- Espacios de inventario ---------- */
  makeSlotEl(key) {
    const el = document.createElement('div');
    el.className = 'slot';
    el.innerHTML = (key ? `<span class="key">${key}</span>` : '') + '<img alt="" class="hidden"><span class="count"></span>';
    el._img = el.querySelector('img'); el._count = el.querySelector('.count'); el._key = '';
    return el;
  }
  buildGrid(parent, name, n, hotbarFirst) {
    const els = [];
    for (let i = 0; i < n; i++) {
      if (hotbarFirst && i === 9) { const d = document.createElement('div'); d.className = 'divider'; parent.appendChild(d); }
      const el = this.makeSlotEl(hotbarFirst && i < 9 ? i + 1 : null);
      el.addEventListener('mousedown', (e) => this.slotDown(e, name, i));
      el.addEventListener('mouseup', (e) => this.slotUp(e, name, i));
      this.bindTooltip(el, name, i);
      parent.appendChild(el);
      els.push(el);
    }
    return els;
  }
  bindTooltip(el, name, i) {
    el.addEventListener('mouseenter', () => { this.hoverSlot = { name, i }; this.updateTooltip(); });
    el.addEventListener('mouseleave', () => { this.hoverSlot = null; this.updateTooltip(); });
  }
  renderSlot(el, s, selected = false) {
    const key = s ? s.id + ':' + s.count : '';
    if (el._key !== key) {
      el._key = key;
      if (s) {
        el._img.src = ITEMS[s.id].iconURL; el._img.classList.remove('hidden');
        el._count.textContent = s.count > 1 ? s.count : '';
      } else { el._img.classList.add('hidden'); el._count.textContent = ''; }
    }
    el.classList.toggle('selected', selected);
  }
  getArr(name) {
    if (name === 'inv') return this.game.inventory.slots;
    if (name === 'chest' && this.chestKey !== null) return this.game.world.chests.get(this.chestKey) || null;
    return null;
  }
  slotDown(e, name, i) {
    e.preventDefault(); e.stopPropagation();
    const arr = this.getArr(name);
    if (!arr) return;
    this.game.audio.init();
    if (e.button === 0) {
      if (e.shiftKey && this.openPanel === 'chest' && !this.held) { this.quickMove(name, i); return; }
      if (!this.held) {
        if (arr[i]) { this.held = arr[i]; arr[i] = null; this.dragFrom = { name, i }; }
      } else { this.placeHeld(arr, i); this.dragFrom = null; }
    } else if (e.button === 2) {
      const s = arr[i];
      if (!this.held && s) {
        const half = Math.ceil(s.count / 2);
        this.held = { id: s.id, count: half }; s.count -= half;
        if (s.count <= 0) arr[i] = null;
      } else if (this.held) {
        const h = this.held;
        if (!s) { arr[i] = { id: h.id, count: 1 }; h.count--; }
        else if (s.id === h.id && s.count < ITEMS[s.id].maxStack) { s.count++; h.count--; }
        if (h.count <= 0) this.held = null;
      }
    }
    this.game.audio.play('ui');
    this.game.inventory.changed();
  }
  slotUp(e, name, i) {
    if (e.button !== 0 || !this.dragFrom || !this.held) { this.dragFrom = null; return; }
    e.stopPropagation();
    if (this.dragFrom.name === name && this.dragFrom.i === i) { this.dragFrom = null; return; }
    const arr = this.getArr(name);
    if (arr) this.placeHeld(arr, i);
    this.dragFrom = null;
    this.game.inventory.changed();
  }
  placeHeld(arr, i) {
    const s = arr[i], h = this.held;
    if (!h) return;
    if (!s) { arr[i] = h; this.held = null; }
    else if (s.id === h.id) {
      const n = Math.min(ITEMS[h.id].maxStack - s.count, h.count);
      s.count += n; h.count -= n;
      if (h.count <= 0) this.held = null;
    } else { arr[i] = h; this.held = s; }
  }
  quickMove(name, i) {
    const from = this.getArr(name);
    const to = name === 'inv' ? this.getArr('chest') : this.game.inventory.slots;
    if (!from || !to || !from[i]) return;
    const s = from[i];
    const max = ITEMS[s.id].maxStack;
    for (const t of to) { if (s.count <= 0) break; if (t && t.id === s.id && t.count < max) { const n = Math.min(max - t.count, s.count); t.count += n; s.count -= n; } }
    for (let k = 0; k < to.length && s.count > 0; k++) if (!to[k]) { to[k] = { id: s.id, count: s.count }; s.count = 0; }
    if (s.count <= 0) from[i] = null;
    this.game.audio.play('ui');
    this.game.inventory.changed();
  }
  returnHeld() {
    if (!this.held) return;
    const left = this.game.inventory.add(this.held.id, this.held.count);
    if (left > 0) this.game.dropItem(this.held.id, left, this.game.player.cx, this.game.player.y);
    this.held = null; this.dragFrom = null;
    this.refresh();
  }
  throwHeld() {
    if (!this.held) return;
    const p = this.game.player;
    const d = this.game.dropItem(this.held.id, this.held.count, p.cx + p.facing * 10, p.y + 6);
    if (d) { d.vx = p.facing * 160; d.vy = -120; d.pickupDelay = 1.5; }
    this.held = null; this.dragFrom = null;
    this.game.inventory.changed();
  }

  /* ---------- Paneles ---------- */
  togglePanel(name) {
    if (this.openPanel === name) { this.closePanels(); return; }
    this.closePanels(false);
    this.openPanel = name;
    this.panels[name].classList.remove('hidden');
    if (name === 'crafting') this.renderCrafting();
    if (name === 'achievements') this.renderAchievements();
    this.game.audio.play('ui');
    this.refresh();
  }
  openChest(key) {
    this.closePanels(false);
    this.chestKey = key;
    this.openPanel = 'chest';
    this.panels.chest.classList.remove('hidden');
    this.refresh();
  }
  closePanels(returnHeld = true) {
    Object.values(this.panels).forEach((p) => p.classList.add('hidden'));
    this.openPanel = null; this.chestKey = null;
    this.hoverSlot = null; this.updateTooltip();
    if (returnHeld) this.returnHeld();
  }
  anyOverlay() {
    return ['screen-start', 'screen-pause', 'screen-death', 'screen-confirm'].some((id) => !this.$(id).classList.contains('hidden'));
  }
  show(id) { this.$(id).classList.remove('hidden'); }
  hide(id) { this.$(id).classList.add('hidden'); }
  confirm(title, text, cb) {
    this.$('confirm-title').textContent = title;
    this.$('confirm-text').textContent = text;
    this.confirmCb = cb;
    this.show('screen-confirm');
  }
  closeConfirm() { this.confirmCb = null; this.hide('screen-confirm'); }

  /* ---------- Renderizado ---------- */
  refresh() {
    const inv = this.game.inventory;
    for (let i = 0; i < 9; i++) this.renderSlot(this.hotbarSlots[i], inv.slots[i], i === inv.selected);
    if (this.openPanel === 'inventory') for (let i = 0; i < 36; i++) this.renderSlot(this.invSlots[i], inv.slots[i], i === inv.selected);
    if (this.openPanel === 'chest') {
      const arr = this.getArr('chest');
      if (!arr) { this.closePanels(); return; }
      for (let i = 0; i < CHEST_SIZE; i++) this.renderSlot(this.chestSlots[i], arr[i]);
      for (let i = 0; i < 36; i++) this.renderSlot(this.chestInvSlots[i], inv.slots[i], i === inv.selected);
    }
    if (this.openPanel === 'crafting') this.renderCrafting();
    // Objeto en el cursor
    if (this.held) {
      this.heldEl.classList.remove('hidden');
      const key = this.held.id + ':' + this.held.count;
      if (this.heldEl._key !== key) {
        this.heldEl._key = key;
        this.heldEl.innerHTML = `<img src="${ITEMS[this.held.id].iconURL}" alt=""><span class="count">${this.held.count > 1 ? this.held.count : ''}</span>`;
      }
    } else { this.heldEl.classList.add('hidden'); this.heldEl._key = ''; }
    // Nombre del objeto seleccionado
    const s = inv.selectedStack();
    const id = s ? s.id : null;
    if (id !== this.lastSelectedId) {
      this.lastSelectedId = id;
      const el = this.$('selected-name');
      el.textContent = id ? ITEMS[id].name : '';
      el.style.opacity = '1';
      this.selectedNameTimer = 2.5;
    }
    this.updateTooltip();
  }
  positionFloating() {
    this.heldEl.style.left = (this.mouse.x - 18) + 'px';
    this.heldEl.style.top = (this.mouse.y - 18) + 'px';
    if (!this.tooltip.classList.contains('hidden')) {
      const cw = this.container.clientWidth;
      const tw = this.tooltip.offsetWidth;
      let x = this.mouse.x + 16;
      if (x + tw > cw - 6) x = this.mouse.x - tw - 12;
      this.tooltip.style.left = x + 'px';
      this.tooltip.style.top = (this.mouse.y + 14) + 'px';
    }
  }
  updateTooltip() {
    const hs = this.hoverSlot;
    const arr = hs ? this.getArr(hs.name) : null;
    const s = arr ? arr[hs.i] : null;
    if (!s || this.held) { this.tooltip.classList.add('hidden'); return; }
    const it = ITEMS[s.id];
    let stats = '';
    if (it.kind === 'sword' || it.kind === 'bow') stats += `<div class="tt-stat">Daño: ${it.damage} · Velocidad: ${(1 / it.useTime).toFixed(1)} golpes/s</div>`;
    if (it.kind === 'tool') stats += `<div class="tt-stat">Potencia de ${it.toolType === 'pick' ? 'pico' : 'hacha'}: ${Math.round(it.toolPower * 50)}% · Daño: ${it.damage}</div>`;
    if (it.heal) stats += `<div class="tt-stat">Cura ${it.heal} de vida</div>`;
    if (it.isPlaceable) stats += '<div class="tt-stat">Se puede colocar (clic derecho)</div>';
    this.tooltip.innerHTML = `<div class="tt-name">${it.name}${s.count > 1 ? ' ×' + s.count : ''}</div><div class="tt-type">${it.category}</div><div class="tt-desc">${it.desc}</div>${stats}`;
    this.tooltip.classList.remove('hidden');
    this.positionFloating();
  }
  renderCrafting() {
    const game = this.game, cr = game.crafting;
    const near = cr.nearBench();
    this.$('crafting-station').textContent = near
      ? '✔ Estás junto a una mesa de fabricación: todas las recetas disponibles.'
      : '✖ Sin mesa de fabricación cerca: las recetas marcadas con ⚒ están bloqueadas.';
    const sig = near + '|' + RECIPES.map((r) => r.ingredients.map(([id]) => game.inventory.count(id)).join(',')).join(';');
    if (this.craftList._sig === sig) return;
    this.craftList._sig = sig;
    const sorted = RECIPES.map((r, i) => ({ r, i, st: cr.status(r) })).sort((a, b) => (a.st === 'ok' ? 0 : 1) - (b.st === 'ok' ? 0 : 1) || a.i - b.i);
    this.craftList.innerHTML = '';
    for (const { r, st } of sorted) {
      const it = ITEMS[r.result];
      const row = document.createElement('div');
      row.className = 'recipe' + (st === 'ok' ? '' : ' locked');
      const mats = r.ingredients.map(([id, n]) => {
        const have = game.inventory.count(id);
        return `<span class="mat ${have >= n ? 'ok' : 'missing'}"><img src="${ITEMS[id].iconURL}" alt="">${ITEMS[id].name}: ${Math.min(have, 999)}/${n}</span>`;
      }).join('');
      const lockText = st === 'bench' ? ' ⚒ Necesita mesa' : '';
      row.innerHTML = `<div class="slot"><img src="${it.iconURL}" alt="">${r.count > 1 ? `<span class="count">${r.count}</span>` : ''}</div>
        <div><div class="recipe-name">${it.name}${r.count > 1 ? ' ×' + r.count : ''}<span class="recipe-desc">${lockText}</span></div>
        <div class="recipe-desc">${it.desc}</div><div class="recipe-mats">${mats}</div></div>`;
      const btn = document.createElement('button');
      btn.className = 'px-btn px-btn-primary'; btn.type = 'button';
      btn.textContent = st === 'ok' ? 'Fabricar' : (st === 'bench' ? 'Bloqueada' : 'Faltan materiales');
      btn.disabled = st !== 'ok';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        game.audio.init();
        if (!cr.craft(r)) { game.audio.play('error'); }
        this.craftList._sig = '';
        this.renderCrafting();
      });
      row.appendChild(btn);
      this.craftList.appendChild(row);
    }
  }
  achievementHTML(def) {
    const am = this.game.achievements;
    const un = am.unlocked.has(def.id);
    const prog = un ? 1 : am.progress(def);
    const cur = Math.min(def.goal, this.game.stats[def.stat] || 0);
    return `<div class="achievement ${un ? 'unlocked' : 'locked'}"><img src="${iconURL(def.icon)}" alt="">
      <div><div class="ach-name">${un ? '★ ' : '· '}${def.name}</div><div class="ach-desc">${def.desc}${!un && def.goal > 1 ? ` (${cur}/${def.goal})` : ''}</div>
      <div class="ach-progress"><div style="width:${Math.round(prog * 100)}%"></div></div></div></div>`;
  }
  renderAchievements() {
    const html = ACHIEVEMENTS.map((d) => this.achievementHTML(d)).join('');
    const sig = html;
    if (this._achSig === sig) return;
    this._achSig = sig;
    this.$('achievements-ingame').innerHTML = html;
    this.$('achievements-page').innerHTML = html;
    this.$('achievements-count').textContent = `${this.game.achievements.unlocked.size} / ${ACHIEVEMENTS.length}`;
  }
  toast(def) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<img src="${iconURL(def.icon)}" alt=""><div><div class="toast-small">¡Logro desbloqueado!</div><div class="toast-name">${def.name}</div><div class="toast-desc">${def.desc}</div></div>`;
    this.toastsEl.appendChild(el);
    setTimeout(() => el.remove(), 5200);
  }
  message(text, time = 2.2) {
    this.msgEl.textContent = text;
    this.msgEl.classList.add('show');
    clearTimeout(this._msgT);
    this._msgT = setTimeout(() => this.msgEl.classList.remove('show'), time * 1000);
  }

  /* ---------- HUD ---------- */
  updateHUD(dt) {
    const g = this.game, p = g.player;
    const pct = clamp(p.hp / p.maxHp, 0, 1);
    const fill = this.$('health-fill');
    fill.style.width = (pct * 100) + '%';
    fill.classList.toggle('low', pct < 0.3);
    this.$('health-text').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    const day = g.isNight() ? 'Noche' : 'Día';
    const t = g.time;
    let phase;
    if (t < 0.08) phase = 'Amanecer'; else if (t < 0.2) phase = 'Mañana'; else if (t < 0.32) phase = 'Mediodía';
    else if (t < 0.45) phase = 'Tarde'; else if (t < 0.55) phase = 'Anochecer'; else if (t < 0.92) phase = 'Noche cerrada'; else phase = 'Madrugada';
    this.$('daynight-text').textContent = `${day} ${g.stats.cycles + 1} · ${phase}`;
    const dn = this.$('ico-daynight');
    const want = g.isNight() ? 'moon' : 'sun';
    if (dn._icon !== want) { dn._icon = want; const c = dn.getContext('2d'); c.clearRect(0, 0, 16, 16); c.drawImage(SPECIAL_ICONS[want], 0, 0); }
    this.$('coins-text').textContent = g.inventory.count('coin');
    this.$('kills-text').textContent = g.stats.kills;
    if (this.selectedNameTimer > 0) {
      this.selectedNameTimer -= dt;
      if (this.selectedNameTimer <= 0) this.$('selected-name').style.opacity = '0';
    }
    const boss = g.enemies.find((e) => e.type === 'boss' && !e.removed);
    const bb = this.$('boss-bar');
    if (boss) { bb.classList.remove('hidden'); this.$('boss-fill').style.width = (clamp(boss.hp / boss.maxHp, 0, 1) * 100) + '%'; }
    else bb.classList.add('hidden');
  }
}

/* =====================================================================
   FONDOS: montañas, bosques y nubes con desplazamiento parallax
   ===================================================================== */
function buildBackgrounds() {
  const rnd = mulberry32(4242);
  const layer = (w, h, seed, base, ridge, amp, freq, rough, trees) => {
    const g = new PixelGrid(w, h);
    for (let x = 0; x < w; x++) {
      // ruido periódico para que la capa se repita sin cortes
      const a = (x / w) * Math.PI * 2;
      const n = (Math.sin(a * freq + seed) * 0.5 + Math.sin(a * freq * 2.3 + seed * 2) * 0.3 + Math.sin(a * freq * 5.1 + seed * 3) * 0.2 * rough);
      const top = Math.round(h * 0.45 - n * amp);
      for (let y = Math.max(0, top); y < h; y++) {
        let c = base;
        if (y === top || y === top + 1) c = ridge;
        else if (y < top + 6 && (x + y) % 4 === 0) c = ridge;
        else if (((x * 7 + y * 3) % 11) === 0) c = shade(base, 0.92);
        g.set(x, y, c);
      }
      if (amp > 40 && top < h * 0.18) for (let y = top; y < top + 4; y++) g.set(x, y, '#dfe8f2');
    }
    if (trees) {
      for (let x = 0; x < w; x += 5 + Math.floor(rnd() * 6)) {
        let top = 0; while (top < h && !g.get(x, top)) top++;
        const th = 8 + Math.floor(rnd() * 10);
        for (let k = 0; k < th; k++) {
          const half = Math.floor((k / th) * 4) + 1;
          for (let dx = -half; dx <= half; dx++) g.set(x + dx, top - th + k + 2, k % 3 === 0 ? ridge : base);
        }
      }
    }
    return g.toCanvas();
  };
  return [
    { img: layer(640, 170, 1.3, '#7895bd', '#9bb4d6', 55, 3, 1, false), factor: 0.12, off: 10, base: '#7895bd' },
    { img: layer(560, 150, 2.7, '#55788f', '#6d92a8', 32, 4, 1.4, false), factor: 0.25, off: 30, base: '#55788f' },
    { img: layer(480, 110, 4.1, '#2f5a43', '#3d7055', 14, 6, 1.2, true), factor: 0.42, off: 46, base: '#2f5a43' },
  ];
}
function buildClouds() {
  const rnd = mulberry32(99);
  const imgs = [];
  for (let k = 0; k < 4; k++) {
    const w = 40 + Math.floor(rnd() * 30), h = 16;
    const g = new PixelGrid(w, h);
    const blobs = 4 + Math.floor(rnd() * 3);
    for (let b = 0; b < blobs; b++) {
      const cx = 8 + rnd() * (w - 16), cy = 8 + rnd() * 3, r = 4 + rnd() * 4;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = x - cx, dy = (y - cy) * 1.3;
        if (dx * dx + dy * dy <= r * r) g.set(x, y, y > cy + 2 ? '#d6e2ef' : '#ffffff');
      }
    }
    imgs.push(g.toCanvas());
  }
  const clouds = [];
  for (let i = 0; i < 9; i++) clouds.push({ x: rnd() * 1400, y: 8 + rnd() * 90, v: 4 + rnd() * 8, img: imgs[i % imgs.length] });
  return clouds;
}

/* =====================================================================
   JUEGO PRINCIPAL (Game)
   ===================================================================== */
class Game {
  constructor() {
    this.container = document.getElementById('game-container');
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.buf = makeCanvas(320, 200); this.bctx = this.buf.getContext('2d');
    this.bgLayer = makeCanvas(320, 200); this.bgctx = this.bgLayer.getContext('2d');
    this.worldLayer = makeCanvas(320, 200); this.wctx = this.worldLayer.getContext('2d');
    this.lightCanvas = makeCanvas(1, 1); this.lctx = this.lightCanvas.getContext('2d');
    this.zoom = 2;

    this.input = new Input();
    this.audio = new AudioManager();
    this.inventory = new Inventory();
    this.player = new Player();
    this.camera = new Camera();
    this.crafting = new Crafting(this);
    this.stats = freshStats();
    this.achievements = new AchievementManager(this);
    this.saveManager = new SaveManager(this);
    this.ui = new UI(this);
    this.inventory.onChange = () => this.ui.refresh();

    this.world = null;
    this.enemies = []; this.projectiles = []; this.drops = []; this.particles = []; this.texts = [];
    this.state = 'menu'; this.paused = false;
    this.time = 0.06; this.nightWatched = false; this.diedThisNight = false; this.bossDefeated = false;
    this.mouse = { sx: 0, sy: 0, wx: 0, wy: 0, left: false, right: false, inside: false };
    this.rightPressed = false; this.leftPressed = false;
    this.mining = null; this.targetTile = null;
    this.spawnTimer = 3; this.rightCooldown = 0; this.saveTimer = 0; this.achTimer = 0; this.hudTimer = 0; this.slowTimer = 0;
    this.deathTimer = 0; this.msgCooldown = 0; this.menuCam = 0;

    this.layers = buildBackgrounds();
    this.clouds = buildClouds();
    this.stars = [];
    const srnd = mulberry32(7);
    for (let i = 0; i < 90; i++) this.stars.push({ x: srnd(), y: srnd() * 0.65, p: srnd() * 6, b: srnd() < 0.2 });

    try {
      const s = JSON.parse(localStorage.getItem(CONFIG.SETTINGS_KEY) || '{}');
      if (s.sound === false) this.audio.enabled = false;
    } catch (e) { /* ignorar */ }

    this.drawDecorations();
    this.bindEvents();
    this.resize();
    this.updateSoundButton();
    this.showStartScreen();
    this.ui.refresh();
    this.lastTs = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  /* ------------------------- Pantallas y partida ------------------------- */
  showStartScreen() {
    const ui = this.ui;
    const data = this.saveManager.load();
    this.container.classList.add('menu');
    ui.show('screen-start');
    ui.$('btn-continue').classList.toggle('hidden', !data);
    ui.$('btn-delete-start').classList.toggle('hidden', !data && this.achievements.unlocked.size === 0);
    ui.$('save-info').textContent = data
      ? 'Partida guardada: ' + new Date(data.savedAt).toLocaleString('es-ES') + ' · Día ' + ((data.stats && data.stats.cycles || 0) + 1)
      : 'No hay ninguna partida guardada.';
  }
  resetRuntime() {
    this.enemies = []; this.projectiles = []; this.drops = []; this.particles = []; this.texts = [];
    this.mining = null; this.paused = false; this.deathTimer = 0;
    this.player = new Player();
    this.ui.closePanels(false);
    this.ui.held = null;
    ['screen-start', 'screen-pause', 'screen-death', 'screen-confirm'].forEach((id) => this.ui.hide(id));
    this.container.classList.remove('menu');
    this.input.clear();
    this.mouse.left = this.mouse.right = false;
  }
  placePlayerAtSpawn() {
    const w = this.world;
    const top = w.topSolid(w.spawnX);
    w.spawnY = top;
    this.player.spawnAt(w);
    this.camera.follow(this.player, w, 0, true);
  }
  newGame() {
    this.resetRuntime();
    this.world = new World((Math.random() * 0xffffffff) >>> 0);
    this.inventory.load([]);
    this.inventory.selected = 0;
    this.inventory.add('wood_sword', 1);
    this.inventory.add('wood_pick', 1);
    this.inventory.add('wood_axe', 1);
    this.stats = freshStats();
    this.stats.gamesStarted = 1;
    this.time = 0.06; this.nightWatched = false; this.diedThisNight = false; this.bossDefeated = false;
    this.placePlayerAtSpawn();
    this.state = 'playing';
    this.saveManager.save();
    this.achievements.check();
    this.ui.renderAchievements();
    this.ui.message('Bienvenido a Pixel Wilds. Tala árboles, excava y sobrevive a la noche.', 4);
    this.container.focus();
  }
  continueGame() {
    const d = this.saveManager.load();
    if (!d) { this.newGame(); return; }
    this.resetRuntime();
    try {
      this.world = new World(d.seed);
      this.world.applyDiffs(d.diffs || []);
      this.world.chests = new Map();
      for (const [i, slots] of d.chests || []) {
        if (this.world.tiles[i] !== B.CHEST) continue;
        const arr = new Array(CHEST_SIZE).fill(null);
        slots.forEach((s, k) => { if (s && ITEMS[s[0]] && k < CHEST_SIZE) arr[k] = { id: s[0], count: s[1] }; });
        this.world.chests.set(i, arr);
      }
      this.world.tiles.forEach((t, i) => { if (t === B.CHEST && !this.world.chests.has(i)) this.world.chests.set(i, new Array(CHEST_SIZE).fill(null)); });
      this.inventory.load(d.inventory);
      this.inventory.selected = clamp(d.selected | 0, 0, 8);
      this.stats = Object.assign(freshStats(), d.stats || {});
      this.time = typeof d.time === 'number' ? d.time % 1 : 0.06;
      this.nightWatched = !!d.nightWatched; this.diedThisNight = !!d.diedThisNight; this.bossDefeated = !!d.bossDefeated;
      (d.achievements || []).forEach((id) => this.achievements.unlocked.add(id));
      this.player.x = d.player.x; this.player.y = d.player.y;
      this.player.hp = clamp(d.player.hp, 1, this.player.maxHp);
      if (this.player.overlaps(this.world)) this.placePlayerAtSpawn();
      this.camera.follow(this.player, this.world, 0, true);
      this.state = 'playing';
      this.ui.renderAchievements();
      this.ui.message('Partida cargada. ¡Bienvenido de nuevo!');
      this.container.focus();
    } catch (e) {
      console.error(e);
      this.ui.message('La partida guardada está dañada. Se iniciará una nueva.');
      this.newGame();
    }
  }
  deleteProgress() {
    this.saveManager.clear();
    this.achievements.reset();
    this.stats = freshStats();
    this.resetRuntime();
    this.world = null;
    this.state = 'menu';
    this.inventory.load([]);
    this.ui.renderAchievements();
    this.showStartScreen();
    this.ui.message('Progreso eliminado.');
  }
  setPaused(v) {
    if (this.state !== 'playing' || this.player.dead) return;
    this.paused = v;
    this.ui.$('btn-pause').textContent = v ? '▶ Continuar' : '❚❚ Pausa';
    this.ui.$('btn-pause').classList.toggle('active', v);
    if (v) { this.ui.show('screen-pause'); this.input.clear(); this.mouse.left = this.mouse.right = false; this.saveManager.save(); }
    else this.ui.hide('screen-pause');
  }
  onPlayerDeath(cause) {
    const p = this.player;
    p.dead = true; p.hp = 0;
    this.stats.deaths++;
    if (this.isNight()) this.diedThisNight = true;
    this.audio.play('death');
    for (let i = 0; i < 30; i++) this.particles.push(new Particle(p.cx, p.cy, randRange(-180, 180), randRange(-260, -40), pick(['#d8322c', '#f1c27d', '#2e9a8b', '#3b4a7a']), randRange(0.6, 1.3), 2));
    this.deathTimer = 1.1;
    this.mining = null;
    this.ui.closePanels();
    this.ui.$('death-cause').textContent = cause;
  }
  respawn() {
    const p = this.player;
    p.dead = false; p.hp = p.maxHp; p.invuln = 2.5; p.vx = p.vy = 0;
    this.placePlayerAtSpawn();
    this.enemies = this.enemies.filter((e) => e.type !== 'boss' && Math.hypot(e.cx - p.cx, e.cy - p.cy) > TILE * 20);
    this.ui.hide('screen-death');
    this.saveManager.save();
    this.container.focus();
  }

  /* ------------------------- Eventos ------------------------- */
  bindEvents() {
    const ui = this.ui, c = this.canvas;
    const btn = (id, fn) => ui.$(id).addEventListener('click', (e) => { e.currentTarget.blur(); this.audio.init(); fn(); });
    btn('btn-new', () => {
      if (this.saveManager.exists()) ui.confirm('Nueva partida', 'Ya tienes una partida guardada. Si empiezas otra, se perderá ese mundo (los logros se conservan).', () => this.newGame());
      else this.newGame();
    });
    btn('btn-continue', () => this.continueGame());
    btn('btn-delete-start', () => ui.confirm('Borrar progreso', 'Se eliminarán la partida guardada y todos los logros. Esta acción no se puede deshacer.', () => this.deleteProgress()));
    btn('btn-resume', () => this.setPaused(false));
    btn('btn-save', () => { if (this.saveManager.save()) ui.message('Partida guardada.'); });
    btn('btn-new-pause', () => ui.confirm('Nueva partida', 'Se generará un mundo nuevo y se perderá la partida actual (los logros se conservan).', () => this.newGame()));
    btn('btn-delete-pause', () => ui.confirm('Borrar progreso', 'Se eliminarán la partida guardada y todos los logros. Esta acción no se puede deshacer.', () => this.deleteProgress()));
    btn('btn-respawn', () => this.respawn());
    btn('btn-fullscreen', () => this.toggleFullscreen());
    btn('btn-pause', () => { if (this.state === 'playing') this.setPaused(!this.paused); });
    btn('btn-restart', () => {
      if (this.state !== 'playing') { this.newGame(); return; }
      const wasPaused = this.paused;
      if (!wasPaused) this.setPaused(true);
      ui.confirm('Reiniciar partida', '¿Seguro que quieres reiniciar? Se generará un mundo nuevo y se perderá el progreso de esta partida.', () => this.newGame());
    });
    btn('btn-sound', () => {
      this.audio.setEnabled(!this.audio.enabled);
      this.updateSoundButton();
      try { localStorage.setItem(CONFIG.SETTINGS_KEY, JSON.stringify({ sound: this.audio.enabled })); } catch (e) { /* ignorar */ }
      this.audio.play('ui');
    });

    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.input.down.delete(e.code));

    c.addEventListener('mousemove', (e) => this.updateMouse(e));
    c.addEventListener('mouseenter', () => { this.mouse.inside = true; });
    c.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    c.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.audio.init();
      this.container.focus();
      this.updateMouse(e);
      if (this.state !== 'playing' || this.paused || this.player.dead) return;
      if (ui.held) { ui.throwHeld(); return; }
      if (e.button === 0) { this.mouse.left = true; this.leftPressed = true; }
      if (e.button === 2) { this.mouse.right = true; this.rightPressed = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.state !== 'playing' || this.paused) return;
      const d = Math.sign(e.deltaY);
      if (d) { this.inventory.selected = (this.inventory.selected + d + 9) % 9; this.ui.refresh(); }
    }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('blur', () => this.autoPause());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.autoPause(); });
    window.addEventListener('beforeunload', () => { if (this.state === 'playing') this.saveManager.save(); });
    window.addEventListener('resize', () => this.resize());
    const fsChange = () => {
      setTimeout(() => this.resize(), 50);
      const fs = !!(document.fullscreenElement || document.webkitFullscreenElement);
      ui.$('btn-fullscreen').textContent = fs ? '⛶ Salir de pantalla completa' : '⛶ Pantalla completa';
      this.container.focus();
    };
    document.addEventListener('fullscreenchange', fsChange);
    document.addEventListener('webkitfullscreenchange', fsChange);
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(this.container);
  }
  autoPause() {
    this.input.clear();
    this.mouse.left = this.mouse.right = false;
    if (this.state === 'playing' && !this.paused && !this.player.dead) this.setPaused(true);
  }
  updateSoundButton() {
    const b = this.ui.$('btn-sound');
    b.textContent = this.audio.enabled ? '♪ Sonido: Sí' : '♪ Sonido: No';
    b.classList.toggle('active', !this.audio.enabled);
  }
  toggleFullscreen() {
    const doc = document, el = this.container;
    const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement;
    try {
      if (fsEl) (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
      else {
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (!req) { this.ui.message('Tu navegador no admite pantalla completa.'); return; }
        const r = req.call(el);
        if (r && r.catch) r.catch(() => this.ui.message('No se pudo activar la pantalla completa.'));
      }
    } catch (e) { this.ui.message('No se pudo cambiar la pantalla completa.'); }
  }
  onKeyDown(e) {
    const code = e.code;
    const ui = this.ui;
    if (code === 'Space' || code.startsWith('Arrow')) { if (document.activeElement && document.activeElement.tagName === 'BUTTON' && this.state !== 'playing') return; e.preventDefault(); }
    if (this.input.is('fullscreen', code)) { e.preventDefault(); if (!e.repeat) this.toggleFullscreen(); return; }
    this.audio.init();
    if (!ui.$('screen-confirm').classList.contains('hidden')) { if (code === 'Escape') ui.closeConfirm(); return; }
    if (this.state !== 'playing') return;
    if (this.paused) { if (!e.repeat && (this.input.is('pause', code) || code === 'Escape')) this.setPaused(false); return; }
    if (this.player.dead) return;
    this.input.down.add(code);
    if (e.repeat) return;
    if (this.input.is('pause', code)) { this.setPaused(true); return; }
    if (this.input.is('inventory', code)) ui.togglePanel('inventory');
    else if (this.input.is('crafting', code)) ui.togglePanel('crafting');
    else if (this.input.is('achievements', code)) ui.togglePanel('achievements');
    else if (this.input.is('chest', code)) this.toggleNearestChest();
    else if (this.input.is('close', code)) ui.closePanels();
    else if (/^(Digit|Numpad)[1-9]$/.test(code)) { this.inventory.selected = parseInt(code.slice(-1), 10) - 1; ui.refresh(); }
  }
  updateMouse(e) {
    const r = this.canvas.getBoundingClientRect();
    this.mouse.sx = (e.clientX - r.left) * (this.canvas.width / r.width);
    this.mouse.sy = (e.clientY - r.top) * (this.canvas.height / r.height);
    this.mouse.inside = true;
  }
  resize() {
    const r = this.container.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (w === this.canvas.width && h === this.canvas.height && this._sized) return;
    this._sized = true;
    this.canvas.width = w; this.canvas.height = h;
    this.zoom = Math.max(1, Math.round(h / CONFIG.VIEW_HEIGHT));
    const bw = Math.ceil(w / this.zoom), bh = Math.ceil(h / this.zoom);
    for (const cv of [this.buf, this.bgLayer, this.worldLayer]) { cv.width = bw; cv.height = bh; }
    for (const cx of [this.ctx, this.bctx, this.bgctx, this.wctx]) cx.imageSmoothingEnabled = false;
    this.camera.w = bw; this.camera.h = bh;
    if (this.world) this.camera.follow(this.player, this.world, 0, true);
  }

  /* ------------------------- Utilidades de juego ------------------------- */
  isNight() { return this.time >= 0.5; }
  sunHeight() { return Math.sin(this.time * Math.PI * 2); }
  ambient() { return lerp(0.26, 1, smoothstep(-0.18, 0.3, this.sunHeight())); }
  addText(x, y, text, color) { this.texts.push({ x: x + randRange(-4, 4), y, text, color, life: 0.9, vy: -45 }); }
  spawnParticles(x, y, color, n, speed = 120) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= CONFIG.MAX_PARTICLES) this.particles.shift();
      this.particles.push(new Particle(x, y, randRange(-speed, speed), randRange(-speed * 1.2, speed * 0.3), Math.random() < 0.3 ? shade(color, 0.75) : color, randRange(0.3, 0.7), Math.random() < 0.3 ? 2 : 1));
    }
  }
  dropItem(id, count, x, y) {
    if (!ITEMS[id] || count <= 0) return null;
    for (const d of this.drops) {
      if (!d.removed && d.id === id && d.age < 2 && Math.abs(d.cx - x) < 14 && Math.abs(d.cy - y) < 14) { d.count += count; return d; }
    }
    const d = new ItemDrop(id, count, x, y);
    if (d.overlaps(this.world)) d.y -= 4;
    this.drops.push(d);
    return d;
  }
  pickUp(d) {
    if (d.removed) return;
    const left = this.inventory.add(d.id, d.count);
    const got = d.count - left;
    if (got <= 0) return;
    if (d.id === 'wood') this.stats.woodCollected += got;
    if (d.id === 'gold') this.stats.goldFound += got;
    if (d.id === 'diamond') this.stats.diamondsFound += got;
    this.audio.play('pickup');
    this.spawnParticles(this.player.cx, this.player.cy, '#fff3a6', 3, 50);
    if (left > 0) d.count = left; else d.removed = true;
    this.achievements.check();
  }
  killEnemy(e) {
    if (e.removed) return;
    e.removed = true;
    this.stats.kills++;
    this.audio.play('kill');
    for (let i = 0; i < 14; i++) this.particles.push(new Particle(e.cx, e.cy, randRange(-160, 160), randRange(-220, -20), e.bloodColor(), randRange(0.4, 0.9), 2));
    for (const d of e.drops()) this.dropItem(d.id, d.count, e.cx, e.cy - 4);
    if (e.type === 'boss') {
      this.bossDefeated = true;
      this.stats.bossKills++;
      this.camera.shake = 12;
      this.ui.message('¡Has derrotado al Guardián de las profundidades!', 4);
    }
    this.achievements.check();
  }
  message(text) {
    if (this.msgCooldown > 0) return;
    this.msgCooldown = 1.2;
    this.ui.message(text);
  }

  /* ------------------------- Acciones del jugador ------------------------- */
  breakTime(id, item) {
    const b = BLOCKS[id];
    if (!isFinite(b.hardness)) return Infinity;
    if (b.minTier > 0 && (!item || item.toolType !== 'pick' || item.tier < b.minTier)) return Infinity;
    let speed = 1;
    if (item && item.toolType && item.toolType === b.tool) speed = item.toolPower;
    return b.hardness / speed;
  }
  breakBlock(tx, ty) {
    const w = this.world;
    const id = w.get(tx, ty);
    if (id === B.AIR) return;
    const b = BLOCKS[id];
    const px = tx * TILE + 8, py = ty * TILE + 8;
    if (id === B.CHEST) {
      const slots = w.chests.get(w.idx(tx, ty));
      if (slots) slots.forEach((s) => { if (s) this.dropItem(s.id, s.count, px, py); });
      if (this.ui.chestKey === w.idx(tx, ty)) this.ui.closePanels();
    }
    w.set(tx, ty, B.AIR);
    this.spawnParticles(px, py, b.color, 10, 110);
    this.audio.play('break');
    this.stats.blocksBroken++;
    if (id === B.STONE) this.stats.stoneMined++;
    if (b.drop) this.dropItem(b.drop, 1, px, py);
    if (id === B.LEAVES && Math.random() < 0.08) this.dropItem('apple', 1, px, py);
    if (id === B.TRUNK) this.fellTree(tx, ty);
    const above = w.get(tx, ty - 1);
    if (above === B.TALLGRASS || above === B.FLOWER) w.set(tx, ty - 1, B.AIR);
    if (above === B.TRUNK) this.fellTree(tx, ty);
    this.achievements.check();
  }
  // Al cortar un tronco cae el árbol entero
  fellTree(tx, ty) {
    const w = this.world;
    let y = ty - 1, top = ty;
    while (w.get(tx, y) === B.TRUNK) {
      w.set(tx, y, B.AIR);
      this.dropItem('wood', 1, tx * TILE + 8, y * TILE + 8);
      this.spawnParticles(tx * TILE + 8, y * TILE + 8, '#6e4626', 4, 90);
      top = y; y--;
    }
    for (let dy = -5; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) {
      const lx = tx + dx, ly = top + dy;
      if (w.get(lx, ly) !== B.LEAVES) continue;
      let supported = false;
      for (let sx = lx - 3; sx <= lx + 3 && !supported; sx++) {
        if (sx === tx) continue;
        for (let sy = ly - 1; sy <= ly + 4; sy++) if (w.get(sx, sy) === B.TRUNK) { supported = true; break; }
      }
      if (supported) continue;
      w.set(lx, ly, B.AIR);
      if (Math.random() < 0.1) this.dropItem('apple', 1, lx * TILE + 8, ly * TILE + 8);
      if (Math.random() < 0.5) this.spawnParticles(lx * TILE + 8, ly * TILE + 8, '#3e8e2f', 3, 70);
    }
  }
  tryPlace(tx, ty, item) {
    const w = this.world;
    if (!w.inBounds(tx, ty)) return false;
    const cur = w.get(tx, ty);
    if (cur !== B.AIR && !BLOCKS[cur].replaceable) return false;
    const nb = item.places, bd = BLOCKS[nb];
    const solidAt = (x, y) => BLOCKS[w.get(x, y)].solid;
    const filled = (x, y) => { const n = w.get(x, y); return n !== B.AIR && !BLOCKS[n].replaceable; };
    const wall = ty > w.surface[tx];
    if (nb === B.CHEST || nb === B.BENCH) { if (!solidAt(tx, ty + 1)) { this.message('Debe colocarse sobre un bloque sólido.'); return false; } }
    else if (nb === B.TORCH) { if (!(solidAt(tx, ty + 1) || solidAt(tx - 1, ty) || solidAt(tx + 1, ty) || wall)) return false; }
    else if (!(filled(tx + 1, ty) || filled(tx - 1, ty) || filled(tx, ty + 1) || filled(tx, ty - 1) || wall)) return false;
    if (bd.solid) {
      const box = { x: tx * TILE, y: ty * TILE, w: TILE, h: TILE };
      if (this.player.intersects(box)) return false;
      for (const e of this.enemies) if (e.intersects(box)) return false;
    }
    w.set(tx, ty, nb);
    this.inventory.consumeSelected(1);
    this.stats.blocksPlaced++;
    this.audio.play('place');
    this.spawnParticles(tx * TILE + 8, ty * TILE + 14, bd.color, 3, 40);
    this.achievements.check();
    return true;
  }
  tryInteract(tx, ty) {
    const w = this.world, id = w.get(tx, ty);
    if (id === B.CHEST) { this.openChestAt(tx, ty); return true; }
    if (id === B.BENCH) { if (this.ui.openPanel !== 'crafting') this.ui.togglePanel('crafting'); return true; }
    return false;
  }
  openChestAt(tx, ty) {
    const key = this.world.idx(tx, ty);
    if (!this.world.chests.has(key)) this.world.chests.set(key, new Array(CHEST_SIZE).fill(null));
    this.ui.openChest(key);
    this.stats.chestsOpened++;
    this.audio.play('chest');
    this.spawnParticles(tx * TILE + 8, ty * TILE + 4, '#f2d16b', 6, 60);
    this.achievements.check();
  }
  toggleNearestChest() {
    if (this.ui.openPanel === 'chest') { this.ui.closePanels(); return; }
    const p = this.player, w = this.world;
    const ptx = Math.floor(p.cx / TILE), pty = Math.floor(p.cy / TILE);
    let best = null, bd = Infinity;
    for (let y = pty - 4; y <= pty + 4; y++) for (let x = ptx - 4; x <= ptx + 4; x++) {
      if (w.get(x, y) !== B.CHEST) continue;
      const d = Math.hypot(x * TILE + 8 - p.cx, y * TILE + 8 - p.cy);
      if (d < bd) { bd = d; best = [x, y]; }
    }
    if (best && bd <= TILE * 4) this.openChestAt(best[0], best[1]);
    else this.message('No hay ningún cofre cerca.');
  }
  useConsumable(item) {
    const p = this.player;
    if (p.useCooldown > 0) return;
    if (p.hp >= p.maxHp) { this.message('Tu vida ya está completa.'); p.useCooldown = 0.4; return; }
    const heal = Math.min(item.heal, p.maxHp - p.hp);
    p.hp += heal;
    this.inventory.consumeSelected(1);
    this.addText(p.cx, p.y - 4, '+' + heal, '#6fe05b');
    this.audio.play('eat');
    p.useCooldown = item.useTime;
    p.startSwing(0.35, 'use');
    this.spawnParticles(p.cx, p.cy, '#6fe05b', 8, 60);
  }
  faceMouse() {
    const p = this.player;
    const d = Math.sign(this.mouse.wx - p.cx);
    if (d) p.facing = d;
  }
  shootArrow(item) {
    const p = this.player;
    if (p.useCooldown > 0) return;
    if (this.inventory.count('arrow') <= 0) { this.message('No tienes flechas. Fabrícalas con madera y piedra.'); p.useCooldown = 0.5; this.audio.play('error'); return; }
    this.inventory.remove('arrow', 1);
    this.faceMouse();
    const sx = p.cx, sy = p.y + 11;
    const dx = this.mouse.wx - sx, dy = this.mouse.wy - sy;
    const len = Math.hypot(dx, dy) || 1;
    const speed = 560;
    this.projectiles.push(new Projectile(sx, sy, (dx / len) * speed, (dy / len) * speed, { owner: 'player', kind: 'arrow', damage: item.damage + ITEMS.arrow.damage, gravity: 420 }));
    p.aimAngle = Math.atan2(dx * p.facing, dy) * 180 / Math.PI;
    p.useCooldown = item.useTime;
    p.startSwing(0.3, 'bow');
    this.audio.play('bow');
  }
  processSwingHits() {
    const p = this.player;
    const prog = p.swingProgress();
    if (prog < 0.12 || prog > 0.9) return;
    const item = this.inventory.selectedItem();
    const range = item ? (item.kind === 'sword' ? item.range : 18) : 14;
    const base = item && (item.kind === 'sword' || item.kind === 'tool') ? item.damage : 2;
    const kb = item ? item.knockback : 100;
    const hb = { x: p.facing > 0 ? p.cx - 4 : p.cx - range - 10 + 4, y: p.y - 12, w: range + 10, h: p.h + 18 };
    for (const e of this.enemies) {
      if (e.removed || p.swingHit.has(e)) continue;
      if (e.intersects(hb)) {
        p.swingHit.add(e);
        const dmg = Math.max(1, Math.round(base * randRange(0.88, 1.12)));
        e.takeHit(this, dmg, p.cx, kb);
      }
    }
  }
  handleActions(dt) {
    const p = this.player, m = this.mouse, w = this.world;
    const item = this.inventory.selectedItem();
    const tx = Math.floor(m.wx / TILE), ty = Math.floor(m.wy / TILE);
    const reach = CONFIG.REACH_TILES * TILE;
    const inReach = Math.hypot(tx * TILE + 8 - p.cx, ty * TILE + 8 - p.cy) <= reach;
    this.targetTile = m.inside && inReach && w.inBounds(tx, ty) ? { tx, ty } : null;
    if (this.rightCooldown > 0) this.rightCooldown -= dt;
    if (this.msgCooldown > 0) this.msgCooldown -= dt;

    // Clic derecho: interactuar o colocar
    if (m.right) {
      let interacted = false;
      if (this.rightPressed) {
        this.rightPressed = false;
        if (this.targetTile && this.tryInteract(tx, ty)) { interacted = true; this.rightCooldown = 0.35; }
      }
      if (!interacted && this.rightCooldown <= 0 && item) {
        if (item.isPlaceable && this.targetTile) { if (this.tryPlace(tx, ty, item)) { this.rightCooldown = 0.13; this.faceMouse(); } }
        else if (item.kind === 'food') this.useConsumable(item);
      }
    } else this.rightPressed = false;

    // Clic izquierdo: atacar, picar o usar
    if (m.left) {
      const kind = item ? item.kind : 'hand';
      if (kind === 'sword') {
        this.mining = null;
        if (p.swing <= 0) { this.faceMouse(); p.startSwing(item.useTime, 'swing'); this.audio.play('swing'); }
      } else if (kind === 'bow') {
        this.mining = null;
        this.shootArrow(item);
      } else if (kind === 'food') {
        this.mining = null;
        if (this.leftPressed) this.useConsumable(item);
      } else {
        if (p.swing <= 0) { this.faceMouse(); p.startSwing(item ? item.useTime : 0.3, 'swing'); }
        const id = this.targetTile ? w.get(tx, ty) : B.AIR;
        if (id !== B.AIR) {
          const t = this.breakTime(id, item);
          if (t === Infinity) {
            this.mining = null;
            const b = BLOCKS[id];
            if (!isFinite(b.hardness)) this.message('Este bloque es indestructible.');
            else this.message(b.minTier >= 3 ? 'Necesitas un pico de hierro.' : b.minTier === 2 ? 'Necesitas un pico de piedra o mejor.' : 'Necesitas un pico para romper ' + b.name.toLowerCase() + '.');
          } else {
            if (!this.mining || this.mining.tx !== tx || this.mining.ty !== ty) this.mining = { tx, ty, progress: 0, sound: 0 };
            this.mining.progress += dt / Math.max(0.05, t);
            this.mining.sound -= dt;
            if (this.mining.sound <= 0) {
              this.mining.sound = 0.24;
              this.audio.play('dig');
              this.spawnParticles(tx * TILE + 8, ty * TILE + 8, BLOCKS[id].color, 2, 70);
            }
            if (this.mining.progress >= 1) { this.breakBlock(tx, ty); this.mining = null; }
          }
        } else this.mining = null;
      }
    } else this.mining = null;
    this.leftPressed = false;

    if (p.swing > 0 && p.swingMode === 'swing') this.processSwingHits();
  }

  /* ------------------------- Enemigos ------------------------- */
  inArena(tx, ty, margin = 0) {
    const a = this.world.bossArena;
    return tx >= a.x0 - margin && tx <= a.x1 + margin && ty >= a.y0 - margin && ty <= a.y1 + 2 + margin;
  }
  makeEnemy(type, tx, ty) {
    let e;
    if (type === 'slime') e = new Slime(0, 0, false);
    else if (type === 'redslime') e = new Slime(0, 0, true);
    else if (type === 'bat') e = new Bat(0, 0);
    else e = new Walker(type, 0, 0);
    e.x = tx * TILE + (TILE - e.w) / 2;
    e.y = (ty + 1) * TILE - e.h - 0.01;
    if (e.overlaps(this.world)) return null;
    this.enemies.push(e);
    return e;
  }
  // ⇩ APARICIÓN DE ENEMIGOS: condiciones y probabilidades
  spawnEnemies(dt) {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = CONFIG.SPAWN_INTERVAL * randRange(0.6, 1.4);
    const w = this.world, p = this.player;
    if (p.dead) return;
    const ptx = Math.floor(p.cx / TILE), pty = Math.floor(p.cy / TILE);
    if (this.inArena(ptx, pty, 6)) return;
    const normal = this.enemies.filter((e) => e.type !== 'boss').length;
    const underground = pty > w.surface[clamp(ptx, 0, w.W - 1)] + 10;
    const air = (x, y) => !BLOCKS[w.get(x, y)].solid;
    if (underground) {
      if (normal >= CONFIG.MAX_ENEMIES_UNDERGROUND) return;
      for (let a = 0; a < 16; a++) {
        const x = ptx + randInt(-36, 36), y = pty + randInt(-18, 18);
        if (Math.hypot(x - ptx, y - pty) < CONFIG.SPAWN_MIN_DIST * 0.8) continue;
        if (!w.inBounds(x, y) || y <= w.surface[x] + 8 || this.inArena(x, y, 4)) continue;
        const deep = y > 58;
        const r = Math.random();
        const type = deep ? (r < 0.55 ? 'skeleton' : r < 0.85 ? 'bat' : 'redslime') : (r < 0.5 ? 'bat' : r < 0.8 ? 'slime' : 'redslime');
        if (type === 'bat') { if (!air(x, y) || !air(x + 1, y) || !air(x, y - 1)) continue; }
        else if (type === 'skeleton') { if (!air(x, y) || !air(x, y - 1) || !BLOCKS[w.get(x, y + 1)].solid) continue; }
        else if (!air(x, y) || !BLOCKS[w.get(x, y + 1)].solid) continue;
        if (this.makeEnemy(type, x, y)) break;
      }
    } else {
      const night = this.isNight();
      if (normal >= (night ? CONFIG.MAX_ENEMIES_NIGHT : CONFIG.MAX_ENEMIES_DAY)) return;
      const dir = Math.random() < 0.5 ? -1 : 1;
      const x = ptx + dir * randInt(CONFIG.SPAWN_MIN_DIST, CONFIG.SPAWN_MIN_DIST + 14);
      if (x < 2 || x >= w.W - 2) return;
      const top = w.topSolid(x);
      if (top >= w.H - 4 || Math.abs(top - pty) > 22) return;
      if (!air(x, top - 1) || !air(x, top - 2)) return;
      const r = Math.random();
      const type = night ? (r < 0.6 ? 'zombie' : r < 0.85 ? 'redslime' : 'slime') : (r < 0.9 ? 'slime' : 'redslime');
      this.makeEnemy(type, x, top - 1);
    }
  }
  checkBoss() {
    const a = this.world.bossArena, p = this.player;
    const ptx = Math.floor(p.cx / TILE), pty = Math.floor(p.cy / TILE);
    const boss = this.enemies.find((e) => e.type === 'boss' && !e.removed);
    if (!boss && !this.bossDefeated && !p.dead && this.inArena(ptx, pty)) {
      const bx = ptx < a.cx ? a.x1 - 3 : a.x0 + 1;
      const b = new Boss(0, 0);
      b.x = bx * TILE; b.y = (a.y1 + 1) * TILE - b.h - 0.01;
      if (b.overlaps(this.world)) b.y -= TILE * 2;
      this.enemies.push(b);
      this.camera.shake = 8;
      this.audio.play('roar');
      this.ui.message('¡El Guardián de las profundidades despierta!', 3);
    }
    if (boss && (p.dead || Math.abs(boss.cx - p.cx) > TILE * 60 || Math.abs(boss.cy - p.cy) > TILE * 40)) boss.removed = true;
  }

  /* ------------------------- Actualización ------------------------- */
  updateTime(dt) {
    const prev = this.time;
    this.time += dt / CONFIG.DAY_LENGTH;
    if (prev < 0.5 && this.time >= 0.5) {
      this.nightWatched = true; this.diedThisNight = this.player.dead;
      this.ui.message('Cae la noche… los muertos se levantan.', 3);
    }
    if (this.time >= 1) {
      this.time -= 1;
      this.stats.cycles++;
      if (this.nightWatched && !this.diedThisNight) { this.stats.nightsSurvived++; this.ui.message('¡Has sobrevivido a la noche! Amanece un nuevo día.', 3); }
      else this.ui.message('Amanece un nuevo día.', 3);
      this.nightWatched = false; this.diedThisNight = false;
      this.achievements.check();
    }
  }
  updateWorldMouse() {
    this.mouse.wx = this.mouse.sx / this.zoom + this.camera.x;
    this.mouse.wy = this.mouse.sy / this.zoom + this.camera.y;
  }
  update(dt) {
    const p = this.player, w = this.world;
    this.updateTime(dt);
    for (const c of this.clouds) c.x += c.v * dt;

    if (!p.dead) p.update(dt, this);
    this.updateWorldMouse();
    if (!p.dead) this.handleActions(dt);
    else { this.targetTile = null; this.mining = null; }

    // Enemigos
    for (const e of this.enemies) {
      if (e.removed) continue;
      e.update(dt, this);
      if (!p.dead && e.intersects(p)) p.hurt(this, e.damage, e.cx, 'Derrotado por: ' + e.name + '.');
      const far = Math.hypot(e.cx - p.cx, e.cy - p.cy) > CONFIG.DESPAWN_DIST * TILE;
      const dayZombie = e.type === 'zombie' && !this.isNight() && Math.hypot(e.cx - p.cx, e.cy - p.cy) > TILE * 30;
      if (e.type !== 'boss' && (far || dayZombie || e.y > w.H * TILE)) e.removed = true;
    }
    this.enemies = this.enemies.filter((e) => !e.removed);
    this.spawnEnemies(dt);
    this.checkBoss();

    for (const pr of this.projectiles) pr.update(dt, this);
    this.projectiles = this.projectiles.filter((pr) => !pr.removed);
    for (const d of this.drops) if (!d.removed) d.update(dt, this);
    this.drops = this.drops.filter((d) => !d.removed);
    this.particles = this.particles.filter((pt) => pt.update(dt));
    for (const t of this.texts) { t.y += t.vy * dt; t.vy *= 0.94; t.life -= dt; }
    this.texts = this.texts.filter((t) => t.life > 0);

    this.camera.follow(p, w, dt);

    // Descubrir cuevas profundas
    const pty = Math.floor(p.cy / TILE), ptx = Math.floor(p.cx / TILE);
    if (!p.dead && this.stats.deepCaves === 0 && pty >= 62 && pty > w.surface[clamp(ptx, 0, w.W - 1)] + 25) {
      this.stats.deepCaves = 1;
      this.ui.message('Has descubierto una cueva profunda…', 3);
      this.achievements.check();
    }

    // Cerrar el cofre si el jugador se aleja
    if (this.ui.openPanel === 'chest' && this.ui.chestKey !== null) {
      const k = this.ui.chestKey, cx = (k % w.W) * TILE + 8, cy = Math.floor(k / w.W) * TILE + 8;
      if (Math.hypot(cx - p.cx, cy - p.cy) > TILE * 6) this.ui.closePanels();
    }

    // Muerte
    if (p.dead && this.deathTimer > 0) {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) this.ui.show('screen-death');
    }

    // Temporizadores
    this.achTimer -= dt;
    if (this.achTimer <= 0) { this.achTimer = 0.5; this.achievements.check(); }
    this.slowTimer -= dt;
    if (this.slowTimer <= 0) {
      this.slowTimer = 0.6;
      if (this.ui.openPanel === 'crafting') this.ui.renderCrafting();
      this.ui.renderAchievements();
    }
    this.saveTimer += dt;
    if (this.saveTimer >= CONFIG.AUTOSAVE_INTERVAL && !p.dead) { this.saveTimer = 0; this.saveManager.save(); }
  }

  loop(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    try {
      const blocked = this.ui.anyOverlay();
      if (this.state === 'playing' && !this.paused && !blocked) this.update(dt);
      else if (this.state === 'playing' && this.player.dead && this.deathTimer > 0) this.update(dt);
      if (this.state === 'playing') { this.hudTimer -= dt; if (this.hudTimer <= 0) { this.hudTimer = 0.1; this.ui.updateHUD(0.1); } }
      this.render(dt);
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame((t) => this.loop(t));
  }

  /* ------------------------- Renderizado ------------------------- */
  drawSky(ctx, w, h, cx) {
    const sunH = this.sunHeight();
    const dayMix = smoothstep(-0.25, 0.35, sunH);
    const sunset = Math.max(0, 1 - Math.abs(sunH) / 0.32);
    let top = mixColor('#070a1c', '#3f86d6', dayMix);
    let bottom = mixColor('#1a2246', '#a6d8f5', dayMix);
    bottom = mixColor(bottom, '#f08a4b', sunset * 0.6);
    top = mixColor(top, '#5a3f7a', sunset * 0.3);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, top); g.addColorStop(1, bottom);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // Estrellas
    if (dayMix < 0.85) {
      const now = performance.now() / 1000;
      for (const s of this.stars) {
        const a = (1 - dayMix) * (0.55 + 0.45 * Math.sin(now * 2 + s.p));
        ctx.globalAlpha = clamp(a, 0, 1);
        ctx.fillStyle = s.b ? '#fff6d0' : '#dfe8ff';
        const sx = Math.floor(((s.x * w - cx * 0.02) % w + w) % w), sy = Math.floor(s.y * h);
        ctx.fillRect(sx, sy, 1, 1);
        if (s.b) { ctx.fillRect(sx - 1, sy, 3, 1); ctx.fillRect(sx, sy - 1, 1, 3); }
      }
      ctx.globalAlpha = 1;
    }
    // Sol o luna
    const t = this.time;
    const day = t < 0.5;
    const pp = day ? t / 0.5 : (t - 0.5) / 0.5;
    const bx = Math.round(lerp(-24, w + 24, pp));
    const by = Math.round(h * 0.62 - Math.sin(Math.PI * pp) * h * 0.5);
    if (day) {
      ctx.globalAlpha = 0.16; this.pixelDisc(ctx, bx, by, 17, '#fff3a6');
      ctx.globalAlpha = 0.3; this.pixelDisc(ctx, bx, by, 12.5, '#fff3a6'); ctx.globalAlpha = 1;
      this.pixelDisc(ctx, bx, by, 8.5, '#ffc22e');
      this.pixelDisc(ctx, bx, by, 7, '#ffd84d');
      this.pixelDisc(ctx, bx - 2, by - 2, 4, '#fff3a6');
    } else {
      ctx.globalAlpha = 0.12; this.pixelDisc(ctx, bx, by, 15, '#dfe8ff'); ctx.globalAlpha = 1;
      this.pixelDisc(ctx, bx, by, 7.5, '#e8ecf5');
      ctx.fillStyle = '#c0c6d6'; ctx.fillRect(bx - 4, by - 3, 3, 3); ctx.fillRect(bx + 2, by + 2, 2, 2); ctx.fillRect(bx - 1, by + 3, 2, 1);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(bx - 4, by - 6, 4, 1);
    }
    return { dayMix, sunset };
  }
  // Disco pixelado (sol, luna y halos)
  pixelDisc(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    for (let y = -Math.floor(r); y <= Math.floor(r); y++) {
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
      ctx.fillRect(cx - half, cy + y, half * 2 + 1, 1);
    }
  }
  drawParallax(ctx, w, h, cx, cy, horizonY, dayMix, sunset) {
    ctx.clearRect(0, 0, w, h);
    for (const c of this.clouds) {
      const span = w + 200;
      const x = Math.round((((c.x - cx * 0.08) % span) + span) % span - 100);
      ctx.drawImage(c.img, x, Math.round(c.y - (horizonY < h ? 0 : 0)));
    }
    for (const L of this.layers) {
      const lw = L.img.width, lh = L.img.height;
      const bottom = Math.round(lerp(h * 0.78, horizonY, L.factor) + L.off);
      const top = bottom - lh;
      if (top > h) continue;
      const ox = -Math.round(((cx * L.factor) % lw + lw) % lw);
      for (let x = ox; x < w; x += lw) ctx.drawImage(L.img, x, top);
      if (bottom < h) { ctx.fillStyle = L.base; ctx.fillRect(0, bottom, w, h - bottom); }
    }
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(8,12,32,${((1 - dayMix) * 0.72).toFixed(3)})`; ctx.fillRect(0, 0, w, h);
    if (sunset > 0.01) { ctx.fillStyle = `rgba(240,120,60,${(sunset * 0.18).toFixed(3)})`; ctx.fillRect(0, 0, w, h); }
    ctx.restore();
  }
  computeLight(cx, cy, bw, bh, amb) {
    const w = this.world, M = 10;
    const tx0 = Math.floor(cx / TILE) - M, ty0 = Math.floor(cy / TILE) - M;
    const lw = Math.ceil(bw / TILE) + 2 * M + 1, lh = Math.ceil(bh / TILE) + 2 * M + 1;
    const n = lw * lh;
    if (!this.lightSky || this.lightSky.length !== n) {
      this.lightSky = new Float32Array(n); this.lightTorch = new Float32Array(n); this.lightDecay = new Float32Array(n);
      this.lightCanvas.width = lw; this.lightCanvas.height = lh;
      this.lightImg = this.lctx.createImageData(lw, lh);
    }
    const S = this.lightSky, Tl = this.lightTorch, D = this.lightDecay;
    for (let j = 0; j < lh; j++) {
      const y = ty0 + j;
      for (let i = 0; i < lw; i++) {
        const x = tx0 + i, k = j * lw + i;
        const id = w.get(x, y);
        const inside = x >= 0 && x < w.W;
        S[k] = inside ? (y < w.heightMap[x] ? 1 : 0) : (y < 30 ? 1 : 0);
        Tl[k] = BLOCKS[id].light;
        D[k] = BLOCKS[id].opaque ? 0.2 : 0.068;
      }
    }
    // Luz del jugador (más intensa si sostiene una antorcha)
    const p = this.player;
    const it = this.inventory.selectedItem();
    const pi = Math.floor(p.cx / TILE) - tx0, pj = Math.floor((p.y + 10) / TILE) - ty0;
    if (!p.dead && pi >= 0 && pj >= 0 && pi < lw && pj < lh) {
      const k = pj * lw + pi;
      Tl[k] = Math.max(Tl[k], it && it.id === 'torch' ? 0.95 : 0.6);
    }
    for (const e of this.enemies) {
      if (e.type !== 'boss') continue;
      const bi = Math.floor(e.cx / TILE) - tx0, bj = Math.floor(e.cy / TILE) - ty0;
      if (bi >= 0 && bj >= 0 && bi < lw && bj < lh) Tl[bj * lw + bi] = Math.max(Tl[bj * lw + bi], 0.85);
    }
    const spread = (L) => {
      for (let pass = 0; pass < 2; pass++) {
        for (let y = 0; y < lh; y++) {
          const row = y * lw;
          for (let x = 1; x < lw; x++) { const k = row + x, v = L[k - 1] - D[k]; if (v > L[k]) L[k] = v; }
          for (let x = lw - 2; x >= 0; x--) { const k = row + x, v = L[k + 1] - D[k]; if (v > L[k]) L[k] = v; }
        }
        for (let x = 0; x < lw; x++) {
          for (let y = 1; y < lh; y++) { const k = y * lw + x, v = L[k - lw] - D[k]; if (v > L[k]) L[k] = v; }
          for (let y = lh - 2; y >= 0; y--) { const k = y * lw + x, v = L[k + lw] - D[k]; if (v > L[k]) L[k] = v; }
        }
      }
    };
    spread(S); spread(Tl);
    const data = this.lightImg.data;
    for (let k = 0; k < n; k++) {
      const l = Math.max(S[k] * amb, Tl[k]);
      const dark = clamp(1 - l, 0, 1);
      data[k * 4] = 4; data[k * 4 + 1] = 4; data[k * 4 + 2] = 12;
      data[k * 4 + 3] = Math.round(dark * 0.97 * 255);
    }
    this.lctx.putImageData(this.lightImg, 0, 0);
    return { tx0, ty0, lw, lh };
  }
  drawTiles(ctx, cx, cy, bw, bh) {
    const w = this.world, W = w.W;
    const x0 = Math.max(0, Math.floor(cx / TILE)), x1 = Math.min(W - 1, Math.floor((cx + bw) / TILE));
    const y0 = Math.max(0, Math.floor(cy / TILE)), y1 = Math.min(w.H - 1, Math.floor((cy + bh) / TILE));
    const tiles = w.tiles;
    const solid = (x, y) => BLOCKS[w.get(x, y)].solid;
    const now = performance.now();
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const id = tiles[ty * W + tx];
        const b = BLOCKS[id];
        const sx = tx * TILE - cx, sy = ty * TILE - cy;
        const hsh = hash2(tx, ty, 17);
        if (!b.opaque && ty > w.surface[tx]) {
          const set = ty > w.surface[tx] + 6 ? WALLS.stone : WALLS.dirt;
          ctx.drawImage(set[(hsh * set.length) | 0], sx, sy);
        }
        if (id === B.AIR) continue;
        const tex = b.textures;
        ctx.drawImage(tex[(hsh * tex.length) | 0], sx, sy);
        if (id === B.LEAVES) {
          // Redondea las esquinas exteriores de las copas de los árboles
          const lf = (x, y) => { const n = w.get(x, y); return n === B.LEAVES || n === B.TRUNK; };
          const u = lf(tx, ty - 1), d = lf(tx, ty + 1), l = lf(tx - 1, ty), r = lf(tx + 1, ty);
          if (!u && !l) { ctx.clearRect(sx, sy, 4, 1); ctx.clearRect(sx, sy + 1, 2, 1); ctx.clearRect(sx, sy + 2, 1, 2); }
          if (!u && !r) { ctx.clearRect(sx + 12, sy, 4, 1); ctx.clearRect(sx + 14, sy + 1, 2, 1); ctx.clearRect(sx + 15, sy + 2, 1, 2); }
          if (!d && !l) { ctx.clearRect(sx, sy + 15, 4, 1); ctx.clearRect(sx, sy + 14, 2, 1); ctx.clearRect(sx, sy + 12, 1, 2); }
          if (!d && !r) { ctx.clearRect(sx + 12, sy + 15, 4, 1); ctx.clearRect(sx + 14, sy + 14, 2, 1); ctx.clearRect(sx + 15, sy + 12, 1, 2); }
        }
        if (b.solid) {
          if (!solid(tx, ty - 1)) { ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(sx, sy, TILE, 1); }
          if (!solid(tx, ty + 1)) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(sx, sy + TILE - 1, TILE, 1); }
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          if (!solid(tx - 1, ty)) ctx.fillRect(sx, sy, 1, TILE);
          if (!solid(tx + 1, ty)) ctx.fillRect(sx + TILE - 1, sy, 1, TILE);
        } else if (id === B.TORCH) {
          const f = Math.sin(now / 90 + tx * 3) > 0;
          ctx.fillStyle = f ? '#fff3b0' : '#ff9a2a';
          ctx.fillRect(sx + 7 + (f ? 1 : 0), sy + 1, 1, 1);
        }
        // destello ocasional en minerales preciosos
        if ((id === B.DIAMOND || id === B.GOLD) && Math.sin(now / 400 + hsh * 50) > 0.97) {
          ctx.fillStyle = '#ffffff'; ctx.fillRect(sx + 4 + ((hsh * 8) | 0), sy + 4, 1, 1);
        }
      }
    }
  }
  render() {
    const ctx = this.ctx, bctx = this.bctx, wctx = this.wctx;
    const bw = this.buf.width, bh = this.buf.height;
    if (!this.world) {
      // Fondo animado del menú
      this.menuCam += 0.3;
      for (const c of this.clouds) c.x += 0.15;
      const sky = this.drawSky(bctx, bw, bh, this.menuCam);
      this.drawParallax(this.bgctx, bw, bh, this.menuCam, 0, bh * 0.82, sky.dayMix, sky.sunset);
      bctx.drawImage(this.bgLayer, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.buf, 0, 0, bw * this.zoom, bh * this.zoom);
      return;
    }
    const cam = this.camera;
    const cx = cam.ix, cy = cam.iy;
    const amb = this.ambient();

    // 1) Cielo
    const sky = this.drawSky(bctx, bw, bh, cx);
    // 2) Fondo parallax
    const horizonY = 34 * TILE - cy;
    this.drawParallax(this.bgctx, bw, bh, cx, cy, horizonY, sky.dayMix, sky.sunset);
    // 3) Mundo: bloques y entidades
    wctx.clearRect(0, 0, bw, bh);
    this.drawTiles(wctx, cx, cy, bw, bh);
    if (this.mining) {
      const st = Math.min(3, Math.floor(this.mining.progress * 4));
      wctx.drawImage(CRACKS[st], this.mining.tx * TILE - cx, this.mining.ty * TILE - cy);
    }
    for (const d of this.drops) d.draw(wctx, cx, cy);
    for (const e of this.enemies) e.draw(wctx, cx, cy, this);
    this.player.draw(wctx, cx, cy, this);
    for (const pr of this.projectiles) pr.draw(wctx, cx, cy);
    for (const pt of this.particles) pt.draw(wctx, cx, cy);
    // 4) Iluminación suave (solo afecta a los píxeles del mundo)
    const L = this.computeLight(cx, cy, bw, bh, amb);
    wctx.save();
    wctx.globalCompositeOperation = 'source-atop';
    wctx.imageSmoothingEnabled = true;
    wctx.drawImage(this.lightCanvas, L.tx0 * TILE - cx, L.ty0 * TILE - cy, L.lw * TILE, L.lh * TILE);
    wctx.restore();
    wctx.imageSmoothingEnabled = false;
    // 5) Composición
    bctx.drawImage(this.bgLayer, 0, 0);
    bctx.drawImage(this.worldLayer, 0, 0);
    // 6) Elementos sin iluminar: selección y barras de vida
    if (this.targetTile && !this.ui.held) {
      const sx = this.targetTile.tx * TILE - cx, sy = this.targetTile.ty * TILE - cy;
      bctx.fillStyle = 'rgba(255,255,255,0.55)';
      bctx.fillRect(sx, sy, TILE, 1); bctx.fillRect(sx, sy + TILE - 1, TILE, 1);
      bctx.fillRect(sx, sy + 1, 1, TILE - 2); bctx.fillRect(sx + TILE - 1, sy + 1, 1, TILE - 2);
    }
    for (const e of this.enemies) e.drawHpBar(bctx, cx, cy);
    // 7) Escalado al lienzo principal
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.buf, 0, 0, bw * this.zoom, bh * this.zoom);
    // 8) Números de daño flotantes
    if (this.texts.length) {
      const z = this.zoom;
      ctx.font = `bold ${Math.round(6.5 * z)}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = Math.max(2, z);
      ctx.strokeStyle = '#000';
      for (const t of this.texts) {
        ctx.globalAlpha = clamp(t.life / 0.5, 0, 1);
        const x = (t.x - cx) * z, y = (t.y - cy) * z;
        ctx.strokeText(t.text, x, y); ctx.fillStyle = t.color; ctx.fillText(t.text, x, y);
      }
      ctx.globalAlpha = 1;
    }
  }
  drawDecorations() {
    const logo = document.getElementById('logo-icon').getContext('2d');
    logo.drawImage(BLOCKS[B.GRASS].textures[0], 0, 0);
    const coins = document.getElementById('ico-coins').getContext('2d');
    coins.drawImage(ITEMS.coin.icon, 0, 0);
    const kills = document.getElementById('ico-kills').getContext('2d');
    kills.drawImage(SPECIAL_ICONS.skull, 0, 0);
    const t = document.getElementById('title-art').getContext('2d');
    t.imageSmoothingEnabled = false;
    const g = t.createLinearGradient(0, 0, 0, 40);
    g.addColorStop(0, '#3f86d6'); g.addColorStop(1, '#a6d8f5');
    t.fillStyle = g; t.fillRect(0, 0, 64, 40);
    t.drawImage(SPECIAL_ICONS.sun, 3, 2);
    for (let x = 0; x < 64; x += 16) t.drawImage(BLOCKS[B.GRASS].textures[(x / 16) % 3], x, 28);
    t.drawImage(BLOCKS[B.TRUNK].textures[0], 46, 12); t.drawImage(BLOCKS[B.TRUNK].textures[1], 46, -4);
    t.drawImage(BLOCKS[B.LEAVES].textures[0], 38, -2); t.drawImage(BLOCKS[B.LEAVES].textures[1], 54, -2); t.drawImage(BLOCKS[B.LEAVES].textures[2], 46, -8);
    t.drawImage(BLOCKS[B.TALLGRASS].textures[0], 34, 12); t.drawImage(BLOCKS[B.FLOWER].textures[0], 58, 12);
    const s = new Slime(0, 0, false); s.onGround = true; s.anim = 0; s.facing = 1;
    s.draw(t, -2, -16);
    drawHumanoid(t, 24, 0, 1, PALETTES.player, { frontArm: 105, backArm: 20, held: ITEMS.wood_sword.icon, heldMode: 'swing' });
  }
}

/* =====================================================================
   ARRANQUE
   ===================================================================== */
function boot() {
  buildTextures();
  buildIcons();
  const game = new Game();
  window.pixelWilds = game; // acceso para depuración desde la consola
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

})();