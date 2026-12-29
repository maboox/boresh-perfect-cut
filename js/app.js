import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { SHAPES, makeObject, shapeByKey } from './shapes.js';
import { prepareParts, slice, pieceMeshes } from './slice.js';
import { t, num, pct, fractionName, getLang, setLang, applyDir, translatePage } from './i18n.js';
import { Channel } from './net.js';
import { sfx } from './audio.js';

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('boresh.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('boresh.' + k, JSON.stringify(v)); },
};
function hash(str) { let h = 1779033703 ^ str.length; for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); } return h >>> 0; }
function rng(seed) { let a = typeof seed === 'string' ? hash(seed) : seed; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t2 = Math.imul(a ^ (a >>> 15), 1 | a); t2 = (t2 + Math.imul(t2 ^ (t2 >>> 7), 61 | t2)) ^ t2; return ((t2 ^ (t2 >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const todayKey = () => new Date().toISOString().slice(0, 10);
const TARGETS = [50, 50, 50, 33.333, 25, 40, 20, 30, 12.5, 10, 45, 35, 15, 66.667, 75];
const PALETTE = ['#e5383b', '#3a86ff', '#2bb673', '#f2b134', '#8e44ad', '#ff6bb5', '#00a6a6', '#ff8c42', '#6c757d', '#118ab2'];
const ROUND_MS = 25000, AIM_MS = 18000;

function challengeFrom(seedStr, opts = {}) {
  const r = rng(seedStr);
  const shape = opts.shape || pick(r, SHAPES);
  const target = opts.target ?? pick(r, opts.targets || TARGETS);
  const rot = [r() * Math.PI * 2, r() * Math.PI * 2, r() * Math.PI * 2];
  return { shape, target, rot, seed: seedStr };
}
function dailySet(day) {
  const r = rng('daily:' + day);
  const pool = [...SHAPES];
  const out = [];
  const tg = [50, pick(r, [33.333, 25, 40, 30, 20]), pick(r, [12.5, 10, 15, 45, 35, 66.667, 75])];
  for (let i = 0; i < 3; i++) {
    const s = pool.splice(Math.floor(r() * pool.length), 1)[0];
    out.push(challengeFrom('daily:' + day + ':' + i, { shape: s, target: tg[i] }));
  }
  return out;
}
function scoreFor(err) { return Math.round(100 * Math.exp(-err / 6) * 10) / 10; }
function starsFor(err) { return err < 0.5 ? 3 : err < 2 ? 2 : err < 5 ? 1 : 0; }
function verdict(err) { return err < 0.2 ? t('exact') : err < 1 ? t('great') : err < 3 ? t('good') : err < 7 ? t('meh') : t('bad'); }
function targetLabel(p) { const f = fractionName(p); return f ? `${f} (${pct(p, p % 1 ? 1 : 0)})` : pct(p, 0); }

// ---------- profile ----------
const FA_NAMES = ['برشکار', 'چاقوزن', 'تیزبین', 'آشپز', 'دقیق', 'نصف‌کن'];
const EN_NAMES = ['Slicer', 'Chef', 'Sharp', 'Cutter', 'Blade', 'Halver'];
let profile = store.get('profile', null);
if (!profile) {
  const n = Math.floor(Math.random() * 90 + 10);
  profile = { name: (getLang() === 'fa' ? pick(Math.random, FA_NAMES) : pick(Math.random, EN_NAMES)) + ' ' + n, color: pick(Math.random, PALETTE) };
  store.set('profile', profile);
}

// ---------- three.js scene ----------
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 1.4, 7.2);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false; controls.enableZoom = false; controls.enableDamping = true; controls.dampingFactor = 0.08; controls.rotateSpeed = 0.9;
controls.minPolarAngle = 0.05; controls.maxPolarAngle = Math.PI - 0.05;

scene.add(new THREE.HemisphereLight(0xfff8ee, 0xc9b8a0, 1.4));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(3, 6, 4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = -3; key.shadow.camera.right = 3; key.shadow.camera.top = 3; key.shadow.camera.bottom = -3; key.shadow.radius = 6; key.shadow.bias = -0.0005;
scene.add(key);
const rim = new THREE.DirectionalLight(0xffe2c4, 0.9); rim.position.set(-4, 2, -3); scene.add(rim);
// lights follow the camera so the object is always nicely lit while turning
const lightRig = new THREE.Group(); scene.add(lightRig);
const ground = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.ShadowMaterial({ opacity: 0.12 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -1.45; ground.receiveShadow = true; scene.add(ground);

let xray = false;
const mats = {
  skin: c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.02, transparent: xray, opacity: xray ? 0.35 : 1, depthWrite: !xray, side: xray ? THREE.DoubleSide : THREE.FrontSide }),
  inner: c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide, emissive: c, emissiveIntensity: 0.08 }),
};

const holder = new THREE.Group(); scene.add(holder); // world-space spin/bob
const objGroup = new THREE.Group(); holder.add(objGroup); // carries the challenge's random orientation
let current = null; // { obj, challenge, meshes, plane, result }
let previewLine = null, ghostLines = [];
const lineMat = new THREE.LineBasicMaterial({ color: 0xe5383b, depthTest: false, transparent: true, opacity: 0.95 });

function disposeGroup(g) { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose?.(); }); }
function clearObject() {
  for (const c of [...objGroup.children]) { objGroup.remove(c); if (c !== previewLine) disposeGroup(c); }
  previewLine = null; ghostLines = [];
}
function buildWhole(obj) {
  const g = new THREE.Group();
  for (const p of obj.parts) { const m = new THREE.Mesh(p.geometry, mats.skin(p.color)); m.castShadow = true; g.add(m); }
  return g;
}

