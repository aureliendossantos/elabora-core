// The transcribe service of a browser's session (D46 in a browser): what a line's recording says, heard by
// Elabora's server with the desktop's own model (Parakeet TDT 0.6B v3, elabora-cloud's builds service), within
// the seat's hours of audio. The recording is the line's audio as the project keeps it: once the copy's changes
// are placed, the server reads it in the team's media; nothing else of the project goes with the request. The text
// comes back as the desktop's transcribeNarrationLine gives it (the line's apostrophes kept), and a line written
// from it has its words timed here, by the align service when it keeps its language's aligner.
//
// A recording that is not a line's yet (transcribeRecording: a file the author chose, before its line is written) is
// sent as it is, and heard so, as the desktop hears it: not the line's audio, encoded again and its silence cut, in which
// a word said softly at its end may be lost. Its bytes are the job's alone on the server, erased once it is heard.

import type { Project } from '@elabora/core/project/model';
import type { ProjectFiles } from '@elabora/core/project/files';
import type { HostNeeds } from '@elabora/core/commands/host';
import type { TextFromAudioFileArgs } from '@elabora/core/commands/narration';
import { narrationLines, readNarrationSidecar } from '@elabora/core/narration/narration';
import { withApostrophesOf } from '@elabora/core/narration/transcript';
import type { Transcript } from '@elabora/core/narration/transcript';
import { EngineError } from '../base/errors.ts';
import type { EngineEvent } from '../protocol.ts';
import type { TranscriberView } from '@elabora/node/transcribe/types';
import type { BrowserStore } from './store.ts';
import { attached, type Attachments } from './media/service.ts';

// What the server hears (GET /v1 services.transcribe): its model, and the languages it transcribes (primary subtags).
export interface ServerTranscriber { model: string; languages: readonly string[] }

export interface TranscribeHost {
  api: string;
  store: BrowserStore;
  files(): ProjectFiles;
  project(): Project;
  // The copy's changes placed by the room (the line's audio among them): its head once they are.
  placed(): Promise<number>;
  emit(event: EngineEvent): void;
  wordsAtOnce?(language: string, audio: Blob, duration: number | null, text: string): Promise<{ words: NonNullable<HostNeeds['heardText']['words']>; aligner: string } | { alignmentError: string } | null>;
  // A file's length, read by the media service when there is one: what the server reserves of the hours of audio.
  lengthOf?(file: Blob, name: string): Promise<number | null>;
}

// The largest recording sent as it was chosen (the API's RECORDING_MAX_BYTES): a request of the hosting takes 100 MB.
export const RECORDING_MAX_BYTES = 100 * 1024 * 1024;

const POLL_MS = 1000;
const WAIT_MS = 20 * 60_000; // a recording of half an hour, heard on the server, with its start
const AHEAD_MS = 60_000; // how long a change the room has not placed yet is waited for

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const primary = (language: string) => language.toLowerCase().split('-')[0] ?? '';

type Answer<T> = { ok: true; value: T } | { ok: false; status: number; code: string; message: string };

interface TranscriptJob {
  id: string;
  state: 'requested' | 'running' | 'done' | 'failed' | 'cancelled';
  result?: { ok: boolean; transcript: Transcript | null; message?: string; code?: string };
  error?: { code: string; message: string };
}

export class BrowserTranscribe {
  readonly #host: TranscribeHost;
  readonly #server: ServerTranscriber;

  constructor(host: TranscribeHost, server: ServerTranscriber) {
    this.#host = host;
    this.#server = server;
  }

