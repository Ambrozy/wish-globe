export function chimes(button: HTMLButtonElement) {
  let audio: AudioContext | undefined;
  let enabled = false;

  function play(notes: number[]) {
    if (!enabled || !audio) return;
    const ctx = audio;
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
  button.addEventListener("click", () => {
    audio ??= new AudioContext();
    enabled = !enabled;
    button.setAttribute("aria-pressed", String(enabled));
    button.title = enabled ? "Выключить звуки" : "Включить звуки";
    if (enabled) {
      void audio.resume();
      play([660, 988]);
    } else {
      void audio.close();
      audio = undefined;
    }
  });
  return play;
}
