/**
 * Cartethyia voice pack — Web client half.
 *
 * Rendered entirely through DSH client slots:
 *   - a read-aloud/stop action on every finalized assistant message
 *   - a small speaker button in the composer toolbar
 *   - a compact voice-pack panel above the composer
 *
 * The browser only speaks the same-origin Host routes registered by index.js.
 * Audio is decoded and played through Web Audio so a button click unlocks
 * automatic playback for later replies.
 */
window.__ModuleLoader__.load({
  id: 'cartethyia-voice',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const Fragment = React.Fragment;

    const NS = 'cartethyia-voice';
    const GATE_HEADER = 'x-dsh-cartethyia-voice';
    const GATE_VALUE = 'speak';
    const STATUS_URL = '/dsh-cartethyia-voice/status';
    const TTS_URL = '/dsh-cartethyia-voice/tts';
    const STORAGE_KEY = 'dsh-cartethyia-voice.settings';
    const PANEL_WIDTH = 388;
    const SPEECH_CHUNK_CHARS = 300;
    const SAMPLE_TEXT = '漂泊者，欢迎回来。今天，也让我陪你一起走下去吧。';
    const AUDIO_CACHE_MAX = 48;

    const DICT = {
      zh: {
        'action.play': '朗读这条回复',
        'action.stop': '停止朗读',
        'action.loading': '正在合成语音…',
        'action.error': '朗读失败',
        'action.errorDetail': '朗读失败：{message}',
        'toggle.open': '打开卡提希娅语音包',
        'toggle.close': '收起卡提希娅语音包',
        'toggle.playing': '卡提希娅正在朗读',
        'panel.title': '卡提希娅语音包',
        'panel.subtitle': '流浪骑士的声音，陪你读完每一段回复',
        'panel.close': '关闭',
        'panel.voiceActor': '配音',
        'panel.model': '模型',
        'panel.reference': '参考',
        'panel.language': '语言',
        'panel.speed': '语速',
        'panel.speedSlow': '慢一点',
        'panel.speedNormal': '标准',
        'panel.speedFast': '快一点',
        'panel.auto': '自动朗读新回复',
        'panel.autoHint': '开启后，每条新的最终回复会自动用卡提希娅的声音朗读；旧消息不会补读。',
        'panel.test': '试听',
        'panel.stopTest': '停止试听',
        'panel.testing': '正在生成试听…',
        'panel.refresh': '刷新状态',
        'panel.refreshing': '检查中…',
        'panel.checking': '正在检查引擎…',
        'panel.ready': '引擎就绪',
        'panel.starting': '正在启动引擎…',
        'panel.installedIdle': '引擎已安装 · 待机',
        'panel.notInstalled': '引擎尚未安装',
        'panel.referenceMissing': '缺少参考音频',
        'panel.serverError': '引擎启动失败',
        'panel.statusError': '无法连接语音服务',
        'panel.installHint': '请在语音包仓库目录运行 npm run setup 安装引擎，完成后点击“刷新状态”。',
        'panel.sample': SAMPLE_TEXT,
        'panel.note': '本机合成 · 文本不离开电脑 · 非官方同人语音包',
        'panel.playbackFailed': '朗读失败：{message}',
        'panel.dismiss': '知道了',
        'broke': '卡提希娅语音包暂时不可用',
      },
      en: {
        'action.play': 'Read this reply aloud',
        'action.stop': 'Stop reading',
        'action.loading': 'Synthesizing…',
        'action.error': 'Could not read aloud',
        'action.errorDetail': 'Could not read aloud: {message}',
        'toggle.open': 'Open the Cartethyia voice pack',
        'toggle.close': 'Close the Cartethyia voice pack',
        'toggle.playing': 'Cartethyia is reading',
        'panel.title': 'Cartethyia Voice',
        'panel.subtitle': 'A wandering knight reads your replies with you',
        'panel.close': 'Close',
        'panel.voiceActor': 'Voice',
        'panel.model': 'Model',
        'panel.reference': 'Reference',
        'panel.language': 'Language',
        'panel.speed': 'Speed',
        'panel.speedSlow': 'Slower',
        'panel.speedNormal': 'Normal',
        'panel.speedFast': 'Faster',
        'panel.auto': 'Read new replies automatically',
        'panel.autoHint': 'Each new final reply is read in Cartethyia\'s voice. Older messages are not replayed.',
        'panel.test': 'Preview',
        'panel.stopTest': 'Stop preview',
        'panel.testing': 'Generating preview…',
        'panel.refresh': 'Refresh status',
        'panel.refreshing': 'Checking…',
        'panel.checking': 'Checking the engine…',
        'panel.ready': 'Engine ready',
        'panel.starting': 'Starting the engine…',
        'panel.installedIdle': 'Engine installed · idle',
        'panel.notInstalled': 'Engine not installed',
        'panel.referenceMissing': 'Reference audio missing',
        'panel.serverError': 'Engine failed to start',
        'panel.statusError': 'Cannot reach the voice service',
        'panel.installHint': 'Run npm run setup in the voice-pack repository, then press Refresh status.',
        'panel.sample': 'Welcome back, Rover. Let me walk the rest of the way with you today.',
        'panel.note': 'Local synthesis · text stays on this machine · unofficial fan voice pack',
        'panel.playbackFailed': 'Playback failed: {message}',
        'panel.dismiss': 'Dismiss',
        'broke': 'The Cartethyia voice pack is temporarily unavailable',
      },
    };

    function format(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (whole, key) =>
        Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : whole);
    }

    function buildUrl(path) {
      return new URL(path, window.location.href).href;
    }

    function withGate(headers) {
      return Object.assign({ [GATE_HEADER]: GATE_VALUE }, headers || {});
    }

    // ---------------------------------------------------------------- stores

    function createStore(value) {
      let current = value;
      const listeners = new Set();
      return {
        get: () => current,
        set(next) {
          if (next === current) return;
          current = next;
          for (const listener of listeners) {
            try {
              listener();
            } catch {
              // A failed subscriber must not break the rest.
            }
          }
        },
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    }

    function useStore(store) {
      const [, force] = React.useReducer(count => count + 1, 0);
      React.useEffect(() => store.subscribe(force), [store]);
      return store.get();
    }

    function readSavedSettings() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        const speed = Number(parsed.speed);
        return {
          auto: parsed.auto === true,
          speed: Number.isFinite(speed) ? Math.min(1.25, Math.max(0.85, speed)) : 1,
        };
      } catch {
        return { auto: false, speed: 1 };
      }
    }

    function persistSettings(value) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ auto: value.auto, speed: value.speed }));
      } catch {
        // Private mode is fine: the setting simply won't survive a reload.
      }
    }

    const savedSettings = readSavedSettings();
    const settingsStore = createStore({
      auto: savedSettings.auto,
      speed: savedSettings.speed,
      // Re-arm on every page load: only messages arriving after this point
      // auto-play, never the transcript that happened to be on screen.
      autoSince: savedSettings.auto ? Date.now() : 0,
      claimed: new Set(),
    });

    const statusStore = createStore({
      loading: true,
      ready: false,
      installed: false,
      reason: null,
      server: { state: 'stopped', ready: false, error: null },
      voice: null,
      engine: null,
      reference: null,
      error: null,
    });

    const noticeStore = createStore(null);

    function setNotice(message, kind = 'error') {
      noticeStore.set(message ? { message: String(message), kind, at: Date.now() } : null);
    }

    let statusPromise = null;
    async function refreshStatus() {
      if (statusPromise) return statusPromise;
      const previous = statusStore.get();
      statusStore.set({ ...previous, loading: true });
      statusPromise = (async () => {
        try {
          const response = await fetch(buildUrl(STATUS_URL), {
            headers: withGate(),
            cache: 'no-store',
          });
          if (!response.ok) throw new Error(`status HTTP ${response.status}`);
          const payload = await response.json();
          statusStore.set({
            ...payload,
            loading: false,
            checkedAt: Date.now(),
            error: null,
          });
        } catch (error) {
          statusStore.set({
            ...statusStore.get(),
            loading: false,
            ready: false,
            installed: false,
            error: error instanceof Error ? error.message : String(error),
            checkedAt: Date.now(),
          });
        } finally {
          statusPromise = null;
        }
      })();
      return statusPromise;
    }

    // ---------------------------------------------------------- text cleanup

    function speechTextFromMarkdown(raw) {
      let text = String(raw ?? '');
      // Fenced code is deliberately skipped: reading code aloud is rarely useful.
      text = text.replace(/```[\s\S]*?```/g, '\n');
      text = text.replace(/~~~[\s\S]*?~~~/g, '\n');
      text = text.replace(/<think>[\s\S]*?<\/think>/gi, '\n');
      text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
      text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
      text = text.replace(/https?:\/\/[^\s)\]>"']+/g, ' ');
      text = text.replace(/<[^>]+>/g, ' ');
      text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
      text = text.replace(/^\s{0,3}>\s?/gm, '');
      text = text.replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '');
      text = text.replace(/^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/gm, ' ');
      text = text.replace(/\|/g, '，');
      text = text.replace(/`([^`]+)`/g, '$1');
      text = text.replace(/[*_~]/g, '');
      text = text.replace(/[#>`]/g, ' ');
      text = text.replace(/\[[ xX]\]/g, ' ');
      text = text.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '');
      text = text.replace(/[\u200B-\u200D\u2060]/g, '');
      text = text.replace(/[ \t]+/g, ' ');
      text = text.replace(/\n+/g, '，');
      text = text.replace(/，{2,}/g, '，');
      text = text.replace(/^[，\s]+|[，\s]+$/g, '');
      return text.trim();
    }

    function splitTextForSpeech(input, maxChars = SPEECH_CHUNK_CHARS) {
      const normalized = String(input ?? '').replace(/\s+/g, ' ').trim();
      if (!normalized) return [];
      const sentences = normalized.match(/[^。！？!?；;…]+[。！？!?；;…]*|[。！？!?；;…]+/g) || [normalized];
      const chunks = [];
      let current = '';
      const push = () => {
        const value = current.trim();
        if (value) chunks.push(value);
        current = '';
      };
      for (const rawSentence of sentences) {
        const sentence = rawSentence.trim();
        if (!sentence) continue;
        if (sentence.length > maxChars) {
          push();
          let rest = sentence;
          while (rest.length > maxChars) {
            const windowText = rest.slice(0, maxChars);
            const breakAt = Math.max(
              windowText.lastIndexOf('，'),
              windowText.lastIndexOf(','),
              windowText.lastIndexOf('、'),
              windowText.lastIndexOf('：'),
              windowText.lastIndexOf(':'),
              windowText.lastIndexOf(' '),
            );
            const cut = breakAt > maxChars * 0.5 ? breakAt + 1 : maxChars;
            chunks.push(rest.slice(0, cut).trim());
            rest = rest.slice(cut).trim();
          }
          if (rest) current = rest;
        } else if ((current + sentence).length > maxChars) {
          push();
          current = sentence;
        } else {
          current += sentence;
        }
      }
      push();
      return chunks.slice(0, 120);
    }

    // ------------------------------------------------------------- audio

    const audioBufferCache = new Map();
    const playerStore = createStore({
      state: 'idle', // idle | loading | playing | error
      messageId: null,
      sessionId: null,
      reason: null,
      error: null,
    });

    const player = {
      audioContext: null,
      source: null,
      abort: null,
      generation: 0,

      ensureContext() {
        if (this.audioContext) return this.audioContext;
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) throw new Error('this browser does not support Web Audio');
        this.audioContext = new AudioCtor();
        return this.audioContext;
      },

      /** Must be called from a user gesture. Arms playback for later automatic replies. */
      unlock() {
        try {
          const context = this.ensureContext();
          if (context.state === 'suspended') void context.resume();
          const source = context.createBufferSource();
          source.buffer = context.createBuffer(1, 1, context.sampleRate);
          source.connect(context.destination);
          source.start(0);
        } catch {
          // A browser without Web Audio will surface an error on the first play.
        }
      },

      stop() {
        this.generation += 1;
        if (this.abort) {
          try { this.abort.abort(); } catch { /* already settled */ }
          this.abort = null;
        }
        if (this.source) {
          try { this.source.stop(); } catch { /* already ended */ }
          try { this.source.disconnect(); } catch { /* already disconnected */ }
          this.source = null;
        }
        const current = playerStore.get();
        if (current.state !== 'idle' || current.messageId !== null) {
          playerStore.set({ state: 'idle', messageId: null, sessionId: null, reason: null, error: null });
        }
      },

      async play({ sessionId, messageId, text, speed, reason }) {
        this.stop();
        this.generation += 1;
        const generation = this.generation;
        this.abort = new AbortController();
        setNotice(null);
        playerStore.set({ state: 'loading', messageId, sessionId, reason, error: null });
        try {
          const chunks = splitTextForSpeech(text);
          if (chunks.length === 0) throw new Error('there is no speakable text in this reply');
          const context = this.ensureContext();
          if (context.state === 'suspended') await context.resume();
          if (generation !== this.generation) return { ok: false, aborted: true };
          for (let index = 0; index < chunks.length; index += 1) {
            if (generation !== this.generation) return { ok: false, aborted: true };
            const buffer = await fetchSpeechArrayBuffer(chunks[index], speed, this.abort.signal);
            if (generation !== this.generation) return { ok: false, aborted: true };
            const audioBuffer = await decodeAudio(context, buffer);
            if (generation !== this.generation) return { ok: false, aborted: true };
            if (index === 0) {
              playerStore.set({ ...playerStore.get(), state: 'playing', error: null });
            }
            await this.playBuffer(context, audioBuffer, generation);
          }
          if (generation !== this.generation) return { ok: false, aborted: true };
          this.abort = null;
          playerStore.set({ state: 'idle', messageId: null, sessionId: null, reason: null, error: null });
          return { ok: true };
        } catch (error) {
          if (generation !== this.generation) return { ok: false, aborted: true };
          const message = error instanceof Error ? error.message : String(error);
          this.abort = null;
          playerStore.set({
            state: 'error',
            messageId,
            sessionId,
            reason,
            error: message,
          });
          setNotice(message, 'error');
          void refreshStatus();
          return { ok: false, error: message };
        }
      },

      playBuffer(context, buffer, generation) {
        return new Promise((resolvePromise, rejectPromise) => {
          if (generation !== this.generation) {
            resolvePromise();
            return;
          }
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.connect(context.destination);
          this.source = source;
          const done = () => {
            if (this.source === source) this.source = null;
            resolvePromise();
          };
          source.onended = done;
          source.onerror = () => {
            if (this.source === source) this.source = null;
            rejectPromise(new Error('the audio output failed'));
          };
          try {
            source.start();
          } catch (error) {
            if (this.source === source) this.source = null;
            rejectPromise(error);
          }
        });
      },

      dispose() {
        this.stop();
        if (this.audioContext) {
          try { this.audioContext.close(); } catch { /* ignore */ }
          this.audioContext = null;
        }
      },
    };

    async function fetchSpeechArrayBuffer(chunk, speed, signal) {
      const cacheKey = `${speed.toFixed(2)}|${chunk}`;
      const cached = audioBufferCache.get(cacheKey);
      if (cached) return cached;
      const pending = (async () => {
        const response = await fetch(buildUrl(TTS_URL), {
          method: 'POST',
          headers: withGate({ 'content-type': 'application/json' }),
          body: JSON.stringify({ text: chunk, speed }),
          signal,
        });
        if (!response.ok) {
          let message = `speech HTTP ${response.status}`;
          try {
            const payload = await response.json();
            message = payload?.error || message;
          } catch {
            // Keep the HTTP status when the body is not JSON.
          }
          throw new Error(message);
        }
        return await response.arrayBuffer();
      })();
      audioBufferCache.set(cacheKey, pending);
      try {
        const value = await pending;
        audioBufferCache.set(cacheKey, value);
        if (audioBufferCache.size > AUDIO_CACHE_MAX) {
          const oldest = audioBufferCache.keys().next().value;
          if (oldest !== undefined) audioBufferCache.delete(oldest);
        }
        return value;
      } catch (error) {
        audioBufferCache.delete(cacheKey);
        throw error;
      }
    }

    async function decodeAudio(context, arrayBuffer) {
      // decodeAudioData detaches the input buffer; copy because our cache may
      // still share this ArrayBuffer with a later request.
      return await context.decodeAudioData(arrayBuffer.slice(0));
    }

    // ---------------------------------------------------------- chat lookup

    function findAssistantFinal(snapshot, messageId) {
      if (!snapshot || !snapshot.nodes || typeof snapshot.nodes.values !== 'function') return null;
      for (const node of snapshot.nodes.values()) {
        const finalNode = node && node.data && node.data.finalNode;
        if (finalNode && finalNode.messageId === messageId) return finalNode;
      }
      return null;
    }

    function assistantText(finalNode) {
      const blocks = Array.isArray(finalNode?.blocks) ? finalNode.blocks : [];
      return blocks
        .filter(block => block && block.kind === 'text')
        .map(block => block.text || '')
        .join('');
    }

    // The runtime always supplies useChat for session slots. This fallback keeps
    // the component harmless in a non-standard host without changing hook order.
    const noopUseChat = () => '';

    // --------------------------------------------------------------- icons

    function SpeakerIcon({ mode }) {
      if (mode === 'loading') {
        return h('svg', {
          viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: 'false',
        },
        h('circle', {
          cx: 8, cy: 8, r: 5,
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round',
          strokeDasharray: '20 10',
        }, h('animateTransform', {
          attributeName: 'transform', type: 'rotate', from: '0 8 8', to: '360 8 8',
          dur: '0.9s', repeatCount: 'indefinite',
        })));
      }
      if (mode === 'playing') {
        return h('svg', {
          viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: 'false',
        }, h('rect', { x: 4, y: 4, width: 8, height: 8, rx: 1.5, fill: 'currentColor' }));
      }
      return h('svg', {
        viewBox: '0 0 20 20', width: 18, height: 18, 'aria-hidden': true, focusable: 'false',
      },
      h('path', {
        d: 'M3 7.25h3.1L10.4 4v12l-4.3-3.25H3z',
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M13 7.2c1.1.9 1.7 1.8 1.7 2.8s-.6 2-1.7 2.8M15.4 5.1c1.6 1.4 2.4 2.9 2.4 4.9s-.8 3.5-2.4 4.9',
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
      }));
    }

    // --------------------------------------------------------------- panel

    const panelStore = createStore({ open: false, anchor: null, sessionId: null });

    function setPanel(open, anchor, sessionId) {
      const current = panelStore.get();
      panelStore.set({
        open: Boolean(open),
        anchor: anchor || (open ? current.anchor : null),
        sessionId: open ? (sessionId ?? current.sessionId) : null,
      });
    }

    function usePanel(sessionId) {
      const panel = useStore(panelStore);
      return {
        ...panel,
        open: panel.open && (panel.sessionId === sessionId || panel.sessionId === null),
      };
    }

    function statusTone(status) {
      if (status.loading) return 'checking';
      if (status.error) return 'error';
      if (!status.ready) return status.installed ? 'warn' : 'warn';
      if (status.server?.state === 'ready') return 'ready';
      if (status.server?.state === 'starting') return 'checking';
      if (status.server?.state === 'error') return 'error';
      return 'idle';
    }

    function statusLabel(status, t) {
      if (status.loading) return t('panel.checking');
      if (status.error) return t('panel.statusError');
      if (!status.installed) return t('panel.notInstalled');
      if (status.reason === 'reference-missing') return t('panel.referenceMissing');
      if (status.server?.state === 'ready') return t('panel.ready');
      if (status.server?.state === 'starting') return t('panel.starting');
      if (status.server?.state === 'error') return t('panel.serverError');
      return t('panel.installedIdle');
    }

    function usePlayer() {
      return useStore(playerStore);
    }

    function VoiceAction({ messageId, sessionId, useChat, t }) {
      const chat = typeof useChat === 'function' ? useChat : noopUseChat;
      const rawText = chat(snapshot => assistantText(findAssistantFinal(snapshot, messageId)));
      const messageTime = chat(snapshot => {
        const finalNode = findAssistantFinal(snapshot, messageId);
        const time = Number(finalNode?.time);
        return Number.isFinite(time) ? time : 0;
      });
      const speechText = React.useMemo(() => speechTextFromMarkdown(rawText), [rawText]);
      const playerState = usePlayer();
      const settings = useStore(settingsStore);
      const status = useStore(statusStore);
      const [hover, setHover] = React.useState(false);

      const loading = playerState.state === 'loading' && playerState.messageId === messageId;
      const playing = playerState.state === 'playing' && playerState.messageId === messageId;
      const failed = playerState.state === 'error' && playerState.messageId === messageId;
      const active = loading || playing;

      // Automatic playback: only for finalized replies that arrived after the
      // user armed auto-read in this page, and only once.
      React.useEffect(() => {
        if (!settings.auto || !speechText || !messageId || !sessionId) return undefined;
        if (!status.ready) return undefined;
        if (!messageTime || messageTime < settings.autoSince) return undefined;
        const claimKey = `${sessionId}:${messageId}`;
        if (settings.claimed.has(claimKey)) return undefined;
        const timer = window.setTimeout(() => {
          const current = playerStore.get();
          if (current.messageId === messageId && (current.state === 'loading' || current.state === 'playing')) return;
          settings.claimed.add(claimKey);
          player.unlock();
          void player.play({
            sessionId,
            messageId,
            text: speechText,
            speed: settings.speed,
            reason: 'auto',
          });
        }, 180);
        return () => window.clearTimeout(timer);
      }, [
        settings.auto,
        settings.autoSince,
        settings.claimed,
        settings.speed,
        status.ready,
        speechText,
        messageTime,
        messageId,
        sessionId,
      ]);

      if (!speechText) return null;

      const label = failed
        ? format(t('action.errorDetail'), { message: playerState.error || t('action.error') })
        : loading
          ? t('action.loading')
          : playing
            ? t('action.stop')
            : t('action.play');
      const size = 'calc(28px + var(--dsh-content-font-delta, 0px))';
      const iconSize = 'calc(15px + var(--dsh-content-font-delta, 0px))';
      const style = {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        padding: 6,
        border: 'none',
        borderRadius: 'var(--dsw-radius-sm, 8px)',
        background: active || hover ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
        color: active ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-tertiary)',
        cursor: 'pointer',
        opacity: 1,
      };
      const icon = h('span', {
        style: {
          display: 'inline-flex',
          width: iconSize,
          height: iconSize,
          alignItems: 'center',
          justifyContent: 'center',
        },
      }, h(SpeakerIcon, { mode: loading ? 'loading' : playing ? 'playing' : 'idle' }));

      const click = () => {
        if (active) {
          player.stop();
          return;
        }
        settings.claimed.add(`${sessionId || ''}:${messageId}`);
        player.unlock();
        void player.play({
          sessionId,
          messageId,
          text: speechText,
          speed: settings.speed,
          reason: 'manual',
        });
      };

      return h(Fragment, null,
        h('button', {
          type: 'button',
          style,
          title: label,
          'aria-label': label,
          'aria-pressed': active,
          'aria-busy': loading || undefined,
          onMouseEnter: () => setHover(true),
          onMouseLeave: () => setHover(false),
          onFocus: () => setHover(true),
          onBlur: () => setHover(false),
          onClick: click,
        }, icon),
        failed
          ? h('span', {
            role: 'status',
            title: playerState.error || undefined,
            style: {
              marginLeft: 4,
              color: 'var(--dsw-alias-state-error-primary)',
              fontSize: 12,
              lineHeight: '20px',
              whiteSpace: 'nowrap',
            },
          }, t('action.error'))
          : null);
    }

    const PANEL_CSS = `
.cv-panel {
  position: fixed;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 14px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 18px 44px rgba(0, 0, 0, .28);
  max-height: 72vh;
  overflow: auto;
  font-size: 13px;
  line-height: 1.45;
  box-sizing: border-box;
}
.cv-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.cv-grow { flex: 1; min-width: 0; }
.cv-spacer { flex: 1; }
.cv-title { font-size: 15px; font-weight: 600; letter-spacing: .02em; }
.cv-sub { margin-top: 2px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.cv-close {
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; padding: 0; border: none; border-radius: 8px;
  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer;
  font: inherit; font-size: 18px; line-height: 1;
}
.cv-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.cv-status { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.cv-dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--dsw-alias-label-tertiary); }
.cv-dot[data-tone="ready"] { background: var(--dsw-alias-state-success-primary); }
.cv-dot[data-tone="checking"] { background: var(--dsw-alias-state-warn-primary); }
.cv-dot[data-tone="warn"] { background: var(--dsw-alias-state-warn-primary); }
.cv-dot[data-tone="error"] { background: var(--dsw-alias-state-error-primary); }
.cv-meta { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 10px; margin: 0; font-size: 12px; }
.cv-meta dt { color: var(--dsw-alias-label-tertiary); }
.cv-meta dd { margin: 0; min-width: 0; overflow-wrap: anywhere; color: var(--dsw-alias-label-secondary); }
.cv-divider { height: 1px; background: var(--dsw-alias-border-l1); }
.cv-label { font-size: 13px; font-weight: 500; }
.cv-note { margin-top: 2px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.cv-switch {
  position: relative; flex: none; width: 38px; height: 22px; padding: 0;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-hover); cursor: pointer;
}
.cv-switch[aria-checked="true"] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.cv-switch:disabled { opacity: .45; cursor: default; }
.cv-switch-thumb {
  position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
  background: var(--dsw-alias-label-secondary);
  transition: transform .15s ease;
}
.cv-switch[aria-checked="true"] .cv-switch-thumb {
  transform: translateX(16px);
  background: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-label-primary));
}
.cv-select {
  min-width: 104px; padding: 4px 7px; border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px;
}
.cv-button {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 6px 12px; border: none; border-radius: 9px;
  background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground);
  cursor: pointer; font: inherit; font-size: 12px; line-height: 1.3;
}
.cv-button:hover { background: var(--dsw-alias-button-primary-hover); }
.cv-button.secondary {
  background: transparent; border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}
.cv-button.secondary:hover { background: var(--dsw-alias-interactive-bg-hover); }
.cv-button:disabled { opacity: .45; cursor: default; }
.cv-error-text { font-size: 12px; color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.cv-warn-text { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-warn-primary); overflow-wrap: anywhere; }
.cv-notice {
  display: flex; align-items: flex-start; gap: 8px; padding: 8px 9px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2); font-size: 12px; line-height: 1.5;
}
.cv-notice[data-kind="error"] { border-color: var(--dsw-alias-state-error-primary); }
.cv-notice-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.cv-notice-close {
  flex: none; padding: 0; border: none; background: transparent; color: var(--dsw-alias-label-tertiary);
  cursor: pointer; font: inherit; font-size: 11px;
}
`;

    function StyleTag() {
      return h('style', null, PANEL_CSS);
    }

    function Toggle({ sessionId, t }) {
      const panel = usePanel(sessionId);
      const playerState = usePlayer();
      const notice = useStore(noticeStore);
      const buttonRef = React.useRef(null);
      const active = playerState.state === 'loading' || playerState.state === 'playing';
      const label = panel.open ? t('toggle.close') : active ? t('toggle.playing') : t('toggle.open');
      const open = panel.open;
      const color = notice?.kind === 'error' ? 'var(--dsw-alias-state-error-primary)' : 'inherit';

      React.useEffect(() => {
        if (!open) return undefined;
        const onKey = (event) => {
          if (event.key === 'Escape') setPanel(false, null);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [open]);

      const toggle = (event) => {
        event.preventDefault();
        const box = buttonRef.current && buttonRef.current.getBoundingClientRect();
        const anchor = box ? { left: box.left, top: box.top, bottom: box.bottom, right: box.right } : null;
        if (open) {
          setPanel(false, null);
        } else {
          player.unlock();
          setPanel(true, anchor, sessionId);
          void refreshStatus();
        }
      };

      return h(Fragment, null,
        h(StyleTag),
        h('button', {
          ref: buttonRef,
          type: 'button',
          title: label,
          'aria-label': label,
          'aria-expanded': open,
          onMouseDown: event => event.preventDefault(),
          onClick: toggle,
          style: {
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 28,
            height: 28,
            padding: 0,
            border: 'none',
            borderRadius: 8,
            background: open || active ? 'var(--dsw-alias-interactive-bg-active)' : 'transparent',
            color,
            cursor: 'pointer',
            fontSize: 15,
            lineHeight: 1,
            opacity: open || active ? 1 : 0.78,
          },
        }, h(SpeakerIcon, { mode: active ? 'playing' : 'idle' }),
        notice
          ? h('span', {
            title: notice.message,
            style: {
              position: 'absolute',
              top: 4,
              right: 4,
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: notice.kind === 'error'
                ? 'var(--dsw-alias-state-error-primary)'
                : 'var(--dsw-alias-state-warn-primary)',
            },
          })
          : null));
    }

    function Panel({ sessionId, t }) {
      const panel = usePanel(sessionId);
      const status = useStore(statusStore);
      const settings = useStore(settingsStore);
      const playerState = usePlayer();
      const notice = useStore(noticeStore);

      React.useEffect(() => {
        if (panel.open) void refreshStatus();
      }, [panel.open]);

      if (!panel.open) return null;

      const width = Math.min(PANEL_WIDTH, Math.max(280, window.innerWidth - 24));
      const style = { width: `${width}px` };
      if (panel.anchor) {
        const estimated = 460;
        const left = Math.max(8, Math.min(panel.anchor.left, window.innerWidth - width - 8));
        const below = panel.anchor.bottom + 8;
        const above = panel.anchor.top - estimated - 8;
        style.left = `${left}px`;
        style.top = `${Math.max(8, below + estimated > window.innerHeight ? above : below)}px`;
      } else {
        style.left = '16px';
        style.bottom = '96px';
      }

      const previewActive = (playerState.state === 'loading' || playerState.state === 'playing')
        && playerState.reason === 'preview';
      const tone = statusTone(status);
      const serverError = status.server?.state === 'error' ? status.server.error : null;

      const setAuto = () => {
        const next = !settings.auto;
        if (next) {
          player.unlock();
        } else {
          const current = playerStore.get();
          if (current.reason === 'auto' && (current.state === 'loading' || current.state === 'playing')) {
            player.stop();
          }
        }
        const updated = { ...settingsStore.get(), auto: next, autoSince: next ? Date.now() : 0 };
        settingsStore.set(updated);
        persistSettings(updated);
      };

      const setSpeed = (event) => {
        const speed = Number(event.target.value);
        if (!Number.isFinite(speed)) return;
        const updated = { ...settingsStore.get(), speed };
        settingsStore.set(updated);
        persistSettings(updated);
      };

      const preview = () => {
        if (previewActive) {
          player.stop();
          return;
        }
        player.unlock();
        void player.play({
          sessionId,
          messageId: '__preview__',
          text: t('panel.sample'),
          speed: settings.speed,
          reason: 'preview',
        });
      };

      const metaRow = (label, value) => (value ? [
        h('dt', { key: `${label}-label` }, label),
        h('dd', { key: `${label}-value` }, value),
      ] : []);

      const voice = status.voice;
      const modelName = status.engine?.model ? String(status.engine.model).split('/').pop() : '';

      return h(Fragment, null,
        h(StyleTag),
        h('div', {
          className: 'cv-panel',
          role: 'dialog',
          'aria-label': t('panel.title'),
          style,
          onMouseDown: event => event.stopPropagation(),
          onKeyDown: event => event.stopPropagation(),
        },
        h('div', { className: 'cv-row' },
          h('div', { className: 'cv-grow' },
            h('div', { className: 'cv-row' },
              h('strong', { className: 'cv-title' }, t('panel.title')),
              voice?.languageLabel ? h('span', {
                style: {
                  padding: '1px 7px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 999,
                  fontSize: 10, color: 'var(--dsw-alias-label-tertiary)',
                },
              }, voice.languageLabel) : null),
            h('div', { className: 'cv-sub' }, t('panel.subtitle'))),
          h('button', {
            type: 'button',
            className: 'cv-close',
            title: t('panel.close'),
            'aria-label': t('panel.close'),
            onClick: () => setPanel(false, null),
          }, '×')),
        h('div', { className: 'cv-status' },
          h('span', { className: 'cv-dot', 'data-tone': tone }),
          h('span', null, statusLabel(status, t))),
        voice ? h('dl', { className: 'cv-meta' },
          metaRow(t('panel.voiceActor'), `${voice.displayName || voice.character} · ${voice.voiceActor || ''}`),
          metaRow(t('panel.reference'), voice.referenceLine ? `${voice.referenceLine} · ${voice.character}` : voice.character),
          metaRow(t('panel.model'), modelName)) : null,
        status.loading ? h('div', { className: 'cv-note' }, t('panel.checking')) : null,
        status.error ? h('div', { className: 'cv-error-text' }, `${t('panel.statusError')}: ${status.error}`) : null,
        !status.loading && !status.error && !status.installed
          ? h('div', { className: 'cv-warn-text' }, t('panel.installHint'))
          : null,
        !status.loading && !status.error && status.installed && status.reason === 'reference-missing'
          ? h('div', { className: 'cv-warn-text' }, t('panel.referenceMissing'))
          : null,
        serverError ? h('div', { className: 'cv-error-text', title: serverError }, t('panel.serverError')) : null,
        h('div', { className: 'cv-divider' }),
        h('div', { className: 'cv-row' },
          h('div', { className: 'cv-grow' },
            h('div', { className: 'cv-label' }, t('panel.auto')),
            h('div', { className: 'cv-note' }, t('panel.autoHint'))),
          h('button', {
            type: 'button',
            className: 'cv-switch',
            role: 'switch',
            'aria-checked': settings.auto,
            'aria-label': t('panel.auto'),
            disabled: !status.ready,
            onClick: setAuto,
            title: t('panel.auto'),
          }, h('span', { className: 'cv-switch-thumb' }))),
        h('div', { className: 'cv-row' },
          h('span', { className: 'cv-label' }, t('panel.speed')),
          h('span', { className: 'cv-spacer' }),
          h('select', {
            className: 'cv-select',
            value: String(settings.speed),
            'aria-label': t('panel.speed'),
            onChange: setSpeed,
          },
          h('option', { value: '0.9' }, t('panel.speedSlow')),
          h('option', { value: '1' }, t('panel.speedNormal')),
          h('option', { value: '1.1' }, t('panel.speedFast')))),
        h('div', { className: 'cv-row' },
          h('button', {
            type: 'button',
            className: 'cv-button',
            disabled: !status.ready,
            onClick: preview,
          }, previewActive ? t('panel.stopTest') : t('panel.test')),
          h('button', {
            type: 'button',
            className: 'cv-button secondary',
            disabled: status.loading,
            onClick: () => { void refreshStatus(); },
          }, status.loading ? t('panel.refreshing') : t('panel.refresh'))),
        notice ? h('div', { className: 'cv-notice', 'data-kind': notice.kind, role: 'status' },
          h('div', { className: 'cv-notice-text' },
            notice.kind === 'error'
              ? format(t('panel.playbackFailed'), { message: notice.message })
              : notice.message),
          h('button', {
            type: 'button',
            className: 'cv-notice-close',
            onClick: () => setNotice(null),
          }, t('panel.dismiss'))) : null,
        h('div', { className: 'cv-note' }, t('panel.note'))));
    }

    // ----------------------------------------------------------- error guard

    class Boundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { failed: false };
      }

      static getDerivedStateFromError() {
        return { failed: true };
      }

      componentDidCatch(error) {
        console.error('[cartethyia-voice]', error);
      }

      render() {
        if (this.state.failed) {
          return h('span', {
            style: { fontSize: 11, color: 'var(--dsw-alias-label-tertiary)' },
            role: 'status',
          }, this.props.label);
        }
        return this.props.children;
      }
    }

    function guarded(Component, label) {
      return function Guarded(props) {
        return h(Boundary, { label: typeof props.t === 'function' ? props.t('broke') : label }, h(Component, props));
      };
    }

    const GuardedAction = guarded(VoiceAction, 'The Cartethyia voice pack is temporarily unavailable');
    const GuardedToggle = guarded(Toggle, 'The Cartethyia voice pack is temporarily unavailable');
    const GuardedPanel = guarded(Panel, 'The Cartethyia voice pack is temporarily unavailable');

    // ----------------------------------------------------------- plugin

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), 'cartethyia-voice: dictionaries');

        // Arm Web Audio on the first click after a reload when auto-read was
        // left on; browsers require one user gesture before any audio.
        ctx.effect(() => {
          const onPointerDown = () => {
            if (settingsStore.get().auto) player.unlock();
          };
          window.addEventListener('pointerdown', onPointerDown, { passive: true });
          return () => window.removeEventListener('pointerdown', onPointerDown);
        }, 'cartethyia-voice: autoplay gesture');
        ctx.effect(() => () => player.dispose(), 'cartethyia-voice: audio player');

        void refreshStatus();

        const slots = ctx.slots;
        slots.inject('conversation.chat.assistant-actions', () => slots.register({
          name: 'conversation.chat.assistant-actions',
          id: 'cartethyia-voice',
          order: 20,
          locale: NS,
        }, GuardedAction));
        slots.inject('conversation.input.left', () => slots.register({
          name: 'conversation.input.left',
          id: 'cartethyia-voice-toggle',
          order: 7,
          locale: NS,
        }, GuardedToggle));
        slots.inject('conversation.input.overlay', () => slots.register({
          name: 'conversation.input.overlay',
          id: 'cartethyia-voice-panel',
          order: 60,
          locale: NS,
        }, GuardedPanel));

        window.__dshCartethyiaVoice = {
          player,
          refreshStatus,
          speechTextFromMarkdown,
          splitTextForSpeech,
        };
      },
    };
  },
});
