# Verification record

Environment used for the build:

- Windows, DSH `0.2.0-rc.2-639ed01` (`web` profile under `C:\Users\<you>\.dsh\profiles\web`)
- Node `v25.8.0`, pnpm `11.7.0`
- NVIDIA GeForce RTX 4070 Laptop GPU, 8188 MiB
- Mini-GPT-SoVITS Windows package `Mini-GPT-SoVITS-20261219-354bb5e-windows-x64`
- Model `XXXXRT/GPT-SoVITS-v2ProPlus` (`hub=modelscope`)

## Checks performed

1. **Engine extraction / runtime**
   - Extracted engine under the repository sibling `.cartethyia-voice\engine`.
   - `python\python.exe -c "import torch; print(torch.__version__, torch.cuda.is_available())"`
     returned `2.16.0+cu132 True`.
   - Started the engine with `MINI_GPT_SOVITS_DISABLE_TRITON=1`.
   - `GET http://127.0.0.1:<port>/health` returned `200`.
   - Reason for disabling Triton: its bundled tcc failed to compile
     `driver.c` against the package's Python 3.15 headers
     (`pyport.h: no supported thread-local variable storage classifier`).

2. **Reference selection**
   - Downloaded the official Chinese lines from 鸣潮百科 (灰机wiki).
   - A 10.84 s line (初奏) was rejected by Mini-GPT-SoVITS's 3–10 s reference
     limit. A 9.84 s version with one pause trimmed passed the limit but the
     v2ProPlus checkpoint returned a 44-byte WAV with zero output tokens in
     local tests.
   - The 4.59 s line 获得补给·三 (`这一章，就叫《骑士的大丰收》吧？`) produced
     133 output tokens and a 295,084-byte WAV for the sample line
     `漂泊者，欢迎回来。今天，也让我陪你一起走下去吧。` in 1.06 s.
   - The shipped reference is that 4.59 s line, converted from OGG Vorbis to
     32 kHz mono PCM16 WAV.

3. **Host routes**
   - `GET /dsh-cartethyia-voice/status` returned `200` with `ready: true`,
     `installed: true`, the v2ProPlus model, and the reference metadata.
   - `POST /dsh-cartethyia-voice/tts` for the sample line returned `200`,
     `content-type: audio/wav`, 284,844 bytes, and a 4.45 s WAV.
   - A second identical request returned the same bytes with cache hit timing.
   - `status.server.state` moved to `ready` after the first synthesis.

4. **Plugin installation**
   - `pnpm dsh plugin --profile web add <repo>` added the symlink and appended
     `cartethyia-voice` to the profile's bundle list.
   - The DSH Web client loaded the module; the composer showed the speaker toggle
     and the completed assistant messages in another session showed seven
     “朗读这条回复” buttons.

5. **Browser interaction (isolated Edge + inspected user's DSH window)**
   - Clicking a read-aloud action changed the button to “停止朗读”, changed the
     composer toggle label to “卡提希娅正在朗读”, and produced a `200` POST to
     `/dsh-cartethyia-voice/tts`.
   - Clicking the composer toggle opened the `.cv-panel` with:
     engine ready, `卡提希娅 · 中配 · 云鹤追`, reference `获得补给·三`,
     model `GPT-SoVITS-v2ProPlus`, auto-read switch, speed select, preview and
     refresh.
   - Clicking “试听” changed its label to “停止试听” and a TTS request completed.
   - Enabling auto-read and sending a short prompt in a temporary session
     produced the final reply “语音包测试成功。” and an automatic TTS request;
     the player context was running afterwards. The temporary session was
     archived and the test browser was left with auto-read on only in its own
     profile, not in the user's Edge profile.
   - The user's Edge window showed the same speaker toggle after HMR; opening
     the panel with the background UIA invoke showed the final solid-panel and
     visible-switch styling. The panel was closed again with the toggle.

6. **Cleanup**
   - Engine moved out of the repository to `.cartethyia-voice` and registered in
     `engine.json`; heavy `.local` build artifacts are gitignored/safe to remove.
   - Temporary verification session was archived via the DSH sidebar.

## Not covered

- No automated cross-browser audio matrix (only Edge/Chromium was exercised).
- CPU-only inference was not timed; README's CPU note is qualitative.
- A page reload with auto-read left on was not used for a full assistant turn;
  the code re-arms `autoSince` at load and the first-gesture unlock was verified
  through the isolated browser.
- No continuous long-form reply over 4000 characters was synthesized in one
  request; the client chunks around 300 characters and the Host enforces 4000.
