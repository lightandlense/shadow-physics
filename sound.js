// Shadow Physics sound, ported from Paintsong's audio.js: one synthesised mallet/bell kit in minor
// pentatonic (Web Audio, no samples). walls = marimba, bumpers = glockenspiel, everything else =
// kalimba, target hit = soft pad chord. Volume follows impact speed. Background music is on by
// default (O key toggles).
(function (root) {
  const SCALE = [0, 3, 5, 7, 10];  // minor pentatonic semitones
  const ROOT = 57;                 // A3
  let ac = null, out = null, vol = 0.7, muted = false;
  const gain = () => { if (out) out.gain.value = muted ? 0 : vol; };
  function setVolume(v) { vol = Math.max(0, Math.min(1, v)); gain(); }
  function setMuted(m) { muted = !!m; gain(); }

  function start() { // call from a user gesture (keydown / click): browsers keep audio locked until then
    if (ac) { if (ac.state !== 'running') ac.resume(); return; }
    ac = new (root.AudioContext || root.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor();
    out = ac.createGain(); gain();
    out.connect(comp); comp.connect(ac.destination);
    ac.resume();
  }
  const freq = (deg, key = 0, oct = 0) => {
    const d = ((deg % 5) + 5) % 5, o = Math.floor(deg / 5) + oct;
    return 440 * Math.pow(2, (ROOT + key + 12 * o + SCALE[d] - 69) / 12);
  };

  // sum of decaying partials: [ratio, gain, decay s]
  function mallet(f, vol, partials, attack = 0.003, type = 'sine') {
    if (!ac) return;
    const t = ac.currentTime;
    for (const [ratio, g, dec] of partials) {
      const o = ac.createOscillator(), e = ac.createGain();
      o.type = type; o.frequency.value = f * ratio;
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(vol * g, t + attack);
      e.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(e); e.connect(out); o.start(t); o.stop(t + dec + 0.05);
    }
  }

  const KIT = {
    wall:   (f, v) => mallet(f, v, [[1, 1, 0.9], [3.98, 0.25, 0.18], [9.9, 0.06, 0.06]]),           // marimba
    bumper: (f, v) => mallet(f * 2, v * 0.6, [[1, 1, 1.6], [2.76, 0.4, 0.7], [5.4, 0.2, 0.35]]),   // glockenspiel
    chime:  (f, v) => mallet(f * 2, v * 0.7, [[1, 1, 0.6], [5.95, 0.12, 0.12]], 0.002, 'triangle'), // kalimba
  };

  // speed 0..~2.2 wall heights/s -> volume
  function hit(kind, note, speed, key = 0) {
    const v = Math.min(1, 0.15 + speed / 2.2) * 0.5;
    (KIT[kind] || KIT.chime)(freq(note, key), v);
  }

  function pad(notes, key, vol, dur) {
    if (!ac) return;
    const t = ac.currentTime, lp = ac.createBiquadFilter(), e = ac.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 1400;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol, t + 0.35);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(e); e.connect(out);
    for (const n of notes) for (const det of [-6, 6]) {
      const o = ac.createOscillator(); o.type = 'sawtooth';
      o.frequency.value = freq(n, key); o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  const click = () => mallet(2400, 0.08, [[1, 1, 0.05], [1.5, 0.5, 0.03]]);  // a button gets covered
  function chime(opening) { // soft two-note chime: rising when a door opens, falling when it closes
    const n = opening ? [2, 4] : [4, 2];
    n.forEach((d, i) => setTimeout(() => mallet(freq(d, 0, 1), 0.07, [[1, 1, 0.7], [2.76, 0.2, 0.2]], 0.01, 'triangle'), i * 110));
  }
  // beam hum: very quiet two-note drone while a light beam is intact
  let hum = null;
  function humOn() {
    if (!ac || hum) return;
    const gn = ac.createGain(); gn.gain.value = 0.011; gn.connect(out);
    hum = [0, 4].map(n => { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = freq(n, 0, -1); o.connect(gn); o.start(); return o; });
    hum.gn = gn;
  }
  function humOff() { if (hum) { hum.forEach(o => o.stop()); hum.gn.disconnect(); hum = null; } }
  function swoop(up, key = 0) { // portal (Paintsong): rising going in, falling coming out
    if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), e = ac.createGain(), f = freq(0, key);
    o.type = 'sine'; o.frequency.setValueAtTime(up ? f : f * 4, t); o.frequency.exponentialRampToValueAtTime(up ? f * 4 : f, t + 0.25);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.12, t + 0.03); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(e); e.connect(out); o.start(t); o.stop(t + 0.35);
  }
  const goal = key => pad([0, 2, 4, 5], key, 0.12, 2.6);         // the "you did it" swell

  // background music: slow pad chords built ONLY from minor-pentatonic notes, so every bounce note
  // harmonises, plus a rare soft pluck. Degrees: 0=root 1=b3 2=4 3=5 4=b7.
  const CHORDS = [[0, 1, 3, 4], [1, 3, 4, 7], [2, 5, 6, 8], [-2, 0, 1, 3]];
  const CHORD_S = 8;                  // seconds per chord
  const ARP_PER_CHORD = 6;            // pluck slots per chord; more = busier music
  let music = null;
  const isMusicOn = () => !!music;
  function musicOn(key) {
    if (!ac || music) return;
    const bus = ac.createGain(), lp = ac.createBiquadFilter();
    bus.gain.value = 0.9; lp.type = 'lowpass'; lp.frequency.value = 900;
    lp.connect(bus); bus.connect(out);
    music = { bus, i: 0, key, timers: [] };
    const chord = () => {
      if (!music) return;
      const t = ac.currentTime, notes = CHORDS[music.i++ % CHORDS.length];
      for (const n of notes) for (const [type, det] of [['sine', -4], ['triangle', 5]]) {
        const o = ac.createOscillator(), e = ac.createGain();
        o.type = type; o.frequency.value = freq(n, key, -1); o.detune.value = det;
        e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.022, t + 2.5);
        e.gain.setValueAtTime(0.022, t + CHORD_S - 1); e.gain.linearRampToValueAtTime(0, t + CHORD_S + 1.5);
        o.connect(e); e.connect(lp); o.start(t); o.stop(t + CHORD_S + 1.6);
      }
      // soft bass on the chord root, half way it moves to the fifth
      [0, CHORD_S / 2].forEach((at, j) => music.timers.push(setTimeout(() => music && mallet(freq(notes[0] + j * 3, key, -2), 0.09, [[1, 1, 3.2], [2, 0.15, 1]], 0.04), at * 1000)));
      // lazy arpeggio: a pluck most beats, walking the chord (same as Paintsong, Russell 2026-10-06)
      for (let b = 0; b < ARP_PER_CHORD; b++) if (Math.random() < 0.75)
        music.timers.push(setTimeout(() => music && mallet(freq(notes[(b + (Math.random() < 0.3)) % 4], key, 1), 0.045, [[1, 1, 1.4]], 0.01, 'triangle'), (b * CHORD_S / ARP_PER_CHORD + Math.random() * 0.15) * 1000));
      music.timers.push(setTimeout(chord, CHORD_S * 1000));
    };
    chord();
  }
  function musicOff() { // fade out over a second so it doesn't click
    if (!music) return;
    const m = music; music = null; m.timers.forEach(clearTimeout);
    m.bus.gain.setTargetAtTime(0, ac.currentTime, 0.3); setTimeout(() => m.bus.disconnect(), 1500);
  }

  const api = { setVolume, setMuted, start, hit, goal, swoop, click, chime, humOn, humOff, musicOn, musicOff, isMusicOn };
  if (typeof module !== 'undefined') module.exports = api; else root.Sound = api;
})(this);
