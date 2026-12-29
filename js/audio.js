// Tiny synthesized sound effects (no audio files).
let ctx = null;
const on = () => localStorage.getItem('boresh.mute') !== '1';
function ac() { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; }
function tone(freq, dur = 0.12, type = 'sine', vol = 0.15, slide = 0, delay = 0) {
  if (!on()) return; try {
    const a = ac(); const t0 = a.currentTime + delay;
    const o = a.createOscillator(); const g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  } catch { /* audio unavailable */ }
}
function noise(dur = 0.18, vol = 0.25, hp = 1800) {
  if (!on()) return; try {
    const a = ac(); const len = Math.floor(a.sampleRate * dur); const buf = a.createBuffer(1, len, a.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = a.createBufferSource(); src.buffer = buf; const f = a.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = a.createGain(); g.gain.value = vol; src.connect(f).connect(g).connect(a.destination); src.start();
  } catch { /* audio unavailable */ }
}
export const sfx = {
  tick: () => tone(900, 0.04, 'triangle', 0.06),
  slice: () => { noise(0.22, 0.3, 2500); tone(520, 0.18, 'sawtooth', 0.04, -300); },
  miss: () => tone(200, 0.2, 'square', 0.05, -80),
  star: i => tone(660 * Math.pow(1.26, i), 0.18, 'triangle', 0.12),
  done: () => tone(440, 0.25, 'sine', 0.08, 80),
  win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, 0, i * 0.09)); },
  beep: () => tone(1200, 0.07, 'square', 0.04),
  round: () => { tone(392, 0.12, 'triangle', 0.08); tone(587, 0.16, 'triangle', 0.08, 0, 0.1); },
};
