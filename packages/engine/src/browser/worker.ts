import type { FileContent } from '@elabora/core/ops/types';
import type { CopyLink } from '@elabora/core/sync/copy';
import type { RoomSocket } from '../base/session-cloud.ts';
import type { EventMessage, RequestMessage, ResponseMessage, Service } from '../protocol.ts';
import { openCopy, type BrowserSession } from './session.ts';
import type { ServerTranscriber } from './transcribe.ts';
import { openIdbCopy, type MediaSource } from './idb-store.ts';
import { RoomError, roomAccount, roomMedia, roomMembership, roomSeed, roomSocket, type RoomAccess } from './room.ts';
import type { ObjectCompiler } from './relay.ts';
import { mediaWorker, workerClient } from './worker-client.ts';
import type { ModelsWorker } from './models/align.ts';
import type { ModelsAnswer, ModelsAsk, ModelsInit } from './models/worker.ts';
import type { NewCourseOptions } from '@elabora/core/commands/new-course';

// The browser engine in a Worker (D103): one module a Worker. The page opens it, then speaks the
// engine's protocol to it by messages. One tab holds a module at a time (Web Locks): a second one is
// told the module is open elsewhere, and writes nothing. A copy the browser does not hold (a first
// opening, or what the browser erased) is taken from the room.

export type WorkerOpen = RoomAccess & {
  kind: 'open';
  // The copy as the room would give it, kept when the browser holds none (tests, a module tried
  // without an account); without it, the room gives it.
  seed?: { link: CopyLink; confirmed: [string, FileContent][] };
  services?: Service[];
  // The media Worker's script, which the app serves beside this one (D106): with it, the media service
  // may be had; the AAC encoder's address, for a browser without its own (D107, D135).
  mediaWorker?: string;
  aacEncoder?: string;
  // The models Worker's script, onnxruntime-web's ESM build and the folder of its wasm, all served by
  // the app, and the models' origin (C110: the page's meta elabora-models): with the media Worker, the
  // align service may be had (D114).
  modelsWorker?: string;
  ort?: string;
  ortWasm?: string | { mjs: string; wasm: string };
  models?: string;
  // The folder where the app serves the local voices' catalogue (voices.json and the voices'
  // embeddings, @elabora/node's voices/pocket-tts/): with the models Worker, the voices service may be
  // had. voiceStandIn: tones in Pocket TTS's place, for routine checks, never a course's voice.
  voices?: string;
  voiceStandIn?: boolean;
  // What Elabora's server hears (GET /v1 services.transcribe): with it, the transcribe service may be had.
  transcription?: ServerTranscriber;
  // No connection to the room: nothing is sent nor taken (an example kept on this device, a test).
  offline?: boolean;
  // The account signed in (its id), as the window last read it: a team's copy this browser keeps opens
  // only for the account it was made for, and only as this project's copy. Without it, the copy of a
  // team's project asks the hosting who is signed in first (and does not open when that cannot be
  // known); an offline copy is not asked.
  account?: string;
  // A project just made in the window (« Nouveau module »): its first files, written as its first
  // change when it has no course yet (create_course, D112).
  newCourse?: NewCourseOptions;
};

export type WorkerAnswer =
  | { kind: 'opened'; taken: boolean } // taken: the copy came from the room now
  // Another tab holds the module: this one shows it is open there.
  | { kind: 'held' }
  // Nothing kept for this copy, offline, and no seed.
  | { kind: 'missing' }
  // code E_COPY_OTHER_ACCOUNT: the copy kept here was made for another account (the window may erase it,
  // forgetCopies, then open again); E_COPY_NOT_THIS_PROJECT: it names another team or project;
  // E_COPY_ACCOUNT_UNKNOWN: who is signed in could not be known (signed out, or the hosting unreached).
  // None of them opened it, nor sent anything of it.
  | { kind: 'failed'; message: string; code?: string };

