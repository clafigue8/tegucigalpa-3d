// Red vial y relieve: sin nada gráfico, para poder probarse con Node.
export const U = 0.3; // metros por unidad entera en los datos
export const CLASES = ['trunk','primary','secondary','tertiary','unclassified','residential','living_street','service','pedestrian','footway','steps','path','track'];
export const NOMBRE_CLASE = ['Vía principal / anillo','Avenida primaria','Avenida secundaria','Calle colectora','Calle local','Calle residencial','Calle residencial compartida','Vía de servicio','Peatonal','Acera o andén','Gradas','Sendero','Camino de tierra'];
export const SUPERFICIE = ['Sin dato','Pavimentada','Sin pavimentar','Tierra','Grava','Adoquín'];
const KMH = [55,42,36,30,24,20,12,12];
const ANCHO = [11,10,9,8,6.5,6.5,5.5,4.5,5,2,2.2,1.6,3.5], ANCHO_UN = [10,8.5,7.5,6.5,5.5,5.5,5,4,5,2,2.2,1.6,3.5];

export function bytes(b64) {
  const s = atob(b64), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a.buffer;
}

export class Relieve {
  constructor(d) {
    Object.assign(this, d);
    this.H = new Uint16Array(bytes(d.dm)); this.dm = null;
    this.cx = d.ancho / d.nx; this.cy = d.alto / d.ny;
    this.kx = d.ancho / (d.este - d.oeste); this.ky = d.alto / (d.norte - d.sur);
  }
  alt(x, z) { // altura del terreno, con la misma triangulación que la malla
    const gx = (x + this.ancho / 2) / this.cx, gy = (z + this.alto / 2) / this.cy;
    const i = Math.min(Math.max(Math.floor(gx), 0), this.nx - 1), j = Math.min(Math.max(Math.floor(gy), 0), this.ny - 1);
    const u = Math.min(Math.max(gx - i, 0), 1), v = Math.min(Math.max(gy - j, 0), 1), w = this.nx + 1, k = j * w + i, H = this.H;
    const a = H[k], b = H[k + 1], c = H[k + w], d = H[k + w + 1];
    return (u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d)) / 10;
  }
  deLonLat(lon, lat) { return [(lon - this.oeste) * this.kx - this.ancho / 2, (this.norte - lat) * this.ky - this.alto / 2]; }
}

