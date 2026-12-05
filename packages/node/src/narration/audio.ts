import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { silenceTrim } from '@elabora/core/media/audio';
import type { MediaInfo } from '@elabora/core/media/conformance';
import type { NarrationAudioFileArgs } from '@elabora/core/commands/narration';
import type { FileHash } from '@elabora/core/project/files';
import type { HostNeeds } from '@elabora/core/commands/host';
import { run } from '../edit/index.ts';
import type { EditOptions } from '../edit/executor.ts';
import type { HostOptions } from '../edit/host.ts';
import { findMediaTools } from '../media/tools.ts';
import type { MediaTools } from '../media/tools.ts';
import { probeMedia } from '../media/probe.ts';
import { runFfmpeg } from '../media/encode.ts';
import { ALIGNER_MODELS, alignAudio, alignsAtOnce } from '../align/index.ts';
import { loadProjectFromDir } from '../project-reader.ts';
import { narrationLines } from '@elabora/core/narration/narration';
import { linesByName, recordingLines } from '@elabora/core/narration/recordings';
import type { ImportedFile } from './types.ts';
import { lineMouth, mouthWords } from './mouth.ts';

// The audio of a narration line (docs/decisions.md D24): an M4A (AAC, mono) at
// assets/narration/<language>/<screen>/<line>.m4a and its sidecar, written as one change. A voice
// tool gives the file it made (set_narration_audio); a recorded human voice is imported
// (importNarration): converted, its silences at both ends trimmed. When the word aligner of its
// language is on this computer, its words are timed in the same change (docs/decisions.md D27).

export const LINE_BITRATE = '96k';

// A line's audio and what the host's tools add to a voice writer's call: the arguments of
// set_narration_audio, and how this computer makes it (HostOptions: tools, align, onAlign).
export type NarrationAudioArgs = NarrationAudioFileArgs & Pick<HostOptions, 'tools' | 'align' | 'onAlign'>;

// set_narration_audio on a folder, its host's options taken from a voice writer's call.
export function setNarrationAudio(dir: string, { tools, align, onAlign, ...args }: NarrationAudioArgs, options: EditOptions = {}) {
  return run(dir, 'set_narration_audio', args, { ...options, ...(tools ? { tools } : {}), ...(align !== undefined ? { align } : {}), ...(onAlign ? { onAlign } : {}) });
}

// What set_narration_audio needs of this computer (lineAudio): the file made an M4A, its words timed
// when the aligner of its language is here (or as given; align: false leaves them untimed), its
// mouth measured.
export async function lineAudio<R>(dir: string, args: NarrationAudioFileArgs, options: HostOptions, use: (made: HostNeeds['lineAudio']) => R): Promise<R> {
  const tools = options.tools ?? await findMediaTools();
  return withLineAudio(args.file, { trim: !!args.trim, tools }, async (audio) => {
    const timed = args.words?.length ? { words: args.words, ...(args.aligner ? { aligner: args.aligner } : {}) } : options.align === false ? null : await wordsOf(dir, args, audio.file, tools, options.onAlign);
    const mouth = await mouthOf(dir, args, audio, timed && 'words' in timed ? timed.words : null, tools);
    return use({
      audio: { size: audio.bytes.length, hash: audio.hash }, duration: audio.duration, ...(timed ?? {}), ...(mouth !== null ? { mouth } : {}), createdAt: createdAt(),
      bytes: new Map([[audio.hash, audio.bytes]])
    });
  });
}

export const createdAt = (): string => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

// A line's audio as the course keeps it (D24): an M4A in AAC, mono, its index first, no metadata;
// a file already so is kept as it is, unless its silence is to be trimmed. use gets it while it is
// on disk (file: the M4A, named after the source, in a folder removed afterwards when it had to be made).
export interface LineAudio {
  file: string;
  bytes: Buffer;
  hash: FileHash;
  duration: number;
}

