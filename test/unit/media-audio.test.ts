import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { findMediaTools } from '@elabora/node/media/index';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lineSilence, silenceTrim } from '@elabora/core/media/audio';
import { wavBytes } from '@elabora/core/voice/wav';
import { withLineAudio } from '@elabora/node/narration/audio';

// A recorded line's silence cut by the core's rule (what both hosts follow, D143) as ffmpeg's silenceremove cuts it
// at the threshold the rule measured (both ends, 0.1 s kept): the same number of samples kept, on sounds that start
// sharply, fade in, sit on a noise floor under or over the threshold, or never rise above it.

const run = promisify(execFile);
const tools = await findMediaTools().catch(() => null);
const silence = (db: number) => `silenceremove=start_periods=1:start_threshold=${db}dB:start_silence=0.1,areverse,silenceremove=start_periods=1:start_threshold=${db}dB:start_silence=0.1,areverse`;
const SOUNDS: Record<string, string> = {
  sharp: 'if(between(t\\,1\\,2)\\,0.3*sin(2*PI*440*t)\\,0)|0',
  'fade in': 'if(between(t\\,0.8\\,2)\\,(t-0.8)*0.5*sin(2*PI*300*t)\\,0)|0',
  'quiet floor': '0.0005*(random(0)-0.5)+if(between(t\\,0.5\\,1.5)\\,0.2*sin(2*PI*200*t)\\,0)|0',
  'loud floor': '0.006*(random(0)-0.5)+if(between(t\\,0.5\\,1.5)\\,0.2*sin(2*PI*200*t)\\,0)|0',
  'stereo, one side': '0|if(between(t\\,0.4\\,0.9)\\,0.2*sin(2*PI*500*t)\\,0)',
  'under the threshold': 'if(between(t\\,0.3\\,0.6)\\,0.004*sin(2*PI*200*t)\\,0)|0'
};

const raw = async (source: string, filters: string[] = []) => {
  const { stdout } = await run(tools!.ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', `aevalsrc=${source}:s=48000:d=2.4`, ...filters, '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 26 });
  return new Float32Array(stdout.buffer, stdout.byteOffset, stdout.length / 4);
};

test('a line\'s silence: the core keeps the samples ffmpeg keeps', async (t) => {
  if (!tools) return t.skip('ffmpeg not found');
  for (const [name, source] of Object.entries(SOUNDS)) {
    const interleaved = await raw(source);
    const channels = [0, 1].map((c) => interleaved.filter((_, i) => i % 2 === c));
    const rule = lineSilence(channels, 48000);
    const kept = (await raw(source, ['-af', silence(rule.db)])).length / 2;
    const { start, end } = silenceTrim(channels, 48000);
    assert.equal(end - start, kept, `${name} (${rule.db} dB)`);
  }
});

// Last words breathed far under the voice (the lot's recording: 44 dB under it) over a quiet room: the room's floor
// sets where silence is, so they stay, with 0.1 s after them. A fixed -50 dB cut them off.
// A voice at -20 dB from 0.5 to 1.6 s, then words breathed 42 dB under it to 2.3 s, over a room at -75 dB.
function breathedEnd(rate: number): Float32Array {
  const samples = new Float32Array(Math.round(3 * rate));
  let seed = 7;
  const noise = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 - 0.5; };
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    samples[i] = 0.0006 * noise() + (t >= 0.5 && t < 1.6 ? 0.14 * Math.sin(2 * Math.PI * 220 * t) : 0) + (t >= 1.6 && t < 2.3 ? 0.0028 * noise() : 0);
  }
  return samples;
}

test('a recorded line on this computer keeps the words breathed at its end: cut by the core\'s rule, not at a fixed -50 dB', async (t) => {
  if (!tools) return t.skip('ffmpeg not found');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elabora-breathed-'));
  try {
    const file = path.join(dir, 'recording.wav');
    fs.writeFileSync(file, wavBytes(breathedEnd(48000), 48000));
    const duration = await withLineAudio(file, { trim: true, tools }, async (audio) => audio.duration);
    // Kept from 0.4 s (0.1 s before the voice) to 2.4 s (0.1 s after the breath), give or take a window and AAC's frame.
    assert.ok(Math.abs(duration - 2.0) < 0.06, `the line lasts ${duration} s, about 2.0 s with its breathed end`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a line\'s silence: words breathed at its end stay, the room\'s own floor setting where silence starts', () => {
  const rate = 48000;
  const at = (t: number) => Math.round(t * rate);
  const samples = new Float32Array(at(3));
  let seed = 7;
  const noise = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 - 0.5; };
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const room = 0.0006 * noise(); // about -75 dB RMS
    const voice = t >= 0.5 && t < 1.6 ? 0.14 * Math.sin(2 * Math.PI * 220 * t) : 0; // about -20 dB RMS
    const breath = t >= 1.6 && t < 2.3 ? 0.0028 * noise() : 0; // about -62 dB RMS: 42 dB under the voice
    samples[i] = room + voice + breath;
  }
  const { start, end } = silenceTrim([samples], rate);
  assert.ok(end >= at(2.3), `the breathed words kept: cut at ${(end / rate).toFixed(3)} s, they end at 2.300 s`);
  assert.ok(end <= at(2.3) + at(0.1) + at(0.02) && start >= at(0.5) - at(0.1) - at(0.02), `0.1 s kept around the sound: ${(start / rate).toFixed(3)}–${(end / rate).toFixed(3)} s`);
});
