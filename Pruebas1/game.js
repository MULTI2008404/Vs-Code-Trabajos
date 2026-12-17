
(() => {
  'use strict';

  const canvas = document.getElementById('juego');
  const ctx = canvas.getContext('2d');

  /* ---------- Ajustes ---------- */
  const CUADRO = 32;     // tamaño de cada cuadro en ave.png
  const ESCALA = 2;      // tamaño en pantalla (2 = 64 px, pequeño dentro del rectángulo)
  const VELOCIDAD = 180; // píxeles por segundo
  const ALTO_HUD = 32;   // [NUEVO v0.2] franja superior para la puntuación

  // Columna de cada dirección dentro de ave.png
  const CUADROS = { izquierda: 0, arriba: 1, derecha: 2, abajo: 3 };

  const TECLAS = {
    ArrowLeft: 'izquierda', a: 'izquierda', A: 'izquierda',
    ArrowRight: 'derecha',  d: 'derecha',   D: 'derecha',
    ArrowUp: 'arriba',      w: 'arriba',    W: 'arriba',
    ArrowDown: 'abajo',     s: 'abajo',     S: 'abajo',
  };

  const sprite = new Image();
  sprite.src = 'ave.png';

  // width y height: caja de colisión del ave (mismo tamaño que el sprite en pantalla)
  const ave = {
    x: 0,
    y: 0,
    width: CUADRO * ESCALA,
    height: CUADRO * ESCALA,
    direccion: 'arriba'
  };
  const pulsadas = new Set();
  let ancho = 0;
  let alto = 0;

  /* ---------- [NUEVO v0.2] 03 / Núcleos de energía ---------- */
  // Posiciones pensadas para un escenario de 640 × 360.
  // Como tu lienzo ocupa toda la pantalla, se escalan al tamaño real.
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

  // Convierte las posiciones de 640 × 360 al tamaño actual del lienzo
  function posicionarNucleos() {
    energyCores.forEach((core, i) => {
      const [x, y] = corePositions[i];
      core.x = (x / 640) * ancho;
      core.y = (y / 360) * alto;
    });
  }

  let energyCores = createCores();
  let score = 0;
  let collected = 0;
  let particles = []; // se usará en el paso 07 (partículas)

  /* ---------- Tamaño del rectángulo ---------- */
  function ajustarTamano() {
    const dpr = window.devicePixelRatio || 1;
    ancho = canvas.clientWidth;
    alto = canvas.clientHeight;
    canvas.width = Math.round(ancho * dpr);
    canvas.height = Math.round(alto * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false; // píxeles nítidos
    posicionarNucleos(); // [NUEVO v0.2]
    limitar();
  }

  function limitar() {
    const lado = CUADRO * ESCALA;
    ave.x = Math.min(Math.max(ave.x, 0), Math.max(ancho - lado, 0));
    // [NUEVO v0.2] el ave no entra en la franja del HUD
    ave.y = Math.min(Math.max(ave.y, ALTO_HUD), Math.max(alto - lado, ALTO_HUD));
  }

  /* ---------- Teclado ---------- */
  window.addEventListener('keydown', (e) => {
    const dir = TECLAS[e.key];
    if (!dir) return;
    e.preventDefault();
    pulsadas.add(dir);
    ave.direccion = dir;
  });

  window.addEventListener('keyup', (e) => {
    const dir = TECLAS[e.key];
    if (dir) pulsadas.delete(dir);
  });

  window.addEventListener('blur', () => {
    pulsadas.clear();
    document.querySelectorAll('.btn-dir.activo').forEach((b) => b.classList.remove('activo'));
  });

  /* ---------- Botones táctiles (celular) ---------- */
  document.querySelectorAll('.btn-dir').forEach((boton) => {
    const dir = boton.dataset.dir;

    const presionar = (e) => {
      e.preventDefault();
      if (e.pointerId !== undefined) boton.setPointerCapture(e.pointerId);
      pulsadas.add(dir);
      ave.direccion = dir;
      boton.classList.add('activo');
    };
    const soltar = () => {
      pulsadas.delete(dir);
      boton.classList.remove('activo');
    };

    boton.addEventListener('pointerdown', presionar);
    boton.addEventListener('pointerup', soltar);
    boton.addEventListener('pointercancel', soltar);
    boton.addEventListener('lostpointercapture', soltar);
    boton.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  /* ---------- [NUEVO v0.2] 04 / Dibujar los coleccionables ---------- */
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

  /* ---------- [NUEVO v0.2] 05 / Colisiones AABB ---------- */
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
      if (!core.collected && collision(ave, core)) {
        core.collected = true;
        score += 100;
        collected++;
      }
    });
  }

  /* ---------- [NUEVO v0.2] 06 / HUD de puntuación ---------- */
  function drawHUD() {
    ctx.fillStyle = "#080d1b";
    ctx.fillRect(0, 0, ancho, ALTO_HUD);

    ctx.fillStyle = "#67f9ef";
    ctx.font = "bold 14px monospace";
    ctx.textAlign = "left";
    ctx.fillText(
      "ENERGIA: " + collected + "/" + energyCores.length,
      12, 21
    );
    ctx.fillText("SCORE: " + score, 230, 21);

    if (collected === energyCores.length) {
      ctx.fillStyle = "#ffe66d";
      ctx.font = "bold 18px monospace";
      ctx.textAlign = "center"; // centrado, porque tu lienzo cambia de tamaño
      ctx.fillText("ENERGIA RECUPERADA", ancho / 2, alto / 2);
    }
  }

  /* ---------- Bucle ---------- */
  let anterior = performance.now();

  function cuadro(ahora) {
    const dt = Math.min((ahora - anterior) / 1000, 0.05);
    anterior = ahora;

    let dx = 0;
    let dy = 0;
    if (pulsadas.has('izquierda')) dx -= 1;
    if (pulsadas.has('derecha')) dx += 1;
    if (pulsadas.has('arriba')) dy -= 1;
    if (pulsadas.has('abajo')) dy += 1;
    if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; }

    ave.x += dx * VELOCIDAD * dt;
    ave.y += dy * VELOCIDAD * dt;
    limitar();
    checkCollection(); // [NUEVO v0.2] después de limitar la posición

    ctx.clearRect(0, 0, ancho, alto);
    drawCores(); // [NUEVO v0.2] antes de dibujar el ave

    if (sprite.complete && sprite.naturalWidth) {
      const lado = CUADRO * ESCALA;
      ctx.drawImage(
        sprite,
        CUADROS[ave.direccion] * CUADRO, 0, CUADRO, CUADRO,
        Math.round(ave.x), Math.round(ave.y), lado, lado
      );
    }

    drawHUD(); // [NUEVO v0.2] al final, encima de todo

    requestAnimationFrame(cuadro);
  }

  /* ---------- [NUEVO v0.2] 09 / Reinicio ---------- */
  function centrarAve() {
    ave.x = (ancho - CUADRO * ESCALA) / 2; // empieza en el centro
    ave.y = (alto - CUADRO * ESCALA) / 2;
    ave.direccion = 'arriba';
  }

  const botonReiniciar = document.getElementById('reiniciar');

  botonReiniciar.addEventListener('click', () => {
    // El ave vuelve al inicio
    centrarAve();
    limitar();

    // Se restaura el estado de la misión
    score = 0;
    collected = 0;
    particles = [];
    energyCores = createCores();
    posicionarNucleos();

    // Quita el foco del botón para que Espacio/Enter no lo vuelvan a activar
    botonReiniciar.blur();
  });

  /* ---------- Inicio ---------- */
  window.addEventListener('resize', ajustarTamano);
  ajustarTamano();
  centrarAve();
  requestAnimationFrame(cuadro);
})();
