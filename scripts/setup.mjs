#!/usr/bin/env node
/**
 * Prepare the local GPT-SoVITS engine for the Cartethyia voice pack.
 *
 *   node scripts/setup.mjs
 *   node scripts/setup.mjs --engine-root "D:\\AI\\Mini-GPT-SoVITS-..."
 *   node scripts/setup.mjs --check
 *
 * The default download is the official Mini-GPT-SoVITS Windows package from
 * ModelScope. It is about 3.8 GiB and carries its own Python, PyTorch, FFmpeg,
 * and GPT-SoVITS base components. The selected checkpoint is fetched by the
 * engine on first playback.
 */
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdir, open, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PKG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_ENGINE_URL = 'https://modelscope.cn/models/XXXXRT/GPT-SoVITS-Packages/resolve/master/Mini-GPT-SoVITS/Mini-GPT-SoVITS-20261219-354bb5e-windows-x64.zip';
const DEFAULT_ENGINE_SHA256 = '55b5d92a58a4a83eba95bc3ef1e94c2ef968f9785df8345f5ca80cdeb1941623';
const DEFAULT_ENGINE_SIZE = 4025559117;
const DEFAULT_MODEL = 'XXXXRT/GPT-SoVITS-v2ProPlus';
const REFERENCE_FILE = join(PKG_DIR, 'voices', 'cartethyia-cn', 'reference.wav');

function parseArgs(argv) {
  const options = { check: false, dataDir: null, engineRoot: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check') options.check = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--data-dir') options.dataDir = argv[++index];
    else if (arg.startsWith('--data-dir=')) options.dataDir = arg.slice('--data-dir='.length);
    else if (arg === '--engine-root') options.engineRoot = argv[++index];
    else if (arg.startsWith('--engine-root=')) options.engineRoot = arg.slice('--engine-root='.length);
    else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

function printHelp() {
  console.log(`Usage:
  node scripts/setup.mjs [--data-dir <dir>] [--engine-root <dir>]
  node scripts/setup.mjs --check

Options:
  --data-dir <dir>     Runtime data root. Default: $DSH_HOME/cartethyia-voice
                       or %USERPROFILE%\\.dsh\\cartethyia-voice.
  --engine-root <dir>  Use an already extracted Mini-GPT-SoVITS folder instead
                       of downloading the official package.
  --check              Print the resolved paths and exit nonzero when missing.

Environment overrides:
  CARTETHYIA_VOICE_HOME         same as --data-dir
  CARTETHYIA_VOICE_ENGINE       same as --engine-root
  CARTETHYIA_VOICE_PACKAGE_URL  alternate engine zip URL
  CARTETHYIA_VOICE_PACKAGE_SHA256  SHA-256 of that zip
  CARTETHYIA_VOICE_PACKAGE_SIZE    byte size of that zip

The engine package is about 3.8 GiB compressed. The first playback additionally
downloads the selected checkpoint (v2ProPlus by default) into the engine's cache.`);
}

const options = parseArgs(process.argv.slice(2));
if (options.help) {
  printHelp();
  process.exit(0);
}

const dataRoot = resolve(
  options.dataDir
  || process.env.CARTETHYIA_VOICE_HOME
  || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'cartethyia-voice'),
);
const engineJson = join(dataRoot, 'engine.json');
const saved = readJson(engineJson) || {};
const packageUrl = process.env.CARTETHYIA_VOICE_PACKAGE_URL || DEFAULT_ENGINE_URL;
const packageSha = process.env.CARTETHYIA_VOICE_PACKAGE_SHA256 || DEFAULT_ENGINE_SHA256;
const packageSize = Number(process.env.CARTETHYIA_VOICE_PACKAGE_SIZE) || DEFAULT_ENGINE_SIZE;

function readJson(filename) {
  try {
    return JSON.parse(readFileSync(filename, 'utf8'));
  } catch {
    return null;
  }
}

