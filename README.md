# GNM Body × Nano Banana

Four mobile-first web demos that pose and shape a **GNM Body** 3D human model
in the browser, then send the framed render to **Nano Banana**
(`gemini-nano-banana-3`) as a pose guide. The image that comes back keeps the
exact pose, body proportions and camera.

| Demo | What GNM controls | What Nano Banana makes |
| --- | --- | --- |
| **Pose Studio** | 15 pose presets, 38 joint controls, body shape, camera angle/height/framing, aspect ratio | One image of any person, outfit, style and scene in that exact pose. Optional reference photo (outfit, person, art style or setting). |
| **Fit Lookbook** | 3–5 bodies drawn from GNM's statistical shape model, with measured heights | The same outfit on every body. Body 1 is generated first and the others copy its outfit, or every body wears an uploaded garment photo. |
| **Turnaround** | One body rotated to front, ¾, side and back under a fixed camera | A consistent character sheet. The front view is generated first and the other views use it as a reference. |
| **Storyboard** | 5 actions animated through 4 keyframes under one locked camera | 4 frames with the same character and scene, playable as a flipbook. Each beat's caption can be edited. |

## Run it

It is a static site with no build step and no server code. It must be served
over HTTP, since the model is loaded with `fetch`:

```bash
cd gnm-nano-banana
python3 -m http.server 8000      # or: npx serve .
# open http://localhost:8000
```

**On a phone:** put the folder on any HTTPS static host and open the URL.
With GitHub Pages: push this folder to a repository, then in **Settings →
Pages** choose **Deploy from a branch**, branch `main`, folder `/ (root)`. The
site appears at `https://<user>.github.io/<repo>/` a minute or two later
(`.nojekyll` makes Pages serve the files as they are). Firebase Hosting,
Netlify and Cloudflare Pages work the same way. To reach a laptop on the same
Wi-Fi instead, use `python3 -m http.server 8000 --bind 0.0.0.0` and browse to
the laptop's LAN IP (Save then downloads instead of opening the share sheet,
which needs HTTPS).

Tap **Add API key** and paste a Gemini API key (from
[Google AI Studio](https://aistudio.google.com/apikey)). The key:

- stays in that browser's `localStorage`
- is sent only to `generativelanguage.googleapis.com`
- never appears in the code

The model ID defaults to `gemini-nano-banana-3`, and you can change it and the
output resolution in the same dialog.

## How it works

1. `js/gnm.js` loads `assets/gnm_body.pack` (5.5 MB, unzipped in the browser
   into the 9 MB `assets/gnm_body.bin`, which it fetches directly only if
   unzipping isn't available) and
   runs GNM Body's forward pass in plain JavaScript. The steps are identity and
   expression blendshapes, bone-aligned rotations, forward kinematics over 64
   joints, the 88-joint swing-twist rig, and sparse linear blend skinning. This
   is the same maths as the official GNM website widget.
2. `js/viewer.js` draws the body or bodies with three.js, with touch orbit and
   pinch zoom. The white frame shows the output aspect ratio.
3. On **Generate**, the framed region is re-rendered as a neutral grey clay
   mannequin (the *pose guide*). `js/banana.js` sends that guide plus a prompt
   to `models/{model}:generateContent` with `responseModalities: [TEXT, IMAGE]`
   and `imageConfig.aspectRatio`. Multi-image demos chain image 1 into the
   later requests as a consistency reference.
4. Results appear next to their guide. In the viewer, drag the **Guide ↔
   Result** wipe to check that the pose holds. **Save** uses the phone's share
   sheet where available and a download otherwise.

```
index.html          app shell (home, demo screen, settings, viewer)
css/app.css         mobile-first styles (light and dark)
js/gnm.js           GNM Body loader + forward pass + pose controls
js/viewer.js        three.js stage, framing, clay guide capture
js/presets.js       poses, storyboard actions, body sliders, styles, sample briefs
js/banana.js        Gemini API client + prompt builder
js/app.js           the four demos and shared UI
assets/             GNM Body data (binary), home images, GNM licence
tools/convert.mjs   rebuilds assets/gnm_body.* from GNM's published web data
vendor/             three.js r134 + OrbitControls (MIT)
```

### Where the body data comes from

`assets/gnm_body.bin` is converted from `body/assets/model/gnm_body_data.js` in
the `gnm-website-media.tar.gz` asset of the `website-assets` release of
[google/gnm](https://github.com/google/gnm). That is the interactive subset
used on the official GNM Body page:

- the full 37,105-vertex mesh and rig
- 42 identity components: 8 skeletal PCA, 8 bone-length groups, 8 body-shape,
  10 face and 8 hand modes
- 16 expression components

To rebuild it:

```bash
curl -LO https://github.com/google/gnm/releases/download/website-assets/gnm-website-media.tar.gz
tar -xzf gnm-website-media.tar.gz body/assets/model/gnm_body_data.js
node tools/convert.mjs body/assets/model/gnm_body_data.js assets/
```

The friendly body slider names (height, weight, curves) were assigned by
rendering each component at ±2.5σ. The rest are listed as "Skeleton mode" and
"Shape mode".

## Notes and limits

- GNM Body is a *preview* release with no pose correctives. Extreme bends can
  lose volume at the joints, but the clay guide is still a clear pose signal.
- The model is bare geometry with no hair or clothes. Clothing and hair come
  entirely from the prompt or reference photo.
- Consistency across frames and views comes from passing image 1 as a
  reference. It is strong but not perfect, so regenerate any frame that
  drifts with **Retry**.
- Each image is a separate Gemini API call billed to your key.

## Credits

- GNM Body: Copyright 2026 Google LLC, Apache License 2.0
  (`assets/GNM_LICENSE`). The forward pass in `js/gnm.js` is adapted from the
  GNM website widget.
- three.js: MIT (`vendor/THREE_LICENSE`).
- Image generation: Nano Banana via the Gemini API.