export async function withLineAudio<T>(source: string, { trim, tools }: { trim: boolean; tools: MediaTools }, use: (audio: LineAudio) => Promise<T>): Promise<T> {
  const input = path.resolve(source);
  if (!fs.existsSync(input)) throw new Error(`No file ${source}.`);
  const info = await probeMedia(input, { tools });
  if (info.audioCodec === null) throw new Error(`${source} has no sound.`);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'elabora-narration-'));
  try {
    let file = input;
    const conformant = info.container === 'mp4' && info.audioCodec === 'aac' && info.channels === 1 && info.kind === 'audio' && info.faststart !== false && !trim;
    if (!conformant) {
      // Named after its source (what a transcriber or a log says of it).
      file = path.join(temp, `${path.basename(input).replace(/\.[^.]+$/, '') || 'line'}.m4a`);
      // Silence at both ends down to 0.1 s, by the core's rule (D143): pauses between lines come from the script.
      const silence = trim ? await silenceCut(tools, input, info, source) : null;
      await runFfmpeg(tools, [
        '-nostdin', '-v', 'error', '-y', '-i', input, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '48000', ...(silence ? ['-af', silence] : []),
        '-c:a', 'aac', '-b:a', LINE_BITRATE, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-movflags', '+faststart', '-f', 'mp4', file
      ]);
    }
    const bytes = fs.readFileSync(file);
    const hash: FileHash = `sha256:${crypto.createHash('sha256').update(bytes).digest('hex')}`;
    const duration = (await probeMedia(file, { tools })).duration;
    if (!duration) throw new Error(`${source}: its length could not be read.`);
    return await use({ file, bytes, hash, duration });
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

// Where a recording's silence is cut (D143): its samples as ffmpeg reads them, on its own channels at its own rate as a
// browser decodes them, measured and cut by the core's rule (silenceTrim); the samples kept, as ffmpeg's atrim. A file
// whose rate or channels are not said is read mono at 48 kHz, and cut so.
export async function silenceCut(tools: MediaTools, input: string, info: MediaInfo, source: string = input): Promise<string> {
  const native = info.sampleRate && info.channels ? { rate: info.sampleRate, channels: info.channels } : null;
  const { rate, channels } = native ?? { rate: 48000, channels: 1 };
  const bytes = await ffmpegBytes(tools, ['-nostdin', '-v', 'error', '-i', input, '-map', '0:a:0', '-vn', '-ac', String(channels), '-ar', String(rate), '-f', 'f32le', 'pipe:1']);
  const all = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength - (bytes.byteLength % 4)));
  const length = Math.floor(all.length / channels);
  const split = Array.from({ length: channels }, (_, c) => { const out = new Float32Array(length); for (let i = 0; i < length; i++) out[i] = all[i * channels + c]!; return out; });
  const { start, end } = silenceTrim(split, rate);
  if (end <= start) throw new Error(`${source} is silent all along.`);
  return `${native ? '' : 'aformat=sample_rates=48000:channel_layouts=mono,'}atrim=start_sample=${start}:end_sample=${end}`;
}

