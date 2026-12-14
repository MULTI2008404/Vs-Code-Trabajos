/* ==========================================================================
   Logo de partículas — fondo animado en bucle
   Cada ciclo:
     1. dispersas  · las partículas flotan sueltas por toda la pantalla
     2. juntar     · se reúnen en una nube central y forman el logo (lento)
     3. logo       · el logo se queda formado unos segundos
     4. deshacer   · el logo se deforma y las partículas vuelven a dispersarse
   …y se repite sin parar.
   Usa un <canvas id="logo-particulas"> si existe; si no, lo crea.
   ========================================================================== */
(() => {
  'use strict';

  /* ───────────── Ajustes ───────────── */
  const AJUSTES = {
    cantidad: 0,        // número de partículas; 0 = automático según la pantalla
    arranque: 1,        // s del ciclo en que empieza (así no hay que esperar)
    dispersas: 2.5,     // s flotando sueltas antes de juntarse
    juntar: 7,          // s que tardan en formar el logo (antes 2.8 s)
    logo: 4.5,          // s que el logo se queda formado
    deshacer: 6,        // s que tarda el logo en deformarse y dispersarse
    rellenoLogo: 0.45,  // opacidad del relleno sólido con el logo formado (0 = solo partículas)
    tamanoLogo: 0.765,  // ancho del logo como fracción del lado menor de la pantalla
    fps: 30,            // cuadros por segundo (30 ahorra batería en el celular)
    reiniciarConClic: true,
  };

  /* Silueta del logo vectorizada del último fotograma del video.
     w, h = tamaño en unidades del logo · p = polígonos [x1,y1,x2,y2,…] (relleno par-impar) */
  const LOGO = {"w":551.2,"h":498.4,"p":[[393.1,498.4,361.5,478.0,339.1,430.2,277.7,371.0,275.1,369.6,212.1,430.1,189.6,478.0,159.1,498.2,157.1,498.1,156.1,496.8,148.6,479.0,157.7,456.0,156.1,455.9,142.1,462.5,140.6,462.0,136.9,453.0,137.5,446.0,131.9,442.0,130.7,440.0,122.4,421.0,163.2,362.0,163.1,359.6,22.1,286.1,14.1,281.6,13.4,280.0,13.7,259.0,28.4,229.0,27.5,227.0,8.1,209.3,8.1,192.2,26.2,166.0,0.0,131.0,8.1,109.9,29.2,88.0,18.2,66.0,35.1,0.2,36.1,0.0,36.9,1.0,39.1,5.4,58.0,48.0,69.3,65.0,128.1,159.8,205.1,248.9,275.1,340.9,277.1,340.0,279.1,337.5,346.1,248.9,423.1,159.7,493.1,48.0,512.1,5.6,514.3,1.0,516.1,0.2,532.9,65.0,532.4,68.0,522.1,88.0,543.1,110.0,551.2,131.0,524.9,166.0,543.0,192.0,543.1,209.4,523.6,227.0,522.8,229.0,537.5,259.0,537.9,280.0,537.1,281.6,529.1,286.0,388.1,359.6,388.0,362.0,428.8,421.0,420.6,440.0,419.3,442.0,413.7,446.0,414.0,454.0,410.5,462.0,409.1,462.5,397.8,457.0,393.6,456.0,394.1,458.8,402.5,479.0,395.5,496.0],[125.4,176.0,56.1,64.0,39.1,27.6,38.1,28.2,35.0,58.0,36.1,62.0,96.1,152.5,100.1,156.8,116.4,170.0,124.1,176.1],[427.2,176.0,449.1,158.5,455.1,152.6,515.1,61.9,516.1,60.0,516.1,57.0,513.4,29.0,512.1,27.6,495.1,64.0,425.7,176.0],[130.2,222.0,75.5,164.0,46.0,128.0,42.0,122.0,35.5,101.0,34.1,100.1,19.9,121.0,20.1,123.4,102.1,210.6,104.1,212.2,122.3,220.0,129.1,222.5,130.1,222.7],[423.9,222.0,447.1,212.2,449.1,210.6,531.1,123.4,531.3,121.0,517.1,100.1,515.7,101.0,509.2,122.0,507.1,125.6,475.7,164.0,420.9,222.0,421.1,222.6],[141.4,257.0,140.0,255.0,48.1,196.3,33.1,177.6,32.1,176.9,30.4,179.0,23.7,196.0,24.7,198.0,112.1,254.3,126.1,256.2],[411.1,260.0,424.6,258.0,439.1,254.3,526.4,198.0,527.5,196.0,520.9,179.0,519.1,176.9,518.1,177.4,503.1,196.2,434.2,239.0,408.0,257.0,407.1,259.0,407.8,260.0],[142.9,310.0,157.1,308.7,158.1,308.0,157.1,306.6,52.1,254.3,39.1,239.1,38.1,239.1,29.9,263.0,28.8,268.0,30.1,269.7,132.1,309.7,136.1,310.6],[418.1,310.0,521.1,269.7,522.5,267.0,513.1,239.2,512.1,239.2,499.1,254.3,394.1,306.6,393.2,308.0,394.1,308.8,400.1,309.4,415.1,310.6],[276.1,337.6,273.7,336.0,251.9,302.0,252.1,299.0,296.1,298.9,299.1,299.0,299.8,300.0,299.3,302.0],[227.2,409.0,233.1,401.8,265.6,355.0,251.1,334.5,250.0,335.0,250.1,350.0,249.2,351.0,238.1,351.0,236.9,350.0,236.9,315.0,233.5,309.0,227.1,300.9,226.2,303.0,226.2,408.0],[324.2,409.0,325.0,407.0,325.0,303.0,324.1,301.0,321.9,303.0,285.6,355.0,300.1,375.7,301.3,374.0,301.1,361.0,302.0,359.0,313.1,358.9,314.1,360.0,314.4,396.0,322.5,408.0],[164.7,476.0,187.6,456.0,198.9,393.0,198.6,391.0,197.1,389.7,175.1,372.3,173.1,373.0,170.1,377.0,137.7,424.0,138.1,435.9,152.1,428.5,153.7,429.0,146.1,450.2,149.1,448.5,174.1,425.7,176.1,424.3,177.0,425.0,162.8,475.0,163.1,476.5],[299.1,410.9,254.1,410.9,252.1,410.8,251.4,410.0,271.9,377.0,274.6,373.0,276.1,372.5,299.1,408.0,299.7,410.0],[388.6,476.0,374.2,425.0,375.1,424.3,377.1,425.7,402.1,448.5,405.1,450.2,397.6,429.0,399.1,428.5,413.1,435.9,413.5,424.0,381.1,377.0,378.2,373.0,376.1,372.3,354.1,389.6,352.6,391.0,352.3,393.0,363.7,456.0,386.5,476.0,388.1,476.6]]};

  /* ───────────── Utilidades ───────────── */
  const TAU = Math.PI * 2;
  const acotar = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const suave = (a, b, x) => { const t = acotar((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const sinusoidal = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
  const gauss = () => {
    let u = 0;
    while (u === 0) u = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * Math.random());
  };

  const rutaLogo = new Path2D();
  for (const poli of LOGO.p) {
    rutaLogo.moveTo(poli[0], poli[1]);
    for (let i = 2; i < poli.length; i += 2) rutaLogo.lineTo(poli[i], poli[i + 1]);
    rutaLogo.closePath();
  }

  /* Momentos del ciclo */
  const T1 = AJUSTES.dispersas;            // empiezan a juntarse
  const T2 = T1 + AJUSTES.juntar;          // logo formado
  const T3 = T2 + AJUSTES.logo;            // empieza a deshacerse
  const CICLO = T3 + AJUSTES.deshacer;     // vuelve a empezar

  /* ───────────── Estado ───────────── */
  let canvas, ctx, color = '#fdb500';
  let W = 0, H = 0, ref = 0, dpr = 1, escala = 1, ox = 0, oy = 0;
  let capa, capaCtx, img, d32, bw = 1, bh = 1, colorPx = 0; // búfer de píxeles de las partículas
  let N = 0, nPeq = 0;
  let ax, ay, dx2, dy2, nbx, nby, lx, ly, retardo, fase, frec; // Float32Array por partícula
  let t0 = 0, raf = 0, ultimoCuadro = 0, cicloActual = 0;
  const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Puntos al azar dentro de la silueta: rasteriza el logo y elige celdas rellenas. */
  function celdasDelLogo() {
    const mw = 480;
    const mh = Math.round((mw * LOGO.h) / LOGO.w);
    const c = document.createElement('canvas');
    c.width = mw;
    c.height = mh;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.scale(mw / LOGO.w, mw / LOGO.w);
    g.fill(rutaLogo, 'evenodd');
    const d = g.getImageData(0, 0, mw, mh).data;
    const celdas = [];
    for (let i = 3; i < d.length; i += 4) if (d[i] > 127) celdas.push((i - 3) >> 2);
    return { celdas, mw, mh };
  }

  function rellenarAlAzar(x, y) {
    for (let i = 0; i < N; i++) { x[i] = Math.random(); y[i] = Math.random(); }
  }

  function crearParticulas() {
    const { celdas, mw, mh } = celdasDelLogo();
    N = AJUSTES.cantidad || Math.round(Math.min(30000, Math.max(9000, (W * H) / 40)));
    nPeq = Math.round(N * 0.7); // el resto se dibuja un poco más grande
    ax = new Float32Array(N); ay = new Float32Array(N);    // dónde empiezan (dispersas)
    dx2 = new Float32Array(N); dy2 = new Float32Array(N);  // a dónde se van al deshacerse
    nbx = new Float32Array(N); nby = new Float32Array(N);  // paso por la nube central
    lx = new Float32Array(N); ly = new Float32Array(N);    // lugar dentro del logo
    retardo = new Float32Array(N); fase = new Float32Array(N); frec = new Float32Array(N);
    rellenarAlAzar(ax, ay);
    rellenarAlAzar(dx2, dy2);
    for (let i = 0; i < N; i++) {
      nbx[i] = gauss() * 0.11;
      nby[i] = gauss() * 0.095;
      const c = celdas[(Math.random() * celdas.length) | 0];
      lx[i] = (((c % mw) + Math.random()) / mw) * LOGO.w;
      ly[i] = ((((c / mw) | 0) + Math.random()) / mh) * LOGO.h;
      retardo[i] = Math.random();
      fase[i] = Math.random() * TAU;
      frec[i] = 1.5 + Math.random() * 3; // vibración más lenta que el original
    }
  }

  /* Al terminar un ciclo, el punto de llegada pasa a ser el nuevo punto de partida. */
  function nuevoCiclo() {
    let tx = ax, ty = ay;
    ax = dx2; ay = dy2;
    dx2 = tx; dy2 = ty;
    rellenarAlAzar(dx2, dy2);
  }

  function medir() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ref = Math.min(W, H);
    escala = Math.min((AJUSTES.tamanoLogo * ref) / LOGO.w, (0.9 * H) / LOGO.h);
    ox = (W - LOGO.w * escala) / 2;
    oy = (H - LOGO.h * escala) / 2;

    // Las partículas se pintan en un búfer de píxeles (rápido) y se escalan al canvas.
    const q = Math.min(1, Math.sqrt(1.3e6 / (W * H)));
    bw = Math.max(1, Math.round(W * q));
    bh = Math.max(1, Math.round(H * q));
    capa = capa || document.createElement('canvas');
    capa.width = bw;
    capa.height = bh;
    capaCtx = capa.getContext('2d');
    img = capaCtx.createImageData(bw, bh);
    d32 = new Uint32Array(img.data.buffer);
  }

  /* Convierte cualquier color CSS a un entero RGBA para escribirlo directo en el búfer. */
  function colorAEntero(css) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d');
    g.fillStyle = css;
    g.fillRect(0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    return ((255 << 24) | (d[2] << 16) | (d[1] << 8) | d[0]) >>> 0;
  }

  /* ───────────── Dibujo (t = segundos dentro del ciclo) ───────────── */
  function dibujar(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = color;

    // Qué tan formado está el logo (0 sueltas → 1 formado)
    const formado = t < T3 ? suave(T1, T2, t) : 1 - suave(T3, CICLO, t);
    const aPart = 0.55 + 0.45 * formado;

    const espJ = AJUSTES.juntar * 0.32, movJ = AJUSTES.juntar - espJ;
    const espD = AJUSTES.deshacer * 0.32, movD = AJUSTES.deshacer - espD;
    const k = bw / W;              // de píxeles de pantalla a píxeles del búfer
    const vib = 0.012 * ref;       // vibración de grano
    const cx0 = W / 2, cy0 = H / 2;
    const deshaciendo = t >= T3;

    d32.fill(0);
    for (let i = 0; i < N; i++) {
      let u, s, r, x, y, amp, giro;
      const tx = ox + lx[i] * escala, ty = oy + ly[i] * escala;
      const bx = cx0 + nbx[i] * ref, by = cy0 + nby[i] * ref;

      if (!deshaciendo) {
        // dispersas → nube central → logo
        u = acotar((t - T1 - retardo[i] * espJ) / movJ);
        s = sinusoidal(u); r = 1 - s;
        const sx = ax[i] * W, sy = ay[i] * H;
        x = r * r * sx + 2 * r * s * bx + s * s * tx;
        y = r * r * sy + 2 * r * s * by + s * s * ty;
        giro = 0.7;
        amp = vib * Math.max(r, 0.05);
      } else {
        // logo → nube central → nuevas posiciones dispersas
        u = acotar((t - T3 - (1 - retardo[i]) * espD) / movD);
        s = sinusoidal(u); r = 1 - s;
        const ex = dx2[i] * W, ey = dy2[i] * H;
        x = r * r * tx + 2 * r * s * bx + s * s * ex;
        y = r * r * ty + 2 * r * s * by + s * s * ey;
        giro = -0.7;
        amp = vib * Math.max(s, 0.05);
      }

      if (u > 0 && u < 1) {
        // remolino suave alrededor del centro mientras viajan
        const a = giro * Math.sin(Math.PI * s);
        const ca = Math.cos(a), sa = Math.sin(a);
        const ddx = x - cx0, ddy = y - cy0;
        x = cx0 + ddx * ca - ddy * sa;
        y = cy0 + ddx * sa + ddy * ca;
      }
      x += Math.sin(t * frec[i] + fase[i]) * amp;
      y += Math.cos(t * frec[i] * 0.83 + fase[i] * 1.9) * amp;

      const px = (x * k) | 0, py = (y * k) | 0;
      if (px < 0 || py < 0 || px >= bw - 1 || py >= bh - 1) continue;
      const p = py * bw + px;
      d32[p] = colorPx;
      if (i >= nPeq) { d32[p + 1] = colorPx; d32[p + bw] = colorPx; d32[p + bw + 1] = colorPx; } // grano grande: 2×2
    }
    capaCtx.putImageData(img, 0, 0);
    ctx.globalAlpha = aPart;
    ctx.drawImage(capa, 0, 0, W, H);

    // Relleno sólido suave mientras el logo está formado
    const aSolido = AJUSTES.rellenoLogo * suave(T2 - 1, T2 + 0.8, t) * (1 - suave(T3 - 0.6, T3 + 0.6, t));
    if (aSolido > 0.003) {
      ctx.globalAlpha = aSolido;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(escala, escala);
      ctx.fill(rutaLogo, 'evenodd');
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function cuadro(ahora) {
    raf = requestAnimationFrame(cuadro);
    if (ahora - ultimoCuadro < 1000 / AJUSTES.fps - 2) return; // limita los cuadros por segundo
    ultimoCuadro = ahora;

    const T = (ahora - t0) / 1000;
    const n = Math.floor(T / CICLO);
    if (n !== cicloActual) { cicloActual = n; nuevoCiclo(); }
    dibujar(T - n * CICLO);
  }

  function reproducir() {
    cancelAnimationFrame(raf);
    t0 = performance.now() - AJUSTES.arranque * 1000;
    cicloActual = 0;
    raf = requestAnimationFrame(cuadro);
  }

  /* ───────────── Arranque ───────────── */
  function iniciar() {
    canvas = document.getElementById('logo-particulas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'logo-particulas';
      document.body.appendChild(canvas);
    }
    if (canvas.getAttribute('aria-hidden') !== 'true') {
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Logo de alas doradas que se forma a partir de partículas');
    }
    ctx = canvas.getContext('2d');
    color = getComputedStyle(canvas).getPropertyValue('--color-particula').trim() || color;
    colorPx = colorAEntero(color);

    medir();
    crearParticulas();

    window.addEventListener('resize', () => {
      medir();
      if (sinMovimiento) dibujar(T2 + 1);
    });
    if (AJUSTES.reiniciarConClic) canvas.addEventListener('click', reproducir);

    if (sinMovimiento) dibujar(T2 + 1); // sin animación: se muestra el logo formado y quieto
    else reproducir();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
