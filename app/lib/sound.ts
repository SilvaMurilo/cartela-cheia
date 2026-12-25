let context: AudioContext | null = null;
let buffer: AudioBuffer | null = null;
let playing: AudioBufferSourceNode | null = null;

/**
 * Som do saco de pedras balançando, feito na hora: em cada sacudida, dezenas de
 * pedrinhas batem umas nas outras (estalos curtos) com o pano roçando ao fundo.
 */
export function bagSamples(sampleRate: number): Float32Array<ArrayBuffer> {
  const shakes = [0.03, 0.33, 0.62, 0.92, 1.2, 1.5];
  const samples = new Float32Array(Math.ceil(sampleRate * 2.1));

  for (const shake of shakes) {
    for (let i = 0; i < 34; i++) {
      // Mais batidas no começo da sacudida, rareando até a próxima.
      const start = Math.floor((shake + Math.random() ** 1.8 * 0.27) * sampleRate);
      const pitch = 900 + Math.random() * 2600;
      const volume = 0.15 + Math.random() ** 2 * 0.6;
      const decay = 0.004 + Math.random() * 0.009;
      const length = Math.floor(decay * 7 * sampleRate);
      for (let n = 0; n < length && start + n < samples.length; n++) {
        const t = n / sampleRate;
        const knock =
          Math.sin(2 * Math.PI * pitch * t) +
          0.5 * Math.sin(2 * Math.PI * pitch * 2.37 * t) +
          (Math.random() - 0.5) * Math.exp(-t / 0.001);
        samples[start + n]! += knock * volume * Math.exp(-t / decay);
      }
    }
    let cloth = 0;
    const from = Math.floor(shake * sampleRate);
    const length = Math.floor(0.24 * sampleRate);
    for (let n = 0; n < length && from + n < samples.length; n++) {
      cloth += 0.12 * (Math.random() * 2 - 1 - cloth);
      samples[from + n]! += cloth * 0.5 * Math.sin((Math.PI * n) / length);
    }
  }

  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  return samples.map((s) => (s / peak) * 0.9);
}

/** Precisa ser chamado por um toque: os navegadores bloqueiam som sem interação. */
export async function shakeBag() {
  context ??= new AudioContext();
  if (context.state !== "running") await context.resume();
  if (!buffer) {
    const samples = bagSamples(context.sampleRate);
    buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.copyToChannel(samples, 0);
  }
  playing?.stop();
  playing = context.createBufferSource();
  playing.buffer = buffer;
  playing.connect(context.destination);
  playing.start();
}
