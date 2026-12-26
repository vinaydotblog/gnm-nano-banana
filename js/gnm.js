/**
 * GNM Body: loader + pure-JS forward pass.
 *
 * The forward pass (bone-aligned rotations -> FK over 64 control joints ->
 * 88-joint swing-twist rig -> K=5 sparse LBS) is adapted from the official
 * GNM website widget (docs/body/assets/sec4_widget.js in google/gnm,
 * Copyright 2026 Google LLC, Apache License 2.0). Changes: binary loading,
 * one solver instance per figure sharing one model, pose controls below.
 */
(function (root) {
  'use strict';

  const TYPES = { f32: Float32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array };

  // Fetch with byte progress. gzip may hide the size, so fall back to `expected`.
  async function fetchBytes(url, expected, onProgress) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
    const len = Number(res.headers.get('Content-Length')) || 0;
    const total = len && !res.headers.get('Content-Encoding') ? len : expected;
    if (!res.body || !res.body.getReader) {
      const buf = new Uint8Array(await res.arrayBuffer());
      onProgress && onProgress(buf.length, buf.length);
      return buf;
    }
    const reader = res.body.getReader();
    const parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      onProgress && onProgress(got, Math.max(total, got));
    }
    const out = new Uint8Array(got);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  class GNMModel {
    constructor(m, bytes) {
      const view = (e) => new TYPES[e.type](bytes.buffer, bytes.byteOffset + e.offset, e.bytes / TYPES[e.type].BYTES_PER_ELEMENT);
      const a = {};
      for (const e of m.arrays) a[e.name] = view(e);
      this.numVertices = m.numVertices;
      this.numJoints = m.numControlJoints;
      this.numRig = m.numDeformationJoints;
      this.numIdentity = m.numIdentity;
      this.numExpression = m.numExpression;
      this.boneScaleLabels = m.boneScaleLabels;
      this.jointNames = m.jointNames;
      this.jointMap = {};
      m.jointNames.forEach((n, i) => { this.jointMap[n] = i; });
      this.jointParents = Int32Array.from(m.jointParents);
      this.rigControl = Int32Array.from(m.rigControl);
      this.rigTwistDriver = Int32Array.from(m.rigTwistDriver);
      this.rigTwistFraction = Float32Array.from(m.rigTwistFraction);
      this.templateVertices = a.templateVertices;
      this.templateJoints = a.templateJoints;
      this.boneOrientations = a.boneOrientations;
      this.skinJoints = a.skinJoints;
      this.skinWeights = a.skinWeights;
      this.triangles = a.triangles;
      this.jointIdentityBasis = a.jointIdentityBasis;
      this.innerRemap = a.innerRemap;
      this.innerRegion = a.innerRegion;
      const unpack = (comps) => comps.map((c) => {
        const d = view(c.deltas);
        const deltas = new Float32Array(d.length);
        for (let i = 0; i < d.length; i++) deltas[i] = d[i] * c.scale;
        return { count: c.count, indices: c.indices ? view(c.indices) : null, deltas };
      });
      this.identityBasis = unpack(m.identity);
      this.expressionBasis = unpack(m.expression);
    }
  }

  // The gzipped copy, unzipped in the browser: 5.5 MB to download instead of 9.
  async function fetchPacked(url, expected, onProgress) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
    let got = 0;
    const count = new TransformStream({
      transform(chunk, c) {
        got += chunk.length;
        onProgress && onProgress(got, Math.max(expected, got));
        c.enqueue(chunk);
      },
    });
    const unzipped = res.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(unzipped).arrayBuffer());
  }

  async function load(base, onProgress) {
    const mres = await fetch(base + 'gnm_body.json');
    if (!mres.ok) throw new Error('Could not load the GNM Body manifest');
    const manifest = await mres.json();
    let bytes = null;
    if (manifest.packBytes && typeof DecompressionStream === 'function' && typeof TransformStream === 'function') {
      try {
        bytes = await fetchPacked(base + 'gnm_body.pack', manifest.packBytes, onProgress);
      } catch (e) {
        console.warn('Falling back to the uncompressed model:', e);
      }
    }
    if (!bytes || bytes.length !== manifest.totalBytes) {
      bytes = await fetchBytes(base + 'gnm_body.bin', manifest.totalBytes, onProgress);
    }
    return new GNMModel(manifest, bytes);
  }

  function axisAngleToRotMat(rx, ry, rz, out, o) {
    const t2 = rx * rx + ry * ry + rz * rz;
    if (t2 < 1e-16) {
      out[o] = 1; out[o + 1] = 0; out[o + 2] = 0;
      out[o + 3] = 0; out[o + 4] = 1; out[o + 5] = 0;
      out[o + 6] = 0; out[o + 7] = 0; out[o + 8] = 1;
      return;
    }
    const t = Math.sqrt(t2), inv = 1 / t;
    const kx = rx * inv, ky = ry * inv, kz = rz * inv;
    const s = Math.sin(t), c = 1 - Math.cos(t);
    out[o] = 1 + c * (kx * kx - 1);
    out[o + 1] = -s * kz + c * kx * ky;
    out[o + 2] = s * ky + c * kx * kz;
    out[o + 3] = s * kz + c * ky * kx;
    out[o + 4] = 1 + c * (ky * ky - 1);
    out[o + 5] = -s * kx + c * ky * kz;
    out[o + 6] = -s * ky + c * kz * kx;
    out[o + 7] = s * kx + c * kz * ky;
    out[o + 8] = 1 + c * (kz * kz - 1);
  }

  function mat3Mul(A, ao, B, bo, out, oo) {
    const a00 = A[ao], a01 = A[ao + 1], a02 = A[ao + 2];
    const a10 = A[ao + 3], a11 = A[ao + 4], a12 = A[ao + 5];
    const a20 = A[ao + 6], a21 = A[ao + 7], a22 = A[ao + 8];
    const b00 = B[bo], b01 = B[bo + 1], b02 = B[bo + 2];
    const b10 = B[bo + 3], b11 = B[bo + 4], b12 = B[bo + 5];
    const b20 = B[bo + 6], b21 = B[bo + 7], b22 = B[bo + 8];
    out[oo] = a00 * b00 + a01 * b10 + a02 * b20;
    out[oo + 1] = a00 * b01 + a01 * b11 + a02 * b21;
    out[oo + 2] = a00 * b02 + a01 * b12 + a02 * b22;
    out[oo + 3] = a10 * b00 + a11 * b10 + a12 * b20;
    out[oo + 4] = a10 * b01 + a11 * b11 + a12 * b21;
    out[oo + 5] = a10 * b02 + a11 * b12 + a12 * b22;
    out[oo + 6] = a20 * b00 + a21 * b10 + a22 * b20;
    out[oo + 7] = a20 * b01 + a21 * b11 + a22 * b21;
    out[oo + 8] = a20 * b02 + a21 * b12 + a22 * b22;
  }

  // Swing-twist: rotation angle of axis-angle r about unit axis a.
  function twistAngle(rx, ry, rz, ax, ay, az) {
    const h2 = 0.25 * (rx * rx + ry * ry + rz * rz);
    let real, im;
    if (h2 <= 1e-5) {
      real = 1 - h2 * (0.5 - h2 / 24);
      im = 0.5 * (1 - h2 * (1 / 6 - h2 / 120));
    } else {
      const h = Math.sqrt(h2);
      real = Math.cos(h);
      im = 0.5 * Math.sin(h) / h;
    }
    let along = im * (rx * ax + ry * ay + rz * az);
    if (real < 0) along = -along;
    return 2 * Math.atan2(along, Math.abs(real));
  }

  // One solver per figure: owns scratch buffers, shares the model.
  class GNMBody {
    constructor(model) {
      const J = model.numJoints, D = model.numRig, V = model.numVertices;
      this.m = model;
      this.vBind = new Float32Array(V * 3);
      this.vOut = new Float32Array(V * 3);
      this.vNorm = new Float32Array(V * 3);
      this.jBind = new Float64Array(J * 3);
      this.rotWorld = new Float64Array(J * 3);
      this.localR = new Float64Array(J * 9);
      this.worldR = new Float64Array(J * 9);
      this.worldT = new Float64Array(J * 3);
      this.rigR = new Float64Array(D * 9);
      this.skinT = new Float64Array(D * 3);
      this.tmp = new Float64Array(9);
    }

    addBasis(comps, coeffs) {
      const vb = this.vBind;
      for (let k = 0; k < comps.length; k++) {
        const c = coeffs ? coeffs[k] : 0;
        if (!c) continue;
        const { indices, deltas, count } = comps[k];
        if (indices) {
          for (let i = 0; i < count; i++) {
            const v3 = indices[i] * 3, d3 = i * 3;
            vb[v3] += c * deltas[d3]; vb[v3 + 1] += c * deltas[d3 + 1]; vb[v3 + 2] += c * deltas[d3 + 2];
          }
        } else {
          for (let i = 0; i < count * 3; i++) vb[i] += c * deltas[i];
        }
      }
    }

    // identity[42], expression[16], rot[64*3] bone-aligned radians, trans[3] meters
    evaluate(identity, expression, rot, trans) {
      const m = this.m, J = m.numJoints, D = m.numRig, V = m.numVertices;
      this.vBind.set(m.templateVertices);
      for (let i = 0; i < J * 3; i++) this.jBind[i] = m.templateJoints[i];
      this.addBasis(m.identityBasis, identity);
      if (identity) {
        for (let k = 0; k < m.numIdentity; k++) {
          const c = identity[k];
          if (!c) continue;
          const off = k * J * 3;
          for (let i = 0; i < J * 3; i++) this.jBind[i] += c * m.jointIdentityBasis[off + i];
        }
      }
      this.addBasis(m.expressionBasis, expression);

      const B = m.boneOrientations;
      for (let j = 0; j < J; j++) {
        const r3 = j * 3, b9 = j * 9;
        const bx = rot ? rot[r3] : 0, by = rot ? rot[r3 + 1] : 0, bz = rot ? rot[r3 + 2] : 0;
        const wx = B[b9] * bx + B[b9 + 1] * by + B[b9 + 2] * bz;
        const wy = B[b9 + 3] * bx + B[b9 + 4] * by + B[b9 + 5] * bz;
        const wz = B[b9 + 6] * bx + B[b9 + 7] * by + B[b9 + 8] * bz;
        this.rotWorld[r3] = wx; this.rotWorld[r3 + 1] = wy; this.rotWorld[r3 + 2] = wz;
        axisAngleToRotMat(wx, wy, wz, this.localR, b9);
      }

      const wR = this.worldR, wT = this.worldT, jB = this.jBind;
      for (let k = 0; k < 9; k++) wR[k] = this.localR[k];
      wT[0] = jB[0] + (trans ? trans[0] : 0);
      wT[1] = jB[1] + (trans ? trans[1] : 0);
      wT[2] = jB[2] + (trans ? trans[2] : 0);
      for (let j = 1; j < J; j++) {
        const p = m.jointParents[j], j9 = j * 9, p9 = p * 9, j3 = j * 3, p3 = p * 3;
        mat3Mul(wR, p9, this.localR, j9, wR, j9);
        const dx = jB[j3] - jB[p3], dy = jB[j3 + 1] - jB[p3 + 1], dz = jB[j3 + 2] - jB[p3 + 2];
        wT[j3] = wT[p3] + wR[p9] * dx + wR[p9 + 1] * dy + wR[p9 + 2] * dz;
        wT[j3 + 1] = wT[p3 + 1] + wR[p9 + 3] * dx + wR[p9 + 4] * dy + wR[p9 + 5] * dz;
        wT[j3 + 2] = wT[p3 + 2] + wR[p9 + 6] * dx + wR[p9 + 7] * dy + wR[p9 + 8] * dz;
      }

      const rigR = this.rigR, skinT = this.skinT;
      for (let d = 0; d < D; d++) {
        const c = m.rigControl[d], c9 = c * 9, c3 = c * 3, d9 = d * 9, d3 = d * 3;
        const drv = m.rigTwistDriver[d];
        if (drv !== -1) {
          const ax = B[c9 + 2], ay = B[c9 + 5], az = B[c9 + 8], r3 = drv * 3;
          const tw = twistAngle(this.rotWorld[r3], this.rotWorld[r3 + 1], this.rotWorld[r3 + 2], ax, ay, az);
          const ang = (m.rigTwistFraction[d] - (drv === c ? 1 : 0)) * tw;
          axisAngleToRotMat(ax * ang, ay * ang, az * ang, this.tmp, 0);
          mat3Mul(wR, c9, this.tmp, 0, rigR, d9);
        } else {
          for (let k = 0; k < 9; k++) rigR[d9 + k] = wR[c9 + k];
        }
        const jx = jB[c3], jy = jB[c3 + 1], jz = jB[c3 + 2];
        skinT[d3] = wT[c3] - (rigR[d9] * jx + rigR[d9 + 1] * jy + rigR[d9 + 2] * jz);
        skinT[d3 + 1] = wT[c3 + 1] - (rigR[d9 + 3] * jx + rigR[d9 + 4] * jy + rigR[d9 + 5] * jz);
        skinT[d3 + 2] = wT[c3 + 2] - (rigR[d9 + 6] * jx + rigR[d9 + 7] * jy + rigR[d9 + 8] * jz);
      }

      const sj = m.skinJoints, sw = m.skinWeights, vb = this.vBind, vo = this.vOut;
      for (let v = 0; v < V; v++) {
        const v3 = v * 3, v5 = v * 5;
        const vx = vb[v3], vy = vb[v3 + 1], vz = vb[v3 + 2];
        let ox = 0, oy = 0, oz = 0;
        for (let k = 0; k < 5; k++) {
          const w = sw[v5 + k];
          if (w === 0) break;
          const d = sj[v5 + k], d9 = d * 9, d3 = d * 3;
          ox += w * (rigR[d9] * vx + rigR[d9 + 1] * vy + rigR[d9 + 2] * vz + skinT[d3]);
          oy += w * (rigR[d9 + 3] * vx + rigR[d9 + 4] * vy + rigR[d9 + 5] * vz + skinT[d3 + 1]);
          oz += w * (rigR[d9 + 6] * vx + rigR[d9 + 7] * vy + rigR[d9 + 8] * vz + skinT[d3 + 2]);
        }
        vo[v3] = ox; vo[v3 + 1] = oy; vo[v3 + 2] = oz;
      }
      return vo;
    }

    computeNormals() {
      const n = this.vNorm, v = this.vOut, t = this.m.triangles;
      n.fill(0);
      for (let i = 0; i < t.length; i += 3) {
        const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
        const e1x = v[b] - v[a], e1y = v[b + 1] - v[a + 1], e1z = v[b + 2] - v[a + 2];
        const e2x = v[c] - v[a], e2y = v[c + 1] - v[a + 1], e2z = v[c + 2] - v[a + 2];
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
        n[a] += nx; n[a + 1] += ny; n[a + 2] += nz;
        n[b] += nx; n[b + 1] += ny; n[b + 2] += nz;
        n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
      }
      for (let i = 0; i < n.length; i += 3) {
        const l = Math.hypot(n[i], n[i + 1], n[i + 2]);
        if (l > 1e-12) { n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } else { n[i + 1] = 1; }
      }
      return n;
    }
  }

  // ---------------------------------------------------------------------------
  // Pose controls. Each maps degrees to bone-aligned joint axes
  // (axis 2 runs along the bone = twist; 0/1 swing). The first groups match
  // the official GNM Body explorer; the rest add root turn, lean, shrugs,
  // wrists, thumbs, splay and ankles.
  // ---------------------------------------------------------------------------
  const fingers = (side, axis, w, segs) => ['index', 'middle', 'ring', 'pinky']
    .flatMap((f) => (segs || [1, 2, 3]).map((s) => [`${side}_hand_${f}_${s}`, axis, w]));

  const CONTROLS = [
    { key: 'turn', label: 'Body turn', group: 'Torso & head', joints: [['hips', 2, 1]], min: -180, max: 180 },
    { key: 'lean', label: 'Body lean', group: 'Torso & head', joints: [['hips', 1, 1]], min: -40, max: 60 },
    { key: 'tilt', label: 'Hip tilt', group: 'Torso & head', joints: [['hips', 0, 1]], min: -20, max: 20 },
    { key: 'spine_yaw', label: 'Torso twist', group: 'Torso & head', joints: [['spine_1', 2, 0.35], ['spine_2', 2, 0.35], ['spine_3', 2, 0.3]], min: -45, max: 45 },
    { key: 'spine_pitch', label: 'Torso bend', group: 'Torso & head', joints: [['spine_1', 1, 0.35], ['spine_2', 1, 0.35], ['spine_3', 1, 0.3]], min: -30, max: 60 },
    { key: 'spine_roll', label: 'Torso side bend', group: 'Torso & head', joints: [['spine_1', 0, 0.35], ['spine_2', 0, 0.35], ['spine_3', 0, 0.3]], min: -30, max: 30 },
    { key: 'head_yaw', label: 'Head turn', group: 'Torso & head', joints: [['neck', 2, 0.4], ['head', 2, 0.6]], min: -70, max: 70 },
    { key: 'head_pitch', label: 'Head nod', group: 'Torso & head', joints: [['neck', 1, 0.35], ['head', 1, 0.65]], min: -40, max: 40 },
    { key: 'head_roll', label: 'Head tilt', group: 'Torso & head', joints: [['neck', 0, 0.35], ['head', 0, 0.65]], min: -30, max: 30 },

    { key: 'l_shrug', label: 'Left shoulder up', group: 'Left arm', joints: [['left_shoulder', 0, -1]], min: -15, max: 25, adv: true },
    { key: 'l_arm_lift', label: 'Left arm raise', group: 'Left arm', joints: [['left_shoulder', 0, -0.15], ['left_arm', 0, -0.85]], min: -45, max: 160 },
    { key: 'l_arm_fwd', label: 'Left arm forward', group: 'Left arm', joints: [['left_arm', 1, 1]], min: -60, max: 110 },
    { key: 'l_arm_tw', label: 'Left arm twist', group: 'Left arm', joints: [['left_elbow', 2, 1]], min: -90, max: 90, adv: true },
    { key: 'l_elbow', label: 'Left elbow bend', group: 'Left arm', joints: [['left_elbow', 1, 1]], min: 0, max: 150 },
    { key: 'l_forearm_tw', label: 'Left forearm twist', group: 'Left arm', joints: [['left_hand', 2, 1]], min: -90, max: 90 },
    { key: 'l_wrist', label: 'Left wrist bend', group: 'Left arm', joints: [['left_hand', 1, 1]], min: -70, max: 70, adv: true },
    { key: 'l_wrist_side', label: 'Left wrist side', group: 'Left arm', joints: [['left_hand', 0, 1]], min: -40, max: 40, adv: true },
    { key: 'l_grip', label: 'Left fist', group: 'Left arm', joints: fingers('left', 1, 1), min: -10, max: 90 },
    { key: 'l_thumb', label: 'Left thumb fold', group: 'Left arm', joints: [['left_hand_thumb_2', 1, 0.6], ['left_hand_thumb_3', 1, 0.8]], min: -20, max: 60, adv: true },

    { key: 'r_shrug', label: 'Right shoulder up', group: 'Right arm', joints: [['right_shoulder', 0, -1]], min: -15, max: 25, adv: true },
    { key: 'r_arm_lift', label: 'Right arm raise', group: 'Right arm', joints: [['right_shoulder', 0, -0.15], ['right_arm', 0, -0.85]], min: -45, max: 160 },
    { key: 'r_arm_fwd', label: 'Right arm forward', group: 'Right arm', joints: [['right_arm', 1, 1]], min: -60, max: 110 },
    { key: 'r_arm_tw', label: 'Right arm twist', group: 'Right arm', joints: [['right_elbow', 2, 1]], min: -90, max: 90, adv: true },
    { key: 'r_elbow', label: 'Right elbow bend', group: 'Right arm', joints: [['right_elbow', 1, 1]], min: 0, max: 150 },
    { key: 'r_forearm_tw', label: 'Right forearm twist', group: 'Right arm', joints: [['right_hand', 2, 1]], min: -90, max: 90 },
    { key: 'r_wrist', label: 'Right wrist bend', group: 'Right arm', joints: [['right_hand', 1, 1]], min: -70, max: 70, adv: true },
    { key: 'r_wrist_side', label: 'Right wrist side', group: 'Right arm', joints: [['right_hand', 0, 1]], min: -40, max: 40, adv: true },
    { key: 'r_grip', label: 'Right fist', group: 'Right arm', joints: fingers('right', 1, 1), min: -10, max: 90 },
    { key: 'r_thumb', label: 'Right thumb fold', group: 'Right arm', joints: [['right_hand_thumb_2', 1, 0.6], ['right_hand_thumb_3', 1, 0.8]], min: -20, max: 60, adv: true },

    { key: 'l_hip', label: 'Left hip lift', group: 'Legs', joints: [['left_leg', 1, -1]], min: -40, max: 120 },
    { key: 'l_hip_side', label: 'Left leg out', group: 'Legs', joints: [['left_leg', 0, 1]], min: -20, max: 60 },
    { key: 'l_knee', label: 'Left knee bend', group: 'Legs', joints: [['left_knee', 1, 1]], min: 0, max: 140 },
    { key: 'l_ankle', label: 'Left ankle', group: 'Legs', joints: [['left_foot', 1, -1]], min: -40, max: 50, adv: true },
    { key: 'r_hip', label: 'Right hip lift', group: 'Legs', joints: [['right_leg', 1, -1]], min: -40, max: 120 },
    { key: 'r_hip_side', label: 'Right leg out', group: 'Legs', joints: [['right_leg', 0, 1]], min: -20, max: 60 },
    { key: 'r_knee', label: 'Right knee bend', group: 'Legs', joints: [['right_knee', 1, 1]], min: 0, max: 140 },
    { key: 'r_ankle', label: 'Right ankle', group: 'Legs', joints: [['right_foot', 1, -1]], min: -40, max: 50, adv: true },
    { key: 'drop', label: 'Hips height (cm)', group: 'Legs', min: -80, max: 60, trans: 1, adv: true },
  ];

  // Builds the 64x3 rotation array (radians) and translation from a pose map.
  function poseToArrays(model, pose, rot, trans) {
    rot.fill(0);
    trans.fill(0);
    const DEG = Math.PI / 180;
    for (const c of CONTROLS) {
      const v = pose[c.key];
      if (!v) continue;
      if (c.trans !== undefined) { trans[c.trans] += v / 100; continue; }
      for (const [name, axis, w] of c.joints) {
        const j = model.jointMap[name];
        if (j !== undefined) rot[j * 3 + axis] += v * DEG * w;
      }
    }
  }

  function lerpPose(a, b, t) {
    const out = {};
    for (const c of CONTROLS) {
      const va = a[c.key] || 0, vb = b[c.key] || 0;
      const v = va + (vb - va) * t;
      if (v) out[c.key] = v;
    }
    return out;
  }

  root.GNM = { load, GNMBody, CONTROLS, poseToArrays, lerpPose };
})(window);
