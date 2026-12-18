// 윈도우: 라온예배송출 본체(server.js)를 검은 명령 창 없이 켬 (사용자 의견: 실행하면 검은 창이 떠 있어 불편)
//   '라온예배송출 실행.cmd' 가  node.exe lib\win-start.js  로 부르고, 업데이트 뒤 다시 켤 때도 씀
//   본체가 내는 글은 자료 폴더의 WorshipCaster.log 에 남김 (문제 해결 때 보내 달라고 할 파일 · 1MB 넘으면 .old 로 돌림)
//   끄기: 운영 화면 오른쪽 위 ⏻ 종료
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');   // server.js 가 있는 폴더

function logFile(dir) {
  if (!dir) return null;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, 'WorshipCaster.log');
    try { if (fs.statSync(f).size > 1024 * 1024) fs.renameSync(f, f + '.old'); } catch {}
    return f;
  } catch { return null; }
}

// 본체를 따로(부모가 꺼져도 남게) · 창 없이 켬. 돌려주는 값: 켠 프로세스
function start({ cwd = ROOT, env = process.env, node = process.execPath } = {}) {
  const f = logFile(env.WC_DATA_DIR);
  let out = 'ignore';
  if (f) { try { out = fs.openSync(f, 'a'); fs.writeSync(out, `\n── ${new Date().toISOString()} 라온예배송출 켜기 ──\n`); } catch { out = 'ignore'; } }
  const child = spawn(node, ['server.js'], { cwd, env, detached: true, windowsHide: true, stdio: ['ignore', out, out] });
  child.unref();
  if (typeof out === 'number') try { fs.closeSync(out); } catch {}
  return child;
}

module.exports = { start, logFile };

if (require.main === module) {
  try { start(); process.exit(0); }
  catch (e) { console.error('라온예배송출을 켜지 못했습니다:', e.message); process.exit(1); }
}