const scope = self as unknown as { onmessage: ((event: MessageEvent) => void) | null; postMessage(message: WorkerAnswer | ResponseMessage | EventMessage, transfer?: Transferable[]): void };
// A response whose result is a medium's bytes (readMedium) gives them, not a copy.
const answer = (response: ResponseMessage) => {
  const bytes = (response as { result?: { bytes?: unknown } }).result?.bytes;
  scope.postMessage(response, bytes instanceof Uint8Array && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? [bytes.buffer as ArrayBuffer] : []);
};
const never = (): RoomSocket => ({ readyState: 0, send() {}, close() {}, addEventListener() {} });

let session: BrowserSession | null = null;
let objects: (() => Promise<ObjectCompiler>) | undefined;
let source: MediaSource | undefined;

// Media the app holds by hash (the examples it ships, which a copy opened offline does not carry):
// given by the app's Worker as it loads, like provideObjects. A medium is taken from what the copy
// kept, else from this source, else from the team's, and checked against its hash before it is kept.
export function provideMedia(get: MediaSource): void {
  source = get;
}

// How free objects are compiled for the relay's frames (D117): the app's Worker, which imports this
// one, gives it as it loads, before the page's open message. It is called at the first object a page
// asks for, once (again only if it failed): a module without a free object loads nothing.
export function provideObjects(load: () => Promise<ObjectCompiler>): void {
  let loading: Promise<ObjectCompiler> | null = null;
  objects = () => (loading ??= load().catch((error: unknown) => { loading = null; throw error; }));
}
// A request and the files it names (D108): `attachments`, by token, beside the message.
type Envelope = RequestMessage & { attachments?: Record<string, Blob> };
const waiting: { message: RequestMessage; ports: readonly MessagePort[]; attachments: Map<string, Blob> }[] = [];

scope.onmessage = ({ data, ports }: MessageEvent<WorkerOpen | Envelope>) => {
  if (data.kind === 'open') {
    open(data).catch((error: unknown) => scope.postMessage({ kind: 'failed', message: error instanceof Error ? error.message : String(error), ...(typeof (error as { code?: unknown }).code === 'string' ? { code: (error as { code: string }).code } : {}) }));
    return;
  }
  const { attachments: given, ...message } = data;
  const attachments = new Map(Object.entries(given ?? {}).filter((entry): entry is [string, Blob] => entry[1] instanceof Blob));
  if (session) void session.handle(message, ports, attachments).then(answer);
  else waiting.push({ message: message as RequestMessage, ports, attachments });
};

// The models Worker, when the page gives all it needs.
export const MODELS_IDLE_MS = 60_000;

function modelsOf({ modelsWorker, ort, ortWasm, models }: WorkerOpen): { worker: ModelsWorker; base: string } | null {
  if (!modelsWorker || !ort || !ortWasm || !models) return null;
  const at = (url: string) => new URL(url, self.location.href).href;
  const wasm = typeof ortWasm === 'string' ? at(ortWasm) : { mjs: at(ortWasm.mjs), wasm: at(ortWasm.wasm) };
  // Stopped after a minute with neither a line said nor words timed: a language's models take 1 to
  // 2 GB, given back while the author does something else (the desktop frees them after two).
  return { worker: workerClient<ModelsInit, ModelsAsk, ModelsAnswer>(at(modelsWorker), { ort: at(ort), wasm }, (error) => ({ error }), { idleMs: MODELS_IDLE_MS }), base: models };
}

// The copy's key in the browser's storage: its team and project.
const keyOf = ({ team, project }: RoomAccess): string => `${team}.${project}`;

