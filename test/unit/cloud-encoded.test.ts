import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { readProjectFiles } from '@elabora/node/project-reader';
import { writeLink, type ProjectLink } from '@elabora/node/cloud/link';
import { renditionsDir } from '@elabora/node/media/renditions';
import { narrationCacheDir } from '@elabora/node/narration/tracks';
import { withEncoded } from '@elabora/node/cloud/encoded';
import { copyExample } from '../helpers.ts';

// What ffmpeg encodes, shared by a linked folder's builds with the team's builds service (D142), against a server of this
// file that keeps each entry once (the first bytes stay): taken before a build and checked, given after, built again
// when another wrote other bytes first; nothing at all for a folder not linked, a server without the service, another
// account than the link's, or a copy held.
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'elabora-cloud-encoded-'));
process.env.ELABORA_DATA_DIR = path.join(work, 'data');
const keyFile = path.join(work, 'key');
fs.writeFileSync(keyFile, `eas_${'a'.repeat(43)}`, { mode: 0o600 });
process.env.ELABORA_CLOUD_KEY_FILE = keyFile;

const sha = (bytes: Buffer | string) => crypto.createHash('sha256').update(bytes).digest('hex');
const entries = new Map<string, Buffer>(); // kind/name → the first bytes given
const asked: string[] = [];
let account = 'acc_ada';
let builds = true; // the server has a builds service
let corrupt = false; // the server gives bytes that are not their SHA-256
let before: ((key: string) => void) | null = null; // what another writer does just before a PUT
const server = http.createServer(async (request, response) => {
  const url = request.url ?? '';
  asked.push(`${request.method} ${url.replace(/\/[0-9a-f]{32}[^/]*$/, '/…')}`);
  const answer = (status: number, body: unknown) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(body)); };
  if (url === '/v1/account') return answer(200, { account: { id: account, handle: 'ada', displayName: 'Ada' } });
  const route = /^\/v1\/teams\/tm_test\/projects\/prj_test\/encoded(?:\/(media|narration)\/([^/]+))?$/.exec(url);
  if (!route) return answer(404, { error: { code: 'no-route', message: 'No such route.' } });
  if (!builds) return answer(501, { error: { code: 'no-builds', message: 'This server builds nothing.' } });
  const key = `${route[1]}/${route[2]}`;
  if (!route[1]) return answer(200, { entries: [...entries].map(([each, bytes]) => ({ kind: each.split('/')[0], name: each.split('/')[1], size: bytes.length, sha256: sha(bytes) })) });
  if (request.method === 'GET') {
    const bytes = entries.get(key);
    if (!bytes) return answer(404, { error: { code: 'no-entry', message: 'No such entry.' } });
    response.writeHead(200, { 'content-type': 'application/octet-stream' });
    return response.end(corrupt ? Buffer.from('not these bytes') : bytes);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const body = Buffer.concat(chunks);
  if (sha(body) !== request.headers['x-sha256']) return answer(422, { error: { code: 'digest-mismatch', message: 'Not its SHA-256.' } });
  before?.(key);
  const there = entries.get(key);
  if (there) return answer(200, { stored: false, sha256: sha(there) });
  entries.set(key, body);
  return answer(200, { stored: true });
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); fs.rmSync(work, { recursive: true, force: true }); });

// A folder of the example, linked to the project for Ada, and the names the core would give its cached files.
function linked(person = 'acc_ada'): { dir: string; media: string; narration: string; rendition: (master: number, bytes: string) => string; track: (n: number, bytes: string) => string } {
  const dir = copyExample();
  const link: ProjectLink = { format: 'elabora-cloud-project/1', api, team: 'tm_test', project: 'prj_test', client: 'cdesk', person: { id: person, name: 'Ada' }, head: 0, epoch: null, confirmed: {}, waiting: [], journal: 0 };
  writeLink(dir, link);
  const masters = [...readProjectFiles(dir).files.values()].flatMap((file) => (file.kind === 'binary' && file.hash ? [file.hash.slice(7, 39)] : []));
  const media = renditionsDir(dir);
  const narration = narrationCacheDir(dir);
  const write = (folder: string, name: string, bytes: string) => { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, name), bytes); return name; };
  return {
    dir, media, narration,
    rendition: (master, bytes) => write(media, `${masters[master]}-medium-0123456789ab.webp`, bytes),
    track: (n, bytes) => write(narration, `${String(n).repeat(32).slice(0, 32)}.m4a`, bytes)
  };
}
const reset = () => { entries.clear(); asked.length = 0; account = 'acc_ada'; builds = true; corrupt = false; before = null; };

