// Air Melody — start screen: a floating cluster of banded spheres, seen through
// lens boxes that trail the pointer and re-render it in another look.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const root = document.getElementById('start');
const cv = document.getElementById('hc');
const lensLayer = document.getElementById('lenses');
const meta = document.getElementById('meta');
if (!root || !cv) throw new Error('no start screen');

const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, alpha: false });
renderer.autoClear = false;
let W = 0, H = 0, DPR = 1;

const scene = new THREE.Scene();
const BG = new THREE.Color('#d6dde8');
scene.background = BG;
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
camera.position.set(0, 0.25, 10.5);
camera.layers.enable(1);

const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// ---------- cluster ----------
// one palette per instrument (same order as the app's INSTR): cream + a soft and a deep tone
const INST = [
  { id: 'supersaw', name: 'SUPERSAW', look: 4, pal: ['#e4ff4a', '#5ef0c4', '#27c95a', '#00a2a0'] },
  { id: 'chime',    name: 'CHIME',    look: 5, pal: ['#86dcff', '#8e7bff', '#1d5cff', '#2fb6ff'] },
  { id: 'pluck',    name: 'BUBBLE',   look: 0, pal: ['#fff4b8', '#ffe94d', '#ffab00', '#ff5a1f'] },
  { id: 'b808',     name: '808',      look: 1, pal: ['#ff9ad6', '#ff5fb0', '#ff1f4b', '#ff7a6a'] },
  { id: 'vox',      name: 'VOX CHOP', look: 7, pal: ['#ffc08a', '#ffb347', '#ff8a3d', '#ff3d6e'] },
  { id: 'glitch',   name: 'GLITCH',   look: 2, pal: ['#e2a8ff', '#ff6be6', '#b44dff', '#4c2bff'] },
];
const WEIGHT = [0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]; // a few more green & blue, like the reference
const glow = INST.map(() => ({ value: 0 }));

const bandVS = /* glsl */`
  varying vec3 vN; varying vec3 vL; varying vec3 vV;
  void main(){ vL = position; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`;
const bandFS = /* glsl */`
  uniform vec3 c[4]; uniform float time, seed, freq, speed, glow; uniform vec3 dir;
  varying vec3 vN; varying vec3 vL; varying vec3 vV;
  vec3 pal(float t){ float f = fract(t)*4.; int i = int(floor(f)); float u = smoothstep(0.,1.,fract(f));
    vec3 a = c[0], b = c[1];
    if(i==1){ a=c[1]; b=c[2]; } else if(i==2){ a=c[2]; b=c[3]; } else if(i==3){ a=c[3]; b=c[0]; }
    return mix(a,b,u); }
  void main(){
    vec3 n = normalize(vN);
    float t = dot(normalize(vL), dir)*freq*.5 + time*speed + seed + .08*sin(vL.x*3.+time*.7);
    vec3 col = pal(t);
    float d = max(dot(n, normalize(vec3(.35,.85,.55))), 0.);
    float sh = .58 + .42*d;
    sh *= mix(.86, 1., smoothstep(-.9,.2,n.y));
    sh *= mix(.72, 1., smoothstep(0., .55, normalize(vV).z));
    col = mix(col, c[2]*1.25 + .08, glow*.55);
    gl_FragColor = vec4(col*sh + glow*.06, 1.);
  }`;

const sphereGeo = new THREE.SphereGeometry(1, 64, 40);
const chromeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.1, envMap: envTex, envMapIntensity: 2.6 });
const cluster = new THREE.Group();
cluster.scale.setScalar(0.84);
scene.add(cluster);

