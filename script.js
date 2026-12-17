/* ==========================================================
   Lucas Romo — interacciones y animaciones
   GSAP + ScrollTrigger + Lenis. Si no cargan o el usuario pidió
   menos movimiento, la página queda completa y estática.
   ========================================================== */

const raiz = document.documentElement;
const menosMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;
const conMouse = matchMedia('(pointer: fine)').matches;
const hayGsap = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
const animar = hayGsap && !menosMovimiento;
if (animar) raiz.classList.add('anim');

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
let lenis = null;

/* ---------- Reloj de Carlos Paz ---------- */
const reloj = $('#reloj');
const formatoHora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Cordoba' });
const actualizarReloj = () => { reloj.textContent = formatoHora.format(new Date()); };
actualizarReloj();
setInterval(actualizarReloj, 10000);

/* ---------- Partir textos ---------- */
function partirLetras(el) {
    const texto = el.textContent;
    el.textContent = '';
    return [...texto].map((ch) => {
        const s = document.createElement('span');
        s.className = 'letra';
        s.setAttribute('aria-hidden', 'true');
        s.textContent = ch;
        el.appendChild(s);
        return s;
    });
}
function partirPalabras(el, conMascara = true) {
    const texto = el.textContent.trim();
    const palabras = texto.split(/\s+/);
    const sup = el.querySelector('sup');
    el.setAttribute('aria-label', texto);
    el.textContent = '';
    const salida = palabras.map((p, i) => {
        const s = document.createElement('span');
        s.setAttribute('aria-hidden', 'true');
        if (conMascara) {
            const m = document.createElement('span');
            m.className = 'mascara';
            m.setAttribute('aria-hidden', 'true');
            s.textContent = p;
            m.appendChild(s);
            el.appendChild(m);
        } else {
            s.className = 'pal';
            s.textContent = p;
            el.appendChild(s);
        }
        if (i < palabras.length - 1) el.appendChild(document.createTextNode(' '));
        return s;
    });
    return { salida, sup };
}

/* ---------- Cielo estrellado del hero ---------- */
const lienzo = $('.hero__estrellas');
const ctx = lienzo.getContext('2d');
let estrellas = [], heroVisible = true, px = 0, py = 0;
function armarCielo() {
    const r = Math.min(devicePixelRatio || 1, 2);
    lienzo.width = lienzo.offsetWidth * r;
    lienzo.height = lienzo.offsetHeight * r;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    const n = Math.round((lienzo.offsetWidth * lienzo.offsetHeight) / 4200);
    estrellas = Array.from({ length: n }, () => ({
        x: Math.random() * lienzo.offsetWidth,
        y: Math.random() * lienzo.offsetHeight * 0.8,
        r: Math.random() * 1.3 + 0.2,
        z: Math.random() * 0.8 + 0.2,
        f: Math.random() * Math.PI * 2,
    }));
}
function dibujarCielo(t = 0) {
    const w = lienzo.offsetWidth, h = lienzo.offsetHeight;
    ctx.clearRect(0, 0, w, h);
    for (const e of estrellas) {
        const brillo = menosMovimiento ? 0.7 : 0.45 + 0.55 * Math.abs(Math.sin(t / 1400 + e.f));
        ctx.globalAlpha = brillo * e.z;
        ctx.fillStyle = e.z > 0.8 ? '#C9C2FF' : '#FFFFFF';
        ctx.beginPath();
        ctx.arc(e.x + px * e.z * 18, e.y + py * e.z * 12, e.r, 0, Math.PI * 2);
        ctx.fill();
    }
}
armarCielo();
dibujarCielo();
addEventListener('resize', () => { armarCielo(); dibujarCielo(); });
new IntersectionObserver(([e]) => { heroVisible = e.isIntersecting; }).observe($('.hero'));
if (!menosMovimiento) {
    if (conMouse) addEventListener('pointermove', (e) => {
        px = e.clientX / innerWidth - 0.5;
        py = e.clientY / innerHeight - 0.5;
    });
    (function bucleCielo(t) {
        if (heroVisible) dibujarCielo(t);
        requestAnimationFrame(bucleCielo);
    })(0);
}

