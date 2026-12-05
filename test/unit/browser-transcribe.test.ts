import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openCopy, type BrowserSession } from '@elabora/engine/browser/session';
import { memoryCopy } from '@elabora/engine/browser/store';
import type { TranscriberView } from '@elabora/node/transcribe/types';
import { importNarration } from '@elabora/node/narration/audio';
import { readProjectFiles } from '@elabora/node/project-reader';
import { copyExample } from '../helpers.ts';
import { hasFfmpeg, narrate, toneM4a } from '../narration.ts';
import { Room } from '../sync/room.ts';

// A browser's transcribe service (D46 in a browser): a line's recording heard by Elabora's server, once the copy's
// changes are placed; the line's text written from it with its own apostrophes, as the desktop writes it.

const NO_FFMPEG = !hasFfmpeg() && 'ffmpeg is not installed';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'elabora-browser-transcribe-'));
const closing: (() => Promise<unknown>)[] = [];
const fetched = globalThis.fetch;
after(async () => { globalThis.fetch = fetched; for (const close of closing) await close().catch(() => {}); fs.rmSync(temp, { recursive: true, force: true }); });

const ask = async <T>(session: BrowserSession, type: string, params: unknown): Promise<T> => {
  const answer = await session.handle({ kind: 'request', id: type, type, params });
  if (!answer.ok) throw Object.assign(new Error(answer.error.message), answer.error);
  return answer.result as T;
};

// The hosting's builds routes as the browser calls them: a transcript job asked, read twice, then done.
function server(heard: string) {
  const asked: Record<string, unknown>[] = [];
  let reads = 0;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const where = new URL(String(url));
    assert.equal(init?.credentials, 'include');
    assert.match(where.pathname, /^\/v1\/teams\/tm_test\/projects\/prj_test\/builds/);
    if (init?.method === 'POST') {
      asked.push(JSON.parse(String(init.body)));
      return Response.json({ job: { id: 'a'.repeat(32), state: 'requested' } }, { status: 202 });
    }
    reads++;
    const done = reads > 1;
    return Response.json({ job: { id: 'a'.repeat(32), state: done ? 'done' : 'running', ...(done ? { result: { ok: true, transcript: { text: heard, words: [{ text: 'Ni', start: 0, end: 0.4 }], transcriber: 'parakeet-tdt-0.6b-v3@8f23f0c int8', duration: 2 } } } : {}) } });
  }) as typeof fetch;
  return asked;
}

