// What a transcriber heard in a recording: what a host gives the commands that write a line's text
// from its audio (docs/decisions/D110.md). The transcribers themselves run on a computer
// (@elabora/node transcribe/) or in a browser.

export interface Transcript {
  // What the recording says, as the transcriber writes it: punctuation and capitals (Parakeet,
  // ElevenLabs), numbers mostly in words.
  text: string;
  // Its words and when they are said (seconds from the start of the file): the transcriber's own,
  // coarse (80 ms steps); the word aligner times the text again when the line is written.
  words: { text: string; start: number; end: number; score?: number }[];
  transcriber: string;     // the model (parakeet-tdt-0.6b-v3@8f23f0c int8, scribe_v2…)
  duration: number;
  // Who heard it: this computer (free, nothing leaves it), ElevenLabs (the author's quota) or, in a
  // browser, Elabora's server (the same model as this computer's, within the seat's hours of audio).
  service?: TranscriptionService;
  // ElevenLabs: the share of the monthly quota it took (D30).
  percent?: number;
}

export type TranscriptionService = 'local' | 'elevenlabs' | 'server';

// A transcription written with the apostrophes of the text it replaces: a line typed with « ’ »
// keeps them where the transcriber writes « ' » (Parakeet does), and the other way round; a text
// with both, or neither, leaves the transcription as it is.
export function withApostrophesOf(text: string, model: string): string {
  const curly = model.includes('\u2019');
  const straight = /[\p{L}]'[\p{L}]/u.test(model);
  if (curly && !straight) return text.replace(/(?<=\p{L})'(?=\p{L})/gu, '\u2019');
  if (straight && !curly) return text.replace(/(?<=\p{L})\u2019(?=\p{L})/gu, "'");
  return text;
}

