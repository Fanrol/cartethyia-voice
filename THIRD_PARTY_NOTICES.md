# Third-party notices

This project is an unofficial, non-commercial fan plugin for DeepSeek Harness.
It is not affiliated with, sponsored by, or endorsed by Kuro Games, the voice
actor, or the DeepSeek Harness authors.

## Cartethyia

- Character: 卡提希娅 / Cartethyia, from 《鸣潮》 / Wuthering Waves.
- Chinese voice actor: 云鹤追.
- Character and voice recording rights belong to their respective owners.
- The reference clip is a short in-game line ("初奏"), downloaded from the
  community-maintained 鸣潮百科 (灰机wiki) on 2026-12-29 and converted from OGG
  Vorbis to 32 kHz mono PCM16 WAV. It is included only as a timbre reference for
  this fan project. See `voices/cartethyia-cn/voice.json` for exact URLs.
- The plugin synthesizes new speech locally with GPT-SoVITS; it does not claim
  that the output is an official recording or that the voice actor consented to
  AI voice cloning. Do not use it commercially, to impersonate a real person, or
  to misrepresent official material. If you are a rights holder and want the
  reference removed, open an issue on the repository.

## Mini-GPT-SoVITS / GPT-SoVITS

- GPT-SoVITS: https://github.com/RVC-Boss/GPT-SoVITS — MIT License, Copyright
  (c) 2024 RVC-Boss.
- Mini-GPT-SoVITS: a serving rewrite by the Mini-GPT-SoVITS authors, distributed
  through ModelScope as `XXXXRT/GPT-SoVITS-Packages`. The setup script downloads
  the official package; this repository does not redistribute it.
- The v2ProPlus checkpoint is downloaded from ModelScope
  `XXXXRT/GPT-SoVITS-v2ProPlus` on first run and remains subject to its own
  notices.

## DeepSeek Harness

- DeepSeek Harness: https://github.com/deepseek-ai/deepseek-harness — the host
  application this plugin targets. This repository does not redistribute DSH.

## Runtime dependencies

- Node.js built-ins only for the plugin code.
- The downloaded Mini-GPT-SoVITS Windows package carries its own Python runtime,
  PyTorch, FFmpeg, and model notices. See the `NOTICE` and `LICENSE` files inside
  the downloaded package.
