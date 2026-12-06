/** Two-note bell for passing a ring (FR-017). */
export function playChime(ctx: AudioContext, out: AudioNode): void {
  const t = ctx.currentTime;
  [880, 1318.5].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    const start = t + i * 0.07;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + 0.65);
  });
}

/** Rising sparkle for a collected gem (FR-038). */
export function playSparkle(ctx: AudioContext, out: AudioNode): void {
  const t = ctx.currentTime;
  [1046.5, 1318.5, 1568, 2093].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    const start = t + i * 0.05;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + 0.4);
  });
}

/** Short low thud for a collision (FR-017). */
export function playCollision(ctx: AudioContext, out: AudioNode): void {
  const t = ctx.currentTime;
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 400;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.8, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  source.start(t);
}
