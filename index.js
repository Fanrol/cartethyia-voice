/**
 * Cartethyia voice pack — Host half.
 *
 * The Host owns one local Mini-GPT-SoVITS server and exposes two loopback
 * routes for the browser half:
 *
 *   GET  /dsh-cartethyia-voice/status  -> voice, engine, reference and server state
 *   POST /dsh-cartethyia-voice/tts     -> { text, speed } -> audio/wav
 *
 * Synthesized WAVs are cached under the DSH data root, keyed by the reference
 * audio, engine model, speed, and text. The browser never sees a model path
 * unless it asks for status.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_DIR = dirname(fileURLToPath(import.meta.url));
const VOICE_DIR = join(PKG_DIR, 'voices', 'cartethyia-cn');
const ROUTE_PREFIX = '/dsh-cartethyia-voice';
const ROUTE_STATUS = `${ROUTE_PREFIX}/status`;
const ROUTE_TTS = `${ROUTE_PREFIX}/tts`;
const GATE_HEADER = 'x-dsh-cartethyia-voice';
const GATE_VALUE = 'speak';
const MAX_BODY_BYTES = 32 * 1024;
const MAX_TEXT_CHARS = 4000;
const CACHE_VERSION = 3;
const DEFAULT_MODEL = 'XXXXRT/GPT-SoVITS-v2ProPlus';
const DEFAULT_HUB = 'modelscope';

let logger = console;

function sleep(ms) {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function logInfo(...args) {
  if (typeof logger?.info === 'function') logger.info(args.join(' '));
  else console.log('[cartethyia-voice]', ...args);
}

function logWarn(...args) {
  if (typeof logger?.warn === 'function') logger.warn(args.join(' '));
  else console.warn('[cartethyia-voice]', ...args);
}

function readJson(filename) {
  try {
    return JSON.parse(readFileSync(filename, 'utf8'));
  } catch {
    return null;
  }
}

function voiceManifest() {
  return readJson(join(VOICE_DIR, 'voice.json'));
}

function isAbsoluteAny(value) {
  return typeof value === 'string' && (isAbsolute(value) || /^[A-Za-z]:[\\/]/.test(value));
}

function isMiniRoot(root) {
  if (!root || !existsSync(root)) return false;
  return existsSync(join(root, 'python', 'python.exe'))
    && existsSync(join(root, 'python', 'Lib', 'site-packages', 'mini_gpt_sovits', '__init__.py'));
}

function normalizeEngineRoot(root) {
  if (!root) return root;
  const absolute = isAbsoluteAny(root) ? resolve(root) : resolve(root);
  if (isMiniRoot(absolute)) return absolute;
  // Accept the parent of an extracted `Mini-GPT-SoVITS-*` folder too.
  try {
    const entries = readdirSync(absolute, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && entry.name.toLowerCase().startsWith('mini-gpt-sovits'));
    if (entries.length === 1) {
      const nested = join(absolute, entries[0].name);
      if (isMiniRoot(nested)) return nested;
    }
  } catch {
    // Missing paths are reported by status().
  }
  return absolute;
}

function defaultDataRoot() {
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh');
  return join(dshHome, 'cartethyia-voice');
}

/**
 * Resolve all mutable runtime paths. This is called again by every status or
 * speech request so a user can run `npm run setup` while DSH is still open.
 */
