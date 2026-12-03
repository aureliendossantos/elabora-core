import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { CloudClient, segment } from './client.ts';
import { requireCredential } from './credentials.ts';
import { readLink } from './link.ts';
import { projectsApi } from './projects.ts';
import { readProjectFiles } from '../project-reader.ts';
import { renditionsDir } from '../media/renditions.ts';
import { narrationCacheDir } from '../narration/tracks.ts';

// What ffmpeg encodes for a package, shared with the team's builds service (D142): ffmpeg does not write the same bytes
// on every processor (AAC, x264, WebP), so a computer and the service take what the other encoded first, and a package
// is the same wherever it is built. The cache's entries are the core's own cached files, under the names the core gives
// them from their inputs alone (media/renditions.ts, narration/tracks.ts): a rendition by its master and its preset,
// kept by the team; a narration track by its lines, kept by the project. An entry is written once: whoever encoded
// other bytes takes the first ones, and builds again with them.
//
// It does nothing (no request) for a folder not linked to a project of a team, and nothing more than one answer for a
// server that has no builds service: its routes answer 501 (or 404 on a server older than them), and the build goes on
// as it did. Nothing of a copy linked for another account than the one signed in goes under this session.

export type EncodedKind = 'media' | 'narration';
// The names the hosting accepts as entries: the core's cached files, nothing else of its folders (an index, a part).
const NAMES: Record<EncodedKind, RegExp> = {
  media: /^[0-9a-f]{32}-(?:high|medium|low)-[0-9a-f]{12}\.[a-z0-9]{2,5}$/,
  narration: /^[0-9a-f]{32}\.(?:m4a|json|mouth|vtt)$/
};
const KINDS: readonly EncodedKind[] = ['media', 'narration'];
// An entry is sent in one request: larger ones stay this computer's (the service encodes its own).
export const ENCODED_MAX_BYTES = 100 * 1024 * 1024;
const LIST_MS = 15_000;
const FILE_MS = 180_000;
// What this computer knows of the bytes it holds (size, mtime → SHA-256), so that a warm cache is not hashed again at
// every build.
const INDEX = '.shared-index.json';

export interface EncodedEntry { kind: EncodedKind; name: string; size: number; sha256: string }
export interface EncodedSync {
  // The entries the cache held as this build began, now in this computer's cache.
  readonly taken: number;
  // Gives the cache what this computer holds and it lacks (what the build encoded, or encoded before). replaced: an
  // entry another wrote first had other bytes, now taken here: the package is to be built again.
  give(): Promise<{ given: number; replaced: boolean }>;
}

const isEncodedName = (kind: EncodedKind, name: string): boolean => NAMES[kind].test(name);
// The preset a build uses when it is not asked one: the module's (course.json delivery.mediaQuality), else high.
function presetOf(root: string): string {
  try {
    const said = (JSON.parse(fs.readFileSync(path.join(root, 'course.json'), 'utf8')) as { delivery?: { mediaQuality?: unknown } }).delivery?.mediaQuality;
    return said === 'medium' || said === 'low' ? said : 'high';
  } catch {
    return 'high';
  }
}
const sha256OfFile = async (file: string): Promise<string> => {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
};

type Known = Record<string, { size: number; mtime: number; sha256: string }>;
class Index {
  readonly #file: string;
  #known: Known;
  constructor(dir: string) {
    this.#file = path.join(dir, INDEX);
    try { this.#known = JSON.parse(fs.readFileSync(this.#file, 'utf8')) as Known; } catch { this.#known = {}; }
  }
  async sha256(file: string): Promise<string | null> {
    let stat: fs.Stats;
    try { stat = fs.statSync(file); } catch { return null; }
    const name = path.basename(file);
    const known = this.#known[name];
    if (known && known.size === stat.size && known.mtime === stat.mtimeMs) return known.sha256;
    const sha256 = await sha256OfFile(file);
    this.#known[name] = { size: stat.size, mtime: stat.mtimeMs, sha256 };
    return sha256;
  }
  save(): void {
    try {
      fs.mkdirSync(path.dirname(this.#file), { recursive: true });
      fs.writeFileSync(this.#file, JSON.stringify(this.#known));
    } catch { /* a cache of hashes: computed again next time */ }
  }
}

async function eachLimit<T>(items: readonly T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) await run(items[next++]!); }));
}

/**
 * Takes what the shared cache holds for a linked folder's project into this computer's cache, before a build: an entry
 * missing here, or here with other bytes, is downloaded, checked against its SHA-256, then written in place. Null when
 * there is nothing to share: the folder not linked, no one signed in, another account signed in than the link's, a
 * server without a builds service, or the hosting unreached. A failure past the listing is null too: what was taken
 * stays (its bytes are the cache's), and the build goes on with what it has.
 */
