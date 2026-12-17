
(() => {
  'use strict';

  const canvas = document.getElementById('juego');
  const ctx = canvas.getContext('2d');

  /* ---------- Ajustes ---------- */
  const CUADRO = 32;     // el ave se dibuja en una cuadrícula de 32 × 32 unidades
  const ESCALA = 2;      // tamaño en pantalla (2 = 64 px, pequeño dentro del rectángulo)
  const VELOCIDAD = 180; // píxeles por segundo
  const ALTO_HUD = 32;   // [NUEVO v0.2] franja superior para la puntuación

  const TECLAS = {
    ArrowLeft: 'izquierda', a: 'izquierda', A: 'izquierda',
    ArrowRight: 'derecha',  d: 'derecha',   D: 'derecha',
    ArrowUp: 'arriba',      w: 'arriba',    W: 'arriba',
    ArrowDown: 'abajo',     s: 'abajo',     S: 'abajo',
  };

  /* ---------- Redibujo del ave (sin ave.png) ---------- */
  // Paleta tomada del sprite original
  const COLOR = {
    contorno: '#141011',
    oscuro:   '#4f484e',
    sombra:   '#3a3439',
    crema:    '#faf1e5',
    naranja:  '#efba56'
  };

  // Ayudante: elipse con relleno y, si se pide, contorno
  function elipse(cx, cy, rx, ry, relleno, conContorno = false, giro = 0) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, giro, 0, Math.PI * 2);
    ctx.fillStyle = relleno;
    ctx.fill();
    if (conContorno) ctx.stroke();
  }

  // Pluma del copete: base crema y punta naranja
  function copete(x0, y0, x1, y1, puntos) {
    const degradado = ctx.createLinearGradient(x0, y0, x1, y1);
    degradado.addColorStop(0, COLOR.crema);
    degradado.addColorStop(0.45, COLOR.crema);
    degradado.addColorStop(0.45, COLOR.naranja);
    degradado.addColorStop(1, COLOR.naranja);

    ctx.beginPath();
    ctx.moveTo(puntos[0][0], puntos[0][1]);
    puntos.slice(1).forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.closePath();
    ctx.fillStyle = degradado;
    ctx.fill();
    ctx.stroke();
  }

  // Vista de perfil mirando a la izquierda (la derecha es su reflejo)
  function avePerfil() {
    // Copete largo hacia arriba y atrás
    copete(11, 12, 19, 2, [[10, 12], [12, 7], [16, 3.5], [19.5, 1.8], [18.6, 5], [15.5, 9], [14, 12.5]]);

    // Cola
    ctx.beginPath();
    ctx.moveTo(21, 20.5);
    ctx.lineTo(31, 25);
    ctx.lineTo(28.5, 26.6);
    ctx.lineTo(21.5, 27.5);
    ctx.closePath();
    ctx.fillStyle = COLOR.crema;
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = COLOR.oscuro;
    ctx.beginPath();
    ctx.moveTo(22, 22.2);
    ctx.lineTo(29.5, 25.3);
    ctx.stroke();
    ctx.strokeStyle = COLOR.contorno;

    // Patas
    ctx.fillStyle = COLOR.oscuro;
    ctx.fillRect(9, 28.5, 1.8, 2.5);
    ctx.fillRect(12.5, 28.5, 1.8, 2.5);

    // Cuerpo
    elipse(15, 20.5, 11, 9, COLOR.crema);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(15, 20.5, 11, 9, 0, 0, Math.PI * 2);
    ctx.clip();

    // Espalda y cabeza oscuras
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(32, 0);
    ctx.lineTo(32, 23);
    ctx.quadraticCurveTo(22, 18.5, 15, 19);
    ctx.quadraticCurveTo(9, 15, 3, 16.2);
    ctx.lineTo(0, 16.2);
    ctx.closePath();
    ctx.fillStyle = COLOR.oscuro;
    ctx.fill();

    // Ala con franjas naranjas
    elipse(17.5, 23, 6.8, 3.6, COLOR.oscuro, false, 0.12);
    ctx.strokeStyle = COLOR.naranja;
    ctx.beginPath();
    ctx.moveTo(11.5, 23.3);
    ctx.quadraticCurveTo(17, 21.6, 23.5, 22.6);
    ctx.moveTo(12.5, 25.8);
    ctx.quadraticCurveTo(18, 25.2, 23, 24.6);
    ctx.stroke();
    ctx.restore();

    // Contorno del cuerpo
    ctx.beginPath();
    ctx.ellipse(15, 20.5, 11, 9, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Ceja naranja
    ctx.strokeStyle = COLOR.naranja;
    ctx.beginPath();
    ctx.moveTo(5.5, 16.2);
    ctx.quadraticCurveTo(9, 15.2, 11.5, 12.8);
    ctx.stroke();
    ctx.strokeStyle = COLOR.contorno;

    // Ojo
    elipse(7, 17.8, 1.5, 1.4, COLOR.naranja);
    elipse(6.6, 17.8, 0.8, 0.9, COLOR.contorno);

    // Pico
    ctx.beginPath();
    ctx.moveTo(4, 18.2);
    ctx.lineTo(1, 19.4);
    ctx.lineTo(4.2, 20.4);
    ctx.closePath();
    ctx.fillStyle = COLOR.naranja;
    ctx.fill();
    ctx.stroke();
  }

  // Vista de frente
  function aveFrente() {
    copete(16, 11, 16.5, 3, [[14.4, 11], [15, 5], [16.6, 2.6], [18.8, 7.5], [18.2, 11]]);

    // Patas
    ctx.fillStyle = COLOR.oscuro;
    ctx.fillRect(12, 28.8, 2, 2.2);
    ctx.fillRect(18, 28.8, 2, 2.2);

    // Cuerpo
    elipse(16, 20, 10, 9.8, COLOR.crema);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(16, 20, 10, 9.8, 0, 0, Math.PI * 2);
    ctx.clip();

    // Capucha oscura con forma de V
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(32, 0);
    ctx.lineTo(32, 15.5);
    ctx.quadraticCurveTo(21, 13.5, 16, 19.5);
    ctx.quadraticCurveTo(11, 13.5, 0, 15.5);
    ctx.closePath();
    ctx.fillStyle = COLOR.oscuro;
    ctx.fill();

    // Alas a los lados
    elipse(6.3, 21, 1.8, 4.5, COLOR.oscuro);
    elipse(25.7, 21, 1.8, 4.5, COLOR.oscuro);
    ctx.restore();

    ctx.beginPath();
    ctx.ellipse(16, 20, 10, 9.8, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Ojos
    elipse(12.4, 19.6, 1.7, 1.4, COLOR.naranja);
    elipse(19.6, 19.6, 1.7, 1.4, COLOR.naranja);
    elipse(12.8, 19.7, 0.8, 0.9, COLOR.contorno);
    elipse(19.2, 19.7, 0.8, 0.9, COLOR.contorno);

    // Cejas inclinadas (mirada decidida)
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(10.4, 17.7);
    ctx.lineTo(14, 18.6);
    ctx.moveTo(21.6, 17.7);
    ctx.lineTo(18, 18.6);
    ctx.stroke();
    ctx.lineWidth = 1;

    // Pico
    ctx.beginPath();
    ctx.moveTo(14.8, 20.8);
    ctx.lineTo(17.2, 20.8);
    ctx.lineTo(16, 22.8);
    ctx.closePath();
    ctx.fillStyle = COLOR.naranja;
    ctx.fill();
  }

  // Vista de espalda
  function aveEspalda() {
    copete(17, 12, 17.5, 5, [[15.6, 12], [16, 8], [17.6, 5.4], [19.2, 9], [18.8, 12]]);

    // Cuerpo: base crema
    elipse(16, 20.5, 9.6, 9.2, COLOR.crema);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(16, 20.5, 9.6, 9.2, 0, 0, Math.PI * 2);
    ctx.clip();

    // Dorso oscuro (deja crema solo los lados de abajo)
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(32, 0);
    ctx.lineTo(32, 18);
    ctx.quadraticCurveTo(24, 27, 16, 27.5);
    ctx.quadraticCurveTo(8, 27, 0, 18);
    ctx.closePath();
    ctx.fillStyle = COLOR.oscuro;
    ctx.fill();

    // Separación de las alas
    ctx.strokeStyle = COLOR.sombra;
    ctx.beginPath();
    ctx.moveTo(16, 15);
    ctx.lineTo(16, 26);
    ctx.moveTo(16, 17.5);
    ctx.quadraticCurveTo(10, 18.5, 7.5, 23);
    ctx.moveTo(16, 17.5);
    ctx.quadraticCurveTo(22, 18.5, 24.5, 23);
    ctx.stroke();

    // Bordes naranjas entre el dorso y los lados crema
    ctx.strokeStyle = COLOR.naranja;
    ctx.beginPath();
    ctx.moveTo(6.6, 20.5);
    ctx.quadraticCurveTo(9, 25.6, 13, 27.2);
    ctx.moveTo(25.4, 20.5);
    ctx.quadraticCurveTo(23, 25.6, 19, 27.2);
    ctx.stroke();
    ctx.restore();

    // Contorno del cuerpo
    ctx.strokeStyle = COLOR.contorno;
    ctx.beginPath();
    ctx.ellipse(16, 20.5, 9.6, 9.2, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Cola crema en abanico (sin borde superior para que salga del cuerpo)
    const cola = [[12.6, 25.5], [12, 29.2], [13.7, 28.2], [14.6, 31], [16, 29.2],
                  [17.4, 31], [18.3, 28.2], [20, 29.2], [19.4, 25.5]];
    ctx.beginPath();
    cola.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = COLOR.crema;
    ctx.fill();

    ctx.beginPath();
    cola.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
  }

  // Elige la vista según la dirección (mismo orden que tenía ave.png)
  function dibujarAve(x, y, direccion) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(ESCALA, ESCALA);

    ctx.strokeStyle = COLOR.contorno;
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (direccion === 'izquierda') {
      avePerfil();
    } else if (direccion === 'derecha') {
      ctx.translate(CUADRO, 0);
      ctx.scale(-1, 1); // reflejo horizontal del perfil
      avePerfil();
    } else if (direccion === 'arriba') {
      aveFrente();
    } else {
      aveEspalda();
    }

    ctx.restore();
  }

  // width y height: caja de colisión del ave (mismo tamaño que el dibujo en pantalla)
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

    dibujarAve(ave.x, ave.y, ave.direccion); // redibujo en cada fotograma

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