function resize() {
  const r = $('#stage').getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height;
  // keep the object comfortably inside narrow screens
  const fit = camera.aspect < 0.8 ? 7.2 / Math.max(0.55, camera.aspect / 0.8) : 7.2;
  camera.position.setLength(Math.min(fit, 11));
  camera.updateProjectionMatrix();
  const dc = $('#draw'); dc.width = r.width * devicePixelRatio; dc.height = r.height * devicePixelRatio;
  redraw2D();
}
addEventListener('resize', resize);

let spinIn = 0;
const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  controls.update();
  lightRig.quaternion.copy(camera.quaternion);
  key.position.set(3, 6, 4).applyQuaternion(camera.quaternion);
  if (spinIn > 0) { spinIn = Math.max(0, spinIn - dt * 1.8); const e = spinIn * spinIn; holder.rotation.y = e * 2.4; holder.scale.setScalar(1 - e * 0.6); }
  if (anim) anim(dt);
  if (state === 'aim' && !touched) holder.rotation.y += dt * 0.25;
  renderer.render(scene, camera);
  if (mode === 'arena' || mode === 'room') arenaTick();
  requestAnimationFrame(loop);
}

// ---------- game state ----------
let mode = 'daily';
let state = 'aim'; // aim | drawn | cutting | done
let tool = 'rotate';
let touched = false;
let anim = null;
let dailyIdx = 0;
let roomCode = null;