function resolvePaths(config = {}) {
  const configuredDataRoot = config.dataDir || process.env.CARTETHYIA_VOICE_HOME;
  const dataRoot = configuredDataRoot ? resolve(configuredDataRoot) : defaultDataRoot();
  const saved = readJson(join(dataRoot, 'engine.json')) || {};

  const candidates = [
    saved.engineRoot,
    config.engineRoot,
    process.env.CARTETHYIA_VOICE_ENGINE,
    join(dataRoot, 'engine'),
    join(PKG_DIR, 'engine'),
  ].filter(Boolean);

  let engineRoot = null;
  for (const candidate of candidates) {
    const normalized = normalizeEngineRoot(candidate);
    if (isMiniRoot(normalized)) {
      engineRoot = normalized;
      break;
    }
  }
  if (!engineRoot) engineRoot = normalizeEngineRoot(candidates[0] || join(dataRoot, 'engine'));

  const pythonCandidate = saved.python || config.python || process.env.CARTETHYIA_VOICE_PYTHON;
  const python = pythonCandidate
    ? resolve(pythonCandidate)
    : join(engineRoot, 'python', 'python.exe');

  const pluginReference = join(VOICE_DIR, 'reference.wav');
  const dataReference = join(dataRoot, 'reference', 'cartethyia-cn.wav');
  const reference = saved.reference
    ? resolve(dataRoot, saved.reference)
    : (existsSync(dataReference) ? dataReference : pluginReference);

  return {
    dataRoot,
    engineRoot,
    engineRootExists: existsSync(engineRoot),
    installed: isMiniRoot(engineRoot) && existsSync(python),
    python,
    model: saved.model || config.model || DEFAULT_MODEL,
    hub: saved.hub || config.hub || DEFAULT_HUB,
    reference,
    referenceExists: existsSync(reference),
    referenceText: saved.referenceText || voiceManifest()?.referenceText || '',
    language: saved.language || 'Chinese',
    modelscopeCache: saved.modelscopeCache
      ? resolve(saved.modelscopeCache)
      : join(engineRoot, 'cache', 'modelscope'),
    hfHome: saved.hfHome ? resolve(saved.hfHome) : join(engineRoot, 'cache', 'huggingface'),
    idleTimeoutMs: Number.isFinite(saved.idleTimeoutMs) ? saved.idleTimeoutMs : 10 * 60 * 1000,
    startupTimeoutMs: Number.isFinite(saved.startupTimeoutMs) ? saved.startupTimeoutMs : 180 * 1000,
    port: Number.isFinite(saved.port) ? saved.port : 0,
    // Mini's bundled Triton tcc compiler cannot compile CUDA helpers against
    // Python 3.15 headers on current Windows builds. The plain PyTorch paths
    // still run on the GPU and avoid that process-wide failure.
    disableTriton: saved.disableTriton !== false,
  };
}

function sameEngine(a, b) {
  return a.engineRoot === b.engineRoot
    && a.python === b.python
    && a.model === b.model
    && a.hub === b.hub
    && a.reference === b.reference
    && a.referenceText === b.referenceText
    && a.modelscopeCache === b.modelscopeCache
    && a.hfHome === b.hfHome
    && a.disableTriton === b.disableTriton
    && a.idleTimeoutMs === b.idleTimeoutMs
    && a.startupTimeoutMs === b.startupTimeoutMs;
}

function sendJson(response, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
  });
  response.end(body);
}

function sendText(response, status, message) {
  const body = Buffer.from(String(message), 'utf8');
  response.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
  });
  response.end(body);
}

function readJsonBody(request) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        rejectPromise(new Error('request body is too large'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        resolvePromise(text ? JSON.parse(text) : {});
      } catch {
        rejectPromise(new Error('request body is not valid JSON'));
      }
    });
    request.on('error', rejectPromise);
  });
}

