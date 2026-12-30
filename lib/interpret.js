// 🌏 중국어 → 한국어 통역 자막 (Google Gemini Live Translate)
// 운영 화면이 보낸 마이크 소리를 Google 에 그대로 넘기고, 한국어 번역 글자만 받아 자막으로 씁니다.
// 번역 음성은 받기만 하고 버립니다. API 키는 이 파일 밖(자료 폴더)에서 읽고 화면에는 보내지 않습니다.
const WebSocket = require('ws');

const DEFAULT_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const MODEL = 'models/gemini-4-live-translate';
const KEEP_CHARS = 90;      // 화면에 남기는 글자 (두 줄 남짓)
const QUIET_MS = 8000;      // 말이 이만큼 없으면 자막을 지움

// 긴 번역 글에서 화면에 보일 끝부분만 — 문장 경계에서 자름
function tail(text, max = KEEP_CHARS) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(-max);
  const m = cut.match(/[.?!。？！]\s*(?=\S)/);
  if (m && cut.length - m.index - m[0].length > 15) return cut.slice(m.index + m[0].length);
  const sp = cut.indexOf(' ');
  return sp >= 0 ? cut.slice(sp + 1) : cut;
}

function create({ getKey, url = DEFAULT_URL, onChange }) {
  const state = { on: false, status: 'off', text: '', error: '' };
  let ws = null, ready = false, full = '', fails = 0, retry = null, quiet = null, pushTimer = null;

  // 글자가 쏟아질 때 화면을 너무 자주 다시 그리지 않게 모아서 알림
  const changed = () => { if (pushTimer) return; pushTimer = setTimeout(() => { pushTimer = null; onChange(); }, 150); };
  const set = o => { Object.assign(state, o); changed(); };
  const clearText = () => { full = ''; set({ text: '' }); };

  function drop() {
    clearTimeout(retry); retry = null;
    if (ws) { const w = ws; ws = null; w.removeAllListeners(); w.on('error', () => {}); try { w.close(); } catch {} }
    ready = false;
  }
  function stop(error = '') {
    drop(); clearTimeout(quiet); full = ''; fails = 0;
    set({ on: false, status: error ? 'error' : 'off', text: '', error });
  }
  function connect() {
    drop();
    const key = getKey();
    if (!key) return stop('API 키가 없습니다');
    set({ status: 'connecting' });
    const w = ws = new WebSocket(url + '?key=' + encodeURIComponent(key));
    w.on('open', () => w.send(JSON.stringify({ setup: {
      model: MODEL, inputAudioTranscription: {}, outputAudioTranscription: {},
      generationConfig: { responseModalities: ['AUDIO'], translationConfig: { targetLanguageCode: 'ko', echoTargetLanguage: false } },
    } })));
    w.on('message', raw => {
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.setupComplete) { ready = true; fails = 0; return set({ status: 'listening', error: '' }); }
      if (m.goAway) return connect();   // 60분 한도: 새 연결로 갈아탐 (자막은 그대로)
      const t = m.serverContent?.outputTranscription?.text;
      if (typeof t === 'string' && t) {
        full = (full + t).slice(-600);
        set({ text: tail(full) });
        clearTimeout(quiet); quiet = setTimeout(clearText, QUIET_MS);
      }
    });
    w.on('error', () => {});   // 곧 이어 close 가 옴
    w.on('close', code => {
      if (ws !== w) return;
      ws = null; ready = false;
      if (!state.on) return;
      // 한 번도 연결되지 못한 채 거듭 끊기면 (키 틀림·결제 안 됨·인터넷) 멈추고 알림
      if (++fails >= 4) return stop(`Google 에 연결하지 못했습니다 (키·결제·인터넷 확인, 코드 ${code})`);
      set({ status: 'connecting' });
      retry = setTimeout(connect, 1000 * fails);
    });
  }
  return {
    state,
    start() { fails = 0; full = ''; set({ on: true, text: '', error: '' }); connect(); },
    stop: () => stop(),
    clear: clearText,
    // data: 16kHz · 16bit · 1채널 PCM 을 base64 로
    audio(data) {
      if (!state.on || !ready || ws?.readyState !== 1 || typeof data !== 'string' || !data || data.length > 200000) return;
      ws.send(JSON.stringify({ realtimeInput: { audio: { data, mimeType: 'audio/pcm;rate=16000' } } }));
    },
  };
}

module.exports = { create, tail, DEFAULT_URL, MODEL };
