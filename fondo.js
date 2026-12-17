/* ==========================================================
   Fondo vivo: pintura que sigue al mouse sobre un mapa de
   curvas de nivel, con colores que amanecen al bajar.

   Es una simulación de fluidos en WebGL2 (método "stable
   fluids": advección, divergencia, presión) escrita a mano.
   - El mouse o el dedo empujan el fluido y dejan pintura.
   - La pintura queda pegada a la página: se mueve con el scroll.
   - Cada sección tiene su paleta y se mezclan en el camino.
   - Si la placa no da, baja la calidad sola.
   Sin WebGL2 queda un color liso que cambia por sección.
   ========================================================== */
(() => {
    const raiz = document.documentElement;
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lienzo = document.querySelector('.fondo');

    /* ---------- Paletas: de la noche al amanecer ----------
       [fondo profundo, fondo medio, pintura A, pintura B, acento para textos] */
    const PALETAS = [
        ['#inicio',    '#0A0B1E', '#2A1F6B', '#7A5CFF', '#FF4FA3', '#B9ADFF'], // noche
        ['#sobre-mi',  '#1A0A33', '#5A1E86', '#E0409F', '#7A5CFF', '#E6B0FF'], // madrugada
        ['#proyectos', '#04202A', '#0B5A66', '#14B8A6', '#2F7BFF', '#7FE9DC'], // lago
        ['#vivo',      '#2A0A26', '#84205E', '#FF5A7A', '#FF9A3D', '#FFB3D2'], // aurora
        ['#stack',     '#06231A', '#135C40', '#2FBF71', '#19A7C4', '#8FEBB4'], // sierras
        ['#recorrido', '#2B0D17', '#8C2A3C', '#FF6A3D', '#E0409F', '#FFB8A3'], // primer sol
        ['#contacto',  '#2E0F06', '#A83E16', '#FFB02E', '#FF4F6D', '#FFD08A'], // amanecer
    ].map(([sel, ...hex]) => ({ el: document.querySelector(sel), hex, rgb: hex.slice(0, 4).map(aRgb) }));

    function aRgb(h) {
        const n = parseInt(h.slice(1), 16);
        return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
    }
    const mezclar = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

    // Qué colores van según lo que hay en el centro de la pantalla
    let seccion = -1;
    const colores = { c: PALETAS[0].rgb, sol: 0 };
    function actualizarColores() {
        const alto = innerHeight;
        let c = PALETAS[0].rgb, actual = 0, sol = 0;
        for (let i = 1; i < PALETAS.length; i++) {
            const borde = PALETAS[i].el.getBoundingClientRect().top;
            const t = suave(alto * 0.95, alto * 0.2, borde);
            if (t <= 0) break;
            c = c.map((col, k) => mezclar(col, PALETAS[i].rgb[k], t));
            if (t > 0.5) actual = i;
            if (i === PALETAS.length - 1) sol = t;
        }
        colores.c = c;
        colores.sol = sol;
        if (actual === seccion) return false;
        const primera = seccion === -1;
        seccion = actual;
        raiz.style.setProperty('--acento', PALETAS[actual].hex[4]);
        return !primera;
    }

    function soloColor() {
        // sin WebGL2: color liso por sección
        lienzo?.remove();
        const pintar = () => {
            actualizarColores();
            const [r, g, b] = mezclar(colores.c[0], colores.c[1], 0.35).map((v) => Math.round(v * 255));
            raiz.style.backgroundColor = `rgb(${r}, ${g}, ${b})`;
        };
        pintar();
        addEventListener('scroll', pintar, { passive: true });
        addEventListener('resize', pintar);
        window.fondo = { pausar() {}, seguir() {} };
    }

    const gl = lienzo?.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) { soloColor(); return; }

    /* ---------- Shaders ---------- */
    const VERT = `#version 300 es
    in vec2 p; out vec2 uv;
    void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
    const CAB = `#version 300 es
    precision highp float; precision highp sampler2D;
    in vec2 uv; out vec4 o;`;

    const FRAG = {
        // agrega una gota alrededor de un punto: la velocidad se suma; el color
        // tapa al anterior, como pintura (sumándolo, los colores se iban a gris)
        gota: `${CAB}
        uniform sampler2D tex; uniform vec2 punto; uniform vec3 valor; uniform float radio, aspecto, tapa;
        void main() {
            vec2 d = uv - punto; d.x *= aspecto;
            vec3 base = texture(tex, uv).rgb; float g = exp(-dot(d, d) / radio);
            o = vec4(tapa > 0. ? mix(base, valor, g * tapa) : clamp(base + g * valor, -900., 900.), 1.);
        }`,
        // mueve un campo siguiendo la velocidad; "corre" lo pega al scroll
        advectar: `${CAB}
        uniform sampler2D vel, tex; uniform vec2 texel; uniform float dt, perdida, corre;
        void main() {
            vec2 c = uv - dt * texture(vel, uv).xy * texel - vec2(0., corre);
            float dentro = step(0., c.y) * step(c.y, 1.) * step(0., c.x) * step(c.x, 1.);
            o = vec4(dentro * texture(tex, c).rgb / (1. + perdida * dt), 1.);
        }`,
        divergencia: `${CAB}
        uniform sampler2D vel; uniform vec2 texel;
        void main() {
            float l = texture(vel, uv - vec2(texel.x, 0.)).x, r = texture(vel, uv + vec2(texel.x, 0.)).x;
            float b = texture(vel, uv - vec2(0., texel.y)).y, t = texture(vel, uv + vec2(0., texel.y)).y;
            o = vec4(.5 * (r - l + t - b), 0., 0., 1.);
        }`,
        presion: `${CAB}
        uniform sampler2D pre, dive; uniform vec2 texel;
        void main() {
            float l = texture(pre, uv - vec2(texel.x, 0.)).x, r = texture(pre, uv + vec2(texel.x, 0.)).x;
            float b = texture(pre, uv - vec2(0., texel.y)).x, t = texture(pre, uv + vec2(0., texel.y)).x;
            o = vec4((l + r + b + t - texture(dive, uv).x) * .25, 0., 0., 1.);
        }`,
        // resta el gradiente de presión y suma remolinos
        proyectar: `${CAB}
        uniform sampler2D pre, vel; uniform vec2 texel; uniform float remolino, dt;
        float rot(vec2 c) {
            return texture(vel, c + vec2(texel.x, 0.)).y - texture(vel, c - vec2(texel.x, 0.)).y
                 - texture(vel, c + vec2(0., texel.y)).x + texture(vel, c - vec2(0., texel.y)).x;
        }
        void main() {
            float l = texture(pre, uv - vec2(texel.x, 0.)).x, r = texture(pre, uv + vec2(texel.x, 0.)).x;
            float b = texture(pre, uv - vec2(0., texel.y)).x, t = texture(pre, uv + vec2(0., texel.y)).x;
            vec2 v = texture(vel, uv).xy - vec2(r - l, t - b) * .5;
            vec2 f = .5 * vec2(abs(rot(uv + vec2(0., texel.y))) - abs(rot(uv - vec2(0., texel.y))),
                               abs(rot(uv - vec2(texel.x, 0.))) - abs(rot(uv + vec2(texel.x, 0.))));
            f = f / (length(f) + 1e-4) * rot(uv) * remolino;
            o = vec4(clamp(v + f * dt, -900., 900.), 0., 1.);
        }`,
        // imagen final: terreno + curvas de nivel + pintura con relieve
        final: `${CAB}
        uniform sampler2D tinta; uniform vec2 texel, res; uniform vec3 c0, c1, c2, c3;
        uniform float t, corrida, sol;
        vec3 perm(vec3 x) { return mod((x * 34. + 1.) * x, 289.); }
        float ruido(vec2 v) { // simplex 2D
            const vec4 C = vec4(.211324865405187, .366025403784439, -.577350269189626, .024390243902439);
            vec2 i = floor(v + dot(v, C.yy)), x0 = v - i + dot(i, C.xx);
            vec2 i1 = x0.x > x0.y ? vec2(1., 0.) : vec2(0., 1.);
            vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1; i = mod(i, 289.);
            vec3 p = perm(perm(i.y + vec3(0., i1.y, 1.)) + i.x + vec3(0., i1.x, 1.));
            vec3 m = max(.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.);
            m *= m; m *= m;
            vec3 x = 2. * fract(p * C.www) - 1., h = abs(x) - .5, a0 = x - floor(x + .5);
            m *= 1.79284291400159 - .85373472095314 * (a0 * a0 + h * h);
            return 130. * dot(m, vec3(a0.x * x0.x + h.x * x0.y, a0.yz * x12.xz + h.yz * x12.yw));
        }
        void main() {
            vec2 asp = vec2(res.x / res.y, 1.);
            vec3 tin = texture(tinta, uv).rgb;
            float carga = max(tin.r, max(tin.g, tin.b));

            // terreno: ruido deformado que sube donde hay pintura
            vec2 q = uv * asp * 1.15; q.y -= corrida * .45;
            vec2 w = vec2(ruido(q * .7 + t * .02), ruido(q * .7 + vec2(5.2, 1.3) - t * .016));
            float alto = ruido(q * .62 + w * .42 + t * .01) * .7 + ruido(q * 1.5 - w * .3) * .2;
            float relieve = alto + carga * .55;

            vec3 col = mix(c0, c1, smoothstep(-.55, .95, alto));
            col = mix(col, c2, smoothstep(.35, 1.1, alto + w.x * .3) * .22);
            col = mix(col, c3, smoothstep(.3, 1.1, -alto + w.y * .4) * .12);

            // sol que asoma desde abajo en la última sección
            vec2 ds = (uv - vec2(.5, -.28 + sol * .16)) * asp;
            col += sol * (c2 * .75 * exp(-dot(ds, ds) * 3.2) + c3 * .25 * exp(-dot(ds, ds) * 1.1));

            // curvas de nivel
            float n = relieve * 7., ancho = fwidth(n);
            float linea = 1. - smoothstep(0., 1.4, abs(fract(n - .5) - .5) / max(ancho, 1e-4));
            linea *= 1. - smoothstep(.25, .7, ancho);
            col += mix(c2, vec3(1.), .35) * linea * (.1 + carga * .3);

            // pintura: con luz, como si tuviera espesor
            float l = length(texture(tinta, uv - vec2(texel.x, 0.)).rgb), r = length(texture(tinta, uv + vec2(texel.x, 0.)).rgb);
            float b = length(texture(tinta, uv - vec2(0., texel.y)).rgb), a = length(texture(tinta, uv + vec2(0., texel.y)).rgb);
            vec3 nor = normalize(vec3((l - r) * 1.6, (b - a) * 1.6, .55));
            float luz = clamp(dot(nor, normalize(vec3(-.4, .6, .8))), 0., 1.);
            float brillo = pow(luz, 22.) * smoothstep(.08, .5, carga) * .16;
            float cubre = smoothstep(.02, .75, carga);
            col = mix(col, tin / max(carga, 1e-3) * (.5 + .6 * luz), cubre * .88) + brillo;

            // tope de claridad para que el texto blanco se lea siempre
            vec3 lin = pow(max(col, 0.), vec3(2.2));
            float L = dot(lin, vec3(.2126, .7152, .0722)), tope = .115;
            lin *= L > tope * .6 ? (tope * .6 + tope * .4 * (1. - exp(-(L - tope * .6) / (tope * .4)))) / L : 1.;
            col = pow(lin, vec3(1. / 2.2));

            // tramado: evita las bandas en los degradés
            col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.;
            o = vec4(col, 1.);
        }`,
    };

    const prog = {};
    function compilar(tipo, src) {
        const s = gl.createShader(tipo);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
    }
    try {
        const vs = compilar(gl.VERTEX_SHADER, VERT);
        for (const [nombre, src] of Object.entries(FRAG)) {
            const p = gl.createProgram();
            gl.attachShader(p, vs);
            gl.attachShader(p, compilar(gl.FRAGMENT_SHADER, src));
            gl.bindAttribLocation(p, 0, 'p');
            gl.linkProgram(p);
            if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
            const u = {};
            for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
                const inf = gl.getActiveUniform(p, i);
                u[inf.name] = { loc: gl.getUniformLocation(p, inf.name), tipo: inf.type };
            }
            prog[nombre] = { p, u };
        }
    } catch (e) {
        console.warn('Fondo sin WebGL:', e.message);
        soloColor();
        return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    /* ---------- Texturas ---------- */
    function crearCampo(w, h) {
        const uno = () => {
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
            const fbo = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            gl.viewport(0, 0, w, h);
            gl.clearColor(0, 0, 0, 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
            return { tex, fbo };
        };
        let a = uno(), b = uno();
        return {
            w, h, texel: [1 / w, 1 / h],
            get lee() { return a; }, get escribe() { return b; },
            girar() { [a, b] = [b, a]; },
            borrar() { for (const c of [a, b]) { gl.deleteTexture(c.tex); gl.deleteFramebuffer(c.fbo); } },
        };
    }

    function dibujar(nombre, datos, destino) {
        const { p, u } = prog[nombre];
        gl.useProgram(p);
        let unidad = 0;
        for (const [k, v] of Object.entries(datos)) {
            const un = u[k];
            if (!un) continue;
            if (un.tipo === gl.SAMPLER_2D) {
                gl.activeTexture(gl.TEXTURE0 + unidad);
                gl.bindTexture(gl.TEXTURE_2D, v.lee.tex);
                gl.uniform1i(un.loc, unidad++);
            } else if (typeof v === 'number') gl.uniform1f(un.loc, v);
            else if (v.length === 2) gl.uniform2fv(un.loc, v);
            else gl.uniform3fv(un.loc, v);
        }
        if (destino) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, destino.escribe.fbo);
            gl.viewport(0, 0, destino.w, destino.h);
        } else {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, lienzo.width, lienzo.height);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        destino?.girar();
    }

    /* ---------- Calidad: baja sola si la placa no llega ---------- */
    const CALIDADES = [
        { sim: 144, tinta: 720, escala: 1.25, presion: 18 },
        { sim: 112, tinta: 480, escala: 0.85, presion: 12 },
        { sim: 72, tinta: 320, escala: 0.5, presion: 8 },
    ];
    let nivel = matchMedia('(pointer: coarse)').matches ? 1 : 0;
    let vel, pre, dive, tinta, aspecto = 1;
    function medir() {
        const q = CALIDADES[nivel], w = innerWidth, h = lienzo.clientHeight || innerHeight;
        const esc = Math.min(devicePixelRatio || 1, q.escala);
        const W = Math.round(w * esc), H = Math.round(h * esc);
        if (lienzo.width === W && lienzo.height === H && vel) return;
        lienzo.width = W;
        lienzo.height = H;
        aspecto = w / h;
        const tam = (base) => aspecto > 1 ? [Math.round(base * aspecto), base] : [base, Math.round(base / aspecto)];
        [vel, pre, dive, tinta].forEach((c) => c?.borrar());
        vel = crearCampo(...tam(q.sim));
        pre = crearCampo(...tam(q.sim));
        dive = crearCampo(...tam(q.sim));
        tinta = crearCampo(...tam(q.tinta));
    }

    /* ---------- Pincel ---------- */
    let mano = null;          // última posición del mouse o dedo
    const trazos = [];        // movimientos pendientes de dibujar
    let ultimoGesto = -1e9, turno = 0;
    const aUv = (x, y) => [x / innerWidth, 1 - y / innerHeight];

    function gota(x, y, vx, vy, color, fuerza, radio) {
        dibujar('gota', { tex: vel, punto: [x, y], valor: [vx, vy, 0], radio: radio * 1.4, aspecto, tapa: 0 }, vel);
        dibujar('gota', { tex: tinta, punto: [x, y], valor: color, radio, aspecto, tapa: Math.min(1, fuerza) }, tinta);
    }
    const colorPincel = (t) => mezclar(colores.c[2], colores.c[3], 0.5 + 0.5 * Math.sin(t * 0.9));

    function mover(x, y) {
        ultimoGesto = performance.now();
        if (mano) trazos.push([mano[0], mano[1], x, y]);
        mano = [x, y];
    }
    function salpicar(x, y) {
        const [u, v] = aUv(x, y), base = Math.random() * Math.PI * 2;
        for (let i = 0; i < 9; i++) {
            const a = base + (i / 9) * Math.PI * 2, f = 260 + Math.random() * 240, d = 0.012 + Math.random() * 0.02;
            gota(u + Math.cos(a) * d / aspecto, v + Math.sin(a) * d, Math.cos(a) * f, Math.sin(a) * f,
                colores.c[i % 2 ? 2 : 3], 0.55, 0.0006 + Math.random() * 0.001);
        }
    }
    // al entrar a otra sección entra una ola de pintura de su color
    function ola(baja) {
        const y = baja ? 0.04 : 0.96, dir = baja ? 1 : -1;
        for (let i = 0; i < 7; i++) {
            gota((i + 0.2 + Math.random() * 0.6) / 7, y, (Math.random() - 0.5) * 160, dir * (180 + Math.random() * 240),
                colores.c[i % 2 ? 2 : 3], 0.42, 0.004 + Math.random() * 0.005);
        }
    }

    if (!quieto) {
        addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') mover(e.clientX, e.clientY); }, { passive: true });
        document.addEventListener('pointerleave', () => { mano = null; });
        addEventListener('touchstart', (e) => { mano = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
        addEventListener('touchmove', (e) => mover(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
        addEventListener('touchend', () => { mano = null; }, { passive: true });
        addEventListener('pointerdown', (e) => { if (corriendo) salpicar(e.clientX, e.clientY); }, { passive: true });
    }

    /* ---------- Bucle ---------- */
    let corriendo = false, antes = 0, scrollAntes = scrollY, cuadro = 0;
    let suma = 0, muestras = 0, lentas = 0;

    function pintarFinal(t) {
        dibujar('final', {
            tinta, texel: tinta.texel, res: [lienzo.width, lienzo.height],
            c0: colores.c[0], c1: colores.c[1], c2: colores.c[2], c3: colores.c[3],
            t, corrida: scrollY / innerHeight, sol: colores.sol,
        }, null);
    }

    function paso(ahora) {
        if (!corriendo) return;
        cuadro = requestAnimationFrame(paso);
        const real = ahora - antes;
        antes = ahora;
        const dt = Math.min(real / 1000, 1 / 30), t = ahora / 1000;

        // medir rendimiento cada 50 cuadros
        if (real < 400) { suma += real; muestras++; }
        if (muestras === 50) {
            // dos tandas lentas seguidas (una sola puede ser la carga de la página)
            lentas = suma / muestras > 27 ? lentas + 1 : 0;
            if (lentas === 2 && nivel < CALIDADES.length - 1) { nivel++; lentas = 0; medir(); }
            suma = muestras = 0;
        }

        const dScroll = scrollY - scrollAntes;
        scrollAntes = scrollY;
        if (actualizarColores()) ola(dScroll >= 0);

        // trazos del mouse: se rellenan para que la línea no quede cortada
        for (const [x0, y0, x1, y1] of trazos.splice(0)) {
            const largo = Math.hypot(x1 - x0, y1 - y0), n = Math.min(6, Math.ceil(largo / 18));
            const [a, b] = aUv(x0, y0), [c, d] = aUv(x1, y1);
            const fuerza = Math.min(0.34, 0.1 + largo * 0.006) / Math.sqrt(n || 1);
            for (let i = 1; i <= n; i++) {
                const k = i / n;
                gota(a + (c - a) * k, b + (d - b) * k, (x1 - x0) * 7 / n, -(y1 - y0) * 7 / n, colorPincel(t), fuerza, 0.0011);
            }
        }
        // si nadie toca nada, un pincel lento dibuja solo
        if (ahora - ultimoGesto > 2600 && ++turno % 2 === 0) {
            const x = 0.5 + 0.42 * Math.sin(t * 0.31) * Math.cos(t * 0.13), y = 0.5 + 0.4 * Math.sin(t * 0.23 + 1.7);
            gota(x, y, 46 * Math.cos(t * 0.31), 46 * Math.cos(t * 0.23 + 1.7), colorPincel(t * 0.5), 0.07, 0.0022);
        }

        const corre = dScroll / innerHeight;
        dibujar('divergencia', { vel, texel: vel.texel }, dive);
        for (let i = 0; i < CALIDADES[nivel].presion; i++) dibujar('presion', { pre, dive, texel: pre.texel }, pre);
        dibujar('proyectar', { pre, vel, texel: vel.texel, remolino: 14, dt }, vel);
        dibujar('advectar', { vel, tex: vel, texel: vel.texel, dt, perdida: 0.9, corre }, vel);
        dibujar('advectar', { vel, tex: tinta, texel: vel.texel, dt, perdida: 0.55, corre }, tinta);
        pintarFinal(t);
    }

    function seguir() {
        if (quieto || corriendo || document.hidden) return;
        corriendo = true;
        antes = performance.now();
        scrollAntes = scrollY;
        suma = muestras = 0;
        cuadro = requestAnimationFrame(paso);
    }
    function pausar() { corriendo = false; cancelAnimationFrame(cuadro); trazos.length = 0; }

    actualizarColores();
    medir();
    pintarFinal(12);
    raiz.classList.add('con-fondo');
    let espera;
    addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => { medir(); pintarFinal(12); }, 150); });
    document.addEventListener('visibilitychange', () => { document.hidden ? pausar() : seguir(); });
    lienzo.addEventListener('webglcontextlost', () => { pausar(); raiz.classList.remove('con-fondo'); soloColor(); });

    if (quieto) {
        // menos movimiento: el mapa queda quieto y solo cambia de color con el scroll
        let pedido = false;
        addEventListener('scroll', () => {
            if (pedido) return;
            pedido = true;
            requestAnimationFrame(() => { pedido = false; actualizarColores(); pintarFinal(12); });
        }, { passive: true });
    }
    window.fondo = { pausar, seguir, get nivel() { return nivel; } };
    seguir();
})();
