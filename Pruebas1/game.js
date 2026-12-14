/* ============================================================
   Prototipo: el ave dentro de un rectángulo que ocupa toda la página.
   · Flechas o WASD para moverla.
   · ave.png es una hoja de 4 cuadros de 32×32 px:
     izquierda · arriba · derecha · abajo
   ============================================================ */
(() => {
  'use strict';

  const canvas = document.getElementById('juego');
  const ctx = canvas.getContext('2d');

  /* ---------- Ajustes ---------- */
  const CUADRO = 32;     // tamaño de cada cuadro en ave.png
  const ESCALA = 2;      // tamaño en pantalla (2 = 64 px, pequeño dentro del rectángulo)
  const VELOCIDAD = 180; // píxeles por segundo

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

  const ave = { x: 0, y: 0, direccion: 'arriba' };
  const pulsadas = new Set();
  let ancho = 0;
  let alto = 0;

  /* ---------- Tamaño del rectángulo ---------- */
  function ajustarTamano() {
    const dpr = window.devicePixelRatio || 1;
    ancho = canvas.clientWidth;
    alto = canvas.clientHeight;
    canvas.width = Math.round(ancho * dpr);
    canvas.height = Math.round(alto * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false; // píxeles nítidos
    limitar();
  }

  function limitar() {
    const lado = CUADRO * ESCALA;
    ave.x = Math.min(Math.max(ave.x, 0), Math.max(ancho - lado, 0));
    ave.y = Math.min(Math.max(ave.y, 0), Math.max(alto - lado, 0));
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

    ctx.clearRect(0, 0, ancho, alto);
    if (sprite.complete && sprite.naturalWidth) {
      const lado = CUADRO * ESCALA;
      ctx.drawImage(
        sprite,
        CUADROS[ave.direccion] * CUADRO, 0, CUADRO, CUADRO,
        Math.round(ave.x), Math.round(ave.y), lado, lado
      );
    }

    requestAnimationFrame(cuadro);
  }

  /* ---------- Inicio ---------- */
  window.addEventListener('resize', ajustarTamano);
  ajustarTamano();
  ave.x = (ancho - CUADRO * ESCALA) / 2; // empieza en el centro
  ave.y = (alto - CUADRO * ESCALA) / 2;
  requestAnimationFrame(cuadro);
})();
