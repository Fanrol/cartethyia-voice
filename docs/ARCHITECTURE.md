# Architecture

## Pieces

| Piece | File | Responsibility |
|---|---|---|
| Host plugin | `index.js` | Registers loopback routes, validates requests, caches WAVs, owns the engine process |
| Web client plugin | `client.js` | Slot UI, Markdown cleanup, chunking, Web Audio playback, auto-read |
| Engine worker | Downloaded Mini-GPT-SoVITS | Loads v2ProPlus and turns text into 32 kHz WAV |
| Voice data | `voices/cartethyia-cn/` | 4.59 s reference clip and its provenance/metadata |

The package is intentionally plain JavaScript. It has no dependencies and no
build step, so the profile can link the repository directory directly.

## DSH entry points

`package.json` declares:

- `dsh.bundle.patch: ./cordis.patch.yml` — inserts the Host plugin row
  `id: cartethyia-voice`, `name: cartethyia-voice`.
- `dsh.client` — makes the Web client module (`./client`) load immediately after
  `ui-conversation` and `ui-chat`.

The Host plugin injects only `webServer`. Without a Web server the plugin stays
inert. It registers two exact routes:

```text
GET  /dsh-cartethyia-voice/status   -> JSON status
POST /dsh-cartethyia-voice/tts      -> { text, speed } -> audio/wav
```

Both routes require the custom header `x-dsh-cartethyia-voice: speak`. The
custom header is also a cheap same-origin guard: a cross-origin browser caller
cannot add it without a preflight. The plugin never sets CORS headers.

`POST /tts` accepts a JSON body up to 32 KiB and text up to 4000 characters.
Speech text is cleaned on the client and again in the Host. Speed is clamped to
0.7–1.35; the client offers 0.9/1.0/1.1.

## Engine lifecycle

The engine is a child process of the DSH Host:

```text
python -I -m mini_gpt_sovits
  --hub modelscope
  --model XXXXRT/GPT-SoVITS-v2ProPlus
  --host 127.0.0.1 --port <ephemeral>
  --log-level info
```

- Started lazily on the first TTS request.
- The Host picks a free loopback port and polls `GET /health` until the engine
  reports ready. The engine itself runs a warm-up request before `/health`
  succeeds.
- Environment includes `MODELSCOPE_CACHE` inside the engine directory,
  `HF_HOME` under its cache, and its `ffmpeg\bin` prepended to `PATH`.
- `MINI_GPT_SOVITS_DISABLE_TRITON=1` is set by default (`disableTriton: true`).
  The pinned Windows package uses Python 3.15, and Triton's bundled tcc compiler
  fails against those headers while building a CUDA helper. Disabling Triton
  selects the plain PyTorch GPU paths. Startup, warm-up, and synthesis all work
  on the verified RTX 4070 with this setting.
- Engine stdout/stderr are drained into a bounded log tail for diagnostics.
- After `idleTimeoutMs` (default 10 minutes) without synthesis the Host kills the
  process. `ctx.effect` disposes it when the plugin unloads.
- Transport failures retry once: stop, wait briefly, start again. HTTP errors
  from a healthy engine are returned directly and are not retried.

The Host does **not** ship or redistribute the engine. `scripts/setup.mjs`
downloads the pinned package and writes `engine.json`. The first engine start
may download the v2ProPlus checkpoint (~326 MB) into the engine's ModelScope
cache.

## Cache

Cache directory: `$DSH_HOME/cartethyia-voice/cache`.

The key is:

```text
sha256(
  cache-version \n
  voice-id \n
  model-id \n
  reference-file-sha256 \n
  speed(3 decimals) \n
  text
)
```

The reference file's SHA-256 is recomputed only when its size or mtime changes.
The model id and cache version are included so switching checkpoint or changing
the synthesis pipeline cannot reuse stale audio. Cache hits are streamed to the
browser with `x-cartethyia-cache: hit`. Concurrent requests for the same key
share one in-flight promise. Writes go to a temporary file and are renamed into
place.

The browser has its own smaller cache of response ArrayBuffers (48 entries) to
avoid repeat loopback requests and decoding while the same reply is reopened.

## Client slots

The client registers through `ctx.slots.inject(ownerKey, ...)`, not by touching
another plugin's DOM:

| Slot | Entry id | Purpose |
|---|---|---|
| `conversation.chat.assistant-actions` | `cartethyia-voice` | Speaker/stop action for a finalized assistant message |
| `conversation.input.left` | `cartethyia-voice-toggle` | Speaker button in the composer tool row |
| `conversation.input.overlay` | `cartethyia-voice-panel` | Voice-pack panel |

The assistant action gets the durable `messageId` from the slot owner. It reads
the settled message text from `useChat` (the Chat snapshot's `finalNode.blocks`)
and falls back to rendering nothing when there is no speakable text.

The action uses the host's action-row sizing variables
(`--dsh-content-font-delta`, `--dsw-radius-sm`) and theme tokens. The panel and
switch use only `--dsw-alias-*` tokens; only the panel shadow uses a literal
translucent black.

## Speech preparation

`speechTextFromMarkdown` removes:

- fenced code blocks and `<think>` blocks;
- URLs, Markdown image/link destinations, and HTML tags;
- heading/list/blockquote markers, table separators, and emphasis characters;
- emoji and zero-width characters.

Inline code text is kept (backticks removed). Newlines become pauses only where
the original sentence punctuation does not already provide one. The result is
split into sentences and packed into at most 300-character chunks (120 chunk
cap, which is far above normal DSH replies). Each chunk is synthesized and
played in order. A stop request aborts the in-flight fetch, stops the current
Web Audio source, and bumps a generation counter so late results are ignored.

## Auto-read

Settings are stored under `localStorage["dsh-cartethyia-voice.settings"]` as
`{ auto, speed }`. `autoSince` is in-memory and is re-armed on every page load,
so reopening DSH never replays the transcript.

When auto-read is on, a finalized assistant action:

1. verifies the engine is installed (`status.ready`);
2. verifies the message time is after `autoSince`;
3. claims the `(sessionId, messageId)` pair once;
4. plays the message 180 ms later, stopping any earlier playback.

Manually clicking a message also claims that pair. Turning auto off stops an
auto-originated playback but leaves a manual/preview playback alone.

Web Audio is unlocked on the first user gesture: opening the panel, enabling
auto, clicking any read-aloud/preview button, or (while auto is on) clicking
anywhere in the page. If the browser blocks audio after a reload, the button
state and panel notice report the failure; one click restores playback.

## Security and privacy

- Synthesis happens on loopback. Text is not posted to ModelScope, Hugging Face,
  or any remote TTS service.
- The only network access is the engine's optional first-run checkpoint
  download; setup downloads the engine package itself.
- No official voice model is fine-tuned or distributed. The pack uses a short
  reference recording at inference time. The recording and character remain the
  property of their rights holders; see `THIRD_PARTY_NOTICES.md`.
