// Todo lo que se dibuja: relieve, edificios, calles, árboles, cielo y tráfico.
import * as THREE from 'three';
import { bytes, U } from './red.js';

export const COLOR_CLASE = ['#ff4f38','#ff8a2a','#ffc531','#fff0a8','#f7f3ea','#f7f3ea','#f7f3ea','#dcd7cc','#f2b8d6','#f2b8d6','#f2b8d6','#d9b98c','#d9b98c'];
const TROZO = 1200;
const col = h => new THREE.Color(h);
export const comun = { uNoche: { value: 0 }, uReal: { value: 1 }, u2026: { value: 0 }, uPix: { value: .001 }, uVer: { value: Array(13).fill(1) }, uCielo: { value: col('#8fb3d9') } };
const RUIDO = `
  float hs(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
  float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
  float fb(vec2 p){return ns(p)*.5+ns(p*2.1+7.)*.27+ns(p*4.3+3.)*.15+ns(p*8.7)*.08;}`;

// Atmósfera común: bruma que azulea lo lejano, brillo hacia el sol y sombras de nubes.
// fogNear lleva la densidad y fogFar la fuerza de las sombras de nubes.
const K3 = THREE.ShaderChunk;
K3.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vPM;\n#endif';
K3.fog_vertex = '#ifdef USE_FOG\nvPM=cameraPosition+transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif';
K3.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vPM;uniform vec3 fogColor;uniform float fogNear,fogFar;
  float hN(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
  float nN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hN(i),hN(i+vec2(1,0)),f.x),mix(hN(i+vec2(0,1)),hN(i+vec2(1,1)),f.x),f.y);}\n#endif`;
K3.fog_fragment = '';
K3.opaque_fragment = K3.opaque_fragment + `
#ifdef USE_FOG
  { vec3 ra=vPM-cameraPosition; float di=length(ra); ra/=di; vec2 q=vPM.xz/2600.+11.;
    float nu=smoothstep(.5,.68,nN(q)*.62+nN(q*2.3)*.26+nN(q*5.1)*.12); gl_FragColor.rgb*=1.-fogFar*nu;
    float baja=mix(1.25,.62,smoothstep(950.,1900.,(vPM.y+cameraPosition.y)*.5)); vec3 f=1.-exp(-di*fogNear*baja*vec3(.72,1.,1.42));
    vec3 c=fogColor;
    #if NUM_DIR_LIGHTS > 0
      c+=directionalLights[0].color*.055*pow(max(dot((viewMatrix*vec4(ra,0.)).xyz,directionalLights[0].direction),0.),6.);
    #endif
    gl_FragColor.rgb=mix(gl_FragColor.rgb,c,f); }
#endif`;