/* ---------- Nombre con tipografía variable que reacciona al mouse ---------- */
const letrasNombre = $$('.hero__nombre [data-variable]').flatMap(partirLetras);
const REPOSO = { wght: 640, wdth: 80 };
const CERCA = { wght: 800, wdth: 100 };
const estado = letrasNombre.map(() => ({ ...REPOSO }));
const pintarLetra = (el, v) => { el.style.fontVariationSettings = `'wght' ${v.wght.toFixed(0)}, 'wdth' ${v.wdth.toFixed(1)}, 'opsz' 96`; };
letrasNombre.forEach((el, i) => pintarLetra(el, estado[i]));

if (!menosMovimiento && conMouse) {
    let mx = -9999, my = -9999;
    const hero = $('.hero');
    hero.addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; });
    hero.addEventListener('pointerleave', () => { mx = my = -9999; });
    (function bucle() {
        if (heroVisible) {
            const R = Math.max(innerWidth * 0.22, 220);
            letrasNombre.forEach((el, i) => {
                const r = el.getBoundingClientRect();
                const d = Math.hypot(mx - (r.left + r.width / 2), my - (r.top + r.height / 2));
                const t = Math.max(0, 1 - d / R);
                const k = t * t * (3 - 2 * t);
                estado[i].wght += (REPOSO.wght + (CERCA.wght - REPOSO.wght) * k - estado[i].wght) * 0.14;
                estado[i].wdth += (REPOSO.wdth + (CERCA.wdth - REPOSO.wdth) * k - estado[i].wdth) * 0.14;
                pintarLetra(el, estado[i]);
            });
        }
        requestAnimationFrame(bucle);
    })();
}

/* ---------- Detalle de proyecto ---------- */
const dialogo = $('.detalle');
let tarjetaAbierta = null;
function abrirProyecto(tarjeta) {
    tarjetaAbierta = tarjeta;
    dialogo.setAttribute('style', tarjeta.getAttribute('style'));
    $('#detalle-titulo').textContent = $('h3', tarjeta).textContent;
    const media = $('.proyecto__media', tarjeta).cloneNode(true);
    $$('img', media).forEach((img) => { img.loading = 'eager'; });
    $('.detalle__media').replaceChildren(media);
    $('.detalle__cuerpo').replaceChildren($('.proyecto__detalle', tarjeta).content.cloneNode(true));
    dialogo.showModal();
    dialogo.scrollTop = 0;
    lenis?.stop();
    window.fondo?.pausar(); // detrás del diálogo no se ve: que descanse la placa
}
function cerrarProyecto() { dialogo.close(); }
dialogo.addEventListener('close', () => { lenis?.start(); window.fondo?.seguir(); tarjetaAbierta = null; });
$('.detalle__cerrar').addEventListener('click', cerrarProyecto);
dialogo.addEventListener('click', (e) => { if (e.target === dialogo) cerrarProyecto(); });
$$('.proyecto').forEach((t) => $('.proyecto__abrir', t).addEventListener('click', () => abrirProyecto(t)));

/* ---------- Teclado de tecnologías ---------- */
const teclas = $$('.tecla');
const info = $('.tecla-info');
function elegirTecla(t) {
    teclas.forEach((k) => k.classList.toggle('activa', k === t));
    $('#tecla-nombre').textContent = t.dataset.nombre;
    $('#tecla-texto').textContent = t.dataset.texto;
    info.classList.remove('cambio');
    void info.offsetWidth; // reiniciar la animación
    info.classList.add('cambio');
}
teclas.forEach((t) => {
    t.addEventListener('pointerenter', () => { if (conMouse) elegirTecla(t); });
    t.addEventListener('focus', () => elegirTecla(t));
    t.addEventListener('click', () => elegirTecla(t));
});

/* ---------- Copiar mail ---------- */
const aviso = $('.aviso');
let timerAviso;
function avisar(texto) {
    aviso.textContent = texto;
    aviso.classList.add('visible');
    clearTimeout(timerAviso);
    timerAviso = setTimeout(() => aviso.classList.remove('visible'), 2200);
}
$('#copiar-mail').addEventListener('click', async (e) => {
    const mail = e.currentTarget.dataset.mail;
    try { await navigator.clipboard.writeText(mail); avisar('Mail copiado'); }
    catch { location.href = 'mailto:' + mail; }
});