const CEL = 80;
export class Red {
  constructor(filas, nombres, rel) {
    this.rel = rel; this.nombres = nombres; const n = this.n = filas.length;
    let t = 0; for (const f of filas) t += f[9].length / 2;
    this.X = new Float32Array(t); this.Z = new Float32Array(t); this.S = new Float32Array(t); this.P = new Float32Array(t).fill(NaN); // P: altura del puente
    this.ini = new Uint32Array(n + 1); this.info = filas; this.nodos = []; // nodo -> [tramo, vértice, ...]
    this.rejilla = new Map(); let k = 0;
    filas.forEach((f, s) => {
      this.ini[s] = k; let x = 0, y = 0, L = 0; const d = f[9], p = f[10];
      for (let i = 0; i < d.length; i += 2, k++) {
        x += d[i]; y += d[i + 1];
        this.X[k] = x * U - rel.ancho / 2; this.Z[k] = y * U - rel.alto / 2;
        if (i) L += Math.hypot(this.X[k] - this.X[k - 1], this.Z[k] - this.Z[k - 1]);
        this.S[k] = L; if (p && p[i / 2]) this.P[k] = p[i / 2] / 10;
        if (i) this.#celdas(s, k);
      }
      f[9] = null;
      for (let i = 0; i < f[8].length; i += 2) (this.nodos[f[8][i + 1]] ||= []).push(s, f[8][i]);
    });
    this.ini[n] = k;
  }
  #celdas(s, k) { // recorre el subsegmento y lo apunta en la rejilla
    const m = Math.ceil((this.S[k] - this.S[k - 1]) / 40) || 1; let u = '';
    for (let i = 0; i <= m; i++) {
      const c = Math.floor((this.X[k - 1] + (this.X[k] - this.X[k - 1]) * i / m) / CEL) + ',' + Math.floor((this.Z[k - 1] + (this.Z[k] - this.Z[k - 1]) * i / m) / CEL);
      if (c === u) continue; u = c; let l = this.rejilla.get(c); if (!l) this.rejilla.set(c, l = []); l.push(s, k);
    }
  }
  nombre(s) { return this.nombres[this.info[s][0]]; }
  clase(s) { return this.info[s][1]; }
  largo(s) { return this.S[this.ini[s + 1] - 1]; }
  ancho(s) { const f = this.info[s]; return f[3] ? 5.5 : (f[2] ? ANCHO_UN : ANCHO)[f[1]]; }
  altura(k, t = 0) { // altura entre el vértice k y el k+1
    const x = this.X[k], z = this.Z[k];
    if (!t) return isNaN(this.P[k]) ? this.rel.alt(x, z) : this.P[k];
    if (!isNaN(this.P[k]) && !isNaN(this.P[k + 1])) return this.P[k] + (this.P[k + 1] - this.P[k]) * t;
    return this.rel.alt(x + (this.X[k + 1] - x) * t, z + (this.Z[k + 1] - z) * t);
  }
  // tramo más cercano; con y se prefiere el que está a esa altura (puentes)
  cerca(x, z, radio, filtro, y) {
    let mejor = null, md = radio; const r = Math.ceil(radio / CEL), cx = Math.floor(x / CEL), cz = Math.floor(z / CEL);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const l = this.rejilla.get((cx + a) + ',' + (cz + b)); if (!l) continue;
      for (let i = 0; i < l.length; i += 2) {
        const s = l[i], k = l[i + 1] - 1; if (filtro && !filtro(s)) continue;
        const ax = this.X[k], az = this.Z[k], dx = this.X[k + 1] - ax, dz = this.Z[k + 1] - az, q = dx * dx + dz * dz;
        const t = q ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / q)) : 0;
        const px = ax + dx * t, pz = az + dz * t; let d = Math.hypot(x - px, z - pz), h;
        if (d >= md) continue;
        if (y !== undefined) { h = this.altura(k, t); d += Math.abs(h - y) * 2; if (d >= md) continue; }
        md = d; mejor = { s, k, t, d, x: px, z: pz, h: h ?? this.altura(k, t), rumbo: Math.atan2(dz, dx), pos: this.S[k] + Math.sqrt(q) * t };
      }
    }
    return mejor;
  }
  // toda la calle conectada que lleva el mismo nombre
  calle(s) {
    const n = this.info[s][0]; if (!n) return [s];
    const v = new Set([s]), cola = [s];
    while (cola.length) { const c = this.info[cola.pop()][8]; for (let i = 1; i < c.length; i += 2) { const l = this.nodos[c[i]]; for (let j = 0; j < l.length; j += 2) if (!v.has(l[j]) && this.info[l[j]][0] === n) { v.add(l[j]); cola.push(l[j]); } } }
    // la otra calzada de un bulevar no siempre comparte cruce: se añade si corre al lado
    if (!this.porNombre) { this.porNombre = new Map(); this.info.forEach((f, i) => { if (f[0]) { const l = this.porNombre.get(f[0]); l ? l.push(i) : this.porNombre.set(f[0], [i]); } }); }
    let cambio = true;
    while (cambio) { cambio = false; for (const o of this.porNombre.get(n)) { if (v.has(o)) continue; const m = (this.ini[o] + this.ini[o + 1]) >> 1; if (this.cerca(this.X[m], this.Z[m], 60, q => v.has(q))) { v.add(o); cambio = true; } } }
    return [...v];
  }
  vel(s) { const f = this.info[s]; return (f[4] ? Math.min(f[4] * .75, KMH[f[1]] * 1.25) : KMH[f[1]] * (f[3] ? .75 : 1)) * (f[5] >= 2 && f[5] <= 4 ? .7 : 1) / 3.6; }
  auto(s) { return this.info[s][1] < 8; }

  ruta(a, b) { // a, b: resultados de cerca(). Dijkstra respetando los sentidos.
    const ti = new Map(), prev = new Map(), heap = [], meta = new Map();
    const push = (t, n) => { let i = heap.length; heap.push([t, n]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const r = heap[0], u = heap.pop(); if (heap.length) { heap[0] = u; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
    const relaja = (t, n, p) => { if (t < (ti.get(n) ?? Infinity)) { ti.set(n, t); prev.set(n, p); push(t, n); } };
    const base = a.s, B = this.ini, S = this.S;
    let directo = Infinity;
    if (a.s === b.s) { const ow = this.info[a.s][2]; if (!ow || (ow === 1) === (b.pos >= a.pos)) directo = Math.abs(b.pos - a.pos) / this.vel(a.s); }
    const c0 = this.info[a.s][8], o0 = this.info[a.s][2];
    for (let i = 0; i < c0.length; i += 2) { const p = S[B[base] + c0[i]]; if ((p >= a.pos && o0 !== 2) || (p <= a.pos && o0 !== 1)) relaja(Math.abs(p - a.pos) / this.vel(a.s), c0[i + 1], [-1, a.s, a.pos, p]); }
    const c1 = this.info[b.s][8], o1 = this.info[b.s][2];
    for (let i = 0; i < c1.length; i += 2) { const p = S[B[b.s] + c1[i]]; if ((p <= b.pos && o1 !== 2) || (p >= b.pos && o1 !== 1)) meta.set(c1[i + 1], [Math.abs(p - b.pos) / this.vel(b.s), p]); }
    let mejor = directo, fin = -1; const hecho = new Set();
    while (heap.length) {
      const [t, n] = pop(); if (t >= mejor) break; if (hecho.has(n)) continue; hecho.add(n);
      const m = meta.get(n); if (m && t + m[0] < mejor) { mejor = t + m[0]; fin = n; }
      const l = this.nodos[n];
      for (let i = 0; i < l.length; i += 2) {
        const s = l[i], f = this.info[s]; if (f[1] > 7) continue;
        const c = f[8], v = this.vel(s), p = S[B[s] + l[i + 1]]; let j = 0; while (c[j] !== l[i + 1]) j += 2;
        if (f[2] !== 2 && j + 2 < c.length) { const q = S[B[s] + c[j + 2]]; relaja(t + (q - p) / v + 1.5, c[j + 3], [n, s, p, q]); }
        if (f[2] !== 1 && j) { const q = S[B[s] + c[j - 2]]; relaja(t + (p - q) / v + 1.5, c[j - 1], [n, s, p, q]); }
      }
    }
    if (mejor === Infinity) return null;
    const pasos = [];
    if (fin < 0) pasos.push([a.s, a.pos, b.pos]);
    else { pasos.push([b.s, meta.get(fin)[1], b.pos]); for (let n = fin; n >= 0;) { const p = prev.get(n); pasos.push([p[1], p[2], p[3]]); n = p[0]; } pasos.reverse(); }
    const pts = [], tramos = []; let L = 0;
    for (const [s, p, q] of pasos) {
      const d = Math.abs(q - p); if (d < .01) continue; L += d;
      this.trozo(s, p, q, pts); const n = this.nombre(s), u = tramos[tramos.length - 1];
      if (u && u.n === n) u.m += d; else tramos.push({ n, m: d, s });
    }
    return { pts, metros: L, segundos: mejor, tramos };
  }
  trozo(s, p, q, sal) { // puntos [x,z,y|NaN] entre dos posiciones de un tramo
    const a = this.ini[s], b = this.ini[s + 1] - 1, S = this.S, en = v => { let k = a; while (k < b - 1 && S[k + 1] < v) k++; const l = S[k + 1] - S[k], t = l ? Math.min(1, (v - S[k]) / l) : 0; const h = isNaN(this.P[k]) || isNaN(this.P[k + 1]) ? NaN : this.P[k] + (this.P[k + 1] - this.P[k]) * t; return [this.X[k] + (this.X[k + 1] - this.X[k]) * t, this.Z[k] + (this.Z[k + 1] - this.Z[k]) * t, h]; };
    const m = [en(p)], lo = Math.min(p, q) + .05, hi = Math.max(p, q) - .05, med = [];
    for (let k = a; k <= b; k++) if (S[k] > lo && S[k] < hi) med.push([this.X[k], this.Z[k], this.P[k]]);
    if (q < p) med.reverse();
    for (const x of [...m, ...med, en(q)]) { const u = sal[sal.length - 1]; if (!u || Math.hypot(u[0] - x[0], u[1] - x[1]) > .05) sal.push(x); }
    return sal;
  }
}
export const llano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