function sanitizeText(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

function clampSpeed(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(1.35, Math.max(0.7, number));
}

/** Pick an ephemeral loopback port for a fresh Mini-GPT-SoVITS process. */
function freeLoopbackPort() {
  return new Promise((resolvePromise, rejectPromise) => {
    import('node:net').then(({ createServer }) => {
      const probe = createServer();
      probe.unref();
      probe.on('error', rejectPromise);
      probe.listen(0, '127.0.0.1', () => {
        const address = probe.address();
        const port = typeof address === 'object' && address ? address.port : 0;
        probe.close(() => resolvePromise(port));
      });
    }, rejectPromise);
  });
}

/**
 * A single, lazily started Mini-GPT-SoVITS HTTP server. Its own runtime ships
 * Python, PyTorch, FFmpeg and the shared GPT-SoVITS components; the selected
 * checkpoint is downloaded from ModelScope on first start.
 */
class MiniServer {
  constructor(paths) {
    this.paths = paths;
    this.proc = null;
    this.port = null;
    this.state = 'stopped';
    this.ready = false;
    this.lastError = null;
    this.logs = '';
    this.starting = null;
    this.stopping = false;
    this.idleTimer = null;
    this.busy = 0;
    this.tail = Promise.resolve();
  }

  status() {
    return {
      state: this.state,
      ready: this.ready,
      port: this.port,
      error: this.lastError,
      pid: this.proc?.pid ?? null,
    };
  }

  appendLog(chunk) {
    const text = chunk.toString('utf8');
    this.logs = (this.logs + text).slice(-12000);
  }

  isAlive() {
    return this.proc !== null && this.proc.exitCode === null;
  }

  clearIdleTimer() {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  touch() {
    this.clearIdleTimer();
    const idle = Number(this.paths.idleTimeoutMs) || 0;
    if (idle <= 0) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.busy === 0) this.stop();
    }, idle);
    this.idleTimer.unref?.();
  }

  stop() {
    this.clearIdleTimer();
    const child = this.proc;
    this.proc = null;
    this.port = null;
    this.ready = false;
    this.stopping = true;
    this.state = 'stopped';
    if (child && child.exitCode === null) {
      try {
        child.kill();
      } catch {
        // A child that already exited is not an error for disposal.
      }
    }
    setTimeout(() => { this.stopping = false; }, 1000).unref?.();
  }

  async ensureStarted() {
    if (this.ready && this.isAlive()) return;
    if (this.starting) return this.starting;
    const start = this.start();
    this.starting = start;
    start.then(() => {
      if (this.starting === start) this.starting = null;
    }, (error) => {
      if (this.starting === start) this.starting = null;
      this.state = 'error';
      this.ready = false;
      this.lastError = error instanceof Error ? error.message : String(error);
    });
    return start;
  }

  async start() {
    this.clearIdleTimer();
    this.state = 'starting';
    this.ready = false;
    this.lastError = null;
    this.stopping = false;
    this.logs = '';
    if (!this.paths.installed) throw new Error('Mini-GPT-SoVITS is not installed; run `npm run setup` in the plugin directory.');
    if (!this.paths.referenceExists) throw new Error(`reference audio is missing: ${this.paths.reference}`);

    const port = this.paths.port > 0 ? this.paths.port : await freeLoopbackPort();
    const args = [
      '-I', '-m', 'mini_gpt_sovits',
      '--hub', this.paths.hub,
      '--model', this.paths.model,
      '--host', '127.0.0.1',
      '--port', String(port),
      '--log-level', 'info',
    ];
    const ffmpegBin = join(this.paths.engineRoot, 'ffmpeg', 'bin');
    const env = {
      ...process.env,
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
      PYTHONUNBUFFERED: '1',
      MODELSCOPE_CACHE: this.paths.modelscopeCache,
      HF_HOME: this.paths.hfHome,
      MINI_GPT_SOVITS_DISABLE_TRITON: this.paths.disableTriton ? '1' : '0',
      PATH: [ffmpegBin, process.env.PATH].filter(Boolean).join(delimiter),
    };

    logInfo(`starting Mini-GPT-SoVITS (${this.paths.model}) on 127.0.0.1:${port}`);
    const child = spawn(this.paths.python, args, {
      cwd: this.paths.engineRoot,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.proc = child;
    this.port = port;
    child.stdout?.on('data', chunk => this.appendLog(chunk));
    child.stderr?.on('data', chunk => this.appendLog(chunk));
    child.on('error', (error) => {
      if (this.proc !== child) return;
      this.lastError = error instanceof Error ? error.message : String(error);
      this.state = 'error';
      this.ready = false;
    });
    child.on('exit', (code, signal) => {
      if (this.proc !== child) return;
      this.proc = null;
      this.port = null;
      this.ready = false;
      if (!this.stopping) {
        const tail = this.logs.trim().split(/\r?\n/).slice(-4).join(' | ');
        this.lastError = `Mini-GPT-SoVITS exited (${signal || (code ?? 'unknown')})${tail ? `: ${tail}` : ''}`;
        this.state = 'error';
        logWarn(this.lastError);
      } else {
        this.state = 'stopped';
      }
    });

    const deadline = Date.now() + (Number(this.paths.startupTimeoutMs) || 180000);
    while (Date.now() < deadline) {
      if (this.proc !== child || child.exitCode !== null) {
        throw new Error(this.lastError || 'Mini-GPT-SoVITS stopped while starting');
      }
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health`, {
          signal: AbortSignal.timeout(2500),
        });
        if (response.ok) {
          this.ready = true;
          this.state = 'ready';
          this.touch();
          logInfo(`Mini-GPT-SoVITS is ready on 127.0.0.1:${port}`);
          return;
        }
      } catch {
        // The server is still importing, assembling checkpoints, or warming up.
      }
      await sleep(750);
    }

    const tail = this.logs.trim().split(/\r?\n/).slice(-6).join(' | ');
    this.stop();
    throw new Error(`Mini-GPT-SoVITS did not become ready in time${tail ? `: ${tail}` : ''}`);
  }

  request(payload) {
    const run = this.tail.then(() => this.#request(payload));
    this.tail = run.catch(() => undefined);
    return run;
  }

  async #request(payload) {
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.ensureStarted();
        const port = this.port;
        if (!port) throw new Error('the local speech engine has no port');
        this.busy += 1;
        try {
          const response = await fetch(`http://127.0.0.1:${port}/v1/audio/speech`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(240000),
          });
          if (!response.ok) {
            const details = await response.text().catch(() => '');
            let message = details || `speech HTTP ${response.status}`;
            try {
              const parsed = JSON.parse(details);
              message = parsed?.error?.message || message;
            } catch {
              // Keep the raw body.
            }
            throw new Error(message);
          }
          const buffer = Buffer.from(await response.arrayBuffer());
          if (buffer.length <= 44) throw new Error('the local speech engine returned empty audio');
          this.touch();
          return buffer;
        } finally {
          this.busy -= 1;
        }
      } catch (error) {
        lastError = error;
        // Only a transport failure is worth one restart/retry. HTTP 4xx/5xx from
        // a healthy engine should be reported as-is.
        const message = error instanceof Error ? error.message : String(error);
        const transport = /fetch failed|ECONNREFUSED|terminated|socket|no port|stopped while starting/i.test(message);
        if (attempt === 0 && transport) {
          logWarn(`speech engine request failed, restarting once: ${message}`);
          this.stop();
          await sleep(500);
          continue;
        }
        throw error;
      }
    }
    throw lastError || new Error('speech engine request failed');
  }
}