function isMiniRoot(root) {
  return Boolean(root)
    && existsSync(join(root, 'python', 'python.exe'))
    && existsSync(join(root, 'python', 'Lib', 'site-packages', 'mini_gpt_sovits', '__init__.py'));
}

function findMiniRoot(candidate) {
  if (!candidate) return null;
  const absolute = resolve(candidate);
  if (isMiniRoot(absolute)) return absolute;
  if (!existsSync(absolute)) return null;
  try {
    const children = readdirSync(absolute, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && entry.name.toLowerCase().startsWith('mini-gpt-sovits'));
    for (const child of children) {
      const nested = join(absolute, child.name);
      if (isMiniRoot(nested)) return nested;
    }
  } catch {
    // Fall through to the normal "not found" path.
  }
  return null;
}

function findEngine() {
  const configured = findMiniRoot(options.engineRoot)
    || findMiniRoot(process.env.CARTETHYIA_VOICE_ENGINE)
    || findMiniRoot(saved.engineRoot)
    || findMiniRoot(join(dataRoot, 'engine'));
  if (configured) return configured;
  const fallback = join(dataRoot, 'engine');
  return existsSync(fallback) ? fallback : null;
}

function find7zip() {
  const candidates = [
    process.env['ProgramFiles'] && join(process.env['ProgramFiles'], '7-Zip', '7z.exe'),
    process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], '7-Zip', '7z.exe'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', '7-Zip', '7z.exe'),
    '7z',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate !== '7z' && existsSync(candidate)) return candidate;
    if (candidate === '7z') {
      const probe = spawnSync('7z', ['i'], { stdio: 'ignore' });
      if (!probe.error) return '7z';
    }
  }
  return null;
}