export async function takeEncoded(root: string, { preset }: { preset?: string } = {}): Promise<EncodedSync | null> {
  const link = readLink(root);
  if (!link) return null;
  let api: string;
  let headers: Record<string, string>;
  try {
    api = projectsApi(link.api);
    headers = { Authorization: `Bearer ${requireCredential(api).token}` };
    // Who is signed in, in the same bound as the listing: a build never waits long on the hosting.
    const who = await fetch(`${api}/v1/account`, { headers: { ...headers, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(LIST_MS) });
    if (!who.ok || (await who.json() as { account?: { id?: unknown } }).account?.id !== link.person.id) return null;
  } catch {
    return null;
  }
  const base = `${api}/v1/teams/${segment(link.team)}/projects/${segment(link.project)}/encoded`;
  // Only the renditions of the preset this build uses (a project's other presets are taken by the builds that use them).
  const used = preset ?? presetOf(root);
  let entries: EncodedEntry[];
  try {
    const response = await fetch(base, { headers: { ...headers, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(LIST_MS) });
    if (!response.ok) return null;
    const listed = (await response.json() as { entries?: unknown }).entries;
    if (!Array.isArray(listed)) return null;
    entries = listed.filter((entry): entry is EncodedEntry => !!entry && KINDS.includes(entry.kind) && typeof entry.name === 'string' && isEncodedName(entry.kind, entry.name) && /^[0-9a-f]{64}$/.test(entry.sha256) && Number.isSafeInteger(entry.size));
  } catch {
    return null;
  }
  const dirs: Record<EncodedKind, string> = { media: renditionsDir(root), narration: narrationCacheDir(root) };
  const index = { media: new Index(dirs.media), narration: new Index(dirs.narration) };
  // The entries the cache holds, by kind and name: their SHA-256.
  const held = new Map(entries.map((entry) => [`${entry.kind}/${entry.name}`, entry.sha256]));

  // An entry's bytes from the cache, checked, then moved into place (never a part left under its name).
  const download = async (kind: EncodedKind, name: string, sha256: string): Promise<void> => {
    const response = await fetch(`${base}/${kind}/${name}`, { headers, redirect: 'error', signal: AbortSignal.timeout(FILE_MS) });
    if (!response.ok || !response.body) throw new Error(`${name}: ${response.status}`);
    fs.mkdirSync(dirs[kind], { recursive: true });
    const part = path.join(dirs[kind], `.part-${crypto.randomBytes(6).toString('hex')}`);
    try {
      await pipeline(Readable.fromWeb(response.body as import('node:stream/web').ReadableStream), fs.createWriteStream(part));
      if (await sha256OfFile(part) !== sha256) throw new Error(`${name}: not its SHA-256`);
      fs.renameSync(part, path.join(dirs[kind], name));
    } finally {
      fs.rmSync(part, { force: true });
    }
  };

  try {
    await eachLimit(entries.filter((entry) => entry.kind === 'narration' || entry.name.includes(`-${used}-`)), 4, async (entry) => {
      if (await index[entry.kind].sha256(path.join(dirs[entry.kind], entry.name)) === entry.sha256) return;
      await download(entry.kind, entry.name, entry.sha256);
    });
  } catch {
    index.media.save(); index.narration.save();
    return null;
  }
  index.media.save(); index.narration.save();

  return {
    taken: entries.length,
    async give() {
      // What this computer may give: the renditions of the project's masters as they are now, and its narration's
      // tracks (a folder of the project's own), less what the cache holds already.
      const masters = new Set([...readProjectFiles(root).files.values()].flatMap((file) => (file.kind === 'binary' && file.hash ? [file.hash.replace(/^sha256:/, '').slice(0, 32)] : [])));
      const candidates = KINDS.flatMap((kind) => {
        let names: string[] = [];
        try { names = fs.readdirSync(dirs[kind]); } catch { /* nothing cached */ }
        return names.filter((name) => isEncodedName(kind, name) && !held.has(`${kind}/${name}`) && (kind === 'narration' || masters.has(name.slice(0, 32)))).map((name) => ({ kind, name }));
      });
      let given = 0;
      let replaced = false;
      try {
        await eachLimit(candidates, 4, async ({ kind, name }) => {
          const file = path.join(dirs[kind], name);
          const size = fs.statSync(file).size;
          if (size > ENCODED_MAX_BYTES) return;
          const sha256 = await index[kind].sha256(file);
          if (!sha256) return;
          const response = await fetch(`${base}/${kind}/${name}`, {
            method: 'PUT', headers: { ...headers, 'X-Sha256': sha256, 'Content-Length': String(size), 'Content-Type': 'application/octet-stream' },
            body: Readable.toWeb(fs.createReadStream(file)) as ReadableStream, duplex: 'half', redirect: 'error', signal: AbortSignal.timeout(FILE_MS)
          } as RequestInit);
          if (response.status === 404 || response.status === 413) return; // not an entry here, or too large for one request
          if (!response.ok) throw new Error(`${name}: ${response.status}`);
          const written = await response.json() as { stored?: boolean; sha256?: string };
          if (written.stored) { given++; return; }
          // Another wrote it first: its bytes are the package's, here too.
          if (written.sha256 && written.sha256 !== sha256) { await download(kind, name, written.sha256); replaced = true; }
        });
      } catch { /* the rest is given at the next build */ }
      index.media.save(); index.narration.save();
      return { given, replaced };
    }
  };
}

/**
 * A build of a linked folder with the shared cache: taken before, given after, and built again once when the cache had
 * other bytes for what this build encoded. skip: share nothing (a copy held because its session ended or because it is
 * linked for another account).
 */
export async function withEncoded<T extends { ok: boolean }>(root: string, run: () => Promise<T>, { skip = false, preset }: { skip?: boolean; preset?: string } = {}): Promise<T> {
  const shared = skip ? null : await takeEncoded(root, preset ? { preset } : {});
  const result = await run();
  if (!shared || !result.ok) return result;
  const { replaced } = await shared.give();
  return replaced ? run() : result;
}
