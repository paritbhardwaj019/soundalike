import { getPlayer } from "./use-player";

const MIDDLE_C = 261.63;
const WHITE_KEY_SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const PARTIALS = [1, 0.5, 0.24, 0.13, 0.07, 0.04];
const STRING_STIFFNESS = 0.0004;
const LOUDNESS = 0.28;
const RING_SECONDS = 1.8;

let context: AudioContext | undefined;

export function noteFrequency(whiteKey: number) {
  const octave = Math.floor(whiteKey / WHITE_KEY_SEMITONES.length);
  const semitone = WHITE_KEY_SEMITONES[whiteKey % WHITE_KEY_SEMITONES.length] ?? 0;
  return MIDDLE_C * 2 ** (octave + semitone / 12);
}

export function strike(audio: BaseAudioContext, frequency: number, volume: number) {
  const now = audio.currentTime;
  const output = new GainNode(audio, { gain: volume * LOUDNESS });
  output.connect(audio.destination);
  PARTIALS.forEach((level, index) => {
    const n = index + 1;
    const ring = RING_SECONDS / n ** 0.7;
    const envelope = new GainNode(audio, { gain: 0 });
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(level, now + 0.004);
    envelope.gain.exponentialRampToValueAtTime(level * 0.35, now + ring * 0.2);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + ring);
    const string = new OscillatorNode(audio, {
      frequency: frequency * n * Math.sqrt(1 + STRING_STIFFNESS * n * n),
    });
    string.connect(envelope).connect(output);
    string.start(now);
    string.stop(now + ring);
  });
}

export function playPianoKey(whiteKey: number) {
  const { volume } = getPlayer().getSnapshot();
  if (volume === 0) return;
  context ??= new AudioContext({ latencyHint: "interactive" });
  if (context.state === "suspended") void context.resume();
  strike(context, noteFrequency(whiteKey), volume);
}