async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function formatBytes(value) {
  const units = ['B', 'KiB', 'MiB', 'GiB'];
  let number = value;
  let unit = 0;
  while (number >= 1024 && unit < units.length - 1) {
    number /= 1024;
    unit += 1;
  }
  return `${number.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function sleep(ms) {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

async function downloadPackage(destination) {
  await mkdir(dirname(destination), { recursive: true });
  let existing = existsSync(destination) ? statSync(destination).size : 0;
  if (existing > packageSize) {
    await rm(destination, { force: true });
    existing = 0;
  }
  if (existing === packageSize) {
    console.log('engine package is already complete; verifying checksum…');
    if (await sha256File(destination) === packageSha) return;
    console.log('partial package checksum mismatch; downloading again.');
    await rm(destination, { force: true });
    existing = 0;
  }

  let attempts = 0;
  let lastPrinted = 0;
  let started = Date.now();
  while (attempts < 8) {
    attempts += 1;
    try {
      const headers = existing > 0 && existing < packageSize
        ? { Range: `bytes=${existing}-` }
        : {};
      console.log(`downloading ${packageUrl}${existing > 0 ? ` (resume at ${formatBytes(existing)})` : ''}`);
      const response = await fetch(packageUrl, { headers });
      if (response.status !== 200 && response.status !== 206) {
        throw new Error(`download HTTP ${response.status}`);
      }
      if (response.status === 200) existing = 0;
      if (!response.body) throw new Error('download response has no body');
      const handle = await open(destination, response.status === 206 && existing > 0 ? 'a' : 'w');
      let written = existing;
      try {
        for await (const chunk of response.body) {
          await handle.write(chunk);
          written += chunk.length;
          const now = Date.now();
          if (now - lastPrinted > 1500) {
            lastPrinted = now;
            const elapsed = Math.max(0.001, (now - started) / 1000);
            const speed = (written - existing) / elapsed;
            console.log(`  ${formatBytes(written)} / ${formatBytes(packageSize)} (${(written / packageSize * 100).toFixed(1)}%) ${formatBytes(speed)}/s`);
          }
        }
      } finally {
        await handle.close();
      }
      if (written !== packageSize) throw new Error(`incomplete download: ${written} of ${packageSize} bytes`);
      console.log('download complete; verifying checksum…');
      if (await sha256File(destination) !== packageSha) throw new Error('engine package checksum mismatch');
      return;
    } catch (error) {
      console.error(`download attempt ${attempts} failed: ${error instanceof Error ? error.message : String(error)}`);
      existing = existsSync(destination) ? statSync(destination).size : 0;
      // A full-size file that failed verification is stale; a shorter file can resume.
      if (existing >= packageSize) {
        await rm(destination, { force: true });
        existing = 0;
      }
      if (attempts >= 8) throw error;
      await sleep(Math.min(15000, 1500 * attempts));
      started = Date.now();
      lastPrinted = Date.now();
    }
  }
}

function extractPackage(zip, destination) {
  const sevenZip = find7zip();
  if (!sevenZip) {
    throw new Error('7-Zip was not found. Install 7-Zip, then run this setup again (or pass --engine-root after extracting the zip manually).');
  }
  console.log(`extracting into ${destination} …`);
  mkdirSync(destination, { recursive: true });
  const result = spawnSync(sevenZip, ['x', zip, `-o${destination}`, '-y'], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`7-Zip exited with ${result.status}`);
  return findMiniRoot(destination);
}

async function writeEngineJson(engineRoot) {
  const previous = readJson(engineJson) || {};
  const record = {
    ...previous,
    engineRoot,
    python: join(engineRoot, 'python', 'python.exe'),
    model: previous.model || DEFAULT_MODEL,
    hub: previous.hub || 'modelscope',
    disableTriton: previous.disableTriton !== false,
    installedAt: new Date().toISOString(),
  };
  await mkdir(dataRoot, { recursive: true });
  await writeFile(engineJson, `${JSON.stringify(record, undefined, 2)}\n`, 'utf8');
}

function check() {
  const engineRoot = findEngine();
  const installed = Boolean(engineRoot) && isMiniRoot(engineRoot);
  const report = {
    dataRoot,
    engineJson,
    engineRoot: engineRoot || null,
    engineInstalled: installed,
    python: engineRoot ? join(engineRoot, 'python', 'python.exe') : null,
    model: saved.model || DEFAULT_MODEL,
    reference: REFERENCE_FILE,
    referenceExists: existsSync(REFERENCE_FILE),
    ready: installed && existsSync(REFERENCE_FILE),
  };
  console.log(JSON.stringify(report, undefined, 2));
  return report.ready ? 0 : 1;
}

if (options.check) process.exit(check());

if (!existsSync(REFERENCE_FILE)) {
  console.error(`reference audio missing: ${REFERENCE_FILE}`);
  process.exit(1);
}

let engineRoot = findMiniRoot(options.engineRoot)
  || findMiniRoot(process.env.CARTETHYIA_VOICE_ENGINE)
  || findMiniRoot(saved.engineRoot)
  || findMiniRoot(join(dataRoot, 'engine'));

if (!engineRoot) {
  if (!options.engineRoot && !process.env.CARTETHYIA_VOICE_ENGINE) {
    console.log(`No Mini-GPT-SoVITS installation found under ${dataRoot}.`);
    const zip = join(dataRoot, 'downloads', 'Mini-GPT-SoVITS-windows-x64.zip');
    await downloadPackage(zip);
    engineRoot = extractPackage(zip, join(dataRoot, 'engine'));
    if (!engineRoot) {
      console.error('extracted package did not contain python/python.exe and mini_gpt_sovits.');
      process.exit(1);
    }
    console.log(`engine extracted to ${engineRoot}`);
  } else {
    console.error(`the supplied engine root is not a Mini-GPT-SoVITS installation: ${options.engineRoot || process.env.CARTETHYIA_VOICE_ENGINE}`);
    process.exit(1);
  }
}

await writeEngineJson(engineRoot);
console.log(`engine ready: ${engineRoot}`);
console.log(`data root:   ${dataRoot}`);
console.log(`engine.json: ${engineJson}`);
console.log('Next: make sure cartethyia-voice is installed in your DSH profile, then open the speaker panel in the composer.');
console.log('The first read-aloud downloads the v2ProPlus checkpoint into the engine cache (a few hundred MB).');
