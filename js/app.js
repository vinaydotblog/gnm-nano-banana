{
  'use strict';
  const P = window.Presets, B = window.Banana, S = B.settings;
  const $ = (s, r = document) => r.querySelector(s);
  const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const aspectOf = (id) => (P.ASPECTS.find((a) => a.id === id) || P.ASPECTS[0]).v;
  const poseOf = (id) => Object.assign({}, (P.POSES.find((p) => p.id === id) || P.POSES[0]).pose);
  const store = {
    load(k, d) {
      try { return Object.assign({}, d, JSON.parse(localStorage.getItem('gnb.state.' + k) || '{}')); } catch (e) { return Object.assign({}, d); }
    },
    save(k, v) { try { localStorage.setItem('gnb.state.' + k, JSON.stringify(v)); } catch (e) { /* storage off */ } },
  };

  // ---------------------------------------------------------------- toast
  let toastTimer;
  function toast(msg, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), ms || 3200);
  }

  // ---------------------------------------------------------------- settings
  const sheet = $('#keySheet');
  function syncKey() {
    $('#keyBtn').classList.toggle('ok', !!S.key);
    $('#keyLbl').textContent = S.key ? 'Key set' : 'Add API key';
  }
  function openSettings(why) {
    $('#keyWhy').textContent = why || 'Your key is kept in this browser only and sent only to Google\'s Gemini API.';
    $('#apiKey').value = S.key;
    $('#modelId').value = S.model;
    $('#imgSize').value = S.size;
    if (sheet.showModal) { if (!sheet.open) sheet.showModal(); } else sheet.setAttribute('open', '');
  }
  $('#keyBtn').addEventListener('click', () => openSettings());
  $('#cancelKey').addEventListener('click', () => sheet.close('cancel'));
  $('#showKey').addEventListener('click', () => {
    const i = $('#apiKey'), show = i.type === 'password';
    i.type = show ? 'text' : 'password';
    $('#showKey').textContent = show ? 'Hide' : 'Show';
  });
  sheet.addEventListener('close', () => {
    if (sheet.returnValue !== 'save') return;
    S.key = $('#apiKey').value;
    S.model = $('#modelId').value;
    S.size = $('#imgSize').value;
    syncKey();
    toast(S.key ? 'Saved. Ready to generate.' : 'Key removed from this browser.');
  });
  syncKey();

  // ---------------------------------------------------------------- model
  const MB = (n) => (n / 1048576).toFixed(1);
  const modelP = window.GNM.load('assets/', (got, total) => {
    $('#meterBar').style.width = ((100 * got) / total).toFixed(1) + '%';
    $('#meterTxt').textContent = `${MB(got)} of ${MB(total)} MB`;
  });
  modelP.catch((e) => { $('#meterTxt').textContent = 'Could not load the body model: ' + e.message; });

  let scratch = null;
  function stature(model, identity) {
    scratch = scratch || new window.GNM.GNMBody(model);
    const v = scratch.evaluate(identity, null, null, null);
    let top = -1;
    for (let i = 1; i < v.length; i += 3) if (v[i] > top) top = v[i];
    return Math.round(top * 100);
  }

  // ---------------------------------------------------------------- UI bits
  function chips(items, value, onPick, o) {
    const opt = o || {};
    const box = make(`<div class="${opt.seg ? 'seg' : 'chips'}" role="group"></div>`);
    box.setAttribute('aria-label', opt.label || '');
    const btns = items.map((it) => {
      const b = make(`<button type="button" class="${opt.seg ? '' : 'chip'}" aria-pressed="false"></button>`);
      b.textContent = it.name;
      b.dataset.id = it.id;
      b.addEventListener('click', () => { if (!opt.toggle) set(it.id); onPick(it.id, it); });
      box.appendChild(b);
      return b;
    });
    function set(v) { btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === String(v)))); }
    set(value);
    return { el: box, set, btns };
  }

  function button(text, cls, onClick) {
    const b = make(`<button type="button" class="${cls || 'ghost'}"></button>`);
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  function slider(o) {
    const w = make(`<div class="sl"><label></label><output></output><input type="range"></div>`);
    const lab = w.querySelector('label'), out = w.querySelector('output'), inp = w.querySelector('input');
    inp.id = o.id;
    lab.htmlFor = o.id;
    lab.textContent = o.label;
    inp.min = o.min; inp.max = o.max; inp.step = o.step || 1; inp.value = o.value || 0;
    const show = () => { out.textContent = o.fmt(+inp.value); };
    let started = false;
    inp.addEventListener('input', () => {
      if (!started) { started = true; o.onStart && o.onStart(); }
      show();
      o.onInput(+inp.value);
    });
    inp.addEventListener('change', () => { started = false; });
    show();
    return { el: w, set(v) { inp.value = v; show(); } };
  }
  const deg = (v) => (v > 0 ? '+' : '') + Math.round(v) + '°';
  const sig = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + 'σ';

  function field(o) {
    const w = make(`<div class="field"><label></label><textarea></textarea></div>`);
    const ta = w.querySelector('textarea');
    ta.id = o.id;
    ta.rows = o.rows || 2;
    ta.placeholder = o.placeholder || '';
    ta.value = o.value || '';
    w.querySelector('label').htmlFor = o.id;
    w.querySelector('label').textContent = o.label;
    ta.addEventListener('input', () => o.onInput(ta.value));
    return { el: w, set(v) { ta.value = v; } };
  }

  function section(title, ...kids) {
    const s = make('<div class="sec"><h3></h3></div>');
    s.querySelector('h3').innerHTML = title;
    kids.filter(Boolean).forEach((k) => s.appendChild(k.el || k));
    return s;
  }

  function note(text) { const p = make('<p class="note"></p>'); p.textContent = text; return p; }

  async function fileToDataUrl(file, max) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const s = Math.min(1, (max || 1536) / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s);
      c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.9);
    } finally { URL.revokeObjectURL(url); }
  }

  const ROLE_NAMES = { outfit: 'Outfit to wear', person: 'Person (face and hair)', style: 'Art style', place: 'Setting' };
  // Optional reference photo; onChange({ dataUrl, role } | null).
  function refPicker(id, roles, onChange) {
    const w = make(`<div class="ref">
      <img class="thumb" alt="Reference photo" hidden>
      <label class="ghost file"><span>Add photo</span><input type="file" accept="image/*"></label>
      <select aria-label="Use the photo as"></select>
      <button type="button" class="ghost" hidden>Remove</button>
    </div>`);
    const img = w.querySelector('img'), inp = w.querySelector('input'), sel = w.querySelector('select'), rm = w.querySelector('button');
    inp.id = id;
    sel.id = id + '-role';
    roles.forEach((r) => { const o = document.createElement('option'); o.value = r; o.textContent = ROLE_NAMES[r]; sel.appendChild(o); });
    if (roles.length < 2) sel.hidden = true;
    let cur = null;
    const emit = () => onChange(cur ? { dataUrl: cur, role: sel.value } : null);
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      try {
        cur = await fileToDataUrl(f, 1536);
        img.src = cur;
        img.hidden = false;
        rm.hidden = false;
        w.querySelector('span').textContent = 'Change';
        emit();
      } catch (e) { toast('Could not read that image.'); }
      inp.value = '';
    });
    sel.addEventListener('change', emit);
    rm.addEventListener('click', () => {
      cur = null; img.hidden = true; rm.hidden = true;
      w.querySelector('span').textContent = 'Add photo';
      emit();
    });
    return { el: w };
  }

  function blobUrl(dataUrl) {
    const i = dataUrl.indexOf(','), mime = /:(.*?);/.exec(dataUrl.slice(0, i))[1];
    const bin = atob(dataUrl.slice(i + 1)), u8 = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
    return URL.createObjectURL(new Blob([u8], { type: mime }));
  }

  // ---------------------------------------------------------------- results
  class Results {
    constructor() { this.batches = []; this.onChange = () => {}; }
    batch(title, items, opts) {
      const b = {
        title, play: !!(opts && opts.play), time: new Date(),
        items: items.map((it) => Object.assign({ status: 'pending', guideUrl: blobUrl(it.guide) }, it)),
      };
      this.batches.unshift(b);
      this.onChange();
      return b;
    }
    get count() { return this.batches.reduce((n, b) => n + b.items.filter((i) => i.status === 'done').length, 0); }
  }
  const resultsById = {};

  async function runItem(it, args, signal) {
    it.args = args;
    it.status = 'pending';
    it.error = '';
    current.results.onChange();
    try {
      const r = await B.generate(Object.assign({ signal }, args));
      it.dataUrl = r.image;
      it.url = blobUrl(r.image);
      it.status = 'done';
    } catch (e) {
      it.status = 'error';
      it.error = e.name === 'AbortError' ? 'Cancelled' : e.message;
      if (e.kind === 'key') openSettings('Gemini did not accept the key: ' + e.message);
      else if (e.kind === 'model') toast('Model "' + S.model + '" was not found. Check the model ID in settings.', 6000);
      else if (e.kind === 'rate') toast('Rate limited by the Gemini API. Wait a moment, then retry.', 6000);
    }
    current.results.onChange();
    if (lb.open && lb.list.includes(it)) lb.render();
    return it;
  }

  function renderResults(pane, results) {
    pane.replaceChildren();
    if (!results.batches.length) {
      pane.appendChild(make('<p class="empty">Nothing yet. Set up the shot, then tap Generate. Each result appears here next to the pose guide that produced it.</p>'));
      return;
    }
    for (const b of results.batches) {
      const sec = make('<section class="batch"><header><h3></h3></header><div class="grid"></div></section>');
      const h = sec.querySelector('h3');
      h.textContent = b.title;
      const t = document.createElement('time');
      t.textContent = b.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      h.appendChild(t);
      const done = b.items.filter((i) => i.status === 'done');
      if (b.play && done.length > 1) sec.querySelector('header').appendChild(button('Play', 'ghost', () => lb.show(done, 0, true)));
      if (b.items.some((i) => i.status === 'error')) {
        sec.querySelector('header').appendChild(button('Retry failed', 'ghost', () => {
          const ac = new AbortController();
          b.items.filter((i) => i.status === 'error' && i.args).forEach((i) => runItem(i, i.args, ac.signal));
        }));
      }
      const grid = sec.querySelector('.grid');
      b.items.forEach((it, k) => {
        const c = make(`<button type="button" class="res ${it.status}"><img alt=""><span class="cap"></span></button>`);
        c.style.aspectRatio = it.aspect.replace(':', ' / ');
        c.querySelector('img').src = it.url || it.guideUrl;
        c.querySelector('img').alt = it.status === 'done' ? 'Nano Banana result: ' + it.label : 'Pose guide: ' + it.label;
        c.querySelector('.cap').textContent = it.label;
        if (it.status === 'error') { const e = make('<span class="err"></span>'); e.textContent = it.error; c.appendChild(e); }
        c.addEventListener('click', () => lb.show(b.items, k));
        grid.appendChild(c);
      });
      pane.appendChild(sec);
    }
  }

  // ---------------------------------------------------------------- lightbox
  const lb = {
    el: $('#lb'), list: [], i: 0, open: false, timer: null,
    show(list, i, play) {
      this.list = list; this.i = i; this.open = true;
      this.el.hidden = false;
      $('#lbWipe').value = 0;
      this.wipe();
      this.render();
      if (play) this.play(true); else this.play(false);
      $('#lbClose').focus();
    },
    render() {
      const it = this.list[this.i];
      if (!it) return;
      $('#lbImg').src = it.url || it.guideUrl;
      $('#lbGuide').src = it.guideUrl;
      $('#lbLabel').textContent = `${it.label}  ·  ${this.i + 1} of ${this.list.length}`;
      $('#lbMsg').textContent = it.status === 'pending' ? 'Nano Banana is working on this one…' : it.status === 'error' ? it.error : '';
      $('#lbSave').disabled = !it.url;
      $('#lbPlay').hidden = this.list.filter((x) => x.url).length < 2;
    },
    step(d) { this.i = (this.i + d + this.list.length) % this.list.length; this.render(); },
    wipe() { $('#lbGuide').style.clipPath = `inset(0 ${100 - $('#lbWipe').value}% 0 0)`; },
    play(on) {
      clearInterval(this.timer);
      this.timer = null;
      $('#lbPlay').textContent = on ? 'Pause' : 'Play';
      if (!on) return;
      this.timer = setInterval(() => {
        let n = 0;
        do { this.i = (this.i + 1) % this.list.length; n++; } while (!this.list[this.i].url && n < this.list.length);
        this.render();
      }, 650);
    },
    close() { this.play(false); this.open = false; this.el.hidden = true; },
  };
  $('#lbClose').addEventListener('click', () => lb.close());
  $('#lbPrev').addEventListener('click', () => { lb.play(false); lb.step(-1); });
  $('#lbNext').addEventListener('click', () => { lb.play(false); lb.step(1); });
  $('#lbPlay').addEventListener('click', () => lb.play(!lb.timer));
  $('#lbWipe').addEventListener('input', () => lb.wipe());
  $('#lbCopy').addEventListener('click', async () => {
    const it = lb.list[lb.i];
    try { await navigator.clipboard.writeText(it.prompt); toast('Prompt copied'); } catch (e) { toast('Copy is not allowed here'); }
  });
  $('#lbSave').addEventListener('click', async () => {
    const it = lb.list[lb.i];
    if (!it || !it.url) return;
    const blob = await (await fetch(it.url)).blob();
    const name = 'gnm-nano-banana-' + it.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + (blob.type.includes('jpeg') ? '.jpg' : '.png');
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = it.url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  let swipeX = null;
  $('#lbView').addEventListener('touchstart', (e) => { swipeX = e.touches[0].clientX; }, { passive: true });
  $('#lbView').addEventListener('touchend', (e) => {
    if (swipeX == null) return;
    const dx = e.changedTouches[0].clientX - swipeX;
    swipeX = null;
    if (Math.abs(dx) > 50) { lb.play(false); lb.step(dx < 0 ? 1 : -1); }
  });
  document.addEventListener('keydown', (e) => {
    if (!lb.open) return;
    if (e.key === 'Escape') lb.close();
    if (e.key === 'ArrowLeft') { lb.play(false); lb.step(-1); }
    if (e.key === 'ArrowRight') { lb.play(false); lb.step(1); }
  });

  // ---------------------------------------------------------------- shared panes
  // Body controls bound to st.identity; onChange after every edit.
  function bodyPane(ctx, st, prefix, onChange, compact, onStart) {
    const pane = document.createElement('div');
    const stat = make('<p class="stat"><span>Measured height</span><b></b></p>');
    const showHeight = () => { stat.querySelector('b').textContent = stature(ctx.model, Float32Array.from(st.identity)) + ' cm'; };
    const sliders = [];
    const apply = () => { sync(); showHeight(); onChange(); };
    const sync = () => sliders.forEach(({ b, s }) => s.set(st.identity[b.idx[0]]));
    const row = make('<div class="row"></div>');
    row.append(
      button('Random body', 'ghost', () => { onStart && onStart(); st.identity = Array.from(P.sampleBody(1)); apply(); }),
      button('Average body', 'ghost', () => { onStart && onStart(); st.identity = new Array(42).fill(0); apply(); }));
    pane.append(row, stat);
    const mk = (b) => {
      const s = slider({
        id: `${prefix}-body-${b.id}`, label: b.name, min: -3, max: 3, step: 0.05, value: st.identity[b.idx[0]], fmt: sig, onStart,
        onInput: (v) => { b.idx.forEach((i) => { st.identity[i] = v; }); showHeight(); onChange(); },
      });
      sliders.push({ b, s });
      return s.el;
    };
    const main = P.BODY.filter((b) => !b.adv && (!compact || ['height', 'weight', 'curves'].includes(b.id)));
    main.forEach((b) => pane.appendChild(mk(b)));
    if (!compact) {
      const d = make('<details><summary>More shape modes</summary><div></div></details>');
      P.BODY.filter((b) => b.adv).forEach((b) => d.lastElementChild.appendChild(mk(b)));
      pane.appendChild(d);
    }
    pane.appendChild(note('Sliders move through GNM\'s statistical space of real human shape, in standard deviations (σ) from the average. Random body draws a new person from that distribution.'));
    showHeight();
    return { el: pane, sync: () => { sync(); showHeight(); } };
  }

  function sceneFields(st, prefix, save, labels) {
    const L = Object.assign({ subject: 'Who', outfit: 'Wearing', setting: 'Where' }, labels);
    const f = {};
    ['subject', 'outfit', 'setting'].forEach((k) => {
      f[k] = field({ id: `${prefix}-${k}`, label: L[k], value: st[k], onInput: (v) => { st[k] = v; save(); } });
    });
    return f;
  }

  function stylePicker(st, save, ids) {
    const list = ids ? P.STYLES.filter((s) => ids.includes(s.id)) : P.STYLES;
    return chips(list, st.style, (v) => { st.style = v; save(); }, { label: 'Style' });
  }

  function promptPreview(getPrompt) {
    const d = make('<details><summary>Prompt sent to Nano Banana</summary><div><pre class="prompt"></pre></div></details>');
    const pre = d.querySelector('pre');
    const upd = () => { pre.textContent = getPrompt(); };
    d.addEventListener('toggle', () => { if (d.open) upd(); });
    d.lastElementChild.appendChild(button('Copy prompt', 'ghost', async () => {
      try { await navigator.clipboard.writeText(getPrompt()); toast('Prompt copied'); } catch (e) { toast('Copy is not allowed here'); }
    }));
    return { el: d, update: () => { if (d.open) upd(); } };
  }

  // Generates items[0] first, then the rest with its result as a reference.
  async function chain(items, argsFor, signal, refText) {
    const first = await runItem(items[0], argsFor(items[0], null), signal);
    const lead = first.status === 'done' ? first.dataUrl : null;
    if (signal.aborted) return;
    await B.queue(items.slice(1).map((it) => () => runItem(it, argsFor(it, lead ? { dataUrl: lead, role: refText } : null), signal)), 2);
  }

  // ================================================================ demos
  // ---------------------------------------------------------------- Studio
  function Studio(ctx) {
    const { viewer, model } = ctx;
    const idea = P.IDEAS[0];
    const st = store.load('studio', {
      poseId: idea.pose, pose: poseOf(idea.pose), identity: new Array(42).fill(0), shot: 'full', az: 0, el: 4, aspect: '3:4',
      subject: idea.subject, outfit: idea.outfit, setting: idea.setting, style: idea.style, fine: false, idea: 0,
    });
    let ref = null;
    const save = debounce(() => { store.save('studio', st); preview.update(); }, 300);
    const fig = viewer.addFigure({ identity: Float32Array.from(st.identity), pose: st.pose });
    viewer.setAspect(aspectOf(st.aspect));
    const frameIt = () => viewer.fit([fig], st.shot, { azimuth: st.az, elevation: st.el });
    frameIt();

    const hist = [];
    const snap = () => {
      hist.push(JSON.stringify({ pose: st.pose, poseId: st.poseId, identity: st.identity }));
      if (hist.length > 50) hist.shift();
      undoBtn.disabled = false;
    };
    const refresh = () => { fig.set({ pose: st.pose, identity: Float32Array.from(st.identity) }); syncPose(); body.sync(); save(); };

    // HUD
    const shotSeg = chips([{ id: 'full', name: 'Full' }, { id: 'knees', name: 'Knees' }, { id: 'portrait', name: 'Face' }], st.shot,
      (v) => { st.shot = v; camShot.set(v); frameIt(); save(); }, { seg: true, label: 'Framing' });
    ctx.hudTop.appendChild(shotSeg.el);
    const hb = make('<div class="seg"></div>');
    const undoBtn = button('Undo', '', () => {
      const h = hist.pop();
      if (!h) return;
      Object.assign(st, JSON.parse(h));
      refresh();
      undoBtn.disabled = !hist.length;
    });
    undoBtn.disabled = true;
    hb.append(undoBtn, button('Re-frame', '', frameIt));
    ctx.hudBottom.appendChild(hb);

    // Pose pane
    const posePane = document.createElement('div');
    const presets = chips(P.POSES, st.poseId, (id) => { snap(); st.poseId = id; st.pose = poseOf(id); refresh(); frameIt(); }, { label: 'Pose presets' });
    const tools = make('<div class="row"></div>');
    tools.append(
      button('Mirror', 'ghost', () => { snap(); st.pose = P.mirror(st.pose); refresh(); }),
      button('Reset', 'ghost', () => { snap(); st.poseId = 'relaxed'; st.pose = poseOf('relaxed'); refresh(); frameIt(); }));
    const fine = make(`<label class="check"><input type="checkbox" id="studio-fine"> Fine controls: wrists, thumbs, shoulders, ankles, hip height</label>`);
    const sl = {};
    const groups = {};
    window.GNM.CONTROLS.forEach((c) => {
      if (!groups[c.group]) groups[c.group] = make(`<details><summary></summary><div></div></details>`);
      groups[c.group].querySelector('summary').textContent = c.group;
      const s = slider({
        id: 'studio-pose-' + c.key, label: c.label, min: c.min, max: c.max, step: 1, value: st.pose[c.key] || 0,
        fmt: c.trans !== undefined ? (v) => (v > 0 ? '+' : '') + Math.round(v) + ' cm' : deg,
        onStart: snap,
        onInput: (v) => { st.pose = Object.assign({}, st.pose, { [c.key]: v }); st.poseId = null; presets.set(null); fig.set({ pose: st.pose }); save(); },
      });
      if (c.adv) s.el.classList.add('adv');
      s.el.hidden = !!c.adv && !st.fine;
      sl[c.key] = s;
      groups[c.group].lastElementChild.appendChild(s.el);
    });
    const fineBox = fine.querySelector('input');
    fineBox.checked = st.fine;
    fineBox.addEventListener('change', () => {
      st.fine = fineBox.checked;
      posePane.querySelectorAll('.adv').forEach((e) => { e.hidden = !st.fine; });
      save();
    });
    function syncPose() {
      presets.set(st.poseId);
      window.GNM.CONTROLS.forEach((c) => sl[c.key].set(st.pose[c.key] || 0));
    }
    posePane.append(section(`Presets <small>(${P.POSES.length})</small>`, presets, tools),
      section(`Joints <small>(${window.GNM.CONTROLS.length} controls over 64 joints)</small>`, fine, ...Object.values(groups)));

    // Body pane
    const body = bodyPane(ctx, st, 'studio', () => { fig.set({ identity: Float32Array.from(st.identity) }); save(); }, false, snap);

    // Camera pane
    const camShot = chips([{ id: 'full', name: 'Full body' }, { id: 'knees', name: 'Knees up' }, { id: 'portrait', name: 'Portrait' }], st.shot,
      (v) => { st.shot = v; shotSeg.set(v); frameIt(); save(); }, { label: 'Framing' });
    const ANG = [{ id: 0, name: 'Front' }, { id: 35, name: '¾ view' }, { id: 90, name: 'Profile' }, { id: -35, name: 'Other ¾' }, { id: 180, name: 'Back' }];
    const HGT = [{ id: 4, name: 'Eye level' }, { id: -14, name: 'Low hero' }, { id: 30, name: 'High' }];
    const camPane = document.createElement('div');
    camPane.append(
      section('Framing', camShot),
      section('Angle', chips(ANG, st.az, (v) => { st.az = +v; frameIt(); save(); }, { label: 'Camera angle' })),
      section('Camera height', chips(HGT, st.el, (v) => { st.el = +v; frameIt(); save(); }, { label: 'Camera height' })),
      section('Image shape', chips(P.ASPECTS.map((a) => ({ id: a.id, name: a.id })), st.aspect, (v) => { st.aspect = v; viewer.setAspect(aspectOf(v)); frameIt(); save(); }, { label: 'Aspect ratio' })),
      note('Drag to orbit, pinch or scroll to zoom, two fingers to pan. Whatever sits inside the white frame is what Nano Banana gets as the pose guide.'));

    // Scene pane
    const f = sceneFields(st, 'studio', save);
    const style = stylePicker(st, save);
    const scenePane = document.createElement('div');
    const surprise = button('Surprise me', 'ghost', () => {
      st.idea = (st.idea + 1) % P.IDEAS.length;
      const i = P.IDEAS[st.idea];
      ['subject', 'outfit', 'setting'].forEach((k) => { st[k] = i[k]; f[k].set(i[k]); });
      st.style = i.style;
      style.set(i.style);
      snap();
      st.poseId = i.pose;
      st.pose = poseOf(i.pose);
      refresh();
      frameIt();
      toast('New brief: ' + P.POSES.find((p) => p.id === i.pose).name.toLowerCase() + ' pose, ' + P.STYLES.find((s) => s.id === i.style).name.toLowerCase());
    });
    const buildPrompt = () => {
      const pp = P.POSES.find((p) => p.id === st.poseId);
      return B.buildPrompt({ subject: st.subject, action: pp ? 'is ' + pp.text : '', outfit: st.outfit, setting: st.setting, style: st.style, refs: ref ? [ref.role] : [] });
    };
    const preview = promptPreview(buildPrompt);
    scenePane.append(
      section('Brief', make('<div class="row"></div>').appendChild(surprise).parentNode, f.subject, f.outfit, f.setting),
      section('Style', style),
      section('Reference photo <small>(optional)</small>', refPicker('studio-ref', ['outfit', 'person', 'style', 'place'], (r) => { ref = r; preview.update(); })),
      preview.el);

    return {
      tabs: [
        { id: 'pose', label: 'Pose', el: posePane },
        { id: 'body', label: 'Body', el: body.el },
        { id: 'camera', label: 'Camera', el: camPane },
        { id: 'scene', label: 'Scene', el: scenePane },
      ],
      go: () => ({ label: 'Generate image', hint: 'One image from the framed view' }),
      async generate(signal) {
        const guide = viewer.capture(1024);
        const prompt = buildPrompt();
        const pp = P.POSES.find((p) => p.id === st.poseId);
        const b = ctx.results.batch('Pose Studio', [{ label: pp ? pp.name : 'Custom pose', guide, prompt, aspect: st.aspect }]);
        await runItem(b.items[0], { prompt, images: [{ dataUrl: guide }].concat(ref ? [ref] : []), aspect: st.aspect }, signal);
      },
    };
  }

  // ---------------------------------------------------------------- Lookbook
  function Lookbook(ctx) {
    const { viewer, model } = ctx;
    const st = store.load('lookbook', {
      count: 4, variety: 1, poseId: 'contra', bodies: [], subject: 'an adult fashion model',
      outfit: 'a tailored camel wool coat over a white t-shirt, straight-leg dark jeans and white leather sneakers',
      setting: 'against a seamless light-grey studio backdrop with soft, even e-commerce lighting', style: 'editorial',
    });
    while (st.bodies.length < 5) st.bodies.push(Array.from(P.sampleBody(st.variety)));
    let garment = null;
    const save = debounce(() => { store.save('lookbook', st); preview.update(); }, 300);
    viewer.showFrame(false);
    viewer.setAspect(3 / 4);
    let figs = [];
    const frameAll = () => viewer.fit(figs, 'full', { full: true, elevation: 6, margin: 1.06 });
    function build() {
      figs.forEach((f) => viewer.removeFigure(f));
      figs = st.bodies.slice(0, st.count).map((id) => viewer.addFigure({ identity: Float32Array.from(id), pose: poseOf(st.poseId) }));
      viewer.lineUp(0.78);
      frameAll();
      renderList();
    }
    const list = make('<ul class="bodies"></ul>');
    function renderList() {
      list.replaceChildren(...st.bodies.slice(0, st.count).map((id, i) => {
        const li = make('<li><span></span></li>');
        li.querySelector('span').innerHTML = `Body ${i + 1} · <b>${stature(model, Float32Array.from(id))} cm</b>`;
        li.appendChild(button('Shuffle', 'ghost', () => {
          st.bodies[i] = Array.from(P.sampleBody(st.variety));
          figs[i].set({ identity: Float32Array.from(st.bodies[i]) });
          renderList();
          save();
        }));
        return li;
      }));
    }
    const shuffleAll = () => {
      st.bodies = st.bodies.map(() => Array.from(P.sampleBody(st.variety)));
      build();
      save();
    };
    const hb = make('<div class="seg"></div>');
    hb.append(button('Shuffle bodies', '', shuffleAll), button('Re-frame', '', () => frameAll()));
    ctx.hudBottom.appendChild(hb);

    const bodiesPane = document.createElement('div');
    const POSE_IDS = ['contra', 'relaxed', 'hips', 'walk', 'crossed', 'hero'];
    bodiesPane.append(
      section('How many bodies', chips([3, 4, 5].map((n) => ({ id: n, name: String(n) })), st.count, (v) => { st.count = +v; build(); save(); }, { label: 'Number of bodies' })),
      section('Pose for everyone', chips(P.POSES.filter((p) => POSE_IDS.includes(p.id)), st.poseId, (v) => { st.poseId = v; figs.forEach((f) => f.set({ pose: poseOf(v) })); frameAll(); save(); }, { label: 'Pose' })),
      section('Bodies',
        slider({ id: 'lookbook-variety', label: 'Variety', min: 0.4, max: 2, step: 0.1, value: st.variety, fmt: (v) => v.toFixed(1) + 'σ', onInput: (v) => { st.variety = v; save(); } }),
        make('<div class="row"></div>').appendChild(button('Shuffle all bodies', 'ghost', shuffleAll)).parentNode,
        list,
        note('Each body is a fresh draw from GNM\'s statistical model of real adult bodies: skeleton proportions and soft-tissue shape vary together. Heights are measured on the mesh.')));

    const f = sceneFields(st, 'lookbook', save, { subject: 'Model', outfit: 'Outfit', setting: 'Setting' });
    const LOOK = 'This image is one of a lookbook series showing the same outfit on different real body types. Render this body shape faithfully: do not slim, lengthen or idealise it, and make the person look like a distinct individual. Show the full body, head to shoes.';
    const promptFor = (refRole) => {
      const pp = P.POSES.find((p) => p.id === st.poseId);
      return B.buildPrompt({ subject: st.subject, action: 'is ' + pp.text, outfit: st.outfit, setting: st.setting, style: st.style, refs: refRole ? [refRole] : [], extra: LOOK });
    };
    const preview = promptPreview(() => promptFor(garment ? 'outfit' : null));
    const outfitPane = document.createElement('div');
    outfitPane.append(f.outfit.el,
      section('Garment photo <small>(optional)</small>', refPicker('lookbook-ref', ['outfit'], (r) => { garment = r; preview.update(); }),
        note('With a photo, every body wears that garment. Without one, body 1 is generated first and the rest copy its outfit.')),
      f.subject.el, f.setting.el, section('Style', stylePicker(st, save, ['editorial', 'photo', 'film', 'watercolor', 'concept'])), preview.el);

    build();
    return {
      tabs: [{ id: 'bodies', label: 'Bodies', el: bodiesPane }, { id: 'outfit', label: 'Outfit', el: outfitPane }],
      go: () => ({ label: `Generate ${st.count} looks`, hint: 'Same outfit, different bodies' }),
      async generate(signal) {
        const guides = viewer.withShot(() => figs.map((fig) => {
          figs.forEach((g) => { g.group.visible = g === fig; });
          fig.group.position.x = 0;
          viewer.fit([fig], 'full', { elevation: 6 });
          return viewer.capture(1024);
        }));
        const items = guides.map((g, i) => ({ label: `Body ${i + 1} · ${stature(model, Float32Array.from(st.bodies[i]))} cm`, guide: g, aspect: '3:4', prompt: promptFor(garment ? 'outfit' : i ? 'outfit' : null) }));
        const b = ctx.results.batch('Lookbook', items);
        const args = (it, lead) => ({ prompt: it.prompt, aspect: '3:4', images: [{ dataUrl: it.guide }].concat(garment ? [garment] : lead ? [lead] : []) });
        if (garment) await B.queue(b.items.map((it) => () => runItem(it, args(it), signal)), 2);
        else await chain(b.items, (it, lead) => {
          if (!lead && it !== b.items[0]) it.prompt = promptFor(null);
          return args(it, lead);
        }, signal, 'outfit');
      },
    };
  }

  // ---------------------------------------------------------------- Turnaround
  const VIEWS = [
    { id: 'front', name: 'Front', yaw: 0, text: 'front view' },
    { id: 'three', name: '¾', yaw: 35, text: 'three-quarter view' },
    { id: 'side', name: 'Side', yaw: 90, text: 'side profile view' },
    { id: 'back', name: 'Back', yaw: 180, text: 'back view' },
  ];
  function Turnaround(ctx) {
    const { viewer } = ctx;
    const st = store.load('turnaround', {
      identity: Array.from(P.sampleBody(0.8)), poseId: 'apose', views: VIEWS.map((v) => v.id),
      subject: 'a cyberpunk courier with a silver buzz cut and a scar over one eyebrow',
      outfit: 'a cropped neon-yellow bomber jacket, black cargo trousers with straps, fingerless gloves and chunky boots',
      setting: 'on a plain light-grey background', style: 'concept',
    });
    let ref = null;
    const save = debounce(() => { store.save('turnaround', st); preview.update(); thumbs(); }, 300);
    const fig = viewer.addFigure({ identity: Float32Array.from(st.identity), pose: poseOf(st.poseId) });
    viewer.setAspect(3 / 4);
    const box = () => viewer.withShot(() => {
      const THREE = window.THREE, b = new THREE.Box3();
      VIEWS.forEach((v) => { fig.group.rotation.y = (v.yaw * Math.PI) / 180; fig.group.updateMatrixWorld(); b.union(fig.box()); });
      return b;
    });
    const frameIt = () => viewer.fit([fig], 'full', { box: box(), elevation: 4 });
    frameIt();
    const viewSeg = chips(VIEWS, 'front', (v) => { fig.group.rotation.y = (VIEWS.find((x) => x.id === v).yaw * Math.PI) / 180; viewer.needsRender = true; }, { seg: true, label: 'Preview view' });
    ctx.hudTop.appendChild(viewSeg.el);
    const hb = make('<div class="seg"></div>');
    hb.append(button('Re-frame', '', frameIt));
    ctx.hudBottom.appendChild(hb);

    const f = sceneFields(st, 'turnaround', save, { subject: 'Character', outfit: 'Outfit', setting: 'Background' });
    const charPane = document.createElement('div');
    const body = bodyPane(ctx, st, 'turnaround', () => { fig.set({ identity: Float32Array.from(st.identity) }); save(); }, true);
    charPane.append(f.subject.el, f.outfit.el,
      section('Style', stylePicker(st, save, ['concept', '3d', 'anime', 'photo', 'comic', 'watercolor'])),
      section('Pose', chips(P.POSES.filter((p) => ['apose', 'tpose', 'relaxed', 'hips', 'hero'].includes(p.id)), st.poseId,
        (v) => { st.poseId = v; fig.set({ pose: poseOf(v) }); frameIt(); save(); }, { label: 'Pose' })),
      section('Body', body.el),
      section('Reference photo <small>(optional)</small>', refPicker('turnaround-ref', ['person', 'style', 'outfit'], (r) => { ref = r; preview.update(); })));

    const viewsPane = document.createElement('div');
    const grid = make('<div class="views"></div>');
    const imgs = {};
    VIEWS.forEach((v) => {
      const l = make(`<label><img alt=""><span><input type="checkbox"> </span></label>`);
      const cb = l.querySelector('input');
      cb.id = 'turnaround-view-' + v.id;
      cb.checked = st.views.includes(v.id);
      cb.addEventListener('change', () => { st.views = VIEWS.filter((x) => $('#turnaround-view-' + x.id).checked).map((x) => x.id); save(); ctx.syncGo(); });
      l.querySelector('span').append(v.name);
      imgs[v.id] = l.querySelector('img');
      imgs[v.id].alt = v.name + ' pose guide';
      grid.appendChild(l);
    });
    viewsPane.append(section('Views to generate', grid),
      note('The first view is generated first. Every other view gets it as a reference, so the face, outfit and colours stay the same while GNM sets the exact angle.'),
      section('Background', f.setting));

    const capture = (size, ids) => viewer.withShot(() => {
      viewer.fit([fig], 'full', { box: box(), elevation: 4 });
      return ids.map((id) => {
        fig.group.rotation.y = (VIEWS.find((x) => x.id === id).yaw * Math.PI) / 180;
        return viewer.capture(size);
      });
    });
    const thumbs = debounce(() => {
      const shots = capture(320, VIEWS.map((v) => v.id));
      VIEWS.forEach((v, i) => { imgs[v.id].src = shots[i]; });
    }, 250);
    const promptFor = (v, lead) => B.buildPrompt({
      subject: st.subject, outfit: st.outfit, setting: st.setting, style: st.style, view: v.text,
      refs: [].concat(lead ? ['is the same character seen from the front: keep the face, hair, body, outfit, colours and accessories identical; only the viewing angle changes'] : [], ref ? [ref.role] : []),
      extra: 'This is one panel of a character turnaround sheet for a ' + v.text + '. Show the full body, head to feet, centred.',
    });
    const preview = promptPreview(() => promptFor(VIEWS[0], false));
    charPane.appendChild(preview.el);
    setTimeout(thumbs, 50);

    return {
      tabs: [{ id: 'character', label: 'Character', el: charPane }, { id: 'views', label: 'Views', el: viewsPane }],
      go: () => ({ label: `Generate ${st.views.length || 0} views`, hint: 'Front first, then the rest follow it', disabled: !st.views.length }),
      async generate(signal) {
        const vs = VIEWS.filter((v) => st.views.includes(v.id));
        const guides = capture(1024, vs.map((v) => v.id));
        const b = ctx.results.batch('Turnaround', vs.map((v, i) => ({ label: v.name === '¾' ? 'Three-quarter' : v.name, view: v, guide: guides[i], aspect: '3:4', prompt: promptFor(v, i > 0) })), { play: true });
        await chain(b.items, (it, lead) => {
          it.prompt = promptFor(it.view, !!lead);
          return { prompt: it.prompt, aspect: '3:4', images: [{ dataUrl: it.guide }].concat(lead ? [lead] : [], ref ? [ref] : []) };
        }, signal);
      },
    };
  }

  // ---------------------------------------------------------------- Storyboard
  function Storyboard(ctx) {
    const { viewer } = ctx;
    const st = store.load('storyboard', {
      actionId: 'wave', caps: {}, identity: Array.from(P.sampleBody(0.8)), az: null, aspect: '1:1',
      subject: 'a young explorer with a red knitted scarf and rosy cheeks',
      outfit: 'a khaki field jacket, cargo trousers and scuffed hiking boots',
      setting: 'at a snowy mountain camp at dusk, tents and warm lanterns behind', style: 'film',
    });
    const save = debounce(() => { store.save('storyboard', st); preview.update(); thumbs(); }, 300);
    const act = () => P.ACTIONS.find((a) => a.id === st.actionId) || P.ACTIONS[0];
    const cap = (i) => (st.caps[st.actionId] && st.caps[st.actionId][i]) || act().frames[i].text;
    const fig = viewer.addFigure({ identity: Float32Array.from(st.identity), pose: act().frames[0].pose });
    viewer.setAspect(aspectOf(st.aspect));
    const az = () => (st.az == null ? act().azimuth : st.az);
    const box = () => viewer.withShot(() => {
      const b = new window.THREE.Box3();
      act().frames.forEach((fr) => { fig.pose = fr.pose; fig.dirty = true; b.union(fig.box()); });
      return b;
    });
    const frameIt = () => viewer.fit([fig], 'full', { box: box(), azimuth: az(), elevation: 6 });
    frameIt();

    // Looping preview of the action through its keyframes.
    let playing = true, hold = 0, t0 = performance.now();
    const SEG = 900;
    viewer.anim = () => {
      const fr = act().frames;
      if (!playing) return false;
      const t = ((performance.now() - t0) / SEG) % fr.length;
      const i = Math.floor(t), u = Math.min(1, (t - i) / 0.7);
      const s = u * u * (3 - 2 * u);
      fig.set({ pose: window.GNM.lerpPose(fr[i].pose, fr[(i + 1) % fr.length].pose, s) });
      return true;
    };
    const holdFrame = (i) => { playing = false; hold = i; fig.set({ pose: act().frames[i].pose }); playBtn.textContent = 'Play'; frameSeg.set(i); };
    const playBtn = button('Pause', '', () => {
      playing = !playing;
      playBtn.textContent = playing ? 'Pause' : 'Play';
      if (playing) { t0 = performance.now() - hold * SEG; frameSeg.set(null); }
    });
    const frameSeg = chips([0, 1, 2, 3].map((i) => ({ id: i, name: String(i + 1) })), null, (i) => holdFrame(+i), { seg: true, label: 'Hold keyframe' });
    const pb = make('<div class="seg"></div>');
    pb.appendChild(playBtn);
    ctx.hudTop.append(pb, frameSeg.el);
    const hb = make('<div class="seg"></div>');
    hb.append(button('Re-frame', '', frameIt));
    ctx.hudBottom.appendChild(hb);

    const actionPane = document.createElement('div');
    const beats = make('<div class="beats"></div>');
    const beatImgs = [];
    function renderBeats() {
      beats.replaceChildren();
      act().frames.forEach((fr, i) => {
        const row = make(`<div class="beat"><img alt=""><input type="text"></div>`);
        const inp = row.querySelector('input');
        inp.id = `storyboard-beat-${i}`;
        inp.value = cap(i);
        inp.setAttribute('aria-label', `Frame ${i + 1} action`);
        inp.addEventListener('input', () => {
          st.caps[st.actionId] = st.caps[st.actionId] || act().frames.map((x) => x.text);
          st.caps[st.actionId][i] = inp.value;
          save();
        });
        inp.addEventListener('focus', () => holdFrame(i));
        beatImgs[i] = row.querySelector('img');
        beatImgs[i].alt = `Frame ${i + 1} pose guide`;
        beats.appendChild(row);
      });
      thumbs();
    }
    const CAMS = [{ id: 'auto', name: 'Best for action' }, { id: 0, name: 'Front' }, { id: 35, name: '¾' }, { id: 90, name: 'Side' }];
    actionPane.append(
      section('Action', chips(P.ACTIONS, st.actionId, (v) => {
        st.actionId = v; playing = true; t0 = performance.now(); playBtn.textContent = 'Pause'; frameSeg.set(null);
        renderBeats(); frameIt(); save();
      }, { label: 'Action' })),
      section('Beats <small>(edit what happens in each frame)</small>', beats),
      section('Camera', chips(CAMS, st.az == null ? 'auto' : st.az, (v) => { st.az = v === 'auto' ? null : +v; frameIt(); save(); }, { label: 'Camera angle' })),
      note('The camera is locked across all frames, framed to fit the whole action, so the character moves through one consistent shot.'));

    const f = sceneFields(st, 'storyboard', save, { subject: 'Character', outfit: 'Wearing', setting: 'Scene' });
    const body = bodyPane(ctx, st, 'storyboard', () => { fig.set({ identity: Float32Array.from(st.identity) }); save(); }, true);
    const promptFor = (i, lead) => B.buildPrompt({
      subject: st.subject, action: cap(i), outfit: st.outfit, setting: st.setting, style: st.style,
      refs: lead ? ['is frame 1 of this storyboard: keep the same character, outfit, setting, lighting, colour palette and camera; only the pose and expression change, following image 1'] : [],
      extra: `This is frame ${i + 1} of ${act().frames.length} in a storyboard sequence.`,
    });
    const preview = promptPreview(() => promptFor(0, false));
    const scenePane = document.createElement('div');
    scenePane.append(f.subject.el, f.outfit.el, f.setting.el,
      section('Style', stylePicker(st, save, ['film', 'comic', 'watercolor', 'anime', '3d', 'photo'])),
      section('Image shape', chips(P.ASPECTS.map((a) => ({ id: a.id, name: a.id })), st.aspect, (v) => { st.aspect = v; viewer.setAspect(aspectOf(v)); frameIt(); save(); }, { label: 'Aspect ratio' })),
      section('Body', body.el), preview.el);

    const capture = (size) => viewer.withShot(() => {
      viewer.fit([fig], 'full', { box: box(), azimuth: az(), elevation: 6 });
      return act().frames.map((fr) => { fig.pose = fr.pose; fig.dirty = true; return viewer.capture(size); });
    });
    const thumbs = debounce(() => { const s = capture(200); s.forEach((u, i) => { if (beatImgs[i]) beatImgs[i].src = u; }); }, 250);
    renderBeats();

    return {
      tabs: [{ id: 'action', label: 'Action', el: actionPane }, { id: 'scene', label: 'Scene', el: scenePane }],
      go: () => ({ label: `Generate ${act().frames.length} frames`, hint: 'Frame 1 first, then the rest follow it' }),
      async generate(signal) {
        const guides = capture(1024);
        const b = ctx.results.batch(act().name, guides.map((g, i) => ({ label: `Frame ${i + 1}`, idx: i, guide: g, aspect: st.aspect, prompt: promptFor(i, i > 0) })), { play: true });
        await chain(b.items, (it, lead) => {
          it.prompt = promptFor(it.idx, !!lead);
          return { prompt: it.prompt, aspect: st.aspect, images: [{ dataUrl: it.guide }].concat(lead ? [lead] : []) };
        }, signal);
      },
      destroy() { viewer.anim = null; },
    };
  }

  // ================================================================ shell
  const DEMOS = [
    {
      id: 'studio', name: 'Pose Studio', make: Studio, tag: 'Any pose, any person',
      desc: `Pick one of ${P.POSES.length} poses or set ${window.GNM.CONTROLS.length} joint controls, shape the body, frame the shot, then say who, wearing what, where. Nano Banana holds the exact pose.`,
      uses: 'Ad and editorial shoots, character art, pose references',
    },
    {
      id: 'lookbook', name: 'Fit Lookbook', make: Lookbook, tag: 'One outfit, every body',
      desc: 'Draw 3 to 5 bodies from GNM\'s statistical model of real human shape and dress them all in the same outfit, from a description or a garment photo.',
      uses: 'Inclusive e-commerce, size ranges, fit previews',
    },
    {
      id: 'turnaround', name: 'Turnaround', make: Turnaround, tag: 'One character, every angle',
      desc: 'Rotate one body to front, three-quarter, side and back. The front is generated first and the other views follow it, giving a consistent character sheet.',
      uses: 'Game and animation concept art, 3D modelling references',
    },
    {
      id: 'storyboard', name: 'Storyboard', make: Storyboard, tag: 'Motion, frame by frame',
      desc: `${P.ACTIONS.length} actions animate the body through four keyframes under a locked camera. Nano Banana renders each beat with the same character and scene, then plays them as a flipbook.`,
      uses: 'Storyboards, comics, animatics, how-to sequences',
    },
  ];
  $('#cards').replaceChildren(...DEMOS.map((d) => {
    const a = make(`<a class="card"><img alt="" loading="lazy" width="640" height="400"><div><h3></h3><p class="tag"></p><p></p><p class="uses"></p></div></a>`);
    a.href = '#' + d.id;
    a.querySelector('img').src = `assets/thumbs/${d.id}.jpg`;
    a.querySelector('img').alt = d.name + ' preview';
    a.querySelector('h3').textContent = d.name;
    a.querySelector('.tag').textContent = d.tag;
    a.querySelector('p:not(.tag):not(.uses)').textContent = d.desc;
    a.querySelector('.uses').textContent = 'Good for: ' + d.uses;
    return a;
  }));

  let current = null, running = null;
  const goBtn = $('#goBtn');
  function syncGo() {
    if (!current || running) return;
    const g = current.demo.go();
    goBtn.textContent = g.label;
    goBtn.disabled = !!g.disabled;
    $('#goHint').textContent = (S.key ? '' : 'Needs your Gemini API key · ') + g.hint;
  }
  goBtn.addEventListener('click', async () => {
    if (running) { running.abort(); return; }
    if (!current) return;
    if (!S.key) { openSettings('Add a Gemini API key to generate images with Nano Banana.'); return; }
    const ac = new AbortController();
    running = ac;
    goBtn.classList.add('stop');
    goBtn.textContent = 'Cancel';
    $('#goHint').textContent = 'Nano Banana is working. Results appear as they arrive.';
    const me = current;
    me.tab('results');
    try { await me.demo.generate(ac.signal); } catch (e) { toast(e.message, 5000); }
    running = null;
    goBtn.classList.remove('stop');
    syncGo();
  });

  function teardown() {
    if (running) { running.abort(); running = null; goBtn.classList.remove('stop'); }
    if (current) {
      if (current.demo.destroy) current.demo.destroy();
      current.viewer.dispose();
      current.results.onChange = () => {};
      current = null;
    }
    $('#hudTop').replaceChildren();
    $('#hudBottom').replaceChildren();
    $('#tabs').replaceChildren();
    $('#panel').replaceChildren();
  }

  async function route() {
    const id = location.hash.slice(1);
    const d = DEMOS.find((x) => x.id === id);
    teardown();
    lb.close();
    $('#home').hidden = !!d;
    $('#demo').hidden = !d;
    $('#back').hidden = !d;
    $('#title').textContent = d ? d.name : 'GNM Body × Nano Banana';
    document.title = d ? d.name + ' · GNM Body × Nano Banana' : 'GNM Body × Nano Banana';
    if (!d) return;
    $('#loading').hidden = false;
    goBtn.disabled = true;
    const model = await modelP;
    if (location.hash.slice(1) !== id) return;
    $('#loading').hidden = true;
    const viewer = new window.GNMViewer($('#vp'), model);
    viewer.insetTop = 50;
    viewer.insetBottom = 0;
    viewer.resize();
    const results = resultsById[id] || (resultsById[id] = new Results());
    const ctx = { model, viewer, results, hudTop: $('#hudTop'), hudBottom: $('#hudBottom'), syncGo };
    const demo = d.make(ctx);
    const panes = demo.tabs.concat([{ id: 'results', label: 'Results', el: document.createElement('div') }]);
    const tabsEl = $('#tabs'), panel = $('#panel');
    const btns = {};
    panes.forEach((p, i) => {
      const b = make(`<button type="button" class="tab" role="tab" aria-selected="false"></button>`);
      b.id = 'tab-' + p.id;
      b.textContent = p.label;
      b.addEventListener('click', () => tab(p.id));
      tabsEl.appendChild(b);
      btns[p.id] = b;
      p.el.classList.add('pane');
      p.el.setAttribute('role', 'tabpanel');
      p.el.hidden = i !== 0;
      panel.appendChild(p.el);
    });
    function tab(tid) {
      panes.forEach((p) => { p.el.hidden = p.id !== tid; btns[p.id].setAttribute('aria-selected', String(p.id === tid)); });
      panel.scrollTop = 0;
      btns[tid].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const resPane = panes[panes.length - 1].el;
    results.onChange = () => {
      renderResults(resPane, results);
      const n = results.count;
      btns.results.innerHTML = 'Results' + (n ? `<span class="n">${n}</span>` : '');
    };
    results.onChange();
    tab(panes[0].id);
    current = { id, demo, viewer, results, tab };
    syncGo();
  }
  $('#panel').addEventListener('click', () => syncGo());
  window.addEventListener('hashchange', route);
  sheet.addEventListener('close', () => syncGo());
  route();
}
