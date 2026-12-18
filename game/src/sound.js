// 借火渡口 · sound.js — every sound is made here with WebAudio: no audio file, no network.
// Short sounds for cards, lanterns and results, and a quiet pentatonic plucking over the river.
(function (root) {
  'use strict';

  const STORAGE_KEY = 'jiehuo-muted';
  let ctx = null;
  let master = null;
  let muted = false;
  let ambientTimer = null;
  let ambientGain = null;

  /** The browser's saved mute choice, read once at start. */
  function loadMuted() {
    try { muted = localStorage.getItem(STORAGE_KEY) === '1'; } catch (err) { muted = false; }
  }

  function isMuted() { return muted; }

  function setMuted(on) {
    muted = on;
    if (master && ctx) master.gain.setTargetAtTime(on ? 0 : 1, ctx.currentTime, 0.02);
    try { localStorage.setItem(STORAGE_KEY, on ? '1' : '0'); } catch (err) { /* no storage on this page: fine */ }
  }

  /** The one AudioContext, made on the player's first gesture. */
  function context() {
    if (!ctx) {
      const make = window.AudioContext || window.webkitAudioContext;
      if (!make) return null;
      ctx = new make();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  /** One note: an oscillator with a quick attack and a long fade. */
  function tone(freq, when, dur, options) {
    const o = options || {};
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, when);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, when + dur);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(o.volume || 0.2, when + (o.attack || 0.012));
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    let node = osc;
    if (o.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = o.filter;
      node.connect(filter);
      node = filter;
    }
    node.connect(gain);
    gain.connect(o.out || master);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  /** A breath of filtered noise: the swish of a card. */
  function swish(when, dur, band, volume) {
    const frames = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = band;
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(when);
  }

  /** A short sound by name. */
  function play(name) {
    if (!context()) return;
    const t = ctx.currentTime + 0.01;
    switch (name) {
      case 'select':
        tone(740, t, 0.07, { volume: 0.05, type: 'triangle' });
        break;
      case 'play':
        swish(t, 0.16, 1400, 0.35);
        tone(196, t + 0.05, 0.12, { volume: 0.08, type: 'triangle' });
        break;
      case 'flip':
        swish(t, 0.05, 2600, 0.3);
        swish(t + 0.09, 0.05, 2200, 0.25);
        break;
      case 'lamp-win':
        tone(659, t, 0.5, { volume: 0.16 });
        tone(880, t + 0.1, 0.6, { volume: 0.16 });
        tone(1319, t + 0.2, 0.9, { volume: 0.12 });
        tone(440, t, 0.9, { volume: 0.06, type: 'triangle' });
        break;
      case 'lamp-lose':
        tone(130, t, 0.4, { volume: 0.22, slideTo: 72 });
        tone(233, t + 0.05, 0.7, { volume: 0.08, type: 'triangle', filter: 900 });
        break;
      case 'tie':
        swish(t, 0.08, 900, 0.4);
        swish(t + 0.12, 0.08, 700, 0.35);
        break;
      case 'borrow':
        tone(587, t, 0.3, { volume: 0.07, type: 'triangle' });
        tone(880, t + 0.12, 0.4, { volume: 0.07, type: 'triangle' });
        break;
      case 'victory':
        [294, 330, 392, 440, 587, 880].forEach(function (freq, i) { tone(freq, t + i * 0.13, 1.1, { volume: 0.14 }); });
        tone(147, t, 1.8, { volume: 0.1, type: 'triangle', filter: 600 });
        break;
      case 'defeat':
        [392, 330, 294, 220].forEach(function (freq, i) { tone(freq, t + i * 0.22, 0.9, { volume: 0.13, type: 'triangle', filter: 1200 }); });
        tone(110, t + 0.5, 1.6, { volume: 0.12, type: 'sine' });
        break;
      case 'ui':
        tone(520, t, 0.06, { volume: 0.05, type: 'triangle' });
        break;
      default:
        break;
    }
  }

  /** The river at night: now and then a plucked note from a pentatonic scale. */
  function pluck() {
    const scale = [146.83, 164.81, 196, 220, 246.94, 293.66, 329.63, 392];
    const freq = scale[Math.floor(Math.random() * scale.length)];
    const t = ctx.currentTime + 0.01;
    tone(freq, t, 2.2, { volume: 0.07, type: 'triangle', filter: 1600, attack: 0.006, out: ambientGain });
    if (Math.random() < 0.35) tone(freq * 1.5, t + 0.18, 1.8, { volume: 0.035, type: 'triangle', filter: 1400, out: ambientGain });
    ambientTimer = window.setTimeout(pluck, 1500 + Math.random() * 2400);
  }

  /** Start the quiet music; a second call does nothing. */
  function startAmbient() {
    if (ambientTimer || !context()) return;
    ambientGain = ctx.createGain();
    ambientGain.gain.value = 0.9;
    ambientGain.connect(master);
    pluck();
  }

  const sound = { loadMuted, isMuted, setMuted, play, startAmbient };

  (root.Jiehuo = root.Jiehuo || {}).sound = sound;
})(typeof window !== 'undefined' ? window : globalThis);