export class Satelite { // foto real: color del suelo, de los techos y de los árboles
  constructor(img, verdor, rel) {
    const lee = m => { const c = document.createElement('canvas'); c.width = m.width; c.height = m.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(m, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
    this.img = img; this.d = lee(img); this.v = lee(verdor); this.rel = rel; this.lin = new Float32Array(256).map((_, i) => { const v = i / 255; return v < .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  }
  #k(m, x, z) { const i = Math.min(m.width - 1, Math.max(0, Math.floor((x / this.rel.ancho + .5) * m.width))), j = Math.min(m.height - 1, Math.max(0, Math.floor((z / this.rel.alto + .5) * m.height))); return (j * m.width + i) * 4; }
  color(x, z) { const k = this.#k(this.d, x, z), d = this.d.data, l = this.lin; return [l[d[k]], l[d[k + 1]], l[d[k + 2]]]; }
  verde(x, z) { return this.v.data[this.#k(this.v, x, z)] / 255; }
}

export function terreno(rel, sat, rects, mont) {
  const w = rel.nx + 1, h = rel.ny + 1, n = w * h, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(rel.nx * rel.ny * 6);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { pos.set([i * rel.cx - rel.ancho / 2, rel.H[k] / 10, j * rel.cy - rel.alto / 2], k * 3); uv.set([i / rel.nx, j / rel.ny], k * 2); }
  for (let j = 0, q = 0; j < rel.ny; j++) for (let i = 0; i < rel.nx; i++) { const a = j * w + i; idx.set([a, a + w, a + 1, a + 1, a + w, a + w + 1], q); q += 6; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const cs = document.createElement('canvas'); cs.width = sat.img.width; cs.height = sat.img.height; cs.getContext('2d').drawImage(sat.img, 0, 0);
  // huella construida: de cerca, el suelo entre casas es tierra y cemento, no techo
  const c = document.createElement('canvas'); c.width = 2048; c.height = Math.round(2048 * rel.alto / rel.ancho); const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.scale(2048 / rel.ancho, 2048 / rel.ancho); x.fillStyle = 'rgba(255,255,255,.5)';
  for (let i = 0; i < rects.length; i += 6) { const s = Math.sqrt(rects[i + 2] * rects[i + 3]) / 10 + 11; x.fillRect(rects[i] * U - s / 2, rects[i + 1] * U - s / 2, s, s); }
  const uU = { value: tex(c) }, m = new THREE.MeshLambertMaterial({ map: tex(cs, true), polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  m.onBeforeCompile = s => {
    s.uniforms.uUrb = uU;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;uniform sampler2D uUrb;' + RUIDO)
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 sa=diffuseColor.rgb; float dc=length(vM-cameraPosition), ve=smoothstep(1.02,1.3,sa.g/(sa.r+.004)), ur=texture2D(uUrb,vMapUv).r, ce=1.-smoothstep(900.,4200.,dc), mu=1.-smoothstep(60.,420.,dc);
      float a=fb(vM.xz/23.), b=fb(vM.xz/3.1), d=ns(vM.xz/.28);
      vec3 tierra=mix(vec3(.235,.185,.135),vec3(.20,.195,.18),smoothstep(.35,.65,a)); tierra=mix(tierra,vec3(.075,.10,.04),smoothstep(.55,.7,fb(vM.xz/9.+40.))*.75);
      vec3 k=mix(sa,mix(tierra,sa*.62,.25),ur*ce*(1.-ve*.8));
      k=mix(k,k*mix(vec3(1.25,1.12,.85),vec3(.7,.85,.7),a),.55*ce);
      k*=1.+ce*(b-.5)*.7+mu*((ns(vM.xz/.9)-.5)*.45+(d-.5)*.4); diffuseColor.rgb=k;`);
  };
  const malla = new THREE.Mesh(g, m); malla.receiveShadow = true;
  // montañas lejanas reales, hasta 45 km
  const q = mont.n, H = new Uint16Array(bytes(mont.m)), mp = new Float32Array(q * q * 3), mi = []; const R = mont.radio;
  for (let j = 0, k = 0; j < q; j++) for (let i = 0; i < q; i++, k++) { const X = -R + 2 * R * i / (q - 1), Z = -R + 2 * R * j / (q - 1), dentro = Math.min(rel.ancho / 2 - Math.abs(X), rel.alto / 2 - Math.abs(Z)); mp.set([X, H[k] - (dentro > 400 ? 400 : dentro > -200 ? 45 : 0), Z], k * 3); if (i && j) mi.push(k - q - 1, k - 1, k - q, k - q, k - 1, k); }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setIndex(mi); mg.computeVertexNormals();
  const mm = new THREE.MeshLambertMaterial(); mm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vM;' + RUIDO).replace('#include <color_fragment>', 'float a=fb(vM.xz/900.),b=fb(vM.xz/140.);diffuseColor.rgb=mix(vec3(.032,.058,.026),vec3(.115,.098,.055),smoothstep(.42,.68,a*.7+b*.35-(vM.y-1000.)/2600.))*(.65+.7*b);'); };
  malla.add(new THREE.Mesh(mg, mm));
  return malla;
}

// ---------- edificios
// bloque sin repellar, cal, crema y algunos muros pintados y desteñidos, como se ven en las laderas
const PARED = ['#8f8a83','#9b958c','#857f77','#a39a8c','#d8d2c5','#cfc6b4','#e0dbd0','#c9b48d','#c2a274','#aa8c7b','#8fa9a0','#8ba3ad','#b7b39a','#8c7266'].map(col);
const TORRE = ['#b9b6ae','#d2cdc3','#8d9499','#a79c8d','#c4bfb5'].map(col);
function materialCasa(inst) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: !inst });
  m.onBeforeCompile = s => {
    s.uniforms.uNoche = comun.uNoche; s.uniforms.uCielo = comun.uCielo;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec4 vC;varying float vR;varying vec2 vT;flat varying float vW;flat varying vec3 vTe,vEs;attribute vec3 aT;${inst ? '' : 'attribute vec4 aC;'}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTe=aT;' + (inst ? `
      vec3 E=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vEs=E; vT=position.xz*E.xz;
      vR=step(.05,normal.y); vC=vec4(abs(normal.x)>.5?(position.z+.5)*E.z:(position.x+.5)*E.x,(1.-position.y)*E.y,E.y,fract(sin(dot(instanceMatrix[3].xz,vec2(12.9,78.2)))*4375.5)); vW=vC.w;`
        : `vEs=vec3(0.); vT=position.xz; vC=aC; vW=aC.w; vR=step(.05,normal.y);`));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vC;varying float vR;varying vec2 vT;flat varying float vW;flat varying vec3 vTe,vEs;uniform float uNoche;uniform vec3 uCielo;vec3 luzV=vec3(0.);' + RUIDO)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float sd=vW*97.; bool alta=vC.z>17.;
      if(vR>.5){
        vec3 z=vTe; float an=fwidth(vT.x)+fwidth(vT.y), fi=1.-smoothstep(.05,.3,an); float man=fb(vT*.35+sd), oxi=smoothstep(.56,.74,fb(vT*vec2(.22,.9)+sd*3.));
        bool teja=z.r>z.b*1.75;
        if(alta) z=vec3(.22,.215,.205); else { z=mix(z,vec3(.17,.078,.04),oxi*(teja?.1:.62)*step(.35,fract(sd*.37))); }
        z*=.66+.68*man; z*=1.-fi*(teja?.3:.17)*(.5+.5*sin(vT.x*(teja?28.:21.)))-fi*.16*step(.93,fract(vT.x*1.05+vW))-fi*(teja?.22:.0)*step(.8,fract(vT.y*2.6));
        if(vEs.x>0.&&vC.y<.02){ vec2 e=vEs.xz*.5-abs(vT); float r=min(e.x,e.y); z=mix(z,vec3(.30,.285,.26),(1.-step(.22,r))*.8); z*=mix(.62,1.,smoothstep(.2,1.1,r)); }
        diffuseColor.rgb=z;
      } else {
        float alto=vC.z-vC.y; vec2 q=vec2(vC.x/(alta?3.2:2.9)+.12,vC.y/3.05), f=fract(q), c=floor(q); float aa=max(fwidth(q.x),fwidth(q.y)), le=smoothstep(.22,.9,aa);
        float tipo=fract(sd*.71); vec2 ex=alta?(tipo<.45?vec2(-.1,.27):vec2(.12,.2)):vec2(.3,.29); vec2 lo=smoothstep(ex,ex+.02+aa,f)*smoothstep(ex,ex+.02+aa,1.-f);
        float hay=step(alta?.03:.45,hs(c+floor(sd*31.))), v=lo.x*lo.y*hay*(1.-le);
        // muro: chorreaduras, humedad, bloque visto
        vec2 mu=vec2(vC.x,vC.y); float ch=fb(vec2(mu.x*1.7+sd,mu.y*.16)), hu=fb(mu*.42+sd); vec3 p=diffuseColor.rgb;
        p*=.62+.42*hu+.3*ch; p=mix(p,p*vec3(.62,.58,.52),smoothstep(.5,.72,ch)*exp(-vC.y*.22)*.8); p*=mix(.5,1.,smoothstep(-.2,2.4,alto));
        float fi=1.-smoothstep(.02,.1,aa*3.); if(vW<.34&&!alta){ float hil=vC.y/.2; float jx=step(.95,fract(vC.x/.4+.5*mod(floor(hil),2.))),jy=step(.9,fract(hil)); p*=1.-.3*max(jx,jy)*fi; }
        p*=1.-.28*(1.-smoothstep(.0,.05+aa,f.y))*(1.-le);
        vec3 V=normalize(vViewPosition); float fr=pow(1.-abs(dot(V,normalize(vNormal))),3.); vec3 vi=mix(vec3(.022,.027,.03),uCielo*.55,.1+.75*fr)*(.6+.8*hs(c+sd));
        vec2 ma=abs(fract((f-ex)/(1.-2.*ex)*vec2(2.,1.))-.5); float marco=step(.44,ma.x)*fi; vi=mix(vi,vec3(.25),marco*.7);
        // planta baja: portones y puertas de metal
        float pb=step(alto,2.7)*step(.62,hs(vec2(floor(q.x),sd)))*step(.12,f.x)*step(f.x,.86)*(1.-le); vec3 po=mix(vec3(.10,.035,.03),mix(vec3(.05,.07,.085),vec3(.17,.17,.165),step(.6,hs(vec2(c.x,sd+3.)))),step(.35,hs(vec2(c.x,sd+9.)))); po*=.75+.35*step(.5,fract(vC.x*7.))*fi+.2*hu;
        p=mix(p,vi,v*(1.-pb)); p=mix(p,po,pb); p=mix(p,p*.72,le*(alta?.7:.35)); diffuseColor.rgb=p;
        float on=step(.66,hs(c*1.7+floor(sd*17.))), ti=hs(c+sd*5.); vec3 lu=ti<.6?vec3(1.,.56,.2):ti<.88?vec3(.85,.93,1.):vec3(1.,.78,.45); luzV=lu*uNoche*(v*on*(1.-pb)*1.1+le*.09*step(.5,vW));
      }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=luzV;');
  };
  return m;
}
function geoTecho() { // caja con techo a dos aguas
  const y = .74, P = [], t = (...a) => P.push(...a.flat()), A = [-.5, 0, -.5], B = [.5, 0, -.5], C = [.5, 0, .5], D = [-.5, 0, .5], a = [-.5, y, -.5], b = [.5, y, -.5], c = [.5, y, .5], d = [-.5, y, .5], r = [-.5, 1, 0], s = [.5, 1, 0], e = .54, k = y - .021, a2 = [-e, k, -e], b2 = [e, k, -e], c2 = [e, k, e], d2 = [-e, k, e], r2 = [-e, 1, 0], s2 = [e, 1, 0];
  t(A, a, b, A, b, B, C, c, d, C, d, D, B, b, c, B, c, C, D, d, a, D, a, A, b, s, c, d, r, a, a2, r2, s2, a2, s2, b2, c2, s2, r2, c2, r2, d2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}
export function edificios(rel, rects, formas, sat) {
  const techoDe = (x, z, a, b) => { const c = sat.color(x, z), L = (c[0] + c[1] + c[2]) / 3; let k = (.72 + a * .5) * Math.max(1, .13 / (L + .01)), t = c[0] / (c[2] + .01) > 1.22 ? 1.18 : .7; if (b < .035) return [.05 * k, .13 * k, .19 * k]; if (b < .06) return [.06 * k, .15 * k, .11 * k]; return c.map(v => Math.max(.02, L + (v - L) * t) * k); };
  const grupo = new THREE.Group(), n = rects.length / 6, trozos = new Map(), caja = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), techo = geoTecho(), mat = materialCasa(true), mat2 = materialCasa(false);
  { const i = caja.index.array, ok = []; for (let k = 0; k < i.length; k += 3) if (caja.attributes.normal.getY(i[k]) > -.5) ok.push(i[k], i[k + 1], i[k + 2]); caja.setIndex(ok); }
  const azar = i => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5; return s - Math.floor(s); };
  grupo.cajas = new Map();
  for (let i = 0; i < n; i++) {
    const o = i * 6, x = rects[o] * U - rel.ancho / 2, z = rects[o + 1] * U - rel.alto / 2, w = rects[o + 2] / 10, d = rects[o + 3] / 10, h = (rects[o + 5] >> 1) / 10;
    const t2 = h < 8 && w * d < 260 && azar(i) < .6, k = Math.floor(x / TROZO) + ',' + Math.floor(z / TROZO) + (t2 ? 't' : 'c');
    let l = trozos.get(k); if (!l) trozos.set(k, l = { t2, x: Math.floor(x / TROZO), z: Math.floor(z / TROZO), l: [] }); l.l.push(i);
    const q = Math.floor(x / 60) + ',' + Math.floor(z / 60); let m = grupo.cajas.get(q); if (!m) grupo.cajas.set(q, m = []); m.push(x, z, w / 2, d / 2, rects[o + 4] / 65535 * Math.PI);
  }
  grupo.trozos = []; grupo.tanques = []; const tanque = new THREE.CylinderGeometry(.52, .6, 1.35, 10).translate(0, .9, 0), mtanque = new THREE.MeshLambertMaterial();
  for (const T of trozos.values()) {
    T.l.sort((a, b) => rects[b * 6 + 2] * rects[b * 6 + 3] * rects[b * 6 + 5] - rects[a * 6 + 2] * rects[a * 6 + 3] * rects[a * 6 + 5]);
    const m = new THREE.InstancedMesh(Object.assign(new THREE.BufferGeometry(), { index: (T.t2 ? techo : caja).index, attributes: { ...(T.t2 ? techo : caja).attributes } }), mat, T.l.length), M = m.instanceMatrix.array, C = new Float32Array(T.l.length * 3), TT = new Float32Array(T.l.length * 3), tk = []; let lo = 1e9, hi = 0;
    T.l.forEach((i, j) => {
      const o = i * 6, x = rects[o] * U - rel.ancho / 2, z = rects[o + 1] * U - rel.alto / 2, w = rects[o + 2] / 10, d = rects[o + 3] / 10, a = rects[o + 4] / 65535 * Math.PI, c = Math.cos(a), s = Math.sin(a); let h = (rects[o + 5] >> 1) / 10;
      let g0 = 1e9, g1 = 0; for (const [p, q] of [[.5, .5], [-.5, .5], [.5, -.5], [-.5, -.5]]) { const g = rel.alt(x + p * w * c - q * d * s, z + p * w * s + q * d * c); g0 = Math.min(g0, g); g1 = Math.max(g1, g); }
      const H = h + Math.min(g1 - g0, 12) + .6; if (T.t2) h += 1.2;
      M.set([w * c, 0, w * s, 0, 0, H, 0, 0, -d * s, 0, d * c, 0, x, g0 - .6, z, 1], j * 16);
      const p = (h > 16 ? TORRE : PARED)[Math.floor(azar(i + .5) * (h > 16 ? 5 : 14))]; C.set([p.r, p.g, p.b], j * 3); TT.set(techoDe(x, z, azar(i + .7), azar(i + .2)), j * 3); if (!T.t2 && azar(i + .9) < .2 && w > 4 && d > 4) tk.push(x + (azar(i) - .5) * w * .5, g0 - .6 + H, z + (azar(i + .1) - .5) * d * .5, azar(i + .4)); lo = Math.min(lo, g0); hi = Math.max(hi, g0 + H);
    });
    m.instanceColor = new THREE.InstancedBufferAttribute(C, 3); m.geometry.setAttribute('aT', new THREE.InstancedBufferAttribute(TT, 3));
    if (tk.length) { const K = new THREE.InstancedMesh(tanque, mtanque, tk.length / 4), Mx = new THREE.Matrix4(); for (let q = 0; q < tk.length; q += 4) { Mx.makeScale(1, .9 + tk[q + 3] * .5, 1).setPosition(tk[q], tk[q + 1], tk[q + 2]); K.setMatrixAt(q / 4, Mx); K.setColorAt(q / 4, col(tk[q + 3] < .7 ? '#1b1c1e' : tk[q + 3] < .85 ? '#c9bfa8' : '#3f6f9c')); } K.computeBoundingSphere(); K.castShadow = true; K.visible = false; grupo.add(K); grupo.tanques.push(K); }
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3((T.x + .5) * TROZO, (lo + hi) / 2, (T.z + .5) * TROZO), TROZO * .74 + (hi - lo) / 2);
    m.castShadow = m.receiveShadow = true; m.total = T.l.length; grupo.add(m); grupo.trozos.push(m);
  }
  // plantas irregulares
  const G = new Map();
  formas.forEach((f, i) => {
    const an = f.slice(2).map(a => { const r = []; let x = 0, y = 0; for (let k = 0; k < a.length; k += 2) { x += a[k]; y += a[k + 1]; r.push(new THREE.Vector2(x * U - rel.ancho / 2, y * U - rel.alto / 2)); } return r; }), pts = an[0], hu = an.slice(1);
    if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse(); for (const o of hu) if (!THREE.ShapeUtils.isClockWise(o)) o.reverse();
    const k = Math.floor(pts[0].x / (TROZO * 2)) + ',' + Math.floor(pts[0].y / (TROZO * 2)); let g = G.get(k); if (!g) G.set(k, g = { p: [], n: [], c: [], a: [], t: [] });
    let g0 = 1e9, g1 = 0; for (const p of pts) { const q = rel.alt(p.x, p.y); g0 = Math.min(g0, q); g1 = Math.max(g1, q); }
    const y0 = g0 - .6, H = f[0] / 10 + Math.min(g1 - g0, 12) + .6, y1 = y0 + H, r = azar(i + .3), C = (f[0] > 160 ? TORRE : PARED)[Math.floor(r * (f[0] > 160 ? 5 : 14))], te = techoDe(pts[0].x * .5 + pts[pts.length >> 1].x * .5, pts[0].y * .5 + pts[pts.length >> 1].y * .5, azar(i + .7), 1);
    const v = (x, y, z, nx, ny, nz, u) => { g.p.push(x, y, z); g.n.push(nx, ny, nz); g.c.push(C.r, C.g, C.b); g.a.push(u, y1 - y, H, r); g.t.push(...te); };
    for (const R of an) { let u = 0; R.forEach((a, j) => { const b = R[(j + 1) % R.length], L = a.distanceTo(b) || 1, nx = (b.y - a.y) / L, nz = -(b.x - a.x) / L;
      for (const [p, y, q] of [[a, y0, 0], [a, y1, 0], [b, y1, L], [a, y0, 0], [b, y1, L], [b, y0, L]]) v(p.x, y, p.y, nx, 0, nz, u + q); u += L; }); }
    const todos = an.flat(); for (const t of THREE.ShapeUtils.triangulateShape(pts, hu)) for (const j of [t[2], t[1], t[0]]) v(todos[j].x, y1, todos[j].y, 0, 1, 0, 0);
  });
  for (const g of G.values()) { const b = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', g.p, 3], ['normal', g.n, 3], ['color', g.c, 3], ['aC', g.a, 4], ['aT', g.t, 3]]) b.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); const m = new THREE.Mesh(b, mat2); m.castShadow = m.receiveShadow = true; grupo.add(m); }
  mat2.side = THREE.DoubleSide;
  // devuelve un empujón si el punto cae dentro de una casa
  grupo.choque = (x, z, r) => { const cx = Math.floor(x / 60), cz = Math.floor(z / 60); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const l = grupo.cajas.get((cx + a) + ',' + (cz + b)); if (l) for (let i = 0; i < l.length; i += 5) { const dx = x - l[i], dz = z - l[i + 1], c = Math.cos(l[i + 4]), s = Math.sin(l[i + 4]); if (Math.abs(dx * c + dz * s) < l[i + 2] + r && Math.abs(-dx * s + dz * c) < l[i + 3] + r) return true; } } return false; };
  return grupo;
}

// ---------- calles
function cinta(b, pts, ancho, cod, rel, alto, real2026) { // pts: [x,z,y|NaN]
  const P = []; for (let i = 0; i < pts.length; i++) { if (i) { const a = pts[i - 1], c = pts[i], L = Math.hypot(c[0] - a[0], c[1] - a[1]), m = Math.max(1, Math.ceil(L / 10)); for (let k = 1; k < m; k++) { const t = k / m; P.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]); } } P.push(pts[i]); }
  const n = P.length, base = b.p.length / 3, S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  let puente = null;
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], c = P[i], d = P[Math.min(n - 1, i + 1)]; let ux = c[0] - a[0], uz = c[1] - a[1], vx = d[0] - c[0], vz = d[1] - c[1]; const lu = Math.hypot(ux, uz) || 1, lv = Math.hypot(vx, vz) || 1; ux /= lu; uz /= lu; vx /= lv; vz /= lv;
    let tx = ux + vx, tz = uz + vz; const lt = Math.hypot(tx, tz) || 1; tx /= lt; tz /= lt; const e = i && i < n - 1 ? 1 / Math.max(.55, Math.hypot(ux + vx, uz + vz) / 2) : 1;
    const nx = -tz * e, nz = tx * e, w = ancho / 2, fin = Math.min(S[i], S[n - 1] - S[i]);
    // los extremos se alargan un poco para cerrar los cruces
    const q = i === 0 ? -w * .5 : i === n - 1 ? w * .5 : 0, x = c[0] + tx * q, z = c[1] + tz * q;
    const alto0 = !isNaN(c[2]); const ys = [];
    for (const l of [-1, 1]) { const X = x + nx * w * l, Z = z + nz * w * l; let y = rel.alt(X, Z); if (alto0) y = Math.max(y, c[2]); ys.push(y); b.p.push(X, y + alto, Z); b.r.push(l, S[i], ancho, cod); b.n.push(nx * l, nz * l, fin, real2026); }
    if (i) { const k = base + i * 2; b.i.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    if (alto0 && b.lado) { const v = [x - nx * w, ys[0] + alto, z - nz * w, x + nx * w, ys[1] + alto, z + nz * w]; if (puente) for (const o of [0, 3]) { const A = puente, B2 = v, t = b.lado; const p1 = [A[o], A[o + 1] + .5, A[o + 2]], p2 = [A[o], A[o + 1] - 1.3, A[o + 2]], p3 = [B2[o], B2[o + 1] + .5, B2[o + 2]], p4 = [B2[o], B2[o + 1] - 1.3, B2[o + 2]]; t.push(...p1, ...p2, ...p3, ...p3, ...p2, ...p4); } puente = v; } else puente = null;
  }
}
const nuevo = lado => ({ p: [], r: [], n: [], i: [], lado });
function geo(b) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(b.r, 4)); g.setAttribute('aN', new THREE.Float32BufferAttribute(b.n, 4)); g.setIndex(b.i); return g; }
const ENSANCHA = (minpx) => `
  float dc=length(cameraPosition-position); float falta=max(0.,dc*uPix*${minpx}*ESC-aR.z*.5);
  transformed.xz+=aN.xy*falta; transformed.y+=min(dc*.0016,7.);`;

export function calles(red, rel) {
  const grupo = new THREE.Group(), T = new Map(), lado = [];
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, comun, { uCol: { value: COLOR_CLASE.map(col) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR,aN;varying vec4 vR,vN;uniform float uPix,uReal;uniform float uVer[13];uniform vec3 uCol[13];varying vec3 vK;varying float vD;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      int cl=int(mod(aR.w,16.)+.5); vR=aR; vN=aN; vK=uCol[cl]; ${ENSANCHA('(cl==0?2.2:cl<3?1.7:cl==3?1.15:cl<7?.62:.4)').replace('ESC', 'mix(1.,.42,uReal)')} vD=dc; if(uVer[cl]<.5) transformed=vec3(0.,-9e4,0.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vR,vN;varying vec3 vK;varying float vD;uniform float uNoche,uReal,u2026;vec3 luzV=vec3(0.);' + RUIDO)
      .replace('#include <color_fragment>', `
      float cl=mod(vR.w,16.), dos=1.-step(15.5,vR.w), an=(cl>.5&&cl<6.5)?1.1:0., u=vR.x*vR.z*.5, w=vR.z*.5-an, aa=fwidth(u)+.01, ed=mod(vN.w,2.), su=floor(vN.w*.5+.01), r=uReal, seg=floor(vN.w/16.);
      vec3 mapa=mix(vK,ed>.5?vec3(0.,.42,1.):vec3(.55,.55,.53),u2026);
      vec2 q=vec2(u,vR.y); float ce=1.-smoothstep(120.,520.,vD), g=fb(q*vec2(.7,.12)+cl*9.), gr=mix(.5,ns(q*9.),ce), pa=smoothstep(.6,.66,ns(q*vec2(.45,.17)+31.));
      su=mod(su,8.); vec3 k=cl<3.5?vec3(.088,.087,.088):mix(vec3(.105,.103,.10),vec3(.235,.225,.205),smoothstep(.35,.62,ns(vec2(vR.y*.004,vR.w)+vN.w)));
      if(su>1.5&&su<4.5||cl>10.5) k=mix(vec3(.25,.175,.115),vec3(.185,.14,.10),g); else if(su>4.5||cl>7.5&&cl<9.5) k=vec3(.215,.18,.155)*(1.-.3*ce*max(step(.88,fract(q.x*4.)),step(.88,fract(q.y*4.+.5*mod(floor(q.x*4.),2.)))));
      k*=.72+.5*g+.22*(gr-.5); k=mix(k,k*.68,pa*ce*.8); float rod=exp(-pow((abs(abs(u)-w*.5)-.75)/.28,2.)); k*=1.-.16*rod;
      if(cl<7.5){ float dent=smoothstep(5.,9.,vN.z), raya=step(.5,fract(vR.y/7.)), gas=smoothstep(.2,.55,ns(q*vec2(3.,.6))); vec3 lc=vec3(.42);
        float borde=smoothstep(.08+aa,.08,abs(abs(u)-(w-.35)))*step(cl,2.5), centro=smoothstep(.07+aa,.07,abs(u))*mix(1.,raya,step(1.5,cl))*(dos>.5?1.:raya)*step(cl,3.5);
        if(dos>.5) lc=mix(lc,vec3(.45,.26,.03),step(borde,centro)); k=mix(k,lc,max(borde,centro)*dent*ce*gas*.85); }
      if(an>0.){ float ac=smoothstep(w-aa,w+aa,abs(u))*step(5.,vN.z+(cl<6.5?2.5:0.)); vec3 cem=vec3(.27,.255,.235)*(.7+.55*fb(q*.9+3.))*(1.-.25*ce*step(.94,fract(vR.y/1.6))); cem=mix(cem,vec3(.33,.31,.28),step(abs(u),w+.16)*.6); k=mix(k,cem,ac); }
      k=mix(mapa,k,r); luzV=mapa*.2*(1.-r)*(1.-uNoche); diffuseColor.rgb*=k;
      float farol=exp(-pow((mod(vR.y,38.)-19.)/7.5,2.));
      if(cl<8.5) luzV+=uNoche*mix(mapa*.7,k*vec3(1.,.6,.27)*(farol*1.5+.2)*(cl<3.5?1.3:.8),r);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=luzV;');
  };
  const C = TROZO * 2;
  for (let s = 0; s < red.n; s++) {
    const a = red.ini[s], z = red.ini[s + 1], q = (a + z) >> 1, k = Math.floor(red.X[q] / C) + ',' + Math.floor(red.Z[q] / C), f = red.info[s]; let b = T.get(k); if (!b) T.set(k, b = nuevo(lado));
    const pts = []; for (let i = a; i < z; i++) pts.push([red.X[i], red.Z[i], red.P[i]]);
    cinta(b, pts, red.ancho(s) + (f[1] > 0 && f[1] < 7 ? 2.2 : 0), f[1] + (f[2] ? 16 : 0), rel, .32 + (12 - f[1]) * .035, (f[6] >= 2601 ? 1 : 0) + 2 * f[5] + 16 * (s % 13));
  }
  for (const b of T.values()) { const g = new THREE.Mesh(geo(b), m); g.receiveShadow = true; g.renderOrder = 1; grupo.add(g); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lado, 3)); lg.computeVertexNormals();
  const lm = new THREE.Mesh(lg, new THREE.MeshLambertMaterial({ color: '#c4bdb1', side: THREE.DoubleSide })); lm.castShadow = lm.receiveShadow = true; grupo.add(lm); grupo.puentes = lm;
  return grupo;
}
export function resalte(listas, rel, color, ancho = 9) { // cinta brillante sobre calles o rutas
  const b = nuevo(null); for (const l of listas) if (l.length > 1) cinta(b, l, ancho, 0, rel, 1.1, 0);
  const m = new THREE.ShaderMaterial({ uniforms: { ...comun, uC: { value: col(color) } }, side: THREE.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    vertexShader: `attribute vec4 aR,aN;varying float u;uniform float uPix;void main(){vec3 transformed=position;u=aR.x;${ENSANCHA('2.6').replace('ESC', '1.')}transformed.y+=min(dc*.002,8.);gl_Position=projectionMatrix*viewMatrix*vec4(transformed,1.);}`,
    fragmentShader: 'varying float u;uniform vec3 uC;void main(){gl_FragColor=vec4(mix(uC,vec3(1.),smoothstep(.62,.72,abs(u))),.94);\n#include <colorspace_fragment>\n}' });
  const r = new THREE.Mesh(geo(b), m); r.renderOrder = 3; r.frustumCulled = false; return r;
}

function follaje(pino) { // izquierda: de lado; derecha: desde arriba
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); let s = pino ? 5 : 11; const a = () => (s = s * 16807 % 2147483647) / 2147483647;
  x.fillStyle = 'rgba(70,74,60,0.004)'; x.fillRect(0, 0, 512, 256);
  const hoja = (X, Y, l, luz) => { const v = Math.round(60 + luz * 165 + a() * 30); x.fillStyle = `rgb(${v * .97 | 0},${v | 0},${v * .8 | 0})`; x.beginPath(); x.ellipse(X, Y, l, l * (pino ? .3 : .6), a() * 6.3, 0, 7); x.fill(); };
  x.strokeStyle = '#4d4338'; x.lineWidth = pino ? 7 : 10; x.beginPath(); x.moveTo(128, 256); x.quadraticCurveTo(122, 180, 130, pino ? 40 : 120); x.stroke(); x.lineWidth = 3; for (let i = 0; i < 9; i++) { const y = 80 + i * 13, d = i % 2 ? 1 : -1; x.beginPath(); x.moveTo(127, y + 25); x.lineTo(127 + d * (40 + a() * 28), y); x.stroke(); }
  const B = []; for (let i = 0; i < (pino ? 17 : 15); i++) { if (pino) { const t = i / 17; B.push([128 + (a() - .5) * 150 * (.25 + t * .75), 28 + t * 135 + a() * 10, 17 + t * 15]); } else { const g = a() * 6.3, r = Math.sqrt(a()); B.push([128 + Math.cos(g) * r * 78, 92 + Math.sin(g) * r * 55, 28 + a() * 16]); } }
  B.sort((p, q) => q[1] - p[1]); for (const [X, Y, R] of B) for (let i = 0; i < 230; i++) { const g = a() * 6.3, r = Math.sqrt(a()) * R, dx = Math.cos(g) * r, dy = Math.sin(g) * r * .75; hoja(X + dx, Y + dy, 2 + a() * 3.4, Math.max(0, .5 - dy / R * .55 - Y / 900 + (a() - .5) * .3)); }
  for (let b = 0; b < 16; b++) { const g = a() * 6.3, r = Math.sqrt(a()) * 74, X = 384 + Math.cos(g) * r, Y = 128 + Math.sin(g) * r; for (let i = 0; i < 230; i++) { const h = a() * 6.3, q = Math.sqrt(a()) * 38; hoja(X + Math.cos(h) * q, Y + Math.sin(h) * q, 2 + a() * 3.4, .62 - q / 95 + (a() - .5) * .35); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function arboles(rel, sat, red, casas, cuantos) { // dónde hay copa lo dice el satélite; cada árbol concreto es aproximado
  const grupo = new THREE.Group(), T = new Map(); let r = 7; const az = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0, n = 0; i < cuantos * 14 && n < cuantos; i++) {
    const x = (az() - .5) * rel.ancho, z = (az() - .5) * rel.alto, v = sat.verde(x, z), urb = Math.hypot(x + 400, (z - 700) * 1.15) < 5600; if (az() > (urb ? .3 + v * 1.1 : v * .22)) continue;
    if (v < .1 && sat.color(x, z)[1] > .2 && az() < .75) continue;
    const c = red.cerca(x, z, 9, null); if (c && c.d < red.ancho(c.s) / 2 + 1.8) continue; if (casas.choque(x, z, .8)) continue; n++;
    const y = rel.alt(x, z), p = y > 1090 && az() < .85 && v > .3, q = Math.floor(x / 1800) + ',' + Math.floor(z / 1800) + (p ? 'p' : 'h'); let l = T.get(q); if (!l) T.set(q, l = { p, l: [] }); l.l.push([x, y, z, (p ? 11 + az() * 10 : 4.5 + az() * 7) * (v < .2 ? .75 : 1), az(), sat.color(x, z)]);
  }
  const P = [], N = [], V = []; const cara = (a, b, c, d, u0, n) => { for (const [p, u, v] of [[a, 0, 0], [b, 1, 0], [c, 1, 1], [a, 0, 0], [c, 1, 1], [d, 0, 1]]) { P.push(...p); N.push(n[0] + p[0] * .9, n[1], n[2] + p[2] * .9); V.push(u0 + u * .5, v); } };
  for (let i = 0; i < 3; i++) { const g = i * Math.PI / 3, c = Math.cos(g) * .5, s = Math.sin(g) * .5; cara([-c, 0, -s], [c, 0, s], [c, 1, s], [-c, 1, -s], 0, [0, .75, 0]); }
  for (const [y, e] of [[.5, .5], [.74, .4]]) cara([-e, y, e], [e, y, e], [e, y, -e], [-e, y, -e], .5, [0, 1, 0]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2));
  const mat = [false, true].map(p => { const m = new THREE.MeshLambertMaterial({ map: follaje(p), alphaTest: .32, side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); }; return m; }), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), ejeY = new THREE.Vector3(0, 1, 0), C = new THREE.Color(); grupo.trozos = [];
  for (const t of T.values()) { const n = t.l.length, I = new THREE.InstancedMesh(g, mat[+t.p], n); t.l.forEach(([x, y, z, h, a, c], i) => { const w = h * (t.p ? .62 + a * .2 : 1 + a * .35); M.compose(new THREE.Vector3(x, y - .3, z), Q.setFromAxisAngle(ejeY, a * 6.3), new THREE.Vector3(w, h, w)); I.setMatrixAt(i, M); const L = c[1] > .16 ? .5 : 1; I.setColorAt(i, C.setRGB(Math.min(.3, .05 + c[0] * L * 1.1) * (.8 + a * .7), Math.min(.34, .085 + c[1] * L * 1.25) * (.85 + a * .4), Math.min(.17, .03 + c[2] * L * .8))); }); I.computeBoundingSphere(); I.castShadow = true; I.total = n; grupo.add(I); grupo.trozos.push(I); }
  return grupo;
}

export function luces(red, rel, paso) { // farolas y focos: ámbar, blanco y verdoso, como en las fotos nocturnas
  const p = [], c = []; const L = [[1, .5, .16], [1, .56, .2], [.92, .96, 1], [.62, 1, .78], [1, .74, .4]];
  for (let s = 0; s < red.n; s++) { if (red.clase(s) > 7) continue; let q = 19; for (let k = red.ini[s]; k < red.ini[s + 1] - 1; k++) for (; q < red.S[k + 1]; q += paso) { const t = (q - red.S[k]) / (red.S[k + 1] - red.S[k]), h = Math.sin(s * 12.9 + q * 3.3) * 43758.5, a = h - Math.floor(h); const dx = red.X[k + 1] - red.X[k], dz = red.Z[k + 1] - red.Z[k], l = Math.hypot(dx, dz) || 1, w = red.ancho(s) / 2 + .9; p.push(red.X[k] + dx * t - dz / l * w, red.altura(k, t) + 6.8, red.Z[k] + dz * t + dx / l * w); const e = L[Math.floor(a * 5)], f = red.clase(s) < 4 ? 1.7 : .55 + a * .7; c.push(e[0] * f, e[1] * f, e[2] * f); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const m = new THREE.ShaderMaterial({ uniforms: comun, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec3 color;varying vec3 k;uniform float uPix,uNoche;void main(){vec4 e=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*e;float d=length(e.xyz);gl_Position.z-=.00004*gl_Position.w;float s=3.4/(d*uPix);gl_PointSize=clamp(s,3.4,90.);k=color*1.7*uNoche*min(1.,.55+s*.1)*exp(-d*.00004);}', fragmentShader: 'varying vec3 k;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*5.)*.75+exp(-r*r*40.)*1.6;if(r>1.)discard;gl_FragColor=vec4(k*a*(1.-r),1.);\n#include <colorspace_fragment>\n}' });
  const P = new THREE.Points(g, m); P.frustumCulled = false; P.renderOrder = 4; return P;
}

export class Cables { // postes y marañas de cables, solo alrededor de quien va por la calle
  constructor(red, rel) {
    this.red = red; this.rel = rel; this.g = new THREE.Group(); this.x = 1e9; const N = this.N = 420;
    const u = (...l) => { const P = [], n = []; for (const a of l) { const b = a.index ? a.toNonIndexed() : a; P.push(...b.attributes.position.array); n.push(...b.attributes.normal.array); } const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return b; };
    this.p = new THREE.InstancedMesh(u(new THREE.CylinderGeometry(.1, .17, 9.4, 8).translate(0, 4.7, 0), new THREE.BoxGeometry(.1, .1, 1.9).translate(0, 8.7, 0), new THREE.CylinderGeometry(.2, .2, .7, 8).translate(.32, 7.4, 0), new THREE.BoxGeometry(.08, .08, 1.5).translate(0, 7, .8), new THREE.BoxGeometry(.2, .1, .5).translate(0, 6.95, 1.6)), new THREE.MeshLambertMaterial({ color: '#77716a' }), N); this.p.frustumCulled = false; this.p.castShadow = true;
    this.l = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#0c0c0e', transparent: true, opacity: .8, fog: false })); this.l.frustumCulled = false; this.g.add(this.p, this.l); this.g.visible = false;
  }
  cerca(x, z) {
    if (Math.hypot(x - this.x, z - this.z) < 90) return false; this.x = x; this.z = z; const R = this.red, v = new Set(), M = new THREE.Matrix4(), L = []; let n = 0;
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const l = R.rejilla.get((Math.floor(x / 80) + a) + ',' + (Math.floor(z / 80) + b)); if (l) for (let i = 0; i < l.length; i += 2) v.add(l[i]); }
    for (const s of v) { const c = R.clase(s); if (c < 1 || c > 6 || R.info[s][3] || R.largo(s) < 34) continue; const w = R.ancho(s) / 2 + .75, T = R.largo(s), m = Math.max(1, Math.round((T - 16) / 38)); let ant = null, k = R.ini[s];
      for (let i = 0; i <= m; i++) { const q = 8 + (T - 16) * i / m; while (k < R.ini[s + 1] - 2 && R.S[k + 1] < q) k++; if (!isNaN(R.P[k])) { ant = null; continue; } const l = R.S[k + 1] - R.S[k] || 1, t = (q - R.S[k]) / l, dx = (R.X[k + 1] - R.X[k]) / l, dz = (R.Z[k + 1] - R.Z[k]) / l, X = R.X[k] + dx * l * t - dz * w, Z = R.Z[k] + dz * l * t + dx * w, Y = this.rel.alt(X, Z);
        if (n < this.N) { M.makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(dz, 0, -dx)).setPosition(X, Y - .2, Z); this.p.setMatrixAt(n++, M); }
        const pu = [[8.75, -.85], [8.75, 0], [8.75, .85], [7.3, .12], [6.75, .1], [6.6, -.1], [6.35, .05], [6.2, .15]].map(([h, o]) => [X + dz * o, Y + h, Z - dx * o]);
        if (ant) pu.forEach((b, j) => { const a = ant[j], fl = j < 3 ? .5 : .75 + (j * 7 + s) % 5 * .16; let u = a; for (let e = 1; e <= 6; e++) { const t = e / 6, r = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - fl * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; L.push(...u, ...r); u = r; } }); ant = pu; } }
    this.p.count = n; this.p.instanceMatrix.needsUpdate = true; this.l.geometry.dispose(); this.l.geometry = new THREE.BufferGeometry(); this.l.geometry.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); return true;
  }
}

// ---------- cielo, sol y hora
export function cielo(escena) {
  const sol = new THREE.DirectionalLight('#fff', 3), hemi = new THREE.HemisphereLight('#fff', '#998', 1.5); escena.add(sol, sol.target, hemi); escena.fog = new THREE.Fog('#fff', .00003, .3);
  const u = { a: { value: col('#5aa') }, b: { value: col('#fff') }, s: { value: new THREE.Vector3() }, k: { value: col('#fff') }, n: { value: 1 }, uNoche: comun.uNoche };
  const domo = new THREE.Mesh(new THREE.SphereGeometry(30000, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: u,
    vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform vec3 a,b,s,k;uniform float uNoche,n;${RUIDO}
    void main(){vec3 v=normalize(d);float y=max(v.y,0.),q=max(dot(v,s),0.);vec3 c=mix(b,a,1.-exp(-y*3.4));c+=k*(pow(q,5.)*.10+pow(q,40.)*.22+pow(q,900.)*1.5+smoothstep(.99992,.99997,q)*30.);
    vec2 p=v.xz/(y+.09); float f=fb(p*.9+3.)*.62+fb(p*2.7+9.)*.38, f2=fb((p+s.xz*.12)*.9+3.)*.62+fb((p+s.xz*.12)*2.7+9.)*.38, m=smoothstep(.5,.72,f)*smoothstep(.015,.16,y);
    vec3 lu=mix(b*.62,k*.85+b*.55,clamp(.55+(f-f2)*5.,0.,1.)); lu=mix(lu,b*.55,smoothstep(.62,.95,f)*.5); lu=mix(lu,vec3(.20,.115,.05)*(1.1-y),uNoche);
    c=mix(c,lu,m*.86); c+=vec3(.075,.045,.02)*uNoche*exp(-y*7.); vec3 g=floor(v*260.); c+=uNoche*(1.-m)*step(.9982,hs(g.xy+g.z*17.))*smoothstep(.1,.4,v.y)*.5;
    gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  domo.frustumCulled = false; domo.renderOrder = -10; escena.add(domo);
  //      altura cenit     horizonte  sol       fSol luzCielo  luzSuelo  fHemi bruma nubes
  const K = [[-90, '#02040a', '#0a0d16', '#7f95cc', .16, '#3a4869', '#33281f', .85, .00002, 0], [-9, '#03060f', '#131623', '#7f95cc', .16, '#3f4d70', '#35291f', .9, .000024, 0], [-3, '#1c2c52', '#a8705a', '#ff8a55', .25, '#56628c', '#33292a', .9, .00004, 0], [3, '#2f5488', '#e0a272', '#ff9a52', 2.5, '#7e93bd', '#5a4a3d', 1.4, .000046, .1], [14, '#2a5fa3', '#b9c0c4', '#ffd09a', 4.2, '#9dbbe0', '#7a6a55', 1.55, .000034, .3], [38, '#1d57a6', '#9fbdd6', '#fff0da', 4.6, '#a9c8ee', '#85775f', 1.6, .000027, .42], [90, '#1d57a6', '#9fbdd6', '#fff7ea', 4.7, '#aecbf0', '#85775f', 1.65, .000025, .42]];
  const dir = new THREE.Vector3();
  return { sol, dir, hora(h) {
    const hoy = new Date(), N = (hoy - new Date(hoy.getFullYear(), 0, 0)) / 864e5, dec = -23.44 * Math.PI / 180 * Math.cos(2 * Math.PI * (N + 10) / 365), la = 14.09 * Math.PI / 180, H = (h - 11.81) * Math.PI / 12;
    const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H)), e = -Math.cos(dec) * Math.sin(H), n = Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(H);
    const g = alt * 180 / Math.PI; let i = 0; while (i < K.length - 2 && K[i + 1][0] < g) i++; const A = K[i], B = K[i + 1], t = Math.min(1, Math.max(0, (g - A[0]) / (B[0] - A[0]))), mix = j => col(A[j]).lerp(col(B[j]), t), num = j => A[j] + (B[j] - A[j]) * t;
    u.a.value = mix(1); u.b.value = mix(2); u.k.value = mix(3).multiplyScalar(THREE.MathUtils.smoothstep(g, -7, 1)); u.s.value.set(e, Math.sin(alt), -n); escena.fog.color.copy(u.b.value).lerp(u.a.value, .22); escena.fog.near = num(8); escena.fog.far = num(9); comun.uCielo.value.copy(u.b.value);
    if (g > -2.5) dir.set(e, Math.max(Math.sin(alt), .09), -n).normalize(); else dir.set(-.45, .75, -.4).normalize();
    sol.color = mix(3); sol.intensity = num(4); hemi.color = mix(5); hemi.groundColor = mix(6); hemi.intensity = num(7); comun.uNoche.value = 1 - THREE.MathUtils.smoothstep(g, -5, 3); return g;
  } };
}

function geoCarro() { // furgoneta doble cabina: perfil extruido con cantos redondeados
  const P = [], N = [], C = [], une = (g, c) => { const b = g.index ? g.toNonIndexed() : g; P.push(...b.attributes.position.array); N.push(...b.attributes.normal.array); for (let i = 0; i < b.attributes.position.count; i++) C.push(...c); };
  const ex = (pts, w, bi, c) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))); une(new THREE.ExtrudeGeometry(s, { depth: w - bi * 2, bevelEnabled: true, bevelSize: bi, bevelThickness: bi, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -(w - bi * 2) / 2), c); };
  ex([[-2.45, .5], [-2.45, 1.02], [-.95, 1.05], [1.0, 1.06], [2.2, .95], [2.42, .78], [2.42, .42], [1.9, .36], [-2.3, .38]], 1.82, .07, [1, 1, 1]);
  ex([[-.95, 1.04], [-.78, 1.62], [-.5, 1.68], [.35, 1.66], [1.05, 1.06]], 1.58, .09, [.035, .045, .055]); ex([[-.72, 1.66], [-.5, 1.72], [.3, 1.7], [.42, 1.64]], 1.46, .05, [1, 1, 1]);
  une(new THREE.BoxGeometry(1.35, .06, 1.45).translate(-1.7, 1.08, 0), [.05, .05, .05]);
  for (const x of [-1.5, 1.52]) for (const z of [-.8, .8]) { une(new THREE.CylinderGeometry(.38, .38, .26, 16).rotateX(Math.PI / 2).translate(x, .38, z), [.018, .018, .02]); une(new THREE.CylinderGeometry(.21, .21, .28, 10).rotateX(Math.PI / 2).translate(x, .38, z), [.32, .32, .33]); }
  une(new THREE.BoxGeometry(.05, .16, 1.6).translate(2.47, .5, 0), [.06, .06, .06]); une(new THREE.BoxGeometry(.05, .14, 1.6).translate(-2.5, .52, 0), [.2, .2, .2]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
function pintura() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.onBeforeCompile = s => { s.uniforms.uNoche = comun.uNoche; s.uniforms.uCielo = comun.uCielo;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;uniform float uNoche;uniform vec3 uCielo;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 V=normalize(vViewPosition),n=normalize(vNormal),up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); float fr=.05+.6*pow(1.-max(dot(V,n),0.),4.), ar=dot(reflect(-V,n),up); totalEmissiveRadiance+=uCielo*fr*smoothstep(-.1,.5,ar)*(1.-uNoche*.8)*step(.42,vP.y);
      float fa=step(2.3,abs(vP.x))*step(.62,vP.y)*step(vP.y,.86)*step(.5,abs(vP.z)); totalEmissiveRadiance+=fa*(vP.x>0.?vec3(1.,.93,.78)*(.35+2.4*uNoche):vec3(.5,.012,.01)*(.35+1.6*uNoche)); }`); };
  return m;
}
export function carro() { const m = new THREE.InstancedMesh(geoCarro(), pintura(), 1); m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, col('#d9dad8')); m.castShadow = true; m.frustumCulled = false; const g = new THREE.Group(); g.add(m); return g; }

export class Trafico { // vehículos simulados que siguen la red real
  constructor(red, n) {
    this.red = red; this.n = n; const g = geoCarro(), m = pintura();
    this.malla = new THREE.InstancedMesh(g, m, n); this.malla.frustumCulled = false; const c = ['#dedfdd', '#c9cac8', '#1d1f22', '#7d8287', '#6e1a1e', '#23395a', '#d8d6cf', '#45484d'].map(col);
    const s = []; let t = 0; for (let i = 0; i < red.n; i++) if (red.clase(i) < 4) { t += red.largo(i) * [3, 2.4, 1.6, 1][red.clase(i)]; s.push([t, i]); }
    this.c = []; for (let i = 0; i < n; i++) { let r = Math.random() * t, a = 0, b = s.length - 1; while (a < b) { const q = (a + b) >> 1; s[q][0] < r ? a = q + 1 : b = q; } const e = s[a][1], o = red.info[e][2]; this.c.push({ s: e, p: Math.random() * red.largo(e), d: o === 1 ? 1 : o === 2 ? -1 : Math.random() < .5 ? 1 : -1, k: .7 + Math.random() * .5 }); this.malla.setColorAt(i, c[i % 8]); }
    this.M = new THREE.Matrix4();
  }
  paso(dt, cam) {
    const R = this.red, m = this.M.elements;
    this.c.forEach((c, i) => {
      c.p += c.d * c.k * R.vel(c.s) * dt; const L = R.largo(c.s);
      if (c.p < 0 || c.p > L) {
        const f = R.info[c.s][8], nd = c.d > 0 ? f[f.length - 1] : f[1], fin = c.d > 0 ? R.ini[c.s + 1] - R.ini[c.s] - 1 : 0; let op = [];
        if (f.length && (c.d > 0 ? f[f.length - 2] : f[0]) === fin) { const l = R.nodos[nd]; for (let j = 0; j < l.length; j += 2) { const s = l[j], q = R.info[s]; if (s === c.s || q[1] > 6) continue; const p = R.S[R.ini[s] + l[j + 1]], w = q[1] === R.clase(c.s) ? 6 : q[1] < 4 ? 2 : .15; if (q[2] !== 2 && p < R.largo(s) - 1) op.push([w, s, p, 1]); if (q[2] !== 1 && p > 1) op.push([w, s, p, -1]); } }
        if (op.length) { let r = Math.random() * op.reduce((a, o) => a + o[0], 0); const o = op.find(o => (r -= o[0]) <= 0) || op[0]; c.s = o[1]; c.p = o[2]; c.d = o[3]; }
        else if (!R.info[c.s][2]) { c.d *= -1; c.p = Math.min(L, Math.max(0, c.p)); } else c.p = c.d > 0 ? 0 : L;
      }
      const a = R.ini[c.s], z = R.ini[c.s + 1] - 1; let k = a; while (k < z - 1 && R.S[k + 1] < c.p) k++; const l = R.S[k + 1] - R.S[k] || 1, t = Math.min(1, Math.max(0, (c.p - R.S[k]) / l)), dx = (R.X[k + 1] - R.X[k]) / l * c.d, dz = (R.Z[k + 1] - R.Z[k]) / l * c.d, w = R.ancho(c.s) * .24;
      const x = R.X[k] + (R.X[k + 1] - R.X[k]) * t - dz * w, zz = R.Z[k] + (R.Z[k + 1] - R.Z[k]) * t + dx * w, dc = Math.hypot(x - cam.x, zz - cam.z, 1000 - cam.y), e = Math.min(1.8, Math.max(1, dc / 2200)), y = Math.max(R.altura(k, t), R.rel.alt(x, zz)) + .55 + Math.min(dc * .0016, 7);
      m[0] = dx * e; m[1] = 0; m[2] = dz * e; m[3] = 0; m[4] = 0; m[5] = e; m[6] = 0; m[7] = 0; m[8] = -dz * e; m[9] = 0; m[10] = dx * e; m[11] = 0; m[12] = x; m[13] = y; m[14] = zz; m[15] = 1; this.malla.setMatrixAt(i, this.M);
    }); this.malla.instanceMatrix.needsUpdate = true;
  }
}
