// Procedural, watertight objects. Every part is a closed surface so its volume is exact.
import * as THREE from 'three';

const TAU = Math.PI * 2;

// Revolve a profile [[r, y], ...] that starts and ends on the axis (r = 0).
// mod(theta, y, r) can bend the radius (ribs, dimples, flattening).
function revolve(profile, seg = 72, mod = null, smoothProfile = true) {
  let pts = profile;
  if (smoothProfile) {
    const curve = new THREE.SplineCurve(profile.map(p => new THREE.Vector2(p[0], p[1])));
    pts = curve.getPoints(Math.max(48, profile.length * 10)).map(v => [Math.max(0, v.x), v.y]);
    pts[0][0] = 0; pts[pts.length - 1][0] = 0;
  }
  const pos = [], idx = [];
  const rows = pts.length;
  for (let i = 0; i < rows; i++) {
    const [r0, y] = pts[i];
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * TAU;
      const r = mod ? mod(th, y, r0) : r0;
      pos.push(r * Math.cos(th), y, r * Math.sin(th));
    }
  }
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = i * seg + ((j + 1) % seg);
      const c = (i + 1) * seg + j, d = (i + 1) * seg + ((j + 1) % seg);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Sweep a varying circle along a curve; radius is 0 at both ends so it is closed.
function sweep(curve, radiusFn, steps = 120, seg = 40, crossMod = null) {
  const frames = curve.computeFrenetFrames(steps, false);
  const pos = [], idx = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const c = curve.getPointAt(u);
    const N = frames.normals[i], B = frames.binormals[i];
    const r0 = (i === 0 || i === steps) ? 0 : radiusFn(u);
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * TAU;
      const r = crossMod ? r0 * crossMod(th, u) : r0;
      const cx = Math.cos(th) * r, sy = Math.sin(th) * r;
      pos.push(c.x + N.x * cx + B.x * sy, c.y + N.y * cx + B.y * sy, c.z + N.z * cx + B.z * sy);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = i * seg + ((j + 1) % seg);
      const c = (i + 1) * seg + j, d = (i + 1) * seg + ((j + 1) % seg);
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function extrude(shape, depth, bevel = 0.06) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 32, steps: 1 });
  g.translate(0, 0, -depth / 2);
  return g;
}

function starShape(n, ro, ri) {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * TAU + Math.PI / 2;
    const r = i % 2 ? ri : ro;
    i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

function heartShape() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.9);
  s.bezierCurveTo(-0.2, -0.6, -1.0, -0.2, -1.0, 0.3);
  s.bezierCurveTo(-1.0, 0.8, -0.45, 1.0, 0, 0.6);
  s.bezierCurveTo(0.45, 1.0, 1.0, 0.8, 1.0, 0.3);
  s.bezierCurveTo(1.0, -0.2, 0.2, -0.6, 0, -0.9);
  return s;
}

function circlePath(x, y, r, cw = true) {
  const p = new THREE.Path();
  p.absarc(x, y, r, 0, TAU, cw);
  return p;
}

const P = (fa, en) => ({ fa, en });