  // What can transcribe a language here: the server's model, nothing to download.
  transcribers(language?: string): TranscriberView {
    const lang = language || this.#host.project().course?.language || '';
    const hears = this.#server.languages.includes(primary(lang));
    return { language: lang, local: hears ? { model: this.#server.model, installed: true, size: 0, installing: null } : null, elevenlabs: false, server: true };
  }

  // A file the author chose, not a line's yet: its bytes sent as they are and heard by the server, as the desktop hears
  // the file before it writes the line. The text as the model gives it.
  async transcribeRecording(params: { file?: unknown; language?: string }, attachments: Attachments): Promise<Transcript> {
    const { file, name } = attached(attachments, params.file, 'file');
    const lang = params.language || this.#host.project().course?.language || '';
    if (!this.#server.languages.includes(primary(lang))) throw new EngineError('refused', `Elabora's server does not hear ${lang} yet (Parakeet: 25 European languages).`, { code: 'E_TRANSCRIBE_LANGUAGE' });
    if (!file.size) throw new EngineError('refused', `${name} is empty.`, { code: 'E_TRANSCRIBE_FILE' });
    if (file.size > RECORDING_MAX_BYTES) throw new EngineError('refused', `${name} is larger than ${RECORDING_MAX_BYTES / 1024 / 1024} MB, which Elabora's server hears at once: transcribe it in the desktop app, or « Régénérer le texte d'après l'audio » once it is a line's.`, { code: 'E_TRANSCRIBE_TOO_LARGE' });
    this.#host.emit({ type: 'transcribeProgress', progress: { phase: 'transcribe', fraction: 0 } });
    const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const seconds = await this.#host.lengthOf?.(file, name).catch(() => null) ?? null;
    const query = new URLSearchParams({ sha256, language: lang, name, ...(seconds ? { seconds: String(seconds) } : {}) });
    const asked = await this.#call<{ job: TranscriptJob }>('POST', `${this.#project}/recordings?${query}`, file);
    if (!asked.ok) throw refusal(asked);
    return await this.#follow(asked.value.job, Date.now());
  }

  transcriptionEstimate(): never {
    throw new EngineError('not-available', 'Only ElevenLabs\' transcription has an estimate, and it is not offered in a browser.', { code: 'E_NOT_HERE' });
  }

  // What the line's recording says, beside its text now (« Régénérer le texte d'après l'audio »).
  async transcribeLine({ screen, line, language }: { screen: string; line: string; language?: string }): Promise<{ before: string; transcript: Transcript; audioHash: `sha256:${string}` | null }> {
    const recording = this.#recordingOf(screen, line, language);
    const heard = await this.#heard(recording);
    return { before: recording.text, transcript: { ...heard, text: withApostrophesOf(heard.text, recording.text) }, audioHash: recording.audioHash };
  }

  // What set_narration_text_from_audio is given (heardText): the text given, or heard by the server; its words
  // timed here when the align service keeps the language's aligner, as the desktop times them.
  async heardText(args: TextFromAudioFileArgs): Promise<HostNeeds['heardText']> {
    const recording = this.#recordingOf(args.screen, args.line, args.language);
    const transcript = args.text?.trim() ? null : await this.#heard(recording);
    const text = (args.text ?? withApostrophesOf(transcript?.text ?? '', recording.text)).replace(/\s+/g, ' ').trim();
    if (!text) throw new EngineError('refused', `The transcriber heard no words in the recording of line "${args.line}": its text stays.`, { code: 'E_TRANSCRIBE_EMPTY' });
    const audioHash = args.audioHash ?? recording.audioHash ?? undefined;
    const audio = this.#host.wordsAtOnce ? await this.#host.store.medium(recording.hash) : null;
    const timed = audio ? await this.#host.wordsAtOnce!(recording.language, audio, recording.duration, text) : null;
    return { language: recording.language, text, ...(audioHash ? { audioHash } : {}), ...(timed && 'words' in timed ? timed : {}), ...(transcript ? { transcript } : {}) };
  }

  // The line's recording, checked as the desktop's recordingOf checks it.
  #recordingOf(screen: string, line: string, language?: string) {
    if (typeof screen !== 'string' || typeof line !== 'string') throw new EngineError('bad-request', 'A screen and a line are needed.');
    const project = this.#host.project();
    const course = project.course?.language;
    const lang = language || course || '';
    if (!project.screens.has(screen)) throw new EngineError('not-found', `Unknown screen "${screen}".`, { code: 'E_NARRATION_SCREEN' });
    if (lang !== course) throw new EngineError('refused', `Only the course's language (${course}) is written from its audio: a translation's text is written in the translation.`, { code: 'E_NARRATION_LANGUAGE' });
    const info = narrationLines(project, screen, lang)?.find((candidate) => candidate.id === line);
    if (!info) throw new EngineError('not-found', `No line "${line}" in the narration of "${screen}".`, { code: 'E_NARRATION_LINE' });
    const { sidecar } = readNarrationSidecar(project.files, info.sidecar);
    const file = this.#host.files().get(info.audio);
    if (!sidecar || info.status === 'missing' || file?.kind !== 'binary' || !file.hash) throw new EngineError('refused', `Line "${line}" has no audio to read its text from: import a recording first.`, { code: 'E_NARRATION_NO_AUDIO' });
    if (sidecar.generated) throw new EngineError('refused', `Line "${line}" is said by a generated voice, which says its text: change the text, then generate it again.`, { code: 'E_NARRATION_GENERATED' });
    if (!this.#server.languages.includes(primary(lang))) throw new EngineError('refused', `Elabora's server does not hear ${lang} yet (Parakeet: 25 European languages).`, { code: 'E_TRANSCRIBE_LANGUAGE' });
    const audioHash = typeof sidecar.audioHash === 'string' && sidecar.audioHash.startsWith('sha256:') ? sidecar.audioHash as `sha256:${string}` : null;
    return { path: info.audio, hash: file.hash, text: info.text ?? '', audioHash, language: lang, duration: info.duration };
  }

  // The recording heard by the server: asked once the copy's changes are placed (the line's audio is then in the
  // team's media), followed to its end. Its seconds are said for the hosting's count when the room has no facts of it.
  get #project(): string {
    return `/v1/teams/${encodeURIComponent(this.#host.store.link.team)}/projects/${encodeURIComponent(this.#host.store.link.project)}`;
  }

  async #heard(recording: { path: string; language: string; duration: number | null }): Promise<Transcript> {
    this.#host.emit({ type: 'transcribeProgress', progress: { phase: 'transcribe', fraction: 0 } });
    const builds = `${this.#project}/builds`;
    const started = Date.now();
    let job: TranscriptJob;
    for (;;) {
      const head = await this.#host.placed();
      const asked = await this.#call<{ job: TranscriptJob }>('POST', builds, { kind: 'transcript', head, path: recording.path, language: recording.language, ...(recording.duration ? { seconds: recording.duration } : {}) });
      if (asked.ok) { job = asked.value.job; break; }
      if (asked.code !== 'head-ahead' || Date.now() - started > AHEAD_MS) throw refusal(asked);
      await pause(POLL_MS);
    }
    return await this.#follow(job, started);
  }

  // A transcript job followed to its end: its text, or why there is none.
  async #follow(asked: TranscriptJob, started: number): Promise<Transcript> {
    const builds = `${this.#project}/builds`;
    let job = asked;
    while (job.state === 'requested' || job.state === 'running') {
      if (Date.now() - started > WAIT_MS) throw new EngineError('refused', 'The server took too long to hear the recording.', { code: 'E_TRANSCRIBE_TIMEOUT' });
      await pause(POLL_MS);
      const read = await this.#call<{ job: TranscriptJob }>('GET', `${builds}/${job.id}`);
      // The network gone a moment: read again.
      if (!read.ok) { if (read.code === 'E_CLOUD_NETWORK') continue; throw refusal(read); }
      job = read.value.job;
    }
    if (job.state !== 'done' || !job.result) throw new EngineError('refused', job.error?.message ?? 'The server could not hear the recording.', { code: job.error?.code ?? 'E_TRANSCRIBE_FAILED' });
    if (!job.result.ok || !job.result.transcript) throw new EngineError('refused', job.result.message ?? 'The server could not hear the recording.', { code: job.result.code ?? 'E_TRANSCRIBE_FAILED' });
    this.#host.emit({ type: 'transcribeProgress', progress: { phase: 'transcribe', fraction: 1 } });
    return { ...job.result.transcript, service: 'server' };
  }