class VoiceService {
  constructor(config) {
    this.config = config;
    this.paths = resolvePaths(config);
    this.server = null;
    this.inFlight = new Map();
    this.referenceFingerprint = null;
    mkdirSync(this.paths.dataRoot, { recursive: true });
    mkdirSync(join(this.paths.dataRoot, 'cache'), { recursive: true });
  }

  reload() {
    const next = resolvePaths(this.config);
    if (!sameEngine(this.paths, next)) {
      if (this.server) this.server.stop();
      this.server = null;
      this.referenceFingerprint = null;
      this.inFlight.clear();
      this.paths = next;
      mkdirSync(this.paths.dataRoot, { recursive: true });
      mkdirSync(join(this.paths.dataRoot, 'cache'), { recursive: true });
    } else {
      this.paths = next;
    }
  }

  getReferencedVoice() {
    const manifest = voiceManifest() || {};
    return {
      id: manifest.id || 'cartethyia-cn',
      character: manifest.character || '卡提希娅',
      characterEn: manifest.characterEn || 'Cartethyia',
      game: manifest.game || '鸣潮 / Wuthering Waves',
      language: manifest.language || 'zh',
      languageLabel: manifest.languageLabel || '简体中文',
      voiceActor: manifest.voiceActor || '云鹤追',
      displayName: manifest.displayName || '卡提希娅 · 中配',
      referenceLine: manifest.referenceLine || '初奏',
      referenceText: this.paths.referenceText,
    };
  }

  async getStatus() {
    this.reload();
    const installed = this.paths.installed;
    const referenceExists = this.paths.referenceExists;
    const ready = installed && referenceExists;
    const server = this.server?.status() ?? { state: 'stopped', ready: false, port: null, error: null, pid: null };
    let reason = null;
    if (!installed) reason = 'engine-not-installed';
    else if (!referenceExists) reason = 'reference-missing';
    return {
      ok: true,
      ready,
      installed,
      reason,
      voice: this.getReferencedVoice(),
      engine: {
        kind: 'mini-gpt-sovits',
        installed,
        model: this.paths.model,
        hub: this.paths.hub,
        python: this.paths.python,
        pythonExists: existsSync(this.paths.python),
        root: this.paths.engineRoot,
      },
      reference: {
        exists: referenceExists,
        path: this.paths.reference,
        line: this.paths.referenceText ? (voiceManifest()?.referenceLine || '') : '',
      },
      server,
      cacheDir: join(this.paths.dataRoot, 'cache'),
    };
  }

  async referenceHash() {
    const fileStat = await (await import('node:fs/promises')).stat(this.paths.reference);
    const stamp = `${fileStat.size}:${fileStat.mtimeMs}`;
    if (this.referenceFingerprint?.stamp === stamp) return this.referenceFingerprint.hash;
    const bytes = await readFile(this.paths.reference);
    const hash = createHash('sha256').update(bytes).digest('hex');
    this.referenceFingerprint = { stamp, hash };
    return hash;
  }

  async cacheKey(text, speed) {
    const refHash = await this.referenceHash();
    return createHash('sha256')
      .update([CACHE_VERSION, 'cartethyia-cn', this.paths.model, refHash, speed.toFixed(3), text].join('\n'))
      .digest('hex');
  }

