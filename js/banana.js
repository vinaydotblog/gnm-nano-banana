/**
 * Nano Banana client: calls the Gemini API generateContent endpoint straight
 * from the browser with the viewer's own API key (kept in localStorage on
 * this device only), plus the prompt builder shared by the demos.
 */
(function (root) {
  'use strict';

  const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const DEFAULT_MODEL = 'gemini-nano-banana-3';
  const store = {
    get(k, d) { try { const v = localStorage.getItem('gnb.' + k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('gnb.' + k, v); } catch (e) { /* private mode */ } },
  };

  const settings = {
    get key() { return store.get('key', ''); },
    set key(v) { store.set('key', v.trim()); },
    get model() { return store.get('model', DEFAULT_MODEL) || DEFAULT_MODEL; },
    set model(v) { store.set('model', v.trim() || DEFAULT_MODEL); },
    get size() { return store.get('size', ''); },
    set size(v) { store.set('size', v); },
    DEFAULT_MODEL,
  };

  const splitDataUrl = (u) => {
    const m = /^data:([^;]+);base64,(.*)$/.exec(u);
    return { mimeType: m[1], data: m[2] };
  };

  class BananaError extends Error {
    constructor(msg, kind) { super(msg); this.kind = kind; }
  }

  async function call(body, signal) {
    const res = await fetch(API + encodeURIComponent(settings.model) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.key },
      body: JSON.stringify(body),
      signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (json.error && json.error.message) || res.statusText || 'Request failed';
      const kind = res.status === 400 && /api key/i.test(msg) ? 'key'
        : res.status === 401 || res.status === 403 ? 'key'
          : res.status === 404 ? 'model' : res.status === 429 ? 'rate' : 'api';
      throw new BananaError(msg, kind);
    }
    return json;
  }

  /**
   * images: [{ dataUrl }] in order (image 1 = pose guide).
   * Returns { image: dataUrl, text }.
   */
  async function generate({ prompt, images, aspect, signal }) {
    if (!settings.key) throw new BananaError('Add your Gemini API key first.', 'key');
    const parts = [{ text: prompt }];
    for (const im of images || []) parts.push({ inlineData: splitDataUrl(im.dataUrl) });
    const config = { responseModalities: ['TEXT', 'IMAGE'] };
    const imageConfig = {};
    if (aspect) imageConfig.aspectRatio = aspect;
    if (settings.size) imageConfig.imageSize = settings.size;
    if (Object.keys(imageConfig).length) config.imageConfig = imageConfig;
    const body = { contents: [{ role: 'user', parts }], generationConfig: config };
    let json;
    try {
      json = await call(body, signal);
    } catch (e) {
      // Older or newer models may not accept every image option: retry plain.
      if (e.kind === 'api' && config.imageConfig && /imageConfig|aspect|image_size|imageSize/i.test(e.message)) {
        delete config.imageConfig;
        json = await call(body, signal);
      } else throw e;
    }
    if (json.promptFeedback && json.promptFeedback.blockReason) {
      throw new BananaError('The request was blocked (' + json.promptFeedback.blockReason + '). Try a different prompt or reference.', 'blocked');
    }
    const cand = (json.candidates || [])[0];
    const out = ((cand && cand.content && cand.content.parts) || []);
    const img = out.find((p) => (p.inlineData || p.inline_data) && !p.thought);
    const text = out.filter((p) => p.text && !p.thought).map((p) => p.text).join('\n').trim();
    if (!img) {
      const reason = cand && cand.finishReason && cand.finishReason !== 'STOP' ? cand.finishReason : '';
      if (/SAFETY|PROHIBITED|BLOCK/i.test(reason)) throw new BananaError(`Nano Banana declined this image (${reason}). Try rewording the brief or changing the reference.`, 'blocked');
      throw new BananaError((text || 'No image came back') + (reason ? ' (' + reason + ')' : ''), 'empty');
    }
    const d = img.inlineData || img.inline_data;
    return { image: 'data:' + (d.mimeType || d.mime_type || 'image/png') + ';base64,' + d.data, text };
  }

  // Runs async tasks with a concurrency limit, reporting each as it settles.
  async function queue(tasks, limit) {
    const results = new Array(tasks.length);
    let next = 0;
    const worker = async () => {
      while (next < tasks.length) {
        const i = next++;
        try { results[i] = { ok: true, value: await tasks[i]() }; } catch (e) { results[i] = { ok: false, error: e }; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
    return results;
  }

  const GUIDE = 'Image 1 is a pose guide: a plain 3D render of a grey clay mannequin made with a parametric human body model. Match it exactly: the same pose (every limb, hand, head angle and weight shift), the same body proportions and build, and the same camera angle, distance and framing. Replace the mannequin with the subject described above, fully rendered in the requested style; never show a mannequin, grey clay or a 3D-model look.';

  const ROLES = {
    outfit: 'shows an outfit: dress the person in exactly these clothes, ignoring whoever is wearing them',
    person: 'shows the person to depict: keep their face, hair and skin tone, but use the pose and body from image 1',
    style: 'is an art-style reference: match its medium, palette and rendering, not its content',
    place: 'shows the setting: place the scene there, matching its light',
  };

  function buildPrompt(o) {
    const style = (root.Presets.STYLES.find((s) => s.id === o.style) || root.Presets.STYLES[0]);
    let p = `Create a ${style.phrase} of ${o.subject || 'a person'}`;
    if (o.action) p += ` who ${o.action}`;
    if (o.outfit) p += `, wearing ${o.outfit}`;
    if (o.setting) p += `, ${o.setting}`;
    p += '.\n\n' + GUIDE + (o.view ? ` The guide shows the ${o.view}; keep that view.` : '');
    (o.refs || []).forEach((r, i) => { p += `\n\nImage ${i + 2} ${ROLES[r] || r}.`; });
    if (o.extra) p += '\n\n' + o.extra;
    p += '\n\n' + style.detail;
    return p;
  }

  root.Banana = { settings, generate, queue, buildPrompt, BananaError };
})(window);