// pack spheres: random in a ball, then relax so they overlap only a little
const N = 44, balls = [];
let seedR = 7;
const rnd = () => (seedR = (seedR * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < N; i++) {
  const r = 0.28 + Math.pow(rnd(), 1.6) * 0.62;
  const p = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(Math.pow(rnd(), .5) * 1.6);
  balls.push({ p, r });
}
for (let it = 0; it < 160; it++) {
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    const a = balls[i], b = balls[j], d = a.p.distanceTo(b.p), min = (a.r + b.r) * 0.94;
    if (d < min && d > 1e-4) { const push = b.p.clone().sub(a.p).multiplyScalar((min - d) / d * 0.5); a.p.sub(push); b.p.add(push); }
  }
  for (const b of balls) b.p.multiplyScalar(0.985); // gravity to centre
}
const bandMats = [];
balls.forEach((b, i) => {
  const inst = WEIGHT[Math.floor(rnd() * WEIGHT.length)], set = INST[inst].pal;
  const m = new THREE.ShaderMaterial({
    vertexShader: bandVS, fragmentShader: bandFS,
    uniforms: {
      c: { value: set.map(h => new THREE.Color(h)) }, time: { value: 0 }, seed: { value: rnd() * 10 }, glow: glow[inst],
      freq: { value: 0.75 + rnd() * 0.55 }, speed: { value: 0.05 + rnd() * 0.07 },
      dir: { value: new THREE.Vector3(rnd() * .5 - .25, 1, rnd() * .5 - .25).normalize() },
    },
  });
  bandMats.push(m);
  const mesh = new THREE.Mesh(sphereGeo, m);
  mesh.position.copy(b.p); mesh.scale.setScalar(b.r);
  mesh.userData = { base: b.p.clone(), ph: rnd() * 6.28, amp: 0.03 + rnd() * 0.05, inst, r: b.r };
  cluster.add(mesh);
});

// soft contact shadow (layer 1: kept out of the normal pass)
const sc = document.createElement('canvas'); sc.width = sc.height = 256;
const sg = sc.getContext('2d'), grd = sg.createRadialGradient(128, 128, 0, 128, 128, 128);
grd.addColorStop(0, 'rgba(55,64,86,.8)'); grd.addColorStop(.5, 'rgba(55,64,86,.42)'); grd.addColorStop(1, 'rgba(70,80,100,0)');
sg.fillStyle = grd; sg.fillRect(0, 0, 256, 256);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = -2.35; shadow.scale.set(5.6, 2.4, 1);
shadow.layers.set(1);
scene.add(shadow);

let chrome = false;
function setChrome(on) { chrome = on; cluster.children.forEach((m, i) => m.material = on ? chromeMat : bandMats[i]); }

// ---------- passes ----------
let colRT, nrmRT;
const normalMat = new THREE.MeshNormalMaterial();
function makeTargets() {
  colRT && colRT.dispose(); nrmRT && nrmRT.dispose();
  const w = Math.round(W * DPR), h = Math.round(H * DPR);
  colRT = new THREE.WebGLRenderTarget(w, h, { samples: 4, depthTexture: new THREE.DepthTexture(w, h) });
  nrmRT = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
}

