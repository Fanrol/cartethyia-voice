import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(join(ROOT, file), 'utf8');

function readWave(file) {
  const bytes = readFileSync(join(ROOT, file));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  // The reference is mono PCM16. Find the fmt and data chunks instead of
  // assuming a 44-byte header.
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  let dataBytes = 0;
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      channels = bytes.readUInt16LE(offset + 10);
      sampleRate = bytes.readUInt32LE(offset + 12);
      bits = bytes.readUInt16LE(offset + 22);
    } else if (id === 'data') {
      dataBytes = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  assert.equal(channels, 1);
  assert.equal(sampleRate, 32000);
  assert.equal(bits, 16);
  return dataBytes / (sampleRate * channels * (bits / 8));
}

test('package is a DSH bundle with a client entry', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'cartethyia-voice');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(pkg.dsh.client.platform, 'web');
  assert.ok(pkg.exports['.']);
  assert.ok(pkg.exports['./client']);
  assert.ok(existsSync(join(ROOT, pkg.icon)), 'icon exists');
  assert.ok(existsSync(join(ROOT, 'index.js')));
  assert.ok(existsSync(join(ROOT, 'client.js')));
});

test('cordis patch inserts the host plugin', () => {
  const patch = read('cordis.patch.yml');
  assert.match(patch, /insert:/);
  assert.match(patch, /id:\s*cartethyia-voice/);
  assert.match(patch, /name:\s*cartethyia-voice/);
});

test('host registers both loopback routes and both client slots', () => {
  const host = read('index.js');
  assert.match(host, /\/dsh-cartethyia-voice\/status/);
  assert.match(host, /\/dsh-cartethyia-voice\/tts/);
  assert.match(host, /x-dsh-cartethyia-voice/);
  assert.match(host, /webServer\.register/);
  assert.match(host, /MINI_GPT_SOVITS_DISABLE_TRITON/);
  const client = read('client.js');
  assert.match(client, /conversation\.chat\.assistant-actions/);
  assert.match(client, /conversation\.input\.left/);
  assert.match(client, /conversation\.input\.overlay/);
  assert.match(client, /dsh-cartethyia-voice\/tts/);
  assert.match(client, /Auto-read new replies|自动朗读新回复/);
});

test('the reference clip is a 3-10 second 32 kHz mono PCM16 WAV', () => {
  const voice = JSON.parse(read('voices/cartethyia-cn/voice.json'));
  const file = `voices/cartethyia-cn/${voice.reference}`;
  assert.ok(existsSync(join(ROOT, file)));
  assert.ok(statSync(join(ROOT, file)).size > 100_000);
  const duration = readWave(file);
  assert.ok(duration >= 3 && duration <= 10, `duration ${duration}s is outside 3-10s`);
  assert.equal(voice.language, 'zh');
  assert.equal(voice.voiceActor, '云鹤追');
  assert.ok(voice.source.fileUrl.startsWith('https://huiji-public.huijistatic.com/'));
  assert.match(voice.referenceText, /骑士的大丰收/);
});

test('setup exposes help and doctor without touching the network', () => {
  const help = spawnSync(process.execPath, ['scripts/setup.mjs', '--help'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--engine-root/);
  assert.match(help.stdout, /CARTETHYIA_VOICE_ENGINE/);

  const doctor = spawnSync(process.execPath, ['scripts/setup.mjs', '--check'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 15000,
  });
  // On a fresh clone doctor reports not-ready with a JSON report; it must not crash.
  assert.ok(doctor.status === 0 || doctor.status === 1, doctor.stderr);
  const report = JSON.parse(doctor.stdout);
  assert.equal(typeof report.ready, 'boolean');
  assert.equal(typeof report.engineInstalled, 'boolean');
});
