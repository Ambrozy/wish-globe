import { renderMusicBox } from "./music-box";

export function chimes(button: HTMLButtonElement) {
  let audio: AudioContext | undefined;
  let music: GainNode | undefined;
  let recording: Promise<AudioBuffer> | undefined;

  function play(notes: number[]) {
    if (!audio || !music) return;
    const ctx = audio;
    const level = music.gain;
    level.cancelScheduledValues(ctx.currentTime);
    level.setTargetAtTime(0.25, ctx.currentTime, 0.04);
    level.setTargetAtTime(1, ctx.currentTime + 0.8, 0.3);
    notes.forEach((hz, i) => {
      const bell = ctx.createOscillator();
      const volume = ctx.createGain();
      const time = ctx.currentTime + i * 0.105;
      bell.frequency.value = hz;
      volume.gain.setValueAtTime(0, time);
      volume.gain.linearRampToValueAtTime(0.055, time + 0.009);
      volume.gain.exponentialRampToValueAtTime(0.0001, time + 1.35);
      bell.connect(volume).connect(ctx.destination);
      bell.start(time);
      bell.stop(time + 1.4);
    });
  }
  function mute() {
    void audio?.close();
    audio = undefined;
    music = undefined;
    button.setAttribute("aria-pressed", "false");
    button.title = "Включить музыку и звуки";
  }

  button.addEventListener("click", async () => {
    if (audio) return mute();
    const ctx = new AudioContext();
    audio = ctx;
    music = ctx.createGain();
    music.connect(ctx.destination);
    button.setAttribute("aria-pressed", "true");
    button.title = "Выключить музыку и звуки";
    try {
      recording ??= renderMusicBox();
      const [buffer] = await Promise.all([recording, ctx.resume()]);
      if (audio !== ctx) return;
      const loop = ctx.createBufferSource();
      loop.buffer = buffer;
      loop.loop = true;
      loop.connect(music);
      loop.start();
    } catch {
      if (audio === ctx) {
        recording = undefined;
        mute();
      }
    }
  });
  return play;
}
