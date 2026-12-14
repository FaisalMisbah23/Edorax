// Short call sounds made with the Web Audio API, so no sound files are needed.
// Start: three rising notes. End: three falling notes. Quiet, about half a second each.

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  if (context.state === "suspended") void context.resume().catch(() => undefined);
  return context;
}

function tone(c: AudioContext, frequency: number, start: number, duration: number, peak: number) {
  const oscillator = c.createOscillator();
  const gain = c.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(c.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

/** Call from a click so the browser lets the later start sound play. */
export function primeCallSounds(): void {
  try {
    audioContext();
  } catch {
    // Ignore: sound is optional.
  }
}

export function playCallSound(kind: "start" | "end"): void {
  try {
    const c = audioContext();
    if (!c) return;
    const t = c.currentTime + 0.02;
    if (kind === "start") {
      tone(c, 659.25, t, 0.28, 0.16);
      tone(c, 880, t + 0.14, 0.4, 0.16);
      tone(c, 1318.5, t + 0.28, 0.5, 0.1);
    } else {
      tone(c, 880, t, 0.25, 0.16);
      tone(c, 659.25, t + 0.15, 0.25, 0.14);
      tone(c, 440, t + 0.3, 0.5, 0.12);
    }
  } catch {
    // Sound is a nicety. A browser that blocks audio must never break the call.
  }
}
