// 烤乳猪之夜 —— Web Audio 合成趣味音效（无需外部音频文件）

let ctx = null;
let muted = localStorage.getItem('rpn_mute') === '1';

function ensure() {
  if (muted) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function isMuted() { return muted; }
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('rpn_mute', muted ? '1' : '0');
  if (!muted) { ensure(); play('eat'); }
  return muted;
}

function tone(type, f0, f1, dur, vol = 0.18, delay = 0) {
  const c = ensure(); if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g); g.connect(c.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function noise(dur, { vol = 0.15, freq = 900, q = 1, type = 'bandpass', delay = 0 } = {}) {
  const c = ensure(); if (!c) return;
  const t = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf;
  const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(freq, t); flt.Q.setValueAtTime(q, t);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(flt); flt.connect(g); g.connect(c.destination);
  src.start(t); src.stop(t + dur + 0.02);
}

export function play(kind) {
  if (muted) return;
  switch (kind) {
    case 'oink':
      tone('sawtooth', 230, 390, 0.09, 0.12);
      tone('sawtooth', 340, 210, 0.11, 0.1, 0.08);
      break;
    case 'fart':
      tone('sawtooth', 120, 58, 0.24, 0.2);
      tone('square', 95, 52, 0.2, 0.1, 0.05);
      noise(0.28, { vol: 0.18, freq: 500, type: 'lowpass' });
      break;
    case 'poof':
      noise(0.35, { vol: 0.24, freq: 700, type: 'lowpass' });
      tone('triangle', 420, 140, 0.28, 0.16, 0.04);
      break;
    case 'bonk':
      tone('triangle', 260, 90, 0.12, 0.26);
      tone('sine', 520, 180, 0.08, 0.14);
      break;
    case 'spark':
      tone('sine', 880, 1760, 0.14, 0.16);
      tone('triangle', 1320, 2090, 0.16, 0.12, 0.06);
      break;
    case 'caught':
      tone('triangle', 330, 660, 0.12, 0.2);
      tone('sine', 660, 880, 0.14, 0.16, 0.08);
      break;
    case 'escape':
      tone('sine', 280, 720, 0.18, 0.2);
      tone('triangle', 500, 920, 0.14, 0.14, 0.09);
      break;
    case 'oven':
      tone('square', 140, 65, 0.16, 0.2);
      noise(0.35, { vol: 0.14, freq: 2400, type: 'highpass', delay: 0.08 });
      break;
    case 'burst':
      noise(0.45, { vol: 0.28, freq: 380, type: 'lowpass' });
      tone('sawtooth', 180, 48, 0.35, 0.24);
      break;
    case 'ding':
      tone('sine', 1046.5, 1046.5, 0.45, 0.22);
      tone('sine', 1318.5, 1318.5, 0.55, 0.2, 0.14);
      tone('sine', 1568, 1568, 0.7, 0.18, 0.28);
      break;
    case 'pigwin':
      tone('triangle', 440, 554, 0.14, 0.18);
      tone('triangle', 554, 659, 0.14, 0.18, 0.14);
      tone('triangle', 659, 880, 0.3, 0.2, 0.28);
      break;
    case 'megaphone':
      tone('sawtooth', 620, 760, 0.12, 0.16);
      tone('sawtooth', 760, 920, 0.18, 0.16, 0.12);
      break;
    case 'cookie':
      tone('sine', 780, 980, 0.07, 0.14);
      tone('sine', 960, 1180, 0.07, 0.14, 0.06);
      tone('sine', 1120, 1380, 0.08, 0.12, 0.12);
      break;
    case 'spray':
      noise(0.45, { vol: 0.2, freq: 2600, q: 0.8, type: 'bandpass' });
      break;
    case 'wet':
      tone('sine', 520, 260, 0.12, 0.12);
      break;
    case 'box':
      tone('triangle', 220, 120, 0.14, 0.22);
      tone('square', 320, 180, 0.08, 0.1, 0.05);
      break;
    case 'stampede':
      play('oink');
      setTimeout(() => play('oink'), 140);
      setTimeout(() => play('oink'), 280);
      break;
    case 'eat':
      tone('triangle', 380, 260, 0.06, 0.14);
      tone('triangle', 420, 300, 0.06, 0.14, 0.08);
      break;
    case 'slip':
      tone('sine', 420, 1250, 0.18, 0.16);
      tone('sine', 1250, 380, 0.16, 0.14, 0.16);
      break;
    case 'roomba':
      tone('square', 680, 880, 0.07, 0.12);
      tone('triangle', 240, 110, 0.12, 0.2, 0.05);
      break;
    case 'ignite':
      noise(0.45, { vol: 0.24, freq: 520, type: 'lowpass' });
      tone('sawtooth', 160, 420, 0.22, 0.14);
      break;
    case 'burn':
      tone('sawtooth', 520, 260, 0.14, 0.16);
      noise(0.2, { vol: 0.15, freq: 1400, type: 'bandpass' });
      break;
    case 'extinguish':
      noise(0.5, { vol: 0.2, freq: 3200, type: 'highpass' });
      tone('sine', 640, 320, 0.18, 0.12);
      break;
    case 'barrel':
      tone('triangle', 320, 140, 0.1, 0.22);
      noise(0.25, { vol: 0.16, freq: 800, type: 'lowpass', delay: 0.06 });
      break;
    case 'hotpig':
      tone('sawtooth', 420, 860, 0.14, 0.16);
      tone('sawtooth', 680, 980, 0.12, 0.14, 0.1);
      break;
    case 'blackout':
      tone('sawtooth', 260, 55, 0.55, 0.22);
      tone('sine', 180, 40, 0.6, 0.18, 0.08);
      break;
    case 'callout':
      tone('sine', 660, 880, 0.08, 0.14);
      break;
  }
}
