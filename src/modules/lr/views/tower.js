import gsap from 'gsap';
import * as THREE from 'three';
import './tower.css';
import { wait, tween, esc, reducedMotion } from '../../../ui/anim.js';
import { drawTree, growNode, dropLeaf } from '../../../ui/tree.js';
import { cellLabel } from '../../../core/lr.js';
import { ruleText, showSymbol } from '../../../core/grammar.js';

// Tower view: a 3D scene. The stack is a tower of blocks, the input is a conveyor belt,
// and the LR table is a wall of drawers. A lookup pulls one drawer out of the wall.
export async function createView(host, ctx) {
  const { G, T, sim, texts, say } = ctx;

  // No WebGL? Fall back to Blocks so the lesson still works.
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) {
    const mod = await import('./blocks.js');
    const v = await mod.createView(host, ctx);
    host.insertAdjacentHTML('afterbegin', '<p class="note">This browser can\'t show 3D, so you see the Blocks view.</p>');
    return v;
  }

  host.innerHTML = `
    <div class="tw">
      <section class="panel tw-stage">
        <div class="tw-gl"></div>
        <div class="tw-hint">Drag to turn the view</div>
        <button type="button" class="tw-home">Reset view</button>
      </section>
      <div class="tw-side">
        <section class="panel"><div class="lab"><span>Tower as text</span><span>bottom → top</span></div><code class="tw-trace"></code></section>
        <section class="panel"><div class="lab"><span>Grammar</span></div><ol class="tw-rules"></ol></section>
        <section class="panel"><div class="lab"><span>Parse tree</span></div><div class="tw-treebox"><svg class="ptree"></svg></div></section>
      </div>
    </div>`;
  const glHost = host.querySelector('.tw-gl');
  const traceEl = host.querySelector('.tw-trace');
  const tree = host.querySelector('.ptree');
  const rulesEl = host.querySelector('.tw-rules');
  const sym = s => showSymbol(G, s);
  rulesEl.innerHTML = G.prods.slice(1).map((p, i) => '<li data-p="' + (i + 1) + '"><b>' + (i + 1) + '</b>' + esc(ruleText(G, i + 1)) + '</li>').join('');
  const TREE = { gx: 50, gy: 48, box: 32 };

  // ---------- layout (world units) ----------
  const cols = T.termCols.concat(T.ntCols);
  const nS = T.states.length, nT = T.termCols.length;
  const colX = ci => -0.9 + ci * 1.3 + (ci >= nT ? 0.45 : 0);
  const rowY = r => 1.35 + (nS - 1 - r) * 0.98;
  const CAB_Z = -3.4, BELT_Z = 2.9;
  const TOWER = new THREE.Vector3(-3.7, 0, 0.9);
  const wallL = -2.6, wallR = colX(cols.length - 1) + 0.8, wallTop = rowY(0) + 1.75;
  const blockY = i => 0.35 + (i - 1) * 1.22 + 0.58;
  const tokX = j => -1.5 + j * 1.25;
  const beltL = -2.4, beltR = Math.max(6.8, tokX(sim.input.length - 1) + 0.8);
  const maxStack = Math.max(...sim.steps.map(s => s.before.stack.length), sim.final.stack.length);
  const bounds = {
    min: new THREE.Vector3(-5, 0, CAB_Z - 0.8),
    max: new THREE.Vector3(Math.max(wallR, beltR), Math.max(wallTop + 0.3, blockY(maxStack) + 0.8), BELT_Z + 1),
  };
  const HEX = { maple: 0xE9CE93, shift: 0x0D8A7C, reduce: 0xE0532C, go: 0x5747D4, ok: 0x2E9B47, err: 0xD3306A };

  // ---------- renderer and scene ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  glHost.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xE7EEEA);
  scene.fog = new THREE.Fog(0xE7EEEA, 45, 90);
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 300);
  scene.add(new THREE.HemisphereLight(0xFFFFFF, 0xC9D6CF, 1.15));
  const sun = new THREE.DirectionalLight(0xFFF6E8, 2.1);
  sun.position.set(-6, 14 + wallTop * 0.5, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const span = Math.max(bounds.max.x - bounds.min.x, bounds.max.y) / 2 + 3;
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 70 });
  sun.target.position.set((bounds.min.x + bounds.max.x) / 2, 0, 0);
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xDCE8FF, 0.5);
  fill.position.set(8, 6, 8);
  scene.add(fill);
  await Promise.all([document.fonts.load('800 100px Fraunces'), document.fonts.load('800 60px "DM Sans"')]);

  // ---------- textures ----------
  const texCache = new Map();
  function canvasTex(key, w, h, paint) {
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    texCache.set(key, t);
    return t;
  }
  // Shrink the font until the text fits the width.
  function fitText(x, text, maxW, size, family, weight = 800) {
    let s = size;
    do { x.font = weight + ' ' + s + 'px ' + family; s -= 4; } while (x.measureText(text).width > maxW && s > 14);
  }
  const symFont = s => (s === '$' ? '"DM Sans"' : 'Fraunces');
  function faceTex(s, st, token) {
    return canvasTex('face|' + s + '|' + st + '|' + (token ? 1 : 0), 256, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, token ? '#FFFCF3' : '#F6E4B8');
      g.addColorStop(1, token ? '#F1E8D3' : '#E7CB8E');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.strokeStyle = token ? '#D8CCAE' : '#C7A15F'; x.lineWidth = 10; x.strokeRect(5, 5, w - 10, h - 10);
      x.fillStyle = s === '$' ? '#5C6A62' : '#2A1F14';
      fitText(x, s, 200, s === '$' ? 120 : 150, symFont(s));
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(s, w / 2, h / 2 - (st !== '' && st !== null ? 14 : 0));
      if (st !== null && st !== '') {
        x.fillStyle = '#5747D4'; x.font = '800 58px "DM Sans"'; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
        x.fillText(String(st), w - 22, h - 22);
      }
    });
  }
  function baseTex() {
    return canvasTex('base', 256, 128, (x, w, h) => {
      x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#5747D4'; x.font = '800 86px "DM Sans"'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(T.states.length ? 0 : ''), w / 2, h / 2 + 4);
    });
  }
  function cellTex(text, kind) {
    return canvasTex('cell|' + text + '|' + kind, 256, 192, (x, w, h) => {
      x.fillStyle = text ? '#FBF7EC' : '#EEE9DC'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#D6CDB6'; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8);
      x.fillStyle = '#B9AE93';
      x.beginPath(); x.roundRect(w / 2 - 34, h - 40, 68, 14, 7); x.fill();
      if (!text) return;
      x.fillStyle = { s: '#0D8A7C', r: '#E0532C', a: '#2E9B47', g: '#5747D4', c: '#D3306A' }[kind] || '#2A1F14';
      fitText(x, text, 220, 92, /^[a-z]+$/.test(text) ? '"DM Sans"' : 'Fraunces');
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(text, w / 2, h / 2 - 12);
    });
  }
  function labelTex(text, color, size, w, h, family = '"DM Sans"', align = 'center') {
    return canvasTex('lab|' + text + '|' + color + '|' + size + '|' + w + '|' + align, w, h, x => {
      x.fillStyle = color;
      fitText(x, text, w - 16, size, family);
      x.textAlign = align; x.textBaseline = 'middle';
      x.fillText(text, align === 'left' ? 8 : w / 2, h / 2 + 4);
    });
  }
  const plane = (tex, w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));

  // ---------- meshes ----------
  const geo = { block: new THREE.BoxGeometry(1.18, 1.18 * 0.97, 1.18), tok: new THREE.BoxGeometry(1, 0.97, 1), drawer: new THREE.BoxGeometry(1.18, 0.86, 0.7) };
  function block(s, st, token = false) {
    const side = new THREE.MeshStandardMaterial({ color: token ? 0xF3ECDA : HEX.maple, roughness: 0.55 });
    const top = new THREE.MeshStandardMaterial({ color: token ? 0xFBF6EA : 0xF2DDAA, roughness: 0.5 });
    const front = new THREE.MeshStandardMaterial({ map: faceTex(s, st, token), roughness: 0.5 });
    const m = new THREE.Mesh(token ? geo.tok : geo.block, [side, side, top, side, front, side]);
    m.castShadow = true; m.receiveShadow = true;
    m.userData = { sym: s, st, front };
    return m;
  }
  function setBlockState(m, st) { m.userData.st = st; m.userData.front.map = faceTex(m.userData.sym, st, false); m.userData.front.needsUpdate = true; }
  const mats = m => (Array.isArray(m.material) ? m.material : [m.material]);
  function glow(m, color, amount = 0.55) { mats(m).forEach(x => { if (x.emissive) { x.emissive.setHex(color); gsap.to(x, { emissiveIntensity: amount, duration: 0.3 }); } }); }
  function unglow(m) { mats(m).forEach(x => { if (x.emissive) gsap.to(x, { emissiveIntensity: 0, duration: 0.3 }); }); }

  // ---------- static scene ----------
  const drawers = {}, labels = {};
  const dkey = (r, c) => r + '|' + c;
  {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ color: 0xDCE6E0, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.12, 48), new THREE.MeshStandardMaterial({ color: 0xFBFAF5, roughness: 0.8 }));
    pad.position.set(TOWER.x, 0.06, TOWER.z); pad.receiveShadow = true; scene.add(pad);
    const tl = plane(labelTex('STACK', '#5C6A62', 54, 320, 90), 1.6, 0.45);
    tl.rotation.x = -Math.PI / 2; tl.position.set(TOWER.x, 0.13, TOWER.z + 1.55); scene.add(tl);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(beltR - beltL, 0.3, 1.6), new THREE.MeshStandardMaterial({ color: 0x2E3532, roughness: 0.85 }));
    belt.position.set((beltL + beltR) / 2, 0.15, BELT_Z); belt.receiveShadow = true; belt.castShadow = true; scene.add(belt);
    const stripeM = new THREE.MeshStandardMaterial({ color: 0x48524D });
    for (let x = beltL + 0.3; x < beltR; x += 1.1) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 1.5), stripeM); s.position.set(x, 0.31, BELT_Z); scene.add(s); }
    const il = plane(labelTex('INPUT', '#5C6A62', 54, 320, 90), 1.6, 0.45);
    il.rotation.x = -Math.PI / 2; il.position.set(-1.6, 0.02, BELT_Z + 1.25); scene.add(il);
    const back = new THREE.Mesh(new THREE.BoxGeometry(wallR - wallL, wallTop, 0.5), new THREE.MeshStandardMaterial({ color: 0xFBFAF5, roughness: 0.9 }));
    back.position.set((wallL + wallR) / 2, wallTop / 2, CAB_Z - 0.55); back.castShadow = true; back.receiveShadow = true; scene.add(back);
    const sideM = new THREE.MeshStandardMaterial({ color: 0xE3DAC4 });
    for (let r = 0; r < nS; r++) {
      const rl = plane(labelTex(String(r), '#5747D4', 110, 160, 160), 0.6, 0.6);
      rl.position.set(-2.05, rowY(r), CAB_Z - 0.2); scene.add(rl); labels['r' + r] = rl;
      cols.forEach((c, ci) => {
        let text, kind;
        if (ci < nT) {
          const cell = T.action[r][c];
          text = cellLabel(cell);
          kind = !cell ? '' : cell.length > 1 ? 'c' : cell[0].type === 's' ? 's' : cell[0].type === 'r' ? 'r' : 'a';
        } else {
          const g = T.goto[r][c];
          text = g === undefined ? '' : String(g);
          kind = 'g';
        }
        const own = sideM.clone(), face = new THREE.MeshStandardMaterial({ map: cellTex(text, kind), roughness: 0.6 });
        const d = new THREE.Mesh(geo.drawer, [own, own, own, own, face, own]);
        d.position.set(colX(ci), rowY(r), CAB_Z); d.castShadow = true; d.receiveShadow = true;
        d.userData = { base: d.position.clone() };
        scene.add(d); drawers[dkey(r, c)] = d;
      });
    }
    cols.forEach((c, ci) => {
      const nt = ci >= nT;
      const cl = plane(labelTex(sym(c), nt ? '#5747D4' : '#0D8A7C', 110, 220, 160, symFont(c)), 0.85, 0.62);
      cl.position.set(colX(ci), rowY(0) + 0.8, CAB_Z - 0.2); scene.add(cl); labels['c' + c] = cl;
    });
    const mid = (a, b) => (colX(a) + colX(b)) / 2;
    const ah = plane(labelTex('ACTION', '#5C6A62', 46, 400, 80), 1.9, 0.38); ah.position.set(mid(0, nT - 1), rowY(0) + 1.32, CAB_Z - 0.2); scene.add(ah);
    if (T.ntCols.length) { const gh = plane(labelTex('GOTO', '#5C6A62', 46, 300, 80), 1.2, 0.32); gh.position.set(mid(nT, cols.length - 1), rowY(0) + 1.32, CAB_Z - 0.2); scene.add(gh); }
  }

  // ---------- dynamic scene: rebuilt for each step ----------
  const fx = new THREE.Group();
  scene.add(fx);
  let dyn = null, k = 0, cur = {};
  const snapAt = i => (i < sim.steps.length ? sim.steps[i].before : sim.final);
  function disposeGroup(g) { g.traverse(o => { if (o.material) mats(o).forEach(m => m.dispose()); if (o.geometry && !Object.values(geo).includes(o.geometry)) o.geometry.dispose(); }); }
  function clearFx() { disposeGroup(fx); fx.clear(); }
  function buildDynamic(i) {
    if (dyn) { scene.remove(dyn); disposeGroup(dyn); }
    dyn = new THREE.Group(); scene.add(dyn);
    const st = snapAt(i);
    const white = () => new THREE.MeshStandardMaterial({ color: 0xFFFFFF });
    const w = white();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 1.5), [w, w, w, w, new THREE.MeshStandardMaterial({ map: baseTex() }), w]);
    base.position.set(TOWER.x, 0.12 + 0.175, TOWER.z); base.castShadow = true; base.receiveShadow = true; base.userData = { isBase: true };
    dyn.add(base);
    const blocks = [base];
    st.stack.slice(1).forEach((e, j) => { const b = block(sym(e.sym), e.state); b.position.set(TOWER.x, 0.12 + blockY(j + 1), TOWER.z); dyn.add(b); blocks.push(b); });
    const toks = [];
    sim.input.forEach((t, j) => { if (j < st.pos) return; const b = block(t, null, true); b.position.set(tokX(j - st.pos), 0.8, BELT_Z); dyn.add(b); toks.push(b); });
    dyn.userData = { blocks, toks };
    Object.values(drawers).forEach(d => { d.position.copy(d.userData.base); mats(d).forEach(m => { m.emissiveIntensity = 0; }); });
  }
  function drawTrace(stack) { traceEl.textContent = stack.map((e, j) => (j ? sym(e.sym) + e.state : String(e.state))).join(' '); }

  // ---------- camera ----------
  const cam = { az: -0.42, el: 0.36, dist: 20 };
  const target = new THREE.Vector3();
  let atHome = true, firstRender = true;
  function fitBox(min, max, pad = 1.18) {
    const c = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const w = max.x - min.x, h = max.y - min.y, d = max.z - min.z;
    const dist = Math.max(h / 2 / t, w / 2 / (t * camera.aspect)) * pad + d * 0.45;
    return { c, dist };
  }
  function fitPoints(pts, margin = 1.1) {
    const min = new THREE.Vector3(Infinity, Infinity, Infinity), max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    pts.forEach(p => { min.min(p); max.max(p); });
    min.subScalar(margin); max.addScalar(margin);
    const f = fitBox(min, max, 1.1);
    f.dist = Math.max(11, Math.min(f.dist, fitBox(bounds.min, bounds.max).dist));
    return f;
  }
  function aim(f, dur = 0.9) {
    atHome = false;
    gsap.killTweensOf(target);
    gsap.killTweensOf(cam);
    if (reducedMotion) { target.copy(f.c); cam.dist = f.dist; return Promise.resolve(); }
    return Promise.all([tween(target, { x: f.c.x, y: f.c.y, z: f.c.z, duration: dur, ease: 'power2.inOut' }), tween(cam, { dist: f.dist, duration: dur, ease: 'power2.inOut' })]);
  }
  // The tower, the room above it for a new block, and the front of the belt.
  function towerShot() {
    const top = 0.12 + blockY(Math.max(1, dyn.userData.blocks.length));
    return fitPoints([new THREE.Vector3(TOWER.x - 1, 0, TOWER.z), new THREE.Vector3(TOWER.x + 3.4, top + 2.6, TOWER.z), new THREE.Vector3(tokX(2), 0.3, BELT_Z + 0.6)], 1.0);
  }
  // Close enough to read one drawer and its neighbours.
  function closeUp(m) { const p = worldPos(m); return { c: p.add(new THREE.Vector3(0, 0, 0.6)), dist: 8.5 }; }
  function home(animate) {
    const f = fitBox(bounds.min, bounds.max);
    f.c.y -= 0.4;
    if (animate) aim(f, 0.7); else { target.copy(f.c); cam.dist = f.dist; }
    atHome = true;
  }
  function placeCamera() {
    camera.position.set(
      target.x + cam.dist * Math.cos(cam.el) * Math.sin(cam.az),
      target.y + cam.dist * Math.sin(cam.el),
      target.z + cam.dist * Math.cos(cam.el) * Math.cos(cam.az));
    camera.lookAt(target);
  }
  function size() {
    const w = glHost.clientWidth || 800, h = Math.round(Math.min(640, Math.max(380, w * 0.6)));
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (atHome) home(false);
  }
  let raf = 0;
  const loop = () => { raf = requestAnimationFrame(loop); placeCamera(); renderer.render(scene, camera); };
  let down = null;
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, az: cam.az, el: cam.el }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!down) return;
    cam.az = Math.max(-1.2, Math.min(0.7, down.az - (e.clientX - down.x) * 0.005));
    cam.el = Math.max(0.1, Math.min(1.0, down.el + (e.clientY - down.y) * 0.004));
  });
  cv.addEventListener('pointerup', () => { down = null; });
  host.querySelector('.tw-home').addEventListener('click', () => { cam.az = -0.42; cam.el = 0.36; home(true); });

  // ---------- 3D helpers ----------
  const worldPos = m => m.getWorldPosition(new THREE.Vector3());
  const frontOf = (m, dx = 0, dy = 0) => worldPos(m).add(new THREE.Vector3(dx, dy, (m.geometry.parameters.depth || 1) / 2 + 0.02));
  const stateSpot = m => (m.userData.isBase ? frontOf(m) : frontOf(m, 0.38, -0.36));
  const rowLabel = r => labels['r' + r].position.clone().add(new THREE.Vector3(-0.35, 0, 0.1));
  const colLabel = c => labels['c' + c].position.clone().add(new THREE.Vector3(0, 0.35, 0.1));
  function beam(a, b, color) {
    const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 10), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    mesh.position.copy(a);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    mesh.scale.set(1, 0.001, 1);
    mesh.userData.beam = true;
    fx.add(mesh);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshBasicMaterial({ color }));
    tip.position.copy(a); tip.userData.beam = true; fx.add(tip);
    const o = { t: 0 };
    return tween(o, { t: 1, duration: 0.6, ease: 'power2.inOut', onUpdate: () => { mesh.scale.y = Math.max(0.001, len * o.t); mesh.position.copy(a).addScaledVector(dir, o.t / 2); tip.position.copy(a).addScaledVector(dir, o.t); } });
  }
  function dropBeams() { fx.children.filter(c => c.userData.beam).forEach(c => { fx.remove(c); c.geometry.dispose(); c.material.dispose(); }); }
  function frame(m, color) {
    const p = worldPos(m), gp = m.geometry.parameters;
    const g = new THREE.Mesh(new THREE.BoxGeometry(gp.width + 0.16, gp.height + 0.16, gp.depth + 0.16), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false }));
    g.position.copy(p); fx.add(g);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(g.geometry), new THREE.LineBasicMaterial({ color })));
    if (!reducedMotion) gsap.from(g.scale, { x: 1.4, y: 1.4, z: 1.4, duration: 0.35, ease: 'back.out(2)' });
    return g;
  }
  async function pull(r, c, color) {
    const d = drawers[dkey(r, c)];
    glow(d, color, 0.35);
    await tween(d.position, { z: d.userData.base.z + 0.85, duration: 0.45, ease: 'back.out(1.6)' });
    return d;
  }
  function band(r, c, color) {
    cols.forEach(cc => glow(drawers[dkey(r, cc)], color, 0.12));
    for (let rr = 0; rr < nS; rr++) glow(drawers[dkey(rr, c)], color, 0.12);
  }
  function unband() { Object.values(drawers).forEach(d => unglow(d)); }
  const colorOf = st => (st.kind === 'shift' ? HEX.shift : st.kind === 'reduce' ? HEX.reduce : st.kind === 'accept' ? HEX.ok : HEX.err);
  const css = n => '#' + n.toString(16).padStart(6, '0');

  // ---------- render one state ----------
  function render(i) {
    k = i;
    cur = {};
    clearFx();
    buildDynamic(i);
    drawTrace(snapAt(i).stack);
    drawTree(tree, sim, i, TREE);
    rulesEl.querySelectorAll('.on').forEach(x => x.classList.remove('on'));
    if (firstRender) { home(false); firstRender = false; }
  }

  // ---------- the parts of one step ----------
  async function look(st) {
    const { blocks, toks } = dyn.userData;
    cur.blocks = blocks;
    cur.top = blocks[blocks.length - 1];
    cur.tok = toks[0];
    aim(towerShot(), 0.7);
    glow(cur.top, HEX.go, 0.45);
    glow(cur.tok, HEX.shift, 0.22);
    if (!reducedMotion) {
      await Promise.all([
        tween(cur.top.scale, { x: 1.08, y: 1.08, z: 1.08, duration: 0.22, yoyo: true, repeat: 1 }),
        tween(cur.tok.position, { y: cur.tok.position.y + 0.5, duration: 0.25, yoyo: true, repeat: 1, ease: 'power2.out' }),
      ]);
    }
    await wait(0.35);
  }
  async function find(st) {
    const d0 = drawers[dkey(st.state, st.tok)];
    await aim(fitPoints([stateSpot(cur.top), worldPos(cur.tok), rowLabel(st.state), colLabel(st.tok), d0.userData.base], 1.7));
    await Promise.all([beam(stateSpot(cur.top), rowLabel(st.state), HEX.go), beam(frontOf(cur.tok, 0, 0.3), colLabel(st.tok), HEX.shift)]);
    band(st.state, st.tok, HEX.shift);
    const color = colorOf(st);
    cur.drawer = await pull(st.state, st.tok, color);
    frame(cur.drawer, color);
    await aim(closeUp(cur.drawer), 0.7);
    say(1, texts.findSays(st, css(color)));
    await wait(0.8);
  }
  async function decide(st) {
    if (st.kind === 'shift') { await wait(1); return; }
    if (st.kind === 'reduce') {
      const li = rulesEl.querySelector('li[data-p="' + st.prod + '"]');
      li.classList.add('on');
      if (!reducedMotion) gsap.fromTo(li, { scale: 1 }, { scale: 1.06, duration: 0.25, yoyo: true, repeat: 1, transformOrigin: '0 50%' });
      dropBeams();
      say(2, texts.matchAsk(st));
      await aim(towerShot());
      if (st.k === 0) { await wait(1.2); return; }
      cur.handle = cur.blocks.slice(cur.blocks.length - st.k);
      cur.handle.forEach(b => glow(b, HEX.reduce, 0.4));
      const lo = cur.handle[0].position.y - 0.62, hi = cur.handle[cur.handle.length - 1].position.y + 0.62;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.6, hi - lo + 0.12, 1.6), new THREE.MeshBasicMaterial({ color: HEX.reduce, transparent: true, opacity: 0.14, depthWrite: false }));
      glass.position.set(TOWER.x, (lo + hi) / 2, TOWER.z);
      glass.add(new THREE.LineSegments(new THREE.EdgesGeometry(glass.geometry), new THREE.LineBasicMaterial({ color: HEX.reduce })));
      fx.add(glass);
      const rhs = G.prods[st.prod].rhs.map(sym).join(' ');
      const tag = plane(labelTex('handle: ' + rhs, '#E0532C', 60, 560, 100, 'Fraunces'), 2.3, 0.42);
      tag.position.set(TOWER.x + 2.1, (lo + hi) / 2, TOWER.z + 0.9);
      fx.add(tag);
      cur.glass = glass; cur.tag = tag;
      if (!reducedMotion) { gsap.from(glass.scale, { x: 1.5, z: 1.5, duration: 0.4, ease: 'back.out(2)' }); gsap.from(tag.position, { x: TOWER.x + 3.5, duration: 0.5 }); }
      await wait(0.7);
      say(2, texts.matchYes(st));
      await wait(1.1);
      return;
    }
    if (st.kind === 'error' || st.kind === 'conflict') {
      const d = drawers[dkey(st.state, st.tok)];
      if (!reducedMotion) await tween(d.position, { x: d.position.x + 0.08, duration: 0.06, repeat: 5, yoyo: true });
    }
    await wait(1);
  }
  async function shift(st) {
    dropBeams();
    clearFx();
    aim(towerShot(), 0.8);
    unglow(cur.top);
    unband();
    const { toks, blocks } = dyn.userData;
    const nb = block(sym(st.tok), '');
    nb.position.copy(cur.tok.position);
    nb.scale.setScalar(1 / 1.18);
    dyn.add(nb);
    cur.tok.visible = false;
    const y = 0.12 + blockY(blocks.length);
    const p = nb.position;
    await tween(p, { keyframes: { x: [p.x, (p.x + TOWER.x) / 2, TOWER.x], y: [p.y, y + 2.4, y + 0.25], z: [p.z, (p.z + TOWER.z) / 2, TOWER.z], easeEach: 'sine.inOut' }, duration: 0.85 });
    gsap.to(nb.scale, { x: 1, y: 1, z: 1, duration: 0.2 });
    await tween(p, { y, duration: 0.35, ease: 'bounce.out' });
    toks.slice(1).forEach((t, j) => gsap.to(t.position, { x: tokX(j), duration: 0.5, ease: 'power2.inOut', delay: 0.1 }));
    await wait(0.3);
    setBlockState(nb, st.to);
    if (!reducedMotion) gsap.fromTo(nb.scale, { x: 1.12, y: 1.12, z: 1.12 }, { x: 1, y: 1, z: 1, duration: 0.3, ease: 'back.out(3)' });
    drawTrace(snapAt(k + 1).stack);
    drawTree(tree, sim, k + 1, TREE);
    dropLeaf(tree, sim.nodes.find(n => n.leaf && n.tok === st.before.pos).id);
    await wait(0.8);
  }
  async function pop(st) {
    const A = sym(G.prods[st.prod].lhs);
    const topY = cur.top.position.y;
    const fused = block(A, '');
    if (st.k > 0) {
      const handle = cur.handle;
      const lo = handle[0].position.y, hi = handle[handle.length - 1].position.y;
      const cy = (lo + hi) / 2 + 2.2;
      if (cur.glass) {
        const { glass, tag } = cur;
        gsap.to([glass.material, glass.children[0].material, tag.material], { opacity: 0, duration: 0.3, onComplete: () => { fx.remove(glass, tag); } });
        glass.children[0].material.transparent = true;
      }
      await Promise.all(handle.map((b, i) => tween(b.position, { y: cy + (i - (st.k - 1) / 2) * 1.25, x: TOWER.x + 2.6, duration: 0.7, ease: 'power2.inOut', delay: i * 0.06 })));
      fused.position.set(TOWER.x + 2.6, cy, TOWER.z);
      fused.scale.setScalar(0.01);
      dyn.add(fused);
      await Promise.all(handle.map(b => tween(b.position, { y: cy, duration: 0.35, ease: 'power3.in' })).concat(handle.map(b => tween(b.scale, { x: 0.2, y: 0.2, z: 0.2, duration: 0.35, ease: 'power3.in' }))));
      handle.forEach(b => { b.visible = false; });
    } else {
      // empty handle: the new symbol appears out of nothing next to the tower
      fused.position.set(TOWER.x + 2.6, topY + 1.6, TOWER.z);
      fused.scale.setScalar(0.01);
      dyn.add(fused);
      await wait(0.3);
    }
    const flash = new THREE.PointLight(0xFFB38A, 30, 6);
    flash.position.copy(fused.position);
    fx.add(flash);
    gsap.to(flash, { intensity: 0, duration: 0.6 });
    await tween(fused.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'back.out(2.2)' });
    cur.fused = fused;
    unband();
    cur.ex = cur.blocks[cur.blocks.length - st.k - 1];
    glow(cur.ex, HEX.go, 0.5);
    drawTrace(st.before.stack.slice(0, st.before.stack.length - st.k));
  }
  async function gotoFind(st) {
    const A = G.prods[st.prod].lhs;
    const d0 = drawers[dkey(st.exposed, A)];
    await aim(fitPoints([stateSpot(cur.ex), worldPos(cur.fused), rowLabel(st.exposed), colLabel(A), d0.userData.base], 1.7));
    await Promise.all([beam(stateSpot(cur.ex), rowLabel(st.exposed), HEX.go), beam(frontOf(cur.fused, 0, 0.45), colLabel(A), HEX.go)]);
    cur.gdrawer = await pull(st.exposed, A, HEX.go);
    frame(cur.gdrawer, HEX.go);
    await aim(closeUp(cur.gdrawer), 0.7);
    await wait(0.6);
  }
  async function push(st) {
    dropBeams();
    aim(towerShot(), 0.8);
    const y = 0.12 + blockY(cur.blocks.length - st.k);
    const f = cur.fused;
    await tween(f.position, { keyframes: { x: [f.position.x, TOWER.x], y: [f.position.y, y + 1.2], easeEach: 'power2.inOut' }, duration: 0.55 });
    await tween(f.position, { y, duration: 0.45, ease: 'bounce.out' });
    setBlockState(f, st.goto);
    unglow(cur.ex);
    if (!reducedMotion) gsap.fromTo(f.scale, { x: 1.12, y: 1.12, z: 1.12 }, { x: 1, y: 1, z: 1, duration: 0.3, ease: 'back.out(3)' });
    drawTrace(snapAt(k + 1).stack);
    drawTree(tree, sim, k + 1, TREE);
    growNode(tree, st.node);
    await wait(1);
  }
  async function finish(st) {
    dropBeams();
    aim(towerShot(), 0.7);
    if (st.kind === 'accept') {
      glow(cur.top, HEX.ok, 0.6);
      if (!reducedMotion) await tween(cur.top.rotation, { y: Math.PI * 2, duration: 1.2, ease: 'power2.inOut' });
    } else {
      glow(cur.tok, HEX.err, 0.6);
    }
    await wait(1);
  }

  size();
  home(false);
  loop();
  const onResize = () => size();
  window.addEventListener('resize', onResize);
  return {
    render, look, find, decide, shift, pop, gotoFind, push, finish,
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      clearFx();
      if (dyn) disposeGroup(dyn);
      scene.traverse(o => { if (o.material) mats(o).forEach(m => m.dispose()); if (o.geometry) o.geometry.dispose(); });
      texCache.forEach(t => t.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      host.innerHTML = '';
    },
  };
}
