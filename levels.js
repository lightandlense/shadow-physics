// Shadow Physics levels. All positions are fractions of the wall: x of width, y of height.
// walls:  { x, y, w, h }                       (top-left corner + size)
// movers: { x, y, w, h, amp, period, phase }   (y is the centre of travel's top edge; slides up/down by amp)
// goal: { x, y, r } or goals: [...] (hit them all). Moving target: add dx and/or dy (drift, wall fractions) + period (s)
// gates: { x, y, w, h, sw: { x, y, r } }        (door + the switch you cover to open it; stays open 2 s after)
// beams: { emitter: { x, y }, receiver: { x, y }, door: { x, y, w, h }, hold }  (lamp, ring and the door its light keeps shut; hold = s the door stays open after the beam is restored)
// portals: { a: { x, y }, b: { x, y }, r }  (Paintsong portal pair: touch one, come out the other going the same way; hidden until the ball finds one)
(function (root) {
  // a vertical barrier at x with a gap from gapTop to gapBottom
  const barrier = (x, gapTop, gapBottom, w = 0.035) => [
    { x, y: 0, w, h: gapTop },
    { x, y: gapBottom, w, h: 1 - gapBottom },
  ];
  // a block that slides up and down inside that gap, leaving room above or below in turn
  const gapMover = (x, gapTop, gapBottom, period, phase = 0, w = 0.035) => {
    const h = (gapBottom - gapTop) / 2;
    return { x, y: gapTop + h / 2, w, h, amp: h / 2, period, phase };
  };

  const RAW = [
    { name: 'Push', start: { x: 0.2, y: 0.5 }, goal: { x: 0.8, y: 0.5, r: 0.08 }, walls: [], movers: [] },
    { name: 'Around the block', start: { x: 0.15, y: 0.75 }, goal: { x: 0.85, y: 0.25, r: 0.08 },
      walls: [{ x: 0.42, y: 0.3, w: 0.16, h: 0.4 }], movers: [] },
    { name: 'Under the gate', start: { x: 0.15, y: 0.25 }, goal: { x: 0.85, y: 0.25, r: 0.07 },
      walls: [{ x: 0.48, y: 0, w: 0.04, h: 0.68 }], movers: [] },
    { name: 'Zigzag', start: { x: 0.12, y: 0.2 }, goal: { x: 0.88, y: 0.8, r: 0.07 },
      walls: [{ x: 0.32, y: 0, w: 0.04, h: 0.66 }, { x: 0.64, y: 0.34, w: 0.04, h: 0.66 }], movers: [] },
    { name: 'The pocket', start: { x: 0.12, y: 0.5 }, goal: { x: 0.84, y: 0.5, r: 0.065 },
      walls: [
        { x: 0.38, y: 0.15, w: 0.04, h: 0.7 },
        { x: 0.66, y: 0.3, w: 0.34, h: 0.04 },
        { x: 0.66, y: 0.66, w: 0.34, h: 0.04 },
      ], movers: [] },
    { name: 'Elevator', start: { x: 0.18, y: 0.5 }, goal: { x: 0.82, y: 0.5, r: 0.07 },
      walls: barrier(0.48, 0.22, 0.78), movers: [gapMover(0.48, 0.22, 0.78, 3)] },
    { name: 'Two elevators', start: { x: 0.12, y: 0.5 }, goal: { x: 0.88, y: 0.5, r: 0.065 },
      walls: [...barrier(0.33, 0.22, 0.78), ...barrier(0.63, 0.22, 0.78)],
      movers: [gapMover(0.33, 0.22, 0.78, 2.6), gapMover(0.63, 0.22, 0.78, 2.6, Math.PI)] },
    { name: 'Gauntlet', start: { x: 0.08, y: 0.5 }, goal: { x: 0.92, y: 0.5, r: 0.06 },
      walls: [...barrier(0.27, 0.2, 0.8), ...barrier(0.5, 0.2, 0.8), ...barrier(0.73, 0.2, 0.8)],
      movers: [gapMover(0.27, 0.2, 0.8, 2.2), gapMover(0.5, 0.2, 0.8, 3.1, 1), gapMover(0.73, 0.2, 0.8, 1.7, 2)] },

    // ---- Phase 2B: bumpers (r in wall heights), spinners (len/thick in wall heights, speed rad/s),
    //      breakables (crack on each hit, break after crackLimit), light gates ----
    { name: 'Bumper field', start: { x: 0.1, y: 0.5 }, goal: { x: 0.9, y: 0.5, r: 0.07 }, walls: [], movers: [],
      bumpers: [{ x: 0.35, y: 0.3, r: 0.06 }, { x: 0.35, y: 0.7, r: 0.06 }, { x: 0.5, y: 0.5, r: 0.07 },
                { x: 0.65, y: 0.3, r: 0.06 }, { x: 0.65, y: 0.7, r: 0.06 }] },
    { name: 'Windmill', start: { x: 0.12, y: 0.5 }, goal: { x: 0.88, y: 0.5, r: 0.07 }, walls: [], movers: [],
      spinners: [{ x: 0.5, y: 0.5, len: 0.7, speed: 1.2 }] },
    { name: 'Smash', start: { x: 0.15, y: 0.5 }, goal: { x: 0.85, y: 0.5, r: 0.07 }, walls: [], movers: [],
      breakables: [{ x: 0.48, y: 0, w: 0.04, h: 1 }] },
    { name: 'Light door', start: { x: 0.15, y: 0.3 }, goal: { x: 0.85, y: 0.3, r: 0.07 }, walls: [], movers: [],
      gates: [{ x: 0.48, y: 0, w: 0.035, h: 1, sw: { x: 0.3, y: 0.8 } }] },
    { name: 'Pinball', start: { x: 0.08, y: 0.85 }, goal: { x: 0.9, y: 0.15, r: 0.065 }, movers: [],
      walls: [{ x: 0.3, y: 0.45, w: 0.035, h: 0.55 }, { x: 0.62, y: 0, w: 0.035, h: 0.55 }],
      bumpers: [{ x: 0.2, y: 0.3, r: 0.05 }, { x: 0.47, y: 0.65, r: 0.05 }, { x: 0.47, y: 0.25, r: 0.05 }, { x: 0.8, y: 0.6, r: 0.05 }] },
    { name: 'Twin windmills', start: { x: 0.08, y: 0.5 }, goal: { x: 0.92, y: 0.5, r: 0.065 }, walls: [], movers: [],
      spinners: [{ x: 0.35, y: 0.5, len: 0.6, speed: 1.4 }, { x: 0.65, y: 0.5, len: 0.6, speed: -1.4, angle: Math.PI / 2 }] },
    { name: 'The vault', start: { x: 0.12, y: 0.5 }, goal: { x: 0.82, y: 0.5, r: 0.06 }, movers: [],
      walls: [{ x: 0.66, y: 0.25, w: 0.34, h: 0.035 }, { x: 0.66, y: 0.715, w: 0.34, h: 0.035 }],
      breakables: [{ x: 0.66, y: 0.285, w: 0.03, h: 0.215 }],
      gates: [{ x: 0.66, y: 0.5, w: 0.03, h: 0.215, sw: { x: 0.52, y: 0.88 } }],
      bumpers: [{ x: 0.4, y: 0.25, r: 0.05 }, { x: 0.4, y: 0.75, r: 0.05 }] },
    { name: 'Everything', start: { x: 0.07, y: 0.5 }, goal: { x: 0.93, y: 0.5, r: 0.06 },
      walls: barrier(0.25, 0.25, 0.75), movers: [gapMover(0.25, 0.25, 0.75, 2.4)],
      spinners: [{ x: 0.45, y: 0.5, len: 0.45, speed: 1.6 }],
      bumpers: [{ x: 0.45, y: 0.12, r: 0.045 }, { x: 0.45, y: 0.88, r: 0.045 }],
      breakables: [{ x: 0.64, y: 0, w: 0.035, h: 0.5 }],
      gates: [{ x: 0.64, y: 0.5, w: 0.035, h: 0.5, sw: { x: 0.55, y: 0.75 } }] },

    // ---- Phase 2C: targets (several, moving), switch doors, pipes ----
    { name: 'Hold the door', start: { x: 0.15, y: 0.35 }, goal: { x: 0.85, y: 0.35, r: 0.07 }, walls: [], movers: [],
      gates: [{ x: 0.5, y: 0, w: 0.035, h: 1, sw: { x: 0.22, y: 0.82 } }] },
    { name: 'Three targets', start: { x: 0.12, y: 0.5 }, walls: [], movers: [],
      goals: [{ x: 0.5, y: 0.2, r: 0.06 }, { x: 0.82, y: 0.5, r: 0.06 }, { x: 0.5, y: 0.8, r: 0.06 }] },
    { name: 'Moving target', start: { x: 0.15, y: 0.5 }, walls: [], movers: [],
      goals: [{ x: 0.8, y: 0.5, r: 0.065, dy: 0.3, period: 4 }] },
    { name: 'Portal hop', start: { x: 0.12, y: 0.4 }, goal: { x: 0.85, y: 0.42, r: 0.06 }, movers: [],
      walls: [{ x: 0.7, y: 0.3, w: 0.3, h: 0.035 }, { x: 0.7, y: 0.65, w: 0.3, h: 0.035 }, { x: 0.7, y: 0.3, w: 0.03, h: 0.385 }],
      portals: [{ a: { x: 0.32, y: 0.8 }, b: { x: 0.85, y: 0.56 } }] },
    { name: 'Shooting gallery', start: { x: 0.1, y: 0.5 }, walls: [], movers: [],
      goals: [{ x: 0.55, y: 0.25, r: 0.055, dx: 0.12, period: 3.5 }, { x: 0.8, y: 0.5, r: 0.055, dy: 0.25, period: 5 },
              { x: 0.55, y: 0.75, r: 0.055, dx: 0.12, period: 3.5, phase: Math.PI }],
      bumpers: [{ x: 0.35, y: 0.5, r: 0.045 }] },

    // ---- Phase 3: light beams (a lit receiver keeps its door shut; cut the beam with a shadow or the ball) ----
    { name: 'Cut the light', start: { x: 0.12, y: 0.5 }, goal: { x: 0.88, y: 0.5, r: 0.07 }, walls: [], movers: [],
      beams: [{ emitter: { x: 0.3, y: 0.06 }, receiver: { x: 0.3, y: 0.94 }, door: { x: 0.6, y: 0, w: 0.035, h: 1 }, hold: 3 }] },
    { name: 'Two locks', start: { x: 0.08, y: 0.5 }, goal: { x: 0.9, y: 0.5, r: 0.065 }, walls: [], movers: [],
      beams: [{ emitter: { x: 0.2, y: 0.06 }, receiver: { x: 0.36, y: 0.94 }, door: { x: 0.5, y: 0, w: 0.035, h: 1 }, hold: 3 }],
      gates: [{ x: 0.76, y: 0, w: 0.035, h: 1, sw: { x: 0.62, y: 0.8 } }] },
    { name: 'Ball shade', start: { x: 0.05, y: 0.82 }, goal: { x: 0.88, y: 0.5, r: 0.065 }, movers: [],
      walls: [{ x: 0.08, y: 0.34, w: 0.32, h: 0.035 }, { x: 0.08, y: 0.63, w: 0.32, h: 0.035 }],
      beams: [{ emitter: { x: 0.13, y: 0.5 }, receiver: { x: 0.41, y: 0.5 }, door: { x: 0.53, y: 0, w: 0.035, h: 1 }, hold: 2.5 }] },

    // ---- Impossible: built to look unbeatable on camera. Every one is winnable (the reach test proves the path). ----
    { name: 'The needle', start: { x: 0.08, y: 0.5 }, goal: { x: 0.92, y: 0.5, r: 0.035 }, movers: [],
      walls: [{ x: 0.4, y: 0.38, w: 0.6, h: 0.035 }, { x: 0.4, y: 0.585, w: 0.6, h: 0.035 }],
      spinners: [{ x: 0.24, y: 0.3, len: 0.42, speed: 2.4 }, { x: 0.24, y: 0.7, len: 0.42, speed: -2.4 }] },
    { name: 'Rush hour', start: { x: 0.06, y: 0.5 },
      walls: [...barrier(0.22, 0.32, 0.68), ...barrier(0.4, 0.32, 0.68), ...barrier(0.58, 0.32, 0.68), ...barrier(0.76, 0.32, 0.68)],
      movers: [gapMover(0.22, 0.32, 0.68, 1.3), gapMover(0.4, 0.32, 0.68, 1.05, 1.7), gapMover(0.58, 0.32, 0.68, 0.9, 0.6), gapMover(0.76, 0.32, 0.68, 1.15, 2.4)],
      goals: [{ x: 0.9, y: 0.5, r: 0.04, dy: 0.28, period: 1.8 }] },
    { name: 'Clockwork', start: { x: 0.06, y: 0.5 }, walls: [], movers: [],
      spinners: [{ x: 0.3, y: 0.5, len: 0.55, speed: 2.6 }, { x: 0.52, y: 0.5, len: 0.55, speed: -3.1, angle: Math.PI / 2 },
                 { x: 0.74, y: 0.5, len: 0.55, speed: 2.9, angle: Math.PI / 4 }],
      bumpers: [{ x: 0.41, y: 0.12, r: 0.045 }, { x: 0.41, y: 0.88, r: 0.045 }, { x: 0.63, y: 0.12, r: 0.045 }, { x: 0.63, y: 0.88, r: 0.045 }],
      goals: [{ x: 0.92, y: 0.5, r: 0.04, dy: 0.3, period: 2.2 }] },
    { name: 'Impossible', start: { x: 0.05, y: 0.5 },
      walls: barrier(0.18, 0.36, 0.64), movers: [gapMover(0.18, 0.36, 0.64, 1.2)],
      spinners: [{ x: 0.33, y: 0.5, len: 0.4, speed: 2.8 }],
      beams: [{ emitter: { x: 0.46, y: 0.06 }, receiver: { x: 0.46, y: 0.94 }, door: { x: 0.54, y: 0, w: 0.035, h: 1 }, hold: 2 }],
      gates: [{ x: 0.72, y: 0, w: 0.035, h: 1, sw: { x: 0.63, y: 0.86 } }],
      breakables: [{ x: 0.83, y: 0, w: 0.035, h: 1 }],
      goals: [{ x: 0.93, y: 0.5, r: 0.035, dy: 0.3, period: 1.6 }] },
  ];

  // Worlds group the levels by the obstacle they are about (menus: world select + level grid). The list is
  // reordered so each world is a contiguous run, which keeps "unlock the next one" linear.
  const WORLDS = [
    ['Walls', ['Push', 'Around the block', 'Under the gate', 'Zigzag', 'The pocket', 'Smash']],
    ['Moving', ['Elevator', 'Two elevators', 'Gauntlet', 'Three targets', 'Moving target', 'Shooting gallery']],
    ['Bumpers & Spinners', ['Bumper field', 'Windmill', 'Pinball', 'Twin windmills']],
    ['Doors & Switches', ['Light door', 'Hold the door', 'The vault', 'Everything']],
    ['Portals', ['Portal hop']],
    ['Light Beams', ['Cut the light', 'Two locks', 'Ball shade']],
    ['Impossible', ['The needle', 'Rush hour', 'Clockwork', 'Impossible']],
  ];
  const OPEN_WORLDS = ['Impossible']; // playable from the start, no unlocking (challenge levels for filming)
  const LEVELS = WORLDS.flatMap(([world, names]) => names.map(n => {
    const L = RAW.find(q => q.name === n);
    if (!L) throw new Error('world level missing: ' + n);
    return Object.assign(L, { world }, OPEN_WORLDS.includes(world) ? { open: true } : {});
  }));
  if (LEVELS.length !== RAW.length) throw new Error('every level must belong to exactly one world');

  if (typeof module !== 'undefined') module.exports = LEVELS; else root.LEVELS = LEVELS;
})(this);
