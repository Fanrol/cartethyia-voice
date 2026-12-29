# Cartethyia Voice

English | [中文](README.zh.md)

An unofficial fan voice pack for the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) Web UI: reads final assistant replies aloud in **Cartethyia's Chinese voice** (voice actor: 云鹤追 / Yun He Zhui).

- A read-aloud / stop button appears beside every finalized assistant reply.
- The speaker button on the left of the composer opens a voice-pack panel with engine status, auto-read, speed, preview, and a status refresh.
- **Auto-read new replies** is available and off by default. It only reads replies that arrive after it is enabled; history is never replayed.
- Speech is generated locally. Reply text is sent only to the DSH plugin's loopback route and never leaves the machine.
- Markdown formatting, fenced code blocks, and URLs are removed before reading. Long replies are split into sentence-sized chunks and played as they are synthesized.
- Generated WAVs are cached. Repeated text at the same speed is served from the cache.

> Unofficial fan project. Not affiliated with or endorsed by Kuro Games, the voice actor, or DeepSeek. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## What it does

The pack uses a short in-game Chinese line (获得补给·三: *这一章，就叫《骑士的大丰收》吧？*) as a zero-shot reference for GPT-SoVITS, rendered locally by Mini-GPT-SoVITS with the v2ProPlus checkpoint.

- The sample “漂泊者，欢迎回来。今天，也让我陪你一起走下去吧。” becomes about 4.5 seconds of audio.
- The first read starts the engine; subsequent short lines are typically synthesized in about a second on the verified RTX 4070 Laptop.
- The engine stops after 10 minutes idle to release VRAM, then starts again on demand.

## Requirements

- Windows 10/11 x64 (the integrated Mini-GPT-SoVITS package is Windows-only).
- An NVIDIA GPU is strongly recommended (verified on an RTX 4070 Laptop 8 GB). A CPU works but is much slower.
- About 10 GB free disk space: the engine archive is ~3.8 GB, extraction is ~5.8 GB, and the first read downloads the ~326 MB v2ProPlus checkpoint.
- A working DSH Web profile (`web`).
- Node.js 20+ and 7-Zip for setup.

## Install

Run these commands from the repository root.

### 1. Prepare the engine

```powershell
npm run setup
```

`setup` downloads the pinned Mini-GPT-SoVITS Windows package from ModelScope, verifies its SHA-256, extracts it under `$DSH_HOME/cartethyia-voice/engine` (normally `C:\Users\<you>\.dsh\cartethyia-voice\engine`), and writes `engine.json` beside it.

To use an already extracted Mini-GPT-SoVITS folder:

```powershell
node scripts/setup.mjs --engine-root "D:\AI\Mini-GPT-SoVITS-20261219-354bb5e-windows-x64"
```

Check the result:

```powershell
npm run doctor
```

> Setup accepts only the Mini-GPT-SoVITS integrated package (it contains `python\python.exe` and the `mini_gpt_sovits` Python package). The upstream GPT-SoVITS source checkout has a different layout and is not accepted as `--engine-root`.

### 2. Install the bundle into the DSH profile

From the DSH source checkout, using your repository path:

```powershell
pnpm dsh plugin --profile web add "E:\dsh_projects\work_place\cartethyia-voice"
```

Or, if `dsh` is on `PATH`:

```powershell
dsh plugin --profile web add "E:\dsh_projects\work_place\cartethyia-voice"
```

You can also use the **Plugins** page in the DSH Web sidebar and choose this directory with the path installer.

After installation, the profile's `package.json` contains the `cartethyia-voice` dependency and its `dsh.profile.bundles` list includes the bundle. Once DSH reloads the plugin, a speaker control appears in the composer tool row.

### 3. Use it

- Hover over a completed assistant reply and click the speaker icon labeled “朗读这条回复”.
- Click the speaker beside the composer to open the voice-pack panel, then press “试听”.
- The first read waits for the engine (tens of seconds); later short lines are fast.
- Turn on “自动朗读新回复” to read each new final reply automatically. Browsers need one user gesture, so enable the switch (or click anywhere in the page) before letting the next reply arrive.

## Configuration

Runtime data lives in `$DSH_HOME/cartethyia-voice`:

```text
engine.json        engine and model location
cache/             synthesized WAVs
downloads/         setup's engine archive (safe to delete after extraction)
```