function setTool(tl) {
  tool = tl;
  $('#toolRotate').classList.toggle('on', tl === 'rotate');
  $('#toolKnife').classList.toggle('on', tl === 'knife');
  $('#stage').classList.toggle('knife', tl === 'knife');
  controls.enabled = tl === 'rotate' && state !== 'cutting';
  caption();
}
function caption(msg) {
  $('#caption').textContent = msg || (state === 'drawn' ? t('hintConfirm') : tool === 'knife' ? t('hintKnife') : t('hintRotate'));
}
function toast(msg, ms = 1800) {
  const el = $('#toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (el.hidden = true), ms);
}

function loadChallenge(ch, sub = '') {
  clearObject();
  holder.rotation.set(0, 0, 0); holder.position.set(0, 0, 0);
  const obj = makeObject(ch.shape);
  prepareParts(obj);
  objGroup.rotation.set(...ch.rot);
  const whole = buildWhole(obj);
  objGroup.add(whole);
  current = { obj, challenge: ch, whole, plane: null, result: null };
  state = 'aim'; touched = false; spinIn = 1;
  $('#objName').textContent = ch.shape.name[getLang()];
  $('#targetText').textContent = targetLabel(ch.target);
  $('#subline').textContent = sub;
  $('#cutBtn').disabled = true;
  $('#sheet').hidden = true;
  $('#hint').classList.remove('gone');
  camera.position.set(0, 1.4, 7.2); resize();
  setTool('rotate');
  clear2D();
}

// ---------- drawing the cut ----------
const dc = $('#draw'); const dctx = dc.getContext('2d');
let drag = null; let lastLine = null;
function clear2D() { lastLine = null; dctx.clearRect(0, 0, dc.width, dc.height); }
function extend(a, b, w, h) {
  const dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1; const k = (w + h) * 2 / L;
  return [{ x: a.x - dx * k, y: a.y - dy * k }, { x: b.x + dx * k, y: b.y + dy * k }];
}
function redraw2D() {
  dctx.clearRect(0, 0, dc.width, dc.height);
  const ln = drag || lastLine; if (!ln) return;
  const s = devicePixelRatio; const [p, q] = extend(ln.a, ln.b, dc.width / s, dc.height / s);
  dctx.save(); dctx.scale(s, s);
  dctx.lineCap = 'round';
  dctx.strokeStyle = 'rgba(229,56,59,.25)'; dctx.lineWidth = 2; dctx.setLineDash([8, 8]);
  dctx.beginPath(); dctx.moveTo(p.x, p.y); dctx.lineTo(q.x, q.y); dctx.stroke();
  dctx.setLineDash([]); dctx.strokeStyle = '#e5383b'; dctx.lineWidth = 3;
  dctx.beginPath(); dctx.moveTo(ln.a.x, ln.a.y); dctx.lineTo(ln.b.x, ln.b.y); dctx.stroke();
  dctx.fillStyle = '#e5383b'; for (const pt of [ln.a, ln.b]) { dctx.beginPath(); dctx.arc(pt.x, pt.y, 5, 0, 7); dctx.fill(); }
  dctx.restore();
}
function ptr(e) { const r = dc.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
dc.addEventListener('pointerdown', e => {
  if (tool !== 'knife' || !canAct()) return;
  dc.setPointerCapture(e.pointerId); const p = ptr(e); drag = { a: p, b: p }; touched = true; hideHint(); redraw2D();
});
dc.addEventListener('pointermove', e => { if (!drag) return; drag.b = ptr(e); redraw2D(); });
dc.addEventListener('pointerup', () => {
  if (!drag) return; const ln = drag; drag = null;
  if (Math.hypot(ln.b.x - ln.a.x, ln.b.y - ln.a.y) < 24) { redraw2D(); return; }
  lastLine = ln; redraw2D(); setPlaneFromLine(ln);
});
canvas.addEventListener('pointerdown', () => { touched = true; hideHint(); if (lastLine) clear2D(); });
function hideHint() { $('#hint').classList.add('gone'); }
function canAct() { return (state === 'aim' || state === 'drawn') && !(isArena() && arena.phase !== 'aim'); }

function setPlaneFromLine(ln) {
  const r = dc.getBoundingClientRect();
  const toRay = p => { const v = new THREE.Vector3((p.x / r.width) * 2 - 1, -(p.y / r.height) * 2 + 1, 0.5).unproject(camera); return v.sub(camera.position).normalize(); };
  const d1 = toRay(ln.a), d2 = toRay(ln.b);
  const n = new THREE.Vector3().crossVectors(d1, d2).normalize();
  const planeW = new THREE.Plane().setFromNormalAndCoplanarPoint(n, camera.position.clone());
  objGroup.updateMatrixWorld(true);
  const inv = objGroup.matrixWorld.clone().invert();
  const planeL = planeW.clone().applyMatrix4(inv);
  const res = slice(current.obj, planeL, { geometry: false });
  if (res.fracPos < 0.0005 || res.fracPos > 0.9995) { toast(t('missed')); sfx.miss(); clear2D(); current.plane = null; showPreview(null); state = 'aim'; $('#cutBtn').disabled = true; caption(); return; }
  current.plane = planeL;
  showPreview(res.segments);
  state = 'drawn'; $('#cutBtn').disabled = false; caption(); sfx.tick();
}
function segLines(segs, color, opacity = 0.95) {
  const arr = new Float32Array(segs.length * 6);
  segs.forEach(([a, b], i) => arr.set([...a, ...b], i * 6));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }));
  m.renderOrder = 10; return m;
}
function showPreview(segs) {
  if (previewLine) { objGroup.remove(previewLine); previewLine.geometry.dispose(); previewLine = null; }
  if (!segs) return;
  previewLine = segLines(segs, 0xe5383b); previewLine.material = lineMat; objGroup.add(previewLine);
}