const fxFS = /* glsl */`
  uniform sampler2D tCol, tNrm, tDep; uniform vec2 res; uniform float dpr, time, mode, k, near, far;
  float luma(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
  vec3 toS(vec3 c){ return pow(max(c,0.), vec3(1./2.2)); }
  float lin(float d){ return near*far/(far - d*(far-near)); }
  vec3 N(vec2 uv){ return texture2D(tNrm, uv).rgb*2.-1.; }
  float edge(vec2 uv, float s){
    vec2 o = s/res; vec3 n = N(uv); float z = lin(texture2D(tDep,uv).x);
    float e = 0.;
    for(int i=0;i<4;i++){ vec2 d = i==0?vec2(o.x,0.):i==1?vec2(-o.x,0.):i==2?vec2(0.,o.y):vec2(0.,-o.y);
      e += length(n - N(uv+d)); e += step(.12, abs(z - lin(texture2D(tDep,uv+d).x)))*1.5; }
    return e; }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5); }
  vec3 hexc(float r,float g,float b){ return vec3(r,g,b)/255.; }
  void main(){
    vec2 fc = gl_FragCoord.xy, uv = fc/res, p = fc/dpr;
    vec3 c = toS(texture2D(tCol, uv).rgb);
    bool bg = texture2D(tDep, uv).x > .99999;
    vec3 n = N(uv);
    vec3 o = c;
    int m = mode < -.5 ? -1 : int(mode + .5);
    if(m==0){ // halftone
      vec2 q = mat2(.7071,-.7071,.7071,.7071)*p/7.; vec2 cl = fract(q)-.5;
      vec2 cc = (floor(q)+.5); vec2 sp = mat2(.7071,.7071,-.7071,.7071)*cc*7.*dpr/res;
      float L = luma(toS(texture2D(tCol, sp).rgb)); bool sb = texture2D(tDep, sp).x > .99999;
      float r = sb ? .14 : .08 + .52*pow(clamp((1.-L)*1.35,0.,1.), .75);
      o = mix(hexc(17.,17.,17.), hexc(244.,240.,230.), smoothstep(r-.05, r+.05, length(cl)));
    } else if(m==1){ // thermal
      float v = bg ? 0. : clamp(pow(max(n.z,0.),1.3)*.85 + luma(c)*.25, 0., 1.);
      vec3 a=hexc(44.,32.,236.), b=hexc(120.,52.,255.), d=hexc(236.,52.,180.), e=hexc(255.,58.,96.), f=hexc(255.,214.,74.);
      o = v<.35 ? mix(a,b,v/.35) : v<.62 ? mix(b,d,(v-.35)/.27) : v<.85 ? mix(d,e,(v-.62)/.23) : mix(e,f,(v-.85)/.15);
    } else if(m==2){ // dot matrix
      vec2 cell = floor(p/6.); vec2 cp = (cell+.5)*6.*dpr/res;
      float e = edge(cp, 2.*dpr); float L = luma(toS(texture2D(tCol,cp).rgb));
      bool on = e > .55 || (L > .86 && hash(cell + floor(time*2.)) < .08 && texture2D(tDep,cp).x < .99999);
      float dd = length(fract(p/6.)-.5);
      o = on ? mix(vec3(1.), vec3(.04), smoothstep(.16,.26,dd)) : vec3(.04);
    } else if(m==3){ // toon line art
      float e = edge(uv, 1.4*dpr);
      vec3 fill = bg ? hexc(214.,214.,214.) : (n.z < .32 ? hexc(232.,232.,232.) : hexc(252.,252.,252.));
      o = mix(fill, hexc(20.,20.,20.), smoothstep(.35,.75,e));
    } else if(m==4){ // scanline + chroma
      float off = (3. + 3.*sin(time*2.+p.y*.02))*dpr/res.x;
      float gl = step(.985, hash(vec2(floor(p.y/9.), floor(time*6.)))) * .02;
      vec2 u2 = uv + vec2(gl,0.);
      vec3 s = toS(vec3(texture2D(tCol,u2+vec2(off,0.)).r, texture2D(tCol,u2).g, texture2D(tCol,u2-vec2(off,0.)).b));
      s = mix(s, vec3(luma(s))*hexc(190.,215.,255.)*1.15, .55);
      o = s * (.78 + .22*step(1.5, mod(p.y, 3.)));
    } else if(m==5){ // x-ray
      float f = bg ? 0. : pow(1.-max(n.z,0.), 2.2);
      float e = edge(uv, 1.2*dpr);
      o = mix(hexc(3.,18.,20.), hexc(40.,214.,224.), f) + vec3(.55,1.,1.)*smoothstep(.6,1.2,e)*.6;
      if(!bg) o += hexc(6.,60.,64.)*.6;
    } else if(m==6){ // wire globe
      float e = edge(uv, 1.3*dpr);
      float lat = asin(clamp(n.y,-1.,1.)), lon = atan(n.x, n.z);
      float g1 = abs(fract(lat*7./3.14159)-.5), g2 = abs(fract(lon*7./3.14159)-.5);
      float w = .035;
      float l1 = 1.-smoothstep(w*.5, w, .5-g1), l2 = 1.-smoothstep(w*.5, w, .5-g2);
      float line = bg ? 0. : max(l1,l2);
      o = mix(bg ? hexc(236.,236.,236.) : hexc(250.,250.,250.), hexc(25.,25.,25.), max(line*.85, smoothstep(.4,.9,e)));
    } else if(m==7){ // mosaic
      vec2 cell = floor(p/12.); vec2 cp = (cell+.5)*12.*dpr/res;
      vec3 s = toS(texture2D(tCol,cp).rgb);
      o = floor(s*4.+.5)/4.;
      vec2 f = fract(p/12.); o *= .9 + .1*step(.08, min(f.x,f.y));
    } else if(m==8){ o = mix(c, vec3(1.), .82); } else { o = c; }
    if(m<0 && bg) o = c + vec3(.035,.03,.025)*(uv.y-.45)*1.6;
    gl_FragColor = vec4(mix(c, o, k), 1.);
  }`;