const refused = (code: string, message: string) => Object.assign(new Error(message), { code });
// Why a copy this browser kept is not opened for this request, or null (it is). Its link is what the
// storage says, which any script of the origin may have written: its team and project must be the
// request's (the room it joins is taken from them), its person the account signed in.
async function keptRefusal(link: CopyLink, request: WorkerOpen): Promise<Error | null> {
  if (link.team !== request.team || link.project !== request.project) return refused('E_COPY_NOT_THIS_PROJECT', 'The copy this browser keeps under this project names another one: it is not opened.');
  if (request.offline) return null;
  let account = request.account;
  if (!account) {
    try {
      account = await roomAccount(request);
    } catch (error) {
      return refused('E_COPY_ACCOUNT_UNKNOWN', error instanceof RoomError && error.status === 401 ? 'No one is signed in: the copy this browser keeps is not opened.' : 'Who is signed in could not be known: the copy this browser keeps is not opened.');
    }
  }
  return link.person.id === account ? null : refused('E_COPY_OTHER_ACCOUNT', 'The copy this browser keeps of this project was made for another account: it is not opened.');
}

async function open(request: WorkerOpen): Promise<void> {
  const key = keyOf(request);
  await navigator.locks.request(`elabora-copy:${key}`, { ifAvailable: true }, async (lock) => {
    if (!lock) { scope.postMessage({ kind: 'held' }); return; }
    // What only this browser holds (the changes waiting) is kept for good where the browser allows it.
    // No browser's Worker has persist today: the window asks it (D138); asked here should one gain it.
    await navigator.storage.persist?.().catch(() => false);
    const online = !request.offline;
    const options = {
      ...(online ? { remote: roomMedia(request), membership: roomMembership(request) } : {}),
      ...(source ? { source } : {}),
      onError: (error: unknown) => scope.postMessage({ kind: 'event', event: { type: 'error', context: 'keeping the copy in the browser', message: error instanceof Error ? error.message : String(error) } }),
      // Erased by another page (a sign-out): the session ends, nothing more is sent nor kept.
      erased: async () => {
        scope.postMessage({ kind: 'event', event: { type: 'error', code: 'E_COPY_ERASED', context: 'keeping the copy in the browser', message: 'This browser erased the module\'s copy: the module closes.' } });
        await session?.close();
      }
    };
    // What the browser kept is checked before anything of it is used; a seed is the window's own.
    let store = await openIdbCopy(key, options);
    if (store) {
      const refusal = await keptRefusal(store.link, request);
      if (refusal) { store.close(); throw refusal; }
    } else if (request.seed) store = await openIdbCopy(key, { ...options, seed: { link: request.seed.link, confirmed: new Map(request.seed.confirmed) } });
    let taken = false;
    if (!store && online) {
      store = await openIdbCopy(key, { ...options, seed: await roomSeed(request) });
      taken = true;
    }
    if (!store) { scope.postMessage({ kind: 'missing' }); return; }
    const opened = await openCopy({ id: `cloud:${key}`, store, api: request.api, connect: online ? roomSocket : never, ...(request.services ? { services: request.services } : {}), ...(objects ? { objects } : {}), ...(request.mediaWorker ? { media: mediaWorker(new URL(request.mediaWorker, self.location.href).href, request.aacEncoder ? { aacEncoder: new URL(request.aacEncoder, self.location.href).href } : {}) } : {}), ...(modelsOf(request) ? { models: modelsOf(request)! } : {}), ...(request.transcription ? { transcription: request.transcription } : {}), ...(request.voices ? { voices: { catalogue: new URL(request.voices, self.location.href).href, ...(request.voiceStandIn ? { standIn: true } : {}) } } : {}) });
    session = opened;
    opened.subscribe((message) => scope.postMessage(message));
    if (request.newCourse) await opened.run('create_course', request.newCourse);
    scope.postMessage({ kind: 'opened', taken });
    for (const { message, ports, attachments } of waiting.splice(0)) void opened.handle(message, ports, attachments).then(answer);
    // Held until the session closes. Its storage is let go as it closes, before its answer to close goes:
    // the window ends the Worker on that answer, and a database an ended Worker did not close stays held
    // (by Firefox, for seconds), which an erasing would wait for.
    const kept = store;
    await new Promise<void>((resolve) => opened.subscribe(({ event }) => { if (event.type === 'closed') { kept.close(); resolve(); } }));
  });
}