export const SHAPES = [
  {
    key: 'pear', name: P('گلابی', 'Pear'), color: 0x9cc94b, inner: 0xf3efc4,
    build: () => [revolve([[0, -1], [0.55, -0.92], [0.78, -0.55], [0.72, -0.1], [0.42, 0.3], [0.3, 0.6], [0.2, 0.85], [0, 0.95]], 80,
      (th, y, r) => r * (1 + 0.04 * Math.sin(th * 3 + y * 2)))],
  },
  {
    key: 'apple', name: P('سیب', 'Apple'), color: 0xd93a3a, inner: 0xfaf1d4,
    build: () => [revolve([[0, -0.62], [0.35, -0.78], [0.78, -0.55], [0.92, 0.0], [0.8, 0.5], [0.35, 0.72], [0, 0.5]], 80,
      (th, y, r) => r * (1 + 0.045 * Math.cos(th * 5) * (0.5 - y)))],
  },
  {
    key: 'lemon', name: P('لیمو', 'Lemon'), color: 0xf4d03f, inner: 0xfbf3b0,
    build: () => { const g = revolve([[0, -1.05], [0.08, -0.95], [0.45, -0.75], [0.62, -0.3], [0.64, 0.2], [0.5, 0.65], [0.12, 0.92], [0, 1.0]], 72, (th, y, r) => r * (1 - 0.12 * Math.sin(th) ** 2)); g.rotateZ(Math.PI / 2); return [g]; },
  },
  {
    key: 'egg', name: P('تخم‌مرغ', 'Egg'), color: 0xf1e3cf, inner: 0xffd23f,
    build: () => [revolve([[0, -0.9], [0.45, -0.8], [0.66, -0.4], [0.64, 0.15], [0.45, 0.65], [0.2, 0.9], [0, 0.97]], 72)],
  },
  {
    key: 'pumpkin', name: P('کدو تنبل', 'Pumpkin'), color: 0xf08a24, inner: 0xffc777,
    build: () => [
      revolve([[0, -0.45], [0.55, -0.6], [1.0, -0.35], [1.08, 0.05], [0.9, 0.42], [0.45, 0.55], [0, 0.4]], 120,
        (th, y, r) => r * (1 - 0.09 * Math.pow(Math.abs(Math.sin(th * 4)), 0.6))),
      revolve([[0, 0.38], [0.1, 0.4], [0.09, 0.6], [0.13, 0.75], [0, 0.78]], 24, null),
    ], colors: [0xf08a24, 0x5d7a2a],
  },
  {
    key: 'vase', name: P('گلدان', 'Vase'), color: 0x3a7bd5, inner: 0xdde8f7,
    build: () => [revolve([[0, -1], [0.45, -1], [0.62, -0.6], [0.6, -0.1], [0.32, 0.4], [0.22, 0.7], [0.32, 0.95], [0, 0.98]], 72)],
  },
  {
    key: 'pawn', name: P('مهره‌ی سرباز', 'Chess pawn'), color: 0x2e2e33, inner: 0xd9c7a3,
    build: () => [revolve([[0, -1], [0.62, -1], [0.62, -0.88], [0.45, -0.78], [0.42, -0.65], [0.26, -0.45], [0.17, 0.05], [0.33, 0.12], [0.18, 0.22], [0.33, 0.45], [0.36, 0.65], [0.25, 0.85], [0, 0.92]], 72)],
  },
  {
    key: 'top', name: P('فرفره', 'Spinning top'), color: 0x8e44ad, inner: 0xe8d6f0,
    build: () => [revolve([[0, -1], [0.08, -0.9], [0.5, -0.35], [0.85, -0.05], [0.8, 0.12], [0.3, 0.25], [0.12, 0.3], [0.1, 0.8], [0, 0.85]], 96,
      (th, y, r) => r * (1 + (y > -0.2 && y < 0.2 ? 0.03 * Math.sin(th * 12) : 0)))],
  },
  {
    key: 'donut', name: P('دونات', 'Donut'), color: 0xc98a4b, inner: 0xf5deb3,
    build: () => { const g = new THREE.TorusGeometry(0.62, 0.32, 40, 96); g.rotateX(Math.PI / 2); return [g]; },
  },
  {
    key: 'banana', name: P('موز', 'Banana'), color: 0xf7d046, inner: 0xfdf6dc,
    build: () => {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-1.1, 0.35, 0), new THREE.Vector3(0, -0.75, 0.1), new THREE.Vector3(1.1, 0.45, 0));
      return [sweep(curve, u => 0.27 * Math.pow(Math.sin(Math.PI * u), 0.55) + 0.03, 140, 30, th => 1 - 0.07 * Math.abs(Math.cos(th * 2.5)))];
    },
  },
  {
    key: 'croissant', name: P('کروسان', 'Croissant'), color: 0xd99a4e, inner: 0xf7e2b5,
    build: () => {
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-1.1, -0.3, 0), new THREE.Vector3(-0.75, 0.25, 0), new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0.75, 0.25, 0), new THREE.Vector3(1.1, -0.3, 0)]);
      return [sweep(curve, u => (0.1 + 0.32 * Math.pow(Math.sin(Math.PI * u), 0.9)) * (1 + 0.12 * Math.abs(Math.sin(u * Math.PI * 6))), 180, 36, th => 1 - 0.25 * Math.max(0, -Math.sin(th)))];
    },
  },
  {
    key: 'carrot', name: P('هویج', 'Carrot'), color: 0xf07c2a, inner: 0xf9b26b,
    build: () => {
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-1.15, 0.0, 0), new THREE.Vector3(-0.2, 0.08, 0), new THREE.Vector3(0.6, -0.05, 0.05), new THREE.Vector3(1.15, 0.1, 0)]);
      return [sweep(curve, u => 0.33 * Math.pow(1 - u, 0.8) * (1 - Math.pow(1 - u, 30)) * (1 + 0.04 * Math.sin(u * 60)) + 0.01, 140, 32)];
    },
  },
  {
    key: 'cheese', name: P('پنیر سوراخ‌دار', 'Swiss cheese'), color: 0xf6c945, inner: 0xfbe08a,
    build: () => {
      const s = new THREE.Shape();
      s.moveTo(-1, -0.65); s.lineTo(1, -0.65); s.lineTo(-1, 0.75); s.closePath();
      s.holes.push(circlePath(-0.55, -0.25, 0.2), circlePath(0.1, -0.35, 0.13), circlePath(-0.7, 0.35, 0.12), circlePath(-0.3, 0.12, 0.09));
      const g = extrude(s, 0.8, 0.04); g.rotateX(-0.2); return [g];
    },
  },
  {
    key: 'star', name: P('ستاره', 'Star'), color: 0xffb703, inner: 0xfff1c1,
    build: () => [extrude(starShape(5, 1.0, 0.45), 0.35, 0.1)],
  },
  {
    key: 'heart', name: P('قلب', 'Heart'), color: 0xe63946, inner: 0xffc2c7,
    build: () => [extrude(heartShape(), 0.5, 0.15)],
  },
  {
    key: 'mushroom', name: P('قارچ', 'Mushroom'), color: 0xd8432f, inner: 0xfbf3e4,
    build: () => [
      revolve([[0, 0.05], [0.6, 0.0], [0.98, 0.12], [0.9, 0.45], [0.55, 0.72], [0, 0.8]], 80),
      revolve([[0, -0.95], [0.33, -0.92], [0.3, -0.5], [0.22, -0.05], [0.24, 0.02], [0, 0.04]], 48),
    ], colors: [0xd8432f, 0xf2e6d0],
  },
  {
    key: 'gourd', name: P('کدو قلیانی', 'Gourd'), color: 0x7fb069, inner: 0xf1f5d8,
    build: () => [revolve([[0, -1], [0.5, -0.95], [0.72, -0.6], [0.6, -0.2], [0.28, 0.1], [0.32, 0.4], [0.42, 0.6], [0.3, 0.85], [0, 0.98]], 72,
      (th, y, r) => r * (1 + 0.05 * Math.sin(th + y * 3)))],
  },
  {
    key: 'bell', name: P('زنگ', 'Bell'), color: 0xd4a017, inner: 0xf5e3a1,
    build: () => [revolve([[0, -0.8], [0.85, -0.8], [0.88, -0.68], [0.65, -0.45], [0.55, 0.0], [0.5, 0.45], [0.3, 0.68], [0.12, 0.72], [0.12, 0.92], [0, 0.95]], 80)],
  },
  {
    key: 'fish', name: P('ماهی', 'Fish'), color: 0x48b8d0, inner: 0xffe3d3,
    build: () => {
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-1.1, 0, 0), new THREE.Vector3(-0.3, 0.05, 0), new THREE.Vector3(0.5, -0.02, 0), new THREE.Vector3(1.1, 0.04, 0)]);
      const body = sweep(curve, u => 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.7) * (u > 0.82 ? 1 + (u - 0.82) * 9 : 1) + 0.02, 140, 40,
        (th) => 1 - 0.45 * Math.cos(th) ** 2);
      return [body];
    },
  },
  {
    key: 'cupcake', name: P('کاپ‌کیک', 'Cupcake'), color: 0xf4a6c6, inner: 0xf9e1c0,
    build: () => [
      revolve([[0, -0.9], [0.5, -0.9], [0.66, -0.15], [0, -0.15]], 64, (th, y, r) => r * (1 + 0.04 * Math.abs(Math.sin(th * 12))), false),
      revolve([[0, -0.14], [0.72, -0.14], [0.78, 0.1], [0.55, 0.35], [0.4, 0.5], [0.22, 0.75], [0.05, 0.95], [0, 0.97]], 96, (th, y, r) => r * (1 + 0.06 * Math.sin(th * 7 + y * 9))),
    ], colors: [0xc58b52, 0xf4a6c6],
  },
];

// Build a playable object: geometry parts normalised to fit a unit-ish sphere.
export function makeObject(shape) {
  const geos = shape.build();
  const box = new THREE.Box3();
  geos.forEach(g => { g.computeBoundingBox(); box.union(g.boundingBox); });
  const c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const s = 2.1 / Math.max(size.x, size.y, size.z);
  const parts = geos.map((g, i) => {
    g.translate(-c.x, -c.y, -c.z);
    g.scale(s, s, s);
    const ng = g.index ? g.toNonIndexed() : g;
    if (!ng.attributes.normal) ng.computeVertexNormals();
    return { geometry: ng, color: (shape.colors && shape.colors[i]) ?? shape.color };
  });
  return { shape, parts };
}

export function shapeByKey(k) { return SHAPES.find(s => s.key === k) || SHAPES[0]; }