test('a browser hears a line\'s recording by the server: the text beside the line\'s, then written, the line\'s apostrophes kept', { skip: NO_FFMPEG }, async () => {
  const dir = copyExample();
  narrate(dir, 'accueil', [
    { id: 'l1', text: 'Bonjour, voici le ticket de Marc.', seconds: 1, speaker: 'marc' },
    { id: 'l2', text: 'Ni l’imprimante, ni le partage ne marchent.', step: 2, speaker: 'marc' }
  ], { speakers: [{ id: 'marc', name: 'Marc' }] });
  const file = path.join(temp, `prise-${crypto.randomUUID()}.m4a`);
  toneM4a(file, 2, 523);
  await importNarration(dir, { screen: 'accueil', line: 'l2', file, trim: false });
  const room = new Room(readProjectFiles(dir).files);
  const store = memoryCopy({ link: { team: 'tm_test', project: 'prj_test', client: 'cbrowser', person: { id: 'acc_bea', name: 'Béa' }, head: room.head, epoch: null, waiting: [], journal: 0 }, confirmed: room.files });
  const copy = await openCopy({ id: 'cloud:tm_test.prj_test', store, api: 'https://api.test', connect: room.connect, backoff: [20], services: ['transcribe'], transcription: { model: 'parakeet-tdt-0.6b-v3@8f23f0c int8', languages: ['fr', 'en'] } });
  closing.push(() => copy.close());

  const view = await ask<TranscriberView>(copy, 'transcribers', { language: 'fr' });
  assert.deepEqual([view.local?.installed, view.local?.size, view.server, view.elevenlabs], [true, 0, true, false], 'nothing to download');
  assert.equal((await ask<TranscriberView>(copy, 'transcribers', { language: 'ja' })).local, null);

  // A change of the copy is placed first: the server reads the line's audio in the room as it is then.
  await ask(copy, 'run', { command: 'update_screen', args: { id: 'accueil', title: 'Avant' } });
  const asked = server('Ni l\'imprimante, ni le partage de fichiers ne marchent.');
  const heard = await ask<{ before: string; transcript: { text: string; service: string }; audioHash: string }>(copy, 'transcribeLine', { screen: 'accueil', line: 'l2', language: 'fr' });
  assert.deepEqual(asked.map(({ seconds: _, ...rest }) => rest), [{ kind: 'transcript', head: room.head, path: 'assets/narration/fr/accueil/l2.m4a', language: 'fr' }]);
  assert.ok((asked[0]!.seconds as number) > 1.5 && (asked[0]!.seconds as number) < 2.5, 'its length, for the count');
  assert.equal(copy.cloud?.pending, 0);
  assert.deepEqual([heard.before, heard.transcript.text, heard.transcript.service], ['Ni l’imprimante, ni le partage ne marchent.', 'Ni l’imprimante, ni le partage de fichiers ne marchent.', 'server']);

  // Written from the text given: the server is not asked again. Joined to the change before it (the line's recording, in
  // the window), ⌘Z takes both back as one step, and ⇧⌘Z gives both again.
  const before = await ask<{ change: { id: string } }>(copy, 'run', { command: 'update_screen', args: { id: 'accueil', title: 'Prise' } });
  await ask(copy, 'run', { command: 'set_narration_text_from_audio', args: { screen: 'accueil', line: 'l2', text: heard.transcript.text, audioHash: heard.audioHash }, joins: before.change.id });
  assert.equal(asked.length, 1);
  const textOf = async () => (await ask<{ lines: { id: string; text: string }[] }>(copy, 'narration', { screen: 'accueil', language: 'fr' })).lines.find((each) => each.id === 'l2')?.text;
  const titleOf = async () => (await ask<{ data: { title?: string } }>(copy, 'readScreen', { screen: 'accueil' })).data.title;
  assert.deepEqual([await titleOf(), await textOf()], ['Prise', 'Ni l’imprimante, ni le partage de fichiers ne marchent.']);
  await ask(copy, 'undo', {});
  assert.deepEqual([await titleOf(), await textOf()], ['Avant', 'Ni l’imprimante, ni le partage ne marchent.']);
  await ask(copy, 'redo', {});
  assert.deepEqual([await titleOf(), await textOf()], ['Prise', 'Ni l’imprimante, ni le partage de fichiers ne marchent.']);
  // Without one, the server is asked.
  const again = server('Le partage marche.');
  const written = await ask<{ result: { text: string } }>(copy, 'run', { command: 'set_narration_text_from_audio', args: { screen: 'accueil', line: 'l2' } });
  assert.equal(written.result.text, 'Le partage marche.');
  assert.equal(again.length, 1);

  // Refused before anything is sent: a generated voice, a translation, a language the server does not hear.
  const refused = async (type: string, params: unknown, code: string) => assert.rejects(ask(copy, type, params), (error: { code?: string }) => error.code === code);
  await refused('transcribeLine', { screen: 'accueil', line: 'l1' }, 'E_NARRATION_GENERATED');
  await refused('transcribeLine', { screen: 'accueil', line: 'l2', language: 'en' }, 'E_NARRATION_LANGUAGE');
  assert.equal(again.length, 1);

  // The month's hours used up: said as the server says it.
  globalThis.fetch = (async () => Response.json({ error: { code: 'quota', message: 'This month\'s 20 hours of audio are used.' } }, { status: 429 })) as typeof fetch;
  await refused('transcribeLine', { screen: 'accueil', line: 'l2' }, 'E_TRANSCRIBE_QUOTA');
});

