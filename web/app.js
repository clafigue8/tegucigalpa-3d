import * as THREE from 'three';
import { MapControls } from './lib/MapControls.js';
import { Relieve, Red, CLASES, NOMBRE_CLASE, SUPERFICIE, bytes, llano } from './red.js';
import * as M from './mundo.js';

const $ = i => document.getElementById(i), movil = matchMedia('(pointer:coarse)').matches, quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;
const el = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h); return e; };
const km = m => m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], fecha = a => a ? MES[a % 100 - 1] + ' 20' + String(Math.floor(a / 100)).padStart(2, '0') : 'sin dato';
const respira = () => new Promise(r => setTimeout(r, 16)), dice = async t => { $('estado').textContent = t; await respira(); };

// ---------- carga
const ARCH = ['relieve', 'nombres', 'resumen', 'lugares', 'edificios-forma', 'vias', 'edificios', 'montanas'], TOTAL = 10.6e6; let leido = 0;
async function lee(n) {
  const foto = n.endsWith('.jpg'), r = await fetch('datos/' + (foto ? n : n + '.json')); if (!r.ok) throw Error(n + ' ' + r.status);
  const l = r.body.getReader(), p = []; for (;;) { const { done, value } = await l.read(); if (done) break; p.push(value); leido += value.length; $('avance').style.width = Math.min(70, leido / TOTAL * 70) + '%'; $('estado').textContent = `Descargando la ciudad: ${(leido / 1e6).toFixed(1)} MB`; }
  return foto ? createImageBitmap(new Blob(p, { type: 'image/jpeg' })) : JSON.parse(await new Blob(p).text());
}

async function inicia() {
const [dr, nombres, res, lugares, formas, vias, ed, mont, fotoSat, verdor] = await Promise.all([...ARCH, 'satelite.jpg', 'verdor.jpg'].map(lee));
const rend = new THREE.WebGLRenderer({ canvas: $('escena'), antialias: true, powerPreference: 'high-performance' });
let nitidez = Math.min(devicePixelRatio, movil ? 1.5 : 2); rend.shadowMap.enabled = true; rend.shadowMap.type = THREE.PCFSoftShadowMap; rend.shadowMap.autoUpdate = false; rend.toneMapping = THREE.ACESFilmicToneMapping; rend.toneMappingExposure = 1.02;
const esc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 1, 1, 40000), rel = new Relieve(dr);
const avanza = p => $('avance').style.width = p + '%';
await dice('Conectando las calles'); const red = new Red(vias, nombres, rel); avanza(76);
await dice('Modelando los cerros'); const rects = new Uint16Array(bytes(ed.d)); const sat = new M.Satelite(fotoSat, verdor, rel), suelo3 = M.terreno(rel, sat, rects, mont); esc.add(suelo3); avanza(82);
await dice(`Levantando ${res.edificios.toLocaleString('es-HN')} edificios`); const casas = M.edificios(rel, rects, formas, sat); esc.add(casas); avanza(90);
await dice(`Trazando ${res.km.toLocaleString('es-HN')} km de vías`); const vias3 = M.calles(red, rel); esc.add(vias3); avanza(96);
await dice('Sembrando los árboles'); const pinos = M.arboles(rel, sat, red, casas, movil ? 16000 : 60000), faros = M.luces(red, rel, movil ? 60 : 38), cables = new M.Cables(red, rel); esc.add(pinos, faros, cables.g);
const cielo = M.cielo(esc), traf = new M.Trafico(red, movil ? 350 : 900); esc.add(traf.malla); traf.malla.visible = !quieto; traf.paso(0, cam.position);
cielo.sol.castShadow = true; cielo.sol.shadow.mapSize.set(movil ? 1024 : 3072, movil ? 1024 : 3072); cielo.sol.shadow.bias = -.0004;