  async #call<T>(method: string, path: string, body?: unknown): Promise<Answer<T>> {
    let response: Response;
    try {
      response = await fetch(`${this.#host.api}${path}`, {
        method, credentials: 'include', mode: 'cors', redirect: 'error',
        ...(body instanceof Blob ? { body, headers: { 'Content-Type': body.type || 'application/octet-stream' } }
          : body !== undefined ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {})
      });
    } catch (error) {
      return { ok: false, status: 0, code: 'E_CLOUD_NETWORK', message: `Elabora's hosting could not be reached: ${error instanceof Error ? error.message : String(error)}.` };
    }
    let parsed: unknown = null;
    try { parsed = await response.json(); } catch { /* not JSON */ }
    if (response.ok) return { ok: true, value: parsed as T };
    const error = (parsed as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    return { ok: false, status: response.status, code: typeof error?.code === 'string' ? error.code : `http-${response.status}`, message: typeof error?.message === 'string' ? error.message : `${response.status} ${response.statusText}` };
  }
}

// The server's refusal as the window says it: the month's hours used up, the network, or the server's words.
function refusal(answer: Extract<Answer<unknown>, { ok: false }>): EngineError {
  if (answer.code === 'quota') return new EngineError('refused', answer.message, { code: 'E_TRANSCRIBE_QUOTA' });
  if (answer.code === 'E_CLOUD_NETWORK') return new EngineError('not-available', answer.message, { code: 'E_CLOUD_NETWORK' });
  return new EngineError('refused', answer.message, { code: answer.code === 'no-transcription' || answer.code === 'no-builds' ? 'E_NOT_HERE' : 'E_TRANSCRIBE_FAILED' });
}