// ---------- making the cut ----------
function makeCut() {
  if (state !== 'drawn' || !current.plane) return;
  state = 'cutting'; controls.enabled = false; $('#cutBtn').disabled = true; clear2D();
  const ch = current.challenge;
  const res = slice(current.obj, current.plane);
  const a = res.fracPos * 100, b = 100 - a;
  const got = Math.abs(a - ch.target) <= Math.abs(b - ch.target) ? a : b;
  const err = Math.abs(got - ch.target);
  const pts = scoreFor(err);
  current.result = { a, b, got, err, pts, plane: current.plane };
  sfx.slice();
  if (navigator.vibrate) navigator.vibrate(30);
  // replace the whole object with two pieces and pull them apart
  objGroup.remove(current.whole); disposeGroup(current.whole);
  if (previewLine) { objGroup.remove(previewLine); previewLine = null; }
  const gp = pieceMeshes(res.pieces.pos, ch.shape.inner, mats);
  const gn = pieceMeshes(res.pieces.neg, ch.shape.inner, mats);
  objGroup.add(gp, gn);
  current.pieces = [gp, gn];
  const nrm = current.plane.normal.clone();
  let tt = 0;
  anim = dt => {
    tt = Math.min(1, tt + dt * 1.6);
    const e = 1 - Math.pow(1 - tt, 3);
    gp.position.copy(nrm).multiplyScalar(0.32 * e);
    gn.position.copy(nrm).multiplyScalar(-0.32 * e);
    holder.position.y = (camera.aspect < 0.9 ? 0.75 : 0.5) * e;
    if (tt >= 1) { anim = null; onCutDone(); }
  };
  if (isArena()) arenaSubmit(current.result);
}
function onCutDone() {
  state = 'done';
  controls.enabled = true;
  const r = current.result;
  if (mode === 'daily') recordDaily(r);
  if (mode === 'practice') { const best = store.get('practiceBest', 0); if (r.pts > best) store.set('practiceBest', r.pts); }
  showSheet(r);
}