// A file the author chose, before its line is written (« Nouvelle réplique depuis un fichier audio… »): heard as it is, as
// the desktop hears it, not the line's audio encoded again with its silence cut, where a word said softly at its end is lost.
test('a browser sends a recording the author chose as it is, and gives back what the server heard in it', async () => {
  const dir = copyExample();
  const room = new Room(readProjectFiles(dir).files);
  const store = memoryCopy({ link: { team: 'tm_test', project: 'prj_test', client: 'cbrowser3', person: { id: 'acc_bea', name: 'Béa' }, head: room.head, epoch: null, waiting: [], journal: 0 }, confirmed: room.files });
  const copy = await openCopy({ id: 'cloud:tm_test.prj_test', store, api: 'https://api.test', connect: room.connect, backoff: [20], services: ['transcribe'], transcription: { model: 'parakeet-tdt-0.6b-v3@8f23f0c int8', languages: ['fr', 'en'] } });
  closing.push(() => copy.close());
  const bytes = new TextEncoder().encode('the take as chosen, its quiet end kept');
  const sent: { path: string; query: Record<string, string>; body: string; type: string | null }[] = [];
  let reads = 0;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const where = new URL(String(url));
    assert.equal(init?.credentials, 'include');
    if (init?.method === 'POST') {
      sent.push({ path: where.pathname, query: Object.fromEntries(where.searchParams), body: await (init.body as Blob).text(), type: new Headers(init.headers).get('content-type') });
      return Response.json({ job: { id: 'b'.repeat(32), state: 'requested' } }, { status: 202 });
    }
    assert.equal(where.pathname, `/v1/teams/tm_test/projects/prj_test/builds/${'b'.repeat(32)}`);
    reads++;
    return Response.json({ job: { id: 'b'.repeat(32), state: 'done', result: { ok: true, transcript: { text: 'Merci beaucoup. À demain.', words: [], transcriber: 'parakeet-tdt-0.6b-v3@8f23f0c int8', duration: 4 } } } });
  }) as typeof fetch;
  const token = 'elabora-file:7/Rue des Sabots.m4a';
  const answer = await copy.handle({ kind: 'request', id: 'r', type: 'transcribeRecording', params: { file: token, language: 'fr', install: true } }, [], new Map([[token, new Blob([bytes], { type: 'audio/mp4' })]]));
  assert.ok(answer.ok, answer.ok ? '' : answer.error.message);
  assert.deepEqual([(answer.result as { text: string; service: string }).text, (answer.result as { service: string }).service, reads], ['Merci beaucoup. À demain.', 'server', 1]);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  assert.deepEqual(sent, [{ path: '/v1/teams/tm_test/projects/prj_test/recordings', query: { sha256, language: 'fr', name: 'Rue des Sabots.m4a' }, body: 'the take as chosen, its quiet end kept', type: 'audio/mp4' }]);

  // Refused before anything is sent: a language the server does not hear.
  const ja = await copy.handle({ kind: 'request', id: 'j', type: 'transcribeRecording', params: { file: token, language: 'ja' } }, [], new Map([[token, new Blob([bytes])]]));
  assert.equal(!ja.ok && ja.error.code, 'E_TRANSCRIBE_LANGUAGE');
  assert.equal(sent.length, 1);
});

test('a browser without the server\'s transcription says it is not here', async () => {
  const dir = copyExample();
  const room = new Room(readProjectFiles(dir).files);
  const store = memoryCopy({ link: { team: 'tm_test', project: 'prj_test', client: 'cbrowser2', person: { id: 'acc_bea', name: 'Béa' }, head: room.head, epoch: null, waiting: [], journal: 0 }, confirmed: room.files });
  const copy = await openCopy({ id: 'cloud:tm_test.prj_test', store, api: 'https://api.test', connect: room.connect, backoff: [20], services: ['transcribe'] });
  closing.push(() => copy.close());
  await assert.rejects(ask(copy, 'transcribers', {}), (error: { code?: string }) => error.code === 'E_NOT_HERE');
});
