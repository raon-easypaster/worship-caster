// OBS WebSocket(5.x, OBS 28 이상에 들어 있음)으로 OBS에 '방송 자막 화면 새로고침' 신호 보내기
// - OBS가 라온예배송출보다 먼저 켜져 자막 화면이 '연결할 수 없음'에 멈춰 있거나, 옛 화면이 캐시에 남아 있을 때
//   OBS 브라우저 소스의 [현재 페이지의 캐시 새로고침] 단추를 대신 눌러 줌 (refreshnocache)
// - 이 프로그램 주소(…:포트/overlay)를 띄운 브라우저 소스만 건드림. 다른 소스·장면·방송은 건드리지 않음
// - 지켜보기(watch): OBS와 연결이 새로 될 때마다(OBS를 켰을 때, 라온예배송출을 켰을 때) 한 번 새로고침
const crypto = require('crypto');
const WebSocket = require('ws');

const sha = s => crypto.createHash('sha256').update(s).digest('base64');
// OBS WebSocket 인증: base64(sha256(base64(sha256(비밀번호 + salt)) + challenge))
const authFor = (pw, { salt, challenge }) => sha(sha(String(pw) + salt) + challenge);

// 이 프로그램의 방송 자막 주소인지 (localhost·127.0.0.1·컴퓨터 이름·숫자 주소 모두, 포트가 같고 /overlay)
function isOurOverlay(url, port) {
  try { const u = new URL(String(url || '')); return u.port === String(port) && u.pathname.replace(/\/+$/, '') === '/overlay'; }
  catch { return false; }
}

// OBS에 연결하고 인증까지 마치면 { req, ws, close } 를 돌려줌
function connect({ port = 4455, password = '', timeoutMs = 6000 } = {}) {
  return new Promise((resolve, reject) => {
    let seq = 0, ready = false;
    const pend = new Map();
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { handshakeTimeout: timeoutMs });
    const fail = msg => { clearTimeout(t); if (!ready) { reject(new Error(msg)); try { ws.terminate(); } catch {} } };
    const t = setTimeout(() => fail('OBS가 답하지 않습니다'), timeoutMs);
    const req = (requestType, requestData = {}) => new Promise((res, rej) => {
      if (ws.readyState !== 1) return rej(new Error('OBS와 연결이 끊겼습니다'));
      const requestId = String(++seq);
      const to = setTimeout(() => { pend.delete(requestId); rej(new Error('OBS가 답하지 않습니다')); }, timeoutMs);
      pend.set(requestId, { res: v => { clearTimeout(to); res(v); }, rej: e => { clearTimeout(to); rej(e); } });
      ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
    ws.on('error', e => fail(/ECONNREFUSED/.test(e.message) ? 'OBS가 꺼져 있거나 OBS의 WebSocket 서버가 꺼져 있습니다' : e.message));
    ws.on('close', code => {
      pend.forEach(p => p.rej(new Error('OBS와 연결이 끊겼습니다'))); pend.clear();
      fail(code === 4009 ? 'OBS WebSocket 비밀번호가 틀립니다' : `OBS와 연결이 끊겼습니다 (${code})`);
    });
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (m.op === 0) {   // Hello
        const a = m.d?.authentication;
        if (a && !password) return fail('OBS WebSocket 비밀번호가 필요합니다');
        ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: 0, ...(a ? { authentication: authFor(password, a) } : {}) } }));
      } else if (m.op === 2) {   // Identified
        ready = true; clearTimeout(t);
        resolve({ ws, req, close: () => { try { ws.close(); } catch {} } });
      } else if (m.op === 7) {   // RequestResponse
        const p = pend.get(m.d?.requestId); if (!p) return;
        pend.delete(m.d.requestId);
        if (m.d.requestStatus?.result) p.res(m.d.responseData || {});
        else p.rej(new Error(m.d.requestStatus?.comment || 'OBS 요청 실패'));
      }
    });
  });
}

// 이 프로그램의 방송 자막을 띄운 브라우저 소스를 모두 '캐시 없이 새로고침' → 새로고침한 소스 이름 목록
async function refreshWith(conn, appPort) {
  const { inputs = [] } = await conn.req('GetInputList', { inputKind: 'browser_source' });
  const refreshed = [];
  for (const i of inputs) {
    const name = i.inputName;
    try {
      const { inputSettings = {} } = await conn.req('GetInputSettings', { inputName: name });
      if (!isOurOverlay(inputSettings.url, appPort)) continue;
      await conn.req('PressInputPropertiesButton', { inputName: name, propertyName: 'refreshnocache' });
      refreshed.push(name);
    } catch {}
  }
  return refreshed;
}

// 지켜보기: 연결될 때마다 한 번 새로고침, 끊기면 every 초 뒤 다시 연결. stop() 으로 끝
// onState({ connected, error, refreshed, at })
function watch(getOpts, appPort, onState = () => {}, every = 10000) {
  let stopped = false, conn = null, timer = null;
  const later = () => { if (!stopped) timer = setTimeout(tick, every); };
  async function tick() {
    if (stopped) return;
    const o = getOpts();
    if (!o) return later();
    try {
      conn = await connect(o);
      if (stopped) return conn.close();
      let refreshed = [];
      try { refreshed = await refreshWith(conn, appPort); } catch {}
      onState({ connected: true, refreshed, at: Date.now() });
      conn.ws.on('close', () => { conn = null; onState({ connected: false, error: 'OBS와 연결이 끊겼습니다', at: Date.now() }); later(); });
    } catch (e) { conn = null; onState({ connected: false, error: e.message, at: Date.now() }); later(); }
  }
  tick();
  return {
    stop() { stopped = true; clearTimeout(timer); conn?.close(); },
    restart() { clearTimeout(timer); const c = conn; conn = null; if (c) { c.ws.removeAllListeners('close'); c.close(); } tick(); },
    refreshNow: () => (conn ? refreshWith(conn, appPort) : Promise.reject(new Error('OBS와 연결되어 있지 않습니다'))),
    req: (type, data) => (conn ? conn.req(type, data) : Promise.reject(new Error('OBS와 연결되어 있지 않습니다'))),   // 🚦 방송 전 점검: OBS 상태 묻기
    get connected() { return !!conn; },
  };
}

module.exports = { connect, refreshWith, watch, isOurOverlay, authFor };
