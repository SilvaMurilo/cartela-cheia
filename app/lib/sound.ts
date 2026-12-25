// Bolas de bingo de verdade rolando: "BingoBalls_Rolling_SoundFX_1", de SMKoski02,
// em https://freesound.org/s/878755/ (CC0, domínio público).
import bagUrl from "~/assets/balancar.mp3";

let context: AudioContext | null = null;
let buffer: AudioBuffer | null = null;
let playing: AudioBufferSourceNode | null = null;
let download: Promise<ArrayBuffer> | null = null;

/** Baixa o som antes do primeiro toque. Se falhar, o próximo toque tenta de novo. */
export function loadBag() {
  download ??= fetch(bagUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`Som não carregou: ${response.status}`);
      return response.arrayBuffer();
    })
    .catch((error) => {
      download = null;
      throw error;
    });
  return download;
}

/** Precisa ser chamado por um toque: os navegadores bloqueiam som sem interação. */
export async function shakeBag() {
  // No iPhone, sem isto o modo silencioso corta o som.
  const { audioSession } = navigator as { audioSession?: { type: string } };
  if (audioSession) audioSession.type = "playback";

  context ??= new AudioContext();
  if (context.state !== "running") await context.resume();
  // decodeAudioData esvazia o que recebe, por isso a cópia.
  buffer ??= await context.decodeAudioData((await loadBag()).slice(0));
  playing?.stop();
  playing = context.createBufferSource();
  playing.buffer = buffer;
  // A gravação passa um pouco do volume máximo; baixar evita distorção.
  const volume = new GainNode(context, { gain: 0.85 });
  playing.connect(volume).connect(context.destination);
  playing.start();
}