// ---------- cámara y vuelo
const ctl = new MapControls(cam, $('escena')); Object.assign(ctl, { enableDamping: !quieto, dampingFactor: .09, maxPolarAngle: 1.5, minDistance: 40, maxDistance: 16000, zoomToCursor: true, zoomSpeed: 1.6 });
let modo = 'volar', sucio = 4, vuelo = null; const marca = () => { sucio = 4; }; ctl.addEventListener('change', marca);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function vuela(x, z, dist = 900, incl = 58, giro) { // giro en grados: hacia dónde mira
  if (modo !== 'volar') cambia('volar', true); deriva = false;
  const g = (giro ?? THREE.MathUtils.radToDeg(ctl.getAzimuthalAngle()) * -1) * Math.PI / 180, i = incl * Math.PI / 180, t = V(x, rel.alt(x, z), z), p = V(t.x - Math.sin(g) * Math.sin(i) * dist, t.y + Math.cos(i) * dist, t.z + Math.cos(g) * Math.sin(i) * dist);
  p.y = Math.max(p.y, rel.alt(p.x, p.z) + 25);
  vuelo = { a: cam.position.clone(), b: p, c: ctl.target.clone(), d: t, t: 0, s: quieto ? .01 : Math.min(3, 1.1 + cam.position.distanceTo(p) / 6000), alza: Math.min(1100, ctl.target.distanceTo(t) * .22) }; marca();
}
const sitio = (la, lo) => rel.deLonLat(lo, la);
// Rarezas: no son sitios elegidos, los encuentra el propio mapa
const RAR = (() => {
  const mejor = f => { let m = null, v = -1; for (let s = 0; s < red.n; s++) { const q = f(s, red.info[s]); if (q > v) { v = q; m = s; } } return [m, v]; }, ex = s => [red.ini[s], red.ini[s + 1] - 1], recta = s => { const [a, b] = ex(s); return Math.hypot(red.X[a] - red.X[b], red.Z[a] - red.Z[b]); };
  const med = s => { const L = red.largo(s) / 2; let k = red.ini[s]; while (red.S[k + 1] < L) k++; return [red.X[k], red.Z[k]]; }, buena = f => f[0] && f[1] < 7 && !f[3];
  const emp = mejor((s, f) => { const L = red.largo(s); if (!buena(f) || f[1] < 3 || L < 90 || L > 500 || f[10]) return -1; const [a, b] = ex(s); return Math.abs(red.altura(a) - red.altura(b)) / L; });
  const gra = mejor((s, f) => f[1] === 10 ? red.largo(s) : -1), alta = mejor((s, f) => { if (!buena(f)) return -1; const [x, z] = med(s); return rel.alt(x, z); });
  const enr = mejor((s, f) => { const L = red.largo(s), c = recta(s); return !buena(f) || L < 500 || c < 120 ? -1 : L / c; }), rec = mejor((s, f) => { const L = red.largo(s); return buena(f) && recta(s) / L > .9997 ? L : -1; });
  const nue = mejor((s, f) => f[1] < 8 && f[0] ? f[6] * 1e5 + red.largo(s) : -1); let nodo = 0, br = 0; red.nodos.forEach((l, n) => { if (!l) return; let q = 0; for (let i = 0; i < l.length; i += 2) if (red.clase(l[i]) < 7) q += l[i + 1] > 0 && l[i + 1] < red.ini[l[i] + 1] - red.ini[l[i]] - 1 ? 2 : 1; if (q > br) { br = q; nodo = n; } });
  const n = s => red.nombre(s), e = (t, d, s, h, dist, incl, giro) => { const [x, z] = med(s); return { t, d, s, x, z, h, dist, incl, giro }; }, dir = s => { const [a, b] = ex(s), q = red.altura(a) < red.altura(b) ? 1 : -1; return Math.atan2((red.X[b] - red.X[a]) * q, -(red.Z[b] - red.Z[a]) * q) * 180 / Math.PI; };
  const cr = red.nodos[nodo], cs = cr[0], ck = red.ini[cs] + cr[1], cruce = { t: 'El cruce más enredado', d: `${br} brazos en un punto`, s: cs, x: red.X[ck], z: red.Z[ck], h: 18.75, dist: 260, incl: 48 };
  return [e('La más empinada', `Cerca de ${Math.round(emp[1] * 100)} % en ${n(emp[0])}`, emp[0], 16.25, 260, 74, dir(emp[0])), e('Las gradas más largas', `${Math.round(gra[1])} m de escalones`, gra[0], 7, 260, 66, dir(gra[0])), e('La más alta', `${Math.round(alta[1])} m, ${n(alta[0])}`, alta[0], 17.25, 520, 78, 200), e('La más enroscada', `${n(enr[0])}, ${enr[1].toFixed(1)} veces su línea recta`, enr[0], 9, 900, 46), e('La recta más larga', `${km(rec[1])} sin una curva, ${n(rec[0])}`, rec[0], 6.75, 620, 77, dir(rec[0])), cruce, e('Lo último que cambió', `${n(nue[0])}, ${fecha(red.info[nue[0]][6])}`, nue[0], 15, 420, 62)];
})();
let deriva = false;
RAR.forEach(o => { const b = el('button', { onclick() { vuela(o.x, o.z, o.dist, o.incl, o.giro); hora(o.h); cierraFicha(); brillo = M.resalte(red.calle(o.s).map(pts), rel, '#f2a48f', 5); if (o.t.includes('cruce')) brillo = quita(brillo); if (brillo) esc.add(brillo); deriva = !quieto; titulo(o.t, o.d); $('rarezas').querySelector('[aria-current]')?.removeAttribute('aria-current'); b.setAttribute('aria-current', 'true'); } }, el('b', { textContent: o.t }), el('span', { textContent: o.d })); $('rarezas').append(b); });
let tituloFijo = 0; const titulo = (a, b) => { $('d-nombre').textContent = a; $('d-dato').textContent = b; tituloFijo = 1; }, suelta = () => { deriva = false; if (tituloFijo) { tituloFijo = 0; $('rarezas').querySelector('[aria-current]')?.removeAttribute('aria-current'); } };
function dondeEstoy() { if (tituloFijo || modo !== 'volar') return; const t = ctl.target, d = cam.position.distanceTo(t); let m = null, q = 700; if (d < 4500) for (const c of colonias) { const e = Math.hypot(c.x - t.x, c.z - t.z); if (e < q) { q = e; m = c; } } const n = m ? m.n : 'Tegucigalpa'; if ($('d-nombre').textContent !== n) $('d-nombre').textContent = n; $('d-dato').textContent = `${Math.round(t.y)} m sobre el nivel del mar`; }

// ---------- hora
function hora(h) { cielo.hora(h); $('hora').value = h; const A = $('astro'), dia = h > 5.75 && h < 17.9, p = h / 24; A.classList.toggle('luna', !dia); A.classList.toggle('der', p > .8); A.style.left = p * 100 + '%'; A.style.top = (dia ? 62 - 44 * Math.sin((h - 5.75) / 12.15 * Math.PI) : 24) + 'px'; $('hora-t').textContent = String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.round(h % 1 * 60)).padStart(2, '0'); som.r = 0; marca(); }
const som = { r: 0, c: V() };
function sombras() {
  const c = modo === 'volar' ? ctl.target : yo.p, d = modo === 'volar' ? cam.position.distanceTo(c) : 120, r = Math.min(3600, Math.max(170, d * 1.15));
  if (som.r && Math.abs(r - som.r) < som.r * .25 && c.distanceTo(som.c) < som.r * .22) return;
  som.r = r; som.c.copy(c); const L = cielo.sol, s = L.shadow, q = s.camera; L.target.position.copy(c); L.position.copy(c).addScaledVector(cielo.dir, 6000);
  q.left = q.bottom = -r * 1.25; q.right = q.top = r * 1.25; q.near = 1000; q.far = 9500; q.updateProjectionMatrix(); s.normalBias = r / 700; L.target.updateMatrixWorld(); if (rend.shadowMap.enabled) rend.shadowMap.needsUpdate = true;
}
const ahora = () => { const d = new Date(Date.now() - 6 * 36e5); return Math.floor((d.getUTCHours() + d.getUTCMinutes() / 60) * 4) / 4; }; // Honduras: UTC−6
$('hora').oninput = e => hora(+e.target.value); $('ahora').onclick = () => hora(ahora());
{ // silueta real de los cerros, mirando al norte
  const P = []; let a = 1e9, b = 0; const w = rel.nx + 1; for (let i = 0; i <= rel.nx; i += 4) { let m = 0; for (let j = 0; j < rel.ny * .62; j++) m = Math.max(m, rel.H[j * w + i]); P.push(m); a = Math.min(a, m); b = Math.max(b, m); }
  $('cerros').setAttribute('viewBox', `0 0 ${P.length - 1} 100`); $('silueta').setAttribute('d', 'M0 100' + P.map((v, i) => `L${i} ${(88 - (v - a) / (b - a) * 86).toFixed(1)}`).join('') + `L${P.length - 1} 100Z`);
}

