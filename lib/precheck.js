// 🚦 방송 전 점검: 예배 전에 한 번 눌러 인터넷·유튜브·OBS·화면·저장 공간을 초록·노랑·빨강으로
// 판단만 하고 아무것도 바꾸지 않음 (OBS 방송·녹화를 켜거나 끄지 않음)
const fs = require('fs');
const net = require('net');

// 웹 주소에 닿는지 (몇 ms 걸렸는지)
async function reachUrl(url, timeoutMs = 5000) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
    return { ok: r.status < 500, ms: Date.now() - t0, status: r.status };
  } catch (e) { return { ok: false, ms: Date.now() - t0, error: e.name === 'TimeoutError' ? '응답 없음' : (e.cause?.code || e.message) }; }
}

// 유튜브 방송 서버(RTMP)에 연결이 되는지 — 연결만 해 보고 바로 끊음
function reachTcp(host, port, timeoutMs = 5000) {
  return new Promise(res => {
    const t0 = Date.now(), s = net.connect({ host, port });
    const end = r => { s.destroy(); res({ ...r, ms: Date.now() - t0 }); };
    s.setTimeout(timeoutMs, () => end({ ok: false, error: '응답 없음' }));
    s.once('connect', () => end({ ok: true }));
    s.once('error', e => end({ ok: false, error: e.code || e.message }));
  });
}

// 그 폴더가 있는 디스크의 남은 공간 (GB)
function freeGB(dir) {
  try { const s = fs.statfsSync(dir); return Math.round((s.bavail * s.bsize) / 1e9 * 10) / 10; } catch { return null; }
}

// 신호등 한 줄: level 'ok'(초록) · 'warn'(노랑) · 'bad'(빨강) · 'off'(회색, 쓰지 않음)
const row = (key, title, level, detail, todo = '') => ({ key, title, level, detail, todo });

module.exports = { reachUrl, reachTcp, freeGB, row };