// ---------- result sheet ----------
function showSheet(r) {
  const ch = current.challenge;
  $('#sheet').hidden = false;
  $('#verdictWord').textContent = verdict(r.err);
  $('#scoreNum').textContent = num(0);
  const st = starsFor(r.err);
  $('#stars').innerHTML = [0, 1, 2].map(i => `<span class="s">★</span>`).join('');
  setTimeout(() => { [...$('#stars').children].forEach((s, i) => setTimeout(() => { if (i < st) { s.classList.add('on'); sfx.star(i); } }, i * 220)); }, 300);
  // count-up
  let c0 = performance.now();
  const tick = now => { const k = Math.min(1, (now - c0) / 900); $('#scoreNum').textContent = num(r.pts * (1 - Math.pow(1 - k, 3)), r.pts % 1 ? 1 : 0); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  $('#barGot').style.width = '0%';
  $('#barTarget').style.insetInlineStart = `calc(${ch.target}% - 1.5px)`;
  requestAnimationFrame(() => requestAnimationFrame(() => { $('#barGot').style.width = Math.min(100, r.got) + '%'; }));
  $('#gotText').textContent = pct(r.got, 1);
  $('#tgtText').textContent = pct(ch.target, ch.target % 1 ? 1 : 0);
  $('#offText').textContent = pct(r.err, 1);
  // the scale tips toward whichever side is heavier relative to the target
  const tilt = Math.max(-18, Math.min(18, (r.got - ch.target) * 2.2));
  $('#beam').style.transform = 'rotate(0deg)';
  setTimeout(() => { $('#beam').style.transform = `rotate(${getLang() === 'fa' ? tilt : -tilt}deg)`; }, 120);
  $('#sheetExtra').innerHTML = '';
  $('#nextBtn').textContent = t('next');
  $('#shareBtn').hidden = mode !== 'daily';
  if (mode === 'daily') {
    if (dailyIdx >= 2) $('#nextBtn').textContent = t('dailyDone');
  } else if (isArena()) {
    $('#nextBtn').hidden = true;
    $('#sheetExtra').innerHTML = `<p class="muted" style="text-align:center;margin:8px 0 0">${t('waitReveal')}</p>`;
  }
  if (!isArena()) $('#nextBtn').hidden = false;
  if (r.err < 0.5) sfx.win(); else sfx.done();
}
$('#nextBtn').addEventListener('click', () => {
  sfx.tick();
  if (mode === 'daily') { if (dailyIdx >= 3) switchMode('practice'); else if (dailyIdx < 2) { dailyIdx++; startDaily(); } else showDailySummary(); }
  else if (mode === 'practice') startPractice();
});

// ---------- daily ----------
function dailyData() { return store.get('daily', {}); }
function recordDaily(r) {
  const d = dailyData(); const k = todayKey();
  d[k] = d[k] || { cuts: [] };
  d[k].cuts[dailyIdx] = { pts: r.pts, err: Math.round(r.err * 100) / 100, shape: current.challenge.shape.key };
  store.set('daily', d);
  lobbyHello();
}
function dailyProgress() { const d = dailyData()[todayKey()]; return d ? d.cuts.filter(Boolean).length : 0; }
function dailyTotal(k = todayKey()) { const d = dailyData()[k]; return d ? d.cuts.filter(Boolean).reduce((a, c) => a + c.pts, 0) : 0; }
function renderDots() {
  const el = $('#dots'); el.innerHTML = '';
  if (mode !== 'daily') return;
  for (let i = 0; i < 3; i++) { const d = document.createElement('i'); const done = dailyData()[todayKey()]?.cuts?.[i]; if (done) d.className = 'done'; if (i === dailyIdx && !done) d.className = 'now'; el.appendChild(d); }
}
function persianDate() {
  try { return new Intl.DateTimeFormat(getLang() === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()); } catch { return todayKey(); }
}
function startDaily() {
  const set = dailySet(todayKey());
  const prog = dailyProgress();
  if (prog >= 3) { dailyIdx = 3; loadChallenge(set[2], persianDate()); renderDots(); showDailySummary(); return; }
  dailyIdx = prog;
  loadChallenge(set[dailyIdx], persianDate() + ' · ' + t('cutNum', { n: num(dailyIdx + 1), t: num(3) }));
  renderDots();
}
function streakInfo() {
  const d = dailyData(); let streak = 0; let day = new Date();
  const k = x => x.toISOString().slice(0, 10);
  if (!(d[k(day)]?.cuts?.filter(Boolean).length >= 3)) day.setUTCDate(day.getUTCDate() - 1);
  while (d[k(day)]?.cuts?.filter(Boolean).length >= 3) { streak++; day.setUTCDate(day.getUTCDate() - 1); }
  const totals = Object.keys(d).map(x => dailyTotal(x));
  return { streak, best: totals.length ? Math.max(...totals) : 0, played: Object.keys(d).length };
}
function nextDailyIn() {
  const now = new Date(); const nx = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const s = Math.floor((nx - now) / 1000); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${num(h)}:${String(m).padStart(2, '0').replace(/\d/g, x => getLang() === 'fa' ? '۰۱۲۳۴۵۶۷۸۹'[x] : x)}`;
}
function showDailySummary() {
  $('#sheet').hidden = false;
  const tot = dailyTotal(); const si = streakInfo();
  $('#verdictWord').textContent = t('totalToday');
  $('#scoreNum').textContent = num(tot, tot % 1 ? 1 : 0);
  $('#stars').innerHTML = '';
  const cuts = dailyData()[todayKey()]?.cuts || [];
  $('#sheetExtra').innerHTML = `<div class="daily-sum">${cuts.map(c => `<span style="margin:0 6px">${shapeByKey(c.shape).name[getLang()]}: <b>${num(c.pts, c.pts % 1 ? 1 : 0)}</b></span>`).join('')}
    <div class="row"><span>${t('streak')}: <b>${num(si.streak)}</b></span><span>${t('best')}: <b>${num(si.best, 0)}</b></span></div>
    <p class="muted">${t('nextIn')} ${nextDailyIn()} · <a href="#" id="toPractice">${t('practice')}</a></p></div>`;
  $('#nextBtn').textContent = t('practice'); $('#nextBtn').hidden = false; $('#shareBtn').hidden = false;
  $('#nextBtn').onclick = null;
  $('#toPractice').onclick = e => { e.preventDefault(); switchMode('practice'); };
  dailyIdx = 3;
}
$('#shareBtn').addEventListener('click', async () => {
  const cuts = dailyData()[todayKey()]?.cuts || [];
  const lines = cuts.filter(Boolean).map(c => `${'⭐'.repeat(starsFor(c.err)) || '▫️'} ${shapeByKey(c.shape).name[getLang()]} ${num(c.pts, c.pts % 1 ? 1 : 0)}`);
  const text = `${t('shareText', { d: persianDate(), s: num(dailyTotal(), 0) })}\n${lines.join('\n')}\n${location.href.split('#')[0]}`;
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast(t('copied')); } } catch { /* cancelled */ }
});

// ---------- practice ----------
function startPractice() {
  const ch = challengeFrom('p:' + Math.random());
  loadChallenge(ch, t('practice') + ' · ' + t('best') + ' ' + num(store.get('practiceBest', 0), 0));
  renderDots();
}

// ---------- multiplayer: lobby / arena / rooms ----------
const peersState = { peers: new Map() };
let lobby = null;
const arena = { round: -1, phase: 'aim', results: new Map(), board: new Map(), submitted: false };
function isArena() { return mode === 'arena' || mode === 'room'; }
function roomId() { return mode === 'room' ? 'room:' + roomCode : 'arena'; }
function lobbyHello() {
  if (!lobby) return;
  lobby.hello({ name: profile.name, color: profile.color, daily: dailyTotal(), dp: dailyProgress(), where: isArena() ? roomId() : mode });
}
function startLobby() {
  $('#onlineCount').textContent = num(1);
  lobby = new Channel('lobby', {
    onPeers: peers => { peersState.peers = peers; updateOnline(); },
    onUpdate: () => updateOnline(),
    onMsg: (data, id) => onNetMsg(data, id),
    onFail: () => { $('#onlineBtn').classList.remove('live'); },
  });
  lobby.ready.then(() => { if (!lobby.failed) $('#onlineBtn').classList.add('live'); });
  lobbyHello();
  setInterval(lobbyHello, 15000);
}
function updateOnline() {
  $('#onlineCount').textContent = num(peersState.peers.size + 1);
  if (isArena()) renderBoard();
}
function onNetMsg(d, id) {
  if (!d || d.t !== 'res' || d.room !== roomId()) return;
  const peer = peersState.peers.get(id) || { name: d.name, color: d.color };
  if (d.round === arena.round) {
    arena.results.set(id, { ...d, name: d.name || peer.name, color: d.color || peer.color });
    if (arena.phase === 'reveal') renderReveal();
  }
  addToBoard(id, d.name || peer.name, d.color || peer.color, d.pts, d.round);
  renderBoard();
}
function addToBoard(id, name, color, pts, round) {
  const b = arena.board.get(id) || { name, color, pts: 0, rounds: new Set() };
  if (b.rounds.has(round)) return; b.rounds.add(round); b.pts += pts; b.name = name; b.color = color;
  arena.board.set(id, b);
}
function arenaSubmit(r) {
  if (arena.submitted) return; arena.submitted = true;
  const p = r.plane;
  const msg = { t: 'res', room: roomId(), round: arena.round, pts: r.pts, err: Math.round(r.err * 100) / 100, got: Math.round(r.got * 100) / 100, name: profile.name, color: profile.color, pl: [p.normal.x, p.normal.y, p.normal.z, p.constant].map(v => Math.round(v * 1e5) / 1e5) };
  arena.results.set('me', msg);
  addToBoard('me', profile.name, profile.color, r.pts, arena.round);
  lobby?.send(msg);
  renderBoard();
}
function arenaChallenge(round) { return challengeFrom('arena:' + roomId() + ':' + round); }
function arenaTick() {
  const now = Date.now();
  const round = Math.floor(now / ROUND_MS);
  const into = now % ROUND_MS;
  const phase = into < AIM_MS ? 'aim' : 'reveal';
  if (round !== arena.round) {
    arena.round = round; arena.results = new Map(); arena.submitted = false; arena.phase = 'aim';
    const ch = arenaChallenge(round);
    loadChallenge(ch, mode === 'room' ? t('roomCode') + ': ' + roomCode : t('arena'));
    $('#timer').classList.remove('reveal');
    sfx.round();
  }
  if (phase !== arena.phase) {
    arena.phase = phase;
    if (phase === 'reveal') {
      if (!arena.submitted) { // auto-cut with no score if time ran out
        if (state === 'drawn') makeCut();
        else { arenaSubmit({ pts: 0, err: 100, got: 0, plane: new THREE.Plane(new THREE.Vector3(1, 0, 0), 99) }); setTool('rotate'); state = 'done'; caption('⏱'); }
      }
      $('#timer').classList.add('reveal');
      setTimeout(renderReveal, 400);
    }
  }
  const left = phase === 'aim' ? AIM_MS - into : ROUND_MS - into;
  const total = phase === 'aim' ? AIM_MS : ROUND_MS - AIM_MS;
  $('#timerNum').textContent = num(Math.ceil(left / 1000));
  $('#timerArc').style.strokeDashoffset = String(119.4 * (1 - left / total));
  if (phase === 'aim' && left < 4000 && Math.ceil(left / 1000) !== arena._lastBeep) { arena._lastBeep = Math.ceil(left / 1000); sfx.beep(); }
}
function renderReveal() {
  // ghost cut lines of every player on the (same) object
  for (const g of ghostLines) objGroup.remove(g);
  ghostLines = [];
  const list = [...arena.results.entries()].map(([id, r]) => ({ id, ...r })).sort((a, b) => b.pts - a.pts);
  for (const r of list) {
    if (r.id === 'me' || !r.pl || r.pts <= 0) continue;
    const pl = new THREE.Plane(new THREE.Vector3(r.pl[0], r.pl[1], r.pl[2]), r.pl[3]);
    const res = slice(current.obj, pl, { geometry: false });
    const ln = segLines(res.segments, new THREE.Color(r.color || '#333'), 0.85);
    // ghosts sit on the original (unseparated) object position, offset by nothing
    objGroup.add(ln); ghostLines.push(ln);
  }
  if ($('#sheet').hidden && current.result) showSheet(current.result);
  if (!current.result) { $('#sheet').hidden = false; $('#verdictWord').textContent = '⏱'; $('#scoreNum').textContent = num(0); $('#stars').innerHTML = ''; $('#barGot').style.width = '0%'; $('#gotText').textContent = '–'; $('#offText').textContent = '–'; $('#tgtText').textContent = pct(current.challenge.target, current.challenge.target % 1 ? 1 : 0); $('#nextBtn').hidden = true; $('#shareBtn').hidden = true; }
  $('#sheetExtra').innerHTML = `<p class="muted" style="margin:10px 0 0">${t('roundResults')} · ${t('roundIn')} <b id="revealLeft"></b></p>` +
    (list.length ? `<ol class="mini-board">${list.map((r, i) => `<li class="${r.id === 'me' ? 'me' : ''}"><span>${num(i + 1)}</span><span class="sw" style="background:${r.color}"></span><span class="nm">${esc(r.name)}${r.id === 'me' ? ' (' + t('you') + ')' : ''}</span><span>${r.pts > 0 ? pct(r.got, 1) : '–'}</span><b>${num(r.pts, r.pts % 1 ? 1 : 0)}</b></li>`).join('')}</ol>` : `<p class="muted">${t('noOne')}</p>`);
  const upd = () => { const el = $('#revealLeft'); if (!el) return; const left = ROUND_MS - (Date.now() % ROUND_MS); el.textContent = num(Math.ceil(left / 1000)); if (arena.phase === 'reveal') setTimeout(upd, 250); };
  upd();
}
function renderBoard() {
  if (!isArena()) return;
  const here = [{ id: 'me', name: profile.name, color: profile.color }, ...[...peersState.peers.values()].filter(p => p.where === roomId())];
  const rows = here.map(p => ({ ...p, pts: arena.board.get(p.id)?.pts || 0, cut: arena.results.has(p.id) }));
  for (const [id, b] of arena.board) if (!rows.find(r => r.id === id)) rows.push({ id, name: b.name, color: b.color, pts: b.pts, away: true });
  rows.sort((a, b) => b.pts - a.pts);
  $('#boardList').innerHTML = rows.map(r => `<li class="${r.id === 'me' ? 'me' : ''}"><span class="sw" style="background:${r.color}"></span><span class="nm">${esc(r.name)}</span>${arena.phase === 'aim' && r.cut ? '<span class="st">✂️</span>' : ''}<b>${num(r.pts, 0)}</b></li>`).join('');
}
function esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- modes ----------
function switchMode(m) {
  if (m === 'room' && !roomCode) { openRoomModal(); return; }
  mode = m;
  document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('#timer').hidden = !isArena(); $('#arenaPanel').hidden = !isArena();
  $('#nextBtn').onclick = null;
  arena.round = -1; arena.board = new Map();
  if (m === 'daily') { dailyIdx = 0; startDaily(); }
  if (m === 'practice') startPractice();
  if (isArena()) { arenaTick(); renderBoard(); toast(t('arenaInfo'), 3500); }
  lobbyHello();
  history.replaceState(null, '', m === 'room' ? '#room=' + roomCode : m === 'daily' ? location.pathname : '#' + m);
}
document.querySelectorAll('.mode').forEach(b => b.addEventListener('click', () => { sfx.tick(); switchMode(b.dataset.mode); }));

// ---------- modals ----------
const modal = $('#modal');
function openModal(html) { $('#modalBody').innerHTML = html; translatePage(); modal.showModal(); }
$('#helpBtn').addEventListener('click', () => openModal(`<h2>${t('howTo')}</h2><p>${t('howToBody')}</p>`));
$('#statsBtn').addEventListener('click', () => {
  const si = streakInfo(); const d = dailyData();
  const days = [...Array(7)].map((_, i) => { const x = new Date(); x.setUTCDate(x.getUTCDate() - (6 - i)); const k = x.toISOString().slice(0, 10); return { k, v: dailyTotal(k), lbl: new Intl.DateTimeFormat(getLang() === 'fa' ? 'fa-IR' : 'en-US', { weekday: 'narrow' }).format(x) }; });
  void d;
  openModal(`<h2>${t('best')}</h2><div class="stat-grid"><div><b>${num(si.played)}</b><span>${t('played')}</span></div><div><b>${num(si.streak)}</b><span>${t('streak')}</span></div><div><b>${num(si.best, 0)}</b><span>${t('best')}</span></div></div>
  <div class="hist">${days.map(x => `<div style="height:${Math.max(3, x.v / 3)}%" title="${x.v}"><span>${x.lbl}</span></div>`).join('')}</div><div style="height:10px"></div>
  <label class="muted">${t('nickname')}</label><div class="field"><input id="nickIn" maxlength="20" value="${esc(profile.name)}"></div>`);
  $('#nickIn').addEventListener('change', e => { profile.name = e.target.value.trim().slice(0, 20) || profile.name; store.set('profile', profile); lobbyHello(); });
});
$('#onlineBtn').addEventListener('click', () => {
  const ps = [...peersState.peers.values()];
  const all = [{ name: profile.name + ' (' + t('you') + ')', color: profile.color, daily: dailyTotal(), dp: dailyProgress(), where: isArena() ? roomId() : mode }, ...ps].sort((a, b) => (b.daily || 0) - (a.daily || 0));
  const whereLbl = w => w === 'arena' ? t('arena') : String(w).startsWith('room:') ? t('room') : t(w) || '';
  openModal(`<h2>${num(all.length)} ${t('online')}</h2><p class="muted">${t('worldToday')}</p>
    <ul class="plist">${all.map(p => `<li><span class="av" style="background:${p.color}">${esc((p.name || '?').trim()[0])}</span><span class="nm">${esc(p.name)}<br><small>${whereLbl(p.where)}</small></span><b>${p.dp ? num(p.daily, 0) : '–'}</b></li>`).join('')}</ul>
    ${lobby && lobby.failed ? `<p class="muted">${t('p2pOff')}</p>` : ''}
    <button type="button" class="ghost" id="goArena">${t('arena')}</button>`);
  $('#goArena').onclick = () => { modal.close(); switchMode('arena'); };
});
function openRoomModal() {
  const code = roomCode || Math.random().toString(36).slice(2, 7).toUpperCase();
  openModal(`<h2>${t('room')}</h2><p>${t('roomInfo')}</p><div class="room-code" id="rc">${code}</div>
    <div class="field"><input id="codeIn" maxlength="8" placeholder="${t('roomCode')}" style="direction:ltr;text-transform:uppercase"><button type="button" class="ghost" id="joinBtn">${t('joinRoom')}</button></div>
    <button type="button" class="cta" id="createBtn" style="background:var(--ink);box-shadow:none">${t('createRoom')} · ${t('copyLink')}</button>`);
  $('#createBtn').onclick = async () => { roomCode = code; const url = location.href.split('#')[0] + '#room=' + code; try { await navigator.clipboard.writeText(url); toast(t('copied')); } catch { } modal.close(); switchMode('room'); };
  $('#joinBtn').onclick = () => { const v = $('#codeIn').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!v) return; roomCode = v; modal.close(); switchMode('room'); };
}

// ---------- controls wiring ----------
$('#toolRotate').addEventListener('click', () => { sfx.tick(); setTool('rotate'); });
$('#toolKnife').addEventListener('click', () => { sfx.tick(); setTool('knife'); hideHint(); });
$('#cutBtn').addEventListener('click', makeCut);
$('#xrayBtn').addEventListener('click', () => {
  xray = !xray; $('#xrayBtn').setAttribute('aria-pressed', String(xray));
  objGroup.traverse(o => { if (o.isMesh && o.material.roughness === 0.55) { o.material.transparent = xray; o.material.opacity = xray ? 0.35 : 1; o.material.depthWrite = !xray; o.material.side = xray ? THREE.DoubleSide : THREE.FrontSide; o.material.needsUpdate = true; } });
});
$('#langBtn').addEventListener('click', () => {
  setLang(getLang() === 'fa' ? 'en' : 'fa'); translatePage();
  if (current) { $('#objName').textContent = current.challenge.shape.name[getLang()]; $('#targetText').textContent = targetLabel(current.challenge.target); }
  if (mode === 'daily' && dailyIdx < 3) $('#subline').textContent = persianDate() + ' · ' + t('cutNum', { n: num(dailyIdx + 1), t: num(3) });
  renderDots(); caption(); updateOnline();
  if (!$('#sheet').hidden && current?.result && !isArena() && state === 'done') showSheet(current.result);
});
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || modal.open) return;
  if (e.key === 'r' || e.key === 'R') setTool('rotate');
  if (e.key === 'k' || e.key === 'K' || e.key === 'ن') setTool('knife');
  if (e.key === 'Enter') { if (state === 'drawn') makeCut(); else if (state === 'done' && !$('#nextBtn').hidden) $('#nextBtn').click(); }
  if (e.key === ' ') { setTool(tool === 'knife' ? 'rotate' : 'knife'); e.preventDefault(); }
});

// ---------- boot ----------
applyDir(); translatePage();
resize();
startLobby();
const h = location.hash;
if (h.startsWith('#room=')) { roomCode = h.slice(6).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); switchMode('room'); }
else if (h === '#arena') switchMode('arena');
else if (h === '#practice') switchMode('practice');
else switchMode('daily');
loop();
if (!store.get('seenHelp', false)) { store.set('seenHelp', true); setTimeout(() => $('#helpBtn').click(), 600); }