// ---------- a ras de calle
const yo = { p: V(), r: 0, v: 0, y: 0, mira: 0, sube: 0, ruta: null, i: 0 }, tecla = {}, auto = M.carro(); auto.visible = false; esc.add(auto);
function cambia(m, sinVolver) {
  if (m === modo) return; const antes = modo; modo = m;
  for (const b of $('modos').children) b.setAttribute('aria-pressed', b.dataset.m === m);
  const calle = m !== 'volar'; document.body.classList.toggle('calle', calle); $('mandos').hidden = !calle; cables.g.visible = calle; deriva = false; tituloFijo = 0; ctl.enabled = !calle; auto.visible = m === 'auto'; vuelo = null; som.r = 0;
  if (calle && antes === 'volar') { const t = ctl.target, c = red.cerca(t.x, t.z, 3000, s => red.auto(s) && red.clase(s) < 7); if (c) coloca(c); }
  if (calle) { cierraFicha(); $('escena').focus(); }
  if (!calle) { yo.ruta = null; ctl.target.copy(yo.p); if (!sinVolver) vuela(yo.p.x, yo.p.z, 420, 55, yo.r * 180 / Math.PI + 90); else { cam.position.copy(yo.p).add(V(0, 120, 120)); } }
  marca();
}
function coloca(c) { yo.r = c.rumbo + (red.info[c.s][2] === 2 ? Math.PI : 0); const w = red.info[c.s][2] ? 0 : red.ancho(c.s) * .24; yo.p.set(c.x - Math.sin(yo.r) * w, c.h + .5, c.z + Math.cos(yo.r) * w); yo.v = yo.mira = yo.sube = 0; camCalle(1); }
for (const b of $('modos').children) b.onclick = () => cambia(b.dataset.m);
const ALIAS = { KeyW: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyD: 'ArrowRight' };
addEventListener('keydown', e => { if (e.target.id === 'buscar' || e.target.type === 'range') return; const k = ALIAS[e.code] || e.code; if (modo !== 'volar' && k.startsWith('Arrow')) { tecla[k] = 1; e.preventDefault(); } if (e.code === 'Space' && modo !== 'volar' && e.target.tagName !== 'BUTTON') { tecla.freno = 1; e.preventDefault(); } if (e.code === 'Escape' && modo !== 'volar') cambia('volar'); });
addEventListener('keyup', e => { delete tecla[ALIAS[e.code] || e.code]; if (e.code === 'Space') delete tecla.freno; }); addEventListener('blur', () => { for (const k in tecla) delete tecla[k]; });
for (const b of $('mandos').children) { b.onpointerdown = e => { tecla[b.dataset.t] = 1; b.setPointerCapture(e.pointerId); }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => delete tecla[b.dataset.t]; b.oncontextmenu = e => e.preventDefault(); }
let tN = 0;
function calle(dt) {
  const T = tecla, pie = modo === 'pie', gx = (T.ArrowRight ? 1 : 0) - (T.ArrowLeft ? 1 : 0), gz = (T.ArrowUp ? 1 : 0) - (T.ArrowDown ? 1 : 0); let c;
  if (yo.ruta) { // recorrido automático
    const P = yo.ruta.pts; let q = (yo.v += ((pie ? 4 : 16) - yo.v) * dt) * dt; if (gz || gx) { yo.ruta = null; }
    while (q > 0 && yo.ruta) { const b = P[yo.i + 1]; if (!b) { yo.ruta = null; yo.v = 0; break; } const d = Math.hypot(b[0] - yo.p.x, b[1] - yo.p.z); if (d <= q) { yo.p.x = b[0]; yo.p.z = b[1]; yo.i++; q -= d; } else { yo.p.x += (b[0] - yo.p.x) / d * q; yo.p.z += (b[1] - yo.p.z) / d * q; q = 0; } }
    if (yo.ruta) { let j = yo.i + 1, a = 0; while (j < P.length - 1 && a < 9) { a = Math.hypot(P[j][0] - yo.p.x, P[j][1] - yo.p.z); if (a < 9) j++; } const w = Math.atan2(P[j][1] - yo.p.z, P[j][0] - yo.p.x); yo.r += Math.atan2(Math.sin(w - yo.r), Math.cos(w - yo.r)) * Math.min(1, dt * 4); }
  } else {
    if (pie) { yo.v = gz * 4.2; yo.r += gx * 1.7 * dt; }
    else { const fuera = yo.fuera ? .35 : 1; yo.v += gz > 0 ? (yo.v < 0 ? 16 : 7.5 * Math.max(0, 1 - yo.v / (30 * fuera))) * dt : gz < 0 ? (yo.v > 0 ? -18 : yo.v > -6 ? -5 : 0) * dt : -yo.v * .5 * dt; if (T.freno) yo.v -= Math.sign(yo.v) * Math.min(Math.abs(yo.v), 24 * dt); if (Math.abs(yo.v) < .05 && !gz) yo.v = 0; yo.r += gx * Math.min(1, Math.abs(yo.v) / 5) * Math.sign(yo.v) * (1.5 - Math.min(.85, Math.abs(yo.v) / 32)) * dt; }
    const x = yo.p.x + Math.cos(yo.r) * yo.v * dt, z = yo.p.z + Math.sin(yo.r) * yo.v * dt, r = pie ? .4 : 1.2, lim = Math.abs(x) < rel.ancho / 2 - 60 && Math.abs(z) < rel.alto / 2 - 60;
    c = red.cerca(x, z, 14, null, yo.p.y); const enVia = c && c.d < red.ancho(c.s) / 2 + 1;
    if (!lim || (!enVia && casas.choque(x, z, r) && !casas.choque(yo.p.x, yo.p.z, r))) yo.v *= -.15; else { yo.p.x = x; yo.p.z = z; }
    yo.fuera = !enVia;
  }
  c = red.cerca(yo.p.x, yo.p.z, 14, null, yo.p.y); const g = rel.alt(yo.p.x, yo.p.z), h = c && c.d < red.ancho(c.s) / 2 + 2 ? Math.max(g, c.h) : g; yo.p.y += (h + .5 - yo.p.y) * Math.min(1, dt * 14);
  if (yo.v) yo.mira *= Math.exp(-dt * (pie ? 0 : 1.6));
  camCalle(Math.min(1, dt * 6)); cables.cerca(yo.p.x, yo.p.z);
  if ((tN += dt) > .2) { tN = 0; const l = red.cerca(yo.p.x, yo.p.z, 40, s => red.clase(s) < 9, yo.p.y); const nv = l ? red.nombre(l.s) || NOMBRE_CLASE[red.clase(l.s)] : 'Fuera de la calle'; if ($('d-nombre').textContent !== nv) $('d-nombre').textContent = nv; $('d-dato').textContent = pie ? `${Math.round(yo.p.y)} m sobre el nivel del mar` : `${Math.round(Math.abs(yo.v) * 3.6)} km/h, ${Math.round(yo.p.y)} m de altitud`; }
}
function camCalle(k) {
  const a = yo.r + yo.mira, cx = Math.cos(a), cz = Math.sin(a), s = yo.sube;
  if (modo === 'pie') { cam.position.set(yo.p.x, yo.p.y + 1.7, yo.p.z); cam.lookAt(yo.p.x + cx * Math.cos(s) * 10, yo.p.y + 1.7 + Math.sin(s) * 10, yo.p.z + cz * Math.cos(s) * 10); }
  else {
    auto.position.copy(yo.p); const u = rel.alt(yo.p.x + Math.cos(yo.r) * 2, yo.p.z + Math.sin(yo.r) * 2) - rel.alt(yo.p.x - Math.cos(yo.r) * 2, yo.p.z - Math.sin(yo.r) * 2); auto.rotation.set(0, -yo.r, Math.max(-.35, Math.min(.35, u / 4)), 'YXZ');
    const D = 8.6, p = V(yo.p.x - cx * D * Math.cos(s), yo.p.y + 3.1 - Math.sin(s) * D, yo.p.z - cz * D * Math.cos(s)); p.y = Math.max(p.y, rel.alt(p.x, p.z) + 1.5); cam.position.lerp(p, k === 1 ? 1 : Math.min(1, k * 1.6)); cam.lookAt(yo.p.x + cx * 4, yo.p.y + 1.7, yo.p.z + cz * 4);
  }
}

