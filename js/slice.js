// Exact plane slicing of closed triangle meshes: volumes, piece geometry and caps.
import * as THREE from 'three';

const EPS = 1e-9;

function partVolume(pos) {
  let v = 0;
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i], ay = pos[i + 1], az = pos[i + 2];
    const bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5];
    const cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

export function prepareParts(obj) {
  for (const p of obj.parts) {
    const pos = p.geometry.attributes.position.array;
    const v = partVolume(pos);
    p.sign = v < 0 ? -1 : 1;
    p.volume = Math.abs(v);
  }
  obj.volume = obj.parts.reduce((a, p) => a + p.volume, 0);
}

function lerp3(out, o, a, b, t) {
  out[o] = a[0] + (b[0] - a[0]) * t; out[o + 1] = a[1] + (b[1] - a[1]) * t; out[o + 2] = a[2] + (b[2] - a[2]) * t;
}

// Clip one polygon (array of {p:[x,y,z], n:[x,y,z], d}) against the half-space d >= 0 (keep = +1) or d <= 0 (keep = -1)
function clipPoly(poly, keep) {
  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const A = poly[i], B = poly[(i + 1) % n];
    const da = A.d * keep, db = B.d * keep;
    if (da >= 0) out.push(A);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      const p = [0, 0, 0], nn = [0, 0, 0];
      lerp3(p, 0, A.p, B.p, t); lerp3(nn, 0, A.n, B.n, t);
      out.push({ p, n: nn, d: 0, cut: true });
    }
  }
  return out;
}

// plane: THREE.Plane in object space. Returns pieces for side + (normal side) and side -.
export function slice(obj, plane, { geometry = true } = {}) {
  const nx = plane.normal.x, ny = plane.normal.y, nz = plane.normal.z, c = plane.constant;
  const o = [-nx * c, -ny * c, -nz * c]; // point on plane
  let volPos = 0;
  const pieces = { pos: [], neg: [] };
  const segments = []; // cap segments (from + side), all parts
  for (const part of obj.parts) {
    const P = part.geometry.attributes.position.array;
    const N = part.geometry.attributes.normal.array;
    let vp = 0;
    const outPos = geometry ? { p: [], n: [] } : null;
    const outNeg = geometry ? { p: [], n: [] } : null;
    const partSegs = [];
    for (let i = 0; i < P.length; i += 9) {
      const tri = [];
      let allPos = true, allNeg = true;
      for (let k = 0; k < 3; k++) {
        const j = i + k * 3;
        const p = [P[j], P[j + 1], P[j + 2]];
        let d = nx * p[0] + ny * p[1] + nz * p[2] + c;
        if (Math.abs(d) < EPS) d = d < 0 ? -EPS : EPS;
        if (d < 0) allPos = false; else allNeg = false;
        tri.push({ p, n: [N[j], N[j + 1], N[j + 2]], d });
      }
      let polyP, polyN;
      if (allPos) { polyP = tri; polyN = null; }
      else if (allNeg) { polyP = null; polyN = tri; }
      else {
        polyP = clipPoly(tri, 1); polyN = clipPoly(tri, -1);
        // the two cut points of + side polygon, in traversal order, form a cap edge
        const cuts = polyP.filter(v => v.cut);
        if (cuts.length === 2) {
          // order: keep polygon orientation (edge goes from first cut to second along the boundary)
          const i0 = polyP.indexOf(cuts[0]), i1 = polyP.indexOf(cuts[1]);
          const a = (i1 === (i0 + 1) % polyP.length) ? cuts[1] : cuts[0];
          const b = a === cuts[1] ? cuts[0] : cuts[1];
          partSegs.push([a.p, b.p]);
        }
      }
      if (polyP) {
        for (let k = 1; k < polyP.length - 1; k++) {
          const A = polyP[0].p, B = polyP[k].p, C = polyP[k + 1].p;
          const ax = A[0] - o[0], ay = A[1] - o[1], az = A[2] - o[2];
          const bx = B[0] - o[0], by = B[1] - o[1], bz = B[2] - o[2];
          const cx = C[0] - o[0], cy = C[1] - o[1], cz = C[2] - o[2];
          vp += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
          if (outPos) { outPos.p.push(...A, ...B, ...C); outPos.n.push(...polyP[0].n, ...polyP[k].n, ...polyP[k + 1].n); }
        }
      }
      if (polyN && outNeg) {
        for (let k = 1; k < polyN.length - 1; k++) {
          outNeg.p.push(...polyN[0].p, ...polyN[k].p, ...polyN[k + 1].p);
          outNeg.n.push(...polyN[0].n, ...polyN[k].n, ...polyN[k + 1].n);
        }
      }
    }
    vp = Math.max(0, Math.min(part.volume, (vp / 6) * part.sign));
    volPos += vp;
    segments.push(...partSegs);
    if (geometry) {
      const cap = buildCap(partSegs, plane);
      pieces.pos.push({ color: part.color, shell: outPos, cap, capNormal: plane.normal.clone().negate() });
      pieces.neg.push({ color: part.color, shell: outNeg, cap, capNormal: plane.normal.clone() });
    }
  }
  const total = obj.volume;
  return { volPos, volNeg: total - volPos, total, fracPos: volPos / total, pieces, segments };
}

