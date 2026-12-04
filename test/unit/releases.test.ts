import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../helpers.ts';

test('Sampo prepares the core release train and preserves the existing changelog', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'elabora-sampo-'));
  const write = (file: string, value: unknown) => { const target = path.join(directory, file); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`); };
  try {
    const packages = ['format', 'player', 'fonts', 'core', 'node', 'engine', 'cli'];
    write('package.json', { name: 'elabora', private: true, version: '0.1.0' });
    fs.writeFileSync(path.join(directory, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
    for (const name of packages) write(`packages/${name}/package.json`, { name: `@elabora/${name}`, version: '0.1.0', ...(name === 'core' ? { dependencies: { '@elabora/format': 'workspace:*' } } : {}) });
    fs.mkdirSync(path.join(directory, '.sampo/changesets'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, '.sampo/config.toml'), path.join(directory, '.sampo/config.toml'));
    fs.writeFileSync(path.join(directory, 'CHANGELOG.md'), '# Changelog\n\nRelease history.\n\n## 0.1.0\n- Existing history.\n');
    fs.writeFileSync(path.join(directory, '.sampo/changesets/fix.md'), '---\nnpm/@elabora/core: patch (Fixed)\n---\n\nPreserve the narration when importing.\n');
    const git = (...args: string[]) => execFileSync('git', args, { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'] });
    git('init', '--initial-branch=main'); git('config', 'user.email', 'test@example.invalid'); git('config', 'user.name', 'Test'); git('add', '.'); git('-c', 'commit.gpgsign=false', 'commit', '-m', 'fixture');
    // Sampo reads the branch from SAMPO_RELEASE_BRANCH, then GITHUB_REF_NAME, then git: on a pull request's
    // run the runner's GITHUB_REF_NAME is "<n>/merge" and would hide the fixture's own branch. The release
    // guard (a release leaves only from the configured branch) is the fixture's, so the branch is named.
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules/sampo/bin/sampo.js'), 'release'], { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, SAMPO_RELEASE_BRANCH: 'main' } });
    const read = (file: string) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
    assert.equal(read('package.json').version, '0.1.1');
    for (const name of packages) assert.equal(read(`packages/${name}/package.json`).version, '0.1.1');
    assert.equal(read('packages/core/package.json').dependencies['@elabora/format'], 'workspace:*', 'the workspace protocol stays: the lockfile needs no change');
    assert.equal(fs.existsSync(path.join(directory, 'package-lock.json')), false);
    assert.ok(fs.readFileSync(path.join(directory, 'CHANGELOG.md'), 'utf8').includes('Existing history.'));
    assert.equal(fs.existsSync(path.join(directory, '.sampo/changesets/fix.md')), false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('release notes beyond GitHub\'s limit are cut at a whole line, with a link to the whole changelog', async () => {
  const { releaseNotes, NOTES_LIMIT } = await import('../../scripts/release-notes.ts');
  const link = 'https://github.com/owner/repo/blob/v1.0.0/CHANGELOG.md';
  const short = '## 1.0.0\n\n- One change.\n';
  assert.equal(releaseNotes(short, link), short);
  const lines = Array.from({ length: 3000 }, (_, index) => `- Change ${index}: ${'word '.repeat(10)}`);
  const long = `## 1.0.0\n\n${lines.join('\n')}\n`;
  assert.ok(long.length > NOTES_LIMIT);
  const notes = releaseNotes(long, link);
  assert.ok(notes.length <= NOTES_LIMIT);
  assert.ok(notes.endsWith(`The full list of changes is in [CHANGELOG.md](${link}).\n`));
  const kept = notes.split('\n\n…\n\n')[0]!;
  assert.ok(long.startsWith(`${kept}\n`), 'only whole lines are kept');
});