test('a folder not linked to a project of a team asks nothing: the build runs as it did', async () => {
  reset();
  const dir = copyExample();
  let runs = 0;
  const result = await withEncoded(dir, async () => { runs++; return { ok: true }; });
  assert.deepEqual([result.ok, runs, asked], [true, 1, []]);
});

test('this computer first: what the build encoded is given once, renditions of masters the project no longer has and files that are no entry are not; a warm cache gives nothing again', async () => {
  reset();
  const place = linked();
  const name = place.rendition(0, 'rendue ici');
  const track = place.track(1, 'piste ici');
  fs.writeFileSync(path.join(place.media, `${'f'.repeat(32)}-medium-0123456789ab.webp`), 'un master parti');
  fs.writeFileSync(path.join(place.media, 'hashes.json'), '{}');
  let runs = 0;
  await withEncoded(place.dir, async () => { runs++; return { ok: true }; });
  assert.equal(runs, 1);
  assert.deepEqual([...entries.keys()].sort(), [`media/${name}`, `narration/${track}`]);
  assert.equal(entries.get(`media/${name}`)!.toString(), 'rendue ici');
  asked.length = 0;
  await withEncoded(place.dir, async () => ({ ok: true }));
  assert.deepEqual(asked.filter((each) => each.startsWith('PUT') || each.startsWith('GET /v1/teams/tm_test/projects/prj_test/encoded/')), [], 'nothing taken nor given again');
});

test('the service first: an entry here with other bytes is replaced before the build, which reads the cache\'s; one of another preset than the build\'s is not taken', async () => {
  reset();
  const place = linked();
  const name = place.rendition(0, 'encodée ici, autrement');
  entries.set(`media/${name}`, Buffer.from('encodée par le service'));
  const other = name.replace('-medium-', '-low-');
  entries.set(`media/${other}`, Buffer.from('une autre qualité'));
  let seen = '';
  await withEncoded(place.dir, async () => { seen = fs.readFileSync(path.join(place.media, name), 'utf8'); return { ok: true }; }, { preset: 'medium' });
  assert.equal(seen, 'encodée par le service');
  assert.equal(fs.existsSync(path.join(place.media, other)), false, 'another preset: left to the builds that use it');
  assert.deepEqual(fs.readdirSync(place.media).filter((file) => file.startsWith('.part')), [], 'no part left');
});

test('another wrote first while this build encoded: its bytes are taken and the package built again with them, once', async () => {
  reset();
  const place = linked();
  let name = '';
  before = (key) => { if (key === `media/${name}`) entries.set(key, Buffer.from('écrit ailleurs')); };
  const seen: string[] = [];
  const result = await withEncoded(place.dir, async () => {
    if (!name) name = place.rendition(1, 'encodée ici');
    seen.push(fs.readFileSync(path.join(place.media, name), 'utf8'));
    return { ok: true };
  });
  assert.equal(result.ok, true);
  assert.deepEqual(seen, ['encodée ici', 'écrit ailleurs'], 'built again, with the first bytes');
});

test('nothing is shared under another account than the link\'s, by a server without a builds service, from bytes that are not their SHA-256, or for a copy held', async () => {
  reset();
  account = 'acc_bea';
  const place = linked();
  place.rendition(0, 'à Ada');
  await withEncoded(place.dir, async () => ({ ok: true }));
  assert.deepEqual(asked, ['GET /v1/account'], 'another account: only who is signed in');

  reset();
  builds = false;
  await withEncoded(place.dir, async () => ({ ok: true }));
  assert.equal(entries.size, 0);
  assert.ok(!asked.some((each) => each.startsWith('PUT')), 'no builds service: nothing given');

  reset();
  const name = place.rendition(0, 'gardée ici');
  entries.set(`media/${name}`, Buffer.from('celle du cache'));
  corrupt = true;
  let runs = 0;
  await withEncoded(place.dir, async () => { runs++; return { ok: true }; });
  assert.equal(fs.readFileSync(path.join(place.media, name), 'utf8'), 'gardée ici', 'bytes that are not their SHA-256 are not kept');
  assert.equal(runs, 1);
  assert.deepEqual(fs.readdirSync(place.media).filter((file) => file.startsWith('.part')), []);

  reset();
  await withEncoded(place.dir, async () => ({ ok: true }), { skip: true });
  assert.deepEqual(asked, [], 'a copy held: nothing asked');
});