// ---------- tocar una calle
let abajo = null; const cv = $('escena');
cv.addEventListener('pointerdown', e => { vuelo = null; suelta(); abajo = { x: e.clientX, y: e.clientY, m: 0, ux: e.clientX, uy: e.clientY, id: e.pointerId }; $('resultados').hidden = true; if (modo !== 'volar') cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => { if (!abajo || e.pointerId !== abajo.id) return; abajo.m = Math.max(abajo.m, Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y)); if (modo !== 'volar') { yo[modo === 'pie' ? 'r' : 'mira'] -= (e.clientX - abajo.ux) * .005; yo.sube = Math.max(-.9, Math.min(.9, yo.sube + (e.clientY - abajo.uy) * .004)); abajo.ux = e.clientX; abajo.uy = e.clientY; } });
cv.addEventListener('wheel', suelta, { passive: true });
cv.addEventListener('pointercancel', () => abajo = null);
cv.addEventListener('pointerup', e => { const a = abajo; abajo = null; if (!a || a.m > 6 || modo !== 'volar') return; const p = rayo(e.clientX, e.clientY); if (!p) return; const c = red.cerca(p.x, p.z, Math.max(14, p.d * .014), s => M.comun.uVer.value[red.clase(s)]); if (c) abre(c); else cierraFicha(); });
function rayo(x, y) { const d = V(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, .5).unproject(cam).sub(cam.position).normalize(), o = cam.position; let t = 0; for (let i = 0; i < 700; i++) { const h = o.y + d.y * t - rel.alt(o.x + d.x * t, o.z + d.z * t); if (h < .4) return { x: o.x + d.x * t, z: o.z + d.z * t, d: t }; t += Math.max(1, h * .55); if (t > 30000) return null; } return null; }