const fx = new THREE.ShaderMaterial({
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: fxFS,
  uniforms: { tCol: { value: null }, tNrm: { value: null }, tDep: { value: null }, res: { value: new THREE.Vector2() },
    dpr: { value: 1 }, time: { value: 0 }, mode: { value: -1 }, k: { value: 1 }, near: { value: camera.near }, far: { value: camera.far } },
  depthTest: false, depthWrite: false,
});
const quadScene = new THREE.Scene();
quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fx));
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// ---------- sound: borrow the app's synth ----------
const AM = () => window.__am || {};
let soundOn = false;
const soundBtn = document.getElementById('snd');
function enableSound() {
  const am = AM(); if (!am.initAudio) return;
  if (!am.ac) am.initAudio();
  am.ac && am.ac.resume && am.ac.resume();
  soundOn = true; if (soundBtn) { soundBtn.textContent = 'sound on'; soundBtn.classList.add('on'); }
}
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = m => NAMES[m % 12] + (Math.floor(m / 12) - 1);
function noteAt(y) { // same mapping as the app: top = high, pentatonic
  const N = AM().NOTES || [81, 79, 76, 74, 72, 69, 67, 64, 62, 60, 57];
  const span = N.slice(4, N.length - 4); // keep the homepage in a friendly middle range
  return span[Math.max(0, Math.min(span.length - 1, Math.floor(y / H * span.length)))];
}
let lastNote = 0;
function sound(inst, midi, x, vel = .8) {
  glow[inst].value = 1; pump.kick(2.2);
  const am = AM();
  if (!soundOn || !am.play || !am.ac) return;
  const now = performance.now(); if (now - lastNote < 55) return; lastNote = now;
  am.play(INST[inst].id, midi, x / W * 1.6 - .8, vel);
}

// ---------- lens boxes (trail mechanics) ----------
const LOOKS = ['halftone', 'thermal', 'dotmatrix', 'lineart', 'scanline', 'x-ray', 'wireframe', 'mosaic'];
const DARK = new Set([1, 2, 5]);
const CFG = { threshold: .085, size: [.08, .24], travel: .9, grow: .7, maximum: 20, scatter: .1,
  flash: .09, flicker: .14, drift: .12, life: [3, 7.5], idleSwap: [1.6, 3.6] };
const pump = { v: 0, vel: 0, kick(a) { this.vel += a; },
  step(dt) { const acc = -140 * this.v - 11 * this.vel; this.vel += acc * dt; this.v += this.vel * dt; } };
const boxes = [];
let nextId = 1, lastInst = -1, T = 0;
const scale = () => W < H ? W * 1.15 : Math.min(H, W * .8);
const rnd2 = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
function pickInst() { let i; do { i = Math.floor(Math.random() * INST.length); } while (i === lastInst); return lastInst = i; }

function makeEl(b) {
  const el = document.createElement('div');
  el.className = 'lens ' + b.outline + (b.corners ? ' cn' + (b.filled ? ' cf' : '') : '');
  el.innerHTML = '<s></s><s></s><s></s><s></s><i></i>';
  lensLayer.appendChild(el); b.el = el; b.lab = el.lastChild; return b;
}
function newBox(o) {
  const s = rnd2(CFG.size[0], CFG.size[1]) * scale() * (o.big ? 1.9 : 1), ar = rnd2(.65, 1.55);
  const inst = o.inst ?? pickInst();
  const b = Object.assign({ id: nextId++, inst, look: INST[inst].look, born: T, leaving: null,
    w: s * Math.sqrt(ar), h: s / Math.sqrt(ar), outline: pick(['solid', 'solid', 'faint', 'brackets']),
    corners: Math.random() < .4, filled: Math.random() < .5, label: o.big ? 'in' : pick(['below', 'none', 'none']),
    expires: Infinity, origin: [lead[0], lead[1]] }, o);
  boxes.push(makeEl(b)); return b;
}
const living = () => boxes.filter(b => b.leaving === null);
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2)) *
  Math.max(0, Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2));
function trim(nb) {
  const r = { x: nb.to[0], y: nb.to[1], w: nb.w, h: nb.h };
  for (const b of living()) { if (b === nb) continue;
    const q = { x: b.to[0], y: b.to[1], w: b.w, h: b.h };
    if (overlap(r, q) / (q.w * q.h) > .5) b.leaving = T; }
  let L = living();
  while (L.length > CFG.maximum) { const o = L.filter(b => b !== nb).sort((a, b) => a.born - b.born)[0]; if (!o) break; o.leaving = T; L = living(); }
}
function spawnTrail(from, to, silent) {
  const b = newBox({ from: [...from], to: [...to], trail: true });
  trim(b);
  if (!silent) sound(b.inst, b.note = noteAt(to[1]), to[0]); else { b.note = noteAt(to[1]); glow[b.inst].value = .6; }
  burst(to[0], to[1], b.inst, silent ? .6 : 1); if (!silent) noteTag(to[0], to[1], b.inst, b.note);
  if (Math.random() < CFG.scatter) scatter();
}
function scatter() {
  const to = [rnd2(.08, .92) * W, rnd2(.14, .86) * H];
  const b = newBox({ from: to, to, trail: false, big: Math.random() < .5 });
  b.expires = T + rnd2(CFG.life[0], CFG.life[1]); b.note = noteAt(to[1]); trim(b);
}

