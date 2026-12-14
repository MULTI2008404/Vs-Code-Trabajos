/* ==========================================================================
   Dibuja con arena — creative motion
   · Arena que cae en el espacio exterior (simulación de granos).
   · Mantén presionado sobre el lienzo para verter arena con el envase.
   · Modo «Recoger» (o clic derecho) para guardar la arena de vuelta en el envase.
   · Clic en el envase: lluvia de arena desde arriba.
   · La arena nunca se pierde: lo que hay en el lienzo + el envase = siempre lo mismo.
   · El dibujo se guarda solo en este navegador y se puede descargar como PNG.
   ========================================================================== */
(() => {
  'use strict';

  const canvas = document.getElementById('arena-lienzo');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  /* ───────────── Ajustes ───────────── */
  const CAPACIDAD = 30000;       // granos que caben en el envase
  const CELDA = 3;               // tamaño de cada grano en px de pantalla
  const PASOS = 2;               // pasos de física por cuadro (velocidad de caída)
  const CLAVE = 'kp-arena-v1';   // dónde se guarda el dibujo en el navegador
  const TAU = Math.PI * 2;

  const PALETAS = [
    { nombre: 'Dorado', h: 42, s: 88, l: 62 },
    { nombre: 'Duna', h: 26, s: 72, l: 62 },
    { nombre: 'Coral', h: 350, s: 92, l: 68 },
    { nombre: 'Cian', h: 186, s: 90, l: 62 },
    { nombre: 'Violeta', h: 258, s: 88, l: 74 },
  ];
  const COSMICA = PALETAS.length; // índice del color «Cósmica» (arcoíris)
  const VARIANTES = 24;

  /* ───────────── Colores de los granos ───────────── */
  // Cada grano es un byte: 0 = vacío, 1-120 = paletas, 121-240 = arena cósmica.
  function hsl(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
  }
  const empaquetar = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const TABLA = new Uint32Array(256);
  const TABLA_CSS = new Array(256).fill('#fff');
  PALETAS.forEach((p, pi) => {
    for (let v = 0; v < VARIANTES; v++) {
      const rgb = hsl(p.h + ((v * 7) % 5) - 2, p.s - (v % 3) * 6, p.l - 14 + (v / (VARIANTES - 1)) * 22);
      TABLA[1 + pi * VARIANTES + v] = empaquetar(rgb);
      TABLA_CSS[1 + pi * VARIANTES + v] = `rgb(${rgb})`;
    }
  });
  for (let k = 0; k < 120; k++) {
    const rgb = hsl(k * 3, 88, 60 + (k % 4) * 3);
    TABLA[121 + k] = empaquetar(rgb);
    TABLA_CSS[121 + k] = `rgb(${rgb})`;
  }

  /* ───────────── Interfaz ───────────── */
  const $ = (id) => document.getElementById(id);
  const envaseBtn = $('arena-envase');
  const relleno = $('arena-relleno');
  const nivelTxt = $('arena-nivel');
  const estadoTxt = $('arena-estado');
  const pista = $('arena-pista');
  const grosorInput = $('arena-grosor');
  const paradas = document.querySelectorAll('#arena-grad stop');
  const botonesModo = document.querySelectorAll('[data-arena-modo]');
  const botonesColor = document.querySelectorAll('[data-arena-color]');

  /* ───────────── Estado ───────────── */
  let W = 0, H = 0, dpr = 1, gw = 0, gh = 0, celda = CELDA;
  let g = new Uint8Array(0);
  const capa = document.createElement('canvas');
  let capaCtx = capa.getContext('2d'), img = null, d32 = null;
  const fondo = document.createElement('canvas');
  let estrellas = [], particulas = [];
  let envase = CAPACIDAD;
  let modo = 'verter', colorSel = 0, grosor = 3;
  const puntero = { x: 0, y: 0, dentro: false, presionado: false, boton: 0, tactil: false };
  let inclinacion = Math.PI + 1.0;
  let lluvia = 0;              // ms restantes de lluvia de arena
  let fugaz = null, proximaFugaz = 4000;
  let cuadro = 0, raf = 0, ultimo = 0, visible = true;
  let temporizadorGuardado = 0, temporizadorAviso = 0, ultimoAviso = '';
  let nivelMostrado = -1;
  const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ───────────── Rejilla de arena ───────────── */
  function contarGranos(arr) {
    let n = 0;
    for (let i = 0; i < arr.length; i++) if (arr[i]) n++;
    return n;
  }

  // Copia una rejilla vieja en una nueva, apoyada en el suelo y centrada.
  function copiarRejilla(origen, ow, oh, nw, nh) {
    const nueva = new Uint8Array(nw * nh);
    const ox = Math.floor((nw - ow) / 2);
    for (let y = 0; y < oh; y++) {
      const ny = y + (nh - oh);
      if (ny < 0 || ny >= nh) continue;
      for (let x = 0; x < ow; x++) {
        const c = origen[y * ow + x];
        if (!c) continue;
        const nx = x + ox;
        if (nx >= 0 && nx < nw) nueva[ny * nw + nx] = c;
      }
    }
    return nueva;
  }

  function medir() {
    const r = canvas.getBoundingClientRect();
    const nW = Math.max(1, Math.round(r.width));
    const nH = Math.max(1, Math.round(r.height));
    if (nW === W && nH === H) return false;
    W = nW; H = nH;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    const nGw = Math.max(80, Math.min(360, Math.round(W / CELDA)));
    const nGh = Math.max(60, Math.round((nGw * H) / W));
    if (nGw !== gw || nGh !== gh) {
      g = gw ? copiarRejilla(g, gw, gh, nGw, nGh) : new Uint8Array(nGw * nGh);
      gw = nGw; gh = nGh;
      envase = CAPACIDAD - contarGranos(g); // la arena que no cupo vuelve al envase
      capa.width = gw; capa.height = gh;
      capaCtx = capa.getContext('2d');
      img = capaCtx.createImageData(gw, gh);
      d32 = new Uint32Array(img.data.buffer);
    }
    celda = W / gw;
    pintarFondo();
    crearEstrellas();
    return true;
  }

  /* Física: cada grano cae; si está bloqueado, resbala en diagonal. */
  function paso() {
    const w = gw;
    cuadro++;
    for (let y = gh - 2; y >= 0; y--) {
      const fila = y * w;
      const izq = ((y + cuadro) & 1) === 0;
      for (let k = 0; k < w; k++) {
        const x = izq ? k : w - 1 - k;
        const i = fila + x;
        const c = g[i];
        if (!c) continue;
        const b = i + w;
        if (!g[b]) { g[b] = c; g[i] = 0; continue; }
        if (Math.random() < 0.08) continue; // un poco de fricción: textura más natural
        let d = Math.random() < 0.5 ? -1 : 1;
        if (x + d < 0 || x + d >= w || g[b + d]) d = -d;
        if (x + d >= 0 && x + d < w && !g[b + d]) { g[b + d] = c; g[i] = 0; }
      }
    }
  }

  /* ───────────── Herramientas ───────────── */
  function granoNuevo(t) {
    if (colorSel === COSMICA) return 121 + (((t * 0.02 + Math.random() * 4) | 0) % 120);
    return 1 + colorSel * VARIANTES + ((Math.random() * VARIANTES) | 0);
  }

  function colorActualCss(t) {
    if (colorSel === COSMICA) return `hsl(${(t * 0.06) % 360} 88% 64%)`;
    const p = PALETAS[colorSel];
    return `hsl(${p.h} ${p.s}% ${p.l}%)`;
  }

  function modoEfectivo() {
    if (puntero.boton === 2) return modo === 'verter' ? 'recoger' : 'verter';
    return modo;
  }

  function verter(t) {
    if (envase <= 0) { avisar('El envase está vacío. Usa «Recoger» para devolverle arena.'); return 0; }
    const cx = puntero.x / celda, cy = puntero.y / celda, r = grosor;
    const n = Math.min(envase, Math.round(2 + r * r * 0.9));
    let puestos = 0;
    for (let k = 0; k < n * 3 && puestos < n; k++) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * r;
      const x = (cx + Math.cos(a) * d) | 0, y = (cy + Math.sin(a) * d) | 0;
      if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
      const i = y * gw + x;
      if (g[i]) continue;
      const c = granoNuevo(t);
      g[i] = c;
      puestos++;
      if (!sinMovimiento && Math.random() < 0.06) chispa(x * celda, y * celda, c);
    }
    envase -= puestos;
    return puestos;
  }

  function recoger() {
    const cx = puntero.x / celda, cy = puntero.y / celda, r = grosor + 2;
    const max = Math.round(30 + r * r * 2.2);
    let tomados = 0;
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(gh - 1, Math.ceil(cy + r));
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(gw - 1, Math.ceil(cx + r));
    for (let y = y0; y <= y1 && tomados < max; y++) {
      for (let x = x0; x <= x1 && tomados < max; x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy > r * r) continue;
        const i = y * gw + x;
        const c = g[i];
        if (!c) continue;
        g[i] = 0;
        tomados++;
        if (!sinMovimiento && Math.random() < 0.35) succion(x * celda, y * celda, c);
      }
    }
    envase = Math.min(CAPACIDAD, envase + tomados);
    return tomados;
  }

  function llover(t, dt) {
    if (envase <= 0) { lluvia = 0; avisar('El envase está vacío. Usa «Recoger» para devolverle arena.'); return; }
    const n = Math.min(envase, Math.round(gw * 0.06 * (dt / 16)));
    let puestos = 0;
    for (let k = 0; k < n; k++) {
      const x = (Math.random() * gw) | 0, y = (Math.random() * 3) | 0;
      const i = y * gw + x;
      if (g[i]) continue;
      g[i] = granoNuevo(t);
      puestos++;
    }
    envase -= puestos;
  }

  function devolverTodo() {
    const n = contarGranos(g);
    if (!n) { avisar('El lienzo ya está vacío.'); return; }
    if (!sinMovimiento) {
      for (let k = 0; k < 420; k++) {
        const i = (Math.random() * g.length) | 0;
        if (!g[i]) continue;
        const x = (i % gw) * celda, y = ((i / gw) | 0) * celda;
        particulas.push({ x, y, vx: (Math.random() - 0.5) * 60, vy: -80 - Math.random() * 160, vida: 0, max: 0.6 + Math.random() * 0.6, c: TABLA_CSS[g[i]], t: 2 });
      }
    }
    g.fill(0);
    envase = CAPACIDAD;
    animarEnvase('recibiendo');
    avisar('Toda la arena volvió al envase.');
    programarGuardado();
  }

  /* ───────────── Partículas ───────────── */
  function chispa(x, y, c) {
    if (particulas.length > 700) return;
    particulas.push({ x, y, vx: (Math.random() - 0.5) * 50, vy: -30 - Math.random() * 50, vida: 0, max: 0.4 + Math.random() * 0.5, c: TABLA_CSS[c], t: 0 });
  }
  function succion(x, y, c) {
    if (particulas.length > 700) return;
    particulas.push({ x, y, vx: 0, vy: 0, vida: 0, max: 0.35 + Math.random() * 0.2, c: TABLA_CSS[c], t: 1 });
  }

  function moverParticulas(dt) {
    const s = dt / 1000;
    for (let k = particulas.length - 1; k >= 0; k--) {
      const p = particulas[k];
      p.vida += s;
      if (p.vida >= p.max) { particulas.splice(k, 1); continue; }
      if (p.t === 1) {
        // se arremolinan hacia el centro de la boquilla
        const dx = puntero.x - p.x, dy = puntero.y - p.y;
        p.vx = dx * 9 - dy * 5;
        p.vy = dy * 9 + dx * 5;
      } else {
        p.vy += (p.t === 2 ? -40 : 30) * s;
      }
      p.x += p.vx * s;
      p.y += p.vy * s;
    }
  }

  /* ───────────── Fondo: espacio exterior ───────────── */
  function pintarFondo() {
    fondo.width = canvas.width;
    fondo.height = canvas.height;
    const f = fondo.getContext('2d');
    f.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cielo = f.createLinearGradient(0, 0, 0, H);
    cielo.addColorStop(0, '#05031a');
    cielo.addColorStop(1, '#160d3b');
    f.fillStyle = cielo;
    f.fillRect(0, 0, W, H);

    const nebulosa = (x, y, r, color) => {
      const gr = f.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, color);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      f.fillStyle = gr;
      f.fillRect(0, 0, W, H);
    };
    nebulosa(W * 0.18, H * 0.28, W * 0.5, 'rgba(124, 77, 255, 0.30)');
    nebulosa(W * 0.78, H * 0.12, W * 0.38, 'rgba(34, 211, 238, 0.16)');
    nebulosa(W * 0.55, H * 0.95, W * 0.45, 'rgba(168, 85, 247, 0.20)');

    // Polvo de estrellas fijo
    const n = Math.round((W * H) / 700);
    for (let i = 0; i < n; i++) {
      f.globalAlpha = 0.15 + Math.random() * 0.45;
      f.fillStyle = Math.random() < 0.2 ? '#bfe9ff' : '#ffffff';
      const s = 0.5 + Math.random() * 0.9;
      f.fillRect(Math.random() * W, Math.random() * H, s, s);
    }
    f.globalAlpha = 1;

    // Planeta con anillo
    const R = Math.min(W, H) * 0.075;
    const px = W * 0.86, py = H * 0.2;
    f.save();
    f.translate(px, py);
    f.rotate(-0.35);
    f.strokeStyle = 'rgba(196, 181, 253, 0.55)';
    f.lineWidth = Math.max(1.5, R * 0.08);
    f.beginPath();
    f.ellipse(0, 0, R * 1.9, R * 0.45, 0, Math.PI, TAU);
    f.stroke();
    const pg = f.createRadialGradient(-R * 0.4, -R * 0.4, R * 0.1, 0, 0, R);
    pg.addColorStop(0, '#c4b5fd');
    pg.addColorStop(0.55, '#7c4dff');
    pg.addColorStop(1, '#1e1260');
    f.fillStyle = pg;
    f.beginPath();
    f.arc(0, 0, R, 0, TAU);
    f.fill();
    f.beginPath();
    f.ellipse(0, 0, R * 1.9, R * 0.45, 0, 0, Math.PI);
    f.stroke();
    f.restore();
  }

  function crearEstrellas() {
    const n = Math.max(30, Math.min(140, Math.round((W * H) / 6000)));
    estrellas = [];
    for (let i = 0; i < n; i++) {
      estrellas.push({ x: Math.random() * W, y: Math.random() * H, r: 0.8 + Math.random() * 1.2, f: 0.6 + Math.random() * 2, ph: Math.random() * TAU });
    }
  }

  /* ───────────── Dibujo ───────────── */
  function trazoRedondeado(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function dibujarJarrito(t) {
    const objetivo = Math.PI + (puntero.presionado ? 0.45 : 1.0);
    inclinacion += (objetivo - inclinacion) * 0.25;
    const nivel = envase / CAPACIDAD;
    ctx.save();
    ctx.translate(puntero.x, puntero.y);
    ctx.rotate(inclinacion);
    ctx.scale(1.3, 1.3);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(236, 235, 255, 0.9)';
    ctx.fillStyle = 'rgba(236, 235, 255, 0.12)';
    trazoRedondeado(ctx, -5, -1, 10, 8, 2);
    ctx.fill(); ctx.stroke();
    trazoRedondeado(ctx, -11, 6, 22, 28, 6);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = colorActualCss(t);
    ctx.fillRect(-11, 34 - 28 * nivel, 22, 28 * nivel);
    ctx.restore();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.moveTo(-6.5, 11);
    ctx.lineTo(-6.5, 27);
    ctx.stroke();
    ctx.restore();
  }

  function dibujarAspiradora(t) {
    const r = (grosor + 2) * celda;
    ctx.save();
    ctx.translate(puntero.x, puntero.y);
    if (puntero.presionado) {
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.4);
      gr.addColorStop(0, 'rgba(34, 211, 238, 0.35)');
      gr.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.4, 0, TAU);
      ctx.fill();
    }
    ctx.rotate((t * 0.003) % TAU);
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(95, 244, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#5ff4ff';
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function dibujar(t, conCursor) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(fondo, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Estrellas que titilan
    ctx.fillStyle = '#ffffff';
    for (const s of estrellas) {
      const a = sinMovimiento ? 0.7 : 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 0.001 * s.f + s.ph));
      ctx.globalAlpha = a;
      ctx.fillRect(s.x - s.r / 2, s.y - s.r / 2, s.r, s.r);
      if (s.r > 1.6) {
        ctx.globalAlpha = a * 0.35;
        ctx.fillRect(s.x - s.r * 2.5, s.y - 0.4, s.r * 5, 0.8);
        ctx.fillRect(s.x - 0.4, s.y - s.r * 2.5, 0.8, s.r * 5);
      }
    }
    ctx.globalAlpha = 1;

    // Estrella fugaz
    if (fugaz) {
      const k = fugaz.vida / fugaz.max;
      const largo = 90;
      const n = Math.hypot(fugaz.vx, fugaz.vy);
      const tx = fugaz.x - (fugaz.vx / n) * largo, ty = fugaz.y - (fugaz.vy / n) * largo;
      const gr = ctx.createLinearGradient(fugaz.x, fugaz.y, tx, ty);
      gr.addColorStop(0, `rgba(255,255,255,${0.9 * (1 - k)})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = gr;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(fugaz.x, fugaz.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    // Arena
    for (let i = 0; i < g.length; i++) d32[i] = TABLA[g[i]];
    capaCtx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(capa, 0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = 'lighter';

    // Partículas
    for (const p of particulas) {
      const k = 1 - p.vida / p.max;
      ctx.globalAlpha = k;
      ctx.fillStyle = p.c;
      const s = p.t === 1 ? 1.5 + k * 1.5 : 1 + k * 2;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (conCursor && puntero.dentro) {
      if (modoEfectivo() === 'verter') dibujarJarrito(t);
      else dibujarAspiradora(t);
    }
  }

  /* ───────────── Envase (panel) ───────────── */
  function actualizarEnvase() {
    const nivel = envase / CAPACIDAD;
    const pct = Math.round(nivel * 100);
    if (pct === nivelMostrado) return;
    nivelMostrado = pct;
    if (relleno) relleno.style.transform = `translateY(${158 - nivel * 114}px)`;
    if (nivelTxt) nivelTxt.textContent = `${pct} %`;
    if (envaseBtn) envaseBtn.classList.toggle('vacio', envase <= 0);
  }

  function pintarDegradado() {
    if (!paradas.length) return;
    let cols;
    if (colorSel === COSMICA) cols = ['#5ff4ff', '#a78bfa', '#ff7a8a'];
    else {
      const p = PALETAS[colorSel];
      cols = [`hsl(${p.h} ${p.s}% ${p.l + 10}%)`, `hsl(${p.h} ${p.s}% ${p.l}%)`, `hsl(${p.h} ${p.s}% ${p.l - 16}%)`];
    }
    paradas.forEach((s, i) => s.setAttribute('stop-color', cols[i] || cols[cols.length - 1]));
  }

  function animarEnvase(clase) {
    if (!envaseBtn || sinMovimiento) return;
    envaseBtn.classList.remove(clase);
    void envaseBtn.offsetWidth; // reinicia la animación
    envaseBtn.classList.add(clase);
  }

  function avisar(texto) {
    if (!estadoTxt || texto === ultimoAviso) return;
    ultimoAviso = texto;
    estadoTxt.textContent = texto;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => { estadoTxt.textContent = ''; ultimoAviso = ''; }, 3200);
  }

  function ocultarPista() {
    if (pista) pista.classList.add('oculta');
  }

  /* ───────────── Guardado en el navegador ───────────── */
  function aBase64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function deBase64(txt) {
    const s = atob(txt);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function guardarEstado() {
    try {
      localStorage.setItem(CLAVE, JSON.stringify({ w: gw, h: gh, d: aBase64(g) }));
    } catch (e) { /* almacenamiento no disponible: no pasa nada */ }
  }
  function programarGuardado() {
    clearTimeout(temporizadorGuardado);
    temporizadorGuardado = setTimeout(guardarEstado, 1500);
  }
  function cargarEstado() {
    try {
      const raw = localStorage.getItem(CLAVE);
      if (!raw) return false;
      const s = JSON.parse(raw);
      const datos = deBase64(s.d);
      if (datos.length !== s.w * s.h) return false;
      g = copiarRejilla(datos, s.w, s.h, gw, gh);
      // nunca más arena de la que existe
      let n = contarGranos(g);
      for (let i = 0; i < g.length && n > CAPACIDAD; i++) if (g[i]) { g[i] = 0; n--; }
      envase = CAPACIDAD - n;
      return n > 0;
    } catch (e) { return false; }
  }

  function descargarPNG() {
    dibujar(performance.now(), false);
    const nombre = 'dibujo-con-arena.png';
    const enlace = document.createElement('a');
    enlace.download = nombre;
    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (!blob) return;
        enlace.href = URL.createObjectURL(blob);
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(enlace.href), 4000);
      }, 'image/png');
    } else {
      enlace.href = canvas.toDataURL('image/png');
      enlace.click();
    }
    avisar('Tu dibujo se descargó como PNG.');
  }

  /* ───────────── Bucle ───────────── */
  function bucle(ahora) {
    raf = requestAnimationFrame(bucle);
    const dt = Math.min(50, ahora - (ultimo || ahora));
    if (dt < 1000 / 61 && ultimo) return;
    ultimo = ahora;

    if (puntero.presionado && puntero.dentro) {
      if (modoEfectivo() === 'verter') verter(ahora);
      else recoger();
    }
    if (lluvia > 0) { lluvia -= dt; llover(ahora, dt); }
    for (let k = 0; k < PASOS; k++) paso();

    moverParticulas(dt);
    if (!sinMovimiento) {
      if (fugaz) {
        fugaz.vida += dt / 1000;
        fugaz.x += (fugaz.vx * dt) / 1000;
        fugaz.y += (fugaz.vy * dt) / 1000;
        if (fugaz.vida > fugaz.max) fugaz = null;
      } else if ((proximaFugaz -= dt) <= 0) {
        proximaFugaz = 5000 + Math.random() * 7000;
        fugaz = { x: W * (0.3 + Math.random() * 0.7), y: H * Math.random() * 0.35, vx: -(260 + Math.random() * 220), vy: 110 + Math.random() * 90, vida: 0, max: 0.9 };
      }
    }

    dibujar(ahora, true);
    actualizarEnvase();
  }

  function arrancar() { if (!raf) { ultimo = 0; raf = requestAnimationFrame(bucle); } }
  function detener() { cancelAnimationFrame(raf); raf = 0; }

  /* ───────────── Eventos ───────────── */
  function posicion(e) {
    const r = canvas.getBoundingClientRect();
    puntero.x = Math.max(0, Math.min(W, e.clientX - r.left));
    puntero.y = Math.max(0, Math.min(H, e.clientY - r.top));
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    puntero.tactil = e.pointerType === 'touch';
    posicion(e);
    puntero.dentro = true;
    puntero.presionado = true;
    puntero.boton = e.button;
    ocultarPista();
    if (envaseBtn) envaseBtn.classList.add('abierto', modoEfectivo() === 'verter' ? 'vertiendo' : 'recogiendo');
  });
  canvas.addEventListener('pointermove', (e) => {
    posicion(e);
    if (e.pointerType !== 'touch') puntero.dentro = true;
  });
  const soltar = () => {
    if (!puntero.presionado) return;
    puntero.presionado = false;
    puntero.boton = 0;
    if (puntero.tactil) puntero.dentro = false;
    if (envaseBtn) envaseBtn.classList.remove('abierto', 'vertiendo', 'recogiendo');
    programarGuardado();
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
  canvas.addEventListener('pointerleave', () => { if (!puntero.presionado) puntero.dentro = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Teclado: flechas para mover, espacio para verter / recoger
  canvas.addEventListener('focus', () => {
    if (!puntero.dentro) { puntero.x = W / 2; puntero.y = H * 0.25; }
    puntero.dentro = true;
  });
  canvas.addEventListener('blur', () => { puntero.dentro = false; soltar(); });
  canvas.addEventListener('keydown', (e) => {
    const salto = (e.shiftKey ? 6 : 2) * celda;
    const mov = { ArrowLeft: [-salto, 0], ArrowRight: [salto, 0], ArrowUp: [0, -salto], ArrowDown: [0, salto] }[e.key];
    if (mov) {
      e.preventDefault();
      puntero.x = Math.max(0, Math.min(W, puntero.x + mov[0]));
      puntero.y = Math.max(0, Math.min(H, puntero.y + mov[1]));
      puntero.dentro = true;
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      puntero.presionado = true;
      puntero.boton = 0;
      ocultarPista();
    }
  });
  canvas.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') soltar(); });

  botonesModo.forEach((b) => b.addEventListener('click', () => {
    modo = b.dataset.arenaModo;
    botonesModo.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    canvas.classList.toggle('modo-recoger', modo === 'recoger');
  }));

  botonesColor.forEach((b) => b.addEventListener('click', () => {
    colorSel = Number(b.dataset.arenaColor);
    botonesColor.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    pintarDegradado();
    if (modo !== 'verter') botonesModo[0] && botonesModo[0].click();
  }));

  if (grosorInput) grosorInput.addEventListener('input', () => { grosor = Number(grosorInput.value) || 3; });

  if (envaseBtn) envaseBtn.addEventListener('click', () => {
    if (envase <= 0) { avisar('El envase está vacío. Usa «Recoger» para devolverle arena.'); animarEnvase('agitar'); return; }
    lluvia = 1400;
    ocultarPista();
    animarEnvase('agitar');
    programarGuardado();
  });

  const btnVaciar = $('arena-vaciar');
  if (btnVaciar) btnVaciar.addEventListener('click', devolverTodo);
  const btnGuardar = $('arena-guardar');
  if (btnGuardar) btnGuardar.addEventListener('click', descargarPNG);

  window.addEventListener('pagehide', guardarEstado);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { guardarEstado(); detener(); }
    else if (visible) arrancar();
  });

  /* ───────────── Arranque ───────────── */
  function iniciar() {
    medir();
    if (cargarEstado()) ocultarPista();
    grosor = Number(grosorInput && grosorInput.value) || 3;
    pintarDegradado();
    actualizarEnvase();
    dibujar(performance.now(), false);

    if ('ResizeObserver' in window) {
      new ResizeObserver(() => { if (medir()) dibujar(performance.now(), false); }).observe(canvas);
    } else {
      window.addEventListener('resize', medir);
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entradas) => {
        visible = entradas[0].isIntersecting;
        if (visible && !document.hidden) arrancar(); else detener();
      }, { rootMargin: '120px' }).observe(canvas);
    } else {
      arrancar();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