// Chain segments into loops and triangulate them on the plane.
function buildCap(segs, plane) {
  if (segs.length < 3) return null;
  const n = plane.normal;
  const u = new THREE.Vector3(); const helper = Math.abs(n.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  u.crossVectors(helper, n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u);
  const key = p => Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5) + ',' + Math.round(p[2] * 1e5);
  segs = segs.filter(([a, b]) => key(a) !== key(b));
  const next = new Map();
  segs.forEach((sg, i) => { const ka = key(sg[0]); if (!next.has(ka)) next.set(ka, []); next.get(ka).push(i); });
  const usedSeg = new Uint8Array(segs.length);
  const loops = [];
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (usedSeg[s0]) continue;
    const startKey = key(segs[s0][0]);
    const loop = [];
    let si = s0, guard = 0, closed = false;
    while (si >= 0 && guard++ < 200000) {
      usedSeg[si] = 1;
      loop.push(segs[si][0]);
      const kb = key(segs[si][1]);
      if (kb === startKey) { closed = true; break; }
      const cand = next.get(kb) || [];
      si = -1;
      for (const c of cand) if (!usedSeg[c]) { si = c; break; }
    }
    if (loop.length >= 3 && closed) loops.push(loop);
  }
  if (!loops.length) return null;
  const to2 = p => new THREE.Vector2(p[0] * u.x + p[1] * u.y + p[2] * u.z, p[0] * v.x + p[1] * v.y + p[2] * v.z);
  const loops2 = loops.map(l => l.map(to2));
  const areas = loops2.map(l => Math.abs(THREE.ShapeUtils.area(l)));
  const inside = (pt, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  const depth = loops2.map((l, i) => loops2.reduce((acc, m, j) => acc + (j !== i && areas[j] > areas[i] && inside(l[0], m) ? 1 : 0), 0));
  const outers = loops2.map((l, i) => i).filter(i => depth[i] % 2 === 0);
  const pos = [];
  for (const oi of outers) {
    const holes = loops2.map((l, i) => i).filter(i => depth[i] === depth[oi] + 1 && inside(loops2[i][0], loops2[oi]));
    const contour = loops2[oi];
    const holePts = holes.map(h => loops2[h]);
    let tris;
    try { tris = THREE.ShapeUtils.triangulateShape(contour, holePts); } catch (e) { continue; }
    const all = contour.concat(...holePts);
    const all3 = loops[oi].concat(...holes.map(h => loops[h]));
    for (const t of tris) for (const k of t) pos.push(...all3[k]);
    void all;
  }
  return pos.length ? pos : null;
}

// Make THREE meshes for one side of a slice.
export function pieceMeshes(side, innerColor, mats) {
  const group = new THREE.Group();
  for (const pc of side) {
    if (pc.shell && pc.shell.p.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pc.shell.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pc.shell.n, 3));
      const m = new THREE.Mesh(g, mats.skin(pc.color));
      m.castShadow = true; group.add(m);
    }
    if (pc.cap && pc.shell && pc.shell.p.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pc.cap, 3));
      const nrm = new Float32Array(pc.cap.length);
      for (let i = 0; i < nrm.length; i += 3) { nrm[i] = pc.capNormal.x; nrm[i + 1] = pc.capNormal.y; nrm[i + 2] = pc.capNormal.z; }
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      const m = new THREE.Mesh(g, mats.inner(innerColor));
      m.castShadow = true; group.add(m);
    }
  }
  return group;
}
