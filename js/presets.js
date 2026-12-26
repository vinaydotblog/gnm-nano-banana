/**
 * Presets shared by the demos: poses, storyboard actions, body controls,
 * art styles and sample briefs.
 */
(function (root) {
  'use strict';

  const relaxed = { l_arm_lift: -38, r_arm_lift: -38, l_arm_fwd: 4, r_arm_fwd: 4, l_elbow: 14, r_elbow: 14, l_grip: 20, r_grip: 20, l_forearm_tw: 20, r_forearm_tw: 20 };
  const handOnHip = (s) => ({ [s + '_arm_lift']: -2, [s + '_arm_fwd']: -20, [s + '_elbow']: 95, [s + '_arm_tw']: -90, [s + '_grip']: 20 });
  const cheer = { l_arm_lift: 125, r_arm_lift: 125, l_arm_fwd: 15, r_arm_fwd: 15, l_elbow: 20, r_elbow: 20, l_grip: 85, r_grip: 85, head_pitch: -18, spine_pitch: -8, l_hip_side: 8, r_hip_side: 8 };
  const walk = { spine_yaw: -10, head_yaw: 8, l_arm_lift: -34, l_arm_fwd: 22, l_elbow: 30, r_arm_lift: -34, r_arm_fwd: -20, r_elbow: 18, l_hip: -18, l_knee: 24, r_hip: 28, r_knee: 34, l_grip: 24, r_grip: 24 };
  const pass = { spine_yaw: -2, l_arm_lift: -36, r_arm_lift: -36, l_arm_fwd: 6, r_arm_fwd: 2, l_elbow: 22, r_elbow: 22, l_grip: 24, r_grip: 24, l_hip: -4, l_knee: 8, r_hip: 22, r_knee: 62, drop: -1 };
  const sit = { drop: -45, l_hip: 88, r_hip: 88, l_knee: 88, r_knee: 88, l_arm_lift: -32, r_arm_lift: -32, l_arm_fwd: 38, r_arm_fwd: 38, l_elbow: 22, r_elbow: 22, spine_pitch: 10, l_hip_side: 6, r_hip_side: 6, l_grip: 25, r_grip: 25 };
  const jump = { drop: 30, l_hip: 55, l_knee: 95, r_hip: 25, r_knee: 70, l_arm_lift: 130, r_arm_lift: 110, l_elbow: 15, r_elbow: 30, spine_pitch: -10, head_pitch: -14, l_grip: 60, r_grip: 60 };

  const POSES = [
    { id: 'relaxed', name: 'Relaxed', pose: relaxed, text: 'standing relaxed with arms at the sides' },
    { id: 'apose', name: 'A-pose', pose: {}, text: 'standing in a neutral A-pose' },
    { id: 'tpose', name: 'T-pose', pose: { l_arm_lift: 46, r_arm_lift: 46 }, text: 'standing in a T-pose with arms straight out' },
    { id: 'wave', name: 'Wave', pose: Object.assign({}, relaxed, { l_arm_lift: 70, l_elbow: 100, l_arm_tw: 80, l_grip: 0, l_forearm_tw: 0, head_yaw: -8, head_roll: 4, spine_roll: -3 }), text: 'waving hello with one hand raised' },
    { id: 'walk', name: 'Walk', pose: walk, text: 'walking mid-stride' },
    { id: 'run', name: 'Run', pose: { lean: 8, spine_pitch: 8, spine_yaw: -10, l_hip: 65, l_knee: 95, r_hip: -28, r_knee: 55, l_arm_fwd: -45, l_elbow: 95, l_arm_lift: -30, r_arm_fwd: 55, r_elbow: 95, r_arm_lift: -30, l_grip: 50, r_grip: 50, drop: -3, head_pitch: -6 }, text: 'sprinting, captured mid-stride' },
    { id: 'jump', name: 'Jump', pose: jump, text: 'jumping in mid-air with arms raised' },
    { id: 'sit', name: 'Sit', pose: sit, text: 'sitting on a seat' },
    { id: 'hips', name: 'Hands on hips', pose: Object.assign({ l_hip_side: 5, r_hip_side: 5 }, handOnHip('l'), handOnHip('r')), text: 'standing confidently with hands on hips' },
    { id: 'crossed', name: 'Arms crossed', pose: { l_arm_lift: -35, l_arm_fwd: 30, l_elbow: 110, l_arm_tw: -90, r_arm_lift: -35, r_arm_fwd: 34, r_elbow: 108, r_arm_tw: -90, head_roll: 4, r_knee: 8 }, text: 'standing with arms crossed' },
    { id: 'shrug', name: 'Shrug', pose: { l_arm_lift: -10, l_arm_fwd: -10, l_elbow: 100, l_arm_tw: 60, r_arm_lift: -10, r_arm_fwd: -10, r_elbow: 100, r_arm_tw: 60, l_shrug: 15, r_shrug: 15, head_roll: 8 }, text: 'shrugging with palms up' },
    { id: 'cheer', name: 'Cheer', pose: cheer, text: 'cheering with both fists in the air' },
    { id: 'hero', name: 'Hero', pose: Object.assign({ l_hip_side: 14, r_hip_side: 14, head_pitch: -10, spine_pitch: -6 }, handOnHip('l'), handOnHip('r'), { l_grip: 75, r_grip: 75 }), text: 'in a heroic power stance, chin up' },
    { id: 'contra', name: 'Model stance', pose: Object.assign({ tilt: -3, spine_roll: 5, head_roll: -6, head_yaw: -12, r_knee: 18, r_hip: 6, l_hip_side: 4, r_arm_lift: -36, r_elbow: 15, r_grip: 20, r_forearm_tw: 20, spine_yaw: 8 }, handOnHip('l')), text: 'in a relaxed fashion-model stance, one hand on the hip' },
    { id: 'phone', name: 'Phone call', pose: { r_arm_lift: -30, r_arm_fwd: 35, r_elbow: 115, r_forearm_tw: -60, r_grip: 40, l_arm_lift: -36, l_elbow: 12, l_grip: 20, head_pitch: 4, head_roll: -4, l_knee: 12, l_hip: 4 }, text: 'talking on a phone held to the ear' },
  ];

  // Left/right mirror of a pose map.
  const FLIP = ['turn', 'tilt', 'spine_yaw', 'spine_roll', 'head_yaw', 'head_roll'];
  function mirror(p) {
    const o = {};
    for (const [k, v] of Object.entries(p)) {
      const m = k.startsWith('l_') ? 'r_' + k.slice(2) : k.startsWith('r_') ? 'l_' + k.slice(2) : k;
      o[m] = FLIP.includes(k) ? -v : v;
    }
    return o;
  }

  const fistPump = { l_arm_lift: -20, r_arm_lift: -20, l_arm_fwd: 30, r_arm_fwd: 30, l_elbow: 120, r_elbow: 120, l_grip: 85, r_grip: 85, spine_pitch: 10, l_knee: 15, r_knee: 15, drop: -4 };
  const ACTIONS = [
    {
      id: 'wave', name: 'Wave hello', azimuth: 15,
      frames: [
        { pose: relaxed, text: 'notices someone and smiles' },
        { pose: Object.assign({}, relaxed, { l_arm_lift: 40, l_elbow: 70, l_arm_tw: 50, l_grip: 10, head_yaw: -6 }), text: 'starts to raise a hand' },
        { pose: Object.assign({}, relaxed, { l_arm_lift: 70, l_elbow: 85, l_arm_tw: 80, l_grip: 0, head_yaw: -8, head_roll: 4, spine_roll: -3 }), text: 'waves, hand high' },
        { pose: Object.assign({}, relaxed, { l_arm_lift: 70, l_elbow: 120, l_arm_tw: 80, l_grip: 0, head_yaw: -8, head_roll: 7, spine_roll: -3 }), text: 'waves back the other way, beaming' },
      ],
    },
    {
      id: 'walk', name: 'Walk', azimuth: 70,
      frames: [
        { pose: walk, text: 'steps forward with the right foot' },
        { pose: mirror(pass), text: 'passes through, left leg swinging' },
        { pose: mirror(walk), text: 'steps forward with the left foot' },
        { pose: pass, text: 'passes through, right leg swinging' },
      ],
    },
    {
      id: 'jump', name: 'Jump', azimuth: 40,
      frames: [
        { pose: { drop: -22, l_hip: 55, r_hip: 55, l_knee: 85, r_knee: 85, spine_pitch: 28, l_arm_lift: -30, r_arm_lift: -30, l_arm_fwd: -45, r_arm_fwd: -45, l_elbow: 15, r_elbow: 15, head_pitch: -10 }, text: 'crouches, gathering energy' },
        { pose: { drop: 8, l_hip: -5, r_hip: -5, l_knee: 5, r_knee: 5, l_ankle: -35, r_ankle: -35, l_arm_lift: 60, r_arm_lift: 60, l_arm_fwd: 80, r_arm_fwd: 80, spine_pitch: -5, head_pitch: -12 }, text: 'springs up off the ground' },
        { pose: jump, text: 'at the top of the jump, arms high' },
        { pose: { drop: -14, l_hip: 40, r_hip: 40, l_knee: 60, r_knee: 60, spine_pitch: 18, l_arm_lift: 20, r_arm_lift: 20, l_arm_fwd: 40, r_arm_fwd: 40, l_elbow: 30, r_elbow: 30 }, text: 'lands softly, knees bent' },
      ],
    },
    {
      id: 'sit', name: 'Sit down', azimuth: 50,
      frames: [
        { pose: relaxed, text: 'stands in front of a seat' },
        { pose: { drop: -12, l_hip: 40, r_hip: 40, l_knee: 45, r_knee: 45, spine_pitch: 28, l_arm_fwd: 40, r_arm_fwd: 40, l_arm_lift: -25, r_arm_lift: -25, l_elbow: 20, r_elbow: 20 }, text: 'starts to sit, leaning forward' },
        { pose: { drop: -32, l_hip: 75, r_hip: 75, l_knee: 78, r_knee: 78, spine_pitch: 30, l_arm_fwd: 45, r_arm_fwd: 45, l_arm_lift: -25, r_arm_lift: -25, l_elbow: 25, r_elbow: 25 }, text: 'lowers down onto the seat' },
        { pose: sit, text: 'sits comfortably' },
      ],
    },
    {
      id: 'celebrate', name: 'Celebrate', azimuth: 15,
      frames: [
        { pose: relaxed, text: 'waits for the result' },
        { pose: fistPump, text: 'pumps both fists, thrilled' },
        { pose: cheer, text: 'throws both arms up' },
        { pose: Object.assign({}, cheer, { drop: 22, l_hip: 30, l_knee: 60, r_hip: 15, r_knee: 40 }), text: 'jumps for joy' },
      ],
    },
  ];

  // Body controls: friendly names over GNM identity components (interactive
  // subset: 0-7 skeletal PCA, 8-15 bone-length groups, 16-23 body shape,
  // 24-33 face, 34-41 hands).
  const BODY = [
    { id: 'height', name: 'Height', idx: [0] },
    { id: 'weight', name: 'Weight', idx: [16] },
    { id: 'curves', name: 'Curves', idx: [17] },
    { id: 'shoulders', name: 'Shoulder width', idx: [10] },
    { id: 'hipw', name: 'Hip width', idx: [13] },
    { id: 'legs', name: 'Leg length', idx: [14, 15] },
    { id: 'arms', name: 'Arm length', idx: [11, 12] },
    { id: 'torso', name: 'Torso length', idx: [8] },
    { id: 'neck', name: 'Neck length', idx: [9] },
  ];
  for (let i = 1; i < 8; i++) BODY.push({ id: 'skel' + i, name: 'Skeleton mode ' + (i + 1), idx: [i], adv: true });
  for (let i = 2; i < 8; i++) BODY.push({ id: 'body' + i, name: 'Shape mode ' + (i + 1), idx: [16 + i], adv: true });

  function gauss() {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  // Draws a body from GNM's statistical shape space (standard normal latents).
  function sampleBody(variety) {
    const s = variety || 1, id = new Float32Array(42);
    const clamp = (x) => Math.max(-2.6, Math.min(2.6, x));
    for (let i = 0; i < 8; i++) id[i] = clamp(gauss() * s);
    for (let i = 16; i < 24; i++) id[i] = clamp(gauss() * s);
    for (let i = 24; i < 34; i++) id[i] = clamp(gauss() * 0.8);
    for (let i = 34; i < 42; i++) id[i] = clamp(gauss() * 0.6);
    return id;
  }

  const STYLES = [
    { id: 'photo', name: 'Photo', phrase: 'photorealistic photograph', detail: 'Natural skin texture and realistic fabric, shot on a full-frame camera with a 50mm lens.' },
    { id: 'editorial', name: 'Editorial', phrase: 'high-fashion editorial photograph', detail: 'Studio lighting, crisp detail, magazine quality.' },
    { id: 'film', name: 'Film still', phrase: 'cinematic film still', detail: 'Dramatic lighting, anamorphic lens look, subtle grain, colour graded.' },
    { id: 'anime', name: 'Anime', phrase: 'anime illustration', detail: 'Clean line art, cel shading, vibrant colour.' },
    { id: '3d', name: '3D animated', phrase: 'stylized 3D animated feature-film render', detail: 'Soft global illumination and appealing stylized materials, keeping the body proportions from the guide.' },
    { id: 'concept', name: 'Concept art', phrase: 'character concept art painting', detail: 'Digital painting with clean, readable shapes.' },
    { id: 'watercolor', name: 'Watercolor', phrase: 'watercolor illustration', detail: 'Loose washes, visible paper texture, soft edges.' },
    { id: 'comic', name: 'Comic', phrase: 'comic book panel', detail: 'Bold ink outlines, halftone shading, punchy colour.' },
  ];

  const IDEAS = [
    { subject: 'a street dancer in their twenties with a long dark braid', outfit: 'a loose burnt-orange jumpsuit and white high-top sneakers', setting: 'on a sunlit city rooftop at golden hour', style: 'photo', pose: 'cheer' },
    { subject: 'an astronaut', outfit: 'a scuffed white EVA spacesuit with the visor up', setting: 'on a red Martian ridge with a dust storm on the horizon', style: 'film', pose: 'hero' },
    { subject: 'a head chef', outfit: 'crisp white chef whites and a black apron', setting: 'in a busy restaurant kitchen with copper pans', style: 'editorial', pose: 'crossed' },
    { subject: 'a knight', outfit: 'battered steel plate armour and a deep green cloak', setting: 'in a misty pine forest at dawn', style: 'concept', pose: 'hero' },
    { subject: 'a friendly robot barista', outfit: 'a teal enamel shell with a striped apron', setting: 'behind the counter of a cosy café', style: '3d', pose: 'wave' },
    { subject: 'a marathon runner', outfit: 'a neon running vest, black shorts and race bib 214', setting: 'on a coastal road at sunrise, crowds behind barriers', style: 'photo', pose: 'run' },
    { subject: 'a jazz singer', outfit: 'a sequinned midnight-blue gown', setting: 'on a small smoky club stage under a spotlight', style: 'film', pose: 'contra' },
    { subject: 'a skateboarder', outfit: 'an oversized graphic hoodie, cargo shorts and a beanie', setting: 'at a concrete skate park at dusk', style: 'anime', pose: 'jump' },
  ];

  const ASPECTS = [
    { id: '3:4', v: 3 / 4 }, { id: '9:16', v: 9 / 16 }, { id: '4:5', v: 4 / 5 }, { id: '1:1', v: 1 }, { id: '16:9', v: 16 / 9 },
  ];

  root.Presets = { POSES, ACTIONS, BODY, STYLES, IDEAS, ASPECTS, mirror, sampleBody };
})(window);