let brillo = null, linea = null, desde = null, hasta = null;
const quita = o => { if (o) { esc.remove(o); o.geometry.dispose(); o.material.dispose(); } marca(); return null; };
const pinA = pin('#f4f1ec'), pinB = pin('#f2a48f');
function pin(c) { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: c, fog: false, toneMapped: false }), a = new THREE.Mesh(new THREE.ConeGeometry(.34, 1.3, 16).rotateX(Math.PI).translate(0, .65, 0), m), b = new THREE.Mesh(new THREE.SphereGeometry(.42, 18, 12).translate(0, 1.4, 0), m), w = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 8).translate(0, 1.4, 0), new THREE.MeshBasicMaterial({ color: '#17191a', fog: false, depthTest: false })); w.renderOrder = 5; g.add(a, b, w); g.visible = false; esc.add(g); return g; }
const clava = (p, c) => { p.visible = !!c; if (c) p.position.set(c.x, c.h, c.z); marca(); };
function cierraFicha() { $('ficha').hidden = true; brillo = quita(brillo); }
const pts = s => { const r = []; for (let i = red.ini[s]; i < red.ini[s + 1]; i++) r.push([red.X[i], red.Z[i], red.P[i]]); return r; };
const boton = (t, f, c = '') => el('button', { textContent: t, onclick: f, className: c }), cab = (t, f) => el('div', { className: 'cab' }, el('h2', { textContent: t }), el('button', { className: 'x', textContent: '×', ariaLabel: 'Cerrar', onclick: f }));
function dl(o) { const d = el('dl'); for (const [k, v] of o) if (v) d.append(el('dt', { textContent: k }), el('dd', { textContent: v })); return d; }
function abre(c) {
  const f = red.info[c.s], tr = red.calle(c.s), n = red.nombre(c.s), F = $('ficha'); $('capas').hidden = true; brillo = quita(brillo); brillo = M.resalte(tr.map(pts), rel, '#f2a48f', 5); esc.add(brillo);
  F.replaceChildren(cab(n || 'Calle sin nombre en el mapa', cierraFicha), dl([['Tipo', NOMBRE_CLASE[f[1]] + (f[3] ? ' (enlace)' : '')], ['Sentido', f[1] < 8 ? (f[2] ? 'Un solo sentido' : 'Doble sentido') : ''], ['Superficie', SUPERFICIE[f[5]]], ['Límite', f[4] ? f[4] + ' km/h' : ''], [n ? 'Longitud mapeada' : 'Largo del tramo', km(tr.reduce((a, s) => a + red.largo(s), 0))], ['Altitud aquí', Math.round(c.h) + ' m'], ['Última edición', fecha(f[6])]]));
  if (n && tr.some(s => red.info[s][2]) && f[1] < 4) F.append(el('p', { textContent: 'La longitud suma ambas calzadas cuando están separadas.' }));
  const b = el('div', { className: 'fila' }); if (red.auto(c.s)) b.append(boton('Salir de aquí', () => { desde = c; traza(); }), boton('Llegar aquí', () => { hasta = c; traza(); }, 'p')); b.append(boton('Bajar a esta calle', () => { cierraFicha(); cambia('auto'); coloca(c); })); F.append(b);
  if (f[7]) F.append(el('p', {}, el('a', { href: 'https://www.openstreetmap.org/way/' + f[7], target: '_blank', rel: 'noopener', textContent: 'Ver o corregir en OpenStreetMap' }))); F.hidden = false; F.scrollTop = 0; marca();
}
function limpiaRuta() { desde = hasta = null; clava(pinA); clava(pinB); linea = quita(linea); cierraFicha(); }
function traza() {
  clava(pinA, desde); clava(pinB, hasta); brillo = quita(brillo); linea = quita(linea); const F = $('ficha'); F.hidden = false;
  if (!desde || !hasta) { F.replaceChildren(cab('Trazar una ruta', limpiaRuta), el('p', { textContent: desde ? 'Punto de salida marcado. Toque la calle de destino y elija «Llegar aquí».' : 'Destino marcado. Toque la calle de partida y elija «Salir de aquí».' })); return; }
  const r = red.ruta(desde, hasta); if (!r) { F.replaceChildren(cab('No hay ruta', limpiaRuta), el('p', { textContent: 'Los datos no conectan estos dos puntos para vehículos. Pruebe con una calle cercana.' }), el('div', { className: 'fila' }, boton('Invertir', () => { [desde, hasta] = [hasta, desde]; traza(); }))); return; }
  linea = M.resalte([r.pts], rel, '#f2a48f', 6); esc.add(linea); const ol = el('ol');
  const T = []; for (const t of r.tramos) { const n = t.n || 'Calle sin nombre', u = T[T.length - 1]; if (u && (u.n === n || (!t.n && t.m < 60))) u.m += t.m; else T.push({ n, m: t.m }); }
  for (const t of T) ol.append(el('li', {}, t.n, el('span', { textContent: km(t.m) })));
  F.replaceChildren(cab('Ruta en vehículo', limpiaRuta), el('p', { className: 'grande', textContent: `${km(r.metros)}, ${Math.max(1, Math.round(r.segundos / 60))} min` }), el('p', { textContent: 'Tiempo estimado sin tráfico. Respeta los sentidos registrados; confirme la señalización.' }), el('div', { className: 'fila' }, boton('Ver recorrido', () => { cambia('auto'); yo.ruta = r; yo.i = 0; const [a, b] = r.pts; yo.p.set(a[0], rel.alt(a[0], a[1]), a[1]); yo.r = Math.atan2(b[1] - a[1], b[0] - a[0]); yo.v = 0; camCalle(1); }, 'p'), boton('Invertir', () => { [desde, hasta] = [hasta, desde]; traza(); })), ol);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of r.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } vuela((x0 + x1) / 2, (z0 + z1) / 2, Math.max(700, Math.hypot(x1 - x0, z1 - z0) * 1.35 * Math.max(1, 1 / cam.aspect)), 38);
}