// ---------- particles: rhythm-game sparks, hit rings, note tags ----------
const pc = document.createElement('canvas');
pc.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
lensLayer.after(pc);
const pg = pc.getContext('2d');
const parts = [], rings = [], tags = [], ribbon = [];
const INK = '#14161c';
const instCol = i => INST[Math.max(0, i)].pal[2];
// trail colour follows what is underneath: white over the spheres / dark lenses, blue over pale ground
const TBLUE = [29, 92, 255], px1 = new Uint8Array(4);
const trailMix = rp => { const l = rp && rp.lum; if (l == null) return 0; const t = Math.min(1, Math.max(0, (l - .66) / .14)); return t * t * (3 - 2 * t); };
const trailCol = t => `rgb(${Math.round(255 + (TBLUE[0] - 255) * t)},${Math.round(255 + (TBLUE[1] - 255) * t)},${Math.round(255 + (TBLUE[2] - 255) * t)})`;
const probes = [];
function sampleUnder() {
  const gl = renderer.getContext(); let n = 0;
  while (probes.length) { const rp = probes.pop(); const x = Math.round(rp.x * DPR), y = Math.round((H - rp.y) * DPR);
    if (x < 0 || y < 0 || x >= W * DPR || y >= H * DPR) { rp.lum = 0; continue; }
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1); rp.lum = (.2126 * px1[0] + .7152 * px1[1] + .0722 * px1[2]) / 255; }
  for (let i = ribbon.length - 1; i >= 0 && n < 8; i--) { const rp = ribbon[i]; if (rp.lum != null) continue;
    const x = Math.round(rp.x * DPR), y = Math.round((H - rp.y) * DPR);
    if (x < 0 || y < 0 || x >= W * DPR || y >= H * DPR) { rp.lum = 0; continue; }
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1); n++;
    rp.lum = (.2126 * px1[0] + .7152 * px1[1] + .0722 * px1[2]) / 255; }
}
function sparkTrail(x, y, vx, vy, inst, light, rp) {
  const n = light ? (Math.random() < .5 ? 1 : 0) : 2 + (Math.random() * 2 | 0);
  for (let k = 0; k < n; k++) parts.push({ x: x + rnd2(-8, 8), y: y + rnd2(-8, 8),
    vx: -vx * .06 + rnd2(-40, 40), vy: -vy * .06 + rnd2(-70, 0), life: rnd2(.5, 1.1), age: 0,
    s: rnd2(3, 7), kind: pick(['sq', 'sq', 'dot', 'plus']), col: '#ffffff', white: true, rp, g: -40, drag: 1.2 });
}
function burst(x, y, inst, big = 1) {
  const rp = { x, y, lum: null }; probes.push(rp);
  rings.push({ x, y, age: 0, life: .5 + .15 * big, r1: 64 * big, rp, sq: Math.random() < .5 });
  const n = Math.round(22 * big);
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2 + rnd2(-.25, .25), sp = rnd2(160, 420) * big;
    parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rnd2(.45, .95), age: 0, s: rnd2(4, 9),
      kind: pick(['sq', 'dot', 'plus', 'star']), col: '#ffffff', white: true, rp, g: 160, drag: 3.8, spin: rnd2(-8, 8) });
  }
  if (parts.length > 700) parts.splice(0, parts.length - 700);
}
function noteTag(x, y, inst, note) { tags.push({ x, y, age: 0, life: 1.1, txt: '♪ ' + noteName(note), col: instCol(inst) }); }
function star(g, s) { g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? s * .32 : s, a = i * Math.PI / 4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); }
function drawParticles(dt) {
  pg.setTransform(DPR, 0, 0, DPR, 0, 0); pg.clearRect(0, 0, W, H);
  // ribbon behind the cursor
  while (ribbon.length && T - ribbon[0].t > .32) ribbon.shift();
  for (let i = 1; i < ribbon.length; i++) {
    const a = ribbon[i - 1], b = ribbon[i], k = 1 - (T - b.t) / .32;
    pg.globalAlpha = k * .95; const tb = trailMix(b); pg.strokeStyle = trailCol(tb); pg.lineWidth = 1.5 + 10 * k; pg.lineCap = 'round'; pg.shadowColor = 'rgba(40,52,90,.28)'; pg.shadowBlur = 10 * (1 - tb);
    pg.beginPath(); pg.moveTo(a.x, a.y); pg.lineTo(b.x, b.y); pg.stroke();
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]; r.age += dt; if (r.age > r.life) { rings.splice(i, 1); continue; }
    const k = r.age / r.life, e = 1 - Math.pow(1 - k, 3), rad = 6 + r.r1 * e;
    pg.globalAlpha = 1 - k; pg.strokeStyle = trailCol(trailMix(r.rp)); pg.lineWidth = 5 * (1 - k) + .8;
    pg.beginPath(); if (r.sq) pg.rect(r.x - rad, r.y - rad, rad * 2, rad * 2); else pg.arc(r.x, r.y, rad, 0, Math.PI * 2); pg.stroke();
    if (k < .5) { pg.globalAlpha = (1 - k * 2) * .9; pg.strokeStyle = INK; pg.lineWidth = 1;
      const r2 = rad * .55; pg.beginPath(); pg.arc(r.x, r.y, r2, 0, Math.PI * 2); pg.stroke(); }
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.age += dt; if (p.age > p.life) { parts.splice(i, 1); continue; }
    const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vy *= dr; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    const k = 1 - p.age / p.life, s = p.s * (.35 + .65 * k);
    pg.globalAlpha = Math.min(1, k * 1.8); pg.fillStyle = p.white ? trailCol(trailMix(p.rp)) : p.col;
    pg.save(); pg.translate(p.x, p.y); pg.rotate((p.spin || 0) * p.age);
    if (p.kind === 'sq') pg.fillRect(-s / 2, -s / 2, s, s);
    else if (p.kind === 'dot') { pg.beginPath(); pg.arc(0, 0, s * .55, 0, Math.PI * 2); pg.fill(); }
    else if (p.kind === 'plus') { pg.fillRect(-s, -s * .18, s * 2, s * .36); pg.fillRect(-s * .18, -s, s * .36, s * 2); }
    else star(pg, s * 1.4);
    pg.restore();
  }
  pg.font = '600 12px "IBM Plex Mono",monospace'; pg.textAlign = 'center';
  for (let i = tags.length - 1; i >= 0; i--) {
    const t = tags[i]; t.age += dt; if (t.age > t.life) { tags.splice(i, 1); continue; }
    const k = t.age / t.life, y = t.y - 18 - 42 * (1 - Math.pow(1 - k, 2));
    pg.globalAlpha = k < .15 ? k / .15 : 1 - Math.max(0, (k - .55) / .45);
    pg.fillStyle = '#fff'; pg.fillRect(t.x - 24, y - 11, 48, 16); pg.strokeStyle = INK; pg.lineWidth = 1; pg.strokeRect(t.x - 24, y - 11, 48, 16);
    pg.fillStyle = INK; pg.fillText(t.txt, t.x, y + 1);
  }
  pg.globalAlpha = 1;
}

