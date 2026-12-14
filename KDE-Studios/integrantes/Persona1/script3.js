(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const TAU = Math.PI * 2;

  /* ---------- Elementos ---------- */
  const lienzo = $('av-lienzo');
  const ctx = lienzo.getContext('2d');
  const circulo = $('av-circulo');
  const archivo = $('av-archivo');
  const titulo = $('av-titulo');
  const estadoTxt = $('av-estado');
  const vacio = $('av-vacio');
  const progreso = $('av-progreso');
  const actual = $('av-actual');
  const total = $('av-total');
  const btnPausa = $('av-pausa');
  const volumen = $('av-volumen');
  const volValor = $('av-vol-valor');
  const btn8D = $('av-8d');
  const giro8D = $('av-giro');

  const ICONO_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>';
  const ICONO_PAUSA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14"/><path d="M16 5v14"/></svg>';

  /* ---------- Bandas de frecuencia ---------- */
  const BANDAS = [
    { id: 'agudos', min: 4000, max: 16000, color: '#27e1d6' },
    { id: 'medios', min: 250, max: 4000, color: '#a65cf2' },
    { id: 'graves', min: 20, max: 250, color: '#ff7a59' }
  ].map(b => ({
    ...b,
    nivel: 0,
    historia: new Array(90).fill(0),
    valor: $('v-' + b.id),
    barra: $('b-' + b.id),
    lienzo: $('h-' + b.id)
  }));
  const banda = id => BANDAS.find(b => b.id === id);

  /* ---------- Audio ---------- */
  const audio = new Audio();
  audio.preload = 'auto';

  let actx = null, analizador, panner, ganancia;
  let frecuencias, onda;
  let urlActual = null;
  let angulo = 0;          // posición del sonido 8D (radianes)
  let ultimo = 0;
  const espectro = new Float32Array(64); // barras del círculo (mitad, se refleja)
  let indicesEspectro = [];

  function iniciarAudio() {
    if (actx) return;
    actx = new (window.AudioContext || window.webkitAudioContext)();
    const fuente = actx.createMediaElementSource(audio);

    analizador = actx.createAnalyser();
    analizador.fftSize = 2048;
    analizador.smoothingTimeConstant = 0.8;

    // Panner HRTF: mueve el sonido alrededor de la cabeza (efecto 8D)
    panner = actx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1;
    panner.rolloffFactor = 1;

    ganancia = actx.createGain();
    ganancia.gain.value = volumen.value / 100;

    fuente.connect(analizador);
    fuente.connect(panner);
    panner.connect(ganancia);
    ganancia.connect(actx.destination);

    frecuencias = new Uint8Array(analizador.frequencyBinCount);
    onda = new Uint8Array(analizador.fftSize);

    // Índices logarítmicos para las barras del círculo (40 Hz → 16 kHz)
    const hz = actx.sampleRate / analizador.fftSize;
    const desde = 40 / hz, hasta = Math.min(16000 / hz, frecuencias.length - 1);
    indicesEspectro = Array.from({ length: espectro.length + 1 }, (_, i) =>
      Math.round(desde * Math.pow(hasta / desde, i / espectro.length)));
  }

  function posicionar(x, y, z) {
    if (panner.positionX) {
      const t = actx.currentTime;
      panner.positionX.setTargetAtTime(x, t, 0.05);
      panner.positionY.setTargetAtTime(y, t, 0.05);
      panner.positionZ.setTargetAtTime(z, t, 0.05);
    } else {
      panner.setPosition(x, y, z);
    }
  }

  /* ---------- Cargar canción ---------- */
  function cargar(file) {
    if (!file) return;
    const esMp3 = file.type === 'audio/mpeg' || /\.mp3$/i.test(file.name);
    if (!esMp3) {
      estadoTxt.textContent = 'Ese archivo no es un MP3. Prueba con otra canción.';
      return;
    }
    iniciarAudio();
    if (urlActual) URL.revokeObjectURL(urlActual);
    urlActual = URL.createObjectURL(file);
    audio.src = urlActual;
    titulo.textContent = file.name.replace(/\.mp3$/i, '');
    vacio.hidden = true;
    progreso.disabled = false;
    btnPausa.disabled = false;
    reproducir();
  }

  function reproducir() {
    if (!actx) return;
    actx.resume();
    audio.play().catch(() => {
      estadoTxt.textContent = 'Pulsa «Reanudar» para empezar.';
      marcarBoton();
    });
  }

  archivo.addEventListener('change', () => cargar(archivo.files[0]));

  // Arrastrar y soltar sobre el círculo
  ['dragenter', 'dragover'].forEach(ev => circulo.addEventListener(ev, e => {
    e.preventDefault();
    circulo.classList.add('arrastrando');
  }));
  ['dragleave', 'drop'].forEach(ev => circulo.addEventListener(ev, e => {
    e.preventDefault();
    circulo.classList.remove('arrastrando');
  }));
  circulo.addEventListener('drop', e => cargar(e.dataTransfer.files[0]));

  /* ---------- Controles ---------- */
  function marcarBoton() {
    const pausado = audio.paused;
    btnPausa.innerHTML = (pausado ? ICONO_PLAY + 'Reanudar' : ICONO_PAUSA + 'Pausar');
    btnPausa.setAttribute('aria-label', pausado ? 'Reanudar canción' : 'Pausar canción');
  }

  btnPausa.addEventListener('click', () => {
    if (audio.paused) reproducir();
    else audio.pause();
  });

  audio.addEventListener('play', () => {
    marcarBoton();
    estadoTxt.textContent = btn8D.getAttribute('aria-pressed') === 'true'
      ? 'Sonando en 8D · usa audífonos'
      : 'Sonando en estéreo normal';
  });
  audio.addEventListener('pause', () => {
    marcarBoton();
    if (!audio.ended) estadoTxt.textContent = 'En pausa';
  });
  audio.addEventListener('ended', () => {
    estadoTxt.textContent = 'Fin de la canción. Pulsa «Reanudar» para escucharla otra vez.';
  });

  const formato = s => {
    if (!isFinite(s)) return '0:00';
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  };

  let arrastrandoProgreso = false;
  audio.addEventListener('loadedmetadata', () => { total.textContent = formato(audio.duration); });
  audio.addEventListener('timeupdate', () => {
    actual.textContent = formato(audio.currentTime);
    if (!arrastrandoProgreso && audio.duration) {
      progreso.value = Math.round((audio.currentTime / audio.duration) * 1000);
    }
  });
  progreso.addEventListener('input', () => {
    arrastrandoProgreso = true;
    actual.textContent = formato((progreso.value / 1000) * audio.duration);
  });
  progreso.addEventListener('change', () => {
    if (audio.duration) audio.currentTime = (progreso.value / 1000) * audio.duration;
    arrastrandoProgreso = false;
  });

  volumen.addEventListener('input', () => {
    volValor.textContent = volumen.value + '%';
    if (ganancia) ganancia.gain.setTargetAtTime(volumen.value / 100, actx.currentTime, 0.02);
  });

  btn8D.addEventListener('click', () => {
    const activo = btn8D.getAttribute('aria-pressed') !== 'true';
    btn8D.setAttribute('aria-pressed', String(activo));
    if (!audio.paused) {
      estadoTxt.textContent = activo ? 'Sonando en 8D · usa audífonos' : 'Sonando en estéreo normal';
    }
  });

  /* ---------- Análisis ---------- */
  function energia(min, max) {
    const hz = actx.sampleRate / analizador.fftSize;
    const i0 = Math.max(1, Math.floor(min / hz));
    const i1 = Math.min(frecuencias.length - 1, Math.ceil(max / hz));
    let suma = 0;
    for (let i = i0; i <= i1; i++) suma += frecuencias[i];
    return suma / ((i1 - i0 + 1) * 255);
  }

  function analizar(t) {
    if (actx) {
      analizador.getByteFrequencyData(frecuencias);
      analizador.getByteTimeDomainData(onda);
      BANDAS.forEach(b => {
        // los agudos suelen tener menos energía: se realzan un poco
        const realce = b.id === 'agudos' ? 1.8 : b.id === 'medios' ? 1.25 : 1;
        const v = Math.min(1, energia(b.min, b.max) * realce);
        b.nivel += (v - b.nivel) * 0.3;
      });
      for (let k = 0; k < espectro.length; k++) {
        const a = indicesEspectro[k], z = Math.max(a + 1, indicesEspectro[k + 1]);
        let s = 0;
        for (let i = a; i < z; i++) s += frecuencias[i];
        espectro[k] = s / ((z - a) * 255);
      }
    } else {
      // Animación de espera antes de cargar música
      for (let k = 0; k < espectro.length; k++) {
        espectro[k] = 0.06 + 0.05 * Math.sin(t * 2 + k * 0.35);
      }
    }
    BANDAS.forEach(b => {
      b.historia.push(b.nivel);
      b.historia.shift();
    });
  }

  /* ---------- Dibujo ---------- */
  function ajustar(c) {
    const r = c.getBoundingClientRect();
    const d = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * d));
    const h = Math.max(1, Math.round(r.height * d));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return { w, h, d };
  }

  function lineal(g, x0, y0, x1, y1, colores) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    colores.forEach((c, i) => gr.addColorStop(i / (colores.length - 1), c));
    return gr;
  }

  function dibujarCirculo(t) {
    const { w, h } = ajustar(lienzo);
    ctx.clearRect(0, 0, w, h);
    const S = Math.min(w, h), cx = w / 2, cy = h / 2;
    const graves = banda('graves').nivel;
    const medios = banda('medios').nivel;
    const ocho = btn8D.getAttribute('aria-pressed') === 'true';

    // Resplandor que late con los graves
    const brillo = ctx.createRadialGradient(cx, cy, S * 0.1, cx, cy, S * 0.55);
    brillo.addColorStop(0, `rgba(124,77,255,${0.2 + graves * 0.4})`);
    brillo.addColorStop(1, 'rgba(124,77,255,0)');
    ctx.fillStyle = brillo;
    ctx.fillRect(0, 0, w, h);

    // Barras radiales (espectro reflejado)
    const R = S * 0.2 * (1 + graves * 0.12);
    const largoMax = S * 0.17;
    const mitad = espectro.length, N = mitad * 2;
    const giro = t * 0.05;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, S * 0.009);
    for (let i = 0; i < N; i++) {
      const k = i < mitad ? i : N - 1 - i;
      const v = espectro[k];
      const a = (i / N) * TAU - Math.PI / 2 + giro;
      const r1 = R + S * 0.025;
      const r2 = r1 + S * 0.008 + v * largoMax;
      const tono = 185 + (k / mitad) * 85; // de cian a violeta
      ctx.strokeStyle = `hsla(${tono}, 95%, ${55 + v * 20}%, ${0.5 + v * 0.5})`;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }

    // Planeta central
    const rp = R * 0.85;
    ctx.save();
    ctx.shadowColor = 'rgba(60,190,255,.6)';
    ctx.shadowBlur = S * 0.04 * (1 + graves * 1.5);
    ctx.beginPath();
    ctx.arc(cx, cy, rp, 0, TAU);
    ctx.fillStyle = lineal(ctx, cx - rp * 0.8, cy - rp * 0.9, cx + rp * 0.8, cy + rp * 0.9, ['#2bf5ff', '#2f7cf2', '#7b3df0']);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rp, 0, TAU);
    ctx.clip();
    const luz = ctx.createRadialGradient(cx - rp * 0.4, cy - rp * 0.45, rp * 0.05, cx, cy, rp * 1.1);
    luz.addColorStop(0, 'rgba(255,255,255,.3)');
    luz.addColorStop(0.55, 'rgba(255,255,255,0)');
    luz.addColorStop(1, 'rgba(10,0,60,.25)');
    ctx.fillStyle = luz;
    ctx.fillRect(cx - rp, cy - rp, rp * 2, rp * 2);
    ctx.restore();

    // Onda de la canción alrededor del planeta
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = Math.max(1.5, S * 0.004);
    ctx.beginPath();
    const M = 180;
    for (let i = 0; i <= M; i++) {
      const muestra = onda ? (onda[Math.floor((i % M) / M * onda.length)] - 128) / 128 : 0;
      const r = rp * (0.92 + muestra * (0.25 + medios * 0.2));
      const a = (i / M) * TAU - Math.PI / 2;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();

    // Órbita 8D: muestra dónde está el sonido (arriba = frente)
    const ro = S * 0.45;
    ctx.save();
    ctx.setLineDash([S * 0.002, S * 0.014]);
    ctx.lineDashOffset = -t * 20;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, S * 0.005);
    ctx.strokeStyle = `rgba(255,255,255,${ocho ? 0.75 : 0.25})`;
    ctx.beginPath();
    ctx.arc(cx, cy, ro, 0, TAU);
    ctx.stroke();
    ctx.restore();

    const ax = cx + Math.sin(angulo) * ro, ay = cy - Math.cos(angulo) * ro;
    ctx.save();
    ctx.shadowColor = '#27e1d6';
    ctx.shadowBlur = S * 0.03;
    ctx.fillStyle = ocho ? '#27e1d6' : 'rgba(255,255,255,.5)';
    ctx.beginPath();
    ctx.arc(ax, ay, S * (0.014 + graves * 0.008), 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.font = `800 ${Math.round(S * 0.028)}px Montserrat, "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('8D', ax, ay - S * 0.04);
  }

  function dibujarBanda(b) {
    const pct = Math.round(b.nivel * 100);
    b.valor.textContent = pct + '%';
    b.barra.style.width = pct + '%';

    const g = b.lienzo.getContext('2d');
    const { w, h } = ajustar(b.lienzo);
    g.clearRect(0, 0, w, h);
    const n = b.historia.length;
    g.beginPath();
    g.moveTo(0, h);
    b.historia.forEach((v, i) => g.lineTo((i / (n - 1)) * w, h - v * h * 0.95));
    g.lineTo(w, h);
    g.closePath();
    const relleno = g.createLinearGradient(0, 0, 0, h);
    relleno.addColorStop(0, b.color + 'aa');
    relleno.addColorStop(1, b.color + '00');
    g.fillStyle = relleno;
    g.fill();

    g.beginPath();
    b.historia.forEach((v, i) => {
      const x = (i / (n - 1)) * w, y = h - v * h * 0.95;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    });
    g.strokeStyle = b.color;
    g.lineWidth = 2 * (window.devicePixelRatio || 1);
    g.stroke();
  }

  /* ---------- Bucle ---------- */
  function bucle(ms) {
    const t = ms / 1000;
    const dt = Math.min(0.1, t - ultimo);
    ultimo = t;

    analizar(t);

    const ocho = btn8D.getAttribute('aria-pressed') === 'true';
    if (ocho && !audio.paused) angulo = (angulo + dt * giro8D.value * 0.15) % TAU;
    if (!ocho) angulo += (0 - (((angulo + Math.PI) % TAU) - Math.PI)) * 0.1; // vuelve al frente
    if (actx) {
      if (ocho) posicionar(Math.sin(angulo), Math.sin(angulo * 0.5) * 0.25, -Math.cos(angulo));
      else posicionar(0, 0, -1);
    }

    dibujarCirculo(t);
    BANDAS.forEach(dibujarBanda);
    requestAnimationFrame(bucle);
  }

  marcarBoton();
  requestAnimationFrame(bucle);
})();