// ---------- buscador
const ind = [], visto = new Map();
for (let s = 0; s < red.n; s++) { const n = red.nombre(s); if (!n) continue; const k = (red.ini[s] + red.ini[s + 1]) >> 1; let l = visto.get(n); if (!l) visto.set(n, l = []); if (l.some(o => Math.hypot(o.x - red.X[k], o.z - red.Z[k]) < 1800)) continue; const o = { n, g: 'calle', x: red.X[k], z: red.Z[k], s, p: 6 - red.clase(s) * .4 }; l.push(o); ind.push(o); }
for (const [n, g, x, y] of lugares) ind.push({ n, g, x: x - rel.ancho / 2, z: y - rel.alto / 2, p: g === 'colonia' ? 4 : 1 });
const colonias = ind.filter(o => o.g === 'colonia' && o.n !== 'Tegucigalpa');
const ABR = { blvd: 'bulevar', boulevard: 'bulevar', bulevard: 'bulevar', av: 'avenida', ave: 'avenida', avda: 'avenida', col: '', bo: 'barrio', res: 'residencial' }, clave = s => llano(s).replace(/[.,]/g, ' ').split(/\s+/).map(w => ABR[w] ?? w).filter(Boolean).join(' ');
for (const o of ind) { o.k = clave(o.n); if (o.g === 'calle') { let d = 2500; for (const c of colonias) { const q = Math.hypot(c.x - o.x, c.z - o.z); if (q < d) { d = q; o.z2 = c.n; } } } }
let hall = [], sel = 0;
function busca() {
  const q = clave($('buscar').value), w = q.split(' '), R = $('resultados'); hall = q.length < 2 ? [] : ind.map(o => { let v = 0; for (const p of w) { const i = o.k.indexOf(p); if (i < 0) return null; v += i === 0 ? 6 : o.k[i - 1] === ' ' ? 4 : 0; } return { o, v: v + o.p * .6 + (o.k === q ? 8 : 0) - o.k.length * .05 }; }).filter(Boolean).sort((a, b) => b.v - a.v).slice(0, 12).map(h => h.o); sel = 0;
  R.replaceChildren(...hall.map((o, i) => { const l = el('li', { onclick: () => elige(o) }, o.n, el('span', { textContent: o.g === 'calle' ? (o.z2 ? 'cerca de ' + o.z2.slice(0, 22) : 'calle') : o.g })); l.role = 'option'; l.ariaSelected = i === 0; return l; }));
  if (!hall.length && q.length > 1) R.append(el('li', { textContent: 'Sin resultados. Pruebe con otra parte del nombre.' })); R.hidden = q.length < 2; $('buscar').ariaExpanded = !R.hidden;
}
function elige(o) { $('resultados').hidden = true; $('buscar').value = o.n; $('buscar').blur(); vuela(o.x, o.z, o.g === 'calle' ? 750 : o.g === 'colonia' ? 1100 : 420, 55); if (o.s !== undefined) { const c = red.cerca(o.x, o.z, 30, s => s === o.s); if (c) abre(c); } else { cierraFicha(); foco = o; } }
let foco = null;
$('buscar').oninput = busca; $('buscar').onfocus = busca; $('buscar').onkeydown = e => { const L = $('resultados').children; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hall.length) { L[sel].ariaSelected = false; sel = (sel + (e.key === 'ArrowDown' ? 1 : hall.length - 1)) % hall.length; L[sel].ariaSelected = true; L[sel].scrollIntoView({ block: 'nearest' }); } } else if (e.key === 'Enter' && hall[sel]) elige(hall[sel]); else if (e.key === 'Escape') { $('resultados').hidden = true; e.target.blur(); } };

// ---------- capas y datos
const G = [['Anillo y vías principales', [0]], ['Avenidas primarias', [1]], ['Avenidas secundarias', [2]], ['Calles colectoras', [3]], ['Calles locales y residenciales', [4, 5, 6]], ['Vías de servicio', [7]], ['Peatonales y gradas', [8, 9, 10]], ['Senderos y caminos', [11, 12]]], capa = { rotulos: true, lugares: false };
const casilla = (id, t, on, f, c) => { const i = el('input', { type: 'checkbox', id, checked: on, onchange: e => { f(e.target.checked); marca(); } }), l = el('label', {}, i); if (c) { const m = el('i'); m.style.background = c; l.append(m); } l.append(t); return l; };
G.forEach(([t, c], i) => $('clases').append(casilla('v' + i, t, true, on => c.forEach(k => M.comun.uVer.value[k] = on ? 1 : 0), M.COLOR_CLASE[c[0]])));
$('otras').append(casilla('c-tipo', 'Colores por tipo de vía', false, on => { M.comun.uReal.value = on ? 0 : 1; $('clases').hidden = !on; }), casilla('c-2026', 'Destacar vías editadas en 2026', false, on => { M.comun.u2026.value = on ? 1 : 0; const t = $('c-tipo'); M.comun.uReal.value = on || t.checked ? 0 : 1; }, '#1a9bff'), casilla('c-ed', 'Edificios', true, on => { casas.visible = on; som.r = 0; }), casilla('c-arb', 'Árboles', true, on => { pinos.visible = on; som.r = 0; }), casilla('c-tr', 'Tráfico simulado', !quieto, on => traf.malla.visible = on), casilla('c-rot', 'Nombres de calles', true, on => capa.rotulos = on), casilla('c-lug', 'Negocios y lugares', false, on => capa.lugares = on), casilla('c-som', 'Sombras', true, on => { cielo.sol.castShadow = on; som.r = 0; }));
$('clases').hidden = true; $('b-capas').onclick = () => { $('capas').hidden = !$('capas').hidden; if (!$('capas').hidden) $('ficha').hidden = true; }; document.querySelector('[data-cierra=capas]').onclick = () => $('capas').hidden = true;
$('b-info').onclick = () => $('acerca').showModal(); $('cierra-acerca').onclick = () => $('acerca').close(); $('acerca').onclick = e => { if (e.target === $('acerca')) $('acerca').close(); };
$('b-norte').onclick = () => { if (modo === 'volar') vuela(ctl.target.x, ctl.target.z, cam.position.distanceTo(ctl.target), ctl.getPolarAngle() * 180 / Math.PI, 0); };
const N = n => n.toLocaleString('es-HN');
$('texto').innerHTML = `<p>Tegucigalpa y Comayagüela con datos abiertos de diciembre de 2026.</p><ul><li><b>Suelo y color de los techos:</b> imagen del satélite Sentinel-2 del 21 de diciembre de 2026, con 10 m por píxel. Donde había nubes se usaron tomas de octubre y febrero del mismo año.</li><li><b>Calles:</b> ${N(res.km)} km en ${N(res.tramos)} tramos, de OpenStreetMap al 5 de diciembre de 2026. ${N(res.editados2026)} se editaron este año.</li><li><b>Edificios:</b> ${N(res.edificios)} con su planta real. Solo ${N(res.alturas_reales)} tienen altura o pisos registrados; el resto se estima según el tamaño.</li><li><b>Relieve:</b> real, con celdas de unos 30 m. Las pendientes son aproximadas.</li><li><b>Es recreación, no fotografía:</b> muros, ventanas, tanques, postes, cables, faroles, nubes y tráfico. Los árboles crecen donde el satélite ve verdor, pero cada uno es aproximado.</li><li>Muchas calles de colonias no tienen nombre en los datos y alguna obra muy reciente puede faltar.</li></ul><p><b>Controles.</b> Volar: arrastre para moverse, rueda o pellizco para acercarse, botón derecho o dos dedos para girar. Conducir y caminar: flechas o WASD, arrastre para mirar, espacio para frenar, Esc para salir. Arrastre el sol para cambiar la hora. Toque una calle para ver su ficha o trazar una ruta.</p>`;

