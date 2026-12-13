// Each bar has two accompaniment notes followed by six eighth-note slots.
// A dash leaves the previous tine ringing.
const score = [
  "C4 G4 | E5 - G5 - C6 -",
  "E4 B4 | B5 - G5 E5 - -",
  "F4 C5 | A5 - C6 - A5 G5",
  "G4 D5 | F5 - - D5 - -",
  "C4 G4 | E5 - G5 - C6 D6",
  "A4 E5 | E6 - C6 A5 - -",
  "D4 A4 | F5 - A5 D6 - C6",
  "G4 D5 | B5 - - G5 - -",

  "F4 C5 | A5 - - C6 - A5",
  "C4 G4 | G5 - E5 - - G5",
  "D4 A4 | F5 - D5 F5 A5 C6",
  "G4 D5 | B5 - - D6 - -",
  "C4 G4 | E6 - D6 C6 - G5",
  "F4 C5 | A5 - G5 F5 - A5",
  "G4 D5 | G5 - E5 D5 - B4",
  "C4 G4 | C5 - - - - -",
];

const pitch: Record<string, number> = {
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392,
  A4: 440,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880,
  B5: 987.77,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
};

function pluck(
  ctx: OfflineAudioContext,
  click: AudioBuffer,
  note: string,
  time: number,
  level: number,
) {
  const hz = pitch[note];
  const pin = ctx.createBufferSource();
  const volume = ctx.createGain();
  pin.buffer = click;
  volume.gain.value = level * 0.26;
  pin.connect(volume).connect(ctx.destination);
  pin.start(time);

  function partial(ratio: number, strength: number, duration: number) {
    const tone = ctx.createOscillator();
    const envelope = ctx.createGain();
    const end = Math.min(time + duration, ctx.length / ctx.sampleRate);
    tone.frequency.value = hz * ratio;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(level * strength, time + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.00001, end);
    tone.connect(envelope).connect(ctx.destination);
    tone.start(time);
    tone.stop(end);
  }

  // Short, slightly inharmonic overtones give the attack a metallic edge.
  partial(1, 1, 2.25);
  partial(2.006, 0.25, 0.98);
  partial(3.013, 0.12, 0.45);
  partial(5.37, 0.29, 0.18);
}

export function renderMusicBox() {
  const sampleRate = 24000;
  const eighth = 0.32;
  const bar = 6 * eighth;
  const ctx = new OfflineAudioContext(
    1,
    Math.round(score.length * bar * sampleRate),
    sampleRate,
  );

  // A brief tap as the pin releases a tine. Reuse it across the whole score.
  const click = ctx.createBuffer(1, sampleRate * 0.015, sampleRate);
  const samples = click.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / 72);
  }

  score.forEach((line, index) => {
    const [bass, harmony, , ...melody] = line.split(" ");
    const start = index * bar;
    pluck(ctx, click, bass, start, 0.016);
    pluck(ctx, click, harmony, start + 3 * eighth, 0.012);
    melody.forEach((note, step) => {
      if (note === "-") return;
      const accent = step % 3 === 0 ? 0.036 : 0.029;
      pluck(ctx, click, note, start + step * eighth + 0.009, accent);
    });
  });
  return ctx.startRendering();
}
