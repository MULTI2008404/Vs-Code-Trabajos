
const canvas = document.getElementById('miCanvas');
const ctx = canvas.getContext('2d');
const marcadorRebotes = document.getElementById('rebotes');
const marcadorEsquinas = document.getElementById('esquinas');

const colores = ['#ff2d95', '#00e5ff', '#ffe600', '#39ff14', '#ff7a00', '#9b5cff', '#ffffff'];

// Figuras del logo (cuadrícula de 200 x 100)
const letraD = new Path2D(
    'M0 0H34C54 0 62 14 62 31C62 48 54 62 34 62H0Z ' +
    'M16 14V48H32C43 48 46 40 46 31C46 22 43 14 32 14Z'
);
const letraV = new Path2D('M0 0H20L33 40L46 0H66L43 62H23Z');

const disco = new Path2D();
disco.moveTo(200, 84);
disco.ellipse(100, 84, 100, 15, 0, 0, Math.PI * 2);
disco.closePath();
disco.moveTo(115, 84);
disco.ellipse(100, 84, 15, 5, 0, 0, Math.PI * 2);
disco.closePath();

// Tamaño y movimiento
const escala = 0.8;
const ancho = 200 * escala;
const alto = 100 * escala;

let x = Math.random() * (canvas.width - ancho);
let y = Math.random() * (canvas.height - alto);
let vx = 180 * (Math.random() < 0.5 ? -1 : 1); // píxeles por segundo
let vy = 135 * (Math.random() < 0.5 ? -1 : 1);

let indiceColor = 0;
let rebotes = 0;
let esquinas = 0;
let pausado = false;
let ultimo = null;
let anillo = 0;
let anilloX = 0;
let anilloY = 0;
let anilloColor = colores[0];

function dibujarLogo() {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(escala, escala);
    ctx.fillStyle = colores[indiceColor];

    ctx.fill(letraD, 'evenodd');

    ctx.save();
    ctx.translate(66, 0);
    ctx.fill(letraV);
    ctx.restore();

    ctx.save();
    ctx.translate(138, 0);
    ctx.fill(letraD, 'evenodd');
    ctx.restore();

    ctx.fill(disco, 'evenodd');
    ctx.restore();
}

function dibujarAnillo() {
    if (anillo <= 0) return;
    ctx.save();
    ctx.globalAlpha = anillo;
    ctx.strokeStyle = anilloColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(anilloX, anilloY, (1 - anillo) * canvas.width * 0.6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
}

function animar(tiempo) {
    if (ultimo === null) ultimo = tiempo;
    const dt = Math.min((tiempo - ultimo) / 1000, 0.05);
    ultimo = tiempo;

    if (!pausado) {
        x += vx * dt;
        y += vy * dt;

        let rebotoX = false;
        let rebotoY = false;

        if (x <= 0) { x = 0; vx = Math.abs(vx); rebotoX = true; }
        else if (x + ancho >= canvas.width) { x = canvas.width - ancho; vx = -Math.abs(vx); rebotoX = true; }

        if (y <= 0) { y = 0; vy = Math.abs(vy); rebotoY = true; }
        else if (y + alto >= canvas.height) { y = canvas.height - alto; vy = -Math.abs(vy); rebotoY = true; }

        if (rebotoX || rebotoY) {
            rebotes++;
            indiceColor = (indiceColor + 1) % colores.length;
            marcadorRebotes.textContent = rebotes;

            if (rebotoX && rebotoY) {
                esquinas++;
                marcadorEsquinas.textContent = esquinas;
                anillo = 1;
                anilloX = x + ancho / 2;
                anilloY = y + alto / 2;
                anilloColor = colores[indiceColor];
            }
        }

        if (anillo > 0) anillo = Math.max(0, anillo - dt * 0.8);
    }

    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    dibujarAnillo();
    dibujarLogo();

    requestAnimationFrame(animar);
}

// Clic en el canvas o barra espaciadora para pausar
canvas.addEventListener('click', () => { pausado = !pausado; });
window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
        e.preventDefault();
        pausado = !pausado;
    }
});

requestAnimationFrame(animar);