// ---------- rótulos
const rc = $('rotulos'), rx = rc.getContext('2d'), anc = [];
for (let s = 0; s < red.n; s++) { const n = red.nombre(s), L = red.largo(s), c = red.clase(s); if (!n || L < 35 || c > 8) continue; const m = Math.max(1, Math.round(L / 350)); for (let i = 0; i < m; i++) { const p = L * (i + .5) / m; let k = red.ini[s]; while (red.S[k + 1] < p) k++; const l = red.S[k + 1] - red.S[k] || 1, t = (p - red.S[k]) / l; anc.push({ n, c, x: red.X[k] + (red.X[k + 1] - red.X[k]) * t, z: red.Z[k] + (red.Z[k + 1] - red.Z[k]) * t, y: red.altura(k, t), dx: (red.X[k + 1] - red.X[k]) / l, dz: (red.Z[k + 1] - red.Z[k]) / l }); } }
anc.sort((a, b) => a.c - b.c); const ALC = [9000, 6500, 4200, 2200, 1100, 1000, 900, 500, 600];
const marcas = ind.filter(o => o.g !== 'calle').sort((a, b) => b.p - a.p); for (const o of marcas) o.y = rel.alt(o.x, o.z);
const pv = V(), ALCL = { destacado: 20000, colonia: 4200, cultura: 900, salud: 700, parque: 900, hotel: 500, compras: 600, gobierno: 600, 'educación': 550, iglesia: 500, servicios: 450, comida: 260 };
function proy(x, y, z) { pv.set(x, y, z).project(cam); return pv.z < 1 && pv.z > -1 ? [(pv.x + 1) / 2 * innerWidth, (1 - pv.y) / 2 * innerHeight] : null; }
const tapado = (x, y, z) => { const o = cam.position; for (let i = 1; i < 14; i++) { const t = i / 14; if (o.y + (y - o.y) * t < rel.alt(o.x + (x - o.x) * t, o.z + (z - o.z) * t) - 2) return true; } return false; };
function rotula() {
  const D = Math.min(2, devicePixelRatio), W = innerWidth, H = innerHeight; if (rc.width !== Math.round(W * D) || rc.height !== Math.round(H * D)) { rc.width = Math.round(W * D); rc.height = Math.round(H * D); } rx.setTransform(D, 0, 0, D, 0, 0); rx.clearRect(0, 0, W, H); rx.textAlign = 'center'; rx.textBaseline = 'middle'; rx.lineJoin = 'round';
  const o = cam.position, rt = $('donde').getBoundingClientRect(), rn = $('d-nombre'), ancT = Math.min(rt.width, rn.scrollWidth * .5 + 60) / 2, ocup = [[rt.left + ancT, rt.top + rt.height / 2, ancT, rt.height / 2]], usado = [], bajo = modo !== 'volar', techo = innerWidth <= 820 ? 122 : 24; let n = 0;
  const libre = (x, y, w, h) => { if (x - w < 4 || x + w > W - 4 || y - h < techo - 12 || y + h > H - 176 || (W > 820 && !bajo && x - w < 350 && y < 520)) return false; for (const b of ocup) if (Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < b[3] + h) return false; ocup.push([x, y, w, h]); return true; };
  const F = (p, t) => `${p} ${t}px "Rethink Sans",sans-serif`, som2 = (t, x, y, a, f, al) => { rx.save(); rx.translate(x, y); if (a) rx.rotate(a); rx.font = f; rx.globalAlpha = al; rx.lineWidth = 3; rx.strokeStyle = 'rgba(10,12,13,.42)'; rx.strokeText(t, 0, 0); rx.fillStyle = '#fff'; rx.fillText(t, 0, 0); rx.restore(); };
  if (foco || capa.lugares) for (const m of marcas) {
    if (n > (movil ? 14 : 26)) break; const d = Math.hypot(m.x - o.x, m.z - o.z, m.y - o.y), cl = m.g === 'colonia'; if (m !== foco && (!capa.lugares || cl || d > (bajo ? 120 : ALCL[m.g]))) continue; const alto = 15, p = proy(m.x, m.y + alto, m.z); if (!p) continue;
    const f = F(m === foco ? 700 : 500, m === foco ? 16 : 13); rx.font = f; const t = m.n.length > 34 ? m.n.slice(0, 32) + '…' : m.n, w = rx.measureText(t).width / 2 + 7; if (tapado(m.x, m.y + alto, m.z) || !libre(p[0], p[1], w, 12)) continue; n++;
    const q = proy(m.x, m.y + 2, m.z); if (q) { rx.strokeStyle = m === foco ? '#f2a48f' : 'rgba(255,255,255,.7)'; rx.lineWidth = 1; rx.beginPath(); rx.moveTo(p[0], p[1] + 9); rx.lineTo(q[0], q[1]); rx.stroke(); } som2(t, p[0], p[1], 0, f, 1);
  }
  if (capa.rotulos) { let k = 0; const max = movil ? 9 : 20; for (const a of anc) {
    if (k > max) break; const d = Math.hypot(a.x - o.x, a.z - o.z, a.y - o.y), lim = bajo ? (a.c < 4 ? 190 : 110) : ALC[a.c] * .62; if (d > lim || !M.comun.uVer.value[a.c]) continue; const y = a.y + (bajo ? 3.2 : 1.5), p = proy(a.x, y, a.z); if (!p || p[0] < 0 || p[0] > W || p[1] < 40 || p[1] > H) continue; if (usado.some(u => u[0] === a.n && Math.hypot(u[1] - p[0], u[2] - p[1]) < 520)) continue;
    const q = proy(a.x + a.dx * d * .03, y, a.z + a.dz * d * .03); if (!q) continue; let g = Math.atan2(q[1] - p[1], q[0] - p[0]); if (g > Math.PI / 2) g -= Math.PI; if (g < -Math.PI / 2) g += Math.PI; if (bajo) g = 0;
    const f = F(a.c < 3 ? 700 : 500, a.c < 3 ? 14 : 13); rx.font = f; const w = rx.measureText(a.n).width / 2 + 3, bw = Math.abs(Math.cos(g)) * w + 26, bh = Math.abs(Math.sin(g)) * w + 18; if (tapado(a.x, y + 3, a.z) || !libre(p[0], p[1], bw, bh)) continue; k++; usado.push([a.n, p[0], p[1]]); som2(a.n, p[0], p[1], g, f, Math.min(1, 1.5 - d / lim * .8));
  } }
}