/* ---------- Demo en vivo: pestañas ---------- */
const DEMOS = {
    barberia: { url: 'https://lucasromo.github.io/turnos-barberia/', img: 'images/demos/barberia-celu.webp' },
    padel: { url: 'https://lucasromo.github.io/turnero-padel/', img: 'images/demos/padel-celu.webp' },
    lomiteria: { url: 'https://lucasromo.github.io/comanda-lomiteria/', img: 'images/demos/lomiteria-celu.webp' },
    cabanas: { url: 'https://lucasromo.github.io/reserva-directa-cabanas/', img: 'images/demos/cabanas-celu.webp' },
};
const pestanas = $$('.pestanas button');
const marca = $('.pestanas__marca');
const iframe = $('#celu-iframe');
const enVivo = matchMedia('(min-width: 1081px)');
let demoActual = 'barberia', vivoVisible = false;

function moverMarca() {
    const b = pestanas.find((p) => p.dataset.demo === demoActual);
    marca.style.width = b.offsetWidth + 'px';
    marca.style.height = b.offsetHeight + 'px';
    marca.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
}
function cargarIframe() {
    if (!enVivo.matches) { iframe.hidden = true; iframe.removeAttribute('src'); return; }
    if (!vivoVisible) return;
    const url = DEMOS[demoActual].url;
    if (iframe.src === url) return;
    iframe.hidden = false;
    iframe.classList.remove('listo');
    iframe.src = url;
}
iframe.addEventListener('load', () => { if (iframe.getAttribute('src')) iframe.classList.add('listo'); });
function elegirDemo(n, enfocar = false) {
    if (n === demoActual) return;
    demoActual = n;
    pestanas.forEach((p) => {
        const si = p.dataset.demo === n;
        p.setAttribute('aria-selected', String(si));
        p.tabIndex = si ? 0 : -1;
        if (si && enfocar) p.focus();
    });
    $('#panel-vivo').setAttribute('aria-labelledby', 'tab-' + n);
    $$('.vivo__item').forEach((el) => el.classList.toggle('activo', el.dataset.demo === n));
    const d = DEMOS[n];
    $('#vivo-web').href = d.url;
    $('#vivo-panel').href = d.url + '#/admin';
    $('#celu-link').href = d.url;
    $('#celu-img').src = d.img;
    moverMarca();
    cargarIframe();
}
pestanas.forEach((p, i) => {
    p.addEventListener('click', () => elegirDemo(p.dataset.demo));
    p.addEventListener('keydown', (e) => {
        const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!dir) return;
        e.preventDefault();
        elegirDemo(pestanas[(i + dir + pestanas.length) % pestanas.length].dataset.demo, true);
    });
});
moverMarca();
document.fonts?.ready.then(moverMarca);
addEventListener('resize', moverMarca);
enVivo.addEventListener('change', cargarIframe);
new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) { vivoVisible = true; cargarIframe(); }
}, { rootMargin: '400px' }).observe($('#vivo'));

/* ==========================================================
   Lo que sigue necesita GSAP y movimiento permitido
   ========================================================== */
