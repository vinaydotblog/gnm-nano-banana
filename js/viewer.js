/**
 * Viewer: three.js scene for one or more GNM Body figures, with touch orbit,
 * shot framing, an output-frame overlay and "guide" capture (the framed
 * region rendered as a neutral clay mannequin, sent to Nano Banana).
 */
(function (root) {
  'use strict';
  const THREE = root.THREE;

  const REGION_RGB = {
    0: [215, 215, 215], 1: [242, 242, 240], 2: [64, 102, 138], 3: [18, 20, 24],
    4: [238, 234, 224], 5: [204, 126, 134], 6: [192, 108, 118], 7: [74, 38, 42],
  };
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const hexLin = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)];
  };

  const LOOKS = {
    view: { skin: '#2686da', bg: null },
    clay: { skin: '#8d8882', bg: '#f1f0ec' },
  };

  function shadowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(0,0,0,0.38)');
    grd.addColorStop(0.55, 'rgba(0,0,0,0.12)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  class Figure {
    constructor(viewer, opts) {
      const m = viewer.model;
      this.viewer = viewer;
      this.body = new root.GNM.GNMBody(m);
      this.identity = new Float32Array(m.numIdentity);
      this.expression = new Float32Array(m.numExpression);
      this.pose = {};
      this.rot = new Float32Array(m.numJoints * 3);
      this.trans = new Float32Array(3);
      this.dirty = true;

      const V = m.numVertices;
      this.pos = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      this.nrm = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      this.pos.setUsage(THREE.DynamicDrawUsage);
      this.nrm.setUsage(THREE.DynamicDrawUsage);
      this.col = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      this.inner = new Uint8Array(V).fill(255);
      for (let i = 0; i < m.innerRemap.length; i++) this.inner[m.innerRemap[i]] = m.innerRegion[i];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', this.pos);
      geo.setAttribute('normal', this.nrm);
      geo.setAttribute('color', this.col);
      geo.setIndex(new THREE.BufferAttribute(m.triangles, 1));
      this.mesh = new THREE.Mesh(geo, viewer.material);
      this.mesh.frustumCulled = false;
      this.shadow = new THREE.Mesh(viewer.shadowGeo, viewer.shadowMat);
      this.shadow.rotation.x = -Math.PI / 2;
      this.shadow.position.y = 0.001;
      this.group = new THREE.Group();
      this.group.add(this.mesh);
      this.group.add(this.shadow);
      viewer.scene.add(this.group);
      this.paint(LOOKS.view.skin);
      if (opts) this.set(opts);
    }

    paint(skinHex) {
      const skin = hexLin(skinHex), a = this.col.array;
      for (let i = 0; i < this.inner.length; i++) {
        const r = this.inner[i];
        const c = r === 255 ? skin : (this.regionLin || (this.regionLin = {}))[r] || (this.regionLin[r] = REGION_RGB[r].map((x) => lin(x / 255)));
        a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2];
      }
      this.col.needsUpdate = true;
    }

    set({ identity, expression, pose }) {
      if (identity) this.identity.set(identity);
      if (expression) this.expression.set(expression);
      if (pose) this.pose = Object.assign({}, pose);
      if (identity || expression || pose) this.stature = null;
      this.dirty = true;
      this.viewer.needsRender = true;
    }

    update() {
      if (!this.dirty) return;
      root.GNM.poseToArrays(this.viewer.model, this.pose, this.rot, this.trans);
      const v = this.body.evaluate(this.identity, this.expression, this.rot, this.trans);
      this.pos.array.set(v);
      this.nrm.array.set(this.body.computeNormals());
      this.pos.needsUpdate = true;
      this.nrm.needsUpdate = true;
      // Shadow follows the pelvis on the ground plane.
      const t = this.body.worldT;
      this.shadow.position.x = t[0];
      this.shadow.position.z = t[2];
      this.dirty = false;
    }

    // World-space joint position (after group transform).
    joint(name) {
      this.update();
      const j = this.viewer.model.jointMap[name] * 3, t = this.body.worldT;
      return new THREE.Vector3(t[j], t[j + 1], t[j + 2]).applyMatrix4(this.group.matrixWorld);
    }

    // World-space bounding box from a vertex sample.
    box() {
      this.update();
      this.group.updateMatrixWorld();
      const b = new THREE.Box3(), p = new THREE.Vector3(), v = this.body.vOut;
      for (let i = 0; i < v.length; i += 3 * 5) {
        p.set(v[i], v[i + 1], v[i + 2]).applyMatrix4(this.group.matrixWorld);
        b.expandByPoint(p);
      }
      b.min.y = Math.min(b.min.y, 0);
      return b;
    }
  }

  class Viewer {
    constructor(el, model) {
      this.el = el;
      this.model = model;
      this.figures = [];
      this.aspect = 3 / 4;
      this.needsRender = true;

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(30, 1, 0.02, 40);
      this.camera.position.set(0, 1, 4.5);
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
      this.renderer.setClearColor(0x000000, 0);
      el.appendChild(this.renderer.domElement);

      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.1;
      this.controls.minDistance = 0.35;
      this.controls.maxDistance = 12;
      this.controls.target.set(0, 0.9, 0);
      this.controls.addEventListener('change', () => { this.needsRender = true; });

      this.scene.add(new THREE.HemisphereLight(0xf8fbff, 0x94a3b8, 0.5));
      const key = new THREE.DirectionalLight(0xfffaf2, 1.15);
      key.position.set(1.6, 2.4, 2.4);
      const fill = new THREE.DirectionalLight(0xdbeafe, 0.36);
      fill.position.set(-2, 0.9, 1.4);
      const rim = new THREE.DirectionalLight(0xe0f2fe, 0.62);
      rim.position.set(-0.9, 2, -2.2);
      // Lights follow the camera so every angle (incl. back views) is lit.
      this.rig = new THREE.Group();
      this.rig.add(key, fill, rim);
      this.scene.add(this.rig);

      this.material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.03 });
      this.shadowGeo = new THREE.PlaneGeometry(1.1, 1.1);
      this.shadowMat = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });

      this.frameEl = document.createElement('div');
      this.frameEl.className = 'frame';
      el.appendChild(this.frameEl);

      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(el);
      this.resize();
      const loop = () => {
        this.raf = requestAnimationFrame(loop);
        let moved = this.controls.update();
        if (this.anim) moved = this.anim() || moved;
        for (const f of this.figures) if (f.dirty) { f.update(); moved = true; }
        if (moved || this.needsRender) this.render();
      };
      loop();
    }

    render() {
      this.rig.quaternion.copy(this.camera.quaternion);
      this.renderer.render(this.scene, this.camera);
      this.needsRender = false;
    }

    resize() {
      const w = this.el.clientWidth || 360, h = this.el.clientHeight || 360;
      this.w = w; this.h = h;
      this.renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.placeFrame();
      this.needsRender = true;
    }

    addFigure(opts) { const f = new Figure(this, opts); this.figures.push(f); return f; }

    removeFigure(f) {
      this.scene.remove(f.group);
      f.mesh.geometry.dispose();
      this.figures = this.figures.filter((x) => x !== f);
      this.needsRender = true;
    }

    // Lays figures out side by side, centred on x = 0.
    lineUp(spacing) {
      const n = this.figures.length;
      this.figures.forEach((f, i) => { f.group.position.x = (i - (n - 1) / 2) * spacing; });
      this.needsRender = true;
    }

    setAspect(a) { this.aspect = a; this.placeFrame(); }

    showFrame(on) { this.frameEl.classList.toggle('off', !on); }

    frameRect() {
      const pad = Math.max(10, Math.min(this.w, this.h) * 0.04);
      const top = this.insetTop || 0, bottom = this.insetBottom || 0;
      const aw = this.w - pad * 2, ah = this.h - pad * 2 - top - bottom;
      let fw = aw, fh = aw / this.aspect;
      if (fh > ah) { fh = ah; fw = ah * this.aspect; }
      return { x: (this.w - fw) / 2, y: top + pad + (ah - fh) / 2, w: fw, h: fh };
    }

    placeFrame() {
      const r = this.frameRect();
      Object.assign(this.frameEl.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    }

    // Shots: full, knees (3/4 length), portrait. Azimuth 0 = facing camera.
    fit(figs, shot, opt) {
      const o = Object.assign({ azimuth: 0, elevation: 4, margin: 1.1 }, opt);
      figs = figs || this.figures.filter((f) => f.group.visible);
      const box = o.box ? o.box.clone() : new THREE.Box3();
      if (!o.box) figs.forEach((f) => box.union(f.box()));
      let top = box.max.y, bottom = box.min.y;
      if (shot === 'portrait' || shot === 'knees') {
        const head = figs[0].joint('head');
        if (shot === 'portrait') { bottom = head.y - 0.36; top = head.y + 0.26; } else {
          const knee = (figs[0].joint('left_knee').y + figs[0].joint('right_knee').y) / 2;
          bottom = Math.max(box.min.y, knee - 0.05);
        }
      }
      const cx = shot === 'portrait' ? figs[0].joint('head').x : (box.min.x + box.max.x) / 2;
      const cz = shot === 'portrait' ? figs[0].joint('head').z : (box.min.z + box.max.z) / 2;
      const it = this.insetTop || 0;
      const r = o.full ? { x: 0, y: it, w: this.w, h: this.h - it } : this.frameRect();
      const vt = Math.tan((this.camera.fov * Math.PI) / 360) * (r.h / this.h);
      const ht = vt * (r.w / r.h);
      const az = (o.azimuth * Math.PI) / 180, el = (o.elevation * Math.PI) / 180;
      const dx = box.max.x - box.min.x, dz = box.max.z - box.min.z;
      const across = Math.abs(dx * Math.cos(az)) + Math.abs(dz * Math.sin(az));
      const along = Math.abs(dx * Math.sin(az)) + Math.abs(dz * Math.cos(az));
      const width = shot === 'portrait' ? 0.62 : across;
      const height = top - bottom;
      const depth = shot === 'portrait' ? 0.3 : along;
      const d = Math.max((height / 2) / vt, (width / 2) / ht) * o.margin + depth / 2;
      const cy = (top + bottom) / 2;
      // Offset the target so the framed region (not the viewport) is centred.
      const fy = ((r.y + r.h / 2) - this.h / 2) / (this.h / 2);
      const target = new THREE.Vector3(cx, cy, cz);
      this.camera.position.set(
        cx + d * Math.cos(el) * Math.sin(az),
        cy + d * Math.sin(el),
        cz + d * Math.cos(el) * Math.cos(az));
      this.camera.lookAt(target);
      // Shift so the frame centre sees the target.
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      const shift = fy * d * Math.tan((this.camera.fov * Math.PI) / 360);
      this.camera.position.addScaledVector(up, shift);
      target.addScaledVector(up, shift);
      this.controls.target.copy(target);
      this.camera.lookAt(target);
      this.controls.update();
      this.needsRender = true;
    }

    // Renders the framed region as a clay mannequin. Returns a JPEG data URL.
    capture(longSide) {
      for (const f of this.figures) f.update();
      const L = longSide || 1024, r = this.frameRect();
      const s = L / Math.max(r.w, r.h);
      const cw = Math.round(r.w * s), ch = Math.round(r.h * s);
      this.camera.setViewOffset(this.w, this.h, r.x, r.y, r.w, r.h);
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(cw, ch, false);
      const shown = this.figures.filter((f) => f.group.visible);
      shown.forEach((f) => f.paint(LOOKS.clay.skin));
      this.scene.background = new THREE.Color(LOOKS.clay.bg);
      this.render();
      const url = this.renderer.domElement.toDataURL('image/jpeg', 0.92);
      this.scene.background = null;
      shown.forEach((f) => f.paint(LOOKS.view.skin));
      this.camera.clearViewOffset();
      this.resize();
      this.render();
      return url;
    }

    // Saves camera + figure placement, runs fn, restores.
    withShot(fn) {
      const cam = this.camera.position.clone(), tgt = this.controls.target.clone();
      const saved = this.figures.map((f) => ({ f, v: f.group.visible, x: f.group.position.x, ry: f.group.rotation.y, pose: f.pose }));
      try { return fn(); } finally {
        saved.forEach((s) => {
          s.f.group.visible = s.v; s.f.group.position.x = s.x; s.f.group.rotation.y = s.ry;
          if (s.f.pose !== s.pose) { s.f.pose = s.pose; s.f.dirty = true; }
        });
        this.camera.position.copy(cam);
        this.controls.target.copy(tgt);
        this.controls.update();
        this.needsRender = true;
      }
    }

    dispose() {
      cancelAnimationFrame(this.raf);
      this.ro.disconnect();
      this.controls.dispose();
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.el.innerHTML = '';
    }
  }

  root.GNMViewer = Viewer;
})(window);