// pointer
const ptr = { x: -1, y: -1, real: false, lastMove: -9, active: false };
let spawnPt = null, lead = [0, 0], idleT = 0;
function moveTo(x, y, silent) {
  const px0 = ptr.x, py0 = ptr.y;
  ptr.x = x; ptr.y = y;
  const inst = lastInst < 0 ? 0 : lastInst;
  const jump = px0 < 0 || Math.hypot(x - px0, y - py0) > 160;
  if (jump) ribbon.length = 0;
  const rp = { x, y, t: T, inst }; ribbon.push(rp);
  if (!jump) sparkTrail(x, y, (x - px0) * 60, (y - py0) * 60, inst, silent, rp);
  if (!spawnPt) { spawnPt = [x, y]; return; }
  if (Math.hypot(x - spawnPt[0], y - spawnPt[1]) > CFG.threshold * scale()) {
    spawnTrail(spawnPt, [x, y], silent); spawnPt = [x, y];
  }
}
root.addEventListener('pointermove', e => {
  if (e.target.closest('button,a')) return;
  ptr.real = true; ptr.lastMove = T; idleT = 0; moveTo(e.clientX, e.clientY, false);
});
root.addEventListener('pointerleave', () => { spawnPt = null; });
// click: sound on + every box jumps somewhere new, with a chord
cv.addEventListener('pointerdown', e => {
  enableSound();
  lead = [e.clientX, e.clientY];
  const L = living();
  L.forEach((b, i) => {
    const to = [rnd2(.08, .92) * W, rnd2(.14, .86) * H];
    b.from = [b.x ?? b.to[0], b.y ?? b.to[1]]; b.to = to; b.born = T; b.trail = true; b.travelOnly = true;
    b.note = noteAt(to[1]);
  });
  const inst = pickInst(), base = noteAt(e.clientY);
  burst(e.clientX, e.clientY, inst, 1.9); noteTag(e.clientX, e.clientY, inst, base);
  [0, 4, 7].forEach((st, k) => setTimeout(() => sound(inst, base + st - (st === 4 ? 0 : 0), e.clientX, .7), k * 70));
  [0, 1, 2].forEach(() => scatter());
});
document.getElementById('mat').addEventListener('click', () => setChrome(!chrome));
soundBtn && soundBtn.addEventListener('click', () => {
  if (soundOn) { soundOn = false; soundBtn.textContent = 'sound off'; soundBtn.classList.remove('on'); } else enableSound();
});