Common `engine.json` fields:

```json
{
  "engineRoot": "C:\\Users\\you\\.dsh\\cartethyia-voice\\engine",
  "python": "C:\\Users\\you\\.dsh\\cartethyia-voice\\engine\\python\\python.exe",
  "model": "XXXXRT/GPT-SoVITS-v2ProPlus",
  "hub": "modelscope",
  "disableTriton": true
}
```

- `model` — Mini-GPT-SoVITS model id or local checkpoint directory. The default v2ProPlus checkpoint adds speaker-similarity conditioning.
- `hub` — `modelscope` or `huggingface`.
- `disableTriton` — defaults to `true`. In the pinned Mini package, Python 3.15 headers make Triton's bundled tcc compiler fail while building its CUDA helper. The plain PyTorch GPU path works and produced all verified audio. Set `false` only if your environment can compile Triton.
- `idleTimeoutMs` — optional idle shutdown in milliseconds; default 600000 (10 minutes).
- `port` — optional fixed loopback port; the default picks a free one.

Environment overrides: `CARTETHYIA_VOICE_HOME`, `CARTETHYIA_VOICE_ENGINE`, `CARTETHYIA_VOICE_PYTHON`. After editing `engine.json`, press “刷新状态” in the panel; no DSH restart is required.

## How it works

```text
DSH Web (client.js)
  ├─ assistant reply actions: read / stop
  ├─ composer left: voice-pack toggle
  ├─ composer overlay: voice-pack panel
  └─ Web Audio playback
        │ same-origin POST /dsh-cartethyia-voice/tts
        ▼
DSH Host (index.js)
  ├─ gate header, text length, speed validation
  ├─ cache/*.wav lookup or generation
  ├─ lazily start the Mini-GPT-SoVITS child process
  └─ call its local /v1/audio/speech endpoint
        ▼
Mini-GPT-SoVITS (Python + PyTorch + v2ProPlus)
```

- The Host registers exactly two loopback routes: `GET /dsh-cartethyia-voice/status` and `POST /dsh-cartethyia-voice/tts`. Both require `x-dsh-cartethyia-voice: speak`.
- The browser never touches model files. A spinning icon shows synthesis in progress and clicking again stops it.
- Auto-read fires once when a message is finalized; the same message is never auto-played twice.
- Reference audio, models, and generated speech remain local. The repository does not contain model weights.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for routes, cache keys, and lifecycle.

## Known limitations

- One voice only: the Chinese dub. The reference transcript and synthesis language are Simplified Chinese; English spans inside mixed text are handled in Chinese mode.
- True streaming is not implemented. The client chunks by sentence, but the first chunk still waits for one full synthesis before playback can begin.
- Auto-play needs browser autoplay permission. After a page reload, click a read-aloud button or anywhere on the page once to re-arm the audio context.
- The first engine start / v2ProPlus download needs network access; later use is offline-capable.
- Only the Mini-GPT-SoVITS integrated package is supported. The original GPT-SoVITS checkout and other TTS engines are not drop-in replacements.
- The reference is an in-game line without background music, but neither the voice actor nor the rights holder has authorized AI cloning. Do not use it commercially or to impersonate a real person or official material.

## Uninstall

```powershell
pnpm dsh plugin --profile web remove cartethyia-voice
```

To reclaim disk space, remove `$DSH_HOME/cartethyia-voice` and any `.local` folder in the repository.

## Development and verification

```powershell
npm run check   # host/client/setup syntax checks
npm test        # package structure, routes, reference WAV smoke tests
npm run doctor  # engine and reference presence
```

Verification notes are in [docs/VERIFICATION.md](docs/VERIFICATION.md). Reference provenance and rights notes are in `voices/cartethyia-cn/voice.json` and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## References and acknowledgements

- [GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS) — RVC-Boss, MIT.
- [Mini-GPT-SoVITS Windows packages](https://modelscope.cn/models/XXXXRT/GPT-SoVITS-Packages) — serving rewrite and integrated package published by `XXXXRT`.
- [鸣潮百科 (灰机wiki)](https://wuwa.huijiwiki.com/wiki/%E5%8D%A1%E6%8F%90%E5%B8%8C%E5%A8%85/%E6%A1%A3%E6%A1%88) — official voice transcripts and community audio files.
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — plugin slots, profile composition, and Web UI.