// ---------- ciclo
function talla() { rend.setPixelRatio(nitidez); rend.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); marca(); } addEventListener('resize', talla);
let radio = movil ? 1500 : 3000;
function detalle() { for (const [g, r] of [[casas, radio], [pinos, radio * .75]]) for (const m of g.trozos) { const s = m.boundingSphere, d = Math.max(1, cam.position.distanceTo(s.center) - 850); m.count = d < r ? m.total : Math.max(1, Math.ceil(m.total * Math.pow(r / d, 1.6))); } for (const m of casas.tanques) m.visible = casas.visible && cam.position.distanceTo(m.boundingSphere.center) < 1500; }
let ult = performance.now(), lento = 0, cuadro = 0;
function ciclo(t) {
  requestAnimationFrame(ciclo); const bruto = (t - ult) / 1000, dt = Math.min(.05, bruto); ult = t; const calleOn = modo !== 'volar';
  if (vuelo) { const v = vuelo; v.t = Math.min(1, v.t + dt / v.s); const k = v.t < .5 ? 4 * v.t ** 3 : 1 - ((-2 * v.t + 2) ** 3) / 2; cam.position.lerpVectors(v.a, v.b, k); cam.position.y += Math.sin(k * Math.PI) * v.alza; ctl.target.lerpVectors(v.c, v.d, k); cam.position.y = Math.max(cam.position.y, rel.alt(cam.position.x, cam.position.z) + 20); cam.lookAt(ctl.target); if (v.t === 1) vuelo = null; marca(); }
  else if (!calleOn) { if (deriva) { const g = dt * .035, a = cam.position.x - ctl.target.x, b = cam.position.z - ctl.target.z; cam.position.x = ctl.target.x + a * Math.cos(g) - b * Math.sin(g); cam.position.z = ctl.target.z + a * Math.sin(g) + b * Math.cos(g); marca(); } ctl.update(); const T = ctl.target, a = rel.ancho / 2 - 100, b = rel.alto / 2 - 100, qx = Math.max(-a, Math.min(a, T.x)) - T.x, qz = Math.max(-b, Math.min(b, T.z)) - T.z; T.x += qx; T.z += qz; cam.position.x += qx; cam.position.z += qz; const dy = (rel.alt(T.x, T.z) - T.y) * .15; if (Math.abs(dy) > .02) { T.y += dy; cam.position.y += dy; marca(); } const m = rel.alt(cam.position.x, cam.position.z) + 8; if (cam.position.y < m) cam.position.y = m; }
  else { calle(dt); marca(); }
  if (traf.malla.visible) { traf.paso(dt, cam.position); if (!document.hidden) sucio = Math.max(sucio, 1); }
  if (!sucio) return; const movio = sucio > 1; sucio--;
  const alt = cam.position.y - rel.alt(cam.position.x, cam.position.z), d = calleOn ? 12 : cam.position.distanceTo(ctl.target); cam.near = calleOn ? .3 : Math.max(1, Math.min(alt, d) * .12); cam.far = calleOn ? 30000 : 62000; faros.visible = M.comun.uNoche.value > .02; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  M.comun.uPix.value = 2 * Math.tan(cam.fov * Math.PI / 360) / innerHeight;
  for (const p of [pinA, pinB]) if (p.visible) p.scale.setScalar(Math.max(3, cam.position.distanceTo(p.position) * .022));
  if (movio) { detalle(); sombras(); if (!(cuadro % 2) || sucio < 3) rotula(); dondeEstoy(); }
  cuadro++; rend.render(esc, cam);
  // si el equipo no da abasto, baja resolución y luego alcance
  if (bruto < .4 && cuadro > 30) { lento = lento * .95 + bruto * .05; if (lento > .034 && !(cuadro % 45)) { if (nitidez > 1) { nitidez = Math.max(1, nitidez - .25); talla(); } else if (radio > 700) { radio *= .8; som.r = 0; } } }
}
talla(); hora(16); { const [x, z] = sitio(14.1052, -87.2032), [px, pz] = sitio(14.0905, -87.2145); ctl.target.set(x, rel.alt(x, z), z); cam.position.set(px, rel.alt(px, pz) + (innerWidth < innerHeight ? 560 : 390), pz); }
window.mapa = { RAR, foco: () => foco, traf, paso: calle, casas, cam, ctl, red, rel, rend, vuela, cambia, coloca, hora, yo, abre, traza, sitio, tecla, set desde(c) { desde = c; }, set hasta(c) { hasta = c; }, get modo() { return modo; }, get vuelo() { return vuelo; } };
document.fonts?.ready.then(marca); avanza(100); requestAnimationFrame(t => { ult = t; ciclo(t); $('carga').classList.add('fin'); setTimeout(() => $('carga').remove(), 700); window.listo = true; });
}
inicia().catch(e => { console.error(e); $('estado').textContent = /WebGL|context/i.test(e.message) ? 'Este navegador no puede mostrar gráficos 3D (WebGL). Active la aceleración por hardware o pruebe con otro navegador.' : 'No se pudo cargar el mapa. Revise su conexión y recargue la página.'; });