// ---------- loop ----------
function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(2, devicePixelRatio || 1);
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  pc.width = Math.round(W * DPR); pc.height = Math.round(H * DPR);
  camera.aspect = W / H;
  camera.position.z = W / H < .8 ? 17.5 : 10.5;
  camera.updateProjectionMatrix();
  makeTargets();
  lead = [W / 2, H / 2];
}
addEventListener('resize', resize); resize();

let rotY = 0, tiltX = 0, tiltY = 0, running = true, prev = performance.now(), nextSwap = 2;
const pad = n => String(Math.round(Math.max(0, n))).padStart(4, '0');
function frame(now) {
  if (!running) return;
  if (!root.isConnected || root.classList.contains('out')) return stop();
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - prev) / 1000); prev = now; T += dt;
  idleT += dt;

  // autopilot (silent) until the visitor moves, and again after a pause
  if (!ptr.real || T - ptr.lastMove > 4) {
    const a = T * .6;
    moveTo(W * (.5 + .3 * Math.sin(a * 1.3)), H * (.5 + .26 * Math.sin(a * 2.1 + 1.2)), true);
  }
  const target = idleT > 4 ? [W / 2, H / 2] : [ptr.x < 0 ? W / 2 : ptr.x, ptr.y < 0 ? H / 2 : ptr.y];
  const f = 1 - Math.exp(-(idleT > 1.2 ? .6 : 6) * dt);
  lead = lead.map((v, i) => v + (target[i] - v) * f);
  if (idleT > 1.2 && (nextSwap -= dt) <= 0) {   // idle: a box changes its sound/look
    nextSwap = rnd2(CFG.idleSwap[0], CFG.idleSwap[1]);
    const L = living(); if (L.length) { const b = pick(L); b.inst = pickInst(); b.look = INST[b.inst].look; b.flashAt = T; glow[b.inst].value = .7; }
  }
  pump.step(dt);
  glow.forEach(g => g.value *= Math.exp(-dt * 3.2));

  // cluster
  rotY += 0.13 * dt;
  const px = lead[0] / W - .5, py = lead[1] / H - .5;
  tiltX += (py * .35 - tiltX) * .04; tiltY += (px * .5 - tiltY) * .04;
  cluster.rotation.set(tiltX + .15 * Math.sin(T * .23), rotY + tiltY, .05 * Math.sin(T * .17));
  const bob = Math.sin(T * .8) * .08;
  cluster.position.y = .55 + bob;
  cluster.scale.setScalar(.84 * (1 + pump.v * .03));
  shadow.material.opacity = .85 - bob * 1.5; shadow.scale.set(5.6 - bob * 3, 2.4 - bob * 1.5, 1);
  cluster.children.forEach(m => { const u = m.userData;
    m.position.copy(u.base).multiplyScalar(1 + u.amp * Math.sin(T * 1.1 + u.ph));
    m.scale.setScalar(u.r * (1 + .14 * glow[u.inst].value)); });
  bandMats.forEach(m => m.uniforms.time.value = T);

  // pass 1: colour + depth, pass 2: view normals (spheres only)
  camera.layers.enable(1);
  renderer.setRenderTarget(colRT); renderer.setClearColor(BG, 1); renderer.clear(); renderer.render(scene, camera);
  camera.layers.disable(1);
  scene.overrideMaterial = normalMat; scene.background = null;
  renderer.setRenderTarget(nrmRT); renderer.setClearColor(0x8080ff, 1); renderer.clear(); renderer.render(scene, camera);
  scene.overrideMaterial = null; scene.background = BG;

  // composite
  const u = fx.uniforms;
  u.tCol.value = colRT.texture; u.tNrm.value = nrmRT.texture; u.tDep.value = colRT.depthTexture;
  u.res.value.set(W * DPR, H * DPR); u.dpr.value = DPR; u.time.value = T;
  renderer.setRenderTarget(null); renderer.setScissorTest(false);
  u.mode.value = -1; u.k.value = 1; renderer.render(quadScene, quadCam);
  renderer.setScissorTest(true);

  // expire + flicker bookkeeping
  for (const b of boxes) if (b.leaving === null && T > b.expires) b.leaving = T;
  for (let i = boxes.length - 1; i >= 0; i--) if (boxes[i].leaving !== null && T - boxes[i].leaving > CFG.flicker) { boxes[i].el.remove(); boxes.splice(i, 1); }
  const order = [...boxes.filter(b => !b.trail).sort((a, b) => b.w * b.h - a.w * a.h), ...boxes.filter(b => b.trail)];
  for (const b of order) {
    const age = T - b.born;
    const e = 1 - Math.pow(2, -10 * Math.min(age / CFG.travel, 1));
    let cx, cy, sc;
    if (b.trail) { cx = b.from[0] + (b.to[0] - b.from[0]) * e; cy = b.from[1] + (b.to[1] - b.from[1]) * e;
      sc = (b.travelOnly ? 1 : CFG.grow + (1 - CFG.grow) * e); }
    else { const d = b.big ? CFG.drift * .4 : CFG.drift; cx = b.to[0] + (lead[0] - b.origin[0]) * d; cy = b.to[1] + (lead[1] - b.origin[1]) * d;
      sc = Math.max(.6, 1 + .18 * (1 - Math.min(age / CFG.flicker, 1))); }
    sc *= 1 + pump.v * .08;
    b.x = cx; b.y = cy;
    const w = Math.round(b.w * sc), h = Math.round(b.h * sc), x = Math.round(cx - w / 2), y = Math.round(cy - h / 2);
    const flick = (age < CFG.flicker || b.leaving !== null) ? (Math.floor(T * 30) % 2 ? .3 : 1) : 1;
    const flash = age < CFG.flash || (b.flashAt && T - b.flashAt < CFG.flash);
    b.el.style.transform = `translate(${x}px,${y}px)`; b.el.style.width = w + 'px'; b.el.style.height = h + 'px';
    b.el.style.opacity = flick; b.el.classList.toggle('dk', DARK.has(b.look) && !flash);
    b.el.dataset.lab = b.label;
    if (b.label !== 'none') b.lab.textContent = `#${String(b.id % 100).padStart(2, '0')} ${INST[b.inst].name.toLowerCase()} · ${LOOKS[b.look]}  ${noteName(b.note || 60)}\nx ${pad(cx * DPR)}  y ${pad(cy * DPR)}`;
    if (w < 2 || h < 2) continue;
    renderer.setScissor(x, H - y - h, w, h);
    u.mode.value = flash ? 8 : b.look; u.k.value = flick;
    renderer.render(quadScene, quadCam);
  }
  renderer.setScissorTest(false);
  sampleUnder();
  drawParticles(dt);

  const top = boxes[boxes.length - 1];
  if (meta) meta.textContent = top
    ? `#${String(top.id % 100).padStart(2, '0')} ${INST[top.inst].name.toLowerCase()}  ${noteName(top.note || 60)}   x ${pad(lead[0])}  y ${pad(lead[1])}`
    : `x ${pad(lead[0])}  y ${pad(lead[1])}`;
}
function stop() {
  running = false;
  colRT && colRT.dispose(); nrmRT && nrmRT.dispose();
  renderer.dispose(); renderer.forceContextLoss();
}
requestAnimationFrame(frame);