// What ffmpeg writes to its standard output.
function ffmpegBytes(tools: MediaTools, args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(tools.ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let err = '';
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => { err += chunk; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg: ${err.trim().slice(-300) || `exit ${code}`}`))));
  });
}

// The words of a line's new audio, when its language's aligner is here; an alignment that fails
// leaves them untimed and reports why (placed in proportion to the text until elabora narration align).
async function wordsOf(dir: string, args: NarrationAudioFileArgs, file: string, tools: MediaTools, onAlign?: () => void): Promise<{ words: NonNullable<NarrationAudioFileArgs['words']>; aligner: string } | { alignmentError: string } | null> {
  if (args.language ? !alignsAtOnce(args.language) : !ALIGNER_MODELS.some((model) => alignsAtOnce(model.language))) return null;
  const project = loadProjectFromDir(dir);
  const language = args.language || project.course?.language || '';
  if (!alignsAtOnce(language)) return null;
  const text = narrationLines(project, args.screen, language)?.find((line) => line.id === args.line)?.text;
  if (!text) return null;
  try {
    onAlign?.();
    const aligned = await alignAudio(file, text, language, { tools });
    return aligned?.words.length ? { words: aligned.words, aligner: aligned.aligner } : null;
  } catch (error) {
    return { alignmentError: error instanceof Error ? error.message : String(error) };
  }
}

// The mouth's envelope of a line's new audio (D61): measured on the audio with its words, timed or
// placed along its text. null when it cannot be measured (the line is not found): the build measures
// it then.
async function mouthOf(dir: string, args: NarrationAudioFileArgs, audio: LineAudio, words: NarrationAudioFileArgs['words'] | null, tools: MediaTools): Promise<string | null> {
  try {
    if (words?.length) return await lineMouth(tools, audio.file, words);
    const project = loadProjectFromDir(dir);
    const language = args.language || project.course?.language || '';
    const text = narrationLines(project, args.screen, language)?.find((line) => line.id === args.line)?.text ?? null;
    return await lineMouth(tools, audio.file, mouthWords(text, audio.duration, null, language));
  } catch {
    return null;
  }
}

// A recorded human voice for a line: provider "recording", not generated.
export function importNarration(dir: string, { screen, line, language, file, voice = '', trim = true }: { screen: string; line: string; language?: string; file: string; voice?: string; trim?: boolean }, options?: EditOptions) {
  return setNarrationAudio(dir, { screen, line, language, file, provider: 'recording', voice, generated: false, trim }, options);
}

// ── Recordings imported together ─────────────────────────────────────

export type { ImportedFile } from './types.ts';

// Recordings of several lines at once (« Importer des enregistrements »): each file goes to the line
// its name gives (a line id, <screen>-<line>, or the line's number in the screen), the others to
// the line whose text the voice says, when the aligner of the language is on this computer; one
// change a line. write: how a line's audio is written (the engine passes its session).
export async function importNarrationFiles(dir: string, { screen, files, language, trim = true }: { screen?: string; files: string[]; language?: string; trim?: boolean }, options?: EditOptions,
  write: (args: NarrationAudioArgs) => Promise<{ change?: { seq: number } | null }> = (args) => setNarrationAudio(dir, args, options)): Promise<{ language: string; files: ImportedFile[] }> {
  const project = loadProjectFromDir(dir);
  const lang = language || project.course?.language || '';
  if (screen && !project.screens.has(screen)) throw new Error(`Unknown screen "${screen}".`);
  const lines = recordingLines(project, screen, lang);
  if (!lines.length) throw new Error(screen ? `Screen "${screen}" has no narration.` : 'The course has no narrated screen.');
  const results: ImportedFile[] = [];
  const taken = new Set<string>();
  const key = (line: { screen: string; line: string }) => `${line.screen}/${line.line}`;
  const pending: string[] = [];
  linesByName(lines, files.map((file) => path.basename(file)), screen, taken).forEach((found, i) => {
    if (found) results.push({ file: files[i]!, status: 'imported', screen: found.screen, line: found.line, by: 'name' });
    else pending.push(files[i]!);
  });
  // The others by what they say: each to the free line of the screen the aligner finds best in it.
  if (pending.length && screen && alignsAtOnce(lang)) {
    const scored: { file: string; line: (typeof lines)[number]; score: number }[] = [];
    for (const file of pending) {
      for (const line of lines.filter((candidate) => !taken.has(key(candidate)) && candidate.text)) {
        try {
          const aligned = await alignAudio(path.resolve(file), line.text!, lang);
          const scores = (aligned?.words ?? []).map((word) => word.score).filter((score): score is number => typeof score === 'number');
          if (scores.length) scored.push({ file, line, score: scores.reduce((sum, score) => sum + score, 0) / scores.length });
        } catch { /* too short for that text: not that line */ }
      }
    }
    for (const best of scored.sort((a, b) => b.score - a.score)) {
      if (best.score < 0.5 || taken.has(key(best.line)) || results.some((result) => result.file === best.file)) continue;
      taken.add(key(best.line));
      results.push({ file: best.file, status: 'imported', screen: best.line.screen, line: best.line.line, by: 'voice' });
    }
  }
  for (const file of pending) if (!results.some((result) => result.file === file)) results.push({ file, status: 'unmatched', reason: screen && !alignsAtOnce(lang) ? `no line is named so: name it after its line (${lines.slice(0, 3).map((line) => line.line).join(', ')}…), or install the word aligner (elabora narration align) to find it by what it says` : 'no line is named so, or says it' });
  for (const result of results) {
    if (result.status !== 'imported') continue;
    try {
      const written = await write({ screen: result.screen!, line: result.line!, ...(language ? { language } : {}), file: path.resolve(result.file), provider: 'recording', voice: '', generated: false, trim });
      result.change = written.change?.seq ?? null;
    } catch (error) {
      result.status = 'failed';
      result.reason = error instanceof Error ? error.message : String(error);
    }
  }
  return { language: lang, files: files.map((file) => results.find((result) => result.file === file)!) };
}