  async synthesize({ text: rawText, speed: rawSpeed }) {
    this.reload();
    const text = sanitizeText(rawText);
    if (!text) throw Object.assign(new Error('text is empty'), { statusCode: 400 });
    if (text.length > MAX_TEXT_CHARS) {
      throw Object.assign(new Error(`text is longer than ${MAX_TEXT_CHARS} characters`), { statusCode: 413 });
    }
    if (!this.paths.installed) {
      throw Object.assign(
        new Error('Mini-GPT-SoVITS is not installed. Run `npm run setup` in the plugin directory, then try again.'),
        { statusCode: 503, code: 'engine-not-installed' },
      );
    }
    if (!this.paths.referenceExists) {
      throw Object.assign(new Error('The reference audio is missing from voices/cartethyia-cn/reference.wav.'), {
        statusCode: 503,
        code: 'reference-missing',
      });
    }

    const speed = clampSpeed(rawSpeed);
    const key = await this.cacheKey(text, speed);
    const cacheFile = join(this.paths.dataRoot, 'cache', `${key}.wav`);
    try {
      const cached = await readFile(cacheFile);
      if (cached.length > 44) return { buffer: cached, cacheHit: true, key };
    } catch {
      // A cache miss is the normal path.
    }

    if (this.inFlight.has(key)) return this.inFlight.get(key);
    const task = this.generate(text, speed, key, cacheFile)
      .finally(() => { this.inFlight.delete(key); });
    this.inFlight.set(key, task);
    return task;
  }

  async generate(text, speed, key, cacheFile) {
    if (!this.server) this.server = new MiniServer(this.paths);
    const payload = {
      input: text,
      language: this.paths.language,
      ref_audio: this.paths.reference,
      ref_text: this.paths.referenceText,
      speed,
      response_format: 'wav',
      stream: false,
    };
    const buffer = await this.server.request(payload);
    const tempFile = `${cacheFile}.${process.pid}.${Date.now()}.tmp`;
    try {
      await writeFile(tempFile, buffer);
      try {
        await rename(tempFile, cacheFile);
      } catch {
        // Another request may have completed the same text first.
        await rm(tempFile, { force: true });
        try {
          const existing = await readFile(cacheFile);
          if (existing.length > 44) return { buffer: existing, cacheHit: false, key };
        } catch {
          // Fall through and return the generated bytes.
        }
      }
    } finally {
      await rm(tempFile, { force: true }).catch(() => undefined);
    }
    return { buffer, cacheHit: false, key };
  }

  dispose() {
    this.inFlight.clear();
    this.server?.stop();
    this.server = null;
  }
}

/**
 * Host plugin entry. The Web server is the only required service; the entire
 * feature stays inert in profiles that do not mount a Web server.
 */
export const name = 'cartethyia-voice';
export const inject = ['webServer'];

export function apply(ctx, config = {}) {
  logger = ctx?.logger ?? console;
  if (typeof ctx?.webServer?.register !== 'function') {
    logWarn('no webServer service; Cartethyia voice routes were not registered');
    return;
  }

  const service = new VoiceService(config || {});
  const voice = service.getReferencedVoice();

  const handleStatus = async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { allow: 'GET, HEAD' });
      response.end();
      return;
    }
    if (request.headers[GATE_HEADER] !== GATE_VALUE) {
      sendText(response, 403, 'forbidden');
      return;
    }
    try {
      sendJson(response, 200, await service.getStatus());
    } catch (error) {
      sendJson(response, 500, {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleTts = async (request, response) => {
    if (request.method !== 'POST') {
      response.writeHead(405, { allow: 'POST' });
      response.end();
      return;
    }
    if (request.headers[GATE_HEADER] !== GATE_VALUE) {
      sendText(response, 404, 'not found');
      return;
    }
    let body;
    try {
      body = await readJsonBody(request);
    } catch (error) {
      sendJson(response, 400, {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    try {
      const result = await service.synthesize({
        text: body?.text,
        speed: body?.speed,
      });
      response.writeHead(200, {
        'content-type': 'audio/wav',
        'content-length': result.buffer.length,
        'cache-control': 'no-store',
        'x-cartethyia-cache': result.cacheHit ? 'hit' : 'miss',
      });
      response.end(result.buffer);
    } catch (error) {
      const status = Number(error?.statusCode) || 500;
      sendJson(response, status, {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  ctx.effect(
    () => ctx.webServer.register({ kind: 'exact', path: ROUTE_STATUS, handler: handleStatus }),
    'cartethyia-voice: status route',
  );
  ctx.effect(
    () => ctx.webServer.register({ kind: 'exact', path: ROUTE_TTS, handler: handleTts }),
    'cartethyia-voice: tts route',
  );
  ctx.effect(() => () => service.dispose(), 'cartethyia-voice: speech engine');

  logInfo(`routes ready at ${ROUTE_TTS}; voice=${voice.displayName}`);
}