if (!animar) {
    $('.intro')?.remove();
    $$('.declaracion__texto').forEach((el) => partirPalabras(el, false));
} else {
    gsap.registerPlugin(ScrollTrigger);

    /* ---------- Scroll suave ---------- */
    if (typeof window.Lenis !== 'undefined') {
        lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
        lenis.on('scroll', ScrollTrigger.update);
        gsap.ticker.add((t) => lenis.raf(t * 1000));
        gsap.ticker.lagSmoothing(0);
        lenis.stop();
    }
    $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
        const destino = a.getAttribute('href');
        if (destino.length < 2 || !lenis) return;
        e.preventDefault();
        lenis.scrollTo(destino, { offset: -90, duration: 1.4 });
    }));

    /* ---------- Intro + entrada del hero ---------- */
    const titulos = $$('[data-revelar]').map((el) => {
        // el "(6)" de Proyectos se separa antes de partir y vuelve al final
        const sup = el.querySelector('sup');
        sup?.remove();
        const { salida } = partirPalabras(el);
        if (sup) {
            el.setAttribute('aria-label', el.getAttribute('aria-label') + ' ' + sup.textContent);
            el.appendChild(document.createTextNode(' '));
            const m = document.createElement('span');
            m.className = 'mascara';
            m.setAttribute('aria-hidden', 'true');
            const s = document.createElement('span');
            s.appendChild(sup);
            m.appendChild(s);
            el.appendChild(m);
            salida.push(s);
        }
        return { el, palabras: salida };
    });
    gsap.set(letrasNombre, { yPercent: 110 });
    gsap.set(['.hero__arriba', '.hero__abajo', '.barra'], { autoAlpha: 0, y: 16 });
    gsap.set('.hero__sierras', { yPercent: 30 });
    gsap.set('.hero__resplandor', { opacity: 0 });
    gsap.set('.intro', { clipPath: 'inset(0 0 0% 0)' });
    $('.intro').style.animation = 'none';

    const cuenta = { v: 0 };
    const intro = gsap.timeline({ onComplete: () => { $('.intro')?.remove(); lenis?.start(); } });
    intro
        .to(cuenta, { v: 100, duration: 1.3, ease: 'power2.inOut', onUpdate: () => { $('.intro__cuenta').textContent = Math.round(cuenta.v); } })
        .to('.intro__barra span', { scaleX: 1, duration: 1.3, ease: 'power2.inOut' }, 0)
        .to('.intro', { clipPath: 'inset(0 0 100% 0)', duration: 0.9, ease: 'expo.inOut' }, '+=0.1')
        .to('.hero__sierras', { yPercent: 0, duration: 1.6, ease: 'expo.out' }, '-=0.5')
        .to('.hero__resplandor', { opacity: 1, duration: 2, ease: 'power2.out' }, '<')
        .to(letrasNombre, { yPercent: 0, duration: 1.1, ease: 'expo.out', stagger: 0.045 }, '<0.1')
        .to(['.hero__arriba', '.hero__abajo', '.barra'], { autoAlpha: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.08 }, '-=0.8');

    if (!conMouse) {
        intro.add(() => {
            letrasNombre.forEach((el, i) => {
                const v = estado[i];
                gsap.timeline({ delay: i * 0.07 })
                    .to(v, { wght: CERCA.wght, wdth: CERCA.wdth, duration: 0.4, ease: 'sine.out', onUpdate: () => pintarLetra(el, v) })
                    .to(v, { wght: REPOSO.wght, wdth: REPOSO.wdth, duration: 0.6, ease: 'sine.inOut', onUpdate: () => pintarLetra(el, v) });
            });
        });
    }

    // Parallax del hero al bajar: las sierras de adelante se mueven más
    const hst = { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true };
    gsap.to('.hero__nombre', { yPercent: -18, ease: 'none', scrollTrigger: hst });
    gsap.to('.sierra--lejos', { y: -20, ease: 'none', scrollTrigger: hst });
    gsap.to('.sierra--media', { y: -50, ease: 'none', scrollTrigger: hst });
    gsap.to('.hero__resplandor', { opacity: 0.3, ease: 'none', scrollTrigger: hst });

    /* ---------- Títulos ---------- */
    titulos.forEach(({ el, palabras }) => {
        gsap.from(palabras, {
            yPercent: 105, duration: 1, ease: 'expo.out', stagger: 0.06,
            scrollTrigger: { trigger: el, start: 'top 88%' },
        });
    });

    /* ---------- Texto que se enciende ---------- */
    $$('.declaracion__texto').forEach((el) => {
        const { salida } = partirPalabras(el, false);
        gsap.to(salida, {
            opacity: 1, ease: 'none', stagger: 0.1,
            scrollTrigger: { trigger: el, start: 'top 80%', end: 'bottom 45%', scrub: true },
        });
    });

    /* ---------- Proyectos: entran en tanda ---------- */
    gsap.from('.proyecto', {
        y: 80, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.12,
        scrollTrigger: { trigger: '.grilla', start: 'top 85%' },
    });
    // al abrir el detalle, la imagen entra con un poco de escala
    dialogo.addEventListener('toggle', () => {
        if (!dialogo.open) return;
        gsap.from('.detalle__media .pm__panel', { x: 60, opacity: 0, duration: 0.9, ease: 'expo.out', delay: 0.1 });
        gsap.from('.detalle__media .pm__celu, .detalle__media .pm__ventana', { y: 80, opacity: 0, duration: 0.9, ease: 'expo.out', delay: 0.2 });
        gsap.from('.detalle__cuerpo li', { x: 20, opacity: 0, duration: 0.6, ease: 'power3.out', stagger: 0.06, delay: 0.25 });
    });

    /* ---------- Teclado: las teclas caen y se tipea una palabra ---------- */
    gsap.timeline({ scrollTrigger: { trigger: '.teclado', start: 'top 75%' } })
        .from('.tecla', {
            y: -140, opacity: 0, duration: 0.9, ease: 'bounce.out',
            stagger: { each: 0.045, from: 'random' },
        })
        .add(() => {
            // pulsa cada tecla en ola, como si alguien tipeara
            teclas.forEach((t, i) => {
                gsap.delayedCall(i * 0.06, () => t.classList.add('activa'));
                gsap.delayedCall(i * 0.06 + 0.14, () => { if (!t.matches(':hover')) t.classList.remove('activa'); });
            });
        }, '+=0.1');

    /* ---------- Línea de tiempo que se dibuja ---------- */
    const lt = $('.linea-tiempo');
    ScrollTrigger.create({
        trigger: lt, start: 'top 70%', end: 'bottom 60%', scrub: true,
        onUpdate: (s) => lt.style.setProperty('--progreso', s.progress.toFixed(3)),
    });
    gsap.from('.linea-tiempo li', {
        y: 24, opacity: 0, duration: 0.8, ease: 'power3.out', stagger: 0.12,
        scrollTrigger: { trigger: lt, start: 'top 75%' },
    });

    /* ---------- Link activo en la barra ---------- */
    $$('.barra__nav a').forEach((a) => {
        const sec = $(a.getAttribute('href'));
        if (!sec) return;
        ScrollTrigger.create({
            trigger: sec, start: 'top 50%', end: 'bottom 50%',
            onToggle: (s) => a.classList.toggle('actual', s.isActive),
        });
    });

    /* ---------- Botones magnéticos ---------- */
    if (conMouse) {
        $$('[data-magnetico]').forEach((b) => {
            const mx = gsap.quickTo(b, 'x', { duration: 0.5, ease: 'power3' });
            const my = gsap.quickTo(b, 'y', { duration: 0.5, ease: 'power3' });
            b.addEventListener('pointermove', (e) => {
                const r = b.getBoundingClientRect();
                mx((e.clientX - r.left - r.width / 2) * 0.3);
                my((e.clientY - r.top - r.height / 2) * 0.4);
            });
            b.addEventListener('pointerleave', () => { mx(0); my(0); });
        });
    }

    /* ---------- Cursor ---------- */
    if (conMouse) {
        const cursor = $('.cursor');
        const texto = $('.cursor__texto');
        const cx = gsap.quickTo(cursor, 'x', { duration: 0.35, ease: 'power3' });
        const cy = gsap.quickTo(cursor, 'y', { duration: 0.35, ease: 'power3' });
        addEventListener('pointermove', (e) => { cx(e.clientX); cy(e.clientY); cursor.classList.add('visible'); });
        document.addEventListener('pointerleave', () => cursor.classList.remove('visible'));
        $$('[data-cursor]').forEach((el) => {
            el.addEventListener('pointerenter', () => { texto.textContent = el.dataset.cursor; cursor.classList.add('grande'); });
            el.addEventListener('pointerleave', () => cursor.classList.remove('grande'));
        });
        iframe.addEventListener('pointerenter', () => cursor.classList.remove('visible'));
        dialogo.addEventListener('toggle', () => cursor.classList.remove('grande'));
    }

    addEventListener('load', () => ScrollTrigger.refresh());
}
