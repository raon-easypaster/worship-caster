// 라온예배송출 자동 점검 (하네스) — 업데이트 때 '되던 기능이 안 되는' 일을 막기 위해
//   node tests/run.js         → 빈 자료로 시험 서버를 따로 띄워 기능을 하나씩 눌러 봄 (실제 자료·5300번은 건드리지 않음)
//   하나라도 실패하면 끝 코드 1 → build-dist.sh 가 배포 파일을 만들지 않음
// 새 기능을 넣거나 버그를 고치면 여기에 점검을 하나씩 더해 주세요.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, sleep, findChrome } = require('./cdp');

const ROOT = path.join(__dirname, '..');
// 시험 서버 번호: 실제 앱(5300)과 다르고, 지금 아무도 쓰지 않는 번호를 main() 이 골라 줌
//   (예전에는 아무 번호나 골라서, 남아 있던 시험 서버와 겹치면 새 서버가 '이미 실행 중'으로 꺼지고 옛 서버와 점검하던 문제)
let PORT = 0, BASE = '', GEMINI_PORT = 0;
const portFree = p => new Promise(res => { const s = require('net').createServer(); s.once('error', () => res(false)); s.listen(p, () => s.close(() => res(true))); });
async function pickPort() {
  const tries = Array.from({ length: 60 }, (_, i) => 5390 + i).sort(() => Math.random() - 0.5);
  for (const p of tries) if ((await Promise.all([p, p + 30, p + 31, p + 40, p + 50, p + 51].map(portFree))).every(Boolean)) return p;   // 따로 켜는 시험 서버 번호(+30·+31·+40·+50·+51)도 비어 있어야
  throw new Error('빈 시험 서버 번호를 찾지 못함 (5390~5449 가 모두 쓰이는 중)');
}
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-test-'));
const FAKE_LAUNCH = path.join(os.tmpdir(), `wc-test-launch-${process.pid}.json`);   // 예배당 화면 전용 창: 실제로 띄우지 않고 띄울 명령만 여기에
const results = [];
let srv, chrome;

async function check(name, fn) {
  try { await fn(); results.push([true, name]); process.stdout.write(`  ✓ ${name}\n`); }
  catch (e) { results.push([false, name, e.message]); process.stdout.write(`  ✗ ${name}\n      → ${e.message}\n`); }
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
// 기다리기: fn() 이 참이 될 때까지 (최대 ms) — 고정 시간만 기다리면 컴퓨터가 바쁠 때 아직 안 된 것을 보고 실패함. 마지막 값을 돌려줌
async function until(fn, ms = 6000, step = 200) {
  let v; const end = Date.now() + ms;
  do { v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, step)); } while (Date.now() < end);
  return v;
}
async function api(method, url, body, extra = {}) {
  const opt = { method, headers: { Origin: BASE, ...extra.headers } };
  if (body instanceof FormData) opt.body = body;
  else if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const r = await fetch(BASE + url, opt);
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !extra.allowFail) throw new Error(`${method} ${url} → ${r.status} ${j.error || ''}`);
  return extra.allowFail ? { status: r.status, ...j } : j;
}

// 시험용 PDF (가로 16:9, n쪽) — 'PPT 그림으로 가져오기'의 변환 결과 대신 씀
function makePdf(n = 2) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', ''];
  const kids = [];
  for (let i = 0; i < n; i++) {
    const pg = 3 + i * 2, ct = pg + 1, body = `0.2 0.3 0.5 rg 0 0 960 540 re f 1 1 1 rg 100 100 ${200 + i * 100} 200 re f`;
    kids.push(`${pg} 0 R`);
    objs[pg - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 960 540] /Contents ${ct} 0 R >>`;
    objs[ct - 1] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`;
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const TEST_PDF = path.join(DATA, '..', path.basename(DATA) + '-ppt.pdf');

async function main() {
  PORT = await pickPort(); BASE = `http://localhost:${PORT}`; GEMINI_PORT = PORT + 211;   // 🌏 가짜 Google
  process.on('exit', () => { try { srv?.kill('SIGKILL'); } catch {} });   // 점검이 어떻게 끝나든(중간에 멈춰도) 시험 서버도 끔
  console.log(`\n라온예배송출 자동 점검 — 시험 서버 ${BASE}, 시험 자료 ${DATA}\n`);
  fs.writeFileSync(TEST_PDF, makePdf(2));   // 실제 리브레오피스·키노트·파워포인트는 켜지 않음
  srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), WC_DATA_DIR: DATA, NO_OPEN: '1', WC_TEST_PPT_PDF: TEST_PDF, WC_FAKE_LAUNCH: FAKE_LAUNCH,
    WC_CHECK_URL: BASE + '/api/me', WC_CHECK_RTMP: `127.0.0.1:${PORT}`, WC_REC_POLL: '300', WC_GEMINI_URL: `ws://127.0.0.1:${GEMINI_PORT}`, WC_UPDATE_API: BASE + '/api/me' }, stdio: ['ignore', 'pipe', 'pipe'] });   // 🚦 방송 전 점검: 진짜 인터넷·유튜브 대신 시험 서버로
  let log = ''; srv.stdout.on('data', d => (log += d)); srv.stderr.on('data', d => (log += d));
  // 시험 서버가 점검 도중에 스스로 꺼지면 이유와 마지막 기록을 보여 줌 (뒤 점검이 모두 'fetch failed' 로만 나오지 않게)
  srv.on('exit', (code, sig) => { if (!global.__wcDone) console.log(`\n  ⚠ 시험 서버가 점검 도중 꺼졌습니다 (끝 코드 ${code}, 신호 ${sig}) — 마지막 기록:\n${log.slice(-3000)}\n`); });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/me'); break; } catch { await sleep(200); } }

  console.log('[서버]');
  let S;
  await check('처음 실행: 예시 자료·기본 배경 영상 5개', async () => {
    S = await api('GET', '/api/state');
    ok(S.items.length > 0 && S.services.length > 0, '예시 자료가 없음');
    const media = await api('GET', '/api/media');
    ok(media.filter(m => /^배경-/.test(m.name.normalize('NFC'))).length === 5, '기본 배경 영상이 5개가 아님: ' + media.length);
  });
  await check('맥 독 앱: 본체를 켜는 명령이 독 앱을 붙잡지 않음', async () => {
    const as = fs.readFileSync(path.join(ROOT, 'assets', 'mac-app.applescript'), 'utf8').split('\n').filter(l => !/^\s*--/.test(l)).map(l => l.replace(/\s--\s.*$/, '')).join('\n');   // 설명 줄은 빼고
    ok(!/"\s*&&\s*WC_DATA_DIR/.test(as), "'cd … && 본체 &' 꼴이면 독 앱이 멈춤 (v0.12.0~0.12.2 버그)");
    ok(!/display alert/.test(as), '알림 창(display alert)은 독 앱을 붙잡음');
    ok(/on reopen[\s\S]*startServer/.test(as), '꺼진 뒤 독 아이콘으로 다시 켜기가 없음');
  });
  await check("운영 컴퓨터 이름: 맥은 '랩탑', 윈도우는 '노트북' (화면에 '맥'이 나오지 않음)", async () => {
    const me = await api('GET', '/api/me');
    const want = process.platform === 'win32' ? '노트북' : '랩탑';
    ok(me.pc === want, `/api/me pc 기대 ${want}, 실제 ${me.pc}`);
    const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    ok(/PC_NAME = process\.platform === 'win32' \? '노트북' : '랩탑'/.test(src), '윈도우에서 노트북으로 부르는 부분이 없음');
    const strip = s => s.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    for (const f of ['public/app.html', 'public/app.js', 'server.js']) {
      const t = strip(fs.readFileSync(path.join(ROOT, f), 'utf8'));
      ok(!/운영 맥|이 맥은|맥 방화벽/.test(t), `${f} 에 아직 '맥' 문구가 있음`);
    }
    const i18n = fs.readFileSync(path.join(ROOT, 'public', 'i18n.js'), 'utf8');
    for (const k of ['운영 랩탑에서 정한 PIN', '운영 노트북에서 정한 PIN', '이 랩탑은 같은 공유기', '이 노트북은 같은 공유기', '운영 노트북에서만 가능'])
      ok(i18n.includes(k), `영어 사전에 '${k}' 가 없음`);
  });
  await check('맥 독 아이콘: 운영 화면(앱 창)을 창 이름으로 찾아 앞으로 (크롬 창 목록에는 앱 창이 없음)', async () => {
    const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    const m = src.match(/const RAISE_SCRIPT = (\[[\s\S]*?\])\.join\('\\n'\);/);
    ok(m, 'RAISE_SCRIPT 가 없음');
    const script = eval(m[1]).join('\n');
    ok(/System Events/.test(script) && /AXRaise/.test(script), '창 이름으로 올리는 방식이 아님');
    const title = (fs.readFileSync(path.join(ROOT, 'public', 'app.html'), 'utf8').match(/<title>([^<]*)<\/title>/) || [])[1];
    ok(title && script.includes(`name is "${title}"`), `운영 화면 제목(${title})과 찾는 이름이 다름`);
    ok(!/repeat with w in windows/.test(src.slice(src.indexOf('function showUI'), src.indexOf('function showUI') + 2500)), '크롬 창 목록으로 찾는 옛 방식 (앱 창을 못 찾음, v0.14.1까지의 버그)');
    const as = fs.readFileSync(path.join(ROOT, 'assets', 'mac-app.applescript'), 'utf8');
    ok(/on raiseUI\(\)[\s\S]*AXRaise/.test(as) && as.includes(`name is "${title}"`), '독 앱이 직접 창을 올리지 않음 (맥 권한은 독 앱에 주어짐)');
    ok(/with timeout of \d+ seconds/.test(as.slice(as.indexOf('on raiseUI'))), '창 올리기가 독 앱을 오래 붙잡을 수 있음');
    // 이름 바꾸기(예배송출 → 라온예배송출): 새 이름 · 영어 이름 · 옛 이름 창도 모두 찾음 (옛 버전 독 앱·영어 메뉴)
    const i18nSrc = fs.readFileSync(path.join(ROOT, 'public', 'i18n.js'), 'utf8');
    const en = (i18nSrc.match(new RegExp(`'${title}': '([^']+)'`)) || [])[1];
    ok(title === '라온예배송출' && en === 'Raon Worship Caster', `프로그램 이름이 다름: ${title} / ${en}`);
    for (const nm of [title, en, '예배송출', 'Worship Caster'])
      ok(script.includes(`name is "${nm}"`) && as.includes(`name is "${nm}"`), `운영 화면 창 찾기에 '${nm}' 이 빠짐`);
    const rn = src.match(/const releaseNotes = (body => [^\n]+);/);
    ok(rn, 'releaseNotes 가 없음');
    const notes = eval(rn[1]);
    ok(notes('## 라온예배송출 v1.0.0\n- 새것') === '- 새것' && notes('## 예배송출 v0.9.0\n- 옛것') === '- 옛것', '새 버전 안내에 버전 머리글이 그대로 나옴');
    if (process.platform === 'darwin') {
      const out = path.join(DATA, 'raise.scpt');
      require('child_process').execFileSync('osacompile', ['-o', out, '-e', script]);   // 문법만 확인 (실행하지 않음)
      ok(fs.existsSync(out), '애플스크립트 문법 오류');
    }
  });
  await check('PPT 그림으로 가져오기(서버): PDF로 바꿔 돌려줌 · 이상한 파일·이름만 PPT인 파일은 막음 · 매크로는 실행 안 함 · 폴더 항목 든 .pptx 다시 묶기 · 맥은 리브레오피스→이음오피스→키노트, 윈도우는 파워포인트→리브레오피스 · 없으면 PDF로 넣으라는 안내 · 키노트가 못 여는 파일이면 키노트를 끄고 리브레오피스 설치 안내 · 맥은 이음오피스도 씀(키노트보다 먼저)', async () => {
    const JSZip = require(path.join(ROOT, 'node_modules', 'jszip'));
    const z = new JSZip(); z.folder('ppt'); z.file('ppt/presentation.xml', '<p/>'); z.file('[Content_Types].xml', '<Types/>');
    const pptx = await z.generateAsync({ type: 'nodebuffer' });
    const fd = new FormData(); fd.append('file', new Blob([pptx]), '강의.pptx');
    const r = await fetch(BASE + '/api/pptx-pdf', { method: 'POST', headers: { Origin: BASE }, body: fd });
    const buf = Buffer.from(await r.arrayBuffer());
    ok(r.ok && buf.slice(0, 5).toString() === '%PDF-', 'PDF가 오지 않음: ' + r.status + ' ' + buf.slice(0, 80));
    const fd2 = new FormData(); fd2.append('file', new Blob(['x']), 'a.exe');
    const r2 = await fetch(BASE + '/api/pptx-pdf', { method: 'POST', headers: { Origin: BASE }, body: fd2 });
    ok(r2.status === 400, '.exe 를 막지 않음: ' + r2.status);
    const fd3 = new FormData(); fd3.append('file', new Blob(['<html>not ppt</html>']), '가짜.pptx');
    const r3 = await fetch(BASE + '/api/pptx-pdf', { method: 'POST', headers: { Origin: BASE }, body: fd3 });
    ok(r3.status === 400, '이름만 .pptx 인 가짜 파일을 막지 않음: ' + r3.status);
    const conv = require(path.join(ROOT, 'lib', 'ppt-convert'));
    const tmp = path.join(DATA, 'repack.pptx'); fs.writeFileSync(tmp, pptx);
    ok(await conv.repackPptx(tmp), '폴더 항목이 있는데 다시 묶지 않음');
    const z2 = await JSZip.loadAsync(fs.readFileSync(tmp)), names = Object.keys(z2.files);
    ok(!names.some(n => z2.files[n].dir) && names[0] === '[Content_Types].xml' && names.includes('ppt/presentation.xml'), '다시 묶은 순서·내용: ' + names.join(','));
    const has = list => p => list.some(x => p.includes(x));
    ok(conv.converters('darwin', has(['LibreOffice.app', 'Keynote.app'])).map(c => c.name).join() === '리브레오피스,키노트', '맥 순서');
    ok(conv.converters('darwin', has(['Keynote.app'])).map(c => c.name).join() === '키노트', '맥 키노트만');
    ok(conv.converters('darwin', has(['LibreOffice.app', 'IeumOffice.app', 'Keynote.app'])).map(c => c.name).join() === '리브레오피스,이음오피스,키노트', '맥에 이음오피스가 있으면 리브레오피스 다음, 키노트 앞에 씀');
    ok(conv.converters('win32', has(['IeumOffice.app'])).every(c => c.name !== '이음오피스'), '윈도우에 맥용 이음오피스 경로를 씀');
    await conv.converters('darwin', has(['IeumOffice.app']))[0].run('/x/a.key', '/x/a.pdf').then(() => ok(false, '이음오피스로 .key 를 바꾸려 함'), e => ok(/pptx/.test(e.message), e.message));
    ok(conv.converters('darwin', () => false).length === 0, '맥에 아무것도 없을 때');
    ok(conv.converters('win32', has(['LibreOffice'])).map(c => c.name).join() === '파워포인트,리브레오피스', '윈도우 순서');
    ok(/front document/.test(conv.KEYNOTE_SCRIPT) && !/set d to open/.test(conv.KEYNOTE_SCRIPT), "키노트 14는 'set d to open' 문서를 내보내면 죽음 → 맨 앞 문서로");
    ok(/SaveAs\(\$out, 32\)/.test(conv.POWERPOINT_PS1) && /Presentations\.Open\(\$in, -1, 0, 0\)/.test(conv.POWERPOINT_PS1), '파워포인트: 창 없이 읽기 전용으로 열어 PDF(32)로');
    ok(/AutomationSecurity = 3/.test(conv.POWERPOINT_PS1), '파워포인트에서 매크로를 막지 않음');
    ok(/on error[\s\S]*if not wasRunning then do shell script "killall Keynote/.test(conv.KEYNOTE_SCRIPT), '키노트가 못 여는 파일일 때 오류 창 뜬 키노트를 그대로 둠');
    ok(/리브레오피스\(libreoffice\.org\)/.test(conv.failMessage(['키노트: 못 엶'], false, 'darwin')) && !/libreoffice\.org/.test(conv.failMessage(['리브레오피스: x'], true, 'darwin')), '바꾸지 못했을 때 리브레오피스 설치 안내가 없음(또는 이미 있는데 권함)');
    if (process.platform === 'darwin') {
      const out = path.join(DATA, 'kn.scpt');
      require('child_process').execFileSync('osacompile', ['-o', out, '-e', conv.KEYNOTE_SCRIPT]);   // 문법만 확인 (실행하지 않음)
    }
    const save = process.env.WC_TEST_PPT_PDF; process.env.WC_TEST_PPT_PDF = '';
    try { await conv.pptToPdf(tmp, '.pptx'); ok(false, '변환 프로그램이 없는데 성공함'); }
    catch (e) { ok(e.code === 'NO_CONVERTER' && /PDF·악보/.test(e.message), '안내 문구: ' + e.message); }
    finally { if (save === undefined) delete process.env.WC_TEST_PPT_PDF; else process.env.WC_TEST_PPT_PDF = save; }
  });
  await check("PPT 방송: 글자로 가져온 PPT 슬라이드도 방송(OBS)에는 자막 글자가 아니라 PPT 화면 그대로 (그림 보내기 '사람 원'·'화면 일부'가 적용됨)", async () => {
    const it = await api('POST', '/api/items', { type: 'ppt', title: '방송점검 PPT', slides: [{ text: '제목 글자', ppt: true, elements: [{ id: 'e1', type: 'text', x: 5, y: 5, w: 90, h: 20, text: '제목 글자', size: 40 }] }] });
    const r = fs.readFileSync(path.join(ROOT, 'public', 'render.js'), 'utf8');
    ok(/const isVisual = s => [^\n]*s\.ppt/.test(r), "PPT 슬라이드(s.ppt)를 그림으로 보지 않음");
    ok((await api('GET', '/api/state')).items.find(i => i.id === it.id).slides[0].ppt === true, "PPT 표시(ppt)가 저장되지 않음");
    await api('DELETE', '/api/items/' + it.id);
  });
  await check('다른 사이트에서 온 요청은 막힘', async () => {
    const r = await fetch(BASE + '/api/live', { method: 'POST', headers: { Origin: 'http://evil.example', 'Content-Type': 'application/json' }, body: '{}' });
    ok(r.status === 403, '막히지 않음: ' + r.status);
  });
  await check('가사 나누기 (빈 줄·#후렴 이름)', async () => {
    const sl = await api('POST', '/api/split', { text: '#1절\n가\n나\n다\n\n#후렴\n라', lines: 2 });
    ok(sl.length === 3 && sl[0].label === '1절' && sl[2].label === '후렴', JSON.stringify(sl));
  });
  let song;
  await check('찬양 만들기·고치기 (콘티 키·BPM·메모)', async () => {
    song = await api('POST', '/api/items', { type: 'song', title: '점검 찬양', slides: [{ text: '첫 줄\n둘째 줄' }, { text: '셋째' }], key: 'G', bpm: 72, memo: '후렴 2번', place: true });
    const u = await api('PUT', '/api/items/' + song.id, { key: 'A', bpm: 999 });
    ok(u.key === 'A' && u.bpm === 300 && u.memo === '후렴 2번', JSON.stringify(u));
  });
  await check('송출: 다음·이전·모두 끄기·검은 화면', async () => {
    let s = await api('POST', '/api/live', { itemId: song.id, index: 0 });
    ok(s.slide?.text === '첫 줄\n둘째 줄', '첫 슬라이드가 아님');
    s = await api('POST', '/api/live', { step: 1 }); ok(s.live.index === 1, '다음이 안 됨');
    s = await api('POST', '/api/live', { reset: true }); ok(s.live.clear && !s.live.black && !s.live.mediaBg, '모두 끄기 상태가 다름');
    s = await api('POST', '/api/live', { black: true }); ok(s.live.black, '검은 화면이 안 됨');
    await api('POST', '/api/live', { black: false });
  });
  await check('📜 전체 이어 보기: 켜면 자료 끝에서 다음 자료로(빈 자료는 건너뜀)·처음에서 앞 자료 끝으로·다음 미리보기, 끄면 지금처럼 자료 안에서 멈춤', async () => {
    const before = (await api('GET', '/api/state')).currentServiceId;
    await api('POST', '/api/services', { name: '이어 보기 점검' });
    const mk = (title, texts) => api('POST', '/api/items', { type: 'text', title, slides: texts.map(text => ({ text })), place: true });
    const A = await mk('이어A', ['A1', 'A2']), E = await mk('이어빈', []), B = await mk('이어B', ['B1']);
    try {
      let s = await api('POST', '/api/live', { itemId: A.id, index: 1 });
      ok(s.next === null, '꺼져 있을 때 마지막 장의 다음이 있음: ' + JSON.stringify(s.next));
      s = await api('POST', '/api/live', { step: 1 }); ok(s.live.itemId === A.id && s.live.index === 1, '꺼져 있는데 다음 자료로 넘어감');
      await api('PUT', '/api/settings', { continuous: true });
      s = await api('POST', '/api/live', { itemId: A.id, index: 1 }); ok(s.next?.text === 'B1', '다음 미리보기가 다음 자료 첫 장이 아님: ' + JSON.stringify(s.next));
      s = await api('POST', '/api/live', { step: 1 }); ok(s.live.itemId === B.id && s.live.index === 0 && s.slide?.text === 'B1', '다음 자료로 안 넘어감(빈 자료를 건너뛰어야 함): ' + JSON.stringify(s.live));
      s = await api('POST', '/api/live', { step: 1 }); ok(s.live.itemId === B.id && s.live.index === 0, '마지막 자료 끝에서 더 넘어감');
      s = await api('POST', '/api/live', { step: -1 }); ok(s.live.itemId === A.id && s.live.index === 1, '앞 자료 마지막 장으로 안 돌아감: ' + JSON.stringify(s.live));
      s = await api('POST', '/api/live', { step: -1 }); ok(s.live.itemId === A.id && s.live.index === 0, '자료 안에서 이전이 안 됨');
    } finally {
      await api('PUT', '/api/settings', { continuous: false });
      await api('PUT', '/api/current-service', { id: before });
      await api('POST', '/api/live', { reset: true });
    }
    ok(E.id, '빈 자료가 안 만들어짐');
  });
  await check('로고: 검은 바탕 / 배경 위에 로고만', async () => {
    const media = await api('GET', '/api/media');
    await api('PUT', '/api/settings', { logoStyle: { screenBg: 'black' } });
    let s = await api('POST', '/api/live', { logo: true }); ok(s.live.logo && s.live.black, '검은 바탕 로고가 아님');
    await api('POST', '/api/live', { logo: false });
    await api('PUT', '/api/settings', { logoStyle: { screenBg: 'over' } });
    await api('POST', '/api/live', { mediaBg: media[0].url });
    s = await api('POST', '/api/live', { logo: true }); ok(s.live.logo && !s.live.black && s.live.mediaBg, '배경 위 로고가 아님');
    s = await api('POST', '/api/live', { itemId: song.id, index: 0 }); ok(!s.live.logo, '슬라이드를 눌러도 로고가 안 꺼짐');
    await api('POST', '/api/live', { reset: true });
  });
  await check('화면 위 그림: 띄우고 빼도 배경·슬라이드는 그대로', async () => {
    const media = await api('GET', '/api/media');
    await api('POST', '/api/live', { itemId: song.id, index: 0 });
    await api('POST', '/api/live', { mediaBg: media[0].url });
    let s = await api('POST', '/api/live', { mediaTop: media[1].url }); ok(s.live.mediaTop, '위에 안 뜸');
    s = await api('POST', '/api/live', { mediaTop: null }); ok(!s.live.mediaTop && s.live.mediaBg && s.live.itemId === song.id, '그림을 빼자 다른 것도 바뀜');
    await api('POST', '/api/live', { reset: true });
  });
  await check('찬송가: 파일 가져와 번호로 찾기 (1절·후렴 순서)', async () => {
    const fd = new FormData();
    fd.append('file', new Blob(['999장 점검 찬송\n1. 가\n나\n\n2. 다\n라\n\n후렴\n마\n']), 'hymn.txt');
    const r = await api('POST', '/api/hymns/upload', fd); ok(r.count === 1, JSON.stringify(r));
    const h = await api('GET', '/api/hymns/999');
    ok(h.title === '찬송가 999장 점검 찬송' && h.arr.join(',') === '1절,후렴,2절,후렴', JSON.stringify(h));
  });
  await check('찬송가: 제목·가사로 찾기, 인터넷에서 넣은 곡 번호 기억', async () => {
    const byTitle = await api('GET', '/api/hymns-search?q=' + encodeURIComponent('점검 찬송'));
    const byLine = await api('GET', '/api/hymns-search?q=' + encodeURIComponent('가나'));
    ok(byTitle[0]?.num === 999 && byLine[0]?.num === 999, JSON.stringify([byTitle, byLine]));
    const l = await api('POST', '/api/hymns/learn', { num: 555, title: '기억 점검곡', lyrics: '#1절\n하나\n\n#후렴\n둘' });
    ok(l.title === '찬송가 555장 기억 점검곡' && l.arr.join(',') === '1절,후렴', JSON.stringify(l));
    const again = await api('GET', '/api/hymns/555'); ok(again.title === l.title, '번호로 다시 안 나옴');
  });
  await check('웹 편집기(PIN)에서는 기억된 찬송가를 덮어쓸 수 없음', async () => {
    const ip = Object.values(os.networkInterfaces()).flat().find(n => n && n.family === 'IPv4' && !n.internal)?.address;
    if (!ip) return;   // 네트워크가 없으면 건너뜀
    const R = `http://${ip}:${PORT}`, st = await api('GET', '/api/state');
    const lg = await fetch(R + '/api/login', { method: 'POST', headers: { Origin: R, 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: st.settings.pin }) });
    const cookie = (lg.headers.get('set-cookie') || '').split(';')[0]; ok(cookie, 'PIN 로그인이 안 됨');
    const post = num => fetch(R + '/api/hymns/learn', { method: 'POST', headers: { Origin: R, Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ num, title: '덮어쓰기', lyrics: '가' }) });
    const r1 = await post(555); ok(r1.status === 403, '이미 있는 555장을 덮어씀: ' + r1.status);
    const r2 = await post(556); ok(r2.status === 200, `새 번호는 기억해야 함: ${r2.status} ${(await r2.text()).slice(0, 120)}`);
  });
  await check('찬송가: 제목 없는 "N장" 줄 · 한 곡 한 파일(파일 이름 번호) · 여러 파일 한꺼번에 · EUC-KR · 못 읽은 파일 알림', async () => {
    const fd = new FormData();
    fd.append('file', new Blob(['990장\n1. 제목 없는 곡\n둘째 줄\n']), 'many.txt');                       // 제목 없이 'N장'만
    fd.append('file', new Blob(['1. 파일 이름 번호 곡\n둘째 줄\n\n후렴\n아멘\n']), '991장.txt');            // 안에 번호 없음 → 파일 이름
    fd.append('file', new Blob(['제992장 (통405) 옛 번호 붙은 곡\n1. 가사\n']), 'x.txt');                    // '제N장' · (통N) 빼기
    fd.append('file', new Blob([Buffer.from([0x31, 0x2e, 0x20, 0xc7, 0xd1, 0xb1, 0xdb, 0x0a])]), '993.txt');   // EUC-KR '1. 한글'
    fd.append('file', new Blob(['번호가 어디에도 없는 글\n']), '주보.txt');
    const r = await api('POST', '/api/hymns/upload', fd);
    ok(r.count === 4 && r.failed?.length === 1 && r.failed[0] === '주보.txt', JSON.stringify(r));
    const h = n => api('GET', '/api/hymns/' + n);
    ok((await h(990)).title === '찬송가 990장 제목 없는 곡', '제목 없는 곡: ' + (await h(990)).title);
    const h991 = await h(991); ok(h991.title === '찬송가 991장 파일 이름 번호 곡' && h991.arr.join(',') === '1절,후렴', JSON.stringify(h991));
    ok((await h(992)).title === '찬송가 992장 옛 번호 붙은 곡', '제N장: ' + (await h(992)).title);
    ok((await h(993)).lyrics.includes('한글'), 'EUC-KR: ' + (await h(993)).lyrics);
    const bad = new FormData(); bad.append('file', new Blob(['아무 번호 없음']), '가사.txt');
    ok((await api('POST', '/api/hymns/upload', bad, { allowFail: true })).status === 400, '못 읽는 파일을 받아들임');
  });
  await check('예배 순서 복제: 바로 아래에 따로 떨어진 사본 (고쳐도 원본 그대로)', async () => {
    const svc = await api('POST', '/api/services', { name: '복제 점검 예배' });
    const a = await api('POST', '/api/items', { type: 'notice', title: '복제 원본', theme: 'notice', slides: [{ text: '원본 글' }, { text: '둘째' }], place: true });
    const b = await api('POST', '/api/items', { type: 'notice', title: '다음 순서', slides: [{ text: '다음' }], place: true });
    await api('PUT', '/api/services/' + svc.id, { itemIds: [a.id, b.id] });
    const cp = await api('POST', `/api/items/${a.id}/copy`, { serviceId: svc.id });
    ok(cp.id !== a.id && cp.title === '복제 원본 (복사)' && cp.theme === 'notice' && cp.slides.length === 2 && cp.slides[0].id !== a.slides[0].id, JSON.stringify(cp));
    let st = await api('GET', '/api/state');
    ok(st.services.find(x => x.id === svc.id).itemIds.join() === [a.id, cp.id, b.id].join(), '바로 아래에 들어가지 않음');
    await api('PUT', '/api/items/' + cp.id, { slides: [{ text: '사본만 고침' }] });
    st = await api('GET', '/api/state');
    ok(st.items.find(i => i.id === a.id).slides[0].text === '원본 글', '사본을 고쳤더니 원본도 바뀜');
    ok((await api('POST', '/api/items/nope/copy', {}, { allowFail: true })).status === 404, '없는 자료를 복제함');
    await api('DELETE', '/api/services/' + svc.id).catch(() => {});
  });
  await check('🎨 내 모양: 저장(이상한 값 걸러짐) · 새로 넣을 때 기본 모양 · 지우면 그 모양을 쓰던 자료는 기본으로 · 백업에 들어감', async () => {
    const r = await api('PUT', '/api/themes/my_testa', { name: '우리 말씀', base: 'word', bg: '#3a1f0f', color: 'red;}', font: "x</style>", size: 99, bgImg: 'http://evil/x.png', motion: 'water', bold: false, evil: 1 });
    ok(r.theme.bg === '#3a1f0f' && !r.theme.color && !r.theme.font && r.theme.size === 30 && !r.theme.bgImg && r.theme.motion === 'water' && r.theme.bold === false && !('evil' in r.theme), JSON.stringify(r.theme));
    ok((await api('PUT', '/api/themes/word', { name: 'x' }, { allowFail: true })).status === 400, '기본 모양 이름표로 저장됨');
    await api('PUT', '/api/settings', { themeDefaults: { bible: 'my_testa', notice: 'my_nothere', song: '' } });
    let st = await api('GET', '/api/state');
    ok(st.settings.themes.my_testa?.name === '우리 말씀' && st.settings.themeDefaults.bible === 'my_testa' && !('notice' in st.settings.themeDefaults), JSON.stringify(st.settings.themeDefaults));
    ok(st.live.themes?.my_testa, '송출 화면에 내 모양이 안 감');
    const it = await api('POST', '/api/items', { type: 'bible', title: '모양 점검', theme: 'my_testa', slides: [{ text: '말씀' }] });
    ok(it.theme === 'my_testa', '자료에 내 모양이 안 붙음');
    // 백업 → 지우기 → 되살리기 하면 내 모양이 돌아옴
    const zip = await (await fetch(BASE + '/api/backup')).arrayBuffer();
    await api('DELETE', '/api/themes/my_testa');
    st = await api('GET', '/api/state');
    ok(!st.settings.themes.my_testa && st.items.find(i => i.id === it.id).theme === '' && !st.settings.themeDefaults.bible, '지운 모양이 남음');
    const fd = new FormData(); fd.append('file', new Blob([zip]), 'b.zip'); await api('POST', '/api/restore', fd);
    st = await api('GET', '/api/state');
    ok(st.settings.themes.my_testa?.bg === '#3a1f0f' && st.settings.themeDefaults.bible === 'my_testa', '백업에서 내 모양이 안 돌아옴');
  });
  await check('🔤 내 글꼴도 백업에 들어가고, 지운 뒤 되살리면 글꼴 파일과 목록이 돌아옴 · 이상한 글꼴 항목은 걸러짐', async () => {
    const woff = fs.readFileSync(path.join(ROOT, 'node_modules', '@fontsource', 'jua', 'files', fs.readdirSync(path.join(ROOT, 'node_modules', '@fontsource', 'jua', 'files')).find(f => /korean-400-normal\.woff2$/.test(f))));
    const fd = new FormData(); fd.append('file', new Blob([woff]), '백업 점검 글꼴.woff2');
    const r = await fetch(BASE + '/api/fonts', { method: 'POST', headers: { Origin: BASE }, body: fd }); const j = await r.json();
    const f = j.fonts?.find(x => x.name === '백업 점검 글꼴'); ok(f, '글꼴이 안 올라감: ' + JSON.stringify(j));
    const zipBuf = await (await fetch(BASE + '/api/backup')).arrayBuffer();
    const JSZip = require(path.join(ROOT, 'node_modules', 'jszip'));
    const z = await JSZip.loadAsync(zipBuf);
    ok(z.file('fonts/' + f.file), '백업 zip 에 글꼴 파일이 없음');
    // 이상한 글꼴 항목을 섞은 백업
    const dbj = JSON.parse(await z.file('db.json').async('string'));
    dbj.settings.fonts.push({ id: 'zzz', file: '../x.ttf', family: "x'}", name: 'x' }, { id: 'aaaaaaaaaaaa', file: 'aaaaaaaaaaaa.ttf', family: 'WCF aaaaaaaaaaaa', name: '파일 없음' });
    z.file('db.json', JSON.stringify(dbj)); z.file('fonts/../evil.ttf', 'x');
    const bad = await z.generateAsync({ type: 'nodebuffer' });
    await fetch(BASE + '/api/fonts/' + f.id, { method: 'DELETE', headers: { Origin: BASE } });
    ok(!(await api('GET', '/api/state')).settings.fonts.some(x => x.id === f.id), '지우기가 안 됨');
    const rf = new FormData(); rf.append('file', new Blob([bad]), 'b.zip'); await api('POST', '/api/restore', rf);
    const st = await api('GET', '/api/state');
    const back = st.settings.fonts.find(x => x.id === f.id);
    ok(back && back.name === '백업 점검 글꼴' && back.family === 'WCF ' + f.id, '되살려도 글꼴 목록이 안 돌아옴: ' + JSON.stringify(st.settings.fonts));
    ok((await fetch(BASE + '/myfonts/' + f.file)).status === 200, '되살려도 글꼴 파일이 안 돌아옴');
    ok(!st.settings.fonts.some(x => x.id === 'zzz' || x.id === 'aaaaaaaaaaaa'), '이상한 글꼴 항목이 들어옴: ' + JSON.stringify(st.settings.fonts));
    ok(!fs.existsSync(path.join(DATA, 'evil.ttf')), '글꼴 폴더 밖에 파일이 써짐');
    await fetch(BASE + '/api/fonts/' + f.id, { method: 'DELETE', headers: { Origin: BASE } });
  });
  await check('백업 받기 → 되살리기 (이상한 값은 걸러짐)', async () => {
    const r = await fetch(BASE + '/api/backup'); ok(r.ok, '백업 실패'); const zip = await r.arrayBuffer();
    const fd = new FormData(); fd.append('file', new Blob([zip]), 'b.zip');
    const rr = await api('POST', '/api/restore', fd); ok(rr.ok && rr.items >= 1, JSON.stringify(rr));
    const bad = new FormData(); bad.append('file', new Blob(['x']), 'x.zip');
    const b = await api('POST', '/api/restore', bad, { allowFail: true }); ok(b.status === 400, '깨진 파일을 받아들임');
  });
  await check('백업에 찬송가·교독문도 들어가고, 되살리면 돌아옴', async () => {
    const up = (url, name, text) => { const fd = new FormData(); fd.append('file', new Blob([text]), name); return api('POST', url, fd); };
    await up('/api/hymns/upload', '찬송가.txt', '999장 백업 점검 찬송\n1. 첫 줄\n둘째 줄\n');
    await up('/api/readings/upload', '교독문.txt', '1. 백업 점검 교독문\n가 줄\n나 줄\n');
    const before = await api('GET', '/api/state');
    const r = await fetch(BASE + '/api/backup'); const buf = Buffer.from(await r.arrayBuffer());
    const zip = await require(path.join(ROOT, 'node_modules', 'jszip')).loadAsync(buf);
    ok(zip.file('data/hymns.json') && zip.file('data/readings.json'), '백업에 찬송가·교독문이 없음: ' + Object.keys(zip.files).filter(n => !n.startsWith('media/')).join(', '));
    await api('DELETE', '/api/hymns'); await api('DELETE', '/api/readings');
    let st = await api('GET', '/api/state'); ok(st.hymnCount === 0 && st.readingCount === 0, '지우기가 안 됨');
    const fd = new FormData(); fd.append('file', new Blob([buf]), 'b.zip');
    await api('POST', '/api/restore', fd);
    st = await api('GET', '/api/state');
    ok(st.hymnCount === before.hymnCount && st.readingCount === before.readingCount, `되살린 뒤 찬송가 ${st.hymnCount}/${before.hymnCount} · 교독문 ${st.readingCount}/${before.readingCount}`);
    ok((await api('GET', '/api/readings/1?lines=2')).slides?.length >= 1, '되살린 교독문을 못 찾음');
  });
  await check('날마다 자동 보관본: 저장하면 backups/db-오늘.json 이 생김 (최근 14개)', async () => {
    await api('PUT', '/api/style', { main: { size: 6.3 } }); await sleep(400);
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const f = path.join(DATA, 'backups', `db-${day}.json`);
    await until(() => fs.existsSync(f), 5000);   // 저장이 늦게 끝나는 바쁜 컴퓨터에서도
    ok(fs.existsSync(f), '오늘 보관본이 없음');
    const j = JSON.parse(fs.readFileSync(f, 'utf8')); ok(Array.isArray(j.items) && j.items.length > 0, '보관본이 자료가 아님');
    const src = fs.readFileSync(path.join(ROOT, 'lib', 'store.js'), 'utf8'); ok(/KEEP_DAYS = 14/.test(src), '보관 개수 규칙이 바뀜');
  });
  await check('켤 때 정리: 아무 자료도 쓰지 않는 PPT·PDF 장 그림(ppt_·pdf_)만 지움 · 쓰는 그림·일반 사진은 그대로 (☑ 여러 장 골라 지운 뒤 남은 그림)', async () => {
    const D = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-prune-')), P = PORT + 41, B = `http://localhost:${P}`;
    fs.mkdirSync(path.join(D, 'media'));
    for (const f of ['ppt_쓰는장_ab12.jpg', 'ppt_뺀장_cd34.jpg', 'pdf_뺀장_ef56.jpg', '사진.jpg']) fs.writeFileSync(path.join(D, 'media', f), 'x');
    fs.writeFileSync(path.join(D, 'db.json'), JSON.stringify({ items: [{ id: 'bbbbbbbbbbbb', title: '설교 PPT', type: 'ppt', slides: [{ id: 'cccccccccccc', text: '', bg: '/media/ppt_쓰는장_ab12.jpg', fit: 'contain' }] }],
      services: [{ id: 'dddddddddddd', name: '예배', date: '2026-01-01', itemIds: ['bbbbbbbbbbbb'] }], currentServiceId: 'dddddddddddd', settings: { pin: '123456' } }));
    const s2 = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(P), WC_DATA_DIR: D, NO_OPEN: '1' }, stdio: 'ignore' });
    try {
      for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/me'); break; } catch { await sleep(200); } }
      await sleep(300);
      const left = fs.readdirSync(path.join(D, 'media')).map(f => f.normalize('NFC'));
      ok(left.includes('ppt_쓰는장_ab12.jpg') && left.includes('사진.jpg'), '쓰는 그림이나 일반 사진을 지움: ' + left.join(', '));
      ok(!left.includes('ppt_뺀장_cd34.jpg') && !left.includes('pdf_뺀장_ef56.jpg'), '아무도 안 쓰는 장 그림이 남음: ' + left.join(', '));
    } finally { s2.kill(); await sleep(300); fs.rmSync(D, { recursive: true, force: true }); }
  });
  await check('자료 파일이 깨지면 예시 자료로 덮어쓰지 않고, 깨진 파일은 남기고 최근 보관본으로 되살림', async () => {
    const run = async (setup) => {
      const D = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-broken-')), P = PORT + 40, B = `http://localhost:${P}`;
      setup(D);
      const s2 = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(P), WC_DATA_DIR: D, NO_OPEN: '1' }, stdio: 'ignore' });
      try {
        for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/me'); break; } catch { await sleep(200); } }
        const st = await (await fetch(B + '/api/state', { headers: { Origin: B } })).json();
        await sleep(400);
        return { st, files: fs.readdirSync(D), db: (() => { try { return JSON.parse(fs.readFileSync(path.join(D, 'db.json'), 'utf8')); } catch { return null; } })() };
      } finally { s2.kill(); await sleep(300); fs.rmSync(D, { recursive: true, force: true }); }
    };
    const good = { items: [{ id: 'aaaaaaaaaaaa', title: '보관본 찬양', type: 'song', slides: [{ text: '가' }] }], services: [], settings: { pin: '123456' } };
    // 1) 보관본이 있으면 그것으로
    let r = await run(D => {
      fs.writeFileSync(path.join(D, 'db.json'), '{ "items": [ 깨진');
      fs.mkdirSync(path.join(D, 'backups')); fs.writeFileSync(path.join(D, 'backups', 'db-2026-01-01.json'), JSON.stringify(good));
    });
    ok(r.st.items?.some(i => i.title === '보관본 찬양'), '보관본으로 되살리지 않음: ' + (r.st.items || []).map(i => i.title).slice(0, 3).join(', '));
    ok(r.st.recovered?.from === 'backups/db-2026-01-01.json', '운영 화면 알림 정보가 없음: ' + JSON.stringify(r.st.recovered));
    ok(r.files.some(f => /^db\.broken-\d+\.json$/.test(f)), '깨진 파일을 남기지 않음: ' + r.files.join(', '));
    ok(r.db?.items?.some(i => i.title === '보관본 찬양'), 'db.json 이 되살린 자료로 다시 쓰이지 않음');
    // 2) 보관본이 없으면 예시 자료로 시작하되 깨진 파일은 남김
    r = await run(D => fs.writeFileSync(path.join(D, 'db.json'), 'xx'));
    ok(r.st.items?.length > 0 && r.st.recovered && !r.st.recovered.from, '예시 자료·알림이 없음');
    ok(r.files.some(f => /^db\.broken-\d+\.json$/.test(f)), '깨진 파일을 남기지 않음(보관본 없음)');
  });
  await check("가사 찾기: 사이트가 막거나 느리면 '인터넷 끊김'이라고 하지 않음, 정말 끊겼을 때만 인터넷 안내 · 벅스가 막으면 [벅스에서 찾기] 안내", async () => {
    const http = require('http');
    // 가짜 가사 사이트: LRCLIB 는 처음 한 번 500 뒤 결과, 벅스는 늘 429 (자동 검색 막음)
    let lrcHits = 0, mode = 'retry-ok';
    const mock = http.createServer((req, res) => {
      if (req.url.startsWith('/api/search')) {
        lrcHits++;
        if (mode === 'down' || (mode === 'retry-ok' && lrcHits === 1)) { res.writeHead(500); return res.end('err'); }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify([{ trackName: '점검 찬양', artistName: '점검', plainLyrics: '첫 줄\n둘째 줄' }]));
      }
      res.writeHead(429, { 'Retry-After': '1' }); res.end('잠시만 기다려 주세요');
    });
    await new Promise(r => mock.listen(0, r));
    const MB = `http://localhost:${mock.address().port}`;
    // 열려 있지 않은 곳 = 연결 불가 (빈 번호를 잠깐 잡았다 놓음)
    const freePort = await new Promise(r => { const t = http.createServer(); t.listen(0, () => { const p = t.address().port; t.close(() => r(p)); }); });
    const dead = `http://127.0.0.1:${freePort}`;
    const run = async (env, fn) => {
      const D = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-lyr-')), P = PORT + 50, B = `http://localhost:${P}`;
      const s2 = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(P), WC_DATA_DIR: D, NO_OPEN: '1', ...env }, stdio: 'ignore' });
      try {
        for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/me'); break; } catch { await sleep(200); } }
        const r = await fetch(B + '/api/lyrics?q=' + encodeURIComponent('점검'), { headers: { Origin: B } });
        return await fn(r.status, await r.json(), r.headers);
      } finally { s2.kill(); await sleep(300); fs.rmSync(D, { recursive: true, force: true }); }
    };
    try {
      // 1) LRCLIB 가 한 번 실패해도 다시 물어 찾음, 벅스가 막혀도 결과는 나옴
      await run({ WC_LYRICS_LRCLIB: MB, WC_LYRICS_BUGS: MB, WC_LYRICS_GENIE: MB }, (st, j, h) => {
        ok(st === 200 && Array.isArray(j) && j[0]?.title === '점검 찬양', `다시 묻기가 안 됨: ${st} ${JSON.stringify(j).slice(0, 120)}`);
        ok(h.get('x-wc-bugs') === 'blocked', '벅스가 막혔다는 표시가 화면에 안 감');
        ok(lrcHits === 2, 'LRCLIB 에 다시 묻지 않음: ' + lrcHits);
      });
      // 2) 둘 다 사이트 문제(500·429) → 인터넷이 아니라 '사이트가 대답하지 않음'
      mode = 'down';
      await run({ WC_LYRICS_LRCLIB: MB, WC_LYRICS_BUGS: MB, WC_LYRICS_GENIE: MB }, (st, j) => {
        ok(st === 502 && j.code === 'busy' && !/인터넷에 연결/.test(j.error) && /벅스/.test(j.error), `사이트 문제를 인터넷 끊김으로 알림(또는 벅스 안내 없음): ${JSON.stringify(j)}`);
      });
      // 3) 정말 연결이 안 되면 인터넷 안내
      await run({ WC_LYRICS_LRCLIB: dead, WC_LYRICS_BUGS: dead, WC_LYRICS_GENIE: dead }, (st, j, h) => {
        ok(st === 502 && j.code === 'offline' && /인터넷/.test(j.error), `연결 불가인데 인터넷 안내가 없음: ${JSON.stringify(j)}`);
        ok(!h.get('x-wc-bugs'), '인터넷이 끊겼는데 벅스가 막았다고 함');
      });
    } finally { mock.close(); }
  });
  await check('가사 찾기: 지니에서도 찾음 (LRCLIB 에 없고 벅스가 막아도) · 띄어쓰기 없앤 제목으로 다시 찾음 · 가사 없는 곡은 뺌', async () => {
    const http = require('http');
    const queries = [];
    const mock = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/api/search') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('[]'); }   // LRCLIB: 없음
      if (u.pathname === '/search/searchSong') {
        const q = u.searchParams.get('query'); queries.push(q);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        if (q !== '주품에') return res.end('<table></table>');   // 띄어쓰기 있는 제목으로는 못 찾음
        return res.end(`<table>
          <tr class="list" songid="111"><td><a href="#" class="title ellipsis" title="주 품에">주 품에</a><a href="#" class="artist ellipsis">점검 &amp; 찬양팀</a></td></tr>
          <tr class="list" songid="222"><td><a href="#" class="title ellipsis" title="가사 없는 곡">x</a><a href="#" class="artist ellipsis">누구</a></td></tr>
        </table>`);
      }
      if (u.pathname === '/detail/songInfo') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(u.searchParams.get('xgnm') === '111'
          ? '<pre id="pLyrics"><p>  주 품에 품으소서<br>능력의 팔로 덮으소서<br><br><br>두려움 없이</p></pre>'
          : '<pre id="pLyrics"><p>가사 정보가 없습니다.</p></pre>');
      }
      res.writeHead(429); res.end('막음');   // 벅스: 자동 검색 막음
    });
    await new Promise(r => mock.listen(0, r));
    const MB = `http://localhost:${mock.address().port}`;
    const D = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-lyr-')), P = PORT + 51, B = `http://localhost:${P}`;
    const s2 = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(P), WC_DATA_DIR: D, NO_OPEN: '1', WC_LYRICS_LRCLIB: MB, WC_LYRICS_BUGS: MB, WC_LYRICS_GENIE: MB }, stdio: 'ignore' });
    try {
      for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/me'); break; } catch { await sleep(200); } }
      const r = await fetch(B + '/api/lyrics?q=' + encodeURIComponent('주 품에'), { headers: { Origin: B } });
      const j = await r.json();
      ok(r.status === 200 && Array.isArray(j) && j.length === 1, `지니 결과가 없거나 가사 없는 곡이 끼어 있음: ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
      ok(j[0]?.src === '지니' && j[0].title === '주 품에' && j[0].artist === '점검 & 찬양팀', '지니 곡 제목·가수가 다름: ' + JSON.stringify(j[0]));
      ok(j[0]?.text === '주 품에 품으소서\n능력의 팔로 덮으소서\n\n두려움 없이', '지니 가사 정리가 다름: ' + JSON.stringify(j[0]?.text));
      ok(queries.includes('주 품에') && queries.includes('주품에'), '띄어쓰기 없앤 제목으로 다시 찾지 않음: ' + JSON.stringify(queries));
      ok(r.headers.get('x-wc-bugs') === 'blocked', '벅스가 막혔다는 표시가 없어짐');
    } finally { s2.kill(); await sleep(300); fs.rmSync(D, { recursive: true, force: true }); mock.close(); }
  });
  await check('설정: 언어·화면 비율·스타일 저장', async () => {
    await api('PUT', '/api/style', { main: { aspect: '4:3', size: 7 } });
    const st = await api('GET', '/api/state'); ok(st.style.main.aspect === '4:3' && st.style.main.size === 7, '스타일 저장 안 됨');
    await api('PUT', '/api/style', { main: { aspect: '16:9' } });
  });

  await check('🎨 자막 스타일 종류별(서버): 광고만 따로 저장 · 이상한 값·화면 비율은 걸러짐 · 전체 글자 크기를 바꿔도 종류별 값은 남음 · 백업에 들어감', async () => {
    const r = await api('PUT', '/api/style', { main: {}, overlay: {}, byType: { notice: { main: { bg: '#123456', color: 'red;}', aspect: '4:3', size: 99 }, overlay: { box: '#aa0000', position: 'top' } }, ppt: { main: { bg: '#ffffff' } }, song: { main: {}, overlay: {} } } });
    ok(r.byType?.notice?.main?.bg === '#123456' && !r.byType.notice.main.color && !('aspect' in r.byType.notice.main) && r.byType.notice.main.size === 30, JSON.stringify(r.byType));
    ok(r.byType.notice.overlay.position === 'top' && !r.byType.ppt && !r.byType.song, '빈 종류·없는 종류가 남음: ' + JSON.stringify(r.byType));
    await api('PUT', '/api/style', { main: { size: 6.4 } });   // 운영 화면 글자 －＋ 처럼 byType 없이 보냄
    let st = await api('GET', '/api/state');
    ok(st.style.byType?.notice?.overlay?.box === '#aa0000' && st.style.main.size === 6.4, '전체를 바꾸면 종류별 값이 사라짐');
    const zip = await (await fetch(BASE + '/api/backup')).arrayBuffer();
    await api('PUT', '/api/style', { byType: {} });
    ok(!(await api('GET', '/api/state')).style.byType, '되돌리기(빈 값)가 안 됨');
    const fd = new FormData(); fd.append('file', new Blob([zip]), 'b.zip'); await api('POST', '/api/restore', fd);
    st = await api('GET', '/api/state');
    ok(st.style.byType?.notice?.main?.bg === '#123456', '백업에서 종류별 스타일이 안 돌아옴');
    await api('PUT', '/api/style', { byType: {} });
  });

  await check('미디어 여러 개 한 번에 지우기(서버): 고른 것만 지움 · 지금 배경이면 끔 · 자료 폴더 밖 파일은 못 지움', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const fd = new FormData(); ['mdel_a.png', 'mdel_b.png', 'mdel_c.png'].forEach(n => fd.append('files', new Blob([png]), n));
    const up = await api('POST', '/api/media', fd);
    ok(up.length === 3, '올리기 실패: ' + JSON.stringify(up));
    await api('POST', '/api/live', { mediaBg: up[0].url });
    fs.writeFileSync(path.join(DATA, 'keep-me.txt'), 'x');
    const r = await api('POST', '/api/media/delete', { names: [up[0].name, up[1].name, '../keep-me.txt', '..'] });
    const left = (await api('GET', '/api/media')).map(m => m.name);
    ok(!left.includes(up[0].name) && !left.includes(up[1].name) && left.includes(up[2].name), '고른 것만 지워지지 않음: ' + left.join(','));
    ok(fs.existsSync(path.join(DATA, 'keep-me.txt')), '자료 폴더 밖 파일이 지워짐');
    ok(!(await api('GET', '/api/state')).live.mediaBg, '지운 파일이 배경으로 남음');
    await api('POST', '/api/media/delete', { names: [up[2].name] });
  });

  // ── 화면 (헤드리스 크롬) ──
  if (!findChrome()) { console.log('\n[화면] 크롬이 없어 화면 점검은 건너뜀'); return; }
  console.log('\n[화면]');
  chrome = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-chrome-')));
  const c = chrome;
  // 운영 화면 열기 (앞 페이지 연결이 늦게 끊겨 '이미 열려 있음'이 뜨면 '이 창에서 계속')
  // 운영 화면 넘겨받기: 화면이 준비되고(자료 S·연결) '이미 열려 있음' 안내가 뜨면 '이 창에서 계속'을 눌러,
  // 정말 이 창이 운영 중이 될 때까지 기다림 (고정 시간만 기다리면 컴퓨터가 바쁠 때 넘겨받기 전에 다음 단계로 가서 실패함)
  const takeControl = async (p, settle = 2000) => {
    await p.go(BASE + '/control', settle);
    for (let i = 0; i < 40; i++) {
      const st = JSON.parse(await p.eval(`(() => { const b = document.querySelector('#wnTake'); if (b) b.click();
        return JSON.stringify({ ready: typeof S !== 'undefined' && !!S && typeof wsNow !== 'undefined' && !!wsNow && wsNow.readyState === 1, inactive: typeof inactive !== 'undefined' && inactive }); })()`));
      if (st.ready && !st.inactive) { await sleep(400); if (!(await p.eval(`!!document.querySelector('#wnTake')`))) return; }
      await sleep(250);
    }
  };
  const openControl = async () => {
    await takeControl(c, 2500);
    // 자료(S)를 다 받을 때까지 기다림 (늦으면 다음 점검이 빈 화면을 보게 됨)
    for (let i = 0; i < 40 && !(await c.eval(`typeof S !== 'undefined' && !!S`)); i++) await sleep(250);
    if (!(await c.eval(`typeof S !== 'undefined' && !!S`))) console.log('      (운영 화면 자료가 안 옴:', await c.eval(`fetch('/api/state').then(r => r.status + ' ' + r.statusText).catch(e => String(e))`), ')');
  };
  const noErr = () => { const e = c.errors.splice(0); ok(!e.length, '화면 오류: ' + e.join(' | ')); };
  // 화면 확인: 바로 한 번만 보지 않고, 될 때까지(최대 4초) 다시 봄 — 화면이 늦게 그려지는 바쁜 컴퓨터에서도 같은 것을 확인
  //   (확인만 하는 식에만 씀. 누르기·값 바꾸기가 든 식은 c.eval 그대로)
  const seen = (expr, ms = 4000) => until(() => c.eval(expr), ms);
  const seenOn = (p, expr, ms = 4000) => until(() => p.eval(expr), ms);
  await check('유튜브 영상: 주소 알아보기·일시정지·10초·끄기·모두 끄기', async () => {
    let r = await api('POST', '/api/live', { yt: { open: 'https://youtu.be/aqz-KE-bpKQ?t=1m30s' } });
    ok(r.live.yt?.id === 'aqz-KE-bpKQ' && r.live.yt.pos === 90 && r.live.yt.playing && r.live.yt.tv && !r.live.yt.obs, JSON.stringify(r.live.yt));
    await sleep(1200);
    r = await api('POST', '/api/live', { yt: { playing: false } });
    ok(!r.live.yt.playing && r.live.yt.pos >= 91 && r.live.yt.pos < 93, '일시정지 위치 ' + r.live.yt.pos);
    r = await api('POST', '/api/live', { yt: { step: -10 } }); ok(Math.abs(r.live.yt.pos - 81.5) < 2, '10초 뒤로 ' + r.live.yt.pos);
    r = await api('POST', '/api/live', { yt: { obs: true, sound: 'both' } }); ok(r.live.yt.obs && r.live.yt.sound === 'both', JSON.stringify(r.live.yt));
    r = await api('POST', '/api/live', { yt: { open: 'https://evil.example/watch?v=aqz-KE-bpKQ' } }); ok(r.live.yt?.id === 'aqz-KE-bpKQ', '이상한 주소가 영상을 바꿈');
    r = await api('POST', '/api/live', { yt: null }); ok(r.live.yt === null, '끄기 안 됨');
    await api('POST', '/api/live', { yt: { open: 'aqz-KE-bpKQ' } });
    r = await api('POST', '/api/live', { reset: true }); ok(r.live.yt === null, '모두 끄기에 영상이 남음');
  });
  await check('교독문: 파일 가져와 번호·제목으로 찾기 (다같이 따로)', async () => {
    const fd = new FormData();
    fd.append('file', new Blob(['98.점검 교독문\n가 줄\n나 줄\n다 줄&#160;\n(다같이)\n라 줄\n\n99. 시편 23편\n여호와는 나의 목자시니\n']), '교독문.txt');
    const r = await api('POST', '/api/readings/upload', fd); ok(r.count === 2, JSON.stringify(r));
    const g = await api('GET', '/api/readings/98?lines=2');
    ok(g.slides.map(s => s.text).join('|') === '가 줄\n나 줄|다 줄|(다같이)\n라 줄' && g.slides[0].ref === '교독문 98 점검 교독문', JSON.stringify(g.slides));
    const s = await api('GET', '/api/readings-search?q=' + encodeURIComponent('시편 23'));
    ok(s.length === 1 && s[0].num === 99, JSON.stringify(s));
  });
  await openControl();
  await check('운영 화면이 오류 없이 열림', async () => { ok(await seen(`!!document.querySelector('#slides')`), '운영 화면이 안 그려짐'); noErr(); });
  await check('찬양마다 배경 영상: 자료실 영상을 슬라이드 칸에 끌어다 놓으면 저장·예배당 화면 뒤에 깔림·✕로 빼기', async () => {
    const vid = (await api('GET', '/api/media')).find(m => /\.(mp4|mov|webm)$/i.test(m.url));
    ok(vid, '시험할 영상이 없음');
    const it = await api('POST', '/api/items', { title: '영상 점검곡', type: 'song', slides: [{ text: '가사 한 줄' }, { text: '가사 두 줄' }] });
    // 엉뚱한 주소는 저장하지 않음
    for (const bad of ['/media/../db.json', '/media/a.jpg', 'https://evil.example/a.mp4']) {
      const r = await api('PUT', '/api/items/' + it.id, { motionVideo: bad });
      ok(r.motionVideo === '', `잘못된 주소가 저장됨: ${bad}`);
    }
    c.errors.splice(0);
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`); await sleep(300);
    ok(await seen(`document.querySelector('#itemVid').classList.contains('hidden')`), '영상이 없는데 표시가 보임');
    // 끌어다 놓기 (자료실 칸 → 슬라이드 칸)
    await c.eval(`(() => { const dt = new DataTransfer(); dt.setData('application/x-wc-media', ${JSON.stringify(vid.url)});
      const box = document.querySelector('#slides');
      box.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      box.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return 1; })()`);
    await until(async () => (await api('GET', '/api/state')).items.find(x => x.id === it.id)?.motionVideo === vid.url, 5000);
    await until(() => c.eval(`!document.querySelector('#itemVid').classList.contains('hidden')`), 3000);
    let st = await api('GET', '/api/state'), saved = st.items.find(x => x.id === it.id);
    ok(saved.motionVideo === vid.url, `저장 안 됨: ${saved.motionVideo}`);
    ok(saved.slides.length === 2 && saved.slides[0].text === '가사 한 줄' && !saved.slides.some(s => s.bg), '슬라이드가 바뀜');
    ok(!(await c.eval(`document.querySelector('#itemVid').classList.contains('hidden')`)), '머리줄에 영상 표시가 없음');
    // 송출하면 예배당 화면 정보에 영상이 실리고, 화면 그리기에서 그 영상이 글자 뒤에 깔림
    const r = await api('POST', '/api/live', { itemId: it.id, index: 0 });
    ok(r.item?.motionVideo === vid.url, '송출 정보에 영상이 없음');
    const html = await c.eval(`(() => { const d = document.createElement('div'); WC.render(d, { slide: { text: '가' }, style: S.style, live: {}, item: { motionVideo: ${JSON.stringify(vid.url)} } }, 'main', { fade: false }); return d.innerHTML; })()`);
    ok(html.includes('m-video') && html.includes(vid.url), '예배당 화면에 영상이 안 깔림');
    // 미디어 배경(누르기)을 따로 내보내면 그것이 먼저 (기존 동작 유지)
    const html2 = await c.eval(`(() => { const d = document.createElement('div'); WC.render(d, { slide: { text: '가' }, style: S.style, live: { mediaBg: ${JSON.stringify(vid.url)} }, item: { motionVideo: ${JSON.stringify(vid.url)} } }, 'main', { fade: false }); return d.querySelectorAll('.m-video').length; })()`);
    ok(html2 === 0, '미디어 배경을 내보냈는데 찬양 영상도 함께 깔림');
    // ✕ 로 빼기
    await c.eval(`(document.querySelector('#itemVidOff').click(), 1)`); await sleep(700);
    st = await api('GET', '/api/state'); saved = st.items.find(x => x.id === it.id);
    ok(saved.motionVideo === '', '빼기가 안 됨');
    for (let i = 0; i < 15 && !(await c.eval(`document.querySelector('#itemVid').classList.contains('hidden')`)); i++) await sleep(200);   // 바쁠 때 화면이 늦게 바뀜
    ok(await seen(`document.querySelector('#itemVid').classList.contains('hidden')`), '빼도 표시가 남음');
    await api('POST', '/api/live', { reset: true });
    await api('DELETE', '/api/items/' + it.id);
    noErr();
  });
  await check('예배 순서: 끌어서 옮기기 (아래로·위로) + ↑↓ 화살표 그대로', async () => {
    const mk = t => api('POST', '/api/items', { title: t, type: 'phrase', slides: [{ text: t }] });
    const a = await mk('끌기 가'), b = await mk('끌기 나'), d = await mk('끌기 다');
    const svc = await api('POST', '/api/services', { name: '끌기 점검 예배' });
    await api('PUT', '/api/services/' + svc.id, { itemIds: [a.id, b.id, d.id] });
    await openControl(); c.errors.splice(0);
    const order = async () => (await api('GET', '/api/state')).services.find(x => x.id === svc.id).itemIds.map(id => [a, b, d].find(x => x.id === id).title.slice(-1)).join('');
    // from 번째를 to 번째 칸의 위(half=0)·아래(half=1)에 놓기
    const drag = (from, to, half) => c.eval(`(() => {
      const li = [...document.querySelectorAll('#serviceList li')], dt = new DataTransfer();
      li[${from}].dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
      const r = li[${to}].getBoundingClientRect(), y = r.top + r.height * (${half} ? 0.8 : 0.2);
      li[${to}].dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientY: y }));
      li[${to}].dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientY: y }));
      li[${from}].dispatchEvent(new DragEvent('dragend', { dataTransfer: dt, bubbles: true })); return 1; })()`);
    ok(await seen(`document.querySelector('#serviceList li').draggable`), '순서 칸을 끌 수 없음');
    await drag(0, 2, 1); await sleep(600); ok(await order() === '나다가', '맨 위를 맨 아래로: ' + await order());
    await drag(2, 0, 0); await sleep(600); ok(await order() === '가나다', '맨 아래를 맨 위로: ' + await order());
    await drag(0, 1, 1); await sleep(600); ok(await order() === '나가다', '한 칸 아래로: ' + await order());
    await drag(1, 1, 0); await sleep(600); ok(await order() === '나가다', '제자리에 놓았는데 바뀜: ' + await order());
    await c.eval(`(document.querySelectorAll('#serviceList li')[1].querySelector('[data-a=up]').click(), 1)`); await sleep(600);
    ok(await order() === '가나다', '↑ 화살표가 안 됨: ' + await order());
    noErr();
    await api('DELETE', '/api/services/' + svc.id).catch(() => {});
  });
  await check('예배 순서 ⧉ 복제 단추 · ⌘C/⌘V 붙여넣기 (⌘C 가 모두 끄기(C)를 누르지 않음)', async () => {
    const svc = await api('POST', '/api/services', { name: '복사 점검 예배' });
    const mk = t => api('POST', '/api/items', { title: t, type: 'phrase', slides: [{ text: t }] });
    const a = await mk('복사 가'), b = await mk('복사 나');
    await api('PUT', '/api/services/' + svc.id, { itemIds: [a.id, b.id] });
    await api('POST', '/api/live', { itemId: b.id, index: 0 });
    await openControl(); c.errors.splice(0);
    const order = async () => { const st = await api('GET', '/api/state'); return st.services.find(x => x.id === svc.id).itemIds.map(id => st.items.find(i => i.id === id)?.title).join('|'); };
    await c.eval(`(document.querySelector('#serviceList li [data-a=copy]').click(), 1)`); await sleep(800);
    ok(await order() === '복사 가|복사 가 (복사)|복사 나', '⧉ 단추: ' + await order());
    // ⌘C 로 '복사 나' 를 복사하고 맨 위 '복사 가' 를 고른 뒤 ⌘V → 그 아래에
    await c.eval(`(document.activeElement.blur(), select(${JSON.stringify(b.id)}), dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true })), 1)`); await sleep(300);
    ok(!(await api('GET', '/api/state')).live.live.clear, '⌘C 가 글자 지우기(C)를 눌렀음');
    await c.eval(`(select(${JSON.stringify(a.id)}), dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true })), 1)`); await sleep(900);
    ok(await order() === '복사 가|복사 나 (복사)|복사 가 (복사)|복사 나', '⌘V: ' + await order());
    noErr();
    await api('POST', '/api/live', { reset: true });
    await api('DELETE', '/api/services/' + svc.id).catch(() => {});
  });
  await check('🎨 내 모양: 설정 창에서 만들기 · 예배당 화면에 글꼴·배경 색·배경 사진 · OBS 는 자막 바 그대로', async () => {
    await openControl(); c.errors.splice(0);
    await c.eval(`(openSettings(), 1)`); await until(() => c.eval(`!!document.querySelector('#stThemeNew')`), 5000);
    await c.eval(`(document.querySelector('#stThemeNew').click(), 1)`); await until(() => c.eval(`!!document.querySelector('#dlgBody #tmSave')`), 5000);
    await c.eval(`(() => { const b = document.querySelector('#dlgBody'); b.querySelector('#tmName').value = '화면 점검 모양'; b.querySelector('#tmBg').value = '#3a1f0f';
      b.querySelector('#tmFont').value = "'Nanum Myeongjo', serif"; b.querySelector('#tmBg').dispatchEvent(new Event('input')); b.querySelector('#tmSave').click(); return 1; })()`);
    await until(async () => Object.values((await api('GET', '/api/state')).settings.themes || {}).some(t => t.name === '화면 점검 모양'), 5000);
    const st = await api('GET', '/api/state');
    const [key] = Object.entries(st.settings.themes).find(([, t]) => t.name === '화면 점검 모양') || [];
    ok(key, '새 모양이 저장되지 않음');
    await until(() => c.eval(`!!document.querySelector('#stMyThemes [data-te=${key}] .wc-screen *')`), 5000);
    ok(await seen(`!!document.querySelector('#stMyThemes [data-te=${key}] .wc-screen *')`), '설정 창에 내 모양 미리보기가 없음');
    ok(await seen(`[...document.querySelectorAll('#eTheme option, #stThemeDefs option')].some(o => o.value === ${JSON.stringify(key)})`), '모양 목록에 내 모양이 없음');
    noErr(); await c.eval(`(closeDlg(), 1)`);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const fd = new FormData(); fd.append('files', new Blob([png]), 'theme_bg.png');
    const [m] = await api('POST', '/api/media', fd);
    const it = await api('POST', '/api/items', { type: 'bible', title: '모양 화면 점검', theme: key, slides: [{ text: '여호와는 나의 목자시니', ref: '시 23:1' }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    await c.go(BASE + '/output?nohint', 2000);
    const look = () => c.eval(`(() => { const L = [...document.querySelectorAll('#screen > .wc-layer')].pop(), t = L?.querySelector('.wc-text-main');
      return { bg: L && getComputedStyle(L).backgroundColor, font: t && getComputedStyle(t).fontFamily, img: (document.querySelector('#screen > .wc-sbg .wc-bg') || L?.querySelector('.wc-bg'))?.style.backgroundImage || '', under: !!document.querySelector('#screen > .wc-sbg + .wc-layer, #screen > .wc-sbg ~ .wc-layer') }; })()`);
    let v = await look();
    ok(v.bg === 'rgb(58, 31, 15)' && /Nanum Myeongjo/.test(v.font), JSON.stringify(v));
    await api('PUT', '/api/themes/' + key, { ...st.settings.themes[key], bgImg: m.url }); await sleep(1000);
    v = await look(); ok(v.img.includes(m.url) && v.under && /Nanum Myeongjo/.test(v.font), '배경 사진이 글자 뒤에 안 깔림: ' + JSON.stringify(v));
    noErr();
    await c.go(BASE + '/overlay', 1500);
    ok(await seen(`!document.querySelector('.wc-bg') && (document.querySelector('.wc-ov-text')?.innerText || '').includes('목자')`), 'OBS 자막이 바뀜');
    noErr();
    await api('POST', '/api/live', { reset: true });
    await openControl(); c.errors.splice(0);   // 다음 점검은 운영 화면에서
  });
  // 맨 위·왼쪽 단추를 실제로 눌러 창이 열리는지 (v0.4.0~0.11.0 자막 스타일 단추 버그 같은 것 방지)
  for (const [sel, name] of [['#styleBtn', '🎨 자막 스타일'], ['#settingsBtn', '⚙︎ 설정'], ['#obsBtn', '🎥 OBS 자막 주소'], ['#mediaBtn', '🖼 미디어'],
    ['#newSong', '＋ 찬양'], ['#newBible', '＋ 성경'], ['#newHymn', '＋ 찬송가'], ['#newReading', '＋ 교독문'], ['#newPhrase', '＋ 문구·성찬'], ['#newNotice', '＋ 광고'],
    ['#newScore', '＋ PDF·악보'], ['#newHtml', '＋ HTML'], ['#svcConti', '📋 콘티']]) {
    await check(`단추 ${name} → 창이 열림`, async () => {
      c.errors.splice(0);   // 앞 점검의 오류가 넘어오지 않게
      await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), document.querySelector(${JSON.stringify(sel)}).click(), 1)`);
      await sleep(700);
      ok(await seen(`document.querySelector('#dlg').open`), '창이 안 열림');
      noErr();
      await c.eval(`(closeDlg(), 1)`); await sleep(150);
    });
  }
  await check('🎨 자막 스타일 종류별(화면): 광고 탭에서 바꾸면 광고만 바뀜(모양(테마)보다 먼저) · 찬양·전체는 그대로 · 탭에 • 표시 · 되돌리기', async () => {
    c.errors.splice(0);
    const html = await c.eval(`(() => {
      const style = { main: { ...S.style.main, bg: '#000000' }, overlay: { ...S.style.overlay, box: '#0b1d3a', position: 'bottom' },
        byType: { notice: { main: { bg: '#123456', font: 'serif' }, overlay: { box: '#aa0000', position: 'top' } } } };
      const out = {};
      for (const [k, type, theme] of [['n', 'notice', 'notice'], ['s', 'song', '']]) {
        const m = document.createElement('div'), o = document.createElement('div'); m.className = o.className = 'wc-screen'; document.body.append(m, o);
        const snap = { slide: { text: '교회 소식\\n내용' }, style, live: {}, item: { type, theme } };
        WC.render(m, snap, 'main', { fade: false, still: true }); WC.render(o, snap, 'overlay', { fade: false, still: true });
        out[k] = { main: m.innerHTML, ov: o.innerHTML }; m.remove(); o.remove();
      }
      return JSON.stringify(out);
    })()`);
    const h = JSON.parse(html);
    ok(/#123456|rgb\(18, 52, 86\)/i.test(h.n.main) && /serif/.test(h.n.main), '광고 예배당 화면에 광고 값이 안 들어감(모양보다 먼저여야 함)');
    ok(/170,0,0/.test(h.n.ov.replace(/\s/g, '')) && /top:4cqh/.test(h.n.ov), '광고 방송 자막에 광고 값이 안 들어감: ' + h.n.ov.slice(0, 200));
    ok(!/#123456/i.test(h.s.main) && !/170,0,0/.test(h.s.ov.replace(/\s/g, '')) && /bottom:5cqh/.test(h.s.ov), '찬양까지 광고 값으로 바뀜');
    // 창: 광고 탭 → 배경색 바꾸기 → 탭에 • → 적용하면 광고에만 저장
    if (!(await c.eval(`!!document.querySelector('#styleBtn') && typeof S !== 'undefined' && !!S`))) await openControl();   // 앞 점검이 다른 화면에 두고 갔으면
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), document.querySelector('#styleBtn').click(), 1)`);
    await until(() => c.eval(`!!document.querySelector('[data-tab="notice"]')`), 5000);
    await c.eval(`(document.querySelector('[data-tab="notice"]').click(), 1)`);
    await until(() => c.eval(`document.querySelector('[data-tab="notice"]')?.classList.contains('primary')`), 3000);
    ok(await seen(`document.querySelector('[data-tab="notice"]').classList.contains('primary') && document.querySelector('#m_aspect').disabled`), '광고 탭이 안 골라짐(또는 화면 비율이 잠기지 않음)');
    await c.eval(`(() => { const e = document.querySelector('#m_bg'); e.value = '#224466'; e.dispatchEvent(new Event('input')); return 1; })()`);
    await c.eval(`(document.querySelector('[data-tab=""]').click(), 1)`); await sleep(300);
    ok(await seen(`document.querySelector('[data-tab="notice"]').innerText.includes('•') && document.querySelector('#m_bg').value !== '#224466'`), '전체 탭에 광고 값이 보이거나 • 표시가 없음');
    await c.eval(`(document.querySelector('#sSave').click(), 1)`);
    await until(async () => (await api('GET', '/api/state')).style.byType?.notice?.main?.bg === '#224466', 5000);
    let st = await api('GET', '/api/state');
    ok(st.style.byType?.notice?.main?.bg === '#224466' && st.style.main.bg !== '#224466', '광고만 저장되지 않음: ' + JSON.stringify(st.style.byType));
    await until(() => c.eval(`!!S.style.byType?.notice && !(document.querySelector('#dlg')?.open)`), 5000);   // 운영 화면이 저장된 값을 받을 때까지
    await c.eval(`(document.querySelector('#styleBtn').click(), 1)`);
    await until(() => c.eval(`!!document.querySelector('[data-tab="notice"]')`), 5000);
    await c.eval(`(document.querySelector('[data-tab="notice"]').click(), 1)`);
    await until(() => c.eval(`!!document.querySelector('#sTypeReset')`), 5000);
    await c.eval(`(document.querySelector('#sTypeReset').click(), 1)`);
    await until(() => c.eval(`!document.querySelector('#sTypeReset')`), 3000);
    await c.eval(`(document.querySelector('#sSave').click(), 1)`);
    await until(async () => !(await api('GET', '/api/state')).style.byType, 5000);
    st = await api('GET', '/api/state');
    ok(!st.style.byType, '되돌리기가 안 됨: ' + JSON.stringify(st.style.byType));
    noErr();
  });
  await check('＋ 빈 슬라이드: 운영 화면은 지금 나가는 슬라이드 바로 뒤에(안 나가면 맨 끝에) · 편집 창은 슬라이드마다 그 뒤에', async () => {
    c.errors.splice(0);
    const it = await api('POST', '/api/items', { type: 'song', title: '빈칸 점검곡', slides: [{ text: '가' }, { text: '나' }, { text: '다' }] });
    await sleep(500);
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), select(${JSON.stringify(it.id)}), 1)`); await sleep(400);
    ok(await seen(`!document.querySelector('#addBlank').disabled`), '자료를 골랐는데 단추가 꺼져 있음');
    await api('POST', '/api/live', { itemId: it.id, index: 0 }); await sleep(500);
    await c.eval(`(document.querySelector('#addBlank').click(), 1)`); await sleep(700);
    let sl = (await api('GET', '/api/state')).items.find(i => i.id === it.id).slides.map(x => x.text);
    ok(JSON.stringify(sl) === JSON.stringify(['가', '', '나', '다']), '지금 슬라이드 뒤에 안 들어감: ' + JSON.stringify(sl));
    await api('POST', '/api/live', { reset: true }); await sleep(500);
    await c.eval(`(document.querySelector('#addBlank').click(), 1)`); await sleep(700);
    sl = (await api('GET', '/api/state')).items.find(i => i.id === it.id).slides.map(x => x.text);
    ok(JSON.stringify(sl) === JSON.stringify(['가', '', '나', '다', '']), '맨 끝에 안 들어감: ' + JSON.stringify(sl));
    // 편집 창: '다'(4번째) 뒤에 ＋
    await c.eval(`(openItemEditor(${JSON.stringify(it.id)}), 1)`); await sleep(600);
    await c.eval(`(document.querySelectorAll('#eSlides .slide-edit')[3].querySelector('[data-a="blank"]').click(), 1)`); await sleep(300);
    ok((await c.eval(`document.querySelectorAll('#eSlides .slide-edit').length`)) === 6, '편집 창에 빈 슬라이드가 안 생김');
    await c.eval(`(document.querySelector('#eSave').click(), 1)`); await sleep(800);
    sl = (await api('GET', '/api/state')).items.find(i => i.id === it.id).slides.map(x => x.text);
    ok(JSON.stringify(sl) === JSON.stringify(['가', '', '나', '다', '', '']), '편집 창에서 넣은 자리가 다름: ' + JSON.stringify(sl));
    await api('DELETE', '/api/items/' + it.id);
    noErr();
  });
  await check('🖼 모양(테마) 그림으로 고르기: 편집 창에서 모양마다 이 자료의 글로 작은 화면 · 누르면 그 모양으로 바뀌고 저장됨', async () => {
    await openControl(); c.errors.splice(0);
    const it = await api('POST', '/api/items', { type: 'text', title: '모양 그림 점검', theme: '', slides: [{ text: '모양 그림 점검 글' }], place: true });
    ok(await seen(`S.items.some(i => i.id === ${JSON.stringify(it.id)})`), '조종 화면에 새 자료가 안 들어옴');
    await c.eval(`(openItemEditor(${JSON.stringify(it.id)}), 1)`); await sleep(600);
    ok(await c.eval(`document.querySelector('#eThemePick').hidden`), '처음부터 그림 칸이 열려 있음 (접혀 있어야 함)');
    await c.eval(`(document.querySelector('#eThemeShow').click(), 1)`);
    ok(await seen(`document.querySelectorAll('#eThemePick [data-pt] .wc-screen *').length > 0`), '그림 칸에 미리보기 화면이 없음');
    const n = await c.eval(`[document.querySelectorAll('#eThemePick [data-pt]').length, document.querySelectorAll('#eTheme option').length]`);
    ok(n[0] === n[1], '그림 수와 모양 목록 수가 다름: ' + JSON.stringify(n));
    ok(await c.eval(`document.querySelector('#eThemePick').textContent.includes('말씀 · 명조')`), '모양 이름이 안 보임');
    ok(await c.eval(`[...document.querySelectorAll('#eThemePick [data-pt] .wc-screen')].some(e => e.textContent.includes('모양 그림 점검 글'))`), '미리보기에 이 자료의 글이 안 나옴');
    ok(await c.eval(`document.querySelector('#eThemePick [data-pt=""]').classList.contains('on')`), '지금 모양(기본)이 표시되지 않음');
    await c.eval(`(document.querySelector('#eThemePick [data-pt="word"]').click(), 1)`); await sleep(200);
    ok((await c.eval(`document.querySelector('#eTheme').value`)) === 'word', '그림을 눌러도 모양 목록이 안 바뀜');
    ok(await c.eval(`document.querySelector('#eThemePick [data-pt="word"]').classList.contains('on') && !document.querySelector('#eThemePick [data-pt=""]').classList.contains('on')`), '고른 그림 표시가 안 옮겨감');
    await c.eval(`(document.querySelector('#eThemeShow').click(), 1)`);
    ok(await c.eval(`document.querySelector('#eThemePick').hidden`), '그림 접기가 안 됨');
    await c.eval(`(document.querySelector('#eSave').click(), 1)`); await sleep(800);
    const th = (await api('GET', '/api/state')).items.find(i => i.id === it.id)?.theme;
    ok(th === 'word', '저장한 모양이 다름: ' + th);
    await api('DELETE', '/api/items/' + it.id);
    noErr();
  });
  await check('넘길 때: 잔상 없음(옛 글자는 바로 숨김) · 같은 슬라이드 배경(영상)은 다시 시작하지 않고 이어짐 · 미디어 배경보다 위 · 다른 배경이면 바뀜', async () => {
    c.errors.splice(0);
    const r = JSON.parse(await c.eval(`(async () => {
      const box = document.createElement('div'); box.className = 'wc-screen'; document.body.append(box);
      const snap = (text, bg, extra = {}) => ({ slide: { text, bg }, style: S.style, live: { ...extra }, item: { type: 'song', theme: '' } });
      WC.render(box, snap('첫째', '/media/bgA.mp4'), 'main', { fade: true });
      const v1 = box.querySelector('.wc-sbg video');
      WC.render(box, snap('둘째', '/media/bgA.mp4'), 'main', { fade: true });
      const v2 = box.querySelector('.wc-sbg video');
      const layers = [...box.querySelectorAll(':scope > .wc-layer')];
      const oldText = layers[0].querySelector('.wc-textwrap');
      const out = { same: !!v1 && v1 === v2, oldHidden: layers.length === 2 && oldText && oldText.style.visibility === 'hidden',
        newText: (layers[layers.length - 1].innerText || '').includes('둘째'), bgInLayer: !!layers[layers.length - 1].querySelector('.wc-bg') };
      WC.render(box, snap('셋째', '/media/bgB.jpg', { mediaBg: '/media/m.jpg' }), 'main', { fade: false });
      const kids = [...box.children].map(k => k.className);
      out.changed = !box.querySelector(':scope > .wc-sbg video') && /bgB/.test(box.querySelector(':scope > .wc-sbg')?.innerHTML || '');
      out.order = kids.indexOf('wc-mlayer') < kids.indexOf('wc-sbg') && kids.indexOf('wc-sbg') < kids.lastIndexOf('wc-layer');
      out.kids = kids.join(',');
      WC.render(box, { slide: null, style: S.style, live: { black: true }, item: null }, 'main', { fade: false });
      out.blackOff = !box.querySelector(':scope > .wc-sbg');
      box.remove(); return JSON.stringify(out);
    })()`));
    ok(r.same, '같은 배경 영상인데 슬라이드를 넘기면 새로 만들어짐(처음부터 다시 시작)');
    ok(r.oldHidden && r.newText, '옛 슬라이드 글자가 남아 잔상이 생김');
    ok(!r.bgInLayer, '배경이 슬라이드 층 안에 그대로 있음');
    ok(r.changed, '다른 배경으로 안 바뀜');
    ok(r.order, '층 순서가 다름(미디어 배경 < 슬라이드 배경 < 글자): ' + r.kids);
    ok(r.blackOff, '검은 화면인데 슬라이드 배경이 남음');
    noErr();
  });
  await check('PPT·그림 장 넘기기: 깜빡임 없음(새 그림이 준비될 때까지 옛 장이 그대로 보이고, 준비되면 바로 바뀜) · 다음 장 그림은 미리 받아 둠 · 방송(OBS) 그림 장도 같음 · 글자 장은 지금처럼 서서히', async () => {
    c.errors.splice(0);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const fd = new FormData(); ['pflip_1.png', 'pflip_2.png', 'pflip_3.png', 'pflip_4.png', 'pflip_5.png'].forEach(n => fd.append('files', new Blob([png]), n));
    const up = (await api('POST', '/api/media', fd)).map(u => u.url);
    ok(up.length === 5, '올리기 실패');
    const r = JSON.parse(await c.eval(`(async () => {
      const U = ${JSON.stringify(up)}, out = {};
      const pic = (u, next) => ({ slide: { text: '', bg: u, fit: 'contain', bgColor: '#000000' }, next: next ? { text: '', bg: next } : null, style: S.style, live: {}, item: { type: 'ppt', theme: '' } });
      const wait = ms => new Promise(r => setTimeout(r, ms));
      for (const mode of ['main', 'overlay']) {
        const box = document.createElement('div'); box.className = 'wc-screen'; document.body.append(box);
        const a = mode === 'main' ? 0 : 2;
        WC.render(box, pic(U[a], U[4]), mode, { fade: true });
        await wait(700);
        WC.render(box, pic(U[a + 1]), mode, { fade: true });
        // 바로 그 순간: 옛 장은 그대로 보이고(숨기지 않음), 새 장은 그림이 준비될 때까지 안 보임 → 빈 화면이 끼지 않음
        const L = [...box.querySelectorAll(':scope > .wc-layer')];
        const old = L[0], neu = L[L.length - 1];
        out[mode + 'Now'] = { n: L.length, oldShown: !!old && old !== neu && ![...old.querySelectorAll('*')].some(e => e.style.visibility === 'hidden') && old.style.opacity !== '0',
          newWait: neu.style.visibility === 'hidden' };
        await wait(1200);
        const L2 = [...box.querySelectorAll(':scope > .wc-layer')];
        out[mode + 'After'] = { n: L2.length, shown: L2[0] && L2[0].style.visibility !== 'hidden' && L2[0].style.opacity !== '0', bg: /pflip_/.test(L2[0]?.innerHTML || '') && L2[0].innerHTML.includes(U[a + 1].split('/').pop()) };
        box.remove();
      }
      out.preloaded = performance.getEntriesByType('resource').some(e => e.name.endsWith(U[4]));
      // 글자 장은 그대로: 옛 글자는 바로 숨기고 새 장이 서서히
      const box = document.createElement('div'); box.className = 'wc-screen'; document.body.append(box);
      const tx = t => ({ slide: { text: t }, style: S.style, live: {}, item: { type: 'song', theme: '' } });
      WC.render(box, tx('가'), 'main', { fade: true }); WC.render(box, tx('나'), 'main', { fade: true });
      const T = [...box.querySelectorAll(':scope > .wc-layer')];
      out.text = T.length === 2 && T[0].querySelector('.wc-textwrap')?.style.visibility === 'hidden' && T[1].style.visibility !== 'hidden';
      box.remove();
      return JSON.stringify(out);
    })()`));
    for (const m of ['main', 'overlay']) {
      ok(r[m + 'Now'].oldShown && r[m + 'Now'].newWait, `${m}: 넘기는 순간 옛 장을 숨김(빈 화면이 끼어 깜빡임): ` + JSON.stringify(r[m + 'Now']));
      ok(r[m + 'After'].n === 1 && r[m + 'After'].shown && r[m + 'After'].bg, `${m}: 새 그림 장으로 안 바뀜: ` + JSON.stringify(r[m + 'After']));
    }
    ok(r.preloaded, '다음 장 그림을 미리 받지 않음');
    ok(r.text, '글자 장 넘기기(잔상 없이 서서히)가 바뀜');
    await api('POST', '/api/media/delete', { names: up.map(u => u.split('/').pop()) });
    noErr();
  });
  await check('📺 예배당 화면 열기: 모니터를 고르면 그 모니터에 처음부터 전체화면 전용 창(누르기·F 키·안내 없음, 소리 바로) · 프롬프터는 전체화면 창 · /output?fs=1 로 열면 "한 번 누르면 전체화면" · OBS 화면에는 안내 없음', async () => {
    c.errors.splice(0);
    try {
      // 운영 화면: 모니터 두 대인 척 → 2번 모니터 고르기 → 전체화면 창으로 열기
      const r = JSON.parse(await c.eval(`(async () => {
        const S2 = [{ left: 0, top: 0, width: 1440, height: 900, availLeft: 0, availTop: 25, availWidth: 1440, availHeight: 875, label: '노트북', isPrimary: true },
                    { left: 1440, top: 0, width: 1920, height: 1080, availLeft: 1440, availTop: 0, availWidth: 1920, availHeight: 1080, label: 'TV', isPrimary: false }];
        const keep = { gsd: window.getScreenDetails, open: window.open }; let got = null;
        window.getScreenDetails = async () => ({ screens: S2, currentScreen: S2[0] });
        window.open = (u, n, f) => { got = { u, n, f }; return { moveTo() {}, resizeTo() {}, focus() {}, close() {} }; };
        try {
          const p = openOnScreen('/output'); await p;
          for (let i = 0; i < 20 && !document.querySelector('#dlgBody [data-scr="1"]'); i++) await new Promise(r => setTimeout(r, 100));
          const note = document.querySelector('#dlgBody')?.innerText || '';
          document.querySelector('#dlgBody button.scr-btn[data-scr="1"]').click();
          return JSON.stringify({ got, note });
        } finally { window.getScreenDetails = keep.gsd; window.open = keep.open; }
      })()`));
      // 예배당 화면은 창을 직접 열지 않고, 라온예배송출이 그 모니터에 '전체화면으로 시작하는' 전용 창을 띄움 (점검에서는 띄울 명령만 남김)
      ok(!r.got, '예배당 화면을 브라우저 창(window.open)으로 열었음: ' + JSON.stringify(r.got));
      ok(/처음부터 전체화면/.test(r.note), '모니터 고르기 창 안내가 다름: ' + r.note);
      await until(() => fs.existsSync(FAKE_LAUNCH), 5000);   // 운영 화면 → 서버 요청이 늦게 끝나도
      const L = JSON.parse(fs.readFileSync(FAKE_LAUNCH, 'utf8')).args;
      const has = x => L.includes(x);
      ok(has('--start-fullscreen') && has('--window-position=1440,0') && has('--window-size=1920,1080'), '2번 모니터에 전체화면으로 띄우지 않음: ' + L.join(' '));
      ok(has(`--app=${BASE}/output?nohint&dw=1`), '예배당 화면 주소가 다름(안내 없이): ' + L.join(' '));
      ok(L.some(a => a === '--user-data-dir=' + path.join(DATA, 'display-window')) && has('--autoplay-policy=no-user-gesture-required'), '전용 프로필·소리 바로 재생이 아님: ' + L.join(' '));
      // 모니터가 하나여도 창(흰 제목 줄)이 아니라 이 화면에 전체화면 전용 창
      fs.rmSync(FAKE_LAUNCH, { force: true });
      const one = JSON.parse(await c.eval(`(async () => {
        const S1 = [{ left: 0, top: 0, width: 1440, height: 900, availLeft: 0, availTop: 25, availWidth: 1440, availHeight: 875, label: '노트북', isPrimary: true }];
        const keep = { gsd: window.getScreenDetails, open: window.open }; let got = null;
        window.getScreenDetails = async () => ({ screens: S1, currentScreen: S1[0] });
        window.open = (u, n, f) => { got = { u, n, f }; return { close() {} }; };
        try { await openOnScreen('/output'); return JSON.stringify({ got, dlg: !!dlg.open }); }
        finally { window.getScreenDetails = keep.gsd; window.open = keep.open; }
      })()`));
      ok(!one.got && !one.dlg, '모니터 하나일 때 창으로 열었음(흰 제목 줄): ' + JSON.stringify(one));
      await until(() => fs.existsSync(FAKE_LAUNCH), 5000);
      const L1 = fs.existsSync(FAKE_LAUNCH) ? JSON.parse(fs.readFileSync(FAKE_LAUNCH, 'utf8')).args : [];
      ok(L1.includes('--start-fullscreen') && L1.includes(`--app=${BASE}/output?nohint&dw=1`), '모니터 하나일 때 전체화면 전용 창이 아님: ' + L1.join(' '));
      // 전용 창으로 연 예배당 화면: 안내 문구 없음
      await c.go(BASE + '/output?nohint&dw=1', 1200);
      ok(await seen(`!document.getElementById('hint')`), '전용 창 예배당 화면에 안내 문구가 나옴');
      // 프롬프터는 예전처럼 전체화면 창으로
      await takeControl(c);
      const r2 = JSON.parse(await c.eval(`(async () => {
        const S2 = [{ left: 0, top: 0, width: 1440, height: 900, availLeft: 0, availTop: 25, availWidth: 1440, availHeight: 875, label: '노트북', isPrimary: true },
                    { left: 1440, top: 0, width: 1920, height: 1080, availLeft: 1440, availTop: 0, availWidth: 1920, availHeight: 1080, label: 'TV', isPrimary: false }];
        const keep = { gsd: window.getScreenDetails, open: window.open }; let got = null;
        window.getScreenDetails = async () => ({ screens: S2, currentScreen: S2[0] });
        window.open = (u, n, f) => { got = { u, n, f }; return { moveTo() {}, resizeTo() {}, focus() {}, close() {} }; };
        try {
          await openOnScreen('/stage');
          for (let i = 0; i < 20 && !document.querySelector('#dlgBody [data-scr="1"]'); i++) await new Promise(r => setTimeout(r, 100));
          document.querySelector('#dlgBody button.scr-btn[data-scr="1"]').click();
          await new Promise(r => setTimeout(r, 300));
          return JSON.stringify({ got });
        } finally { window.getScreenDetails = keep.gsd; window.open = keep.open; }
      })()`));
      ok(r2.got && r2.got.u === '/stage?fs=1' && /(^|,)fullscreen(,|$)/.test(r2.got.f) && /left=1440/.test(r2.got.f), '프롬프터를 전체화면 창으로 열지 않음: ' + JSON.stringify(r2.got));
      // 예배당 화면(?fs=1): 큰 안내 → 한 번 누르면 전체화면
      await c.go(BASE + '/output?fs=1', 1500);
      const d = JSON.parse(await c.eval(`(() => { let asked = 0; document.documentElement.requestFullscreen = () => { asked++; return Promise.resolve(); };
        const h = document.getElementById('hint'); const big = !!h && h.classList.contains('big') && /한 번 누르면 전체화면/.test(h.innerText);
        document.body.click(); return JSON.stringify({ big, asked }); })()`));
      ok(d.big, '예배당 화면에 "한 번 누르면 전체화면" 안내가 없음');
      ok(d.asked === 1, '한 번 눌러도 전체화면을 하지 않음: ' + d.asked);
      // F 키: 영문 입력(f)·한글 입력(ㄹ, 키 자리 KeyF) 모두 전체화면 · ⌘F 는 건드리지 않음
      const k = JSON.parse(await c.eval(`(() => { let asked = 0; document.documentElement.requestFullscreen = () => { asked++; return Promise.resolve(); };
        const press = (key, code, meta) => dispatchEvent(new KeyboardEvent('keydown', { key, code, metaKey: !!meta }));
        const r = {}; press('f', 'KeyF'); r.en = asked; press('ㄹ', 'KeyF'); r.ko = asked; press('Process', 'KeyF'); r.ime = asked; press('f', 'KeyF', true); r.cmd = asked;
        return JSON.stringify(r); })()`));
      ok(k.en === 1 && k.ko === 2 && k.ime === 3 && k.cmd === 3, 'F 키(한글 입력 상태 포함)로 전체화면이 안 됨: ' + JSON.stringify(k));
      // 그냥 연 예배당 화면은 예전처럼 작은 안내, OBS 화면은 안내 없음·눌러도 전체화면 안 함
      await c.go(BASE + '/output', 1200);
      const plain = await c.eval(`(() => { const h = document.getElementById('hint'); return !!h && !h.classList.contains('big'); })()`);
      ok(plain, '그냥 연 예배당 화면의 안내가 바뀜');
      await c.go(BASE + '/overlay?fs=1', 1200);
      const ov = JSON.parse(await c.eval(`(() => { let asked = 0; document.documentElement.requestFullscreen = () => { asked++; return Promise.resolve(); };
        document.body.click(); return JSON.stringify({ hint: !!document.getElementById('hint'), asked }); })()`));
      ok(!ov.hint && ov.asked === 0, 'OBS 화면에 전체화면 안내가 나옴: ' + JSON.stringify(ov));
      ok(!c.errors.length, '화면 오류: ' + c.errors.join(' | '));
    } finally {
      await takeControl(c);   // 다음 점검은 운영 화면에서
    }
    noErr();
  });
  await check('영상 넣은 찬양: 슬라이드 칸마다 영상을 열지 않음(한 장면 그림 하나를 같이 씀) · 넘길 때 칸을 다시 그리지 않고 표시만 옮김 · 미디어 칸 영상은 미리 열지 않음 (윈도우 렉)', async () => {
    c.errors.splice(0);
    const vid = (await api('GET', '/api/media')).find(m => /\.mp4$/i.test(m.url));
    ok(vid, '시험용 영상이 없음');
    const it = await api('POST', '/api/items', { type: 'song', title: '영상 렉 점검', slides: [{ text: '하나' }, { text: '둘', bg: vid.url }, { text: '셋' }, { text: '넷' }], place: true });
    await api('PUT', '/api/items/' + it.id, { motionVideo: vid.url });
    await api('PUT', '/api/settings', { continuous: false });
    await c.go(BASE + '/control', 2000);
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`);
    await api('POST', '/api/live', { itemId: it.id, index: 0 }); await sleep(600);
    let r;
    for (let i = 0; i < 30; i++) {
      r = await c.eval(`(() => { const st = [...document.querySelectorAll('#slides .wc-vstill')];
        return { vids: document.querySelectorAll('#slides video').length, stills: st.length, filled: st.filter(e => e.style.backgroundImage.startsWith('url("data:image/jpeg')).length }; })()`);
      if (r.stills && r.filled === r.stills) break; await sleep(250);
    }
    ok(r.vids === 0, '슬라이드 칸에 영상(<video>)이 열려 있음: ' + JSON.stringify(r));
    ok(r.stills >= 4 && r.filled === r.stills, '슬라이드 칸에 영상 장면 그림이 안 나옴: ' + JSON.stringify(r));
    // 넘기기: 같은 칸이 그대로 있고 빨간 표시만 옮겨짐
    await c.eval(`(window.__card0 = document.querySelector('#slides .slide[data-i="0"]'), 1)`);
    await api('POST', '/api/live', { step: 1 }); await sleep(500);
    await api('POST', '/api/live', { step: 1 });
    await until(() => c.eval(`document.querySelector('#slides .slide.live')?.dataset.i === '2'`), 5000);   // 바쁜 컴퓨터에서도 표시가 옮겨질 때까지
    r = await c.eval(`({ same: window.__card0 === document.querySelector('#slides .slide[data-i="0"]') && document.body.contains(window.__card0),
      live: [...document.querySelectorAll('#slides .slide.live')].map(x => x.dataset.i) })`);
    ok(r.same, '넘길 때 슬라이드 칸을 모두 새로 그림');
    ok(r.live.length === 1 && r.live[0] === '2', '나가는 칸 표시가 안 옮겨짐: ' + JSON.stringify(r.live));
    // 다른 자료로 가면 그 자료 칸으로 바뀜 (기존 동작)
    const it2 = await api('POST', '/api/items', { type: 'text', title: '다른 자료', slides: [{ text: '가' }, { text: '나' }], place: true });
    await c.eval(`(select(${JSON.stringify(it2.id)}), 1)`);
    await api('POST', '/api/live', { itemId: it2.id, index: 1 }); await sleep(600);
    r = await c.eval(`({ n: document.querySelectorAll('#slides .slide:not(.hid)').length, live: document.querySelector('#slides .slide.live')?.dataset.i })`);
    ok(r.n === 2 && r.live === '1', '다른 자료로 갔는데 칸·표시가 안 맞음: ' + JSON.stringify(r));
    // 미디어 칸: 영상은 미리 열지 않고 장면 그림만
    for (let i = 0; i < 20; i++) { r = await c.eval(`(() => { const v = [...document.querySelectorAll('#mbGrid video')]; return { n: v.length, none: v.every(x => x.preload === 'none'), poster: v.filter(x => x.poster.startsWith('data:image')).length }; })()`); if (r.poster === r.n) break; await sleep(250); }
    ok(r.n > 0 && r.none, '미디어 칸 영상을 미리 엶: ' + JSON.stringify(r));
    ok(r.poster === r.n, '미디어 칸 영상에 장면 그림이 없음: ' + JSON.stringify(r));
    // 예배당 화면(썸네일이 아닌 화면)에서는 그대로 영상이 재생됨
    const tv = await c.eval(`(() => { const d = document.createElement('div'); WC.render(d, { slide: { text: '가', bg: ${JSON.stringify(vid.url)} }, style: S.style, live: {}, item: { motionVideo: ${JSON.stringify(vid.url)} } }, 'main', { fade: false }); return d.querySelectorAll('video[autoplay]').length; })()`);
    ok(tv >= 1, '예배당 화면에서 영상이 재생되지 않음: ' + tv);
    await api('POST', '/api/live', { reset: true });
    noErr();
  });
  await check('📺 방송도 예배당처럼: 켜면 OBS(방송 자막) 화면도 예배당 화면과 똑같이(배경·글자 화면 가득) · 끄면 다시 자막 바 · 방송 자막 끄기는 그대로 끔', async () => {
    c.errors.splice(0);
    const it = await api('POST', '/api/items', { type: 'song', title: '방송도 예배당처럼', slides: [{ text: '주 은혜 놀라워' }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0, obsMain: false, overlayOff: false });
    await c.go(BASE + '/overlay', 1500);
    const look = () => c.eval(`(() => { const s = document.querySelector('#screen'), L = [...s.querySelectorAll(':scope > .wc-layer')].pop();
      return { bar: !!L?.querySelector('.wc-ov'), main: !!L?.querySelector('.wc-text-main'), text: L?.innerText || '', bg: L ? getComputedStyle(L).backgroundColor : '', mbase: !!s.querySelector(':scope > .wc-mbase'), ar: s.dataset.ar || '' }; })()`);
    let r = await look();
    ok(r.bar && !r.main, '처음(끔)에 자막 바가 아님: ' + JSON.stringify(r));
    await api('POST', '/api/live', { obsMain: true }); await sleep(900);
    r = await look();
    ok(r.main && !r.bar && r.text.includes('주 은혜'), '켰는데 예배당 화면처럼 나오지 않음: ' + JSON.stringify(r));
    ok(r.bg !== 'rgba(0, 0, 0, 0)' || r.mbase, '화면 가득(바탕)이 아님: ' + JSON.stringify(r));
    await api('POST', '/api/live', { overlayOff: true }); await sleep(700);
    r = await look();
    ok(!r.main && !r.bar, '방송 자막 끄기인데 나감: ' + JSON.stringify(r));
    await api('POST', '/api/live', { overlayOff: false, obsMain: false }); await sleep(800);
    r = await look();
    ok(r.bar && !r.main && !r.mbase, '끄고 나서 자막 바로 안 돌아옴(또는 배경이 남음): ' + JSON.stringify(r));
    // 운영 화면 단추
    await takeControl(c);
    await c.eval(`(document.querySelector('#obsMain').click(), 1)`); await sleep(700);
    ok((await api('GET', '/api/state')).live.live.obsMain === true, '[📺 방송도 예배당처럼] 단추가 안 켜짐');
    ok(await seen(`document.querySelector('#obsMain').classList.contains('on')`), '단추에 켜짐 표시가 없음');
    await c.eval(`(document.querySelector('#obsMain').click(), 1)`); await sleep(700);
    ok((await api('GET', '/api/state')).live.live.obsMain === false, '다시 누르면 꺼져야 함');
    await api('POST', '/api/live', { reset: true });
    noErr();
  });
  await check('📹 OBS 화면(가상 카메라)을 예배당 화면에: 화면 가득·배경으로(가사는 위에)·끄기 · 운영 화면 단추에서 카메라 고르기 · 못 찾으면 운영 화면에 알림 · OBS 화면에는 안 나감', async () => {
    const W = require('ws');
    const cc = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-cam-')), 9341, ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']);
    let ws = null; const got = [];
    try {
      const it = await api('POST', '/api/items', { type: 'song', title: 'OBS 화면 점검', slides: [{ text: '찬양 가사 한 줄' }], place: true });
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      // 운영 화면: 단추 → 카메라 목록 → 띄우기
      await takeControl(cc);
      // 운영 화면 알림을 받아 볼 연결 (운영 창처럼)
      ws = new W(BASE.replace('http', 'ws') + '/ws', { headers: { origin: BASE } });
      await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
      ws.send(JSON.stringify({ type: 'hello', role: 'control' }));
      ws.on('message', m => { try { const d = JSON.parse(m); if (d.type === 'camErr') got.push(d.msg); } catch {} });
      await cc.eval(`(document.querySelector('#camBtn').click(), 1)`);
      let opts = [];
      for (let i = 0; i < 20; i++) { opts = await cc.eval(`[...document.querySelectorAll('#camDev option')].map(o => o.value && o.textContent)`); if (opts.some(Boolean)) break; await sleep(250); }
      ok(opts.some(Boolean), '카메라 목록이 비어 있음: ' + JSON.stringify(opts));
      // 모양 고르기: 동그라미가 글자와 같은 줄에 (동그라미만 따로 다른 줄로 밀리면 안 됨)
      const al = JSON.parse(await cc.eval(`JSON.stringify([...document.querySelectorAll('[name=camMode]')].map(r => { const a = r.getBoundingClientRect(), t = r.parentElement.querySelector('b').getBoundingClientRect();
        return { w: Math.round(a.width), dy: Math.round(Math.abs((a.top + a.height / 2) - (t.top + t.height / 2))), left: a.right <= t.left + 1 }; }))`));
      ok(al.length === 2 && al.every(x => x.w < 30 && x.dy <= 8 && x.left), '화면 가득·배경으로 동그라미가 글자와 줄이 안 맞음: ' + JSON.stringify(al));
      await cc.eval(`(document.querySelector('[name=camMode][value=top]').click(), document.querySelector('#camGo').click(), 1)`);
      let L = null; for (let i = 0; i < 25 && !L?.cam; i++) { await sleep(200); L = (await api('GET', '/api/state')).live.live; }   // 컴퓨터가 바쁠 때도 기다림
      ok(L.cam && L.cam.mode === 'top' && L.cam.dev && L.cam.label, '띄우기가 저장 안 됨: ' + JSON.stringify(L.cam));
      ok(await seenOn(cc, `document.querySelector('#camBtn').classList.contains('on') && !!document.querySelector('#pvMain > .wc-cam .wc-cam-ph') && !document.querySelector('#pvMain video.wc-cam-v')`), '운영 화면 단추 표시·미리보기 그림이 이상함(미리보기에서 카메라를 열면 안 됨)');
      // 예배당 화면: 실제로 카메라 화면이 나옴 (화면 가득 = 슬라이드 위)
      await cc.go(BASE + '/output', 1200);
      const tv = () => cc.eval(`(() => { const s = document.querySelector('#screen'), k = [...s.children].map(x => x.className), v = s.querySelector('.wc-cam video');
        return { k, play: !!(v && v.srcObject && v.srcObject.active && v.videoWidth > 0), z: s.querySelector(':scope > .wc-cam')?.style.zIndex || '', text: !!s.querySelector('.wc-text-main') }; })()`);
      let r;
      for (let i = 0; i < 30; i++) { r = await tv(); if (r.play) break; await sleep(250); }
      ok(r.play, '예배당 화면에 OBS 화면(카메라)이 안 나옴: ' + JSON.stringify(r));
      ok(r.z === '5', '화면 가득인데 슬라이드 위가 아님: ' + JSON.stringify(r));
      // 배경으로: 슬라이드 글자 아래, 움직이는 배경은 쉼
      await api('POST', '/api/live', { cam: { ...L.cam, mode: 'bg' } }); await sleep(900);
      r = await tv();
      const ci = r.k.indexOf('wc-cam'), li = r.k.lastIndexOf('wc-layer');
      ok(r.play && ci >= 0 && ci < li && r.text && !r.k.includes('wc-mbase'), '배경으로가 가사 아래에 깔리지 않음: ' + JSON.stringify(r));
      ok(await seenOn(cc, `getComputedStyle([...document.querySelectorAll('#screen > .wc-layer')].pop()).backgroundColor === 'rgba(0, 0, 0, 0)'`), '배경으로인데 슬라이드 바탕이 가림');
      // OBS(방송도 예배당처럼)에는 카메라 층이 없음 (화면이 화면을 비추는 되울림 방지)
      await api('POST', '/api/live', { obsMain: true });
      await c.go(BASE + '/overlay', 1200);
      ok(await seen(`!document.querySelector('#screen .wc-cam') && !!document.querySelector('#screen .wc-text-main')`), 'OBS 화면에 카메라 층이 들어감');
      await api('POST', '/api/live', { obsMain: false });
      // 끄기: 층이 사라지고 카메라도 닫힘
      await cc.eval(`(window.__tracks = document.querySelector('#screen .wc-cam video').srcObject.getTracks(), 1)`);
      await api('POST', '/api/live', { cam: null }); await sleep(900);
      ok(await seenOn(cc, `!document.querySelector('#screen .wc-cam') && window.__tracks.every(t => t.readyState === 'ended')`), '끄기 뒤에도 카메라가 열려 있음');
      // 없는 카메라: 예배당 화면은 그대로, 운영 화면에 알림
      await api('POST', '/api/live', { cam: { mode: 'top', dev: 'nope', label: '없는 카메라' } });
      for (let i = 0; i < 20 && !got.length; i++) await sleep(250);
      ok(got.some(m => m.includes('없는 카메라') && m.includes('찾지 못했습니다')), '못 찾았다는 알림이 운영 화면에 안 옴: ' + JSON.stringify(got));
      // 이상한 값은 막음 · 모두 끄기로 꺼짐
      await api('POST', '/api/live', { cam: { mode: 'evil' } });
      ok((await api('GET', '/api/state')).live.live.cam === null, '이상한 모양이 저장됨');
      await api('POST', '/api/live', { cam: { mode: 'bg', dev: '', label: 'x' } }); await api('POST', '/api/live', { reset: true });
      ok((await api('GET', '/api/state')).live.live.cam === null, '모두 끄기로 OBS 화면이 안 꺼짐');
      ok(!cc.errors.length, '화면 오류: ' + cc.errors.join(' | '));
    } finally {
      try { ws?.close(); } catch {} cc.close();
      await takeControl(c);   // 다음 점검은 운영 화면에서
    }
    noErr();
  });
  await check('📹 OBS 화면 더하기 (PR #2 smdjoo 님 의견): ① 배경 위 글자를 방송 자막처럼 아래 바로(그림·악보는 그대로) ② 마지막에 쓴 화면·모양을 프로그램이 기억해 창에 미리 골라 둠 ③ 휴대폰 리모컨 📹 단추로 그 화면 켜고 끄기', async () => {
    const it = await api('POST', '/api/items', { type: 'song', title: '아래 바 점검', slides: [{ text: '주님의 은혜 넘치네' }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    // ② 서버가 마지막 값을 기억 · 화면 가득에는 아래 바가 없음
    let L = (await api('POST', '/api/live', { cam: { mode: 'top', dev: 'd0', label: '가짜 카메라', bar: true } })).live;
    ok(L.cam && L.cam.bar === false, '화면 가득인데 아래 바가 켜짐: ' + JSON.stringify(L.cam));
    L = (await api('POST', '/api/live', { cam: { mode: 'bg', dev: 'd1', label: 'OBS Virtual Camera', bar: true } })).live;
    ok(L.cam?.mode === 'bg' && L.cam.bar === true, '아래 바가 안 켜짐: ' + JSON.stringify(L.cam));
    let st = await api('GET', '/api/state');
    ok(st.settings.camLast?.dev === 'd1' && st.settings.camLast.bar === true && st.live.camLast?.label === 'OBS Virtual Camera', '마지막에 쓴 화면을 기억하지 못함: ' + JSON.stringify([st.settings.camLast, st.live.camLast]));
    // ① 예배당 화면: 글자 슬라이드는 큰 글자 대신 아래 바, 그림 슬라이드는 그대로
    await c.go(BASE + '/output', 1500);
    ok(await seen(`!!document.querySelector('#screen .wc-cam-bar .wc-ov') && document.querySelector('#screen .wc-cam-bar').textContent.includes('주님의 은혜') && !document.querySelector('#screen .wc-text-main')`), '예배당 화면에 아래 자막 바가 안 나옴');
    const r = JSON.parse(await c.eval(`(() => { const box = document.createElement('div'); box.className = 'wc-screen'; box.style.width = '800px'; document.body.append(box);
      const base = { style: ${JSON.stringify(st.style)}, item: { type: 'song', title: '곡' } }, cam = { mode: 'bg', dev: '', label: 'x', bar: true };
      const one = (slide, c2) => { box.innerHTML = ''; WC.render(box, { ...base, slide, live: { cam: c2 } }, 'main', { fade: false, still: true }); return { bar: !!box.querySelector('.wc-cam-bar .wc-ov'), big: !!box.querySelector('.wc-text-main') }; };
      const out = { text: one({ text: '가사' }, cam), pic: one({ text: '', img: '/media/a.png' }, cam), off: one({ text: '가사' }, { ...cam, bar: false }), clear: null };
      box.remove(); return JSON.stringify(out); })()`));
    ok(r.text.bar && !r.text.big && !r.pic.bar && !r.off.bar && r.off.big, '아래 바를 쓰는 때가 이상함: ' + JSON.stringify(r));
    // 방송(OBS) 자막 바는 예전 그대로
    await c.go(BASE + '/overlay', 1200);
    ok(await seen(`!!document.querySelector('#screen .wc-ov') && document.querySelector('#screen .wc-ov').textContent.includes('주님의 은혜') && !document.querySelector('#screen .wc-cam-bar')`), 'OBS 자막 바가 달라짐');
    // ② 끈 뒤 운영 화면에서 창을 열면 마지막 모양(배경 + 아래 바)이 골라져 있음
    await api('POST', '/api/live', { cam: null });
    await openControl(); c.errors.splice(0);
    await c.eval(`(document.querySelector('#camBtn').click(), 1)`);
    ok(await seen(`document.querySelector('[name=camMode][value=bg]')?.checked && document.querySelector('[name=camBar][value="1"]').checked && !document.querySelector('#camBarRow').classList.contains('hidden')`), '마지막 모양이 미리 골라져 있지 않음');
    await c.eval(`(() => { const r = document.querySelector('[name=camMode][value=top]'); r.checked = true; r.dispatchEvent(new Event('change')); return 1; })()`);
    ok(await seen(`document.querySelector('#camBarRow').classList.contains('hidden')`), '화면 가득인데 글자 모양 고르기가 보임');
    await c.eval(`(closeDlg(), 1)`);
    // ③ 리모컨 📹: 마지막 화면 그대로 켜기 · 다시 누르면 끄기
    await c.go(BASE + '/remote', 1500);
    ok(await seen(`!!document.querySelector('[data-cam]')`), '리모컨에 📹 OBS 화면 단추가 없음');
    await c.eval(`(document.querySelector('[data-cam]').click(), 1)`); await sleep(700);
    L = (await api('GET', '/api/state')).live.live;
    ok(L.cam?.mode === 'bg' && L.cam.dev === 'd1' && L.cam.bar === true, '리모컨으로 마지막 화면이 안 켜짐: ' + JSON.stringify(L.cam));
    ok(await seen(`document.querySelector('[data-cam]').classList.contains('on')`), '켜졌는데 리모컨 단추 표시가 그대로');
    await c.eval(`(document.querySelector('[data-cam]').click(), 1)`); await sleep(700);
    ok((await api('GET', '/api/state')).live.live.cam === null, '리모컨으로 안 꺼짐');
    await api('POST', '/api/live', { reset: true });
    await api('DELETE', '/api/items/' + it.id);
    await openControl();
    noErr();
  });
  await check('고침 (PR #4, 윈도우에서 찾음): 📹 OBS 화면 「배경 + 방송 자막처럼 아래 바」에서 글자 슬라이드에 넣은 배경(사진·영상)이 OBS 화면을 가리지 않음 · 아래 바를 끄면 슬라이드 배경은 예전처럼', async () => {
    await c.go(BASE + '/output', 1200);
    try {
      const st = await api('GET', '/api/state');
      const r = JSON.parse(await c.eval(`(() => { const box = document.createElement('div'); box.className = 'wc-screen'; box.style.width = '800px'; document.body.append(box);
        const base = { style: ${JSON.stringify(st.style)}, item: { type: 'song', title: '곡' } }, cam = { mode: 'bg', dev: '', label: 'x', bar: true };
        const one = (slide, c2) => { box.innerHTML = ''; WC.render(box, { ...base, slide, live: { cam: c2 } }, 'main', { fade: false }   /* 실제 예배당 창처럼 (미리보기 모드는 빈 배경 층을 둠) */);
          return { sbg: !!box.querySelector(':scope > .wc-sbg'), mbase: !!box.querySelector(':scope > .wc-mbase'), cam: !!box.querySelector(':scope > .wc-cam'), bar: !!box.querySelector('.wc-cam-bar .wc-ov') }; };
        const out = { bar: one({ text: '가사', bg: '/media/a.jpg' }, cam), off: one({ text: '가사', bg: '/media/a.jpg' }, { ...cam, bar: false }) };
        box.remove(); return JSON.stringify(out); })()`));
      ok(r.bar.bar && !r.bar.sbg && !r.bar.mbase, '아래 바일 때 슬라이드 배경이 OBS 화면 위에 깔림: ' + JSON.stringify(r.bar));
      ok(r.off.sbg, '아래 바를 끄면 슬라이드 배경이 예전처럼 나와야 함: ' + JSON.stringify(r.off));
    } finally { await openControl(); }   // 실패해도 운영 화면으로 돌아가 다음 점검이 이어지게
  });
  await check('가사 찾기: [벅스]·[멜론]·[구글]·[네이버] 단추가 그 사이트 검색 화면을 곡 제목으로 엶', async () => {
    c.errors.splice(0);
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), document.querySelector('#newSong').click(), 1)`); await sleep(600);
    const urls = JSON.parse(await c.eval(`(() => { const got = [], o = window.open; window.open = u => { got.push(u); return null; };
      document.querySelector('#eLyQ').value = '주의 은혜';
      ['#eFindB', '#eFindM', '#eFindG', '#eFindN'].forEach(s => document.querySelector(s).click());
      window.open = o; return JSON.stringify(got); })()`));
    const t = encodeURIComponent('주의 은혜');
    ok(urls[0] === 'https://music.bugs.co.kr/search/track?q=' + t && urls[1] === 'https://www.melon.com/search/song/index.htm?q=' + t, '벅스·멜론 주소가 다름: ' + JSON.stringify(urls));
    ok(/google\.com/.test(urls[2]) && /naver\.com/.test(urls[3]) && urls[3].includes(encodeURIComponent('주의 은혜 가사')), '구글·네이버가 안 됨: ' + JSON.stringify(urls));
    await c.eval(`(closeDlg(), 1)`); noErr();
  });
  await check('미디어 배경 ☑ 고르기: 누르기·Shift 사이 전부·빈 곳에서 끌어 네모로 고르기 → 한 번에 지우기 · 고르기 중에는 눌러도 배경으로 안 나감 · 그만', async () => {
    c.errors.splice(0);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const fd = new FormData(); ['mpick_1.png', 'mpick_2.png', 'mpick_3.png', 'mpick_4.png'].forEach(n => fd.append('files', new Blob([png]), n));
    const up = await api('POST', '/api/media', fd);
    await openControl(); await c.eval(`(document.querySelector('.mbin')?.classList.remove('fold'), loadMediaBin()).then(() => 1)`); await sleep(500);
    const sel = u => `document.querySelector('#mbGrid .mb-item[data-url="${u}"]')`;
    await c.eval(`(document.querySelector('#mbPick').click(), 1)`);
    await c.eval(`(${sel(up[0].url)}.click(), ${sel(up[2].url)}.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })), 1)`);
    let n = await c.eval(`[...mbSel].filter(u => u.includes('mpick_')).length`);
    ok(n === 3, 'Shift 로 사이 전부가 안 골라짐: ' + n);
    ok(!(await api('GET', '/api/state')).live.mediaBg, '고르기 중에 눌렀는데 배경으로 나감');
    await c.eval(`(document.querySelector('#mbDone').click(), 1)`);
    ok(await seen(`!mbPick && !mbSel.size && document.querySelector('#mbBar').classList.contains('hidden')`), '그만이 안 됨');
    // 고르기가 꺼진 채 빈 곳에서 끌기 → 고르기가 켜지고 네모 안이 골라짐
    const dragged = await c.eval(`(() => {
      const g = document.querySelector('#mbGrid'), r = g.getBoundingClientRect();
      g.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: r.left + 2, clientY: r.top + 1 }));
      document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.right - 2, clientY: r.bottom - 2 }));
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      return mbPick && [...mbSel].filter(u => u.includes('mpick_')).length;
    })()`);
    ok(dragged === 4, '끌어서 고르기가 안 됨: ' + dragged);
    // 지우기: mpick 만 남기고 고른 뒤 지움
    await c.eval(`(mbSel.clear(), ${JSON.stringify(up.map(x => x.url))}.forEach(u => mbSel.add(u)), mbMark(), window.confirm = () => true, document.querySelector('#mbDel').click(), 1)`); await sleep(900);
    const left = (await api('GET', '/api/media')).map(m => m.name);
    ok(!left.some(x => /mpick_/.test(x)) && left.length >= 1, '한 번에 지우기가 안 됨: ' + left.join(','));
    ok(await seen(`!mbPick && !document.querySelector('#mbGrid .mb-item[data-url*="mpick_"]')`), '지운 뒤 화면에 남음');
    noErr();
  });
  await check('＋ 빈 문구(예배 순서에 들어감) · ＋ 새 곡(찬양 자료실에만): 고르기 창 없이 빈 편집 창이 바로 열림', async () => {
    c.errors.splice(0);
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), document.querySelector('#newBlankText').click(), 1)`); await sleep(600);
    ok(await seen(`document.querySelector('#eType').value === 'text' && document.querySelectorAll('#eSlides .slide-edit').length === 1 && document.querySelector('#eSlides [data-text]').value === ''`), '빈 문구 편집 창이 아님');
    await c.eval(`(() => { document.querySelector('#eTitle').value = '빈문구 점검'; const t = document.querySelector('#eSlides [data-text]'); t.value = '직접 쓴 문구'; t.dispatchEvent(new Event('input')); document.querySelector('#eSave').click(); return 1; })()`); await sleep(900);
    let st = await api('GET', '/api/state');
    const a = st.items.find(i => i.title === '빈문구 점검');
    ok(a && a.type === 'text' && a.slides[0].text === '직접 쓴 문구', '빈 문구가 저장되지 않음: ' + JSON.stringify(a));
    ok(st.services.find(x => x.id === st.currentServiceId)?.itemIds.includes(a.id), '빈 문구가 예배 순서에 안 들어감');
    await c.eval(`(document.querySelector('#libNewSong').click(), 1)`); await sleep(600);
    ok(await seen(`document.querySelector('#eType').value === 'song' && document.querySelectorAll('#eSlides .slide-edit').length === 1`), '새 곡 편집 창이 아님');
    await c.eval(`(() => { document.querySelector('#eTitle').value = '자료실 새곡 점검'; const t = document.querySelector('#eSlides [data-text]'); t.value = '첫 줄 가사'; t.dispatchEvent(new Event('input')); document.querySelector('#eSave').click(); return 1; })()`); await sleep(900);
    st = await api('GET', '/api/state');
    const b = st.items.find(i => i.title === '자료실 새곡 점검');
    ok(b && b.type === 'song' && b.slides[0].text === '첫 줄 가사' && !('_lib' in b), '새 곡이 저장되지 않음: ' + JSON.stringify(b));
    ok(!st.services.some(x => x.itemIds.includes(b.id)), '새 곡이 예배 순서에 들어감 (자료실에만 들어가야 함)');
    await api('DELETE', '/api/items/' + a.id); await api('DELETE', '/api/items/' + b.id);
    noErr();
  });
  await check("가사를 찾아 넣고 [나누어 슬라이드 만들기]를 안 누른 채 저장해도 빈 곡이 되지 않음 (저절로 나눔 · 슬라이드가 있으면 뒤에 붙일지 물음)", async () => {
    c.errors.splice(0);
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), document.querySelector('#newSong').click(), 1)`); await sleep(600);
    await c.eval(`(document.querySelector('#eTitle').value = '안나눔 점검곡', document.querySelector('#ePaste').value = '첫 줄\\n둘째 줄\\n\\n셋째 줄', document.querySelector('#eSave').click(), 1)`); await sleep(1200);
    let st = await api('GET', '/api/state');
    const a = st.items.find(i => i.title === '안나눔 점검곡');
    ok(a && a.slides.length === 2 && a.slides[0].text === '첫 줄\n둘째 줄' && a.slides[1].text === '셋째 줄', '빈 곡으로 저장됨: ' + JSON.stringify(a?.slides));
    // 슬라이드가 이미 있으면 묻고(확인) 뒤에 붙임
    await c.eval(`(openItemEditor(${JSON.stringify(a.id)}), 1)`); await sleep(600);
    await c.eval(`(window._c = window.confirm, window.confirm = () => true, document.querySelector('#ePaste').value = '넷째 줄', document.querySelector('#eSave').click(), 1)`); await sleep(1200);
    await c.eval(`(window.confirm = window._c, 1)`);
    st = await api('GET', '/api/state');
    ok(st.items.find(i => i.id === a.id).slides.map(x => x.text).join('|') === '첫 줄\n둘째 줄|셋째 줄|넷째 줄', '뒤에 붙지 않음: ' + JSON.stringify(st.items.find(i => i.id === a.id).slides));
    await api('DELETE', '/api/items/' + a.id);
    noErr();
  });
  await check('새 찬양: 제목 칸에 보이는 이름으로 저장 (\'새 찬양\'으로 저장되지 않음)', async () => {
    await c.eval(`(closeDlg(), document.querySelector('#newSong').click(), 1)`); await sleep(600);
    // 가사 찾기에서 곡을 고를 때처럼 제목 칸만 바꿈 (입력 이벤트 없이)
    await c.eval(`(document.querySelector('#eTitle').value = '제목 점검곡', document.querySelector('#ePaste').value = '가\\n나', document.querySelector('#eSplit').click(), 1)`); await sleep(600);
    await c.eval(`(document.querySelector('#eSave').click(), 1)`); await sleep(800);
    const st = await api('GET', '/api/state');
    ok(st.items.some(i => i.title === '제목 점검곡'), '저장된 제목: ' + st.items.map(i => i.title).filter(t => /찬양|점검/.test(t)).join(', '));
    noErr();
  });
  await check('같은 자료 안내: 자료실에 똑같은 제목(띄어쓰기 무시)의 찬양을 새로 만들면 묻고 [취소]면 안 넣음 · 곡 파일 가져오기는 어떤 곡을 건너뛰었는지 알림', async () => {
    const n0 = (await api('GET', '/api/state')).items.filter(i => i.title.replace(/\s/g, '') === '제목점검곡').length;
    await c.eval(`(window.__asked = [], window.confirm = m => (window.__asked.push(m), false), window.alert = m => window.__asked.push(m), 1)`);
    await c.eval(`(closeDlg(), document.querySelector('#newSong').click(), 1)`); await sleep(600);
    await c.eval(`(document.querySelector('#eTitle').value = '제목  점검곡', document.querySelector('#ePaste').value = '가\\n나', document.querySelector('#eSplit').click(), 1)`); await sleep(600);
    await c.eval(`(document.querySelector('#eSave').click(), 1)`); await sleep(800);
    let asked = await c.eval(`window.__asked.join(' | ')`);
    ok(/똑같은 자료/.test(asked), '묻지 않음: ' + asked);
    ok(await seen(`document.querySelector('#dlg').open`), '[취소]했는데 창이 닫힘');
    let n1 = (await api('GET', '/api/state')).items.filter(i => i.title.replace(/\s/g, '') === '제목점검곡').length;
    ok(n1 === n0, '[취소]했는데 들어감');
    await c.eval(`(window.confirm = m => (window.__asked.push(m), true), document.querySelector('#eSave').click(), 1)`); await sleep(800);
    n1 = (await api('GET', '/api/state')).items.filter(i => i.title.replace(/\s/g, '') === '제목점검곡').length;
    ok(n1 === n0 + 1, '[확인]했는데 안 들어감');
    await c.eval(`(window.__asked = [], 1)`);
    await c.eval(`(importSongs([new File(['가\\n나'], '제목 점검곡.txt'), new File(['다\\n라'], '새로운 점검곡.txt')]), 1)`); await sleep(1500);
    asked = await c.eval(`window.__asked.join(' | ')`);
    ok(/제목 점검곡/.test(asked) && /똑같은 자료/.test(asked) && !/새로운 점검곡/.test(asked.split('넣지 않은 곡')[1] || ''), '건너뛴 곡 안내: ' + asked);
    ok((await api('GET', '/api/state')).items.some(i => i.title === '새로운 점검곡'), '새 곡은 들어가야 함');
    await c.eval(`(delete window.confirm, delete window.alert, 1)`);
    noErr();
  });
  await check("📄 가사 파일의 나눔 표시 '//' 는 다음 슬라이드로 (사용자 의견: 줄 끝·가운데·따로 한 줄) · 인터넷 주소는 그대로 · // 없는 가사는 지금처럼 2줄씩", async () => {
    const sp = async t => (await api('POST', '/api/split', { text: t, lines: 2 })).map(x => (x.label ? '#' + x.label + ':' : '') + x.text);
    const same = async (t, want, why) => { const g = await sp(t); ok(JSON.stringify(g) === JSON.stringify(want), why + ': ' + JSON.stringify(g)); };
    await same('가\n나\n다 //\n라', ['가\n나\n다', '라'], '줄 끝의 //');
    await same('가 // 나//다', ['가', '나', '다'], '줄 가운데의 //');
    await same('가\r\n//\r\n나\r\n//\r\n', ['가', '나'], '따로 한 줄인 //');
    await same('#1절\n가//나\n\n#후렴 // 다', ['#1절:가', '나', '#후렴:다'], '곡 구성 이름');
    await same('https://a.kr\n나\n다', ['https://a.kr\n나', '다'], '인터넷 주소');
    await same('가\n나\n다\n\n라', ['가\n나', '다', '라'], '// 없는 가사');
    await openControl();
    const it = await api('POST', '/api/items', { type: 'song', title: '나눔표시 고치기곡', slides: [{ text: '가 // 나' }, { text: '다' }] });
    try {
      ok(await seen(`S.items.some(i => i.id === '${it.id}')`), '새 곡이 화면에 안 옴');
      await c.eval(`(openItemEditor('${it.id}'), 1)`);
      ok(await seen(`[...document.querySelectorAll('#dlg button')].some(b => /한 글로 보고 고치기/.test(b.textContent))`), '전체 글로 고치기 단추가 없음');
      await c.eval(`([...document.querySelectorAll('#dlg button')].find(b => /한 글로 보고 고치기/.test(b.textContent)).click(), 1)`);
      ok(await seen(`!!document.querySelector('#dlg [data-ok]')`), '전체 글 칸이 안 나옴');
      await c.eval(`(document.querySelector('#dlg [data-ok]').click(), document.querySelector('#eSave').click(), 1)`); await sleep(800);
      const g = (await api('GET', '/api/state')).items.find(i => i.id === it.id).slides.map(x => x.text);
      ok(g.join('|') === '가|나|다', '전체 글로 고치기에서 // 가 안 나뉨: ' + g.join('|'));
    } finally { await api('DELETE', '/api/items/' + it.id); }
    noErr();
  });
  await check('📄 찬양 [가져오기]: 옛 메모장(EUC-KR)·유니코드(UTF-16) 가사 파일도 한글이 안 깨짐 · UTF-8 은 지금처럼', async () => {
    await openControl();
    // '가' '//' '나다' 를 EUC-KR · UTF-16LE · UTF-8 로
    const F = { '글자방식 옛메모장': [0xb0, 0xa1, 10, 0x2f, 0x2f, 10, 0xb3, 0xaa, 0xb4, 0xd9], '글자방식 유니코드': [0xff, 0xfe, ...Buffer.from('가\n//\n나다', 'utf16le')], '글자방식 보통': [...Buffer.from('가\n//\n나다')] };
    await c.eval(`(importSongs(${JSON.stringify(Object.entries(F))}.map(([n, b]) => new File([new Uint8Array(b)], n + '.txt'))), 1)`); await sleep(1500);
    const got = (await api('GET', '/api/state')).items.filter(i => /^글자방식 /.test(i.title));
    try {
      for (const n of Object.keys(F)) { const t = got.find(i => i.title === n)?.slides.map(x => x.text).join('|'); ok(t === '가|나다', n + ' 가사가 다름: ' + t); }
    } finally { for (const i of got) await api('DELETE', '/api/items/' + i.id); }
    noErr();
  });
  await check('🌌 미디어 배경 칸의 [절기배경] 묶음: 그림으로 모두 보임 · 누르면 켜짐(미디어 배경은 꺼짐) · 배경 끄기 · 전체 탭은 지금처럼 (목사님 의견: 추가된 배경을 못 찾음)', async () => {
    const st0 = (await api('GET', '/api/state')).live.style.main;
    await openControl();
    const tab = f => c.eval(`(document.querySelector('#mbFilter [data-f="${f}"]').click(), 1)`);
    try {
      await api('PUT', '/api/style', { main: { motion: 'none', motionOn: false } });
      const files = await c.eval(`document.querySelectorAll('#mbGrid .mb-item').length`);
      const tabName = await c.eval(`document.querySelector('#mbFilter [data-f="motion"]').textContent`);
      ok(tabName === '🌌 절기배경', '탭 이름이 다름: ' + tabName);
      await tab('motion');
      const r = await c.eval(`({ n: document.querySelectorAll('#mbGrid .mo-item').length, all: Object.keys(WC.MOTIONS).filter(k => k !== 'none' && k !== 'video').length, drawn: [...document.querySelectorAll('#mbGrid .mo-item')].every(e => e.querySelector('.wc-motion') && e.querySelector('.wc-screen').clientHeight > 20), files: document.querySelectorAll('#mbGrid .mb-item').length, first: document.querySelector('#mbGrid .mo-item').dataset.mo })`);
      ok(r.n === r.all && r.n >= 18 && r.drawn && !r.files && r.first === 'xmas', '묶음이 다름: ' + JSON.stringify(r));
      const img = (await api('GET', '/api/media?bg=1')).find(f => /\.(png|jpe?g|mp4)$/i.test(f.url));
      if (img) { await api('POST', '/api/live', { mediaBg: img.url }); ok(await seen(`snap.live.mediaBg === ${JSON.stringify(img.url)}`), '시험 배경이 안 켜짐'); }
      await c.eval(`(document.querySelector('#mbGrid [data-mo="xmas"]').click(), 1)`);
      ok(await seen(`snap.style.main.motion === 'xmas' && snap.style.main.motionOn === true && !snap.live.mediaBg && document.querySelector('#mbGrid [data-mo="xmas"]').classList.contains('live') && document.querySelectorAll('#mbGrid .mo-item.live').length === 1 && /움직이는 배경: 성탄/.test(document.querySelector('#mbLive').textContent)`), '눌러도 성탄 배경이 안 켜짐');
      await c.eval(`(document.querySelector('#mbOff').click(), 1)`);
      ok(await seen(`snap.style.main.motionOn === false && !document.querySelector('#mbGrid .mo-item.live') && document.querySelector('#mbLive').textContent === '배경 없음' && document.querySelector('#mbOff').disabled`), '배경 끄기로 안 꺼짐');
      await tab('all');
      ok(await seen(`document.querySelectorAll('#mbGrid .mb-item').length === ${files} && !document.querySelector('#mbGrid .mo-item') && !document.querySelector('#mbPick').classList.contains('hidden')`), '전체 탭이 지금과 달라짐');
    } finally { await api('POST', '/api/live', { mediaBg: null }); await api('PUT', '/api/style', { main: { motion: st0.motion || 'none', motionOn: st0.motionOn !== false } }); }
    noErr();
  });
  await check('🎤 프롬프터: 그림·PPT 장은 그림으로 보임 · [프롬프터도 예배당처럼] 켜면 예배당과 똑같이(고정도 함께, 무대 메시지 유지, 소리 없음), 끄면 원래대로 (사용자 의견)', async () => {
    const png = '/media/stage_pic.png';
    const it = await api('POST', '/api/items', { type: 'song', title: '프롬시험', slides: [{ text: '프롬 첫 장' }, { text: '', bg: png, fit: 'contain' }, { text: '프롬 셋째' }] });
    const st = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-stage-')));
    const has = x => `document.querySelector('#screen').innerHTML.includes(${JSON.stringify(x)})`;
    try {
      await openControl();
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      await st.go(BASE + '/stage?nohint', 1200);
      ok(await seenOn(st, `!!document.querySelector('.wc-clock') && !!document.querySelector('.wc-st-next.has-pic .wc-st-pic') && ${has('stage_pic.png')}`), '다음 그림이 미리 안 보임');
      await api('POST', '/api/live', { index: 1 });
      ok(await seenOn(st, `!!document.querySelector('.wc-st-cur.has-pic .wc-st-pic') && document.querySelector('.wc-st-cur .wc-st-pic').clientHeight > 100 && ${has('stage_pic.png')}`), '지금 그림 장이 그림으로 안 보임');
      await api('POST', '/api/live', { index: 0, msg: '2분 남았습니다' });
      await c.eval(`(document.querySelector('#stageMain').click(), 1)`);
      ok(await seenOn(st, `!document.querySelector('.wc-stage') && !document.querySelector('.wc-clock') && document.body.innerText.includes('프롬 첫 장') && !document.body.innerText.includes('프롬 셋째') && document.body.innerText.includes('2분 남았습니다')`), '예배당처럼 안 나감');
      await sleep(1500);
      ok(await st.eval(`!document.querySelector('.wc-stage') && [...document.querySelectorAll('video')].every(v => v.muted)`), '1초마다 다시 그릴 때 달라짐');
      await api('POST', '/api/live', { hold: true });
      await api('PUT', '/api/items/' + it.id, { slides: (await api('GET', '/api/state')).items.find(i => i.id === it.id).slides.map((s, i) => (i ? s : { ...s, text: '고친 첫 장' })) });
      await sleep(600);
      ok(await st.eval(`document.body.innerText.includes('프롬 첫 장') && !document.body.innerText.includes('고친 첫 장')`), '고정 중에 프롬프터가 바뀜');
      await c.eval(`(document.querySelector('#stageMain').click(), 1)`);
      ok(await seenOn(st, `!!document.querySelector('.wc-clock') && !document.querySelector('.wc-mlayer') && !document.querySelector('#screen').dataset.ar && document.querySelectorAll('.wc-stage').length === 1 && document.body.innerText.includes('고친 첫 장')`), '끈 뒤 원래 프롬프터로 안 돌아옴');
      ok((await api('GET', '/api/state')).live.stageMain === false && !st.errors.length, '설정·오류: ' + st.errors.join(' | '));
    } finally { st.close(); await api('POST', '/api/live', { hold: false, msg: '' }); await api('PUT', '/api/settings', { stageMain: false }); await api('DELETE', '/api/items/' + it.id); }
    noErr();
  });
  await check('새 예배 순서: 날짜를 지우고 만들면 날짜 없이, 그대로 두면 고른 날짜 (사용자 의견: 지워도 보임)', async () => {
    const before = (await api('GET', '/api/state')).currentServiceId;
    await openControl();
    await c.eval(`(document.querySelector('#svcNew').click(), 1)`);
    ok(await seen(`!!document.querySelector('#nsDate')?.value`), '새 순서 창이 안 열림');
    await c.eval(`(() => { document.querySelector('#nsDate').value = ''; document.querySelector('#nsName').value = '날짜없는 예배'; document.querySelector('#nsGo').click(); return 1; })()`);
    ok(await seen(`[...document.querySelectorAll('option')].some(o => o.textContent.includes('날짜없는 예배'))`), '순서가 안 만들어짐');
    const made = (await api('GET', '/api/state')).services.find(s => s.name === '날짜없는 예배');
    ok(made.date === '', '지운 날짜가 다시 채워짐: ' + made.date);
    ok(await c.eval(`![...document.querySelectorAll('option')].find(o => o.textContent.includes('날짜없는 예배')).textContent.match(/\d{4}-\d\d-\d\d/)`), '목록에 날짜가 보임');
    const dated = await api('POST', '/api/services', { name: '날짜있는 예배', date: '2027-01-03' });
    ok(dated.date === '2027-01-03', '고른 날짜: ' + dated.date);
    for (const id of [made.id, dated.id]) await api('DELETE', '/api/services/' + id);
    await api('PUT', '/api/current-service', { id: before });
    noErr();
  });
  await check('🎬 프롬프터에만 보내기: 예배당·방송은 그대로, 고정·[프롬프터도 예배당처럼] 중에도 됨, 재생·정지·소리 기본 끔, 끄면 원래대로', async () => {
    const media = await api('GET', '/api/media?all=1');
    const vid = media.find(m => /\.mp4$/i.test(m.name)).url;
    fs.writeFileSync(path.join(DATA, 'media', 'so_pic.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEKQAAAABJRU5ErkJggg==', 'base64'));
    const it = await api('POST', '/api/items', { type: 'song', title: '전용시험', slides: [{ text: '전용 첫 장' }, { text: '전용 둘째' }] });
    const st = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-so-')));
    const tv = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-so2-')));
    const says = x => `document.body.innerText.includes(${JSON.stringify(x)})`;
    const state = () => api('GET', '/api/state');
    try {
      await openControl();
      await api('POST', '/api/live', { itemId: it.id, index: 0, msg: '곧 마칩니다' });
      await st.go(BASE + '/stage?nohint', 1200); await tv.go(BASE + '/output?nohint', 1200);
      const liveNow = async () => { const { rev, ...l } = (await state()).live.live; return JSON.stringify(l); };
      const before = await liveNow();
      await c.eval(`(document.querySelector('#soBtn').click(), 1)`);
      ok(await seen(`!!document.querySelector('.so-grid [data-url="${vid}"]')`), '고르기 창에 영상이 없음');
      await c.eval(`(document.querySelector('.so-grid [data-url="${vid}"]').click(), 1)`);
      ok(await seenOn(st, `!!document.querySelector('.wc-so video') && ${says('곧 마칩니다')}`), '프롬프터에 영상·무대 메시지가 안 보임');
      ok(await seenOn(st, `(() => { const v = document.querySelector('.wc-so video'); return !v.paused && v.muted; })()`, 8000), '소리 없이 재생되지 않음');
      ok(await seen(`!document.querySelector('#soBar').classList.contains('hidden') && document.querySelector('#stMode').textContent.includes('따로')`), '운영 화면 표시가 없음');
      ok(await liveNow() === before, '예배당·방송 송출 상태가 바뀜: ' + before + ' → ' + await liveNow());
      ok(await tv.eval(`!document.querySelector('.wc-so') && !document.querySelector('.wc-yt') && ${says('전용 첫 장')}`), '예배당 화면이 바뀜');
      const ov = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-so3-')));
      try { await ov.go(BASE + '/overlay?nohint', 1200); ok(await ov.eval(`!document.querySelector('.wc-so') && ${says('전용 첫 장')}`), '방송 자막 화면이 바뀜'); } finally { ov.close(); }
      await c.eval(`(document.querySelector('#soSound').click(), 1)`);
      let blocked = false;
      ok(await until(async () => (blocked = !(await state()).live.stageOnly.sound) || st.eval(`!document.querySelector('.wc-so video').muted`), 8000), '소리를 켜도 그대로');
      if (!blocked) await c.eval(`(document.querySelector('#soSound').click(), 1)`);
      // 가사를 넘겨도 영상은 처음부터 다시 시작하지 않음
      await st.eval(`(document.querySelector('.wc-so video')._mark = 1)`);
      await api('POST', '/api/live', { index: 1 }); await sleep(1400);
      ok(await st.eval(`document.querySelector('.wc-so video')?._mark === 1`), '넘기면 영상이 새로 만들어짐');
      await c.eval(`(document.querySelector('#soPlay').click(), 1)`);
      ok(await seenOn(st, `document.querySelector('.wc-so video').paused`), '잠깐 멈춤 안 됨');
      await c.eval(`(document.querySelector('#soStop').click(), 1)`);
      ok(await seenOn(st, `document.querySelector('.wc-so video').currentTime < 0.5`), '정지하면 처음으로 안 감');
      // 고정 중 + 프롬프터도 예배당처럼: 둘 다 켜져 있어도 전용 영상·그림이 나감
      await api('POST', '/api/live', { hold: true }); await api('PUT', '/api/settings', { stageMain: true });
      const r = await api('POST', '/api/stage', { src: '/media/so_pic.png' });
      ok(r.stageOnly.kind === 'image' && r.hold, JSON.stringify(r.stageOnly));
      ok(await seenOn(st, `!document.querySelector('.wc-so video') && document.querySelector('.wc-so')?.innerHTML.includes('so_pic.png')`), '고정 중에 그림이 안 바뀜');
      await api('POST', '/api/stage', { off: true });
      ok(await seenOn(st, `!document.querySelector('.wc-so') && ${says('전용 둘째')} && !document.querySelector('.wc-st-next')`), '끄면 예배당처럼 화면으로 안 돌아옴');
      await api('POST', '/api/live', { hold: false }); await api('PUT', '/api/settings', { stageMain: false });
      // 같은 영상을 예배당에도 틀어 둔 채 프롬프터 쪽만 끝나도 예배당 영상은 그대로
      await api('POST', '/api/live', { yt: { file: vid, playing: true } });
      ok(await seenOn(tv, `(() => { const v = document.querySelector('video.wc-yt, .wc-yt video'); if (v) v._tv = 1; return !!v && !v.paused; })()`, 8000), '예배당 영상이 재생되지 않음');
      await api('POST', '/api/stage', { src: vid, sound: false });
      await api('POST', '/api/stage', { playing: false }); await api('POST', '/api/stage', { playing: true }); await sleep(1200);
      ok(await tv.eval(`(() => { const v = document.querySelector('video.wc-yt, .wc-yt video'); return !!v && v._tv === 1 && !v.paused && v.currentTime > 0.5; })()`), '프롬프터를 만지자 예배당 영상이 달라짐');
      ok(await until(async () => (await state()).live.stageOnly?.dur > 0, 8000), '길이를 알려 주지 않음');
      await api('POST', '/api/stage', { seek: 99999 });
      ok(await until(async () => (await state()).live.stageOnly?.ended, 10000), '끝남을 알려 주지 않음');
      const y = (await state()).live.live.yt;
      ok(y && !y.ended, '프롬프터 영상이 끝나자 예배당 영상 상태가 바뀜: ' + JSON.stringify(y));
      ok((await api('POST', '/api/stage', { src: '/media/../db.json' }, { allowFail: true })).status === 400, '이상한 주소를 받음');
      await api('POST', '/api/live', { reset: true });
      ok(!(await state()).live.stageOnly, '모두 끄기에 프롬프터 영상이 남음');
      ok(!st.errors.length && !tv.errors.length, '오류: ' + [...st.errors, ...tv.errors].join(' | '));
    } finally { st.close(); tv.close(); await api('POST', '/api/stage', { off: true }); await api('POST', '/api/live', { hold: false, msg: '', yt: null }); await api('PUT', '/api/settings', { stageMain: false }); await api('DELETE', '/api/items/' + it.id); await api('DELETE', '/api/media/so_pic.png'); }
    noErr();
  });
  await check('📤 예배 순서 하나만 내보내기·📥 가져오기: 빈 컴퓨터에 사진·모양까지, 기존 자료 그대로, 겹치면 따로 추가·덮어쓰기', async () => {
    const M = path.join(DATA, 'media');
    fs.writeFileSync(path.join(M, '순서 사진.png'.replace(' ', '_')), 'PIC-A');
    const url = '/media/' + encodeURIComponent('순서_사진.png');
    const before = await api('GET', '/api/state');
    const svc = await api('POST', '/api/services', { name: '내보낼 예배', date: '2027-01-03', time: '11:00', template: '' });
    const song = await api('POST', '/api/items', { type: 'song', title: '내보낼 찬양', slides: [{ text: '내보낼 가사', bg: url }] });
    const clip = await api('POST', '/api/items', { type: 'video', title: '유튜브 광고', video: { src: 'https://youtu.be/aqz-KE-bpKQ' }, slides: [{ text: '' }] });
    fs.writeFileSync(path.join(M, '모양배경.png'), 'THEME-A'); fs.writeFileSync(path.join(M, 'html_pic.png'), 'HTML-A');
    const ff = new FormData(); ff.append('file', new Blob(['FONT-A']), '순서 글꼴.woff2'); await api('POST', '/api/fonts', ff);
    const font = (await api('GET', '/api/state')).settings.fonts.find(x => x.name === '순서 글꼴');
    await api('PUT', '/api/themes/my_move0001', { name: '옮길 모양', font: `'WCF ${font.id}'`, bgImg: '/media/모양배경.png' });
    const hf = new FormData(); hf.append('file', new Blob(['<html><img src="/media/html_pic.png"></html>']), 'a.html');
    const htm = (await api('POST', '/api/html', hf)).url;
    const page = await api('POST', '/api/items', { type: 'html', title: '내보낼 HTML', slides: [{ text: '', html: htm }] });
    const pf = new FormData(); pf.append('file', new Blob([Buffer.from('UEsDBBQ')]), '강의.pptx');
    fs.writeFileSync(path.join(M, 'ppt_move1.png'), 'PPT-A'); fs.writeFileSync(path.join(M, '띄어 쓴 (1).png'), 'SPACE-A');
    const ppt = await api('POST', '/api/items', { type: 'ppt', title: '내보낼 PPT', slides: [{ text: '', bg: '/media/ppt_move1.png', fit: 'contain' }, { text: '', bg: '/media/띄어 쓴 (1).png' }] });
    await api('PUT', '/api/items/' + song.id, { theme: 'my_move0001' });
    await api('PUT', '/api/services/' + svc.id, { itemIds: [song.id, clip.id, page.id, ppt.id] });
    const file = Buffer.from(await (await fetch(`${BASE}/api/services/${svc.id}/export`)).arrayBuffer());
    const JSZip = require(path.join(ROOT, 'node_modules', 'jszip'));
    const z = await JSZip.loadAsync(file);
    ok(!z.file('db.json') && z.file('media/순서_사진.png'), '담긴 것: ' + Object.keys(z.files));
    const json = await z.file('service.json').async('string');
    ok(!/"pin"|obsPassword/.test(json) && JSON.parse(json).items.length === 4, '설정이 담겼거나 자료가 빠짐');
    const send = (base, mode) => { const fd = new FormData(); fd.append('mode', mode); fd.append('file', new Blob([file]), 's.zip'); return fetch(base + '/api/services/import', { method: 'POST', headers: { Origin: base }, body: fd }).then(async r => ({ status: r.status, ...(await r.json()) })); };
    // ① 빈 컴퓨터
    const D = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-imp-')), P = await pickPort(), B = `http://localhost:${P}`;
    const s2 = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(P), WC_DATA_DIR: D, NO_OPEN: '1' }, stdio: 'ignore' });
    try {
      for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/me'); break; } catch { await sleep(200); } }
      const s0 = await (await fetch(B + '/api/state')).json();
      const chk = await send(B, 'check');
      ok(chk.status === 200 && chk.name === '내보낼 예배' && chk.count === 4 && !chk.missing.length && !chk.conflicts.length && chk.online.includes('유튜브 광고'), JSON.stringify(chk));
      ok((await (await fetch(B + '/api/state')).json()).services.length === s0.services.length, '살펴보기만 했는데 순서가 늘어남');
      const r = await send(B, 'add');
      const s1 = await (await fetch(B + '/api/state')).json();
      const got = s1.services.find(x => x.id === r.id);
      ok(got && got.name === '내보낼 예배' && got.date === '2027-01-03' && got.time === '11:00' && got.itemIds.length === 4, '가져온 순서: ' + JSON.stringify(got) + ' 답: ' + JSON.stringify(r));
      ok(s0.items.every(i => s1.items.some(x => x.id === i.id)) && s1.currentServiceId === s0.currentServiceId, '있던 자료·고른 순서가 바뀜');
      ok(fs.readFileSync(path.join(D, 'media', '순서_사진.png'), 'utf8') === 'PIC-A', '사진이 안 옴');
      const t = s1.settings.themes?.my_move0001, f = (s1.settings.fonts || []).find(x => x.id === font.id);
      ok(t && t.name === '옮길 모양' && t.font.includes(font.id) && /모양배경/.test(t.bgImg.normalize('NFC')), '모양: ' + JSON.stringify(t));
      ok(f && fs.readFileSync(path.join(D, 'fonts', f.file), 'utf8') === 'FONT-A', '글꼴이 안 옴');
      for (const [n, v] of [['모양배경.png', 'THEME-A'], ['html_pic.png', 'HTML-A'], ['ppt_move1.png', 'PPT-A'], ['띄어 쓴 (1).png', 'SPACE-A']]) ok(fs.readFileSync(path.join(D, 'media', n), 'utf8') === v, n + ' 이 안 옴');
      ok((await (await fetch(B + htm)).text()).includes('html_pic.png'), 'HTML 자료가 안 옴');
      // ② 다시 가져오면 같은 것은 그대로 씀
      const again = await send(B, 'add');
      ok(again.added === 0 && !again.conflicts.length, '같은 자료가 또 생김: ' + JSON.stringify(again));
    } finally { s2.kill('SIGKILL'); fs.rmSync(D, { recursive: true, force: true }); }
    // ③ 내용이 달라진 뒤: 따로 추가 / 덮어쓰기
    await api('PUT', '/api/items/' + song.id, { slides: [{ text: '여기서 고친 가사', bg: url }] });
    fs.writeFileSync(path.join(M, '순서_사진.png'), 'PIC-B');
    fs.writeFileSync(path.join(M, '모양배경.png'), 'THEME-B'); fs.writeFileSync(path.join(M, 'html_pic.png'), 'HTML-B');
    const chk = await send(BASE, 'check');
    ok(chk.conflicts.includes('내보낼 찬양') && chk.conflicts.includes('순서_사진.png'), JSON.stringify(chk.conflicts));
    const add = await send(BASE, 'add');
    let now = await api('GET', '/api/state');
    const added = now.items.find(i => i.title === '내보낼 찬양 (가져옴)');
    ok(added && added.slides[0].text === '내보낼 가사' && added.slides[0].bg !== url && now.services.find(x => x.id === add.id).itemIds.includes(added.id), '따로 추가: ' + JSON.stringify(added));
    ok(now.items.find(i => i.id === song.id).slides[0].text === '여기서 고친 가사' && fs.readFileSync(path.join(M, '순서_사진.png'), 'utf8') === 'PIC-B', '있던 것이 바뀜');
    ok(fs.readFileSync(path.join(M, decodeURIComponent(added.slides[0].bg.slice(7))), 'utf8') === 'PIC-A', '새 사진 내용');
    const nt = now.settings.themes[added.theme];
    ok(added.theme !== 'my_move0001' && nt && fs.readFileSync(path.join(M, nt.bgImg.slice(7)), 'utf8') === 'THEME-A', '따로 추가한 모양이 옛 그림을 가리킴: ' + JSON.stringify(nt));
    const np = now.services.find(x => x.id === add.id).itemIds.map(id => now.items.find(i => i.id === id)).find(i => i.type === 'html');
    const inner = (await (await fetch(BASE + np.slides[0].html)).text()).match(/\/media\/([^"]+)/)[1];
    ok(np.slides[0].html !== htm && fs.readFileSync(path.join(M, inner), 'utf8') === 'HTML-A', '따로 추가한 HTML 이 옛 사진을 가리킴: ' + inner);
    // 송출 중인 자료를 덮어써도 지금 나가는 장은 그대로 (앞에 끼워 넣은 장이 있어도 같은 장)
    const cur = (await api('GET', '/api/state')).items.find(i => i.id === song.id).slides[0];
    await api('PUT', '/api/items/' + song.id, { slides: [{ text: '끼워 넣은 장' }, cur] });
    await api('POST', '/api/live', { itemId: song.id, index: 1 });
    const over = await send(BASE, 'overwrite');
    now = await api('GET', '/api/state');
    const lv = (await api('GET', '/api/state')).live.live;
    ok(lv.itemId === song.id && lv.index === 0, '덮어쓴 뒤 나가는 장이 달라짐 ' + lv.index);
    ok(now.items.find(i => i.id === song.id).slides[0].text === '내보낼 가사' && fs.readFileSync(path.join(M, '순서_사진.png'), 'utf8') === 'PIC-A', '덮어쓰기가 안 됨');
    // ③-2 같은 제목 찬양 두 곡: 덮어쓰기를 해도 하나로 합쳐지지 않음
    const t1 = await api('POST', '/api/items', { type: 'song', title: '쌍둥이 곡', slides: [{ text: '첫째 가사' }] });
    const t2 = await api('POST', '/api/items', { type: 'song', title: '쌍둥이 곡', slides: [{ text: '둘째 가사' }] });
    const tsv = await api('POST', '/api/services', { name: '쌍둥이 예배', template: '' });
    await api('PUT', '/api/services/' + tsv.id, { itemIds: [t1.id, t2.id] });
    const tfile = Buffer.from(await (await fetch(`${BASE}/api/services/${tsv.id}/export`)).arrayBuffer());
    await api('DELETE', '/api/services/' + tsv.id); await api('DELETE', '/api/items/' + t1.id); await api('DELETE', '/api/items/' + t2.id);
    const mine = await api('POST', '/api/items', { type: 'song', title: '쌍둥이 곡', slides: [{ text: '내 가사' }] });
    const tfd = new FormData(); tfd.append('mode', 'overwrite'); tfd.append('file', new Blob([tfile]), 's.zip');
    const tr = await api('POST', '/api/services/import', tfd);
    now = await api('GET', '/api/state');
    const texts = now.services.find(x => x.id === tr.id).itemIds.map(id => now.items.find(i => i.id === id).slides[0].text);
    ok(texts.join('|') === '첫째 가사|둘째 가사', '같은 제목 두 곡: ' + texts);
    ok((await fetch(BASE + '/media/' + encodeURIComponent('순서_사진.png'))).headers.get('cache-control').includes('max-age=0'), '덮어쓴 사진이 옛것으로 남을 수 있음');
    await api('DELETE', '/api/services/' + tr.id);
    for (const i of (await api('GET', '/api/state')).items) if (/^쌍둥이 곡/.test(i.title)) await api('DELETE', '/api/items/' + i.id);
    // ④ 전체 백업 파일은 거절
    const backup = Buffer.from(await (await fetch(BASE + '/api/backup')).arrayBuffer());
    const fd = new FormData(); fd.append('mode', 'add'); fd.append('file', new Blob([backup]), 'b.zip');
    const no = await api('POST', '/api/services/import', fd, { allowFail: true });
    ok(no.status === 400 && /전체 백업/.test(no.error), JSON.stringify(no));
    // ⑤ 운영 화면: 📥 고르면 살펴보기 창 → 가져오기
    await openControl();
    const n0 = (await api('GET', '/api/state')).services.length;
    await c.eval(`(() => { const f = new File([Uint8Array.from(atob('${file.toString('base64')}'), x => x.charCodeAt(0))], 's.zip'); const dt = new DataTransfer(); dt.items.add(f); const i = document.querySelector('#svcImport'); i.files = dt.files; i.dispatchEvent(new Event('change')); return 1; })()`);
    ok(await seen(`!!document.querySelector('#imGo')`, 8000), '살펴보기 창이 안 뜸');
    await c.eval(`(document.querySelector('#imGo').click(), 1)`);
    ok(await until(async () => (await api('GET', '/api/state')).services.length === n0 + 1, 8000), '화면에서 가져오기가 안 됨');
    now = await api('GET', '/api/state');
    for (const x of now.services) if (x.name === '내보낼 예배') await api('DELETE', '/api/services/' + x.id);
    for (const i of (await api('GET', '/api/state')).items) if (/^내보낼 /.test(i.title)) await api('DELETE', '/api/items/' + i.id);
    for (const k of Object.keys((await api('GET', '/api/state')).settings.themes || {})) await api('DELETE', '/api/themes/' + k, undefined, { allowFail: true });
    await api('DELETE', '/api/fonts/' + font.id, undefined, { allowFail: true });
    for (const f of fs.readdirSync(M)) if (/^(순서_사진|모양배경|띄어 쓴|html_pic|ppt_move1)/.test(f.normalize('NFC'))) fs.rmSync(path.join(M, f), { force: true });
    await api('PUT', '/api/current-service', { id: before.currentServiceId });
    noErr();
  });
  await check('📌 화면 고정: 송출 화면만 고정 — 슬라이드·숫자 키·Esc·고쳐 저장·스타일 바꿈에도 예배당·방송 화면은 그대로이고 운영 화면은 다 됨 · 화면을 새로 열어도 유지 · 풀면 고른 것이 나감 · 나가던 영상 유지 (사용자 의견: 편집하는 장면이 나감)', async () => {
    const it = await api('POST', '/api/items', { type: 'song', title: '고정시험', slides: [{ text: '기도로 준비합시다' }, { text: '둘째장' }] });
    const size0 = (await api('GET', '/api/state')).style.main.size;
    const pages = [];
    const openPage = async u => { const p = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-hold-'))); pages.push(p); await p.go(BASE + u, 1200); return p; };
    const out = await openPage('/output?nohint'), ov = await openPage('/overlay');
    const shows = (p, t) => seenOn(p, `document.body.innerText.includes(${JSON.stringify(t)})`);
    try {
      await openControl();
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      ok(await shows(out, '기도로 준비합시다') && await shows(ov, '기도로 준비합시다'), '처음 화면이 안 나감');
      await c.eval(`(document.querySelector('#holdBtn').click(), 1)`);
      ok(await seen(`!!snap.hold && !document.querySelector('#holdBar').classList.contains('hidden')`), '고정 표시가 안 뜸');
      // 송출 화면만 붙잡음: 운영 화면에서는 슬라이드를 누르면 고른 것이 바뀌고, 화면은 그대로
      await c.eval(`(async () => { await reload(); select(${JSON.stringify(it.id)}); return 1; })()`);
      await c.eval(`(document.querySelector('#slides .slide[data-item="${it.id}"][data-i="1"]').click(), 1)`);
      ok(await seen(`snap.live.index === 1 && !!snap.hold && document.querySelector('#slides .slide.live[data-item="${it.id}"]')?.dataset.i === '1'`), '고정 중에 슬라이드를 못 고름');
      ok(await seen(`document.querySelector('#liveInfo').textContent.includes('풀면: 고정시험 2/2')`), '풀면 나갈 것이 안 보임');
      ok(await seen(`document.querySelector('#pvMain').innerText.includes('기도로 준비합시다')`), '미리보기가 실제 화면과 다름');
      await c.eval(`(document.activeElement?.blur(), document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true })), 1)`);
      ok(await seen(`snap.live.index === 0`), '고정 중에 숫자 키가 안 됨');
      for (const b of [{ step: 1 }, { black: true }, { reset: true }, { mediaBg: null }, { index: 1 }]) {
        const r = await api('POST', '/api/live', b);
        ok(!r.error && r.hold && r.hold.live.index === 0 && !r.hold.live.black && !r.hold.live.clear, '고정 중 송출 화면이 바뀜: ' + JSON.stringify(b));
      }
      ok(await shows(out, '기도로 준비합시다') && !(await out.eval(`document.body.innerText.includes('둘째장')`)), '고정 중에 예배당 화면이 바뀜');
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      // 고정 중에도 반주는 틀고 끌 수 있음 (화면은 그대로)
      const au = await api('POST', '/api/items', { type: 'audio', title: '고정반주', slides: [{ text: '' }], audio: { src: '/media/hold_bgm.mp3' } });
      try {
        const r = await api('POST', '/api/live', { itemId: au.id });
        ok(!r.error && r.live.itemId === it.id && r.hold, '고정 중 반주 자료를 누르면 막히거나 화면이 바뀜: ' + JSON.stringify(r.error || r.live.itemId));
        const g = await api('POST', '/api/live', { bgm: null });
        ok(!g.error && !g.live.bgm, '고정 중 반주가 안 꺼짐');
      } finally { await api('DELETE', '/api/items/' + au.id); }
      await api('PUT', '/api/items/' + it.id, { slides: (await api('GET', '/api/state')).items.find(i => i.id === it.id).slides.map((s, i) => (i ? s : { ...s, text: '고치는 중인 글' })) });
      await api('PUT', '/api/style', { main: { size: 9 } });
      await sleep(700);
      for (const [n, p] of [['예배당', out], ['방송', ov]]) {
        ok(await p.eval(`document.body.innerText.includes('기도로 준비합시다') && !document.body.innerText.includes('고치는 중인 글') && !document.body.innerText.includes('둘째장')`), n + ' 화면이 바뀜');
      }
      const again = await openPage('/output?nohint');
      ok(await shows(again, '기도로 준비합시다') && !(await again.eval(`document.body.innerText.includes('고치는 중인 글')`)), '새로 연 화면이 고정이 아님');
      ok(await seen(`document.querySelector('#pvMain').innerText.includes('기도로 준비합시다')`), '미리보기가 실제 화면과 다름');
      await api('POST', '/api/live', { hold: false });
      await api('POST', '/api/live', { timer: { min: 5, tv: 'corner' } }); await api('POST', '/api/live', { hold: true });
      const clock = () => out.eval(`(document.body.innerText.match(/\\d{1,2}:\\d{2}/) || [''])[0]`);
      await seenOn(out, `/\\d{1,2}:\\d{2}/.test(document.body.innerText)`);
      const t1 = await clock(); await sleep(2300); const t2 = await clock();
      ok(t1 && t2 && t1 !== t2, '고정 중 타이머가 멈춤: ' + t1 + ' / ' + t2);
      await api('POST', '/api/live', { hold: false }); await api('POST', '/api/live', { timer: null }); await api('POST', '/api/live', { hold: true });
      await c.eval(`(document.querySelector('#holdOff').click(), 1)`);
      ok(await seen(`!snap.hold && document.querySelector('#holdBar').classList.contains('hidden') && snap.live.index === 0`), '풀리지 않음');
      ok(await shows(out, '고치는 중인 글'), '푼 뒤에 고친 글이 안 나옴');
      await api('POST', '/api/live', { step: 1 });
      ok(await shows(out, '둘째장'), '푼 뒤에 안 넘어감');
      // 고정 중에 고른 것이 풀 때 나감
      await api('POST', '/api/live', { hold: true }); await api('POST', '/api/live', { index: 0 }); await api('POST', '/api/live', { hold: false });
      ok(await shows(out, '고치는 중인 글'), '고정 중에 고른 장이 풀 때 안 나감');
      // 나가던 영상은 고정 중에 모두 끄기·다른 영상 띄우기에도 그대로, ⏹ 영상 끄기를 직접 누르면 꺼짐
      await api('POST', '/api/live', { yt: { open: 'https://youtu.be/aaaaaaaaaaa' } }); await api('POST', '/api/live', { hold: true });
      let y = await api('POST', '/api/live', { reset: true });
      ok(!y.live.yt && y.hold.live.yt?.id === 'aaaaaaaaaaa', '모두 끄기에 송출 영상이 사라짐');
      y = await api('POST', '/api/live', { yt: { open: 'https://youtu.be/bbbbbbbbbbb' } });
      ok(y.live.yt.id === 'bbbbbbbbbbb' && y.hold.live.yt?.id === 'aaaaaaaaaaa', '다른 영상을 띄우면 송출 영상이 바뀜');
      y = await api('POST', '/api/live', { yt: null });
      ok(!y.hold.live.yt, '영상 끄기를 눌러도 송출 영상이 남음');
      await api('POST', '/api/live', { hold: false });
      ok(!pages.some(p => p.errors.length), '송출 화면 오류: ' + pages.flatMap(p => p.errors).join(' | '));
    } finally { pages.forEach(p => p.close()); await api('POST', '/api/live', { hold: false }); await api('PUT', '/api/style', { main: { size: size0 } }); await api('DELETE', '/api/items/' + it.id); }
    noErr();
  });
  await check('＋ 빈 슬라이드: 앞 글자 슬라이드의 배경을 이어받음(편집 창·운영 화면, 두 번 이어도) · 악보 장은 안 베낌 · 방송에 그림으로 나가지 않음 (사용자 의견)', async () => {
    const bg = '/media/blank_bg.png';
    const it = await api('POST', '/api/items', { type: 'text', title: '빈배경', slides: [{ text: '식사 섬김', bg }] });
    try {
      await openControl();
      await c.eval(`(async () => { await reload(); openItemEditor(${JSON.stringify(it.id)}); document.querySelector('#eAdd').click(); document.querySelector('#eAdd').click(); document.querySelector('[data-a=blank]').click(); return 1; })()`);
      const n = await c.eval(`document.querySelectorAll('.wc-screen').length`);
      const made = await c.eval(`[blankSlide({ type: 'text', slides: [{ text: '가', bg: ${JSON.stringify(bg)} }] }, 1), blankSlide({ type: 'score', slides: [{ text: '', bg: ${JSON.stringify(bg)}, fit: 'contain' }] }, 1), blankSlide({ type: 'text', slides: [{ text: '', bg: ${JSON.stringify(bg)}, fit: 'contain' }] }, 1)]`);
      ok(made[0].bg === bg && made[0].bgOnly && !made[1].bg && !made[2].bg, '이어받기 규칙이 다름: ' + JSON.stringify(made));
      ok(await c.eval(`WC.bcMode({ live: {}, style: S.style, item: { type: 'text' }, slide: ${JSON.stringify(made[0])} }) === WC.bcMode({ live: {}, style: S.style, item: { type: 'text' }, slide: { text: '' } })`), '방송 모양이 보통 빈 슬라이드와 다름');
      await c.eval(`([...document.querySelectorAll('#dlgBody button')].find(b => b.textContent.trim() === '저장').click(), 1)`);
      ok(await until(async () => { const s = (await api('GET', '/api/state')).items.find(i => i.id === it.id).slides; return s.length === 4 && s.every(x => x.bg === bg); }, 4000), '편집 창 빈 슬라이드에 배경이 없음 (' + n + ')');
      // 운영 화면의 ＋ 빈 슬라이드
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      await c.eval(`(async () => { await reload(); select(${JSON.stringify(it.id)}); await addBlankSlide(); return 1; })()`);
      ok(await until(async () => { const s = (await api('GET', '/api/state')).items.find(i => i.id === it.id).slides; return s.length === 5 && s[1].bg === bg && s[1].bgOnly; }, 4000), '운영 화면 빈 슬라이드에 배경이 없음');
    } finally { await c.eval(`(closeDlg(), 1)`); await api('DELETE', '/api/items/' + it.id); }
    noErr();
  });
  await check('☑ 찬양 자료실 여러 곡 골라 한 번에 지우기: 검색 → 모두 → 지우기 (검색 안 된 곡과 예배 순서의 다른 자료는 그대로)', async () => {
    const mk = t => api('POST', '/api/items', { type: 'song', title: t, slides: [{ text: t }] });
    const a = await mk('지움점검 하나'), b = await mk('지움점검 둘'), keep = await mk('남김점검 셋');
    await openControl();
    await c.eval(`(document.querySelector('#libPick').click(), 1)`); await sleep(200);
    ok(await seen(`!document.querySelector('#libBar').classList.contains('hidden') && !!document.querySelector('#libList li.pick input[type=checkbox]')`), '고르기 칸이 안 나옴');
    await c.eval(`(() => { const s = document.querySelector('#search'); s.value = '지움점검'; s.dispatchEvent(new Event('input')); return 1; })()`); await sleep(200);
    ok(await c.eval(`document.querySelectorAll('#libList li.pick').length`) === 2, '검색 결과가 2곡이 아님');
    await c.eval(`(document.querySelector('#libAll').click(), 1)`); await sleep(200);
    const cnt = await c.eval(`document.querySelector('#libCnt').textContent`);
    ok(cnt === '2/2곡', '고른 수: ' + cnt);
    await c.eval(`(window.confirm = () => true, document.querySelector('#libDel').click(), 1)`); await sleep(900);
    const st = await api('GET', '/api/state');
    ok(!st.items.some(i => i.id === a.id || i.id === b.id), '고른 곡이 안 지워짐');
    ok(st.items.some(i => i.id === keep.id), '검색 안 된 곡까지 지워짐');
    ok(await seen(`document.querySelector('#libBar').classList.contains('hidden')`), '지운 뒤 고르기가 안 끝남');
    const r = await api('POST', '/api/items/delete', { ids: [] }, { allowFail: true });
    ok(r.status === 400, '빈 목록을 막지 않음');
    await c.eval(`(delete window.confirm, (() => { const s = document.querySelector('#search'); s.value = ''; s.dispatchEvent(new Event('input')); })(), 1)`);
    await api('DELETE', '/api/items/' + keep.id);
    noErr();
  });
  await check('＋ 찬송가: 번호 Enter면 바로, 제목으로 찾으면 목록', async () => {
    await c.eval(`(closeDlg(), document.querySelector('#newHymn').click(), 1)`); await sleep(500);
    await c.eval(`(() => { const i = document.querySelector('#hNum'); i.value = '555'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); return 1; })()`); await sleep(1500);
    const st = await api('GET', '/api/state');
    ok(st.items.some(i => i.title === '찬송가 555장 기억 점검곡'), '번호로 안 들어감');
    await c.eval(`(() => { const i = document.querySelector('#hNum'); i.value = '점검 찬송'; document.querySelector('#hGo').click(); return 1; })()`);
    let found = false;   // 인터넷 찾기가 함께 돌아 늦을 수 있어 20초까지 기다림
    for (let i = 0; i < 40 && !found; i++) { await sleep(500); found = await c.eval(`!!document.querySelector('#hRes [data-mine]')`); }
    ok(found, '제목으로 찾은 목록이 없음');
    noErr(); await c.eval(`(closeDlg(), 1)`);
  });
  await check('＋ 찬송가: 1줄·2줄·3줄·4줄씩 골라 넣기 (자료실에 있는 곡도 다시 나눔)', async () => {
    // 같은 절이 2줄씩 빈 줄로 미리 나뉜 파일도 3·4줄로 나뉘어야 함 (새찬송가 파일 모양)
    await api('POST', '/api/hymns/learn', { num: 444, title: '줄 점검곡', lyrics: '1. 가\n나\n\n다\n라\n\n2. 마\n바\n\n사\n아' });
    // 같은 찬송가가 자료실에 둘 있어도 모두 바뀌어야 함
    const dupSlides = await api('POST', '/api/split', { text: '가\n나', lines: 2 });
    await api('POST', '/api/items', { type: 'song', title: '찬송가 444장 줄 점검곡', slides: dupSlides });
    await api('POST', '/api/items', { type: 'song', title: '찬송가 444장 줄 점검곡', slides: dupSlides });
    const add = async n => {
      await c.eval(`(closeDlg(), document.querySelector('#newHymn').click(), 1)`); await sleep(500);
      await c.eval(`(() => { const s = document.querySelector('#hLines'); s.value = '${n}'; s.dispatchEvent(new Event('change')); const i = document.querySelector('#hNum'); i.value = '444'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); return 1; })()`);
      await sleep(1500);
      const st = await api('GET', '/api/state');
      return st.items.filter(i => i.title === '찬송가 444장 줄 점검곡').map(it => Math.max(...it.slides.map(s => s.text.split('\n').length)));
    };
    const one = await add(1), three = await add(3), four = await add(4);
    ok(one.every(n => n === 1) && three.every(n => n === 3) && four.every(n => n === 4) && four.length === 2, `1줄 → ${one}, 3줄 → ${three}, 4줄 → ${four} (같은 곡 ${four.length}개)`);
    await c.eval(`(document.querySelector('#hLines').value = '2', document.querySelector('#hLines').dispatchEvent(new Event('change')), closeDlg(), 1)`);
    noErr();
  });
  await check('＋ 교독문: 번호 Enter면 바로 예배 순서에, 줄 수대로', async () => {
    await c.eval(`(closeDlg(), document.querySelector('#newReading').click(), 1)`); await sleep(500);
    await c.eval(`(() => { const s = document.querySelector('#rdLines'); s.value = '1'; s.dispatchEvent(new Event('change')); const i = document.querySelector('#rdQ'); i.value = '98'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); return 1; })()`);
    await sleep(1500);
    const st = await api('GET', '/api/state');
    const it = st.items.find(i => i.title === '교독문 98 점검 교독문');
    ok(it && it.type === 'bible' && it.slides.map(s => s.text).join('|') === '가 줄|나 줄|다 줄|(다같이)\n라 줄', it ? JSON.stringify(it.slides.map(s => s.text)) : '안 들어감');
    await c.eval(`(() => { const i = document.querySelector('#rdQ'); i.value = '목자'; document.querySelector('#rdGo').click(); return 1; })()`); await sleep(700);
    ok(await seen(`!!document.querySelector('#rdRes [data-rd]')`), '본문으로 찾은 목록이 없음');
    await c.eval(`(document.querySelector('#rdLines').value = '2', document.querySelector('#rdLines').dispatchEvent(new Event('change')), closeDlg(), 1)`);
    noErr();
  });
  await check('말씀·교독문·광고도 찬양과 같은 모양으로: 따로 정하지 않으면 새 찬양 기본 모양 (＋ 교독문 · 예배 템플릿의 교회 소식 · 설정 칸)', async () => {
    try {
      await api('PUT', '/api/settings', { themeDefaults: { song: 'song_galaxy' } });
      await openControl();
      await c.eval(`(closeDlg(), document.querySelector('#newReading').click(), 1)`); await sleep(500);
      await c.eval(`(() => { const i = document.querySelector('#rdQ'); i.value = '98'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); return 1; })()`); await sleep(1500);
      let st = await api('GET', '/api/state');
      const rd = st.items.filter(i => i.title === '교독문 98 점검 교독문').pop();
      ok(rd?.theme === 'song_galaxy', '교독문이 찬양 모양이 아님: ' + rd?.theme);
      ok(await seen(`['bible', 'reading', 'notice'].every(k => defTheme(k, defTheme('song')) === 'song_galaxy')`), '말씀·광고 기본 모양이 찬양을 따르지 않음');
      await c.eval(`(closeDlg(), document.querySelector('#settingsBtn')?.click(), 1)`); await sleep(700);
      const defs = await c.eval(`Object.fromEntries([...document.querySelectorAll('#stThemeDefs select')].map(s => [s.dataset.def, s.value]))`);
      ok(defs && defs.bible === 'song_galaxy' && defs.reading === 'song_galaxy' && defs.notice === 'song_galaxy', '설정의 기본 모양 칸이 찬양을 따르지 않음: ' + JSON.stringify(defs));
      await c.eval(`(closeDlg(), 1)`);
      const svcBefore = st.currentServiceId;
      await api('POST', '/api/services', { template: 'sunday', name: '모양 점검 예배' });
      st = await api('GET', '/api/state');
      const svc = st.services.find(s => s.name === '모양 점검 예배');
      const notice = svc.itemIds.map(id => st.items.find(i => i.id === id)).find(i => i?.title === '교회 소식');
      ok(notice?.theme === 'song_galaxy', '템플릿 교회 소식이 찬양 모양이 아님: ' + notice?.theme);
      await api('DELETE', '/api/services/' + svc.id);
      await api('PUT', '/api/current-service', { id: svcBefore });
    } finally { await api('PUT', '/api/settings', { themeDefaults: {} }); }
    noErr();
  });
  await check('＋ 성경: 번역본 이름 보이기를 끄면 구절만 (다음에도 기억), 켜면 (번역본)', async () => {
    const fd = new FormData(); fd.append('file', new Blob(['창 3:16 점검 본문 하나\n창 3:17 점검 본문 둘\n']), '점검역.txt'); fd.append('name', '점검역');
    const up = await api('POST', '/api/bible/upload', fd); ok(up.ok, JSON.stringify(up));
    await openControl();
    const make = async (show, q) => {
      await c.eval(`(closeDlg(), document.querySelector('#newBible').click(), 1)`); await sleep(500);
      await c.eval(`(() => { const v = document.querySelector('#bV'); v.value = '점검역'; const b = document.querySelector('#bShowV'); b.checked = ${show};
        const i = document.querySelector('#bQ'); i.value = '${q}'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); return 1; })()`);
      await sleep(800); await c.eval(`(document.querySelector('#bMake').click(), 1)`); await sleep(900);
    };
    await make(false, '창 3:16');
    let st = await api('GET', '/api/state');
    let it = st.items.filter(i => i.type === 'bible' && i.slides[0]?.text === '점검 본문 하나').pop();
    ok(it && it.slides[0].ref === '창세기 3:16', '끄면: ' + JSON.stringify(it?.slides[0]));
    ok(st.settings.bibleNoVer === true, '설정이 기억되지 않음');
    await c.eval(`(closeDlg(), document.querySelector('#newBible').click(), 1)`); await sleep(500);
    ok(await seen(`document.querySelector('#bShowV').checked === false`), '다시 열면 꺼진 채로 나와야 함');
    await make(true, '창 3:17');
    st = await api('GET', '/api/state');
    it = st.items.filter(i => i.type === 'bible' && i.slides[0]?.text === '점검 본문 둘').pop();
    ok(it && it.slides[0].ref === '창세기 3:17 (점검역)', '켜면: ' + JSON.stringify(it?.slides[0]));
    ok(st.settings.bibleNoVer === false, '다시 켠 설정이 기억되지 않음');
    await c.eval(`(closeDlg(), 1)`); noErr();
  });
  await check('＋ 성경 JSON 파일 가져오기: {"창1:1"} · 구절마다 {book,chapter,verse,text} · 책→장→절 · 영어 JSON(abbrev·chapters / books 배열) 모양을 알아보고 찾기 · 못 알아보면 안내하고 저장 안 함 · 운영 화면에서 .json 고를 수 있음', async () => {
    const up = async (name, obj, file = name + '.json') => {
      const fd = new FormData(); fd.append('file', new Blob([typeof obj === 'string' ? obj : JSON.stringify(obj)]), file); fd.append('name', name);
      return api('POST', '/api/bible/upload', fd);
    };
    const tmpN = () => { try { return fs.readdirSync(path.join(DATA, 'tmp')).length; } catch { return 0; } };
    const tmp0 = tmpN();
    const look = async (q, v) => (await api('GET', `/api/bible?q=${encodeURIComponent(q)}&v=${encodeURIComponent(v)}`));
    const txt = r => JSON.stringify(r);
    const cases = [
      ['제이슨가', { '창1:1': '제이슨 태초에', '요3:16': '제이슨 하나님이', '신6:18-19': '제이슨 합친 절' }, '요 3:16', '제이슨 하나님이'],
      ['제이슨가', { '창1:1': '제이슨 태초에', '신6:18-19': '제이슨 합친 절' }, '신 6:18', '제이슨 합친 절'],
      ['제이슨나', [{ book: '창세기', chapter: 1, verse: 1, text: '나 태초에' }, { book_name: 'John', chapter: 3, verse: 16, text: '나 하나님이' }], '요 3:16', '나 하나님이'],
      ['제이슨다', { 창세기: { 1: { 1: '다 태초에' } }, 요한복음: [[], [], [...Array(15).fill('-'), '다 하나님이']] }, '요 3:16', '다 하나님이'],
      ['JsonEn', [{ abbrev: 'gn', chapters: [['In the beginning']] }, ...Array(41).fill({ abbrev: 'x', chapters: [] }), { abbrev: 'jo', chapters: [[], [], [...Array(15).fill('-'), 'For God so loved']] }], '요 3:16', 'For God so loved'],
      ['JsonBooks', { books: [{ name: 'Genesis', chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'In the beginning B' }] }] }] }, '창 1:1', 'In the beginning B'],
    ];
    for (const [name, obj, q, want] of cases) {
      const r = await up(name, obj);
      ok(r.ok && r.books >= 1, `${name}: 읽지 못함: ` + txt(r));
      const res = await look(q, name);
      ok(txt(res).includes(want), `${name}: '${q}'를 찾지 못함: ` + txt(res).slice(0, 300));
    }
    const bad = await up('제이슨틀림', { hello: 'world' });
    ok(!bad.ok && /알아보지 못했습니다/.test(bad.error || ''), '모양을 모르는 JSON인데 안내가 없음: ' + txt(bad));
    const broken = await up('제이슨깨짐', '{ not json', '깨짐.json');
    ok(!broken.ok, '깨진 JSON인데 읽었다고 함');
    const st = await api('GET', '/api/state');
    ok(!st.bibleVersions.includes('제이슨틀림') && !st.bibleVersions.includes('제이슨깨짐'), '못 읽은 JSON이 번역본 목록에 들어감: ' + st.bibleVersions.join(','));
    ok(tmpN() === tmp0, '올린 임시 파일이 남음');
    // 기존 txt 가져오기는 그대로
    const fd = new FormData(); fd.append('file', new Blob(['창1:1 텍스트 태초에\n']), '텍스트역.txt'); fd.append('name', '텍스트역');
    ok((await api('POST', '/api/bible/upload', fd)).ok, '텍스트 성경 가져오기가 안 됨');
    ok(txt(await look('창 1:1', '텍스트역')).includes('텍스트 태초에'), '텍스트 성경을 찾지 못함');
    // 운영 화면: 파일 고르기에서 .json 도 고를 수 있음
    await openControl();
    await c.eval(`(closeDlg(), openSettings(), 1)`); await sleep(700);
    const acc = await c.eval(`document.querySelector('#stBFile')?.accept || ''`);
    ok(/\.json/.test(acc) && /\.txt/.test(acc), '성경 파일 고르기에 .json 이 없음: ' + acc);
    await c.eval(`(closeDlg(), 1)`); noErr();
  });
  await check('자료 ✎ 편집 → 배경·추가 그림 따로', async () => {
    await c.eval(`(select(S.items.find(i => i.title === '점검 찬양').id), 1)`); await sleep(400);
    await c.eval(`(document.querySelector('#editItem').click(), 1)`); await sleep(700);
    ok(await seen(`!!document.querySelector('#eSlides [data-m="bg"]') && !!document.querySelector('#eSlides [data-m="img"]')`), '배경·추가 그림 단추가 없음');
    noErr(); await c.eval(`(closeDlg(), 1)`);
  });
  await check('송출 단추: 다음 ▶ · 모두 끄기', async () => {
    await c.eval(`(goLive({ itemId: S.items.find(i => i.title === '점검 찬양').id, index: 0 }), 1)`); await sleep(500);
    await c.eval(`(document.querySelector('#next').click(), 1)`); await sleep(500);
    ok(await seen(`snap.live.index === 1`), '다음 ▶ 이 안 됨');
    await c.eval(`(document.querySelector('#reset').click(), 1)`); await sleep(500);
    ok(await seen(`snap.live.clear === true`), '모두 끄기가 안 됨'); noErr();
  });
  await check('예배당 화면: 모두 끄기는 검은 화면 (흰 바탕이 남지 않음)', async () => {
    const it = await api('POST', '/api/items', { type: 'notice', title: '밝은 광고', theme: 'notice_bright', slides: [{ text: '흰 바탕', bgColor: '#ffffff' }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    await api('POST', '/api/live', { reset: true });
    await c.go(BASE + '/output?nohint', 2000);
    const bg = await c.eval(`getComputedStyle([...document.querySelectorAll('#screen > .wc-layer')].pop()).backgroundColor`);
    ok(bg === 'rgb(0, 0, 0)', '바탕이 ' + bg); noErr();
  });
  await check('예배당 화면: 슬라이드 글자가 나옴', async () => {
    await api('POST', '/api/live', { itemId: song.id, index: 0 }); await sleep(800);
    const t = await c.eval(`document.querySelector('.wc-text-main')?.innerText || ''`);
    ok(t.includes('첫 줄'), '글자: ' + t); noErr();
  });
  await check('방송 자막(OBS): 투명 바탕에 자막 바', async () => {
    await c.go(BASE + '/overlay', 2000);
    const r = await c.eval(`({ bg: getComputedStyle(document.documentElement).backgroundColor, bar: !!document.querySelector('.wc-ov') })`);
    ok(r.bar && /rgba\(0, 0, 0, 0\)|transparent/.test(r.bg), JSON.stringify(r)); noErr();
  });
  await check('방송 자막 위치: 아래·가운데·위 (가운데는 화면 한가운데) · 이상한 값은 아래로', async () => {
    const where = async () => { await sleep(700); return c.eval(`(() => { const b = [...document.querySelectorAll('.wc-ov')].pop(); if (!b) return null; const r = b.getBoundingClientRect(); return { mid: (r.top + r.bottom) / 2 / innerHeight, top: r.top / innerHeight, bot: r.bottom / innerHeight }; })()`); };
    try {
      await api('PUT', '/api/style', { overlay: { position: 'middle' } });
      ok((await api('GET', '/api/state')).style.overlay.position === 'middle', '가운데가 저장되지 않음');
      await c.go(BASE + '/overlay', 1500);
      let w = await where(); ok(w && Math.abs(w.mid - 0.5) < 0.03, '가운데 자막 바가 한가운데가 아님: ' + JSON.stringify(w));
      await api('PUT', '/api/style', { overlay: { position: 'top' } });
      w = await where(); ok(w && w.top < 0.1, '위 자막 바가 위에 없음: ' + JSON.stringify(w));
      await api('PUT', '/api/style', { overlay: { position: 'bottom' } });
      w = await where(); ok(w && w.bot > 0.9, '아래 자막 바가 아래에 없음: ' + JSON.stringify(w));
      await api('PUT', '/api/style', { overlay: { position: 'left' } });
      ok((await api('GET', '/api/state')).style.overlay.position === 'bottom', '이상한 위치 값이 걸러지지 않음');
      await c.go(BASE + '/control', 2000);
      ok(await seen(`[...document.querySelectorAll('.ovq [data-ov="position"] option')].map(o => o.value).join() === 'bottom,middle,top'`), '운영 화면 방송 자막 칸에 가운데 선택이 없음');
      // 🎨 자막 스타일 창: 방송 자막 칸이 '자막 글자·바' / '그림 보내기' 두 묶음으로 나뉨 (가운데 선택도 있음)
      await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), document.querySelector('#styleBtn').click(), 1)`); await sleep(600);
      const secs = await c.eval(`(() => { const f = document.querySelector('#o_font')?.closest('.form'); if (!f) return null; const s = [...f.querySelectorAll('.form-sec')]; return { t: s.map(x => x.textContent.trim()), fontIn1: s[0]?.compareDocumentPosition(document.querySelector('#o_font')) & 4, posIn1: s[1]?.compareDocumentPosition(document.querySelector('#o_position')) & 2, imgIn2: s[1]?.compareDocumentPosition(document.querySelector('#o_imgMode')) & 4, mid: !!document.querySelector('#o_position option[value=middle]') }; })()`);
      ok(secs && secs.t.length === 2 && /자막 글자/.test(secs.t[0]) && /그림 보내기/.test(secs.t[1]) && secs.fontIn1 && secs.posIn1 && secs.imgIn2 && secs.mid, '자막 스타일 창의 방송 자막 묶음이 다름: ' + JSON.stringify(secs));
      await c.eval(`(closeDlg(), 1)`);
    } finally { await api('PUT', '/api/style', { overlay: { position: 'bottom' } }).catch(() => {}); }
    noErr();
  });
  await check('슬라이드 칸 [✎ 빠른 수정] 단추: 누르면 빠른 수정 창이 열리고 송출은 그대로 (오른쪽 클릭과 같음)', async () => {
    await api('POST', '/api/live', { itemId: song.id, index: 0 });
    await c.go(BASE + '/control', 2000);
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), select(${JSON.stringify(song.id)}), 1)`); await sleep(500);
    const r = await c.eval(`(() => { const b = document.querySelectorAll('#slides .slide .qedit, .slide .qedit'); const t = b[1] || b[0]; if (!t) return { n: 0 }; t.click(); return { n: b.length, txt: t.textContent }; })()`);
    await sleep(500);
    ok(r.n > 0 && /빠른 수정/.test(r.txt), '빠른 수정 단추가 없음: ' + JSON.stringify(r));
    ok(await seen(`!!document.querySelector('#dlg')?.open && /빠른 수정/.test(document.querySelector('#dlg h3')?.textContent || '')`), '단추를 눌러도 빠른 수정 창이 안 열림');
    ok(await seen(`snap.live.itemId === ${JSON.stringify(song.id)} && snap.live.index === 0`), '빠른 수정 단추를 누르니 송출이 바뀜');
    await c.eval(`(closeDlg(), 1)`); noErr();
  });
  await check('빠른 수정 창: 글자를 끌어 고르다 창 밖에서 손을 떼도 창이 닫히지 않음 (사용자 의견) · 바깥을 눌렀다 떼면 그대로 닫힘', async () => {
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), select(${JSON.stringify(song.id)}), 1)`); await sleep(500);
    await c.eval(`(document.querySelector('#slides .slide .qedit').click(), 1)`); await sleep(500);
    ok(await seen(`!!document.querySelector('#dlg')?.open && !!document.querySelector('#dlg textarea')`), '빠른 수정 창이 안 열림');
    // 글자 칸에서 누르기 시작 → 창 밖(어두운 곳)에서 손을 뗌: 브라우저는 바깥(#dlg)에 click 을 보냄
    await c.eval(`(() => { const d = document.querySelector('#dlg'), ta = d.querySelector('textarea');
      ta.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })); d.dispatchEvent(new MouseEvent('click', { bubbles: true })); return 1; })()`); await sleep(300);
    ok(await c.eval(`document.querySelector('#dlg').open`), '글자를 끌어 고르다 밖에서 손을 떼니 창이 닫힘');
    // 바깥에서 누르고 바깥에서 떼면 예전처럼 닫힘
    await c.eval(`(() => { const d = document.querySelector('#dlg');
      d.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })); d.dispatchEvent(new MouseEvent('click', { bubbles: true })); return 1; })()`); await sleep(300);
    ok(!(await c.eval(`document.querySelector('#dlg').open`)), '바깥을 눌러도 창이 안 닫힘');
    noErr();
  });
  await check('슬라이드마다 글자 색: 빠른 수정에서 고르면 그 슬라이드만 예배당 화면 글자 색이 바뀜 · 다른 슬라이드는 그대로 · [기본]으로 되돌림 · ✎ 편집에도 칸', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '색 점검', slides: [{ text: '흰 글자' }, { text: '빨간 글자' }], place: true });
    await c.go(BASE + '/control', 2000);
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), select(${JSON.stringify(it.id)}), 1)`); await sleep(500);
    const qe = i => `(document.querySelector('#slides .slide[data-item=${JSON.stringify(it.id)}][data-i="${i}"] .qedit').click(), 1)`;
    await c.eval(qe(1)); await sleep(500);
    await c.eval(`(() => { const p = document.querySelector('#qeColor'); p.value = '#ff0000'; p.dispatchEvent(new Event('input')); document.querySelector('#qeSave').click(); return 1; })()`); await sleep(900);
    let st = await api('GET', '/api/state');
    let got = st.items.find(i => i.id === it.id);
    ok(got.slides[1].color === '#ff0000' && !got.slides[0].color && got.slides[1].text === '빨간 글자', '글자 색이 저장되지 않음: ' + JSON.stringify(got.slides));
    const colorOf = async i => { await api('POST', '/api/live', { itemId: it.id, index: i }); await c.go(BASE + '/output?nohint', 1200); return c.eval(`getComputedStyle([...document.querySelectorAll('#screen > .wc-layer .wc-text-main')].pop()).color`); };
    ok(await colorOf(1) === 'rgb(255, 0, 0)', '고른 슬라이드 글자가 빨갛지 않음');
    ok(await colorOf(0) !== 'rgb(255, 0, 0)', '다른 슬라이드 글자까지 바뀜');
    await c.go(BASE + '/control', 2000);
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), select(${JSON.stringify(it.id)}), 1)`); await sleep(500);
    await c.eval(qe(1)); await sleep(500);
    ok(await seen(`!document.querySelector('#qeColorDel').hidden && document.querySelector('#qeColor').value === '#ff0000'`), '빠른 수정 창에 고른 색·[기본]이 안 보임');
    await c.eval(`(document.querySelector('#qeColorDel').click(), document.querySelector('#qeSave').click(), 1)`); await sleep(900);
    got = (await api('GET', '/api/state')).items.find(i => i.id === it.id);
    ok(!got.slides[1].color, '[기본]으로 되돌아가지 않음: ' + JSON.stringify(got.slides[1]));
    await c.eval(`(document.querySelector('#editItem').click(), 1)`); await sleep(700);
    ok(await seen(`document.querySelectorAll('#eSlides [data-color]').length === 2`), '✎ 편집에 슬라이드마다 글자 색 칸이 없음');
    await c.eval(`(closeDlg(), 1)`);
    await api('POST', '/api/live', { reset: true });
    noErr();
  });
  await check("미디어 배경 영상 칸에 브라우저 '화면 속 화면' 단추가 나오지 않음 (운영 화면의 모든 영상)", async () => {
    await c.go(BASE + '/control', 2500);
    const r = await c.eval(`(() => { const v = [...document.querySelectorAll('video')]; return { all: v.length, mb: document.querySelectorAll('#mbGrid video').length, pip: v.filter(x => !x.disablePictureInPicture).map(x => x.closest('[id],[class]')?.className || x.src).slice(0, 3) }; })()`);
    ok(r.mb > 0, '미디어 배경 칸에 영상이 없음: ' + JSON.stringify(r));
    ok(!r.pip.length, '화면 속 화면이 켜진 영상이 있음: ' + JSON.stringify(r));
    noErr();
  });
  await check('프롬프터가 열림', async () => { await c.go(BASE + '/stage', 1500); ok(await seen(`!!document.querySelector('.wc-st-cur')`), '프롬프터가 안 그려짐'); noErr(); });
  await check('프롬프터 글자 150% (짧은 가사는 화면 높이의 12%) · 다음 가사는 크게(7%, 두 줄까지) · 긴 가사는 넘치지 않게 그 슬라이드만 줄임', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '프롬프터 크기', slides: [{ text: '짧은 줄' }, { text: Array(6).fill('아주 길고 긴 가사 한 줄이 여기 있습니다 계속 이어집니다').join('\n') }, { text: '마지막' }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    await c.go(BASE + '/stage', 1500);
    const m = () => c.eval(`(() => { const el = [...document.querySelectorAll('.wc-st-cur')].pop(), sc = el.closest('.wc-stage'), nx = sc.querySelector('.wc-st-next'), lh = parseFloat(getComputedStyle(nx).lineHeight); return { ratio: parseFloat(getComputedStyle(el).fontSize) / sc.clientHeight, next: parseFloat(getComputedStyle(nx).fontSize) / sc.clientHeight, nextLines: Math.round((nx.clientHeight - parseFloat(getComputedStyle(nx).paddingTop)) / lh), fits: el.scrollHeight <= el.clientHeight + 1 }; })()`);
    let r = await m();
    ok(Math.abs(r.ratio - 0.12) < 0.01 && r.fits, '짧은 가사 글자가 150%(12%)가 아님: ' + JSON.stringify(r));
    ok(Math.abs(r.next - 0.07) < 0.005 && r.nextLines >= 1 && r.nextLines <= 2, '다음 가사가 크지 않거나 두 줄을 넘음: ' + JSON.stringify(r));   // 다음 = 긴 가사 → 두 줄에서 자름
    await api('POST', '/api/live', { itemId: it.id, index: 1 }); await sleep(900);
    r = await m();
    ok(r.fits && r.ratio < 0.12, '긴 가사가 프롬프터 화면을 넘침: ' + JSON.stringify(r));
    await api('POST', '/api/live', { reset: true });
    noErr();
  });
  await check('🔤 내 글꼴: 글꼴 파일 올리기 → 목록·@font-face · 자막 스타일에서 고르면 예배당 화면이 그 글꼴 · 글꼴 아닌 파일은 거절 · 지우기', async () => {
    const before = (await api('GET', '/api/state')).style.main.font;
    const post = async (name, buf) => { const fd = new FormData(); fd.append('file', new Blob([buf]), name); const r = await fetch(BASE + '/api/fonts', { method: 'POST', headers: { Origin: BASE }, body: fd }); return { status: r.status, j: await r.json() }; };
    ok((await post('악성.exe', Buffer.from('MZ'))).status === 400, '글꼴 아닌 파일을 받음');
    const up = await post('우리교회 글꼴.woff2', fs.readFileSync(path.join(ROOT, 'node_modules', '@fontsource', 'jua', 'files', fs.readdirSync(path.join(ROOT, 'node_modules', '@fontsource', 'jua', 'files')).find(f => /korean-400-normal\.woff2$/.test(f)) || 'jua-0-400-normal.woff2')));
    const f = up.j.fonts?.find(x => x.name === '우리교회 글꼴');
    ok(up.status === 200 && f && /^WCF [0-9a-f]{12}$/.test(f.family), '글꼴이 안 올라감: ' + JSON.stringify(up));
    try {
      const css = await (await fetch(BASE + '/fonts-mine.css')).text();
      ok(css.includes(`font-family: '${f.family}'`) && (await fetch(BASE + '/myfonts/' + f.file)).status === 200, '@font-face 또는 글꼴 파일이 안 나옴: ' + css.slice(0, 160));
      await api('PUT', '/api/style', { main: { font: `'${f.family}', sans-serif` } });
      const it = await api('POST', '/api/items', { type: 'text', title: '글꼴 점검', slides: [{ text: '가나다 글꼴' }], place: true });
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      await c.go(BASE + '/output?nohint', 2000);
      const r = await c.eval(`document.fonts.ready.then(() => ({ fam: getComputedStyle([...document.querySelectorAll('#screen > .wc-layer .wc-text-main')].pop()).fontFamily, loaded: document.fonts.check("16px '${f.family}'", '가') && [...document.fonts].some(x => x.family.replace(/["']/g, '') === '${f.family}' && x.status === 'loaded') }))`);
      ok(r.fam.includes(f.family) && r.loaded, '예배당 화면이 내 글꼴로 안 나옴: ' + JSON.stringify(r));
      await c.go(BASE + '/control', 1500);
      ok(await seen(`allFonts().some(([v, n]) => v.includes(${JSON.stringify(f.family)}) && n.includes('우리교회 글꼴'))`), '자막 스타일 글꼴 목록에 내 글꼴이 없음');
    } finally {
      await api('PUT', '/api/style', { main: { font: before } });
      await api('POST', '/api/live', { reset: true });
      const d = await fetch(BASE + '/api/fonts/' + f?.id, { method: 'DELETE', headers: { Origin: BASE } });
      ok(d.status === 200 && !(await api('GET', '/api/state')).settings.fonts?.some(x => x.id === f?.id) && (await fetch(BASE + '/myfonts/' + f?.file)).status === 404, '글꼴 지우기가 안 됨');
    }
    noErr();
  });
  await check('다국어 자막 글꼴 (태국어·미얀마어·베트남어)', async () => {
    const it = await api('POST', '/api/items', { type: 'song', title: '다국어', slides: [{ text: 'พระเจ้า ဘုရား Chúa yêu' }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    await c.go(BASE + '/output?nohint', 2500);
    const fams = await c.eval(`document.fonts.ready.then(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family))`);
    ok(['Noto Sans Thai', 'Noto Sans Myanmar'].every(f => fams.includes(f)), '글꼴: ' + fams.join(','));
  });
  await check('영어 메뉴: 바꾸면 영어로, 되돌리면 한국어로', async () => {
    await api('PUT', '/api/settings', { lang: 'en' });
    await openControl();
    ok((await c.eval(`document.querySelector('#styleBtn').innerText`)).includes('Caption Style'), '영어가 아님');
    await c.eval(`(document.querySelector('#settingsBtn').click(), 1)`); await sleep(600); noErr(); await c.eval(`(closeDlg(), 1)`);
    await api('PUT', '/api/settings', { lang: 'ko' });
    await openControl();
    ok((await c.eval(`document.querySelector('#styleBtn').innerText`)).includes('자막 스타일'), '한국어로 안 돌아옴'); noErr();
  });
  await check('곡 구성 네비게이터: 후렴 단추를 누르면 후렴으로', async () => {
    const sl = await api('POST', '/api/split', { text: '#1절\n가\n\n#후렴\n나\n\n#2절\n다', lines: 2 });
    const it = await api('POST', '/api/items', { type: 'song', title: '구성 점검', slides: sl, arr: ['1절', '후렴', '2절', '후렴'], place: true });
    await openControl();
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`); await sleep(400);
    const labels = await c.eval(`[...document.querySelectorAll('#secNav .secbtn')].map(b => b.textContent)`);
    ok(labels.join(',') === '1절,후렴,2절,후렴', '단추: ' + labels.join(','));
    await c.eval(`(document.querySelectorAll('#secNav .secbtn')[3].click(), 1)`); await sleep(600);
    ok(await seen(`snap.live.itemId === ${JSON.stringify(it.id)} && snap.live.index === 3`), '두 번째 후렴으로 안 넘어감');
    ok(await seen(`document.querySelectorAll('#secNav .secbtn')[3].classList.contains('on')`), '지금 부분 표시가 안 됨'); noErr();
  });
  await check('🏷 곡 구성 붙이기: 여러 칸 골라 이름 붙이기 · 복사해 둔 후렴은 숨기고 순서 자동 · 같은 가사 찾아 후렴으로 · 취소하면 그대로 · Delete 키로 안 지워짐', async () => {
    const T = ['가 1절', '후렴 글', '나 2절', '후렴 글', '다 3절', '후렴 글'];
    const it = await api('POST', '/api/items', { type: 'song', title: '곡 구성 붙이기 점검', slides: T.map(text => ({ text })), place: true });
    const get = async () => (await api('GET', '/api/state')).items.find(i => i.id === it.id);
    // 바쁠 때(배포 점검 중) 붙이기 화면이 늦게 열려 칸을 못 찾던 일 — 열릴 때까지 기다림
    const tagOpen = () => seen(`document.querySelectorAll('#slides .slide.tagpick').length === 6 && !!document.querySelector('#secNav #tagSave')`);
    // 누를 것이 나올 때까지 기다렸다 누름 — 없으면 무엇이 없었는지·지금 고른 자료를 알려 줌
    const clk = async (...qs) => { for (const q of qs) {
      ok(await seen(`!!document.querySelector(${JSON.stringify(q)})`), '누를 것이 없음: ' + q + ' · 고른 자료 ' + await c.eval('selId') + ' · 붙이기 ' + await c.eval('!!tagMode'));
      await c.eval(`(document.querySelector(${JSON.stringify(q)}).click(), 1)`); } };
    const tcard = i => `#slides .slide.tagpick[data-t="${i}"]`;
    // 앞 점검이 띄운 자료가 늦게 알려져 고른 자료가 바뀌면 붙이기 화면이 닫힘 → 송출을 비우고 잠깐 기다린 뒤 시작
    await api('POST', '/api/live', { itemId: null }).catch(() => {});
    await openControl(); await sleep(600);
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`); await sleep(400);
    // 취소하면 아무것도 안 바뀜 (Delete 키도 안 먹음)
    await clk('#tagBtn'); await sleep(300); await tagOpen();
    ok(await seen(`document.querySelectorAll('#slides .slide.tagpick').length === 6 && !!document.querySelector('#secNav #tagSave')`), '곡 구성 붙이기 화면이 안 열림');
    await clk(tcard(0), '#secNav [data-tag="1절"]'); await sleep(200);
    await c.eval(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })), 1)`); await sleep(300);
    await clk('#tagCancel'); await sleep(300);
    let g = await get(); ok(g.slides.length === 6 && !g.slides.some(s => s.label) && !(g.arr || []).length, '취소했는데 바뀜: ' + JSON.stringify(g.slides));
    // 손으로: 1 → 1절, 2·4·6 (Shift 없이 하나씩) → 후렴, 3 → 2절, 5 → 3절
    await clk('#tagBtn'); await sleep(300); await tagOpen();
    const tag = async (idx, name) => { for (const i of idx) { await clk(tcard(i)); await sleep(120); }
      await clk(`#secNav [data-tag=${JSON.stringify(name)}]`); await sleep(150); };
    await tag([0], '1절'); await tag([1, 3, 5], '후렴'); await tag([2], '2절'); await tag([4], '3절');
    await clk('#tagSave');
    g = await until(async () => { const x = await get(); return x.arr?.length && x; });
    ok(g && g.arr.join() === '1절,후렴,2절,후렴,3절,후렴', '부를 순서: ' + (g && g.arr.join()));
    ok(g.slides.map(s => (s.hidden ? 'H' : '-')).join('') === '---H-H', '숨김: ' + g.slides.map(s => (s.hidden ? 'H' : '-')).join(''));
    ok(await seen(`[...document.querySelectorAll('#slides .slide')].map(d => d.textContent.includes('후렴 글') ? 'C' : 'V').join('') === 'VCVCVC'`), '운영 화면 칸 순서가 다름');
    ok(await seen(`!document.querySelector('#slides .slide.hid')`), '숨긴 되풀이 후렴이 흐린 칸으로 보임');
    // 같은 가사 찾아 후렴으로: 이름을 다 뺐다가 단추 하나로 같은 결과
    await clk('#tagBtn'); await sleep(300); await tagOpen();
    await clk('#tagAll'); await sleep(150);
    await clk('#secNav [data-tag=""]', '#tagSave');
    g = await until(async () => { const x = await get(); return !x.arr.length && x; });
    ok(g && !g.slides.some(s => s.hidden || s.label), '이름 빼기 저장 뒤에도 숨김·이름이 남음: ' + JSON.stringify(g && g.slides));
    await clk('#tagBtn'); await sleep(300); await tagOpen();
    await clk('#tagAuto', '#tagSave');
    g = await until(async () => { const x = await get(); return x.arr?.length && x; });
    ok(g && g.arr.join() === '1절,후렴,2절,후렴,3절,후렴' && g.slides.filter(s => s.hidden).length === 2, '같은 가사 찾기 결과: ' + JSON.stringify(g && { arr: g.arr, hid: g.slides.map(s => !!s.hidden) }));
    noErr();
  });
  await check('부를 순서 여러 개: ✎ 순서로 고치기(✕ 빼기·＋ 넣기·끌기) · 새 이름으로 저장 · 목록에서 고르기 · 편집 창 순서도 저장본에 · 지우기 · 칸 색 띠', async () => {
    const sl = await api('POST', '/api/split', { text: '#1절\n가\n\n#후렴\n나\n\n#브리지\n다', lines: 2 });
    const it = await api('POST', '/api/items', { type: 'song', title: '순서 여러 개 점검', slides: sl, arr: ['1절', '후렴'], place: true });
    const get = async () => (await api('GET', '/api/state')).items.find(i => i.id === it.id);
    const btns = () => c.eval(`[...document.querySelectorAll('#secNav .secbtn')].map(b => b.textContent).join(',')`);
    await openControl();
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`); await sleep(400);
    ok(await seen(`document.querySelectorAll('#slides .slide.grouped').length === 2 && getComputedStyle(document.querySelector('#slides .slide.grouped'), '::after').height === '5px'`), '곡 구성 색 띠가 없음');
    // ✎ 순서: 지금 순서(1절·후렴)에서 시작 → ＋ 브리지, ＋ 후렴 → 첫 1절 ✕ → 후렴을 맨 앞으로 끌기
    await c.eval(`(document.querySelector('#arrEditBtn').click(), 1)`); await sleep(300);
    ok(await seen(`[...document.querySelectorAll('#secNav .arrchip')].map(x => x.firstChild.textContent).join() === '1절,후렴'`), '고치기 시작 순서가 다름');
    await c.eval(`(document.querySelector('#secNav [data-add="브리지"]').click(), document.querySelector('#secNav [data-add="1절"]').click(), document.querySelector('#secNav [data-del="0"]').click(), 1)`); await sleep(200);
    await c.eval(`(() => { const ch = document.querySelectorAll('#secNav .arrchip'), A = ch[2], B = ch[0], dt = new DataTransfer(), r = B.getBoundingClientRect(), x = r.left + 3, y = r.top + 5;
      A.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      B.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
      B.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y })); return 1; })()`); await sleep(200);
    ok(await seen(`[...document.querySelectorAll('#secNav .arrchip')].map(x => x.firstChild.textContent).join() === '1절,후렴,브리지'`), '빼기·넣기·끌기 결과가 다름');
    await c.eval(`(window.prompt = () => '짧게', document.querySelector('#arrSaveAs').click(), 1)`);
    let g = await until(async () => { const x = await get(); return x.arrName === '짧게' && x; });
    ok(g && g.arr.join() === '1절,후렴,브리지' && g.arrs.length === 1, '새 이름으로 저장 안 됨: ' + JSON.stringify(g && { arr: g.arr, arrs: g.arrs }));
    ok(await until(async () => (await btns()) === '1절,후렴,브리지'), '곡 구성 단추가 새 순서가 아님: ' + await btns());
    // 다른 순서 하나 더 (API) → 목록에서 고르기
    await api('PUT', '/api/items/' + it.id, { arr: ['브리지', '후렴', '후렴'], arrs: [...g.arrs, { name: '길게', arr: ['브리지', '후렴', '후렴'] }], arrName: '길게' });
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`); await sleep(400);
    await c.eval(`(() => { const s = document.querySelector('#secNav .arrsel'); s.value = 'n:짧게'; s.dispatchEvent(new Event('change')); return 1; })()`);
    g = await until(async () => { const x = await get(); return x.arrName === '짧게' && x; });
    ok(g && g.arr.join() === '1절,후렴,브리지', '목록에서 고른 순서로 안 바뀜');
    // 편집 창처럼 순서(arr)만 보내도 지금 고른 저장본이 같이 바뀜
    await api('PUT', '/api/items/' + it.id, { arr: ['1절', '브리지'] });
    g = await get(); ok(g.arrs.find(x => x.name === '짧게').arr.join() === '1절,브리지' && g.arrs.find(x => x.name === '길게').arr.join() === '브리지,후렴,후렴', '편집한 순서가 저장본에 안 들어감: ' + JSON.stringify(g.arrs));
    // 슬라이드 순서대로 → 저장본은 남음 · 둘 다 지우면 칸이 사라짐
    await c.eval(`(() => { const s = document.querySelector('#secNav .arrsel'); s.value = 'plain'; s.dispatchEvent(new Event('change')); return 1; })()`);
    g = await until(async () => { const x = await get(); return !x.arr.length && x; });
    ok(g && g.arrName === '' && g.arrs.length === 2, '슬라이드 순서대로 바꾸기가 안 됨: ' + JSON.stringify(g));
    await api('PUT', '/api/items/' + it.id, { arrs: [] });
    g = await get(); ok(!('arrs' in g) && !('arrName' in g), '저장본을 다 지워도 칸이 남음: ' + JSON.stringify(g));
    noErr();
  });
  await check('📜 전체 이어 보기 단추: 예배 순서 전체가 자료마다 제목 줄로 · 슬라이드 누르면 송출 · → 로 다음 자료 · 접기 · 끄면 한 자료만', async () => {
    await openControl();
    const n = await c.eval(`service().itemIds.filter(id => item(id)).length`);
    await c.eval(`(document.querySelector('#allView').click(), 1)`); await sleep(700);
    ok(await seen(`document.querySelector('#allView').classList.contains('on') && S.settings.continuous === true`), '단추가 켜지지 않음');
    const secs = await c.eval(`document.querySelectorAll('#slides .allsec').length`);
    ok(secs === n, `제목 줄 ${secs}개, 예배 순서 ${n}개`);
    const ids = await c.eval(`service().itemIds.filter(id => item(id) && WC.seq(item(id)).length)`);
    const a = ids[ids.length - 2], b = ids[ids.length - 1];
    const lastA = await c.eval(`WC.seq(item(${JSON.stringify(a)})).length - 1`);
    await c.eval(`(document.querySelector('#slides .slide[data-item=${JSON.stringify(a)}][data-i="${lastA}"]').click(), 1)`); await sleep(600);
    ok(await seen(`snap.live.itemId === ${JSON.stringify(a)} && snap.live.index === ${lastA}`), '슬라이드를 눌러도 안 나감');
    ok(await seen(`!!document.querySelector('#slides .slide.live[data-item=${JSON.stringify(a)}]')`), '나가는 슬라이드 표시가 없음');
    await c.eval(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })), 1)`); await sleep(600);
    ok(await seen(`snap.live.itemId === ${JSON.stringify(b)} && snap.live.index === 0`), '→ 로 다음 자료로 안 넘어감');
    ok(await seen(`selId === ${JSON.stringify(b)} && !!document.querySelector('#slides .slide.live[data-item=${JSON.stringify(b)}]')`), '왼쪽 순서·표시가 따라오지 않음');
    await c.eval(`(document.querySelector('#slides .allsec .fold').click(), 1)`); await sleep(400);
    ok(await seen(`!document.querySelector('#slides .allsec').querySelector('.grid')`), '접기가 안 됨');
    await c.eval(`(document.querySelector('#slides .allsec .fold').click(), 1)`); await sleep(400);
    await c.eval(`(document.querySelector('#allView').click(), 1)`); await sleep(700);
    ok(await seen(`!document.querySelector('#slides .allsec') && document.querySelector('#slides').classList.contains('grid') && S.settings.continuous === false`), '끄면 한 자료 보기로 안 돌아감');
    await c.eval(`(goLive({ reset: true }), 1)`); await sleep(300); noErr();
  });
  await check('📜 전체 이어 보기: 왼쪽 예배 순서를 누르면 그 자료 자리로 옮겨 감 (맨 위에) · 맨 아래 자료 → 맨 위 자료도', async () => {
    const big = await api('POST', '/api/items', { type: 'text', title: '자리 옮김 점검', slides: Array.from({ length: 16 }, (_, i) => ({ text: '칸 ' + (i + 1) })), place: true });
    await openControl();
    await c.eval(`(S.settings.continuous || document.querySelector('#allView').click(), 1)`); await sleep(700);
    const liOf = id => `[...document.querySelectorAll('#serviceList li')][service().itemIds.filter(x => item(x)).indexOf(${JSON.stringify(id)})]`;
    const gap = id => `(() => { const sc = document.querySelector('#slides').closest('.center-main'), sec = document.querySelector('#slides .allsec[data-sec=${JSON.stringify(id)}]');
      const hb = sc.querySelector(':scope > .row.head')?.getBoundingClientRect().bottom ?? sc.getBoundingClientRect().top;   /* 📌 위 메뉴 줄이 고정되므로 그 바로 아래가 '맨 위' */
      return { top: Math.round(sec.getBoundingClientRect().top - hb), st: sc.scrollTop, atEnd: sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2 }; })()`;
    await c.eval(`(document.querySelector('#slides').closest('.center-main').scrollTop = 0, 1)`); await sleep(200);
    await c.eval(`(${liOf(big.id)}.click(), 1)`); await sleep(600);
    let g = await c.eval(gap(big.id));
    ok(await c.eval(`selId === ${JSON.stringify(big.id)}`), '누른 자료가 골라지지 않음');
    ok(g.st > 0 && (Math.abs(g.top) <= 40 || g.atEnd), `맨 아래 자료로 안 옮겨 감 (위치 ${g.top}, 스크롤 ${g.st})`);
    const first = await c.eval(`service().itemIds.find(x => item(x))`);
    await c.eval(`(${liOf(first)}.click(), 1)`); await sleep(600);
    g = await c.eval(gap(first));
    ok(Math.abs(g.top) <= 40, `맨 위 자료로 안 돌아옴 (위치 ${g.top})`);
    await c.eval(`(document.querySelector('#allView').click(), 1)`); await sleep(500);
    await api('DELETE', '/api/items/' + big.id); noErr();
  });
  await check('📜 전체 이어 보기 [✕ 순서에서 빼기]: 예배 순서에서만 빠지고 내용(문구)은 지워지지 않고 자료실에 남음 · ＋로 다시 넣기', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '빼기 점검 문구', slides: [{ text: '보관될 내용' }], place: true });
    await openControl();
    await c.eval(`(S.settings.continuous || document.querySelector('#allView').click(), 1)`); await sleep(700);
    const sel = `#slides .allsec[data-sec=${JSON.stringify(it.id)}] .allrm`;
    ok(await seen(`!!document.querySelector(${JSON.stringify(sel)})`), '제목 줄에 순서에서 빼기 단추가 없음');
    await c.eval(`(document.querySelector(${JSON.stringify(sel)}).click(), 1)`); await sleep(900);
    const st = await api('GET', '/api/state');
    const svc = st.services.find(s => s.id === st.currentServiceId);
    const kept = st.items.find(i => i.id === it.id);
    ok(!svc.itemIds.includes(it.id), '예배 순서에서 빠지지 않음');
    ok(kept && kept.kept === true && kept.slides[0]?.text === '보관될 내용', '내용이 지워짐(또는 보관 표시 없음): ' + JSON.stringify(kept));
    ok(await seen(`!document.querySelector('#slides .allsec[data-sec=${JSON.stringify(it.id)}]') && [...document.querySelectorAll('#libList li .t')].some(x => x.textContent === '빼기 점검 문구')`), '이어 보기에서 안 빠지거나 자료실에 안 보임');
    // 다른 순서 변경(정리)이 일어나도 그대로 남음
    await api('PUT', '/api/services/' + svc.id, { itemIds: svc.itemIds });
    ok((await api('GET', '/api/state')).items.some(i => i.id === it.id), '순서를 다시 저장하니 보관한 자료가 지워짐');
    // 자료실 ＋로 다시 넣기
    await c.eval(`([...document.querySelectorAll('#libList li')].find(li => li.querySelector('.t')?.textContent === '빼기 점검 문구').querySelector('[data-a=add]').click(), 1)`); await sleep(800);
    const st2 = await api('GET', '/api/state');
    ok(st2.services.find(s => s.id === st2.currentServiceId).itemIds.includes(it.id), '자료실 ＋로 다시 넣어지지 않음');
    await c.eval(`(document.querySelector('#allView').click(), 1)`); await sleep(500);
    noErr();
  });
  await check('슬라이드 [숨기기]: 그 한 장만 송출·다음에서 건너뜀 · 내용은 그대로 · 나가던 슬라이드는 그대로 · 흐린 칸 [↺ 다시 보이기]로 되돌림', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '숨기기 점검', slides: [{ text: '하나' }, { text: '둘' }, { text: '셋' }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 2 });   // '셋'이 나가는 중
    await openControl();
    await c.eval(`(S.settings.continuous || document.querySelector('#allView').click(), 1)`); await sleep(700);
    const card = i => `#slides .slide[data-item=${JSON.stringify(it.id)}][data-i="${i}"]`;
    await c.eval(`(document.querySelector(${JSON.stringify(card(1) + ' .shide')}).click(), 1)`); await sleep(900);   // '둘' 숨기기
    let st = await api('GET', '/api/state');
    const got = st.items.find(i => i.id === it.id);
    ok(got.slides.length === 3 && got.slides[1].text === '둘' && got.slides[1].hidden === true, '내용이 지워졌거나 숨김 표시가 없음: ' + JSON.stringify(got.slides));
    ok(st.live.live.itemId === it.id && st.live.live.index === 1 && st.live.slide?.text === '셋', `숨긴 뒤 나가던 '셋'이 그대로가 아님: ${JSON.stringify(st.live.live.index)}`);
    ok(await seen(`!!document.querySelector('#slides .slide.hid[data-item=${JSON.stringify(it.id)}]') && !document.querySelector(${JSON.stringify(card(2))})`), '숨긴 칸이 흐리게 따로 나오지 않음');
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    const nx = await api('POST', '/api/live', { step: 1 });
    ok(nx.live.index === 1 && nx.slide?.text === '셋', '다음이 숨긴 슬라이드를 건너뛰지 않음: ' + JSON.stringify({ live: nx.live, slide: nx.slide }));
    await c.eval(`(document.querySelector('#slides .slide.hid[data-item=${JSON.stringify(it.id)}] .shide').click(), 1)`); await sleep(900);   // ↺ 다시 보이기
    st = await api('GET', '/api/state');
    ok(!st.items.find(i => i.id === it.id).slides[1].hidden && st.live.live.index === 2 && st.live.slide?.text === '셋', `다시 보이기가 안 되거나 나가던 '셋'이 바뀜: ${JSON.stringify(st.live.live.index)}`);
    await c.eval(`(document.querySelector('#allView').click(), 1)`); await sleep(500);
    await api('POST', '/api/live', { reset: true });
    noErr();
  });
  await check('슬라이드 칸 끌어서 순서 옮기기: 저장됨 · 나가던 슬라이드는 그대로 · 다른 자료 칸에는 안 놓임 · 곡 구성 순서를 쓰는 곡은 끌기 없음', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '끌기 점검', slides: [{ text: '하나' }, { text: '둘' }, { text: '셋' }], place: true });
    const other = await api('POST', '/api/items', { type: 'text', title: '끌기 점검 다른', slides: [{ text: '가' }, { text: '나' }], place: true });
    const arr = await api('POST', '/api/items', { type: 'song', title: '끌기 점검 구성', slides: [{ text: 'a', label: '1절' }, { text: 'b', label: '후렴' }], arr: ['1절', '후렴', '후렴'], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 2 });   // '셋'이 나가는 중
    await openControl();
    await c.eval(`(S.settings.continuous || document.querySelector('#allView').click(), 1)`); await sleep(700);
    const card = (id, i) => `#slides .slide[data-item=${JSON.stringify(id)}][data-i="${i}"]`;
    const drag = (a, b, right) => c.eval(`(() => {
      const A = document.querySelector(${JSON.stringify(a)}), B = document.querySelector(${JSON.stringify(b)});
      const dt = new DataTransfer(), r = B.getBoundingClientRect(), x = ${right ? 'r.right - 5' : 'r.left + 5'}, y = r.top + r.height / 2;
      A.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      B.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
      B.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
      A.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      return 1; })()`);
    ok(await seen(`document.querySelector(${JSON.stringify(card(it.id, 0))}).draggable`), '슬라이드 칸을 끌 수 없음');
    await drag(card(it.id, 0), card(it.id, 2), true); await sleep(900);   // '하나'를 '셋' 뒤로
    let st = await api('GET', '/api/state');
    const texts = st.items.find(i => i.id === it.id).slides.map(x => x.text).join();
    ok(texts === '둘,셋,하나', '순서가 저장되지 않음: ' + texts);
    ok(st.live.live.itemId === it.id && st.live.live.index === 1 && st.live.slide?.text === '셋', `옮긴 뒤 나가던 '셋'이 그대로가 아님: ${JSON.stringify(st.live.live)}`);
    ok(await seen(`document.querySelector(${JSON.stringify(card(it.id, 0))}).textContent.includes('둘')`), '화면 칸 순서가 바뀌지 않음');
    await drag(card(it.id, 0), card(other.id, 0), false); await sleep(700);   // 다른 자료 칸에는 안 놓임
    st = await api('GET', '/api/state');
    ok(st.items.find(i => i.id === it.id).slides.map(x => x.text).join() === '둘,셋,하나' && st.items.find(i => i.id === other.id).slides.map(x => x.text).join() === '가,나', '다른 자료 칸에 놓였음');
    ok(await seen(`!document.querySelector(${JSON.stringify(card(arr.id, 0))}).draggable`), '곡 구성 순서를 쓰는 곡도 끌기가 됨');
    await c.eval(`(document.querySelector('#allView').click(), 1)`); await sleep(500);
    await api('POST', '/api/live', { reset: true });
    noErr();
  });
  await check('타이머: 0이 되면 예배당 화면에서 사라짐', async () => {
    await api('POST', '/api/live', { timer: { min: 0.1, label: '시작까지', tv: 'big' } });
    await c.go(BASE + '/output?nohint', 800);
    const before = await until(() => c.eval(`!!document.querySelector('.wc-tm')`), 4000);
    const after = !(await until(() => c.eval(`!document.querySelector('.wc-tm')`), 12000));
    ok(before && !after, `처음 ${before}, 0 뒤 ${after}`);
    await api('POST', '/api/live', { timer: null });
  });
  await check('👤 사람 화면(P): 그림이 나갈 때 유튜브에는 카메라만', async () => {
    const media = await api('GET', '/api/media');
    const img = media.find(m => /\.(png|jpe?g)$/i.test(m.name)) || media[0];
    const it = await api('POST', '/api/items', { type: 'score', title: '그림 점검', slides: [{ bg: img.url, fit: 'contain' }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0, camOnly: false });
    await c.go(BASE + '/overlay', 1500);
    const before = await c.eval(`!!document.querySelector('#screen .wc-layer .wc-bg, #screen .wc-layer video, #screen .wc-layer .wc-part')`);
    await api('POST', '/api/live', { camOnly: true }); await sleep(900);
    const after = await c.eval(`!!document.querySelector('#screen > .wc-layer:last-of-type .wc-bg, #screen > .wc-layer:last-of-type video')`);
    ok(before && !after, `켜기 전 그림 ${before}, 켠 뒤 그림 ${after}`);
    await api('POST', '/api/live', { camOnly: false });
  });
  await check('⭕ 화면 가득 + 사람 원: 방송 그림에 동그란 구멍(카메라 자리), 다른 방식은 그대로', async () => {
    const media = await api('GET', '/api/media');
    const img = media.find(m => /\.(png|jpe?g)$/i.test(m.name)) || media[0];
    const it = await api('POST', '/api/items', { type: 'score', title: '원 점검', slides: [{ bg: img.url, fit: 'contain' }], place: true });
    await api('PUT', '/api/style', { overlay: { imgMode: 'circle', circSize: 999, circPos: 'zz' } });
    let st = await api('GET', '/api/state');
    ok(st.style.overlay.imgMode === 'circle' && st.style.overlay.circSize === 60 && st.style.overlay.circPos !== 'zz', '원 설정 저장·검증: ' + JSON.stringify(st.style.overlay));
    await api('PUT', '/api/style', { overlay: { circSize: 30, circPos: 'br' } });
    await api('POST', '/api/live', { itemId: it.id, index: 0, camOnly: false });
    await c.go(BASE + '/overlay', 1500);
    const r = await c.eval(`(() => { const m = document.querySelector('#screen .wc-circ-img'), ring = document.querySelector('#screen .wc-circ');
      const b = ring && ring.getBoundingClientRect(), W = innerWidth, H = innerHeight;
      return { img: !!(m && m.querySelector('.wc-bg, img, video')), mask: m ? (getComputedStyle(m).maskImage || getComputedStyle(m).webkitMaskImage) : '',
        round: ring ? getComputedStyle(ring).borderRadius : '', w: b ? b.width / H : 0, right: b ? b.right / W : 0, bottom: b ? b.bottom / H : 0, ph: !!document.querySelector('.wc-circ-ph') }; })()`);
    ok(r.img && /radial-gradient/.test(r.mask) && r.round === '50%' && Math.abs(r.w - 0.3) < 0.03 && r.right > 0.9 && r.bottom > 0.9 && !r.ph, '원: ' + JSON.stringify(r));
    await api('PUT', '/api/style', { overlay: { imgMode: 'full' } }); await sleep(900);
    const back = await c.eval(`!document.querySelector('#screen .wc-circ') && !!document.querySelector('#screen .wc-layer .wc-bg, #screen .wc-layer img')`);
    ok(back, '화면 가득으로 돌아오지 않음'); noErr();
  });
  await check('화면 칸이 없을 때 1초 타이머(WC.tick)가 오류를 내지 않음 (운영 화면이 열리는 순간 가끔 나던 오류)', async () => {
    await openControl();
    const r = await c.eval(`(() => { try { WC.tick(null, { live: {} }, 'main'); return 'ok'; } catch (e) { return String(e); } })()`);
    ok(r === 'ok', r);
  });
  await check("⭕ PPT(글자로 가져온 것)도 '사람 원'이면 방송에 PPT 화면 + 동그란 카메라 자리 (자막 글자로 나가지 않음)", async () => {
    const it = await api('POST', '/api/items', { type: 'ppt', title: 'PPT 원 점검', place: true, slides: [{ text: '슬라이드 제목', ppt: true, ptH: 540, elements: [{ id: 'e1', type: 'text', x: 5, y: 5, w: 90, h: 20, text: '슬라이드 제목', size: 40, color: '#ffffff' }] }] });
    await api('PUT', '/api/style', { overlay: { imgMode: 'circle' } });
    await api('POST', '/api/live', { itemId: it.id, index: 0, camOnly: false });
    await c.go(BASE + '/overlay', 1500);
    const r = await c.eval(`({ circ: !!document.querySelector('#screen .wc-circ'), bar: !!document.querySelector('#screen .wc-ov-bar, #screen .wc-bar') })`);
    await api('PUT', '/api/style', { overlay: { imgMode: 'full' } });
    await api('POST', '/api/live', { reset: true });
    ok(r.circ, 'PPT가 사람 원으로 나가지 않음: ' + JSON.stringify(r));
    noErr();
  });
  await check('🖼 TV 그림 끄기(I): 예배당 화면에서 그림만 빠짐', async () => {
    const media = await api('GET', '/api/media');
    const it = await api('POST', '/api/items', { type: 'score', title: 'TV 그림 점검', slides: [{ bg: media[0].url, fit: 'contain' }, { text: '글자', img: media[1].url }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0, tvNoImg: false });
    await c.go(BASE + '/output?nohint', 1500);
    const pic = () => c.eval(`!!document.querySelector('#screen > .wc-layer:last-of-type .wc-bg, #screen > .wc-layer:last-of-type .wc-img')`);
    const a = await until(pic, 5000);
    await api('POST', '/api/live', { tvNoImg: true });
    const b = !(await until(async () => !(await pic()), 5000));
    await api('POST', '/api/live', { index: 1 });
    await until(() => c.eval(`document.querySelector('#screen > .wc-layer:last-of-type .wc-text-main')?.innerText === '글자'`), 5000);
    const c2 = await c.eval(`({ img: !!document.querySelector('#screen > .wc-layer:last-of-type .wc-img'), text: document.querySelector('#screen > .wc-layer:last-of-type .wc-text-main')?.innerText })`);
    ok(a && !b && !c2.img && c2.text === '글자', JSON.stringify({ a, b, c2 }));
    await api('POST', '/api/live', { tvNoImg: false });
  });
  await check('예배 시간: 정하면 \'예배 시작까지\' 타이머가 바로 시작', async () => {
    const s = await api('POST', '/api/services', { name: '시간 점검 예배', template: 'wednesday' });
    ok(s.time === '19:30', '수요 예배 템플릿 기본 시각이 아님: ' + s.time);
    await openControl();
    await c.eval(`(() => { const i = document.querySelector('#tmSvcTime'); i.value = '23:59'; i.dispatchEvent(new Event('change')); return 1; })()`);
    let t = null; for (let i = 0; i < 20 && !t; i++) { await sleep(200); t = await c.eval(`snap.live.timer`); }   // 컴퓨터가 바쁠 때도 기다림
    ok(t && t.clock && t.label === '예배 시작까지' && t.end > Date.now(), JSON.stringify(t));
    const st = await api('GET', '/api/state');
    ok(st.services.find(x => x.id === st.currentServiceId)?.time === '23:59', '예배 순서에 시각이 저장 안 됨');
    await api('POST', '/api/live', { timer: null }); noErr();
  });
  await check('타이머: 시각만 정하고 [시작]을 눌러도 그 시각까지 (5분이 되지 않음)', async () => {
    await openControl();
    await c.eval(`(() => { const u = document.querySelector('#tmUntil'); u.value = '23:58'; u.dispatchEvent(new Event('input')); document.querySelector('#tmGo').click(); return 1; })()`); await sleep(800);
    const t = await c.eval(`snap.live.timer`);
    ok(t && t.clock, '시각 타이머가 아님: ' + JSON.stringify(t));
    await c.eval(`(() => { const m = document.querySelector('#tmMin'); m.value = '3'; m.dispatchEvent(new Event('input')); document.querySelector('#tmGo').click(); return 1; })()`); await sleep(800);
    const t2 = await c.eval(`snap.live.timer`);
    ok(t2 && !t2.clock && Math.abs(t2.end - Date.now() - 180000) < 5000, '3분 타이머가 아님: ' + JSON.stringify(t2));
    ok(await seen(`(() => { const b = document.querySelector('#tmUntilGo').getBoundingClientRect(), p = document.querySelector('#tools').getBoundingClientRect(); return b.right <= p.right + 1; })()`), '[까지 시작] 단추가 칸 밖으로 잘림');
    await api('POST', '/api/live', { timer: null }); noErr();
  });
  await check('타이머: 배경 위에 타이머만(로고처럼) + 유튜브에도, 0이 되면 슬라이드로', async () => {
    const media = await api('GET', '/api/media');
    await api('POST', '/api/live', { itemId: song.id, index: 0 });
    await api('POST', '/api/live', { mediaBg: media.find(m => /mp4$/i.test(m.name)).url });
    await api('POST', '/api/live', { timer: { min: 0.25, label: '예배 시작까지', tv: 'over', obs: true } });
    await c.go(BASE + '/output?nohint', 800);
    const tvq = () => c.eval(`({ tm: !!document.querySelector('.wc-tm-over'), text: document.querySelector('#screen > .wc-layer:last-of-type .wc-text-main')?.innerText || '', bg: !!document.querySelector('.wc-mlayer video') })`);
    await until(async () => { const x = await tvq(); return x.tm && !x.text && x.bg; }, 5000);
    const tv = await tvq();
    ok(tv.tm && !tv.text && tv.bg, '예배당: ' + JSON.stringify(tv));
    await c.go(BASE + '/overlay', 800);
    const obq = () => c.eval(`({ tm: !!document.querySelector('.wc-tm-over'), bar: !!document.querySelector('.wc-ov') })`);
    await until(async () => { const x = await obq(); return x.tm && !x.bar; }, 5000);
    const ob = await obq();
    ok(ob.tm && !ob.bar, '유튜브: ' + JSON.stringify(ob));
    await c.go(BASE + '/output?nohint', 800);
    let back = false;
    for (let i = 0; i < 40 && !back; i++) { await sleep(500); back = await c.eval(`!document.querySelector('.wc-tm-over') && (document.querySelector('#screen > .wc-layer:last-of-type .wc-text-main')?.innerText || '').includes('첫 줄')`); }
    ok(back, '0이 된 뒤 슬라이드로 안 돌아옴');
    await api('POST', '/api/live', { timer: null, reset: true }); noErr();
  });
  await check('타이머 [⏸ 멈춤]·[▶ 계속]: 남은 시간이 멈췄다가 그 시간부터 다시 · [숨기기]: 예배당·유튜브에서만 빠지고 프롬프터에는 (숨김) · [보이기]로 돌아옴', async () => {
    await api('POST', '/api/live', { itemId: song.id, index: 0 });
    await api('POST', '/api/live', { timer: { min: 10, label: '설교', tv: 'big', obs: true } });
    await openControl();
    await c.eval(`(document.querySelector('#tmPause').click(), 1)`); await sleep(700);
    const p1 = await c.eval(`({ paused: snap.live.timer.paused, btn: document.querySelector('#tmPause').textContent })`);
    ok(p1.paused > 590000 && p1.paused <= 600000 && /계속/.test(p1.btn), '멈춤이 안 됨: ' + JSON.stringify(p1));
    await sleep(1600);
    ok((await c.eval(`snap.live.timer.paused`)) === p1.paused, '멈췄는데 시간이 흐름');
    await c.go(BASE + '/output?nohint', 1200);
    const v1 = await c.eval(`document.querySelector('.wc-tm-v')?.textContent`);
    await sleep(1500);
    ok(v1 && v1 === await c.eval(`document.querySelector('.wc-tm-v')?.textContent`), '예배당 화면 숫자가 멈추지 않음: ' + v1);
    await openControl();
    await c.eval(`(document.querySelector('#tmPause').click(), 1)`);
    await until(() => c.eval(`snap.live.timer && snap.live.timer.paused == null`), 5000);
    const t2 = await c.eval(`snap.live.timer`);
    ok(t2.paused == null && Math.abs(t2.end - Date.now() - p1.paused) < 4000, '계속하니 남은 시간부터 다시가 아님: ' + JSON.stringify(t2));
    // 숨기기
    await c.eval(`(document.querySelector('#tmHide').click(), 1)`); await sleep(700);
    ok(await seen(`snap.live.timer.hidden === true && /보이기/.test(document.querySelector('#tmHide').textContent)`), '숨기기가 안 됨');
    await c.go(BASE + '/output?nohint', 1200);
    ok(!(await c.eval(`!!document.querySelector('.wc-tm')`)), '숨겼는데 예배당 화면에 타이머가 보임');
    await c.go(BASE + '/overlay', 1200);
    ok(!(await c.eval(`!!document.querySelector('.wc-tm')`)), '숨겼는데 유튜브에 타이머가 보임');
    await c.go(BASE + '/stage', 1200);
    ok(/숨김/.test(await c.eval(`document.querySelector('.wc-tm-l')?.textContent || ''`)), '프롬프터에 숨김 표시가 없음');
    await api('POST', '/api/live', { timerHide: false });
    await c.go(BASE + '/output?nohint', 1200);
    ok(await seen(`!!document.querySelector('.wc-tm-big')`), '보이기로 돌아오지 않음');
    await api('POST', '/api/live', { timer: null, reset: true }); noErr();
  });
  await check('▶ 유튜브 영상: 운영 화면에서 멈춘 채로 띄우고(크기·자리 맞춘 뒤 ▶ 재생) 예배당·프롬프터에 나오고 끄기', async () => {
    await openControl();
    await c.eval(`(document.querySelector('#ytBox').open = true, document.querySelector('#ytUrl').value = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', document.querySelector('#ytOpen').click(), 1)`);
    await sleep(1000);
    let st = await api('GET', '/api/state');
    // 멈춘 채로 띄움 (사용자 의견: 크기·자리를 맞춘 뒤 재생) → ▶ 재생을 눌러야 나옴
    ok(st.live.live.yt?.id === 'aqz-KE-bpKQ' && !st.live.live.yt.playing, '멈춘 채로 안 띄워짐: ' + JSON.stringify(st.live.live.yt));
    ok(await seen(`!document.querySelector('#ytCtl').classList.contains('hidden') && !!document.querySelector('#pvMain > .wc-yt')`), '조작판·미리보기가 안 보임');
    ok((await c.eval(`document.querySelector('#ytPlay').textContent`)).includes('재생'), '멈춘 채인데 ▶ 재생 단추가 아님');
    await c.eval(`(document.querySelector('#ytPlace').value = 'tr', document.querySelector('#ytPlace').dispatchEvent(new Event('change')), 1)`); await sleep(500);
    st = await api('GET', '/api/state'); ok(st.live.live.yt.place === 'tr' && !st.live.live.yt.playing, '멈춘 채로 크기·자리를 못 바꿈: ' + JSON.stringify(st.live.live.yt));
    await api('POST', '/api/live', { yt: { place: 'full' } });
    await c.eval(`(document.querySelector('#ytPlay').click(), 1)`); await sleep(600);
    st = await api('GET', '/api/state'); ok(st.live.live.yt.playing, '▶ 재생 안 됨');
    await c.eval(`(document.querySelector('#ytPlay').click(), 1)`); await sleep(600);
    st = await api('GET', '/api/state'); ok(!st.live.live.yt.playing, '⏸ 일시정지 안 됨');
    await c.eval(`(document.querySelector('#ytStage').click(), 1)`); await sleep(400);   // 프롬프터에서 빼기
    st = await api('GET', '/api/state'); ok(st.live.live.yt.stage === false, '프롬프터 끄기 안 됨');
    await c.go(BASE + '/output?nohint', 1500);
    ok(await seen(`!!document.querySelector('#screen > .wc-yt .wc-yt-in')`), '예배당 화면에 영상 자리가 없음');
    await c.go(BASE + '/stage', 1200);
    ok(!(await c.eval(`!!document.querySelector('#screen > .wc-yt')`)), '프롬프터에서 뺐는데 나옴');
    await api('POST', '/api/live', { yt: { stage: true } }); await sleep(600);
    ok(await seen(`!!document.querySelector('#screen > .wc-yt')`), '프롬프터에 다시 안 나옴');
    await openControl();
    await c.eval(`(document.querySelector('#ytStop').click(), 1)`); await sleep(600);
    st = await api('GET', '/api/state'); ok(st.live.live.yt === null, '⏹ 끄기 안 됨');
    ok(await seen(`document.querySelector('#ytCtl').classList.contains('hidden')`), '끈 뒤에도 조작판이 보임');
  });
  await check('곡 구성(송폼): 같은 묶음을 두 번(1절 1절 후렴 1절)·묶음 여러 칸 펼쳐짐 · 두 번째 1절이 나가는 중에 고쳐도 그 자리 그대로 · 곡 구성 단추도 두 번', async () => {
    const it = await api('POST', '/api/items', { type: 'song', title: '송폼 점검', arr: ['1절', '1절', '후렴', '1절'],
      slides: [{ text: '일절 첫 장', label: '1절' }, { text: '일절 둘째 장' }, { text: '후렴 첫 장', label: '후렴' }] });
    try {
      const S1 = (await api('GET', '/api/state')).items.find(x => x.id === it.id);
      await openControl();
      await c.eval(`(selId = '${it.id}', renderSlides(), 1)`);
      const cards = JSON.parse(await c.eval(`JSON.stringify([...document.querySelectorAll('#slides .slide[data-item="${it.id}"]:not(.hid)')].map(d => d.dataset.i))`));
      ok(cards.length === 7, '같은 묶음이 두 번 펼쳐지지 않음 (7칸이어야): ' + cards.length);
      const nav = JSON.parse(await c.eval(`JSON.stringify([...document.querySelectorAll('#secNav .secbtn')].map(b => b.textContent))`));
      ok(nav.join() === '1절,1절,후렴,1절', '곡 구성 단추가 부를 순서대로가 아님: ' + nav.join());
      // 두 번째 1절의 둘째 장(4번째 칸, index 3)을 띄운 채 후렴 글자를 고침 → 그대로 index 3
      await api('POST', '/api/live', { itemId: it.id, index: 3 });
      const sl = S1.slides.map(x => ({ ...x })); sl[2].text = '후렴 첫 장 (고침)';
      await api('PUT', '/api/items/' + it.id, { slides: sl });
      const L = (await api('GET', '/api/state')).live.live;
      ok(L.index === 3, '두 번째 1절에서 고쳤더니 다른 자리로 감: index ' + L.index);
    } finally { await api('POST', '/api/live', { itemId: null }).catch(() => {}); await api('DELETE', '/api/items/' + it.id); }
    noErr();
  });
  await check('⤡ 그림 크기·자리: 그림 장 칸의 [⤡ 크기] → 모서리를 끌면 비율 그대로 줄어듦 · 저장하면 예배당 화면·방송(그림 그대로)에 같은 크기 · 원래대로 · 글자만 있는 장에는 단추 없음', async () => {
    const media = await api('GET', '/api/media');
    const pic = media.find(m => /\.(png|jpe?g|webp)$/i.test(m.name)) || media[0];
    const it = await api('POST', '/api/items', { type: 'score', title: '크기 점검', slides: [{ bg: pic.url, fit: 'contain' }, { text: '글자만' }], place: true });
    try {
      await openControl();
      await c.eval(`(selId = '${it.id}', renderSlides(), 1)`);
      const cards = JSON.parse(await c.eval(`JSON.stringify([...document.querySelectorAll('#slides .slide[data-item="${it.id}"]')].map(d => !!d.querySelector('.srz')))`));
      ok(cards[0] === true && cards[1] === false, '그림 장에만 [⤡ 크기] 단추가 있어야 함: ' + JSON.stringify(cards));
      await c.eval(`(document.querySelector('#slides .slide[data-item="${it.id}"] .srz').click(), 1)`);
      ok(await seen(`!!document.querySelector('#dlg .rz-box i[data-h=se]')`), '크기 조절 창이 안 열림');
      // 오른쪽 아래 모서리를 왼쪽 위로 끌기 (비율 그대로 줄어듦)
      const r = JSON.parse(await c.eval(`(() => { const h = document.querySelector('#dlg .rz-box i[data-h=se]').getBoundingClientRect(), st = document.querySelector('#dlg .rz-stage').getBoundingClientRect();
        const x = h.left + 7, y = h.top + 7, P = (t, cx, cy, el) => (el || window).dispatchEvent(new PointerEvent(t, { clientX: cx, clientY: cy, bubbles: true, pointerId: 1 }));
        P('pointerdown', x, y, document.querySelector('#dlg .rz-box i[data-h=se]')); P('pointermove', x - st.width * 0.4, y - st.height * 0.1); P('pointerup', x - st.width * 0.4, y - st.height * 0.1);
        const b = document.querySelector('#dlg .rz-box'); return JSON.stringify({ w: parseFloat(b.style.width), h: parseFloat(b.style.height), info: document.querySelector('#rzInfo').textContent }); })()`));
      ok(Math.abs(r.w - 60) < 2 && Math.abs(r.h - 60) < 2, '모서리를 끌어도 비율 그대로 줄지 않음: ' + JSON.stringify(r));
      await c.eval(`(document.querySelector('#rzSave').click(), 1)`);
      await until(async () => !!(await api('GET', '/api/state')).items.find(x => x.id === it.id)?.slides[0].box, 5000);
      const b = (await api('GET', '/api/state')).items.find(x => x.id === it.id).slides[0].box;
      ok(b && Math.abs(b.w - 60) < 2 && Math.abs(b.h - 60) < 2 && b.x === 0 && b.y === 0, '크기가 저장되지 않음: ' + JSON.stringify(b));
      ok(!(await api('GET', '/api/state')).items.find(x => x.id === it.id).slides[1].box, '다른 장까지 바뀜');
      // 예배당 화면·방송(그림 그대로)에 같은 크기
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      const sz = page => c.eval(`(() => { const e = [...document.querySelectorAll('#screen .wc-bg')].pop(); return e ? Math.round(e.getBoundingClientRect().width / document.querySelector('#screen').getBoundingClientRect().width * 100) : -1; })()`);
      await c.go(BASE + '/output?nohint', 800);
      await until(async () => Math.abs(await sz() - 60) < 3, 5000);
      ok(Math.abs(await sz() - 60) < 3, '예배당 화면 그림 크기가 다름: ' + await sz() + '%');
      await c.go(BASE + '/overlay', 800);
      await until(async () => Math.abs(await sz() - 60) < 3, 5000);
      ok(Math.abs(await sz() - 60) < 3, '방송(그림 그대로) 그림 크기가 다름: ' + await sz() + '%');
      // 원래대로 → 저장하면 크기 정보가 빠짐
      await openControl();
      await c.eval(`(selId = '${it.id}', renderSlides(), 1)`);
      await c.eval(`(document.querySelector('#slides .slide[data-item="${it.id}"] .srz').click(), 1)`);
      await until(() => c.eval(`!!document.querySelector('#rzReset')`), 5000);
      await c.eval(`(document.querySelector('#rzReset').click(), document.querySelector('#rzSave').click(), 1)`);
      await until(async () => !(await api('GET', '/api/state')).items.find(x => x.id === it.id)?.slides[0].box, 5000);
      ok(!(await api('GET', '/api/state')).items.find(x => x.id === it.id).slides[0].box, '원래대로가 안 됨');
    } finally { await api('POST', '/api/live', { reset: true }).catch(() => {}); await api('DELETE', '/api/items/' + it.id); }
    noErr();
  });
  await check('✋ 글상자: 글자 장 칸의 [✋ 글상자] → 상자를 끌면 그 슬라이드 글자만 옮겨짐 (예배당·방송도 예배당처럼 · 방송 자막 바는 그대로) · 모서리로 크기 · 모든 장에 같게 · 원래대로 · 두루마리에도 · 그림 장에는 단추 없음', async () => {
    const media = await api('GET', '/api/media');
    const pic = media.find(m => /\.(png|jpe?g|webp)$/i.test(m.name)) || media[0];
    const it = await api('POST', '/api/items', { type: 'song', title: '글상자 점검', slides: [{ text: '옮길 글자' }, { text: '그대로' }, { bg: pic.url }], place: true });
    const bib = await api('POST', '/api/items', { type: 'bible', title: '글상자 두루마리', scroll: 'on', slides: [{ text: '두루마리 글', ref: '점검 1:1', tbox: { x: 10, y: 10, w: 50, h: 60 } }, { text: '잘못된 값', tbox: { x: '1;color:red', y: 0, w: 5, h: 5 } }], place: true });
    const get = async id => (await api('GET', '/api/state')).items.find(x => x.id === id).slides;
    const open = async (id, i) => { await openControl(); await c.eval(`(selId = '${id}', renderSlides(), document.querySelector('#slides .slide[data-item="${id}"][data-i="${i}"] .stb').click(), 1)`); ok(await seen(`!!document.querySelector('#dlg .rz-box')`), '글상자 창이 안 열림'); await sleep(400); };
    const drag = (sel, fx, fy) => c.eval(`(() => { const h = document.querySelector('#dlg ${sel}').getBoundingClientRect(), st = document.querySelector('#dlg .rz-stage').getBoundingClientRect(), x = h.left + h.width / 2, y = h.top + h.height / 2;
      const P = (t, cx, cy, el) => (el || window).dispatchEvent(new PointerEvent(t, { clientX: cx, clientY: cy, bubbles: true, pointerId: 1 }));
      P('pointerdown', x, y, document.querySelector('#dlg ${sel}')); P('pointermove', x + st.width * ${fx}, y + st.height * ${fy}); P('pointerup', 0, 0); return 1; })()`);
    const at = () => c.eval(`(() => { const sc = document.querySelector('#screen').getBoundingClientRect(), L = [...document.querySelectorAll('#screen > .wc-layer')].pop(), t = L.querySelector('.wc-text-main'), r = document.createRange(); r.selectNodeContents(t); const b = r.getBoundingClientRect();
      return JSON.stringify({ x: (b.left + b.width / 2 - sc.left) / sc.width * 100, y: (b.top + b.height / 2 - sc.top) / sc.height * 100 }); })()`).then(JSON.parse);
    const see = async (path, i, id = it.id) => { await api('POST', '/api/live', { itemId: id, index: i }); await c.go(BASE + path, 1500); return at(); };
    try {
      await openControl();
      await c.eval(`(selId = '${it.id}', renderSlides(), 1)`);
      const has = JSON.parse(await c.eval(`JSON.stringify([...document.querySelectorAll('#slides .slide[data-item="${it.id}"]')].map(d => !!d.querySelector('.stb')))`));
      ok(has.join() === 'true,true,false', '[✋ 글상자] 단추는 글자 장에만: ' + has);
      const before = await see('/output?nohint', 0);
      // 열고 그냥 저장 → 아무것도 안 바뀜
      await open(it.id, 0); await c.eval(`(document.querySelector('#tbSave').click(), 1)`); await sleep(600);
      ok(!(await get(it.id))[0].tbox, '끌지 않았는데 글상자가 저장됨');
      await open(it.id, 0); await drag('.rz-box', -0.2, -0.25); await c.eval(`(document.querySelector('#tbSave').click(), 1)`);
      await until(async () => !!(await get(it.id))[0].tbox, 5000);
      let sl = await get(it.id);
      ok(sl[0].tbox && !sl[1].tbox, '그 장에만 저장돼야 함: ' + JSON.stringify(sl));
      const after = await see('/output?nohint', 0);
      ok(Math.abs(after.x - before.x + 20) < 2 && Math.abs(after.y - before.y + 25) < 3, '예배당 글자가 끈 만큼 옮겨지지 않음: ' + JSON.stringify({ before, after }));
      const other = await see('/output?nohint', 1);
      ok(Math.abs(other.x - 50) < 2, '다른 장이 옮겨짐: ' + JSON.stringify(other));
      await api('POST', '/api/live', { itemId: it.id, index: 0, obsMain: false });
      await c.go(BASE + '/overlay', 1500);
      ok(await c.eval(`(() => { const L = [...document.querySelectorAll('#screen > .wc-layer')].pop(); return !!L.querySelector('.wc-ov') && !L.querySelector('.wc-textwrap'); })()`), '방송 자막 바가 바뀜');
      await api('POST', '/api/live', { obsMain: true }); await sleep(900);
      const ob = await at();
      ok(Math.abs(ob.x - after.x) < 2 && Math.abs(ob.y - after.y) < 2, '방송도 예배당처럼인데 자리가 다름: ' + JSON.stringify({ ob, after }));
      await api('POST', '/api/live', { obsMain: false });
      // 모서리 → 크기 · 모든 장에 같게 (그림 장은 그대로)
      const w0 = (await get(it.id))[0].tbox.w;
      await open(it.id, 0); await drag('.rz-box i[data-h=se]', 0.15, 0.1); await c.eval(`(document.querySelector('#tbAll').click(), 1)`);
      await until(async () => !!(await get(it.id))[1].tbox, 5000);
      sl = await get(it.id);
      ok(sl[0].tbox.w > w0 + 10 && JSON.stringify(sl[0].tbox) === JSON.stringify(sl[1].tbox) && !sl[2].tbox, '크기·모든 장에 같게가 안 맞음: ' + JSON.stringify(sl));
      // 원래대로
      await open(it.id, 0); await c.eval(`(document.querySelector('#tbReset').click(), document.querySelector('#tbSave').click(), 1)`);
      await until(async () => !(await get(it.id))[0].tbox, 5000);
      sl = await get(it.id);
      ok(!sl[0].tbox && sl[1].tbox, '원래대로는 그 장만: ' + JSON.stringify(sl));
      // 두루마리 · 잘못된 값은 버림
      const bs = await get(bib.id);
      ok(bs[0].tbox?.w === 50 && !('tbox' in bs[1]), '값 정리가 안 됨: ' + JSON.stringify(bs));
      await see('/output?nohint', 0, bib.id);
      const wr = JSON.parse(await c.eval(`(() => { const sc = document.querySelector('#screen').getBoundingClientRect(), w = [...document.querySelectorAll('#screen .wc-scrollwrap')].pop().getBoundingClientRect(); return JSON.stringify([(w.left - sc.left) / sc.width * 100, w.width / sc.width * 100]); })()`));
      ok(Math.abs(wr[0] - 10) < 1 && Math.abs(wr[1] - 50) < 1, '두루마리가 상자를 따르지 않음: ' + wr);
    } finally { await api('POST', '/api/live', { reset: true }).catch(() => {}); await api('DELETE', '/api/items/' + it.id); await api('DELETE', '/api/items/' + bib.id); }
    noErr();
  });
  await check('⭕ 사람 원 장면: 가짜 OBS 에 장면을 만들어 카메라를 /overlay 의 원 자리에 맞춤 · 평소 장면 그대로 · 자막이 맨 위·소리 포함 · 다시 눌러도 겹치지 않음 · 남의 장면은 보호 · 원 자리를 바꾸면 따라감(📌 고정 중에는 풀 때) · 권한 없이도 장면 전환, 다른 장면은 그대로 (사용자 의견)', async () => {
    const { WebSocketServer } = require('ws');
    const calls = [];
    let seq = 100, cur = '예배', camSize = [1920, 1080];
    const kinds = { '비디오 캡처': 'av_capture_input_v2', '자막': 'browser_source', '마이크': 'coreaudio_input_capture' };
    const item = n => ({ sceneItemId: ++seq, sourceName: n, inputKind: kinds[n], sceneItemEnabled: true, t: {} });
    const scenes = { '예배': ['비디오 캡처', '자막', '마이크'].map(item), '설교': [] };
    const fake = new WebSocketServer({ port: 0 });
    fake.on('connection', ws => {
      ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1 } }));
      ws.on('message', raw => {
        const m = JSON.parse(raw);
        if (m.op === 1) return ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
        if (m.op !== 6) return;
        const { requestType: t, requestId, requestData: d } = m.d;
        const L = scenes[d.sceneName], it = L?.find(x => x.sceneItemId === d.sceneItemId);
        let data = {};
        if (t === 'GetSceneList') data = { currentProgramSceneName: cur, scenes: Object.keys(scenes).map(sceneName => ({ sceneName })) };
        if (t === 'GetCurrentProgramScene') data = { currentProgramSceneName: cur };
        if (t === 'SetCurrentProgramScene') { cur = d.sceneName; calls.push('go ' + cur); }
        if (t === 'GetSceneItemList') data = { sceneItems: L.map(({ t, ...x }) => x) };
        if (t === 'CreateScene') scenes[d.sceneName] = [];
        if (t === 'CreateSceneItem') { const x = item(d.sourceName); L.push(x); data = { sceneItemId: x.sceneItemId }; }
        if (t === 'RemoveSceneItem') L.splice(L.indexOf(it), 1);
        if (t === 'SetSceneItemIndex') { L.splice(L.indexOf(it), 1); L.splice(d.sceneItemIndex, 0, it); }
        if (t === 'SetSceneItemTransform') Object.assign(it.t, d.sceneItemTransform);
        if (t === 'CreateInput') calls.push('input');
        if (t === 'GetSceneItemTransform') { const s = it.sourceName === '비디오 캡처' ? camSize : [1920, 1080]; data = { sceneItemTransform: { ...it.t, sourceWidth: s[0], sourceHeight: s[1] } }; }
        if (t === 'GetVideoSettings') data = { baseWidth: 1280, baseHeight: 720 };
        if (t === 'GetInputList') data = { inputs: [{ inputName: '자막' }] };
        if (t === 'GetInputSettings') data = { inputSettings: { url: BASE + '/overlay' } };
        if (t === 'GetSourceScreenshot') data = { imageData: 'data:image/jpeg;base64,/9j/' };
        ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: true, code: 100 }, responseData: data } }));
      });
    });
    await new Promise(res => fake.on('listening', res));
    const style0 = (await api('GET', '/api/state')).style;
    const circle = (o = {}) => api('PUT', '/api/style', { main: style0.main, overlay: { ...style0.overlay, imgMode: 'circle', circSize: 30, circPos: 'br', ...o } });
    const it = await api('POST', '/api/items', { type: 'song', title: '원시험', slides: [{ text: '', bg: '/media/oc_pic.png' }, { text: '글자 장' }] });
    fs.writeFileSync(path.join(DATA, 'media', 'oc_pic.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEKQAAAABJRU5ErkJggg==', 'base64'));
    const ov = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-oc-')));
    try {
      await api('PUT', '/api/obsws', { on: true, port: fake.address().port, pw: '' });
      await until(async () => (await api('GET', '/api/obsws')).connected, 6000);
      await circle();
      const info = await api('GET', '/api/obscircle');
      ok(info.base === '예배' && info.cameras.map(x => x.name).join() === '비디오 캡처' && info.cameras[0].likely, '카메라 목록: ' + JSON.stringify(info));
      const before = JSON.stringify(scenes['예배']);
      scenes['라온 사람 원'] = [];   // 사용자가 손으로 만든 같은 이름 장면
      const mine = await api('POST', '/api/obscircle', { camera: '비디오 캡처' }, { allowFail: true });
      ok(mine.status === 400 && /이미 있습니다/.test(mine.error) && !scenes['라온 사람 원'].length, '남의 장면을 건드림: ' + JSON.stringify(mine));
      delete scenes['라온 사람 원'];
      // 처음 누를 때 카메라가 꺼져 있으면: 장면을 만들지 않고, 켠 뒤 다시 누르면 됨
      camSize = [0, 0];
      const first = await api('POST', '/api/obscircle', { camera: '비디오 캡처' }, { allowFail: true });
      ok(first.status === 400 && /안 들어오고/.test(first.error) && !scenes['라온 사람 원'], '꺼진 카메라로 장면이 남음: ' + JSON.stringify(first));
      camSize = [1920, 1080];
      const gone = await api('POST', '/api/obscircle', { base: '없는 장면' }, { allowFail: true });
      ok(gone.status === 400 && /없습니다/.test(gone.error), '없는 평소 장면: ' + JSON.stringify(gone));
      const r = await api('POST', '/api/obscircle', { camera: '비디오 캡처' });
      const made = () => scenes['라온 사람 원'];
      const cam = () => made().find(x => x.sourceName === '비디오 캡처').t;
      ok(r.scene === '라온 사람 원' && made().map(x => x.sourceName).join() === '비디오 캡처,마이크,자막', '장면 구성: ' + made().map(x => x.sourceName));
      ok(JSON.stringify(scenes['예배']) === before, '평소 장면이 바뀜');
      const top = made().at(-1).t;
      ok(top.boundsWidth === 1280 && top.boundsHeight === 720 && top.positionX === 0, '자막이 꽉 차지 않음: ' + JSON.stringify(top));
      ok(cam().cropLeft === 420 && cam().cropRight === 420 && cam().cropTop === 0, '정사각형으로 안 자름: ' + JSON.stringify(cam()));
      // 실제 /overlay 의 원 자리와 같은가
      await ov.viewport(1920, 1080); await api('POST', '/api/live', { itemId: it.id, index: 0 });
      await ov.go(BASE + '/overlay?nohint', 1200);
      const same = async () => {
        ok(await seenOn(ov, `!!document.querySelector('.wc-circ')`), '원이 안 보임');
        const c = await ov.eval(`(() => { const s = document.querySelector('#screen').getBoundingClientRect(), r = document.querySelector('.wc-circ').getBoundingClientRect(); return [(r.x + r.width / 2 - s.x) / s.width, (r.y + r.height / 2 - s.y) / s.height, r.width / s.height]; })()`);
        const g = cam();
        ok(Math.abs(g.positionX / 1280 - c[0]) < .005 && Math.abs(g.positionY / 720 - c[1]) < .008 && Math.abs(g.boundsWidth / 720 - c[2]) < .01, '원 자리와 카메라 자리가 다름: ' + c + ' / ' + [g.positionX / 1280, g.positionY / 720, g.boundsWidth / 720]);
      };
      await same();
      const n = made().length;
      await api('POST', '/api/obscircle', { camera: '비디오 캡처', zoom: 2, dx: 1 });
      ok(made().length === n && cam().cropLeft === 1380 && cam().cropRight === 0 && cam().cropTop === 270, '다시 누름: ' + JSON.stringify(cam()));
      const st = await api('GET', '/api/state');
      ok(st.settings.obsScenes.circle === '라온 사람 원' && st.settings.obsScenes.base === '예배', JSON.stringify(st.settings.obsScenes));
      kinds['로고'] = 'image_source'; made().push(item('로고'));   // 사용자가 더 넣은 것
      await circle({ circPos: 'tl', circSize: 40 });
      ok(await until(() => cam().positionX < 640 && cam().positionY < 360, 5000), '원 자리를 바꿔도 카메라가 안 따라옴');
      await sleep(600); await same();
      ok(made().map(x => x.sourceName).includes('로고') && made()[0].sourceName === '비디오 캡처' && made().at(-1).sourceName === '자막', '사용자가 넣은 것이 지워지거나 순서가 틀림: ' + made().map(x => x.sourceName));
      await api('POST', '/api/live', { hold: true });
      await circle({ circPos: 'br' }); await sleep(1200);
      ok(cam().positionX < 640, '📌 고정 중에 카메라가 옮겨짐');
      ok((await api('POST', '/api/obscircle', {}, { allowFail: true })).status === 400, '📌 고정 중에 원 맞추기가 됨');
      await api('POST', '/api/live', { hold: false });
      ok(await until(() => cam().positionX > 640, 5000), '풀어도 카메라가 안 옮겨짐');
      cam().positionY = 12345;   // OBS 에서 손으로 옮긴 자리
      await api('POST', '/api/live', { hold: true }); await api('POST', '/api/live', { hold: false }); await sleep(1200);
      ok(cam().positionY === 12345, '원을 안 바꿨는데 손으로 옮긴 카메라를 덮어씀');
      // 장면 전환 권한이 없을 때: 자막 화면이 바라는 장면을 서버가 바꿈
      const want = async w => { await ov.eval(`(() => { const s = new WebSocket('ws://' + location.host + '/ws'); s.onopen = () => { s.send(JSON.stringify({ type: 'obsWant', want: '${w}' })); setTimeout(() => s.close(), 200); }; return 1; })()`); await sleep(700); };
      await want('circle'); ok(cur === '라온 사람 원', '원 장면으로 안 바뀜: ' + cur);
      await want('base'); ok(cur === '예배', '평소 장면으로 안 돌아옴: ' + cur);
      cur = '설교'; await want('circle'); ok(cur === '설교', '다른 장면에서 바꿈: ' + cur);
      // OBS 안의 자막 화면(window.obsstudio, 권한 낮음)이 실제로 바라는 장면을 보냄
      cur = '예배';
      await ov.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.obsstudio = { getControlLevel: f => f(1) };' });
      await ov.go(BASE + '/overlay?nohint', 1200);
      ok(await until(() => cur === '라온 사람 원', 5000), '그림 장에서 원 장면으로 안 감: ' + cur);
      await api('POST', '/api/live', { index: 1 });
      ok(await until(() => cur === '예배', 5000), '글자 장에서 평소 장면으로 안 옴: ' + cur);
      camSize = [0, 0];
      const off = await api('POST', '/api/obscircle', {}, { allowFail: true });
      ok(off.status === 400 && /안 들어오고/.test(off.error), '카메라 꺼짐 안내: ' + JSON.stringify(off));
      camSize = [1920, 1080];
      const db1 = await api('GET', '/api/obscircle'); ok(db1.made, '만든 표시가 없음');
      // 화면: 창에서 카메라를 보고 단추로 맞춤
      await openControl();
      await c.eval(`(openOBS(), document.querySelector('#ocBox').closest('details').open = true)`);
      ok(await seen(`!!document.querySelector('#ocGo') && !!document.querySelector('#ocImg')`, 8000), '창에 원 설정이 없음');
      await c.eval(`(document.querySelector('#ocZoom').value = 1, document.querySelector('#ocX').value = 0, document.querySelector('#ocGo').click(), 1)`);
      ok(await until(() => cam().cropLeft === 420, 5000), '단추로 안 맞춰짐');
      await c.eval(`(closeDlg(), 1)`);
      ok(!ov.errors.length, '오류: ' + ov.errors.join(' | '));
    } finally {
      ov.close(); await api('POST', '/api/live', { hold: false });
      await api('PUT', '/api/style', style0); await api('PUT', '/api/settings', { obsScenes: { base: '', pip: '', circle: '' } });
      await api('PUT', '/api/obsws', { on: false, pw: '' }); fake.close();
      await api('DELETE', '/api/items/' + it.id); await api('DELETE', '/api/media/oc_pic.png');
    }
    noErr();
  });
  await check('⤡ 그림 자리 옮기기: 가운데를 끌면 예배당 화면·방송에서도 그림 자리가 바뀜 · [모든 장에 같게]면 PPT 그림 장 모두 같은 크기·자리 (글자 장은 그대로)', async () => {
    const media = await api('GET', '/api/media');
    const pic = media.find(m => /\.(png|jpe?g|webp)$/i.test(m.name)) || media[0];
    const it = await api('POST', '/api/items', { type: 'ppt', title: '자리 점검', slides: [{ bg: pic.url, fit: 'contain' }, { bg: pic.url, fit: 'contain' }, { bg: pic.url, fit: 'contain' }, { text: '글자만' }], place: true });
    try {
      await openControl();
      await c.eval(`(selId = '${it.id}', renderSlides(), 1)`);
      await c.eval(`(document.querySelector('#slides .slide[data-item="${it.id}"] .srz').click(), 1)`);
      ok(await seen(`!!document.querySelector('#dlg .rz-box')`), '크기 조절 창이 안 열림');
      const allTxt = await c.eval(`document.querySelector('#rzAll')?.textContent || ''`);
      ok(/3장/.test(allTxt), '[모든 장에 같게 (3장)] 단추가 없음: ' + allTxt);
      // 40% 로 줄이고(가운데 30,30) 가운데를 오른쪽 20%·아래 10% 끌기 → 50,40
      const r = JSON.parse(await c.eval(`(() => { document.querySelector('#dlg [data-p="40"]').click();
        const b = document.querySelector('#dlg .rz-box'), bb = b.getBoundingClientRect(), st = document.querySelector('#dlg .rz-stage').getBoundingClientRect();
        const x = bb.left + bb.width / 2, y = bb.top + bb.height / 2, P = (t, cx, cy, el) => (el || window).dispatchEvent(new PointerEvent(t, { clientX: cx, clientY: cy, bubbles: true, pointerId: 1 }));
        P('pointerdown', x, y, b); P('pointermove', x + st.width * 0.2, y + st.height * 0.1); P('pointerup', x + st.width * 0.2, y + st.height * 0.1);
        const img = [...document.querySelectorAll('#dlg .rz-scr .wc-bg')].pop().getBoundingClientRect();
        return JSON.stringify({ x: parseFloat(b.style.left), y: parseFloat(b.style.top), imgX: Math.round((img.left - st.left) / st.width * 100) }); })()`));
      ok(Math.abs(r.x - 50) < 2 && Math.abs(r.y - 40) < 2, '가운데를 끌어도 상자 자리가 안 바뀜: ' + JSON.stringify(r));
      ok(Math.abs(r.imgX - 50) < 3, '미리보기 그림이 상자를 따라 옮겨지지 않음: ' + JSON.stringify(r));
      await c.eval(`(document.querySelector('#rzAll').click(), 1)`);
      await until(async () => (await api('GET', '/api/state')).items.find(x => x.id === it.id)?.slides.filter(s => s.box).length === 3, 5000);
      const sl = (await api('GET', '/api/state')).items.find(x => x.id === it.id).slides;
      ok(sl.slice(0, 3).every(s => s.box && Math.abs(s.box.x - 50) < 2 && Math.abs(s.box.y - 40) < 2 && Math.abs(s.box.w - 40) < 2), '그림 장 모두에 같은 크기·자리가 저장되지 않음: ' + JSON.stringify(sl.map(s => s.box)));
      ok(!sl[3].box, '글자 장까지 바뀜');
      // 예배당 화면·방송: 그림 왼쪽 끝이 화면의 50% 자리 (예전에는 inset:auto 가 left 를 지워 0% 에 붙었음)
      await api('POST', '/api/live', { itemId: it.id, index: 2 });
      const at = () => c.eval(`(() => { const e = [...document.querySelectorAll('#screen .wc-bg')].pop(), s = document.querySelector('#screen').getBoundingClientRect(); return e ? Math.round((e.getBoundingClientRect().left - s.left) / s.width * 100) : -1; })()`);
      for (const pg of ['/output?nohint', '/overlay']) {
        await c.go(BASE + pg, 800);
        await until(async () => Math.abs(await at() - 50) < 3, 5000);
        ok(Math.abs(await at() - 50) < 3, pg + ' 그림 자리가 다름: 왼쪽 ' + await at() + '%');
      }
    } finally { await api('POST', '/api/live', { reset: true }).catch(() => {}); await api('DELETE', '/api/items/' + it.id); }
    noErr();
  });
  await check('⤡ 줄인 그림 둘레: PPT·그림 장을 줄이면 남은 자리에 미디어 배경이 보임 (검게 가리지 않음) · 둘레 배경 저절로(크기 창에서 고름, 방송에도) · 줄이지 않은 장은 예전처럼 · 줄인 영상 배경도 크기 그대로 · 방송에도 켜면 방송도 · 방송 화면 일부(구석)에도', async () => {
    await openControl();
    const r = JSON.parse(await c.eval(`(() => {
      const box = { x: 30, y: 30, w: 40, h: 40 }, M = '/media/m.jpg';
      const go = (slide, live, mode = 'main') => { const d = document.createElement('div'); document.body.appendChild(d);
        WC.render(d, { slide, style: S.style, live: { itemId: 'x', ...live }, item: { id: 'x', type: 'ppt' } }, mode, { fade: false });
        const L = [...d.querySelectorAll(':scope > .wc-layer')].pop(), bg = L && getComputedStyle(L).backgroundColor;
        const out = { clear: bg === 'rgba(0, 0, 0, 0)', media: !!d.querySelector(':scope > .wc-mlayer'), sbg: !!d.querySelector(':scope > .wc-sbg'),
          inLayer: !!(L && L.querySelector('.wc-bg')), left: L?.querySelector('.wc-bg')?.style.left || '' }; d.remove(); return out; };
      return JSON.stringify({
        boxed: go({ bg: '/media/p.png', fit: 'contain', box }, { mediaBg: M }),
        full: go({ bg: '/media/p.png', fit: 'contain' }, { mediaBg: M }),
        vid: go({ bg: '/media/p.mp4', box }, { mediaBg: M }),
        ov: go({ bg: '/media/p.png', fit: 'contain', box }, { mediaBg: M, mediaObs: true }, 'overlay'),
        ovNo: go({ bg: '/media/p.png', fit: 'contain', box }, { mediaBg: M }, 'overlay'),
        ar: go({ bg: '/media/p.png', fit: 'contain', box, around: '/media/a.mp4' }, {}),
        arMedia: go({ bg: '/media/p.png', fit: 'contain', box, around: '/media/a.mp4' }, { mediaBg: M }),
        arHtml: (() => { const d = document.createElement('div'); WC.render(d, { slide: { bg: '/media/p.png', box, around: '/media/a.mp4' }, style: S.style, live: { itemId: 'x' }, item: { id: 'x', type: 'ppt' } }, 'main', { fade: false });
          return { sbg: d.querySelector(':scope > .wc-sbg')?.innerHTML.includes('/media/a.mp4') || false }; })(),
        arOv: (() => { const d = document.createElement('div'); WC.render(d, { slide: { bg: '/media/p.png', box, around: '/media/a.mp4' }, style: S.style, live: { itemId: 'x' }, item: { id: 'x', type: 'ppt', bcFull: true } }, 'overlay', { fade: false });
          return { has: d.innerHTML.includes('/media/a.mp4') }; })(),
      }); })()`));
    ok(r.ar.clear && r.ar.inLayer && r.ar.left === '30%' && r.arHtml.sbg, '둘레 배경(저절로)이 줄인 그림 아래에 안 깔림: ' + JSON.stringify([r.ar, r.arHtml]));
    ok(r.arMedia.media && !r.arMedia.sbg, '미디어 배경을 띄웠는데 둘레 배경이 그 위를 가림: ' + JSON.stringify(r.arMedia));
    ok(r.arOv.has, '방송(그림 그대로)에 둘레 배경이 안 보임: ' + JSON.stringify(r.arOv));
    // 방송 '화면 일부'(구석 작은 화면): 예배당 화면을 줄여 넣는 것 → '방송에도'를 꺼도 구석 화면 안 둘레에 미디어 배경 (카메라 전체는 덮지 않음)
    const pr = JSON.parse(await c.eval(`(() => { const box = { x: 30, y: 30, w: 40, h: 40 }, sty = { ...S.style, overlay: { ...S.style.overlay, imgMode: 'part' } };
      const go = live => { const d = document.createElement('div'); document.body.appendChild(d);
        WC.render(d, { slide: { bg: '/media/p.png', fit: 'contain', box }, style: sty, live: { itemId: 'x', ...live }, item: { id: 'x', type: 'ppt' } }, 'overlay', { fade: false });
        const part = d.querySelector('.wc-part'), o = { part: !!part, inPart: !!part?.querySelector('.wc-media'), full: !!d.querySelector(':scope > .wc-mlayer'), clear: part ? getComputedStyle(part).backgroundColor === 'rgba(0, 0, 0, 0)' : null }; d.remove(); return o; };
      return JSON.stringify({ off: go({ mediaBg: '/media/m.jpg' }), on: go({ mediaBg: '/media/m.jpg', mediaObs: true }), none: go({}) }); })()`));
    ok(pr.off.part && pr.off.inPart && !pr.off.full, '화면 일부: 구석 화면 안 둘레에 미디어 배경이 안 보이거나 카메라 전체를 덮음: ' + JSON.stringify(pr.off));
    ok(pr.on.part && pr.on.clear && pr.on.full, '화면 일부 + 방송에도: 구석 화면이 검게 가림: ' + JSON.stringify(pr.on));
    ok(pr.none.part && !pr.none.inPart && !pr.none.clear, '미디어 배경이 없을 때 구석 화면이 바뀜: ' + JSON.stringify(pr.none));
    // ⤡ 크기 창: 처음 줄이면 자료실의 첫 영상(없으면 사진)이 둘레 배경으로 저절로 골라지고, 저장하면 슬라이드에 남음
    const media = await api('GET', '/api/media');
    const pic = media.find(m => /\.(png|jpe?g|webp)$/i.test(m.name)) || media[0];
    const first = (media.find(m => /\.(mp4|mov|m4v|webm)$/i.test(m.url)) || media.find(m => /\.(png|jpe?g|webp|gif)$/i.test(m.url)))?.url;
    const it = await api('POST', '/api/items', { type: 'ppt', title: '둘레 점검', slides: [{ bg: pic.url, fit: 'contain' }], place: true });
    try {
      await c.eval(`(localStorage.removeItem('wc-rz-around'), 1)`);
      await openControl();
      await until(() => c.eval(`(selId = '${it.id}', renderSlides(), !!document.querySelector('#slides .slide[data-item="${it.id}"] .srz'))`), 5000);
      await c.eval(`(document.querySelector('#slides .slide[data-item="${it.id}"] .srz').click(), 1)`);
      await until(() => c.eval(`(document.querySelector('#rzAround')?.options.length || 0) > 1`), 5000);
      ok(await c.eval(`document.querySelector('#rzAround').value`) === first, '둘레 배경이 저절로 골라지지 않음');
      await c.eval(`(document.querySelector('#dlg [data-p="60"]').click(), document.querySelector('#rzSave').click(), 1)`);
      await until(async () => !!(await api('GET', '/api/state')).items.find(x => x.id === it.id)?.slides[0].box, 5000);
      const s0 = (await api('GET', '/api/state')).items.find(x => x.id === it.id).slides[0];
      ok(s0.around === first, '둘레 배경이 저장되지 않음: ' + JSON.stringify(s0));
    } finally { await api('DELETE', '/api/items/' + it.id); }
    ok(r.boxed.clear && r.boxed.media && r.boxed.inLayer && r.boxed.left === '30%', '줄인 그림 둘레가 미디어 배경 대신 검게 가려짐: ' + JSON.stringify(r.boxed));
    ok(!r.full.clear, '줄이지 않은 그림 장의 바탕이 바뀜 (예전처럼 그림이 미디어 배경을 가려야 함): ' + JSON.stringify(r.full));
    ok(r.vid.clear && !r.vid.sbg && r.vid.inLayer && r.vid.left === '30%', '줄인 영상 배경이 화면 가득 깔려 크기가 무시됨: ' + JSON.stringify(r.vid));
    ok(r.ov.clear && r.ov.media, '방송에도 켠 미디어 배경이 줄인 그림 둘레에 안 보임: ' + JSON.stringify(r.ov));
    ok(!r.ovNo.clear, '방송에도를 끈 때 방송 바탕이 바뀜: ' + JSON.stringify(r.ovNo));
    noErr();
  });
  await check('🚦 방송 전 점검: 인터넷·유튜브 서버·예배당 화면·OBS 자막 화면·예배 순서·저장 공간 · OBS 연결 때 방송 키·카메라·마이크(음소거)·녹화 공간·부담 · 방송 키 값은 내보내지 않음 · 운영 화면 창', async () => {
    let r = await api('GET', '/api/precheck');
    const by = k => r.items.find(x => x.key === k) || {};
    ok(by('net').level === 'ok' && by('yt').level === 'ok', '인터넷·유튜브 서버 점검이 이상함: ' + JSON.stringify([by('net'), by('yt')]));
    ok(by('obs').level === 'warn' && /꺼져/.test(by('obs').detail), 'OBS 자동 연결이 꺼졌을 때 안내가 없음: ' + JSON.stringify(by('obs')));
    ok(by('svc').level && by('disk').level === 'ok', '예배 순서·저장 공간 줄이 없음: ' + JSON.stringify(r.items.map(x => x.key)));
    // 예배당 화면을 열면 초록
    await c.go(BASE + '/output?nohint', 800);
    await until(async () => (await api('GET', '/api/precheck')).items.find(x => x.key === 'tv')?.level === 'ok', 6000);
    r = await api('GET', '/api/precheck');
    ok(by('tv').level === 'ok', '예배당 화면이 열려 있는데 초록이 아님: ' + JSON.stringify(by('tv')));
    // 가짜 OBS: 방송 키·카메라·마이크·녹화 폴더
    const { WebSocketServer } = require('ws');
    let micMuted = false;
    const fake = new WebSocketServer({ port: 0 });
    fake.on('connection', ws => {
      ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1 } }));
      ws.on('message', raw => {
        const m = JSON.parse(raw);
        if (m.op === 1) return ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
        if (m.op !== 6) return;
        const { requestType: t, requestId, requestData: q } = m.d;
        const data = {
          GetStreamStatus: { outputActive: false, outputReconnecting: false },
          GetRecordStatus: { outputActive: false },
          GetRecordDirectory: { recordDirectory: DATA },
          GetStreamServiceSettings: { streamServiceType: 'rtmp_common', streamServiceSettings: { service: 'YouTube - RTMPS', key: 'SECRET-KEY-123' } },
          GetStats: { cpuUsage: 12, activeFps: 30, renderSkippedFrames: 0, renderTotalFrames: 1000 },
          GetInputList: { inputs: [{ inputName: '예배 카메라', inputKind: 'av_capture_input_v2' }, { inputName: '강대상 마이크', inputKind: 'coreaudio_input_capture' }, { inputName: '예배 자막', inputKind: 'browser_source' }] },
          GetInputMute: { inputMuted: micMuted },
          GetInputSettings: { inputSettings: { url: 'https://example.com/' } },
        }[t] || {};
        ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: true, code: 100 }, responseData: data } }));
      });
    });
    await new Promise(res => fake.on('listening', res));
    try {
      await api('PUT', '/api/obsws', { on: true, port: fake.address().port, pw: '' });
      await until(async () => (await api('GET', '/api/obsws')).connected, 6000);
      const raw = await (await fetch(BASE + '/api/precheck', { headers: { Origin: BASE } })).text();
      ok(!raw.includes('SECRET-KEY-123'), '점검 결과에 방송 키 값이 나옴');
      r = JSON.parse(raw);
      for (const k of ['obs', 'key', 'cam', 'mic', 'rec', 'cpu']) ok(by(k).level === 'ok', `OBS 점검 '${k}' 가 초록이 아님: ` + JSON.stringify(by(k)));
      ok(/예배 카메라/.test(by('cam').detail) && /강대상 마이크/.test(by('mic').detail), '카메라·마이크 이름이 안 보임');
      micMuted = true;
      r = await api('GET', '/api/precheck');
      ok(by('mic').level === 'warn' && /음소거/.test(by('mic').detail), '마이크가 모두 음소거인데 노랑이 아님: ' + JSON.stringify(by('mic')));
    } finally { await api('PUT', '/api/obsws', { on: false, pw: '' }); fake.close(); }
    // 운영 화면: 🚦 단추 → 창에 신호등 줄
    await openControl();
    await c.eval(`(document.querySelector('#checkBtn').click(), 1)`);
    ok(await seen(`document.querySelectorAll('#dlg .pc-row').length >= 6 && /준비|확인|고쳐야/.test(document.querySelector('#pcSum').textContent)`, 10000), '방송 전 점검 창이 안 나옴');
    await c.eval(`(closeDlg(), 1)`);
    noErr();
  });
  await check('🎤 음악이 방송에 나갈 때 OBS 마이크 잠시 끄기: 소리가 방송으로 나가는 동안 고른 마이크만 음소거 · 멈추면 다시 켬 · 원래 꺼져 있던 마이크·데스크톱 오디오는 그대로 · 소리가 예배당에만이면 안 끔 · 꺼 두면 안 끔', async () => {
    const { WebSocketServer } = require('ws');
    const mute = { '강대상 마이크': false, '찬양팀 마이크': true, '데스크톱 오디오': false }, sets = [];
    const fake = new WebSocketServer({ port: 0 });
    fake.on('connection', ws => {
      ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1 } }));
      ws.on('message', raw => {
        const m = JSON.parse(raw);
        if (m.op === 1) return ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
        if (m.op !== 6) return;
        const { requestType: t, requestId, requestData: q } = m.d;
        let data = {};
        if (t === 'GetInputList') data = { inputs: [{ inputName: '강대상 마이크', inputKind: 'coreaudio_input_capture' }, { inputName: '찬양팀 마이크', inputKind: 'wasapi_input_capture' }, { inputName: '데스크톱 오디오', inputKind: 'coreaudio_output_capture' }] };
        if (t === 'GetInputMute') data = { inputMuted: !!mute[q.inputName] };
        if (t === 'SetInputMute') { mute[q.inputName] = q.inputMuted; sets.push(q.inputName + ':' + q.inputMuted); }
        if (t === 'GetInputSettings') data = { inputSettings: { url: 'https://example.com/' } };
        ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: true, code: 100 }, responseData: data } }));
      });
    });
    await new Promise(res => fake.on('listening', res));
    const yt = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
    try {
      await api('PUT', '/api/obsws', { on: true, port: fake.address().port, pw: '' });
      await until(async () => (await api('GET', '/api/obsws')).connected, 6000);
      // 꺼 두면 안 끔
      await api('POST', '/api/live', { yt: { open: yt } }); await api('POST', '/api/live', { yt: { sound: 'both', obs: true } });
      await sleep(800);
      ok(!sets.length, '마이크 끄기를 꺼 뒀는데 마이크를 바꿈: ' + sets.join());
      // 켜기 → 지금 방송으로 소리가 나가므로 바로 끔 (강대상만 · 찬양팀은 원래 꺼짐 · 데스크톱 오디오는 마이크 아님)
      const mm = await api('GET', '/api/micmute');
      ok(JSON.stringify(mm.mics) === '["강대상 마이크","찬양팀 마이크"]', 'OBS 마이크 목록이 이상함: ' + JSON.stringify(mm));
      await api('PUT', '/api/micmute', { on: true, names: null });
      await until(() => mute['강대상 마이크'] === true, 5000);
      ok(mute['강대상 마이크'] === true && sets.join() === '강대상 마이크:true', '음악이 나가는데 마이크를 안 끔: ' + sets.join());
      // 멈춤 → 다시 켬 (찬양팀은 그대로 꺼짐)
      await api('POST', '/api/live', { yt: { playing: false } });
      await until(() => mute['강대상 마이크'] === false, 5000);
      ok(mute['강대상 마이크'] === false && mute['찬양팀 마이크'] === true && !sets.some(x => x.startsWith('찬양팀') || x.startsWith('데스크톱')), '멈췄는데 마이크가 이상함: ' + sets.join());
      // 소리가 예배당에만 → 안 끔
      sets.length = 0;
      await api('POST', '/api/live', { yt: { sound: 'tv', playing: true } });
      await sleep(800);
      ok(!sets.length, '소리가 예배당에만인데 방송 마이크를 끔: ' + sets.join());
      // 고른 마이크만: 찬양팀만 고르면 강대상은 그대로
      mute['찬양팀 마이크'] = false;
      await api('PUT', '/api/micmute', { names: ['찬양팀 마이크'] });
      await api('POST', '/api/live', { yt: { sound: 'obs' } });
      await until(() => mute['찬양팀 마이크'] === true, 5000);
      ok(mute['찬양팀 마이크'] === true && mute['강대상 마이크'] === false, '고른 마이크만 끄지 않음: ' + JSON.stringify(mute));
      // 영상 끄기 → 다시 켬
      await api('POST', '/api/live', { yt: null });
      await until(() => mute['찬양팀 마이크'] === false, 5000);
      ok(mute['찬양팀 마이크'] === false, '영상을 껐는데 마이크가 다시 안 켜짐');
    } finally {
      await api('POST', '/api/live', { yt: null }).catch(() => {});
      await api('PUT', '/api/micmute', { on: false, names: null }); await api('PUT', '/api/obsws', { on: false, pw: '' }); fake.close();
    }
  });
  await check('⏺ 방송하면서 녹화: OBS 방송이 시작되면 녹화도 켬 · 방송이 끝나면 (켠 녹화만) 끔 · 사람이 녹화를 끄면 그 방송 동안은 다시 안 켬 · 꺼 두면 안 켬', async () => {
    const { WebSocketServer } = require('ws');
    const o = { stream: false, rec: false }, calls = [];
    const fake = new WebSocketServer({ port: 0 });
    fake.on('connection', ws => {
      ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1 } }));
      ws.on('message', raw => {
        const m = JSON.parse(raw);
        if (m.op === 1) return ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
        if (m.op !== 6) return;
        const { requestType: t, requestId } = m.d;
        let data = {};
        if (t === 'GetStreamStatus') data = { outputActive: o.stream };
        if (t === 'GetRecordStatus') data = { outputActive: o.rec };
        if (t === 'StartRecord') { o.rec = true; calls.push('start'); }
        if (t === 'StopRecord') { o.rec = false; calls.push('stop'); }
        if (t === 'GetInputList') data = { inputs: [] };
        ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: true, code: 100 }, responseData: data } }));
      });
    });
    await new Promise(res => fake.on('listening', res));
    try {
      await api('PUT', '/api/obsws', { on: true, port: fake.address().port, pw: '' });
      await until(async () => (await api('GET', '/api/obsws')).connected, 6000);
      o.stream = true; await sleep(1000);
      ok(!calls.length, '꺼 뒀는데 녹화를 켬');
      o.stream = false;
      await api('PUT', '/api/autorec', { on: true });
      o.stream = true; await until(() => o.rec, 5000);
      ok(o.rec && calls.join() === 'start', '방송이 시작됐는데 녹화를 안 켬: ' + calls.join());
      o.rec = false; await sleep(1200);   // 사람이 녹화를 끔
      ok(!o.rec && calls.join() === 'start', '손으로 끈 녹화를 다시 켬: ' + calls.join());
      o.stream = false; await sleep(800);
      ok(calls.join() === 'start', '사람이 끈 뒤 방송이 끝났는데 녹화를 건드림: ' + calls.join());
      o.stream = true; await until(() => o.rec, 5000);
      o.stream = false; await until(() => !o.rec, 5000);
      ok(calls.join() === 'start,start,stop', '다음 방송에 녹화 켜기·끄기가 안 됨: ' + calls.join());
      o.rec = true; o.stream = false; await sleep(800);   // 사람이 따로 켠 녹화는 건드리지 않음
      ok(o.rec && calls.join() === 'start,start,stop', '사람이 켠 녹화를 껐음: ' + calls.join());
    } finally { await api('PUT', '/api/autorec', { on: false }); await api('PUT', '/api/obsws', { on: false, pw: '' }); fake.close(); }
  });
  await check('📖 교독문 인도자·회중 구분: 줄마다 이름표·색 (예배당·방송·프롬프터 같게) · 다같이 · 이름표만/색만 끄기 · 줄 수가 바뀌면 예전처럼 · ⚙︎ 설정에서 저장', async () => {
    const fd = new FormData(); fd.append('file', new Blob(['97. 구분 점검\n첫째 줄\n둘째 줄\n셋째 줄\n(다같이)\n넷째 줄\n']), 'rd.txt');
    await api('POST', '/api/readings/upload', fd);
    const g = await api('GET', '/api/readings/97?lines=2');
    ok(JSON.stringify(g.slides.map(x => x.roles)) === '[["lead","cong"],["lead"],["hdr","all"]]', '줄마다 읽는 사람이 이상함: ' + JSON.stringify(g.slides));
    const g1 = await api('GET', '/api/readings/97?lines=1');
    ok(JSON.stringify(g1.slides.map(x => x.roles)) === '[["lead"],["cong"],["lead"],["hdr","all"]]', '1줄씩에서 번갈아 나오지 않음: ' + JSON.stringify(g1.slides.map(x => x.roles)));
    const before = (await api('GET', '/api/state')).style.main;
    ok(before.rdTag === true && before.rdColor === true, '처음 기본값이 이름표·색 켜기가 아님: ' + JSON.stringify(before));
    const it = await api('POST', '/api/items', { type: 'bible', title: '교독문 97 구분 점검', slides: [...g.slides, { text: '고친 한 줄', roles: ['lead', 'cong'] }] });
    const rows = `JSON.stringify([...document.querySelectorAll('#screen .wc-rl')].map(e => [e.querySelector('.wc-rtag')?.textContent || '', e.textContent.replace(e.querySelector('.wc-rtag')?.textContent || '', ''), getComputedStyle(e).color]))`;
    const look = async (page, idx) => { await api('POST', '/api/live', { itemId: it.id, index: idx }); await c.go(BASE + page, 1200); return JSON.parse(await c.eval(rows)); };
    try {
      for (const page of ['/output?nohint', '/overlay', '/stage?nohint']) {
        let r = await look(page, 0);
        ok(r.length === 2 && r[0][0] === '인도자' && r[0][1] === '첫째 줄' && r[1][0] === '회중' && r[1][2] === 'rgb(255, 215, 106)' && r[0][2] !== r[1][2], `${page} 인도자·회중이 안 나뉨: ` + JSON.stringify(r));
        r = await look(page, 2);
        ok(r.length === 1 && r[0][0] === '다같이' && r[0][1] === '넷째 줄' && r[0][2] === 'rgb(143, 211, 255)', `${page} 다같이가 이상함 ('(다같이)' 줄은 이름표로): ` + JSON.stringify(r));
      }
      // 글을 고쳐 줄 수가 달라진 장은 예전처럼 (구분 없이)
      let r = await look('/output?nohint', 3);
      ok(!r.length && await c.eval(`document.querySelector('#screen .wc-text-main').textContent.includes('고친 한 줄')`), '줄 수가 다른데 구분하려 함: ' + JSON.stringify(r));
      // 이름표만 끄기 → 색만 · '(다같이)' 줄은 그대로 보임
      await api('PUT', '/api/style', { main: { rdTag: false } });
      r = await look('/output?nohint', 2);
      ok(r.length === 2 && !r[0][0] && r[0][1] === '(다같이)' && r[1][2] === 'rgb(143, 211, 255)', '이름표를 껐을 때 이상함: ' + JSON.stringify(r));
      // 둘 다 끄기 → 예전 그대로
      await api('PUT', '/api/style', { main: { rdColor: false } });
      r = await look('/output?nohint', 0);
      ok(!r.length && await c.eval(`document.querySelector('#screen .wc-text-main').innerHTML.includes('첫째 줄<br>둘째 줄')`), '둘 다 껐는데 예전 모양이 아님: ' + JSON.stringify(r));
      // ⚙︎ 설정 → 📖 교독문: 켜고 회중 색 바꾸기가 저장됨
      await openControl();
      await c.eval(`(openSettings(), 1)`); await until(() => c.eval(`!!document.querySelector('#rdTag')`), 5000);
      await c.eval(`(() => { const b = document.querySelector('#dlg'); const t = b.querySelector('#rdTag'), k = b.querySelector('#rdColor'), cc = b.querySelector('#rdCong');
        t.checked = true; k.checked = true; cc.value = '#ff8800'; cc.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      const m = await until(async () => { const x = (await api('GET', '/api/state')).style.main; return x.rdTag && x.rdColor && x.rdCong === '#ff8800' ? x : null; }, 5000);
      ok(m, '설정 창에서 저장이 안 됨: ' + JSON.stringify((await api('GET', '/api/state')).style.main));
      await c.eval(`(closeDlg(), 1)`);
      noErr();
    } finally {
      await api('PUT', '/api/style', { main: { rdTag: true, rdColor: true, rdCong: '#ffd76a', rdAll: '#8fd3ff' } });
      await api('POST', '/api/live', { clear: false, itemId: null }).catch(() => {});
      await api('DELETE', '/api/items/' + it.id).catch(() => {});
    }
  });
  await check('🎨 첫 줄 제목 크기·나머지 줄 크기: 모양(테마)에서 고름 (예: 예배의 부름 크게 · 다음 줄 작게) · 범위 밖 값은 막음 · 고르지 않으면 예전 1.2배·0.8배 · 모양 고치기 창', async () => {
    const K = 'my_headsz01';
    await api('PUT', '/api/themes/' + K, { name: '크기 점검', base: 'title', headline: true, headColor: '#ffd76a', headSize: 2, subSize: 0.5 });
    let th = (await api('GET', '/api/state')).settings.themes[K];
    ok(th.headSize === 2 && th.subSize === 0.5, '크기가 저장되지 않음: ' + JSON.stringify(th));
    await api('PUT', '/api/themes/my_headsz02', { name: '범위 점검', headline: true, headSize: 9, subSize: 0.01 });
    th = (await api('GET', '/api/state')).settings.themes.my_headsz02;
    ok(th.headSize === 3 && th.subSize === 0.3, '범위 밖 크기를 막지 않음: ' + JSON.stringify(th));
    const it = await api('POST', '/api/items', { type: 'text', title: '크기 점검', theme: K, slides: [{ text: '예배의 부름\n지금은 기도로 준비하는 시간입니다' }, { text: '한 줄 제목' }] });
    const it2 = await api('POST', '/api/items', { type: 'text', title: '예전 크기 점검', theme: 'title', slides: [{ text: '예배의 부름\n둘째 줄' }] });
    const size = `(() => { const m = document.querySelector('#screen .wc-text-main'), h = m.querySelector('.wc-head'), s = m.querySelector('.wc-sub'); const f = e => parseFloat(getComputedStyle(e).fontSize);
      return JSON.stringify({ h: +(f(h) / f(m)).toFixed(2), s: s ? +(f(s) / f(m)).toFixed(2) : null, hc: getComputedStyle(h).color }); })()`;
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 0 }); await c.go(BASE + '/output?nohint', 1200);
      let r = JSON.parse(await c.eval(size));
      ok(r.h === 2 && r.s === 0.5 && r.hc === 'rgb(255, 215, 106)', '고른 크기·색으로 안 나옴: ' + JSON.stringify(r));
      await api('POST', '/api/live', { itemId: it.id, index: 1 }); await sleep(800);
      r = JSON.parse(await c.eval(size));
      ok(Math.abs(r.h - 2 * 1.3 / 1.2) < 0.02 && r.s === null, '한 줄뿐인 제목 크기가 이상함: ' + JSON.stringify(r));
      await api('POST', '/api/live', { itemId: it2.id, index: 0 }); await sleep(800);
      r = JSON.parse(await c.eval(size));
      ok(r.h === 1.2 && r.s === 0.8, '크기를 고르지 않은 모양이 예전과 다름: ' + JSON.stringify(r));
      await openControl();
      await c.eval(`(openThemeEditor('${K}'), 1)`);
      ok(await seen(`document.querySelector('#tmHeadSize')?.value === '2' && document.querySelector('#tmSubSize')?.value === '0.5' && document.querySelector('#tmHeadSizeV').textContent === '200%'`), '모양 고치기 창에 크기 막대가 없거나 값이 다름');
      await c.eval(`(closeDlg(), 1)`);
      noErr();
    } finally {
      for (const x of [it, it2]) await api('DELETE', '/api/items/' + x.id).catch(() => {});
      for (const k of [K, 'my_headsz02']) await api('DELETE', '/api/themes/' + k).catch(() => {});
    }
  });
  await check('↔ 글자 영역 좌우 여백·가로 위치·세로 미세 조정 (예배당 화면): 여백을 늘리면 그 안에서 줄 바꿈 · 왼쪽/오른쪽 · 위/아래로 조금 · 처음 값(6%·0·0)이면 예전 그대로 · 예전 이름(너비 %)도 읽음 · 종류별(말씀만) · 두루마리에도 · 자막 스타일 창 막대 3개 (사용자 의견)', async () => {
    const it = await api('POST', '/api/items', { type: 'bible', title: '영역 점검', slides: [{ text: '(예시) 아주 긴 구절이 큰 LED 화면에서 이쪽 끝에서 저쪽 끝까지 길게 펼쳐지지 않도록 영역 안에서 줄이 바뀌는지 봅니다', ref: '예시 1:1' }] });
    const area = `(() => { const s = document.querySelector('#screen').getBoundingClientRect(), w = document.querySelector('#screen .wc-textwrap, #screen .wc-scrollwrap'); const r = w.getBoundingClientRect();
      return JSON.stringify({ l: +((r.left - s.left) / s.width).toFixed(3), r: +((s.right - r.right) / s.width).toFixed(3), t: +((r.top - s.top) / s.height).toFixed(3), b: +((s.bottom - r.bottom) / s.height).toFixed(3), inl: w.getAttribute('style') || '' }); })()`;
    const before = JSON.parse(JSON.stringify((await api('GET', '/api/state')).style));
    const near = (a, b) => Math.abs(a - b) < 0.012;
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 0 }); await c.go(BASE + '/output?nohint', 1200);
      let r = JSON.parse(await c.eval(area));
      ok(near(r.l, 0.06) && near(r.r, 0.06) && near(r.t, 0.07) && !/left:/.test(r.inl), '처음 값인데 예전과 다름: ' + JSON.stringify(r));
      // 예전 이름(너비 %) — 이 맥에 먼저 설치된 0.19 개발판에서 저장했을 수 있음 (새 이름 좌우 여백이 없을 때만)
      await api('PUT', '/api/style', { main: { textW: 60 } }); await sleep(700);
      r = JSON.parse(await c.eval(area));
      ok(near(r.l, 0.20) && near(r.r, 0.20), '예전 이름(너비 60%)을 못 읽음: ' + JSON.stringify(r));
      await api('PUT', '/api/style', { main: { textM: 20, textX: -10, textY: 5 } }); await sleep(700);
      r = JSON.parse(await c.eval(area));
      ok(near(r.l, 0.10) && near(r.r, 0.30) && near(r.t, 0.12) && near(r.b, 0.02), '여백 20%·왼쪽 10·아래 5 가 아님: ' + JSON.stringify(r));
      await api('PUT', '/api/style', { main: { textM: 6, textX: 0, textY: 0 } }); await sleep(700);
      r = JSON.parse(await c.eval(area));
      ok(!/left:/.test(r.inl), '처음 값으로 되돌렸는데 예전과 다름: ' + JSON.stringify(r));
      // 종류별: 말씀만 여백 25%
      await api('PUT', '/api/style', { byType: { bible: { main: { textM: 25 }, overlay: {} } } }); await sleep(700);
      r = JSON.parse(await c.eval(area));
      ok(near(r.l, 0.25) && near(r.r, 0.25), '말씀 탭에서 정한 여백이 안 맞음: ' + JSON.stringify(r));
      // 두루마리에도
      await api('PUT', '/api/items/' + it.id, { scroll: 'on' }); await sleep(700);
      r = JSON.parse(await c.eval(area));
      ok(near(r.l, 0.25), '두루마리 영역에 여백이 안 맞음: ' + JSON.stringify(r));
      await openControl();
      await c.eval(`(document.querySelector('#styleBtn').click(), 1)`);
      ok(await seen(`!!document.querySelector('#m_textM') && !!document.querySelector('#m_textX') && !!document.querySelector('#m_textY') && !document.querySelector('#m_textW')`), '자막 스타일 창에 좌우 여백·가로 위치·세로 미세 조정 막대가 없음');
      await c.eval(`(closeDlg(), 1)`);
      noErr();
    } finally {
      await api('PUT', '/api/style', before);
      await api('DELETE', '/api/items/' + it.id).catch(() => {});
    }
  });
  await check('↔ 왼쪽·오른쪽 여백 따로 (사용자 의견): 왼쪽 10%·오른쪽 25% · 따로 끄면(null) 좌우 여백 하나로 돌아가고 저장값도 지워짐 · 자막 스타일 창에 「따로 정하기」를 켜면 왼쪽·오른쪽 막대', async () => {
    const it = await api('POST', '/api/items', { type: 'bible', title: '여백 따로 점검', slides: [{ text: '(예시) 아주 긴 구절이 큰 화면에서 이쪽 끝에서 저쪽 끝까지 길게 펼쳐지지 않도록 영역 안에서 줄이 바뀌는지 봅니다', ref: '예시 1:1' }] });
    const area = `(() => { const s = document.querySelector('#screen').getBoundingClientRect(), w = document.querySelector('#screen .wc-textwrap'); const r = w.getBoundingClientRect();
      return JSON.stringify({ l: +((r.left - s.left) / s.width).toFixed(3), r: +((s.right - r.right) / s.width).toFixed(3) }); })()`;
    const before = JSON.parse(JSON.stringify((await api('GET', '/api/state')).style));
    const near = (a, b) => Math.abs(a - b) < 0.012;
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 0 }); await c.go(BASE + '/output?nohint', 1200);
      // 앞 점검이 남긴 종류별 설정은 비우고 시작
      await api('PUT', '/api/style', { main: { textM: 6, textML: 10, textMR: 25 }, byType: {} }); await sleep(700);
      let r = JSON.parse(await c.eval(area));
      ok(near(r.l, 0.10) && near(r.r, 0.25), '왼쪽 10%·오른쪽 25% 가 아님: ' + JSON.stringify(r));
      // 말씀 탭에서 좌우 여백을 하나로 정하면 그것이 먼저 (전체의 왼쪽·오른쪽 따로보다)
      await api('PUT', '/api/style', { byType: { bible: { main: { textM: 20 }, overlay: {} } } }); await sleep(700);
      r = JSON.parse(await c.eval(area));
      ok(near(r.l, 0.20) && near(r.r, 0.20), '말씀 탭 좌우 여백 20%가 전체 왼쪽·오른쪽 따로에 밀림: ' + JSON.stringify(r));
      await api('PUT', '/api/style', { byType: {} }); await sleep(300);
      let st = await api('PUT', '/api/style', { main: { textM: 12, textML: null, textMR: null } }); await sleep(700);
      ok(st.main.textML === undefined && st.main.textMR === undefined, '따로 끄기(null)인데 저장값이 남음: ' + JSON.stringify(st.main));
      r = JSON.parse(await c.eval(area));
      ok(near(r.l, 0.12) && near(r.r, 0.12), '따로 끈 뒤 좌우 여백 12%가 아님: ' + JSON.stringify(r));
      await openControl();
      await c.eval(`(document.querySelector('#styleBtn').click(), 1)`);
      ok(await seen(`!!document.querySelector('#mSplitM') && !!document.querySelector('#m_textML') && !!document.querySelector('#m_textM')`), '자막 스타일 창에 왼쪽·오른쪽 따로 칸이 없음');
      const vis = JSON.parse(await c.eval(`(() => { const on = id => document.querySelector(id).parentElement.style.display !== 'none';
        const a = { both: on('#m_textM'), lr: on('#m_textML') }; const cb = document.querySelector('#mSplitM'); cb.checked = true; cb.dispatchEvent(new Event('change'));
        return JSON.stringify({ a, b: { both: on('#m_textM'), lr: on('#m_textML') } }); })()`));
      ok(vis.a.both && !vis.a.lr && !vis.b.both && vis.b.lr, '따로 정하기를 켜고 끌 때 막대가 바뀌지 않음: ' + JSON.stringify(vis));
      await c.eval(`(closeDlg(), 1)`);
      noErr();
    } finally {
      await api('PUT', '/api/style', { ...before, main: { ...before.main, textML: null, textMR: null }, byType: before.byType || {} });
      await api('POST', '/api/live', { itemId: null }).catch(() => {});
      await api('DELETE', '/api/items/' + it.id).catch(() => {});
    }
  });
  await check('␣ 스페이스바로 여러 칸 띄운 글자가 예배당 화면·방송 자막에 그대로 (사용자 의견: 줄은 띄워지는데 칸은 안 띄워짐)', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '띄어쓰기 점검', slides: [{ text: '가     나' }] });
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      await c.go(BASE + '/output?nohint', 1000);
      ok(await seen(`(document.querySelector('#screen .wc-text-main')?.innerText || '').includes('가     나')`), '예배당 화면에서 여러 칸 띄어쓰기가 하나로 합쳐짐: ' + await c.eval(`JSON.stringify(document.querySelector('#screen .wc-text-main')?.innerText)`));
      await c.go(BASE + '/overlay', 1000);
      ok(await seen(`(document.querySelector('.wc-ov-text')?.innerText || '').includes('가     나')`), '방송 자막에서 여러 칸 띄어쓰기가 하나로 합쳐짐');
    } finally {
      await api('POST', '/api/live', { itemId: null }).catch(() => {});
      await api('DELETE', '/api/items/' + it.id).catch(() => {});
      await openControl();
    }
  });
  await check('🎵 새 반주는 「반복」이 꺼진 채로 열림 (사용자 의견) · 이미 반복으로 만든 반주는 고칠 때도 반복 그대로', async () => {
    const old = await api('POST', '/api/items', { type: 'audio', title: '반복 반주 점검', slides: [{ text: '' }], audio: { src: '', loop: true } });
    try {
      await openControl();
      await c.eval(`(document.querySelector('#newAudio').click(), 1)`);
      ok(await seen(`!!document.querySelector('#aLoop')`), '반주 창이 안 열림');
      ok(await c.eval(`document.querySelector('#aLoop').checked`) === false, '새 반주의 반복이 켜져 있음');
      await c.eval(`(closeDlg(), 1)`);
      await c.eval(`(openAudioItem(${JSON.stringify(old.id)}), 1)`);
      ok(await seen(`!!document.querySelector('#aLoop')`), '반주 고치기 창이 안 열림');
      ok(await c.eval(`document.querySelector('#aLoop').checked`) === true, '이미 반복으로 만든 반주가 꺼진 채로 열림');
      await c.eval(`(closeDlg(), 1)`);
      noErr();
    } finally { await api('DELETE', '/api/items/' + old.id).catch(() => {}); }
  });
  await check('🎞 예배 순서의 🎬 영상 자료로 올린 파일은 미디어 배경 칸에 들어가지 않음 (사용자 의견) · 영상 창 파일 목록·🖼 미디어 창에는 그대로 · 영상 자료를 지우면 다시 보임', async () => {
    const vids = (await api('GET', '/api/media')).filter(m => /\.mp4$/i.test(m.url));
    ok(vids.length >= 1, '시험용 영상이 없음');
    const u = vids[0].url;
    const it = await api('POST', '/api/items', { type: 'video', title: '영상 자료 점검', slides: [{ text: '' }], video: { src: u } });
    try {
      ok(!(await api('GET', '/api/media?bg=1')).some(m => m.url === u), '영상 자료의 파일이 미디어 배경 목록에 들어감');
      ok((await api('GET', '/api/media')).some(m => m.url === u), '영상 창 파일 목록에서 빠짐');
      ok((await api('GET', '/api/media?all=1')).some(m => m.url === u), '🖼 미디어 창에서 빠짐');
      await openControl();
      ok(await seen(`!!document.querySelector('#mbGrid') && ![...document.querySelectorAll('#mbGrid [data-url]')].some(e => e.dataset.url === ${JSON.stringify(u)})`), '운영 화면 미디어 배경 칸에 영상 자료 파일이 보임');
    } finally { await api('DELETE', '/api/items/' + it.id).catch(() => {}); }
    ok((await api('GET', '/api/media?bg=1')).some(m => m.url === u), '영상 자료를 지웠는데 미디어 배경 목록에 다시 안 나옴');
  });
  await check('📱 QR 주소: 윈도우의 가상 어댑터(WSL·VirtualBox·VPN)·169.254 보다 와이파이·랜 주소가 먼저 (의견: 윈도우 QR 접속 안 됨)', async () => {
    const { lanAddresses } = require(path.join(ROOT, 'lib', 'lan'));
    const v4 = (address, mac = 'aa:bb:cc:dd:ee:ff', internal = false) => [{ family: 'IPv4', address, mac, internal }];
    const got = lanAddresses({ 'Loopback Pseudo-Interface 1': v4('127.0.0.1', '00:00:00:00:00:00', true),
      '이더넷 2': v4('192.168.56.1', '0a:00:27:00:00:05'), 'vEthernet (WSL)': v4('172.29.80.1', '00:15:5d:01:02:03'),
      '이더넷 3': v4('169.254.10.7'), 'VPN': v4('10.8.0.2'), 'Wi-Fi': v4('192.168.0.23') });
    ok(got[0] === '192.168.0.23' && got.length === 5 && got[4] === '169.254.10.7', '주소 순서가 틀림: ' + JSON.stringify(got));
    ok(lanAddresses({ '이더넷': v4('10.0.0.5') })[0] === '10.0.0.5', '10.x 하나뿐인 교회에서 주소가 빠짐');
  });
  await check('🎤 프롬프터 글자 크기 조절 (목사님 요청): 키우고 줄이면 지금 가사·다음 가사가 같이 · 범위 밖은 자름 · 100이면 예전 그대로', async () => {
    await openControl();
    const it = await api('POST', '/api/items', { type: 'notice', title: '크기', slides: [{ text: '아멘' }, { text: '할렐루야' }] });
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    const px = async () => { await c.go(BASE + '/stage?nohint', 900); await sleep(500); return c.eval(`['.wc-st-cur', '.wc-st-next'].map(q => parseFloat(getComputedStyle(document.querySelector(q)).fontSize))`); };
    const base = await px();
    await api('PUT', '/api/settings', { stageSize: 150 });
    const big = await px();
    ok(base.every((v, i) => Math.abs(big[i] / v - 1.5) < 0.02), '150%가 적용 안 됨: ' + JSON.stringify({ base, big }));
    await api('PUT', '/api/settings', { stageSize: 10 });
    const small = await px();
    ok(Math.abs(small[0] / base[0] - 0.5) < 0.02, '아래 끝(50%)이 아님: ' + JSON.stringify({ base, small }));
    await api('PUT', '/api/settings', { stageSize: 100 });
    await openControl();
    ok(await seen(`document.querySelector('#stSizeVal')?.textContent === '100%'`), '조작 화면에 크기 표시가 없음');
    const row = await c.eval(`(() => { const r = document.querySelector('#stSizeRow'), t = r.querySelector('.grow'), b = document.querySelector('#stageMain'); return { row: r.offsetWidth, full: b.offsetWidth, label: t.offsetHeight }; })()`);
    ok(Math.abs(row.row - row.full) <= 2 && row.label < 30, '글자 크기 줄이 반 칸에 끼어 이름이 꺾임: ' + JSON.stringify(row));
    await c.eval(`(document.querySelector('#stBigger').click(), 1)`);
    ok(await seen(`document.querySelector('#stSizeVal').textContent === '110%'`), '＋ 단추가 안 됨');
    await c.eval(`(document.querySelector('#stSizeVal').click(), 1)`);
    ok(await seen(`document.querySelector('#stSizeVal').textContent === '100%'`), '숫자를 눌러도 100%로 안 돌아옴');
    await api('DELETE', '/api/items/' + it.id); noErr();
  });
  await check('🔊 프롬프터에만 띄운 영상의 소리: 영상 자료(프롬프터만 체크)는 프롬프터에서 남 · 예배당 것은 그대로 · 🎬 소리 선택 기억 (목사님 요청)', async () => {
    const src = fs.readFileSync(path.join(ROOT, 'public', 'render.js'), 'utf8');
    ok(/m === 'stage' \? \(!!y\.stage && !y\.tv && !y\.obs && y\.sound !== 'none'\)/.test(src), '프롬프터에만 띄운 영상의 소리 조건이 없음');
    ok(/function soUnblock/.test(src) && /addEventListener\('pointerdown', soUnblock\)/.test(src), '눌러서 소리 되살리기가 없음');
    const f = (await api('GET', '/api/media?all=1')).find(x => /\.(mp4|webm|mov)$/i.test(x.name));
    ok(f, '시험용 영상이 없음');
    const send = b => api('POST', '/api/stage', b).then(s => s.stageOnly);
    ok((await send({ src: f.url })).sound === false, '처음 값이 끔이 아님');
    await send({ sound: true });
    await send({ off: true });
    ok((await send({ src: f.url })).sound === true, '켠 소리를 기억하지 않음');
    await send({ sound: false });
    ok((await send({ src: f.url })).sound === false, '끈 것을 기억하지 않음');
    await send({ off: true });
  });
  await check('📖 말씀 탭의 장절 색·크기 (목사님 요청): 예배당·방송 따로 · 말씀에만 · 정하지 않으면 예전 그대로 · 창에 칸', async () => {
    const it = await api('POST', '/api/items', { type: 'bible', title: '장절 점검', slides: [{ text: '여호와는 나의 목자시니', ref: '시편 23:1' }] });
    const st0 = (await api('GET', '/api/state')).style;
    const get = (ref, body) => `(() => { const r = document.querySelector('#screen ${'${'}0}'); return r ? JSON.stringify({ c: getComputedStyle(r).color, k: +(parseFloat(getComputedStyle(r).fontSize) / parseFloat(getComputedStyle(document.querySelector('#screen ${'${'}1}')).fontSize)).toFixed(2) }) : 'null'; })()`.replace('${0}', ref).replace('${1}', body);
    const look = async (url, ref, body) => { await c.go(BASE + url, 1000); await sleep(500); return JSON.parse(await c.eval(get(ref, body))); };
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      const m0 = await look('/output?nohint', '.wc-ref', '.wc-text-main'), o0 = await look('/overlay', '.wc-ov-title', '.wc-ov-text');
      ok(Math.abs(m0.k - 0.6) < 0.03 && Math.abs(o0.k - 0.55) < 0.03, '기본 장절 크기가 예전과 다름: ' + JSON.stringify({ m0, o0 }));
      await api('PUT', '/api/style', { main: {}, overlay: {}, byType: { ...(st0.byType || {}), bible: { main: { refColor: '#00ff00', refSize: 100, refFont: 'serif' }, overlay: { refColor: '#ff0000', refSize: 80, refFont: 'monospace' } } } });
      const m1 = await look('/output?nohint', '.wc-ref', '.wc-text-main'), o1 = await look('/overlay', '.wc-ov-title', '.wc-ov-text');
      ok(m1.c === 'rgb(0, 255, 0)' && Math.abs(m1.k - 1) < 0.03, '예배당 장절 색·크기가 안 바뀜: ' + JSON.stringify(m1));
      ok(o1.c === 'rgb(255, 0, 0)' && Math.abs(o1.k - 0.8) < 0.03, '방송 장절 색·크기가 안 바뀜: ' + JSON.stringify(o1));
      // 장절 글꼴: 고르면 장절만 바뀜, '기본'('')으로 되돌리면 저장에서 빠짐
      const fam = async (url, sel) => { await c.go(BASE + url, 800); await sleep(400); return c.eval(`document.querySelector('#screen ${sel}').style.fontFamily`); };
      const f1 = await fam('/output?nohint', '.wc-ref'), f2 = await fam('/overlay', '.wc-ov-title');   // 뒤에 다국어 예비 글꼴이 붙음
      ok(f1.startsWith('serif,') && f2.startsWith('monospace,'), '장절 글꼴이 안 바뀜: ' + JSON.stringify([f1, f2]));
      const back = await api('PUT', '/api/style', { main: { refFont: 'serif' }, overlay: {}, byType: (await api('GET', '/api/state')).style.byType });
      ok(back.main.refFont === 'serif' && (await api('PUT', '/api/style', { main: { refFont: '' }, overlay: {}, byType: back.byType })).main.refFont === undefined, '기본으로 되돌리기가 안 됨');
      await openControl();
      await c.eval(`(openStyle(undefined, 'bible'), 1)`);
      ok(await seen(`document.querySelector('#m_refColor')?.value === '#00ff00' && document.querySelector('#m_refSize').value === '100' && document.querySelector('#o_refSize').value === '80' && !!document.querySelector('#m_refFont') && !!document.querySelector('#o_refFont')`), '말씀 탭에 장절 칸·저장한 값이 안 보임');
      noErr();
    } finally { await api('POST', '/api/live', { itemId: null }); await api('PUT', '/api/style', { main: {}, overlay: {}, byType: st0.byType || {} }); await api('DELETE', '/api/items/' + it.id); }
  });
  await check('🎨 내 모양에 정렬 담기 (목사님 요청: 전체를 한 번에): 모든 슬라이드에 적용 · 슬라이드에 정한 것이 먼저 · 정하지 않은 모양은 그대로 · 이상한 값은 버림', async () => {
    const bad = (await api('PUT', '/api/themes/my_alignbad', { name: 'x', align: 'x"', valign: 'up', textY: 'a' })).theme;
    ok(bad.align === undefined && bad.valign === undefined && bad.textY === undefined, '이상한 값을 받아들임: ' + JSON.stringify(bad));
    await api('DELETE', '/api/themes/my_alignbad');
    const th = (await api('PUT', '/api/themes/my_aligntop', { name: '위 왼쪽', align: 'left', valign: 'top', textY: 8 })).theme;
    ok(th.align === 'left' && th.valign === 'top' && th.textY === 8, '모양에 정렬이 저장 안 됨: ' + JSON.stringify(th));
    const it = await api('POST', '/api/items', { type: 'text', title: '모양 정렬 점검', theme: 'my_aligntop', slides: [{ text: '하나' }, { text: '둘' }, { text: '셋', valign: 'bottom', align: 'right' }] });
    const m = `(() => { const w = document.querySelector('#screen .wc-textwrap'); if (!w) return 'null'; return [w.style.justifyContent, w.style.textAlign, w.style.top].join('|'); })()`;
    try {
      await c.go(BASE + '/output?nohint', 1000);
      const seenAt = [];
      for (const index of [0, 1, 2]) { await api('POST', '/api/live', { itemId: it.id, index }); await sleep(700); seenAt.push(await c.eval(m)); }
      ok(seenAt[0] === seenAt[1] && seenAt[0].startsWith('flex-start|left|') && seenAt[0].split('|')[2], '모든 슬라이드에 적용이 안 됨: ' + JSON.stringify(seenAt));
      ok(seenAt[2].startsWith('flex-end|right|'), '슬라이드에 정한 정렬이 먼저가 아님: ' + JSON.stringify(seenAt));
      await openControl();
      await c.eval(`(openThemeEditor('my_aligntop'), 1)`);
      ok(await seen(`document.querySelector('#tmAlign')?.value === 'left' && document.querySelector('#tmValign').value === 'top' && document.querySelector('#tmTextY').value === '8'`), '모양 고치기 창에 저장된 정렬이 안 보임');
      noErr();
    } finally { await api('POST', '/api/live', { itemId: null }); await api('DELETE', '/api/items/' + it.id); await api('DELETE', '/api/themes/my_aligntop'); }
  });
  await check('↕ 슬라이드마다 위·가운데·아래와 세로 미세 조정 (목사님 요청): 그 슬라이드만 · 저장 · 빠른 수정 칸 · 이상한 값은 버림', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '세로 정렬 점검', slides: [{ text: '위로', valign: 'top', ny: 10 }, { text: '그대로' }] });
    const bad = await api('POST', '/api/items', { type: 'text', title: '이상한 세로값', slides: [{ text: 'x', valign: '"><b>', ny: 999 }, { text: 'y', ny: '1;x' }] });
    ok(bad.slides[0].valign === undefined && bad.slides[0].ny === 30 && bad.slides[1].ny === undefined, '이상한 값을 받아들임: ' + JSON.stringify(bad.slides));
    await api('DELETE', '/api/items/' + bad.id);
    const m = `(() => { const s = document.querySelector('#screen'), w = s && s.querySelector('.wc-textwrap'); if (!w) return 'null';
      return JSON.stringify({ jc: w.style.justifyContent, move: +((new DOMMatrix(getComputedStyle(w).transform === 'none' ? undefined : getComputedStyle(w).transform)).m42 / w.parentElement.clientHeight * 100).toFixed(1) }); })()`;
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 1 });
      await c.go(BASE + '/output?nohint', 1000);
      const plain = JSON.parse(await c.eval(m));
      await api('POST', '/api/live', { itemId: it.id, index: 0 }); await sleep(700);
      const own = JSON.parse(await c.eval(m));
      ok(own.jc === 'flex-start' && Math.abs(own.move - 10) < 0.5, '위 정렬·10% 내림이 안 됨: ' + JSON.stringify(own));
      ok(plain.move === 0 && plain.jc !== 'flex-start', '정하지 않은 슬라이드까지 바뀜: ' + JSON.stringify(plain));
      await openControl();
      ok(await seen(`S.items.some(i => i.id === ${JSON.stringify(it.id)})`), '자료가 운영 화면에 안 들어옴');
      await c.eval(`(quickEdit(item(${JSON.stringify(it.id)}), item(${JSON.stringify(it.id)}).slides[1]), 1)`);
      ok(await seen(`!!document.querySelector('#qeFmt [data-f=valign]') && !!document.querySelector('#qeFmt [data-f=ny]')`), '빠른 수정 창에 세로 정렬 칸이 없음');
      const start = await c.eval(`(() => { const e = document.querySelector('#qeFmt [data-f=ny]'); e.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); const v = e.value; e.value = '-5'; document.querySelector('#qeFmt [data-f=valign]').value = 'bottom'; document.querySelector('#qeSave').click(); return v; })()`);
      ok(start === '0', '빈 미세 칸이 0에서 시작하지 않음: ' + start);
      const g = await until(async () => { const x = (await api('GET', '/api/state')).items.find(i => i.id === it.id); return x.slides[1].valign === 'bottom' && x; });
      ok(g && g.slides[1].ny === -5 && g.slides[0].ny === 10, '저장이 안 됨: ' + JSON.stringify(g && g.slides));
      noErr();
    } finally { await api('POST', '/api/live', { itemId: null }); await api('DELETE', '/api/items/' + it.id); }
  });
  await check('🔠 슬라이드마다 정렬·글자 크기·첫 줄/나머지 줄 크기 (사용자 의견: 대표기도 / 김민지 권사) · 정하지 않은 슬라이드는 그대로 · 빠른 수정 창에서 고치고 빈칸이면 지움', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '슬라이드 모양 점검', slides: [{ text: '대표기도\n김민지 권사', align: 'left', tsize: 150, h1: 120, h2: 70 }, { text: '그대로\n둘째 줄' }] });
    // 웹 편집기에서 온 이상한 값은 버림 (따옴표로 운영 화면 HTML을 깨뜨리지 못하게)
    const bad = await api('POST', '/api/items', { type: 'text', title: '이상한 값', slides: [{ text: 'x', align: 'x" onmouseover="1', tsize: '"><b>', h1: 999, h2: -5 }] });
    ok(bad.slides[0].align === undefined && bad.slides[0].tsize === undefined && bad.slides[0].h1 === 300 && bad.slides[0].h2 === 20, '이상한 정렬·크기 값을 받아들임: ' + JSON.stringify(bad.slides[0]));
    await api('DELETE', '/api/items/' + bad.id);
    const m = `(() => { const w = document.querySelector('#screen .wc-textwrap'), t = document.querySelector('#screen .wc-text-main'); if (!w || !t) return 'null';
      const f = e => e ? parseFloat(getComputedStyle(e).fontSize) : 0, a = t.querySelector('.wc-head, .wc-l1'), b = t.querySelector('.wc-sub, .wc-l2');
      return JSON.stringify({ al: w.style.textAlign, fs: f(t), r1: a ? +(f(a) / f(t)).toFixed(2) : 0, r2: b ? +(f(b) / f(t)).toFixed(2) : 0 }); })()`;
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 1 });
      await c.go(BASE + '/output?nohint', 1000);
      const plain = JSON.parse(await c.eval(m));
      await api('POST', '/api/live', { itemId: it.id, index: 0 }); await sleep(700);
      const own = JSON.parse(await c.eval(m));
      ok(own.al === 'left', '이 슬라이드만 왼쪽 정렬이 안 됨: ' + JSON.stringify(own));
      ok(Math.abs(own.fs / plain.fs - 1.5) < 0.05, '글자 크기 150%가 아님: ' + JSON.stringify({ own, plain }));
      ok(Math.abs(own.r1 - 1.2) < 0.03 && Math.abs(own.r2 - 0.7) < 0.03, '첫 줄 120%·나머지 줄 70%가 아님: ' + JSON.stringify(own));
      ok(plain.al !== 'left' || (await api('GET', '/api/state')).style.main.align === 'left', '정하지 않은 슬라이드까지 바뀜: ' + JSON.stringify(plain));
      // 빠른 수정 창: 둘째 슬라이드를 오른쪽·80% 로, 첫 슬라이드의 크기 칸을 비우면 지워짐
      await openControl();
      ok(await seen(`S.items.some(i => i.id === ${JSON.stringify(it.id)})`), '자료가 운영 화면에 안 들어옴');
      await c.eval(`(quickEdit(item(${JSON.stringify(it.id)}), item(${JSON.stringify(it.id)}).slides[1]), 1)`);
      ok(await seen(`!!document.querySelector('#qeFmt [data-f=align]') && !!document.querySelector('#qeFmt [data-f=h2]')`), '빠른 수정 창에 정렬·글자 크기 칸이 없음');
      await c.eval(`(() => { const q = s => document.querySelector('#qeFmt ' + s); q('[data-f=align]').value = 'right'; q('[data-f=tsize]').value = '80'; document.querySelector('#qeSave').click(); return 1; })()`);
      let g = await until(async () => { const x = (await api('GET', '/api/state')).items.find(i => i.id === it.id); return x.slides[1].align === 'right' && x; });
      ok(g && g.slides[1].tsize === 80 && g.slides[1].h1 === undefined, '빠른 수정에서 정렬·크기가 저장되지 않음: ' + JSON.stringify(g && g.slides[1]));
      await c.eval(`(quickEdit(item(${JSON.stringify(it.id)}), item(${JSON.stringify(it.id)}).slides[0]), 1)`);
      ok(await seen(`document.querySelector('#qeFmt [data-f=tsize]')?.value === '150'`), '빠른 수정 창에 저장된 크기가 안 보임');
      await c.eval(`(() => { document.querySelector('#qeFmt [data-f=tsize]').value = ''; document.querySelector('#qeFmt [data-f=align]').value = ''; document.querySelector('#qeSave').click(); return 1; })()`);
      g = await until(async () => { const x = (await api('GET', '/api/state')).items.find(i => i.id === it.id); return x.slides[0].tsize === undefined && x; });
      ok(g && g.slides[0].align === undefined && g.slides[0].h1 === 120, '빈칸으로 지운 값이 남거나 다른 값까지 지워짐: ' + JSON.stringify(g && g.slides[0]));
      noErr();
    } finally {
      await api('POST', '/api/live', { itemId: null }).catch(() => {});
      await api('DELETE', '/api/items/' + it.id).catch(() => {});
    }
  });
  await check('🔠 빈 글자 크기 칸에서 ▼ 키·▼ 단추를 누르면 100→95→90 (사용자 의견: 바로 30·20으로 뛰던 것) · ▲는 105 · 칸을 눌러 숫자를 쓰는 것은 그대로', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '크기 화살표 점검', slides: [{ text: '빈칸 점검' }] });
    try {
      await openControl();
      ok(await seen(`S.items.some(i => i.id === ${JSON.stringify(it.id)})`), '자료가 운영 화면에 안 들어옴');
      const open = async () => { await c.eval(`(closeDlg(), quickEdit(item(${JSON.stringify(it.id)}), item(${JSON.stringify(it.id)}).slides[0]), 1)`); ok(await seen(`document.querySelector('#qeFmt [data-f=h2]')?.value === ''`), '빈 크기 칸이 안 보임'); await sleep(250); };   // 창이 글자 칸에 커서를 놓은 뒤에
      const press = async (f, key, code) => {
        await c.eval(`(document.querySelector('#qeFmt [data-f=${f}]').focus(), 1)`);
        ok(await seen(`document.activeElement === document.querySelector('#qeFmt [data-f=${f}]')`), f + ' 칸에 들어가지 못함'); await sleep(100);
        for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code });
        await sleep(80);
        return c.eval(`document.querySelector('#qeFmt [data-f=${f}]').value`);
      };
      await open();
      let v = [await press('tsize', 'ArrowDown', 40), await press('tsize', 'ArrowDown', 40)];
      ok(v[0] === '95' && v[1] === '90', '글자 크기 ▼ 키가 100→95→90 이 아님: ' + v.join('→'));
      v = [await press('h2', 'ArrowDown', 40), await press('h1', 'ArrowUp', 38)];
      ok(v[0] === '95' && v[1] === '105', '나머지 줄 ▼ / 첫 줄 ▲ 가 95 / 105 가 아님: ' + v.join(' / '));
      // ▼ 단추(칸 오른쪽 아래)를 마우스로 누름
      await open();
      const r = JSON.parse(await c.eval(`(() => { const e = document.querySelector('#qeFmt [data-f=tsize]'); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return JSON.stringify({ x: b.right - 7, y: b.bottom - 4, tx: b.left + 8, ty: b.top + b.height / 2 }); })()`));
      for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await sleep(150);
      // 시험용 브라우저(창 없음)는 ▲▼ 단추로 숫자를 바꾸지 않음 → 누르는 순간 100에서 시작하는지까지만 봄 (실제 크롬에서는 이어서 95)
      v = await c.eval(`document.querySelector('#qeFmt [data-f=tsize]').value`);
      ok(v === '100' || v === '95', '▼ 단추를 누를 때 100에서 시작하지 않음: ' + v);
      // 글자 칸을 눌러 숫자를 쓰면 그 숫자만 (100이 미리 들어가지 않음)
      await open();
      for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: r.tx, y: r.ty, button: 'left', clickCount: 1 });
      await sleep(100);
      ok(await c.eval(`document.activeElement === document.querySelector('#qeFmt [data-f=tsize]') && document.activeElement.value === ''`), '글자 칸을 누르자 100이 미리 들어감');
      await c.send('Input.insertText', { text: '80' }); await sleep(80);
      v = await c.eval(`document.querySelector('#qeFmt [data-f=tsize]').value`);
      ok(v === '80', '숫자를 쓰면 80 이 아님: ' + v);
      await c.eval(`(closeDlg(), 1)`);
      noErr();
    } finally { await api('DELETE', '/api/items/' + it.id).catch(() => {}); }
  });
  await check('⤡ 그림 크기 % 직접 넣기 (사용자 의견: 57%처럼 다른 자료와 똑같이) · 넣은 크기로 저장', async () => {
    const media = await api('GET', '/api/media');
    const pic = media.find(m => /\.(png|jpe?g|webp)$/i.test(m.name)) || media[0];
    const it = await api('POST', '/api/items', { type: 'score', title: '크기 % 점검', slides: [{ bg: pic.url, fit: 'contain' }], place: true });
    try {
      await openControl();
      await c.eval(`(openResize(item(${JSON.stringify(it.id)}), item(${JSON.stringify(it.id)}).slides[0]), 1)`);
      ok(await seen(`!!document.querySelector('#rzPct')`), '그림 크기 창에 % 칸이 없음');
      await c.eval(`(() => { const e = document.querySelector('#rzPct'); e.value = '57'; e.dispatchEvent(new Event('input')); return 1; })()`);
      ok(await seen(`document.querySelector('#rzInfo').textContent.includes('가로 57%')`), '57%를 넣어도 크기가 안 바뀜: ' + await c.eval(`document.querySelector('#rzInfo').textContent`));
      await c.eval(`(document.querySelector('#rzSave').click(), 1)`);
      const b = await until(async () => (await api('GET', '/api/state')).items.find(x => x.id === it.id)?.slides[0].box, 5000);
      ok(b && Math.round(b.w) === 57 && b.x >= 0 && b.x + b.w <= 100.01, '57%로 저장되지 않음: ' + JSON.stringify(b));
      noErr();
    } finally { await api('DELETE', '/api/items/' + it.id).catch(() => {}); }
  });
  await check('📺 유튜브·내 영상 크기·자리: 예배당 화면에서 오른쪽 위 등 구석에 작게(크기 %) · 뒤로 슬라이드가 보임 · 다음 영상에도 그대로 · 화면 가득으로 되돌림 · 방송·프롬프터는 화면 가득 (사용자 의견)', async () => {
    const vids = (await api('GET', '/api/media')).filter(m => /\.mp4$/i.test(m.url));
    ok(vids.length >= 2, '시험용 영상이 없음');
    const it = await api('POST', '/api/items', { type: 'song', title: '영상 자리 점검', slides: [{ text: '뒤에 보이는 가사' }] });
    const box = `(() => { const s = document.querySelector('#screen').getBoundingClientRect(), y = document.querySelector('#screen .wc-yt .wc-yt-in'); if (!y) return 'null'; const r = y.getBoundingClientRect();
      return JSON.stringify({ w: +(r.width / s.width).toFixed(3), top: +((r.top - s.top) / s.height).toFixed(3), right: +((s.right - r.right) / s.width).toFixed(3), text: !!document.querySelector('#screen .wc-text-main') }); })()`;
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      await api('POST', '/api/live', { yt: { file: vids[0].url } });
      let s = await api('POST', '/api/live', { yt: { place: 'tr', psz: 30 } });
      ok(s.live.yt.place === 'tr' && s.live.yt.psz === 30, '크기·자리가 저장 안 됨: ' + JSON.stringify(s.live.yt));
      await c.go(BASE + '/output?nohint', 1500);
      let r = JSON.parse(await c.eval(box));
      ok(r && Math.abs(r.w - 0.30) < 0.01 && r.top < 0.06 && r.right < 0.04 && r.text, '오른쪽 위 30%가 아니거나 뒤 슬라이드가 없음: ' + JSON.stringify(r));
      s = await api('POST', '/api/live', { yt: { psz: 99 } });
      ok(s.live.yt.psz === 60, '크기 범위를 막지 않음: ' + s.live.yt.psz);
      s = await api('POST', '/api/live', { yt: { file: vids[1].url } });
      ok(s.live.yt.place === 'tr' && s.live.yt.psz === 60, '다음 영상에 크기·자리가 이어지지 않음: ' + JSON.stringify(s.live.yt));
      await c.go(BASE + '/stage?nohint', 1200);
      ok(await c.eval(`!(document.querySelector('#screen .wc-yt .wc-yt-in')?.getAttribute('style') || '')`), '프롬프터 영상이 화면 가득이 아님');
      await api('POST', '/api/live', { yt: { place: 'full' } });
      await c.go(BASE + '/output?nohint', 1200);
      r = JSON.parse(await c.eval(box));
      ok(r && r.w > 0.99, '화면 가득으로 안 돌아옴: ' + JSON.stringify(r));
      await openControl();
      await c.eval(`(document.querySelector('#ytBox').open = true, 1)`);
      ok(await seen(`document.querySelector('#ytPlace')?.value === 'full'`), '운영 화면 영상 칸에 크기·자리가 없음');
      noErr();
    } finally {
      await api('POST', '/api/live', { yt: null });
      await api('DELETE', '/api/items/' + it.id).catch(() => {});
    }
  });
  await check('🖼 연결이 안 될 때(그림 안내): /help 쪽이 열림 · 그림(SVG)·일곱 가지 문제(줄인 PPT 둘레 · 🎤 마이크 끄기 · ⏺ 녹화 안내 포함) · 운영 화면 ❓·🚦 창·휴대폰 리모컨에서 연결', async () => {
    const r = await fetch(BASE + '/help');
    const html = await r.text();
    ok(r.status === 200 && /no-store/.test(r.headers.get('cache-control') || ''), '/help 가 안 열림: ' + r.status);
    ok((html.match(/<svg /g) || []).length >= 3 && ['id="tv"', 'id="wifi"', 'id="obs"', 'id="sound"', 'id="yt"', 'id="mac"', 'id="around"', '줄인 그림 둘레 배경', '모든 장에 같게', '음악이 방송에 나갈 때 마이크 잠시 끄기', '방송하면서 이 컴퓨터에도 녹화'].every(x => html.includes(x)), '그림 안내 내용이 모자람');
    await openControl();
    ok(await seen(`document.querySelector('#helpBtn')?.getAttribute('href') === '/help'`), '운영 화면에 ❓ 단추가 없음');
    await c.go(BASE + '/help', 800);
    ok(await seen(`document.querySelectorAll('main section').length === 7`), '/help 화면이 안 그려짐');
    const rm = await (await fetch(BASE + '/remote')).text();
    ok(rm.includes('href="/help"'), '휴대폰 리모컨에 그림 안내 연결이 없음');
    noErr();
  });
  await check('↶ 되돌리기·↷ 다시 하기: 자료 고치기·지우기를 되돌림 · 운영 화면 ⌘Z · 다시 하기 · 2초 안의 잇단 고치기는 한 번으로 · 송출은 되돌리기에 안 쌓임', async () => {
    const it = await api('POST', '/api/items', { type: 'song', title: '되돌리기 점검', slides: [{ text: '하나' }, { text: '둘' }] });
    const title = async () => (await api('GET', '/api/state')).items.find(i => i.id === it.id)?.title;
    try {
      // 화면(예배당·OBS 등)으로 가는 알림에는 자료 제목을 싣지 않음 (운영 화면이 GET /api/undo 로 받음)
      const WS = require('ws'); const got = [];
      const sock = new WS(BASE.replace('http', 'ws') + '/ws'); sock.on('message', d => { try { const m = JSON.parse(d); if (m.type === 'undo') got.push(m); } catch {} });
      await new Promise(r => sock.on('open', r));
      await api('PUT', '/api/items/' + it.id, { title: '바꾼 제목' });
      await sleep(300); sock.close();
      ok(got.length && got.every(m => !JSON.stringify(m).includes('되돌리기 점검') && !('undoLabel' in m)), '되돌리기 알림에 자료 제목이 실림: ' + JSON.stringify(got));
      let u = await api('GET', '/api/undo');
      ok(u.undo > 0 && /자료 고치기/.test(u.undoLabel), '고친 것이 되돌리기에 없음: ' + JSON.stringify(u));
      let r = await api('POST', '/api/undo');
      ok(r.ok && await title() === '되돌리기 점검', '되돌리기가 안 됨: ' + await title());
      r = await api('POST', '/api/redo');
      ok(r.ok && await title() === '바꾼 제목', '다시 하기가 안 됨: ' + await title());
      // 지우기 → 운영 화면에서 ⌘Z
      await api('DELETE', '/api/items/' + it.id);
      ok(await title() === undefined, '지우기가 안 됨');
      await openControl();
      ok(await seen(`!!document.querySelector('#undoBtn') && !document.querySelector('#undoBtn').disabled`), '↶ 되돌리기 단추가 없거나 꺼져 있음');
      await c.eval(`(document.activeElement && document.activeElement.blur && document.activeElement.blur(), dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', metaKey: true, bubbles: true })), 1)`);
      for (let i = 0; i < 15 && await title() === undefined; i++) await sleep(200);
      ok(await title() === '바꾼 제목', '⌘Z 로 지운 자료가 돌아오지 않음');
      // 송출은 되돌리기에 안 쌓임
      const n0 = (await api('GET', '/api/undo')).undo;
      await api('POST', '/api/live', { itemId: it.id, index: 1 });
      ok((await api('GET', '/api/undo')).undo === n0, '송출이 되돌리기에 쌓임');
      // 2초 안에 같은 자료를 잇달아 고치면 한 번
      await api('PUT', '/api/items/' + it.id, { title: '가' }); await api('PUT', '/api/items/' + it.id, { title: '가나' });
      ok((await api('GET', '/api/undo')).undo === n0 + 1, '잇단 고치기가 여러 번으로 쌓임');
      await api('POST', '/api/undo');
      ok(await title() === '바꾼 제목', '잇단 고치기를 한 번에 되돌리지 못함: ' + await title());
    } finally { await api('DELETE', '/api/items/' + it.id, undefined, { allowFail: true }); }
    noErr();
  });
  await check('🔄 OBS 자막 새로고침: 화면 파일은 캐시에 안 남김 · 단추를 누르면 방송 자막 화면이 새로고침 · OBS WebSocket 을 켜면 연결될 때마다 이 프로그램 자막 소스만 캐시 없이 새로고침 · 틀린 비밀번호 안내 · 비밀번호는 화면에 안 보냄', async () => {
    for (const u of ['/overlay', '/output', '/render.js', '/render.css', '/app.js']) {
      const h = (await fetch(BASE + u)).headers.get('cache-control') || '';
      ok(/no-store/.test(h), `${u} 가 캐시에 남을 수 있음: ${h}`);
    }
    // 열려 있는 방송 자막 화면에 새로고침 신호 (OBS WebSocket 꺼져 있을 때)
    await c.go(BASE + '/overlay', 1200);
    await c.eval(`(window.__mark = 1, 1)`);
    let r = await api('POST', '/api/obs/refresh');
    ok(r.ok && r.obs === null, '새로고침 응답이 이상함: ' + JSON.stringify(r));
    await sleep(1500);
    ok(await seen(`window.__mark === undefined`), '방송 자막 화면이 새로고침되지 않음');
    // 가짜 OBS (OBS WebSocket 5.x, 비밀번호 있음)
    const { WebSocketServer } = require('ws');
    const obsws = require(path.join(ROOT, 'lib', 'obsws'));
    const PW = 'test-pw-123', salt = 'salt1', challenge = 'ch1', pressed = [];
    const fake = new WebSocketServer({ port: 0 });
    fake.on('connection', ws => {
      ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1, authentication: { salt, challenge } } }));
      ws.on('message', raw => {
        const m = JSON.parse(raw);
        if (m.op === 1) {
          if (m.d.authentication === obsws.authFor(PW, { salt, challenge })) ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
          else ws.close(4009, 'Authentication failed.');
          return;
        }
        if (m.op !== 6) return;
        const { requestType: t, requestId, requestData: q } = m.d;
        let data = {};
        if (t === 'GetInputList') data = { inputs: [{ inputName: '예배 자막' }, { inputName: '다른 웹' }, { inputName: '다른 포트' }] };
        if (t === 'GetInputSettings') data = { inputSettings: { url: { '예배 자막': `http://localhost:${PORT}/overlay`, '다른 웹': 'https://example.com/overlay', '다른 포트': 'http://localhost:1234/overlay' }[q.inputName] } };
        if (t === 'PressInputPropertiesButton') pressed.push(q.inputName + ':' + q.propertyName);
        ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: true, code: 100 }, responseData: data } }));
      });
    });
    await new Promise(res => fake.on('listening', res));
    const op = fake.address().port;
    try {
      let w = await api('PUT', '/api/obsws', { on: true, port: op, pw: 'wrong' });
      for (let i = 0; i < 30 && !w.error; i++) { await sleep(200); w = await api('GET', '/api/obsws'); }
      ok(!w.connected && /비밀번호가 틀립니다/.test(w.error), '틀린 비밀번호 안내가 없음: ' + JSON.stringify(w));
      ok(!pressed.length, '비밀번호가 틀렸는데 새로고침함');
      w = await api('PUT', '/api/obsws', { pw: PW });
      for (let i = 0; i < 30 && !w.connected; i++) { await sleep(200); w = await api('GET', '/api/obsws'); }
      ok(w.connected, 'OBS와 연결되지 않음: ' + JSON.stringify(w));
      for (let i = 0; i < 20 && !pressed.length; i++) await sleep(100);
      ok(pressed.length === 1 && pressed[0] === '예배 자막:refreshnocache', '연결되자마자 이 프로그램 자막 소스만 새로고침하지 않음: ' + JSON.stringify(pressed));
      w = await api('GET', '/api/obsws');
      ok(JSON.stringify(w.refreshed) === '["예배 자막"]', '새로고침한 소스 이름이 다름: ' + JSON.stringify(w));
      const st = await api('GET', '/api/state');
      ok(st.settings.obsWs?.hasPw === true && !('pw' in st.settings.obsWs) && !JSON.stringify(st).includes(PW), '비밀번호가 화면으로 나감');
      r = await api('POST', '/api/obs/refresh');
      ok(r.obs?.ok && r.obs.refreshed.join() === '예배 자막' && pressed.length === 2, '단추로 OBS 새로고침이 안 됨: ' + JSON.stringify(r) + ' ' + pressed.length);
      // OBS를 껐다 켜서 다시 연결되면 또 새로고침
      for (const cl of fake.clients) cl.terminate();
      for (let i = 0; i < 50 && pressed.length < 3; i++) await sleep(300);
      ok(pressed.length === 3, 'OBS와 다시 연결되었을 때 새로고침하지 않음: ' + pressed.length);
    } finally {
      await api('PUT', '/api/obsws', { on: false, pw: '' });
      fake.close();
    }
    noErr();
  });
  await check('📜 성경 말씀 두루마리: 기본은 예전 모양(두루마리 없음) · 자료마다 📜 두루마리를 고르면 펼친 두루마리 위에 먹색 글자·구절, 방송 자막도 두루마리 바 · 🎨 말씀 탭에서 켜면 모든 말씀 · 찬양은 그대로', async () => {
    const it = await api('POST', '/api/items', { type: 'bible', title: '점검 말씀', slides: [{ text: '점검용 첫 줄\n둘째 줄', ref: '점검 1:1' }] });
    const song = await api('POST', '/api/items', { type: 'song', title: '점검 두루마리 찬양', slides: [{ text: '점검 가사' }] });
    const st0 = (await api('GET', '/api/state')).style;
    const tvPaper = async () => { await api('POST', '/api/live', { itemId: it.id, index: 0 }); await c.go(BASE + '/output?nohint', 1000); return c.eval(`!!document.querySelector('.wc-paper')`); };
    const ovScroll = async () => { await c.go(BASE + '/overlay', 1000); return c.eval(`!!document.querySelector('.wc-ov.wc-ov-scroll')`); };
    try {
      // 기본: 두루마리 없음 (예전 모양)
      ok(!(await tvPaper()) && await c.eval(`!!document.querySelector('.wc-textwrap')`), '처음 만든 말씀에 두루마리가 나옴 (기본은 없어야)');
      ok(!(await ovScroll()), '처음 만든 말씀의 방송 자막이 두루마리');
      // 이 자료만 📜 두루마리
      await api('PUT', '/api/items/' + it.id, { scroll: 'on' });
      ok(await tvPaper(), "자료를 '두루마리'로 골랐는데 두루마리가 아님");
      const m = JSON.parse(await c.eval(`(() => { const L = [...document.querySelectorAll('#screen > .wc-layer')].pop(); const p = L && L.querySelector('.wc-paper'); const t = p && p.querySelector('.wc-text-main');
        return JSON.stringify({ rods: L ? L.querySelectorAll('.wc-rod').length : 0, color: t && getComputedStyle(t).color, ref: p && p.querySelector('.wc-ref')?.textContent, txt: t && t.textContent }); })()`));
      ok(m.rods === 2 && m.ref === '점검 1:1' && /첫 줄/.test(m.txt), '두루마리 모양이 이상함: ' + JSON.stringify(m));
      ok(m.color === 'rgb(58, 36, 16)', '두루마리 글자가 먹색이 아님: ' + m.color);
      ok(await ovScroll(), '방송 자막이 두루마리 바가 아님');
      // 찬양은 그대로
      await api('POST', '/api/live', { itemId: song.id, index: 0 });
      await c.go(BASE + '/output?nohint', 1000);
      ok(await seen(`!document.querySelector('.wc-paper') && !!document.querySelector('.wc-textwrap')`), '찬양에도 두루마리가 나옴');
      // 🎨 자막 스타일 → 말씀 탭에서 켜면 '설정 따르기' 말씀은 모두 두루마리, '기존 모양'으로 고른 자료는 그대로
      await api('PUT', '/api/style', { ...st0, byType: { ...(st0.byType || {}), bible: { main: { scroll: true }, overlay: { scroll: true } } } });
      await api('PUT', '/api/items/' + it.id, { scroll: '' });
      ok(await tvPaper() && await ovScroll(), '말씀 탭에서 켰는데 두루마리가 아님');
      await api('PUT', '/api/items/' + it.id, { scroll: 'off' });
      ok(!(await tvPaper()) && !(await ovScroll()), "자료를 '기존 모양'으로 골랐는데 두루마리가 나옴");
      const bad = await api('PUT', '/api/items/' + it.id, { scroll: '<x>' });
      ok(bad.scroll === '', '이상한 배경 값이 저장됨: ' + bad.scroll);
      await api('PUT', '/api/style', { ...st0, byType: st0.byType || {} });
      await api('PUT', '/api/items/' + it.id, { scroll: 'off' });
      // 운영 화면: ✎ 편집 창의 '말씀 배경' 칸 · ＋ 성경 창은 처음에 '기존 모양'
      await openControl();
      const ui = JSON.parse(await c.eval(`(async () => {
        try { localStorage.removeItem('wc-bible-scroll'); } catch {}
        openItemEditor('${it.id}'); await new Promise(r => setTimeout(r, 300));
        const sel = document.querySelector('#eScroll'); const r = { edit: !!sel && !sel.classList.contains('hidden') && sel.value };
        closeDlg();
        const sg = S.items.find(i => i.type === 'song'); openItemEditor(sg.id); await new Promise(r => setTimeout(r, 300));
        r.songHidden = document.querySelector('#eScroll').classList.contains('hidden'); closeDlg();
        r.pick = bibleScrollPick();
        document.querySelector('#newBible')?.click(); await new Promise(r => setTimeout(r, 400));
        const cb = document.querySelector('#bScroll'); r.box = !!cb && cb.type === 'checkbox' && !cb.checked && /두루마리 보이기/.test(cb.parentElement.textContent); closeDlg();
        return JSON.stringify(r); })()`));
      ok(ui.edit === 'off' && ui.songHidden, '편집 창의 말씀 배경 칸이 이상함: ' + JSON.stringify(ui));
      ok(ui.pick === 'off', '＋ 성경 창의 처음 선택이 기존 모양이 아님: ' + ui.pick);
      ok(ui.box, '＋ 성경 창에 「📜 말씀 두루마리 보이기」 체크 칸이 없거나 처음부터 켜져 있음');
    } finally {
      await api('PUT', '/api/style', { ...st0, byType: st0.byType || {} });
      await api('DELETE', '/api/items/' + it.id); await api('DELETE', '/api/items/' + song.id);
    }
    noErr();
  });
  await check('▶ 유튜브 영상: 예배당 화면에 유튜브 자막(CC·자동 생성 자막)이 나오지 않음', async () => {
    await api('POST', '/api/live', { yt: null });
    await c.go(BASE + '/output?nohint', 1200);
    // 진짜 유튜브 대신 가짜 플레이어: 무엇으로 만들고, 자막 기능을 내리는지 기록
    await c.eval(`(window.__yt = { vars: null, unload: [], ev: null }, window.YT = { Player: function (el, o) {
      __yt.vars = o.playerVars; __yt.ev = o.events;
      Object.assign(this, { unloadModule: m => __yt.unload.push(m), setOption() {}, getDuration: () => 60, getPlayerState: () => -1, getCurrentTime: () => 0,
        playVideo() {}, pauseVideo() {}, seekTo() {}, mute() {}, unMute() {}, isMuted: () => true, setVolume() {}, destroy() {} });
    } }, 1)`);
    await api('POST', '/api/live', { yt: { open: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' } });
    await sleep(1200);
    const r = JSON.parse(await c.eval(`(() => { const e = __yt.ev; if (!e) return JSON.stringify({ none: true });
      e.onReady?.(); const a = __yt.unload.length; __yt.unload = []; e.onApiChange?.(); const b = __yt.unload.length;
      return JSON.stringify({ cc: __yt.vars?.cc_load_policy, ready: a, api: b, hasApi: typeof e.onApiChange }); })()`));
    ok(!r.none, '예배당 화면이 유튜브 플레이어를 만들지 않음');
    ok(r.cc === 0, '유튜브 자막을 기본으로 끄지 않음: ' + JSON.stringify(r));
    ok(r.ready > 0 && r.hasApi === 'function' && r.api > 0, '자막 기능이 불려 와도 내리지 않음: ' + JSON.stringify(r));
    await api('POST', '/api/live', { yt: null }); noErr();
  });
  await check('▶ 영상 미리보기에 재생 시간 ·예배당 화면이 못 틀면 운영 화면에 ⚠ 알림 · 화면에서는 내림 · ▶ 다시 누르면 다시 시도', async () => {
    const vid = (await api('GET', '/api/media')).find(m => /\.mp4$/i.test(m.url));
    await api('POST', '/api/live', { yt: { file: vid.url } });
    await api('POST', '/api/live', { yt: { playing: false } }); await api('POST', '/api/live', { yt: { seek: 65 } });
    await openControl(); await sleep(1500);
    const tag = () => c.eval(`document.querySelector('#pvMain .wc-yt-thumb > span')?.textContent || ''`);
    let t = await tag();
    ok(/^⏸ 내 영상 1:05( \/ [\d:]+)?$/.test(t), '미리보기에 재생 시간이 없음: ' + t);
    await api('POST', '/api/live', { yt: { playing: true } }); await sleep(2600);
    t = await tag();
    ok(/^▶ 내 영상 1:0[6-9]/.test(t), '재생 중인데 미리보기 시간이 흐르지 않음: ' + t);
    await api('POST', '/api/live', { yt: null });
    // 열 수 없는 영상 파일 → 예배당 화면이 알려 줌
    const fd = new FormData(); fd.append('files', new Blob([new Uint8Array(4000).fill(7)], { type: 'video/mp4' }), '깨진영상.mp4');
    const up = await (await fetch(BASE + '/api/media', { method: 'POST', body: fd, headers: { Origin: BASE } })).json();
    const bad = up[0].url;
    await api('POST', '/api/live', { yt: { file: bad } });
    const out = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-yterr-')), 9342);
    try {
    await out.go(BASE + '/output?nohint', 800);
    let y = null;
    for (let i = 0; i < 20; i++) { await sleep(300); y = (await api('GET', '/api/state')).live.live.yt; if (y?.error) break; }
    ok(y?.error === 'file' && !y.playing, '못 튼 영상이 표시되지 않음: ' + JSON.stringify(y));
    await sleep(500);
    ok(!(await out.eval(`!!document.querySelector('#screen > .wc-yt')`)), '못 튼 영상이 예배당 화면에 남아 있음');
    await until(() => c.eval(`document.querySelector('#ytState').textContent.includes('⚠')`), 5000);
    ok((await c.eval(`document.querySelector('#ytState').textContent`)).includes('⚠'), '운영 화면 상태에 ⚠ 가 없음');
    ok((await c.eval(`document.querySelector('#toast').textContent`)).includes('영상 파일을 열 수 없습니다'), '운영 화면 알림이 없음: ' + await c.eval(`document.querySelector('#toast').textContent`));
    await until(async () => (await tag()).startsWith('⚠'), 5000);
    ok((await tag()).startsWith('⚠'), '미리보기에 ⚠ 가 없음: ' + await tag());
    // ▶ 다시: 오류 지우고 한 번 더 시도 → 또 못 틀면 다시 알림
    await api('POST', '/api/live', { yt: { playing: true } });
    let y2 = (await api('GET', '/api/state')).live.live.yt;
    ok(!y2.error && y2.playing, '▶ 다시 눌러도 오류가 남아 있음: ' + JSON.stringify(y2));
    for (let i = 0; i < 20; i++) { await sleep(300); y2 = (await api('GET', '/api/state')).live.live.yt; if (y2?.error) break; }
    ok(y2?.error === 'file', '다시 시도한 뒤 못 튼 것을 다시 알리지 않음');
    } finally { out.close(); }
    await api('POST', '/api/live', { yt: null });
    await api('DELETE', '/api/media/' + encodeURIComponent(up[0].name));
  });
  await check('🎬 영상 자료: 송출 중에 유튜브 주소를 바꾸면 화면도 새 영상으로 (사용자 의견: 슬라이드로 넣은 영상만 안 틀어짐 — 앞 영상이 남아 있었음) · 같은 주소면 그대로', async () => {
    const it = await api('POST', '/api/items', { type: 'video', title: '주소 바꾸기 점검', slides: [{ text: '' }], video: { src: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', place: 'full' }, place: true });
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      let y = (await api('GET', '/api/state')).live.live.yt;
      ok(y?.id === 'aaaaaaaaaaa' && y.item === it.id, '영상 자료가 안 나감: ' + JSON.stringify(y));
      await api('POST', '/api/live', { yt: { playing: true } });
      // 같은 주소로 다시 고침(제목만) → 틀던 영상 그대로 (멈추거나 처음으로 가지 않음)
      await api('PUT', '/api/items/' + it.id, { title: '주소 바꾸기 점검 2' });
      y = (await api('GET', '/api/state')).live.live.yt;
      ok(y.id === 'aaaaaaaaaaa' && y.playing, '주소를 안 바꿨는데 영상이 바뀌거나 멈춤: ' + JSON.stringify(y));
      // 주소를 바꾸면 → 바로 새 영상 (멈춘 채)
      await api('PUT', '/api/items/' + it.id, { video: { src: 'https://youtu.be/bbbbbbbbbbb', place: 'full' } });
      y = (await api('GET', '/api/state')).live.live.yt;
      ok(y.id === 'bbbbbbbbbbb' && !y.playing && y.item === it.id, '주소를 바꿔도 화면에 앞 영상이 남음: ' + JSON.stringify(y));
      // 다른 자료에 갔다가 다시 눌러도 새 주소
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      ok((await api('GET', '/api/state')).live.live.yt.id === 'bbbbbbbbbbb', '다시 눌렀을 때 앞 영상이 나옴');
    } finally { await api('POST', '/api/live', { yt: null, reset: true }); await api('DELETE', '/api/items/' + it.id).catch(() => {}); }
  });
  await check('▶ 유튜브 퍼가기 막힘(150)인데 허용된 영상이면 「이 컴퓨터·교회 인터넷이 막음」으로 안내 (사용자 의견: 내가 올린 영상도 안 뜸) · 막힌 영상은 예전 안내 그대로', async () => {
    // 가짜 유튜브 oEmbed: 허용 영상 200 · 막힌 영상 401 (진짜 유튜브에 묻지 않음)
    const http = require('http');
    const OK = 'okVideo0001', NO = 'noVideo0001';
    const mock = http.createServer((q, r) => { const u = decodeURIComponent(q.url); if (u.includes(OK)) { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ title: '허용 영상' })); } else { r.writeHead(401); r.end('Unauthorized'); } });
    await new Promise(r => mock.listen(0, r));
    const P = await pickPort(), D = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-ytembed-')), B = `http://localhost:${P}`;
    const s2 = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(P), WC_DATA_DIR: D, NO_OPEN: '1', WC_YT_OEMBED: `http://127.0.0.1:${mock.address().port}/oembed` }, stdio: 'ignore' });
    try {
      ok(await until(async () => (await fetch(B + '/api/me').catch(() => null))?.ok, 15000), '시험 서버가 안 켜짐');
      const live = body => fetch(B + '/api/live', { method: 'POST', headers: { 'content-type': 'application/json', Origin: B }, body: JSON.stringify(body) });
      const yt = async () => (await (await fetch(B + '/api/state')).json()).live.live.yt;
      const WS = require('ws');
      const fail = (id, code) => new Promise((res, rej) => { const w = new WS(`ws://localhost:${P}/ws`, { headers: { origin: B } }); w.on('open', () => { w.send(JSON.stringify({ type: 'ytError', id, code })); setTimeout(() => { w.close(); res(); }, 300); }); w.on('error', rej); });
      for (const [id, want] of [[OK, true], [NO, false]]) {
        await live({ yt: { open: 'https://www.youtube.com/watch?v=' + id, playing: true } });
        ok(await until(async () => (await yt())?.embedOk === want, 5000), `퍼가기 허용 여부를 모름 (${id}): ` + JSON.stringify(await yt()));
        await fail(id, 150);
        const y = await yt();
        ok(y.error === '150' && !y.playing && y.embedOk === want, '퍼가기 막힘 표시가 이상함: ' + JSON.stringify(y));
      }
    } finally { s2.kill('SIGKILL'); mock.close(); fs.rmSync(D, { recursive: true, force: true }); }
    // 운영 화면 안내 문구: 허용된 영상이면 컴퓨터·인터넷 안내, 아니면 예전 '퍼가기 막힘'
    await openControl();
    const w = await c.eval(`JSON.stringify([ytWhy({ error: '150', embedOk: true }), ytWhy({ error: '150', embedOk: false }), ytWhy({ error: '101' }), ytWhy({ error: '153', embedOk: true }), ytWhy({ error: '100', embedOk: true })])`);
    const [a, b, n, r153, gone] = JSON.parse(w);
    ok(a.includes('이 컴퓨터에서 막혔습니다') && a.includes('제한 모드') && a.includes('핫스팟'), '허용된 영상인데 컴퓨터·인터넷 안내가 아님: ' + a);
    ok(b.includes('퍼가기 막힘') && n.includes('퍼가기 막힘'), '막힌 영상 안내가 바뀜: ' + b + ' / ' + n);
    ok(r153.includes('이 컴퓨터에서 막혔습니다') && gone.includes('비공개'), '153·100 안내가 이상함: ' + r153 + ' / ' + gone);
    noErr();
  });
  await check('⌨ [ 키를 길게 눌러도 글자가 한 단계만 작아짐 (사용자 의견: 모르는 새 가장 작은 크기로 내려가 있었음) · 뗐다 누르면 또 한 단계 · Shift+[ 방송 글자도 · ] 는 지금처럼 이어서 커짐', async () => {
    await openControl();
    const size = async () => { await sleep(700); const s = (await api('GET', '/api/state')).live.style; return [s.main.size, s.overlay.size]; };
    const before = await size();
    const press = (code, shift, n) => c.eval(`(document.activeElement?.blur?.(), [...Array(${n})].forEach((_, i) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', key: '${code === 'BracketLeft' ? '[' : ']'}', shiftKey: ${shift}, repeat: i > 0, bubbles: true, cancelable: true }))), 1)`);
    try {
      await api('PUT', '/api/style', { main: { size: 8.6 }, overlay: { size: 6 } });
      ok(await seen(`snap.style.main.size === 8.6 && snap.style.overlay.size === 6`), '시험 크기를 못 맞춤');
      await press('BracketLeft', false, 20); let s = await size();
      ok(s[0] === 8.2 && s[1] === 6, '[ 를 길게 눌렀는데 한 단계가 아님: ' + s);
      await press('BracketLeft', false, 1); s = await size(); ok(s[0] === 7.8, '뗐다 다시 눌러도 안 줄어듦: ' + s);
      await press('BracketLeft', true, 20); s = await size(); ok(s[1] === 5.7 && s[0] === 7.8, 'Shift+[ 를 길게 눌렀는데 한 단계가 아님: ' + s);
      await press('BracketRight', false, 3); s = await size(); ok(s[0] === 9, '] 를 길게 누르면 이어서 커지던 것이 안 됨: ' + s);
    } finally { await api('PUT', '/api/style', { main: { size: before[0] }, overlay: { size: before[1] } }); }
    noErr();
  });
  await check('▶ 영상 조작 막대: 영상이 나가면 예배당 미리보기 아래에 막대(제목·위치·⏮·10초·재생/일시정지·끄기) — 영상 자료(슬라이드)로 틀어도 · 끄면 사라짐 (사용자 의견)', async () => {
    await openControl();
    ok(await seen(`document.querySelector('#vbar').classList.contains('hidden')`), '영상이 없는데 막대가 보임');
    const it = await api('POST', '/api/items', { type: 'video', title: '막대 점검 영상', slides: [{ text: '' }], video: { src: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', place: 'full' }, place: true });
    try {
      await api('POST', '/api/live', { itemId: it.id, index: 0 });
      ok(await seen(`!document.querySelector('#vbar').classList.contains('hidden') && document.querySelector('#vbPlay').textContent.includes('재생')`), '영상 자료를 띄웠는데 막대가 안 보이거나 ▶ 재생이 아님');
      ok(await c.eval(`!!document.querySelector('.rp-tv #pvMain + #vbar')`), '막대가 예배당 미리보기 바로 아래가 아님');
      await c.eval(`(document.querySelector('#vbPlay').click(), 1)`); await sleep(600);
      let y = (await api('GET', '/api/state')).live.live.yt; ok(y.playing, '막대의 ▶ 재생이 안 됨');
      ok(await seen(`document.querySelector('#vbPlay').textContent.includes('일시정지')`), '재생 중인데 ⏸ 일시정지로 안 바뀜');
      await api('POST', '/api/live', { yt: { dur: 300 } }).catch(() => {});
      await c.eval(`(document.querySelector('#vbFwd').click(), 1)`); await sleep(500);
      y = (await api('GET', '/api/state')).live.live.yt; ok(y.pos >= 9, '10초 ⏩ 안 됨: ' + JSON.stringify(y));
      await c.eval(`(document.querySelector('#vbRestart').click(), 1)`); await sleep(500);
      y = (await api('GET', '/api/state')).live.live.yt; ok(y.pos < 3, '⏮ 처음부터 안 됨: ' + JSON.stringify(y));
      await c.eval(`(document.querySelector('#vbPlay').click(), 1)`); await sleep(600);
      ok(!(await api('GET', '/api/state')).live.live.yt.playing, '막대의 ⏸ 일시정지가 안 됨');
      await c.eval(`(document.querySelector('#vbStop').click(), 1)`); await sleep(600);
      ok(!(await api('GET', '/api/state')).live.live.yt, '⏹ 끄기 안 됨');
      ok(await seen(`document.querySelector('#vbar').classList.contains('hidden')`), '껐는데 막대가 남음');
    } finally { await api('POST', '/api/live', { yt: null, reset: true }); await api('DELETE', '/api/items/' + it.id).catch(() => {}); }
    noErr();
  });
  await check('PDF·악보 나누기: 세로 악보는 위·아래로 나누고, 가로 사진·그림(가로가 더 긴 것)은 나누지 않음 · 사진(세로 포스터 포함)은 언제나 한 장 그대로 · 고른 나누기 방식을 기억', async () => {
    await openControl();
    const r = await c.eval(`(() => { const mk = (w, h) => { const x = document.createElement('canvas'); x.width = w; x.height = h; return x; };
      return [sliceCanvas(mk(1600, 900), 2).length, sliceCanvas(mk(1000, 1000), 3).length, sliceCanvas(mk(900, 1600), 2).length, sliceCanvas(mk(900, 1600), 1).length].join(','); })()`);
    ok(r === '1,1,2,1', '나눈 장 수(가로·정사각·세로2칸·안 나눔) 기대 1,1,2,1 실제 ' + r);
    await c.eval(`(document.querySelector('#newScore').click(), 1)`); await sleep(300);
    await c.eval(`(() => { const s = document.querySelector('#scSplit'); s.value = '3'; s.dispatchEvent(new Event('change')); closeDlg(); document.querySelector('#newScore').click(); return 1; })()`); await sleep(300);
    const kept = await c.eval(`document.querySelector('#scSplit').value`);
    await c.eval(`(localStorage.removeItem('wc-score-split3'), closeDlg(), 1)`);
    ok(kept === '3', "고른 가져오는 방식(악보 3칸)을 다음에 기억하지 않음: " + kept);
    // 세로로 긴 사진(포스터)은 '위·아래 2칸'이 골라져 있어도 한 장 그대로 (사용자 요청)
    await c.eval(`(async () => { closeDlg(); document.querySelector('#newScore').click(); await new Promise(r => setTimeout(r, 200));
      const cv = document.createElement('canvas'); cv.width = 600; cv.height = 1400; const g = cv.getContext('2d'); g.fillStyle = '#246'; g.fillRect(0, 0, 600, 1400);
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      const dt = new DataTransfer(); dt.items.add(new File([blob], '세로포스터.png', { type: 'image/png' }));
      document.querySelector('#scFiles').files = dt.files; document.querySelector('#scSplit').value = '2'; document.querySelector('#scGo').click(); })(), 1`);
    let poster = null;
    for (let i = 0; i < 30 && !poster; i++) { await sleep(300); poster = (await api('GET', '/api/state')).items.find(x => x.title === '세로포스터'); }
    ok(poster && poster.slides.length === 1, '세로 사진이 나뉨: ' + (poster ? poster.slides.length + '장' : '안 들어감'));
  });
  await check('📄 PDF 가져오기 「원본 그대로」(처음 값): 세로·가로 모두 나누지도 흰 여백을 자르지도 않음 (표만 남지 않음) · 악보 칸 나누기는 여백 자르기 · 예전에 기억한 값은 한 번 지움 · PDF 장 그림(pdf_·예전 악보 장·주인 없는 예전 장 그림)은 미디어 배경 목록에 안 섞임 · 🖼 미디어 창에는 보여서 지울 수 있음 · 자료를 지워도 그림은 남김(↶ 되돌리기) (사용자 의견)', async () => {
    await openControl();
    await c.eval(`(localStorage.removeItem('wc-score-split3'), localStorage.setItem('wc-score-split2', '2'), closeDlg(), document.querySelector('#newScore').click(), 1)`); await sleep(300);
    ok(await seen(`document.querySelector('#scSplit')?.value === '1' && !document.querySelector('#scTrim')`), '처음 값이 원본 그대로가 아님: ' + await c.eval(`document.querySelector('#scSplit')?.value`));
    // 흰 바탕 세로 문서(가운데에 작은 표) — 예전에는 여백을 잘라 표만 남았음
    const mk = (w, h, body) => { const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents 4 0 R >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`];
      let out = '%PDF-1.4\n'; const offs = []; objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; }); const x = out.length;
      out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
      return Buffer.from(out, 'latin1').toString('base64'); };
    const put = async (b64, name, split) => {
      await c.eval(`(() => { closeDlg(); document.querySelector('#newScore').click(); return 1; })()`); await sleep(300);
      await c.eval(`(() => { const bin = atob('${b64}'), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const dt = new DataTransfer(); dt.items.add(new File([u], '${name}.pdf', { type: 'application/pdf' }));
        document.querySelector('#scFiles').files = dt.files; ${split ? `document.querySelector('#scSplit').value = '${split}';` : ''} document.querySelector('#scGo').click(); return 1; })()`);
      let it = null; for (let i = 0; i < 40 && !it; i++) { await sleep(300); it = (await api('GET', '/api/state')).items.find(x => x.title === name); }
      return it;
    };
    const ratio = u => c.eval(`new Promise(r => { const im = new Image(); im.onload = () => r(im.naturalWidth / im.naturalHeight); im.onerror = () => r(0); im.src = ${JSON.stringify(u)}; })`);
    const tall = await put(mk(540, 960, '0.2 0.3 0.5 rg 170 430 200 100 re f'), '세로문서');
    ok(tall && tall.slides.length === 1 && /^\/media\/pdf_/.test(tall.slides[0].bg), '세로 문서가 한 장 pdf_ 그림으로 안 들어감: ' + JSON.stringify(tall?.slides));
    let r = await ratio(tall.slides[0].bg);
    ok(Math.abs(r - 540 / 960) < 0.03, '세로 문서의 여백이 잘림 (표만 남음): 비율 ' + r);
    const wide = await put(mk(960, 540, '0.2 0.3 0.5 rg 400 220 160 100 re f'), '가로문서');
    r = await ratio(wide.slides[0].bg);
    ok(Math.abs(r - 16 / 9) < 0.05, '가로 문서의 여백이 잘림: 비율 ' + r);
    const score = await put(mk(540, 960, '0 0 0 rg 40 40 460 880 re f'), '악보칸', '2');
    ok(score && score.slides.length === 2, '악보 — 위·아래 2칸으로 안 나뉨: ' + score?.slides.length);
    // 미디어 배경 목록: pdf_ · 예전 악보 장 · 주인 없는 예전 장 그림은 빠지고, 보통 사진·직접 고른 배경은 그대로 · 🖼 미디어 창(?all=1)에는 주인 없는 예전 장 그림이 보임
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const fd = new FormData();
    fd.append('files', new Blob([png], { type: 'image/jpeg' }), '예전악보장.jpg');
    fd.append('files', new Blob([png], { type: 'image/png' }), '보통사진.png');
    fd.append('files', new Blob([png], { type: 'image/jpeg' }), '지운자료_p3.jpg');
    const up = await api('POST', '/api/media', fd);
    const old = await api('POST', '/api/items', { type: 'score', title: '예전 악보', slides: [{ text: '', bg: up[0].url, fit: 'contain', bgColor: '#ffffff' }] });
    const mine = await api('POST', '/api/items', { type: 'score', title: '직접 고른 배경', slides: [{ text: '', bg: up[1].url, fit: 'contain' }] });
    const bad = await api('POST', '/api/items', { type: 'score', title: '깨진 주소', slides: [{ text: '', bg: '/media/%E0%A4%A.jpg', fit: 'contain', bgColor: '#ffffff' }] });
    const media = await api('GET', '/api/media');   // 깨진 % 주소가 든 악보 자료가 있어도 목록이 열림 (보안 검토)
    ok(!media.some(m => m.url.startsWith('/media/pdf_')), 'PDF 장 그림이 미디어 목록에 섞임');
    ok(!media.some(m => m.url === up[0].url), '예전에 가져온 악보 장 그림이 미디어 목록에 섞임');
    ok(!media.some(m => m.url === up[2].url), '자료를 지워 주인 없이 남은 예전 장 그림이 미디어 목록에 섞임');
    ok(media.some(m => m.url === up[1].url), '악보 자료에 직접 배경으로 고른 보통 사진이 미디어 목록에서 빠짐');
    const all = await api('GET', '/api/media?all=1');
    ok(all.some(m => m.url === up[2].url), '🖼 미디어 창에 주인 없는 예전 장 그림이 안 보여서 지울 수 없음');
    // 자료를 지워도 장 그림 파일은 남김 (↶ 되돌리기로 살리면 그림이 있어야 함 — 켤 때 정리)
    const pg = tall.slides[0].bg;
    await api('DELETE', '/api/items/' + tall.id);
    ok((await fetch(BASE + pg)).status === 200, '자료를 지우자마자 장 그림까지 지워짐 (되돌리기로 살려도 그림이 없음)');
    for (const x of [wide, score, old, mine, bad]) await api('DELETE', '/api/items/' + x.id).catch(() => {});
    for (const u of up) await api('DELETE', '/api/media/' + encodeURIComponent(u.name)).catch(() => {});
    await c.eval(`(localStorage.removeItem('wc-score-split2'), localStorage.removeItem('wc-score-split3'), closeDlg(), 1)`);
    noErr();
  });
  await check('🎞 미디어 배경 순서: 새로 올린 것은 맨 앞 · 끌어서 바꾼 순서가 저장되어 목록·리모컨 배경에도 그대로 · 이상한 이름은 걸러짐 · 백업에 들어감 · 슬라이드 칸에 끌어 놓기는 그대로 (사용자 의견)', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const fd = new FormData(); fd.append('files', new Blob([png], { type: 'image/png' }), '순서가.png'); fd.append('files', new Blob([png], { type: 'image/png' }), '순서나.png');
    const up = await api('POST', '/api/media', fd);
    try {
      let m = await api('GET', '/api/media');
      ok(m[0].url === up[0].url && m[1].url === up[1].url, '새로 올린 배경이 맨 앞이 아님: ' + m.slice(0, 3).map(x => x.name).join(', '));
      const last = m[m.length - 1];
      await api('PUT', '/api/media/order', { names: [last.name, '../밖.png', up[1].name, up[1].name] });
      m = await api('GET', '/api/media');
      ok(m[0].name === last.name && m[1].name === up[1].name, '저장한 순서대로 안 나옴: ' + m.slice(0, 3).map(x => x.name).join(', '));
      ok(!(await api('GET', '/api/state')).settings.mediaOrder.some(n => /밖/.test(n)), '이상한 이름이 순서에 들어감');
      // 운영 화면: 끌어서 옮기기 (moveMedia) → 서버 순서
      await openControl();
      await c.eval(`(loadMediaBin(), 1)`); await sleep(600);
      await c.eval(`moveMedia(${JSON.stringify(up[0].url)}, ${JSON.stringify(m[0].url)})`); await sleep(600);
      m = await api('GET', '/api/media');
      ok(m[0].url === up[0].url, '운영 화면에서 끌어 옮긴 순서가 저장 안 됨: ' + m.slice(0, 3).map(x => x.name).join(', '));
      ok(await seen(`document.querySelector('#mbGrid .mb-item')?.dataset.url === ${JSON.stringify(up[0].url)}`), '미디어 배경 칸이 새 순서로 안 그려짐');
      // 백업에 순서가 들어감
      const zip = await (await fetch(BASE + '/api/backup', { headers: { Origin: BASE } })).arrayBuffer();
      const JSZip = require(path.join(ROOT, 'node_modules', 'jszip'));
      const db = JSON.parse(await (await JSZip.loadAsync(zip)).file('db.json').async('string'));
      ok(Array.isArray(db.settings?.mediaOrder) && db.settings.mediaOrder[0] === up[0].name, '백업에 배경 순서가 없음');
      noErr();
    } finally {
      for (const u of up) await api('DELETE', '/api/media/' + encodeURIComponent(u.name)).catch(() => {});
    }
  });
  await check('＋ PPT 그림으로 가져오기(화면): 방식 고르는 창(언제나 그림으로가 먼저) · 원본 모양 그대로 장마다 그림 슬라이드(PPT 자료) · 방송에는 그림으로 · 글자로 가져오기도 남아 있음', async () => {
    await openControl();
    const before = (await api('GET', '/api/state')).items.length;
    // 예전에 '글자로'를 골라 둔 컴퓨터에서도 언제나 '그림으로'가 먼저 골라져 있음 (사용자 요청)
    await c.eval(`(localStorage.setItem('wc-ppt-mode', 'text'), document.querySelector('#newPpt').click(), 1)`); await sleep(300);
    ok(await seen(`!!document.querySelector('#pptIn') && document.querySelectorAll('[name=pptMode]').length === 2 && document.querySelector('[name=pptMode][value=image]').checked`), '방식 고르는 창이 없거나 기본이 그림이 아님 (예전에 글자로를 골랐던 경우)');
    await c.eval(`(() => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([80,75,3,4])], '강의자료.pptx')); const i = document.querySelector('#pptIn'); i.files = dt.files; document.querySelector('#pptGo').click(); return 1; })()`);
    let it = null;
    for (let i = 0; i < 100 && !it; i++) { await sleep(300); const st = await api('GET', '/api/state'); if (st.items.length > before) it = st.items.find(x => x.title === '강의자료'); }
    ok(it, '자료가 만들어지지 않음: ' + await c.eval(`document.querySelector('#pptProg')?.textContent || ''`));
    ok(it.type === 'ppt' && it.slides.length === 2, '종류·장 수: ' + it.type + ' ' + it.slides.length);
    ok(it.slides.every(s => /^\/media\/ppt_.+\.jpg$/.test(s.bg) && !s.text && s.fit === 'contain'), '그림 슬라이드가 아님: ' + JSON.stringify(it.slides[0]));
    const media = await api('GET', '/api/media');
    ok(!media.some(m => m.url.startsWith('/media/ppt_')), 'PPT 그림이 미디어 자료실에 섞여 나옴');
    const svc = (await api('GET', '/api/state')).services.find(s => s.itemIds.includes(it.id));
    ok(svc, '예배 순서에 들어가지 않음');
    await api('POST', '/api/live', { itemId: it.id, index: 0 }); await sleep(400);
    await c.go(BASE + '/output?nohint', 1200);
    ok(await seen(`!!document.querySelector('#screen img, #screen .wc-bg, #screen [style*="ppt_"]')`), '예배당 화면에 그림이 안 나옴');
    await api('POST', '/api/live', { reset: true }).catch(() => {});
    await openControl();
    await c.eval(`(document.querySelector('#newPpt').click(), document.querySelector('[name=pptMode][value=text]').click(), 1)`); await sleep(200);
    ok(await seen(`document.querySelector('[name=pptMode][value=text]').checked`), '글자로 가져오기를 고를 수 없음');
    await c.eval(`(document.querySelector('[name=pptMode][value=image]').click(), document.querySelector('#dlg [data-x]').click(), 1)`);
    try { await c.eval(`localStorage.removeItem('wc-ppt-mode')`); } catch {}
    noErr();
  });
  await check('☑ 편집 창 여러 장 골라 남기기·지우기 (사용자 의견: PPT를 불러온 뒤 몇 장만 남기기): 그림을 눌러 고름 · 고른 것만 남기기 · 고른 것 지우기 · 다 지우기는 막음 · [저장]해야 바뀜 · ↶ 되돌리기', async () => {
    const it = await api('POST', '/api/items', { type: 'ppt', title: '골라 남기기 점검', place: true, slides: ['가', '나', '다', '라', '마'].map(t => ({ text: '장 ' + t })) });
    try {
      await openControl();
      await c.eval(`(select(${JSON.stringify(it.id)}), 1)`); await sleep(400);
      await c.eval(`(document.querySelector('#editItem').click(), 1)`); await sleep(700);
      ok(await seen(`!!document.querySelector('#eSelBar [data-sel=on]')`), '여러 장 고르기 단추가 없음');
      await c.eval(`(document.querySelector('#eSelBar [data-sel=on]').click(), 1)`); await sleep(200);
      ok(await seen(`document.querySelectorAll('#eSlides .sl-pick').length === 5 && document.querySelector('#eSelBar [data-sel=keep]').disabled`), '고르는 칸이 없거나 아무것도 안 골랐는데 단추가 켜짐');
      // 그림(미리보기)을 눌러 2·4번째 고름 → 고른 것만 남기기
      await c.eval(`(() => { const p = document.querySelectorAll('#eSlides .slide-edit .wc-screen'); p[1].click(); p[3].click(); return 1; })()`); await sleep(200);
      ok(/2장 고름/.test(await c.eval(`document.querySelector('#eSelBar').textContent`)), '고른 장 수가 안 맞음');
      await c.eval(`(document.querySelector('#eSelBar [data-sel=keep]').click(), 1)`); await sleep(300);
      ok(await c.eval(`[...document.querySelectorAll('#eSlides [data-text]')].map(t => t.value).join(',')`) === '장 나,장 라', '고른 것만 남지 않음');
      let saved = (await api('GET', '/api/state')).items.find(x => x.id === it.id);
      ok(saved.slides.length === 5, '[저장] 전에 바뀌어 버림');
      // 다 지우기는 막음 · 고른 것 지우기
      await c.eval(`(document.querySelector('#eSelBar [data-sel=on]').click(), document.querySelector('#eSelBar [data-sel=all]').click(), document.querySelector('#eSelBar [data-sel=rm]').click(), 1)`); await sleep(300);
      ok(await c.eval(`document.querySelectorAll('#eSlides [data-text]').length`) === 2, '모든 장을 지울 수 있음');
      await c.eval(`(document.querySelector('#eSelBar [data-sel=none]').click(), document.querySelectorAll('#eSlides .sl-pick input')[0].click(), document.querySelector('#eSelBar [data-sel=rm]').click(), 1)`); await sleep(300);
      ok(await c.eval(`[...document.querySelectorAll('#eSlides [data-text]')].map(t => t.value).join(',')`) === '장 라', '고른 것이 안 지워짐');
      await c.eval(`(document.querySelector('#eSave').click(), 1)`); await sleep(900);
      saved = (await api('GET', '/api/state')).items.find(x => x.id === it.id);
      ok(saved.slides.length === 1 && saved.slides[0].text === '장 라', '저장된 장이 다름: ' + saved.slides.map(x => x.text).join(','));
      await api('POST', '/api/undo'); await sleep(300);
      saved = (await api('GET', '/api/state')).items.find(x => x.id === it.id);
      ok(saved.slides.length === 5, '↶ 되돌리기로 돌아오지 않음: ' + saved.slides.length);
      noErr();
    } finally { await api('DELETE', '/api/items/' + it.id).catch(() => {}); }
  });
  await check('파란 단추에 마우스를 올려도 글자가 보임 (영상 만들다 찾음: 연한 바탕 + 흰 글자) · 주황 업데이트 단추도', async () => {
    const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    for (const cls of ['primary', 'update']) {
      const p = JSON.parse(await c.eval(`(() => { const b = document.createElement('button'); b.className = 'btn ${cls}'; b.id = '__hovT'; b.textContent = '지금 업데이트';
        b.style.cssText = 'position:fixed;left:300px;top:300px;z-index:2147483647'; document.body.appendChild(b); const r = b.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`));
      await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }); await sleep(250);
      const s = JSON.parse(await c.eval(`(() => { const b = document.querySelector('#__hovT'); const cs = getComputedStyle(b); return JSON.stringify({ hover: b.matches(':hover'), bg: cs.backgroundColor, fg: cs.color }); })()`));
      await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 890 }); await c.eval(`document.querySelector('#__hovT').remove()`);
      if (!s.hover) throw new Error(`${cls}: 마우스가 단추 위에 올라가지 않음`);
      const r = ratio(s.bg, s.fg);
      if (r < 3) throw new Error(`${cls} 단추에 마우스를 올리면 글자가 안 보임 — 바탕 ${s.bg} · 글자 ${s.fg} · 대비 ${r.toFixed(2)} (3 이상이어야)`);
    }
  });

  await check('🔍 자료 검색이 모든 자료에서 (사용자 의견: 찬양·가사만 검색됨): 말씀·문구·PPT 글자 칸·구절까지 · 다른 예배 순서 자료도(날짜 표시) · ＋로 지금 순서에 넣기 · 순서 자료는 여기서 안 지움 · 비우면 찬양 자료실만 · ☑ 고르기는 자료실 것만', async () => {
    const st0 = await api('GET', '/api/state'), cur = st0.currentServiceId;
    const other = await api('POST', '/api/services', { name: '지난 주일 예배', date: '2026-11-22' });
    await api('PUT', '/api/current-service', { id: other.id });
    const made = [];
    const mk = async b => { const it = await api('POST', '/api/items', { place: true, ...b }); made.push(it.id); return it; };
    const tx = await mk({ type: 'text', title: '찾기점검 문구', slides: [{ text: '고백의 기도 함께 드립니다' }] });
    const pp = await mk({ type: 'ppt', title: '설교 슬라이드', slides: [{ text: '', elements: [{ type: 'text', text: '세 가지 질문 찾기점검', x: 0, y: 0, w: 50, h: 20 }] }] });
    const bi = await mk({ type: 'bible', title: '말씀 하나', slides: [{ text: '(예시) 본문', ref: '찾기점검서 1:1' }] });
    await api('PUT', '/api/current-service', { id: cur });
    const song = await mk({ type: 'song', title: '찾기점검 찬양', slides: [{ text: '가사' }] });
    try {
      await openControl();
      const typeQ = async v => { await c.eval(`(() => { const s = document.querySelector('#search'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('input')); return 1; })()`); await sleep(250); };
      const titles = () => c.eval(`[...document.querySelectorAll('#libList li .t')].map(x => x.textContent).join('|')`);
      await typeQ('찾기점검');
      let t = await titles();
      for (const n of ['찾기점검 문구', '설교 슬라이드', '말씀 하나', '찾기점검 찬양']) ok(t.split('|').includes(n), `'${n}' 이 검색되지 않음: ` + t);
      await typeQ('고백의 기도');
      ok((await titles()) === '찾기점검 문구', '문구 내용으로 못 찾음: ' + await titles());
      // 다른 예배 순서 자료: 날짜 표시, 🗑 없음, ＋로 지금 순서에 넣기
      const row = `[...document.querySelectorAll('#libList li')].find(li => li.querySelector('.t')?.textContent === '찾기점검 문구')`;
      ok(await c.eval(`${row}.querySelector('.where')?.textContent`) === '11/22', '어느 예배 순서인지(날짜)가 안 보임: ' + await c.eval(`${row}.querySelector('.where')?.textContent || '없음'`));
      ok(await c.eval(`!${row}.querySelector('[data-a=del]')`), '예배 순서 자료에 🗑 지우기가 있음');
      await c.eval(`(${row}.querySelector('[data-a=add]').click(), 1)`); await sleep(800);
      ok((await api('GET', '/api/state')).services.find(v => v.id === cur).itemIds.includes(tx.id), '＋로 지금 예배 순서에 안 들어감');
      // 비우면 예전처럼 찬양 자료실만
      await typeQ('');
      t = await titles();
      ok(t.includes('찾기점검 찬양') && !t.includes('설교 슬라이드') && !t.includes('말씀 하나'), '검색을 비웠는데 자료실 밖 자료가 보임: ' + t);
      // ☑ 고르기(여러 곡 지우기)는 자료실 것만
      await c.eval(`(document.querySelector('#libPick').click(), 1)`); await typeQ('찾기점검');
      t = await c.eval(`[...document.querySelectorAll('#libList li.pick .t')].map(x => x.textContent).join('|')`);
      ok(t === '찾기점검 찬양', '고르기에 자료실 밖 자료가 섞임: ' + t);
      await c.eval(`(document.querySelector('#libDone').click(), 1)`); await typeQ('');
      noErr();
    } finally {
      await api('PUT', '/api/current-service', { id: cur });
      await api('PUT', '/api/services/' + cur, { itemIds: (await api('GET', '/api/state')).services.find(v => v.id === cur).itemIds.filter(id => id !== tx.id) }).catch(() => {});
      await api('DELETE', '/api/services/' + other.id).catch(() => {});
      for (const id of made) await api('DELETE', '/api/items/' + id).catch(() => {});
    }
  });
  await check('📁 내 영상 틀기: 멈춘 채로 띄우고 ▶ 재생 · 영상 파일을 인터넷 없이 예배당에서 재생·멈춤·이동, 끝나면 빠짐, 이상한 주소는 막음', async () => {
    const vid = (await api('GET', '/api/media')).find(m => /\.mp4$/i.test(m.url));
    ok(vid, '시험할 영상이 없음');
    // 미디어 밖 파일·없는 파일·영상이 아닌 파일은 받지 않음
    for (const bad of ['/media/../db.json', '/media/없는영상.mp4', 'https://evil.example/a.mp4', '/media/a.jpg']) {
      const r = await api('POST', '/api/live', { yt: { file: bad } });
      ok(!r.live.yt, '이상한 주소를 받아들임: ' + bad);
    }
    // 운영 화면에서 골라 틀기
    await openControl(); c.errors.splice(0);
    await c.eval(`(document.querySelector('#ytBox').open = true, 1)`); await sleep(800);
    ok(await seen(`[...document.querySelector('#ytFile').options].some(o => o.value === ${JSON.stringify(vid.url)})`), '내 영상 목록에 파일이 없음');
    await c.eval(`(document.querySelector('#ytFile').value = ${JSON.stringify(vid.url)}, document.querySelector('#ytFileOpen').click(), 1)`); await sleep(1000);
    let y = (await api('GET', '/api/state')).live.live.yt;
    ok(y?.file === vid.url && !y.playing && y.tv, '멈춘 채로 안 띄워짐: ' + JSON.stringify(y));
    await c.eval(`(document.querySelector('#ytPlay').click(), 1)`); await sleep(600);
    y = (await api('GET', '/api/state')).live.live.yt;
    ok(y.playing, '▶ 재생 안 됨: ' + JSON.stringify(y));
    ok((await c.eval(`document.querySelector('#ytTitle').textContent`)).startsWith('📁'), '조작판에 내 영상 표시가 없음');
    noErr();
    // 예배당 화면: <video> 로 재생, 소리는 예배당
    await c.go(BASE + '/output?nohint', 1500);
    let v = null;
    for (let i = 0; i < 20; i++) { v = await c.eval(`(() => { const v = document.querySelector('#screen > .wc-yt video.wc-yt-v'); return v && { paused: v.paused, t: v.currentTime, src: decodeURIComponent(v.src) }; })()`); if (v && !v.paused && v.t > 0.3) break; await sleep(250); }
    ok(v && v.src.endsWith(decodeURIComponent(vid.url)) && !v.paused, '예배당 화면에서 재생 안 됨: ' + JSON.stringify(v));
    // 길이를 서버에 알림 → 멈춤·이동이 화면에 맞춰짐
    for (let i = 0; i < 10 && !((await api('GET', '/api/state')).live.live.yt.dur > 0); i++) await sleep(300);
    ok((await api('GET', '/api/state')).live.live.yt.dur > 0, '영상 길이를 모름');
    await api('POST', '/api/live', { yt: { playing: false } }); await api('POST', '/api/live', { yt: { seek: 2 } });
    const vq = () => c.eval(`(() => { const v = document.querySelector('#screen > .wc-yt video.wc-yt-v'); return { paused: v.paused, t: v.currentTime }; })()`);
    await until(async () => { const x = await vq(); return x.paused && Math.abs(x.t - 2) < 0.6; }, 6000);
    v = await vq();
    ok(v.paused && Math.abs(v.t - 2) < 0.6, '멈춤·이동이 화면에 안 맞음: ' + JSON.stringify(v));
    // 방송(OBS) 끄면 방송 화면엔 안 나옴 (녹화본에 넣지 않기)
    await api('POST', '/api/live', { yt: { obs: false } });
    await c.go(BASE + '/overlay', 1200);
    ok(!(await c.eval(`!!document.querySelector('#screen > .wc-yt')`)), '방송을 껐는데 방송 화면에 나옴');
    // 끝까지 가면 저절로 빠짐
    await c.go(BASE + '/output?nohint', 1500);
    const dur = (await api('GET', '/api/state')).live.live.yt.dur;
    await api('POST', '/api/live', { yt: { seek: Math.max(0, dur - 1.5) } }); await api('POST', '/api/live', { yt: { playing: true } });
    for (let i = 0; i < 20 && !(await api('GET', '/api/state')).live.live.yt?.ended; i++) await sleep(300);
    ok((await api('GET', '/api/state')).live.live.yt?.ended, '끝났는데 빠지지 않음');
    await api('POST', '/api/live', { yt: null });
    noErr();
  });
  await check('🌏 통역 자막 (언어 선택): 처음에는 꺼짐·설정에서 켠 교회만 · 키는 화면·백업에 안 나감 · 가짜 Google 로 소리 전달과 번역 자막(예배당·방송) · 검은 화면이면 숨김 · 멈추면 사라짐', async () => {
    const { WebSocketServer } = require(path.join(ROOT, 'node_modules/ws'));
    const tail = require(path.join(ROOT, 'lib/interpret')).tail;
    ok(tail('첫 문장입니다. ' + '가'.repeat(60) + ' 끝 문장은 여기에 이렇게 길게 남습니다.', 60).length <= 60, '자막이 너무 길게 남음');
    const seenMsg = [];
    const fake = new WebSocketServer({ port: GEMINI_PORT });
    fake.on('connection', ws => ws.on('message', raw => {
      const m = JSON.parse(raw); seenMsg.push(m);
      if (m.setup) ws.send(JSON.stringify({ setupComplete: {} }));
      if (m.realtimeInput) ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: '하나님은 우리를 사랑하십니다.' } } }));
    }));
    try {
      const KEY = 'test-key-0123456789abcdefghij';
      await api('PUT', '/api/interpret/key', { key: '' });
      ok((await api('GET', '/api/interpret')).use === false, '처음부터 켜져 있음');
      await openControl();
      ok(await c.eval(`getComputedStyle(document.querySelector('#ipBox')).display === 'none'`), '꺼 두었는데 도구 칸에 통역 메뉴가 보임');
      await api('PUT', '/api/interpret/key', { key: KEY });
      const off = await api('POST', '/api/interpret', { on: true }, { allowFail: true });
      ok(off.status === 400 && !seenMsg.length, '설정이 꺼져 있는데 통역이 시작됨');
      await api('PUT', '/api/interpret/key', { key: '' });
      await c.eval(`(document.querySelector('#settingsBtn').click(), 1)`);   // 설정 창의 체크칸으로 켬
      ok(await seen(`!!document.querySelector('#stInterp')`, 5000), '설정에 통역 자막 사용 칸이 없음');
      await c.eval(`(document.querySelector('#stInterp').click(), 1)`);
      ok(await seen(`getComputedStyle(document.querySelector('#ipBox')).display !== 'none'`), '설정을 켜도 통역 메뉴가 안 보임');
      ok((await api('POST', '/api/interpret', { on: true }, { allowFail: true })).status === 400, '키 없이 켜짐');
      ok((await api('PUT', '/api/interpret/key', { key: 'a b<c>' }, { allowFail: true })).status === 400, '이상한 키를 받음');
      await api('PUT', '/api/interpret/key', { key: KEY });
      const st = JSON.stringify(await api('GET', '/api/state')) + JSON.stringify(await api('GET', '/api/interpret'));
      ok(!st.includes(KEY), '키가 화면으로 나감');
      const JSZip = require(path.join(ROOT, 'node_modules/jszip'));
      const zip = await JSZip.loadAsync(Buffer.from(await (await fetch(BASE + '/api/backup')).arrayBuffer()));
      ok(!Object.keys(zip.files).some(n => /gemini/.test(n)) && !(await zip.file('db.json').async('string')).includes(KEY), '키가 백업에 담김');
      await openControl(); c.errors.splice(0);
      await api('POST', '/api/interpret', { on: true });
      await until(() => seenMsg.some(m => m.setup), 4000);
      const setup = seenMsg.find(m => m.setup)?.setup;
      ok(setup?.generationConfig?.translationConfig?.targetLanguageCode === 'ko' && setup.outputAudioTranscription, '설정이 이상함: ' + JSON.stringify(setup));
      // 운영 창이 마이크 소리를 보내는 것과 같은 길
      await seen(`snap.interp.status === 'listening'`, 4000);
      await c.eval(`(wsNow.send(JSON.stringify({ type: 'interpAudio', data: 'AAAA' })), 1)`);
      ok(await seen(`!!document.querySelector('#pvMain .wc-interp')?.textContent.includes('사랑하십니다')`), '예배당 미리보기에 자막이 없음');
      ok(seenMsg.some(m => m.realtimeInput?.audio?.mimeType === 'audio/pcm;rate=16000'), '소리가 전달되지 않음');
      // 글자 크기: ＋ 단추로 커지고, 너무 큰 값은 200% 까지만
      const px = () => c.eval(`parseFloat(getComputedStyle(document.querySelector('#pvMain .wc-interp')).fontSize)`);
      const before = await px();
      await c.eval(`(document.querySelector('#ipBigger').click(), 1)`);
      await seen(`snap.interp.size === 110 && parseFloat(getComputedStyle(document.querySelector('#pvMain .wc-interp')).fontSize) > ${before}`, 4000);
      ok((await px()) > before * 1.05, '＋ 를 눌러도 글자가 커지지 않음');
      ok((await api('POST', '/api/interpret', { size: 999 })).size === 200, '크기 한도가 없음');
      await api('POST', '/api/interpret', { size: 100 });
      // 자막 언어: 전체 목록에서 고르면 새 언어로 다시 연결, 없는 언어는 거절
      await c.eval(`(document.querySelector('#ipBox').open = true, 1)`);
      await seen(`document.querySelectorAll('#ipLang option').length > 70`, 4000);
      ok(await c.eval(`document.querySelectorAll('#ipLang option').length > 70 && document.querySelector('#ipLang').value === 'ko'`), '언어 목록이 없거나 기본이 한국어가 아님');
      ok((await api('POST', '/api/interpret', { lang: 'xx' }, { allowFail: true })).status === 400, '없는 언어를 받음');
      await c.eval(`(() => { const s = document.querySelector('#ipLang'); s.value = 'vi'; s.dispatchEvent(new Event('change')); return 1; })()`);
      await until(() => seenMsg.some(m => m.setup?.generationConfig.translationConfig.targetLanguageCode === 'vi'), 4000);
      ok(seenMsg.some(m => m.setup?.generationConfig.translationConfig.targetLanguageCode === 'vi'), '바꾼 언어로 다시 연결하지 않음');
      await seen(`snap.interp.lang === 'vi' && snap.interp.status === 'listening'`, 4000);
      await c.eval(`(wsNow.send(JSON.stringify({ type: 'interpAudio', data: 'AAAA' })), 1)`);
      await seen(`!!document.querySelector('#pvMain .wc-interp')`, 4000);
      await api('POST', '/api/interpret', { lang: 'ko' });
      await seen(`snap.interp.lang === 'ko' && snap.interp.status === 'listening'`, 4000);
      await c.eval(`(wsNow.send(JSON.stringify({ type: 'interpAudio', data: 'AAAA' })), 1)`);
      ok(await seen(`!!document.querySelector('#pvMain .wc-interp')`, 4000), '언어를 되돌린 뒤 자막이 없음');
      noErr();
      for (const p of ['output', 'overlay']) {
        await c.go(BASE + '/' + p + '?nohint', 1500);
        ok(await seen(`!!document.querySelector('.wc-interp')?.textContent.includes('사랑하십니다')`), p + ' 화면에 자막이 없음');
      }
      // 통역 글자가 바뀌어도 화면의 다른 칸(이름 자막 등)은 다시 그리지 않음
      const item = await api('POST', '/api/items', { type: 'text', title: '통역 점검', slides: [{ text: '가' }], place: true });
      const oldProps = (await api('GET', '/api/state')).props || [];
      const nameProp = (await api('PUT', '/api/props', { props: [{ text: '설교 · 통역 점검' }] }))[0];
      await api('POST', '/api/live', { itemId: item.id, index: 0, prop: nameProp.id });
      for (const p of ['output', 'overlay']) {
        await c.go(BASE + '/' + p + '?nohint', 1500);
        ok(await seen(`!!document.querySelector('.wc-prop')`), p + ' 화면에 이름 자막이 없음');
        const say = text => fake.clients.forEach(x => x.send(JSON.stringify({ serverContent: { outputTranscription: { text } } })));
        say(' 새 문장입니다.');
        ok(await seen(`!!document.querySelector('.wc-interp')`), p + ' 화면에 새 자막이 안 옴');
        await c.eval(`(document.querySelector('.wc-prop').dataset.mark = '1', document.querySelector('.wc-interp').dataset.mark = '1', 1)`);
        for (const size of [120, 90, 100]) { await api('POST', '/api/interpret', { size }); await sleep(100); }
        say(` ${p} 끝말.`);
        ok(await seen(`document.querySelector('.wc-interp')?.textContent.includes('${p} 끝말')`), p + ' 화면의 글자가 바뀌지 않음');
        ok(await c.eval(`document.querySelector('.wc-prop')?.dataset.mark === '1' && document.querySelector('.wc-interp')?.dataset.mark === '1'`), p + ' 화면: 통역 글자가 바뀔 때 이름 자막이 다시 그려짐(깜박임)');
      }
      await api('POST', '/api/live', { prop: null });
      await api('PUT', '/api/props', { props: oldProps });
      await api('DELETE', '/api/items/' + item.id);
      // 통역 중에 설정을 끄면 멈춤
      await api('PUT', '/api/settings', { interpUse: false });
      ok(await seen(`!document.querySelector('.wc-interp')`) && (await api('GET', '/api/interpret')).on === false, '설정을 꺼도 통역이 계속됨');
      await api('POST', '/api/live', { black: true });
      ok(await seen(`!document.querySelector('.wc-interp')`), '검은 화면에도 자막이 남음');
      await api('POST', '/api/live', { black: false });
      await api('POST', '/api/interpret', { on: false });
      ok(await seen(`!document.querySelector('.wc-interp')`), '멈춰도 자막이 남음');
      // 실제 길: 운영 화면의 [▶ 통역 시작] → (가짜) 마이크 → Google · 새로 고치면 끊김 알림 · 다시 누르면 멈춤
      await api('PUT', '/api/settings', { interpUse: true });
      const mc = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-mic-')), 0, ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required']);
      try {
        const sent = () => seenMsg.filter(m => m.realtimeInput).length;
        const press = () => mc.eval(`(document.querySelector('#ipBtn').click(), 1)`);
        const flows = async () => { const n = sent(); return until(() => sent() > n + 3, 8000); };
        const quiet = async () => { await sleep(600); const n = sent(); await sleep(800); return sent() === n; };
        await takeControl(mc);
        await press();
        ok(await flows(), '[통역 시작]을 눌러도 마이크 소리가 안 감');
        await api('POST', '/api/live', { clear: true }); await api('POST', '/api/live', { clear: false });
        ok(await flows() && await mc.eval(`!!ipCap`), '다른 화면 조작 뒤에 마이크가 끊김');
        await takeControl(mc);   // 새로 고침
        ok(await seenOn(mc, `document.querySelector('#ipState').textContent.includes('마이크가 끊겼습니다')`), '새로 고친 뒤 끊김 알림이 없음');
        await press();   // 멈춤
        ok(await seenOn(mc, `!document.querySelector('#ipBtn').classList.contains('on')`), '멈춤이 안 됨');
        await press();
        ok(await flows(), '다시 시작해도 소리가 안 감');
        await press();
        ok(await seenOn(mc, `ipCap === null && !document.querySelector('#ipBtn').classList.contains('on')`) && await quiet(), '멈춰도 마이크를 놓지 않음');
      } finally { await mc.close?.(); }
    } finally {
      await api('POST', '/api/interpret', { on: false });
      await api('PUT', '/api/interpret/key', { key: '' });
      await api('PUT', '/api/settings', { interpUse: false });
      for (const x of fake.clients) x.terminate();
      fake.close();
    }
  });
  await check('📱 휴대폰으로 통역 음성 듣기: 켜야만 음성이 감 · 듣기 화면이 음성을 받아 틂 · 끄면 안 감', async () => {
    const WS = require(path.join(ROOT, 'node_modules/ws'));
    const fake = new WS.WebSocketServer({ port: GEMINI_PORT });
    fake.on('connection', ws => ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.setup) ws.send(JSON.stringify({ setupComplete: {} }));
      if (m.realtimeInput) ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA'.repeat(400) } }] }, outputTranscription: { text: '사랑합니다.' } } }));
    }));
    let mic;
    try {
      await api('PUT', '/api/interpret/key', { key: 'test-key-0123456789abcdefghij' });
      await api('PUT', '/api/settings', { interpUse: true });
      await api('POST', '/api/interpret', { listen: false, on: true });
      mic = new WS(`ws://localhost:${PORT}/ws`);
      await new Promise((res, rej) => { mic.on('open', res); mic.on('error', rej); });
      mic.send(JSON.stringify({ type: 'hello', role: 'control' }));
      const speak = () => mic.send(JSON.stringify({ type: 'interpAudio', data: 'AAAA' }));
      await c.go(BASE + '/listen', 1500);
      await c.eval(`(document.querySelector('#go').click(), 1)`);
      ok(await seen(`document.querySelector('#state').textContent.includes('꺼져')`), '듣기가 꺼졌다는 안내가 없음');
      await until(async () => (await api('GET', '/api/interpret')).status === 'listening', 4000);
      speak(); await sleep(800);
      ok(await c.eval(`played === 0`), '켜지 않았는데 음성이 옴');
      ok((await api('POST', '/api/interpret', { listen: true })).listeners === 1, '듣는 휴대폰 수가 틀림');
      await seen(`listenOn === true`, 4000);
      speak();
      ok(await seen(`played > 0`, 4000), '음성이 듣기 화면에 오지 않음');
      ok(await seen(`document.querySelector('#text').textContent.includes('사랑합니다')`), '듣기 화면에 글이 없음');
      noErr();
    } finally {
      mic?.close();
      await api('POST', '/api/interpret', { on: false, listen: false });
      await api('PUT', '/api/interpret/key', { key: '' });
      await api('PUT', '/api/settings', { interpUse: false });
      for (const x of fake.clients) x.terminate();
      fake.close();
    }
  });
  await check('휴대폰 리모컨: 허용·PIN 화면', async () => {
    await api('PUT', '/api/settings', { remote: true });
    await c.go(BASE + '/remote', 1500);
    ok(await seen(`!!document.querySelector('.big') || !!document.querySelector('#pin')`), '리모컨이 안 그려짐'); noErr();
  });
  await check('⌦ Delete 키로 슬라이드 지우기: 지금 나가는 칸(마우스가 없으면)이 지워짐 · 맥 delete(Backspace)도 · 마지막 한 장은 남김 · ⌘Z로 되돌림 · 글자 칸에서는 안 지움', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '지우기 점검', slides: [{ text: '첫째 장' }, { text: '둘째 장' }, { text: '셋째 장' }], place: true });
    await openControl(); c.errors.splice(0);
    ok(await seen(`S.items.some(i => i.id === ${JSON.stringify(it.id)})`), '조종 화면에 새 자료가 안 들어옴');
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`);
    await api('POST', '/api/live', { itemId: it.id, index: 1 });
    ok(await seen(`!!document.querySelector('#slides .slide.live[data-i="1"]')`), '나가는 칸 표시가 없음');
    const texts = async () => (await api('GET', '/api/state')).items.find(i => i.id === it.id).slides.map(x => x.text);
    // 입력 칸에 글자를 쓰는 중이면 지우지 않음
    await c.eval(`(document.querySelector('#search').focus(), document.querySelector('#search').dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })), 1)`); await sleep(400);
    ok((await texts()).length === 3, '검색 칸에서 지우기 키를 눌렀는데 슬라이드가 지워짐');
    await c.eval(`(document.activeElement.blur(), dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })), 1)`); await sleep(800);
    ok(JSON.stringify(await texts()) === JSON.stringify(['첫째 장', '셋째 장']), 'Delete 로 나가는 칸이 안 지워짐: ' + JSON.stringify(await texts()));
    ok((await c.eval(`document.querySelector('#toast').textContent`)).includes('되돌리기'), '되돌리기 안내가 없음');
    await api('POST', '/api/live', { itemId: it.id, index: 0 }); await sleep(400);
    await c.eval(`(dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })), 1)`); await sleep(800);
    ok(JSON.stringify(await texts()) === JSON.stringify(['셋째 장']), '맥 delete(Backspace)로 안 지워짐: ' + JSON.stringify(await texts()));
    await sleep(2200);   // 되돌리기 묶음(2초)과 떨어지게
    await c.eval(`(dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })), 1)`); await sleep(800);
    ok((await texts()).length === 1, '마지막 한 장까지 지워짐');
    await c.eval(`(dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', metaKey: true, bubbles: true })), 1)`); await sleep(800);
    ok((await texts()).length >= 2, '⌘Z 로 되돌아오지 않음: ' + JSON.stringify(await texts()));
    await api('POST', '/api/live', { reset: true });
    await api('DELETE', '/api/items/' + it.id);
    noErr();
  });
  await check('🎬 예배 순서에 영상 넣기: ＋ 영상 창에서 내 영상·크기·자리 저장 · ✋ 끌어서 크기·자리(그림 조절처럼) · 칸을 누르면 그 크기·자리로 멈춘 채 · ▶ 재생 단추 · 다음 자료로 가면 영상 내림 · 손으로 띄운 영상은 그대로 · 리모컨 ▶ 재생', async () => {
    const vid = (await api('GET', '/api/media')).find(m => /\.mp4$/i.test(m.url));
    ok(vid, '시험할 영상이 없음');
    // 이상한 영상 주소는 저장하지 않음
    const bad = await api('POST', '/api/items', { type: 'video', title: '나쁜 영상', slides: [{ text: '' }], video: { src: 'https://evil.example/a.mp4', place: 'zz', psz: 999 } });
    ok(bad.video?.src === '' && bad.video.place === 'full' && bad.video.psz === 60, '이상한 값을 받아들임: ' + JSON.stringify(bad.video));
    await api('DELETE', '/api/items/' + bad.id);
    const yt = await api('POST', '/api/items', { type: 'video', title: '유튜브 영상', slides: [{ text: '' }], video: { src: 'https://youtu.be/aqz-KE-bpKQ' } });
    ok(yt.video?.src === 'https://youtu.be/aqz-KE-bpKQ', '유튜브 주소를 저장하지 못함');
    await api('DELETE', '/api/items/' + yt.id);
    const txt = await api('POST', '/api/items', { type: 'text', title: '설교 본문', slides: [{ text: '본문 글' }], place: true });
    await openControl(); c.errors.splice(0);
    ok(await seen(`S.items.some(i => i.id === ${JSON.stringify(txt.id)})`), '조종 화면에 새 자료가 안 들어옴');
    await c.eval(`(select(${JSON.stringify(txt.id)}), document.querySelector('#newVideo').click(), 1)`);
    ok(await seen(`!!document.querySelector('#vSave') && [...document.querySelectorAll('#vFile option')].some(o => o.value === ${JSON.stringify(vid.url)})`), '영상 창·내 영상 목록이 안 나옴');
    await c.eval(`(() => { const q = s => document.querySelector(s), set = (s, v) => { q(s).value = v; q(s).dispatchEvent(new Event('change')); };
      q('#vTitle').value = '설교 예화'; set('#vKind', 'file'); set('#vFile', ${JSON.stringify(vid.url)}); set('#vPlace', 'tr'); q('#vSize').value = '40'; q('#vSize').dispatchEvent(new Event('input')); return 1; })()`);
    ok(await seen(`(() => { const b = document.querySelector('#vPv .vp-vid'); return b.style.width === '40%' && b.style.left === '57.5%' && b.style.top === '2.5%' && !!b.querySelector('.vthumb'); })()`), '크기·자리 미리보기가 안 바뀜');
    await c.eval(`(document.querySelector('#vSave').click(), 1)`); await sleep(1000);
    let st = await api('GET', '/api/state');
    const v = st.items.find(i => i.title === '설교 예화' && i.type === 'video');
    ok(v && v.video.src === vid.url && v.video.place === 'tr' && v.video.psz === 40 && v.video.tv && !v.video.obs, '영상 자료가 이상하게 저장됨: ' + JSON.stringify(v));
    const svc = st.services.find(x => x.id === st.currentServiceId).itemIds;
    ok(svc.indexOf(v.id) === svc.indexOf(txt.id) + 1, '고른 자료 다음에 안 들어감');
    // ✋ 끌어서 크기·자리: 영상 창의 상자를 끌면 '끌어서 정한 자리'(free)가 되고 저장됨
    await c.eval(`openVideoItem(${JSON.stringify(v.id)}), 1`); await sleep(800);
    const dragged = JSON.parse(await c.eval(`(() => {
      const bx = document.querySelector('#vPv .vp-vid'), r = document.querySelector('#vPv').getBoundingClientRect(), b = bx.getBoundingClientRect();
      const ev = (t, x, y, el) => (el || bx).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, pointerId: 1 }));
      ev('pointerdown', b.left + b.width / 2, b.top + b.height / 2); ev('pointermove', b.left + b.width / 2 - r.width * 0.3, b.top + b.height / 2 + r.height * 0.2); ev('pointerup', 0, 0);
      const h = bx.querySelector('i[data-h=se]'), b2 = bx.getBoundingClientRect();
      ev('pointerdown', b2.right, b2.bottom, h); ev('pointermove', b2.right + r.width * 0.1, b2.bottom + r.height * 0.05, h); ev('pointerup', 0, 0, h);
      const b3 = bx.getBoundingClientRect();
      return JSON.stringify({ place: document.querySelector('#vPlace').value, ratio: b3.width / b3.height, w: b3.width / r.width });
    })()`));
    ok(dragged.place === 'free' && Math.abs(dragged.ratio - 16 / 9) < 0.05 && dragged.w > 0.45 && dragged.w < 0.55, '끌어서 크기·자리가 안 바뀜: ' + JSON.stringify(dragged));
    await c.eval(`(document.querySelector('#vSave').click(), 1)`); await sleep(900);
    const fv = (await api('GET', '/api/state')).items.find(i => i.id === v.id).video;
    ok(fv.place === 'free' && fv.psz === 50 && Math.abs(fv.px - 27.5) < 1.5 && Math.abs(fv.py - 22.5) < 1.5, '끌어서 정한 자리가 저장 안 됨: ' + JSON.stringify(fv));
    // 예배당 화면에서도 그 자리에
    await api('POST', '/api/live', { itemId: v.id, index: 0 });
    let y0 = (await api('GET', '/api/state')).live.live.yt;
    ok(y0.place === 'free' && y0.psz === 50 && y0.px === fv.px, '띄운 영상에 끌어서 정한 자리가 안 들어감: ' + JSON.stringify(y0));
    const css = await c.eval(`(() => { const box = document.createElement('div'); box.className = 'wc-screen'; box.style.width = '1600px'; document.body.append(box);
      WC.render(box, { slide: { text: '' }, style: S.style, live: { yt: ${JSON.stringify(y0)} }, item: null }, 'main', { fade: false });
      const a = box.getBoundingClientRect(), b = box.querySelector('.wc-yt-in').getBoundingClientRect(); box.remove();
      return JSON.stringify({ x: (b.left - a.left) / a.width * 100, y: (b.top - a.top) / a.height * 100, w: b.width / a.width * 100 }); })()`);
    const g = JSON.parse(css);
    ok(Math.abs(g.x - fv.px) < 1 && Math.abs(g.y - fv.py) < 1 && Math.abs(g.w - 50) < 1, '예배당 화면의 영상 자리가 다름: ' + css);
    await api('POST', '/api/live', { reset: true });
    // 이상한 값은 막음
    let yb = (await api('POST', '/api/live', { yt: { file: vid.url, playing: false, place: 'free', psz: 500, px: -9, py: 'x' } })).live.yt;
    ok(yb.place === 'free' && yb.psz === 100 && yb.px === 0, '끌어서 자리 값을 막지 않음: ' + JSON.stringify(yb));
    // ▶ 영상 조작판의 [✋ 끌어서]: 손을 떼면 바로 예배당 화면에
    await api('POST', '/api/live', { yt: { place: 'tr', psz: 30 } });
    await sleep(500);
    await c.eval(`(document.querySelector('#ytBox').open = true, document.querySelector('#ytDrag').click(), 1)`); await sleep(600);
    await c.eval(`(() => { const st = document.querySelector('#ydStage'), bx = st.querySelector('.vp-vid'), r = st.getBoundingClientRect(), b = bx.getBoundingClientRect();
      const ev = (t, x, y) => bx.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, pointerId: 1 }));
      ev('pointerdown', b.left + 5, b.top + 5); ev('pointermove', b.left + 5 - r.width * 0.3, b.top + 5 + r.height * 0.4); ev('pointerup', 0, 0); return 1; })()`); await sleep(800);
    yb = (await api('GET', '/api/state')).live.live.yt;
    ok(yb.place === 'free' && yb.psz === 30 && Math.abs(yb.px - 37.5) < 1.5 && Math.abs(yb.py - 42.5) < 1.5, '[✋ 끌어서]로 바로 안 바뀜: ' + JSON.stringify(yb));
    await c.eval(`(closeDlg(), 1)`);
    await api('POST', '/api/live', { reset: true });
    await api('PUT', '/api/items/' + v.id, { video: { ...fv, place: 'tr', psz: 40 } });
    // 칸을 누르면 멈춘 채로, 정한 크기·자리로
    ok(await seen(`!!document.querySelector('#slides .slide.vslide .vplay')`), '영상 칸·▶ 재생 단추가 없음');
    await c.eval(`(document.querySelector('#slides .slide.vslide').click(), 1)`); await sleep(900);
    let y = (await api('GET', '/api/state')).live.live.yt;
    ok(y?.item === v.id && y.file === vid.url && !y.playing && y.place === 'tr' && y.psz === 40 && !y.obs, '칸을 눌러 멈춘 채로 안 나옴: ' + JSON.stringify(y));
    ok(await seen(`document.querySelector('#ytBox').open && document.querySelector('#ytPlay').textContent.includes('재생')`), '영상 조작판이 안 펼쳐짐');
    await c.eval(`(document.querySelector('#slides .vplay').click(), 1)`); await sleep(700);
    ok((await api('GET', '/api/state')).live.live.yt?.playing, '▶ 재생 단추로 재생 안 됨');
    ok(await seen(`document.querySelector('#slides .vplay').textContent.includes('일시정지')`), '재생 중인데 단추가 그대로');
    // 리모컨: 영상이 나가면 ▶ 재생·끄기
    await api('POST', '/api/live', { yt: { playing: false } });
    await c.go(BASE + '/remote', 1500);
    ok(await seen(`!!document.querySelector('[data-y=play]') && document.querySelector('[data-y=play]').textContent.includes('재생')`), '리모컨에 영상 단추가 없음');
    await c.eval(`(document.querySelector('[data-y=play]').click(), 1)`); await sleep(700);
    ok((await api('GET', '/api/state')).live.live.yt?.playing, '리모컨 ▶ 재생 안 됨');
    // 다음 자료로 가면 영상 자료의 영상은 내려감
    await api('POST', '/api/live', { itemId: txt.id, index: 0 });
    ok((await api('GET', '/api/state')).live.live.yt === null, '다른 자료로 갔는데 영상이 남음');
    // 손으로 띄운 영상은 자료를 넘겨도 그대로
    await api('POST', '/api/live', { yt: { file: vid.url, playing: false } });
    await api('POST', '/api/live', { itemId: v.id, index: 0 });
    y = (await api('GET', '/api/state')).live.live.yt;
    ok(y?.item === v.id, '영상 자료가 손으로 띄운 영상을 못 바꿈');
    await api('POST', '/api/live', { reset: true });
    await api('POST', '/api/live', { yt: { file: vid.url, playing: false } });
    await api('POST', '/api/live', { itemId: txt.id, index: 0 });
    ok((await api('GET', '/api/state')).live.live.yt?.file === vid.url, '손으로 띄운 영상이 자료를 넘기자 사라짐');
    await api('POST', '/api/live', { reset: true });
    await api('DELETE', '/api/items/' + v.id); await api('DELETE', '/api/items/' + txt.id);
    noErr();
  });
  await check('🎵 반주 음악: ＋ 반주 창에서 소리 파일 저장 · 칸을 누르면 화면은 그대로 소리만 · 다음 순서로 넘겨도 계속 · 넘기기에서 건너뜀 · 잠깐 멈춤·계속 · 천천히 멈추기(3초) · 모두 끄기 · 예배당 창에서 실제 재생 · 방송 창은 고른 때만 · 리모컨', async () => {
    // 2초짜리 시험용 소리(wav)를 만들어 올림
    const sr = 8000, n = sr * 2, wav = Buffer.alloc(44 + n * 2);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(sr, 24); wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(Math.sin(i / sr * 2 * Math.PI * 440) * 8000), 44 + i * 2);
    const fd = new FormData(); fd.append('files', new Blob([wav]), '기도반주.wav');
    const au = (await api('POST', '/api/media', fd)).find(x => /\.wav$/i.test(x.url));
    ok(au, '소리 파일을 올리지 못함');
    // 이상한 값은 막음
    const bad = await api('POST', '/api/items', { type: 'audio', title: '나쁜 반주', slides: [{ text: '' }], audio: { src: '/media/../db.json', vol: 999, sound: 'zz' } });
    ok(bad.audio?.src === '' && bad.audio.vol === 100 && bad.audio.sound === 'tv' && bad.audio.loop === true, '이상한 반주 값을 받아들임: ' + JSON.stringify(bad.audio));
    await api('DELETE', '/api/items/' + bad.id);
    const t1 = await api('POST', '/api/items', { type: 'text', title: '대표기도', slides: [{ text: '대표기도 김집사' }], place: true });
    const t2 = await api('POST', '/api/items', { type: 'text', title: '성경 봉독', slides: [{ text: '본문' }], place: true, after: t1.id });
    // 운영 화면 ＋ 반주 창: 파일 고르기·반복 끄기·크기 → 고른 자료 다음에
    await openControl(); c.errors.splice(0);
    ok(await seen(`S.items.some(i => i.id === ${JSON.stringify(t2.id)})`), '조종 화면에 새 자료가 안 들어옴');
    await c.eval(`(select(${JSON.stringify(t1.id)}), document.querySelector('#newAudio').click(), 1)`);
    ok(await seen(`!!document.querySelector('#aSave') && [...document.querySelectorAll('#aFile option')].some(o => o.value === ${JSON.stringify(au.url)})`), '반주 창·소리 파일 목록이 안 나옴');
    await c.eval(`(() => { const q = s => document.querySelector(s); q('#aTitle').value = '기도 반주'; q('#aFile').value = ${JSON.stringify(au.url)}; q('#aFile').dispatchEvent(new Event('change'));
      q('#aLoop').checked = false; q('#aVol').value = '60'; q('#aSave').click(); return 1; })()`);
    await sleep(1000);
    let st = await api('GET', '/api/state');
    const a = st.items.find(i => i.title === '기도 반주');
    ok(a && a.type === 'audio' && a.audio.src === au.url && a.audio.loop === false && a.audio.vol === 60 && a.audio.sound === 'tv', '반주 자료가 이상하게 저장됨: ' + JSON.stringify(a));
    let svc = st.services.find(x => x.id === st.currentServiceId).itemIds;
    ok(svc.indexOf(a.id) === svc.indexOf(t1.id) + 1, '고른 자료 다음에 안 들어감');
    // 대표기도 슬라이드를 띄운 채 반주 칸을 누르면: 화면(지금 자료)은 그대로, 반주만
    await api('POST', '/api/live', { itemId: t1.id, index: 0 });
    ok(await seen(`!!document.querySelector('#slides .slide.aslide .aplay')`), '반주 칸·▶ 틀기 단추가 없음');
    await c.eval(`(document.querySelector('#slides .slide.aslide').click(), 1)`); await sleep(800);
    let L = (await api('GET', '/api/state')).live.live;
    ok(L.itemId === t1.id && L.index === 0 && L.bgm?.item === a.id && L.bgm.file === au.url && L.bgm.playing && L.bgm.vol === 60 && !L.bgm.loop, '반주 칸을 누르면 화면이 바뀌거나 반주가 안 나옴: ' + JSON.stringify({ itemId: L.itemId, bgm: L.bgm }));
    ok(await seen(`!document.querySelector('#bgmBar').classList.contains('hidden') && document.querySelector('#bgmTitle').textContent.includes('기도 반주') && document.querySelector('#slides .aplay').textContent.includes('멈춤')`), '운영 화면 반주 조작판이 안 나옴: ' + await c.eval(`JSON.stringify({ bar: document.querySelector('#bgmBar').className, t: document.querySelector('#bgmTitle').textContent, p: [...document.querySelectorAll('#slides .aplay')].map(b => b.textContent), g: snap.live.bgm })`));
    // 다음 순서로 넘겨도 반주는 계속 · 이어 넘기기에서 반주 자료는 건너뜀
    await api('PUT', '/api/settings', { continuous: true });
    await api('POST', '/api/live', { step: 1 });
    L = (await api('GET', '/api/state')).live.live;
    ok(L.itemId === t2.id && L.bgm?.item === a.id && L.bgm.playing, '다음으로 넘기니 반주가 끊기거나 반주 자료로 감: ' + JSON.stringify({ itemId: L.itemId, bgm: !!L.bgm }));
    await api('PUT', '/api/settings', { continuous: false });
    // 잠깐 멈춤·계속 · 크기·반복 바꾸기 (이상한 크기는 막음)
    await sleep(600);
    let g = (await api('POST', '/api/live', { bgm: { playing: false } })).live.bgm;
    ok(!g.playing && g.pos > 0.3, '잠깐 멈춤이 안 됨: ' + JSON.stringify(g));
    g = (await api('POST', '/api/live', { bgm: { playing: true, vol: 5, loop: true } })).live.bgm;
    ok(g.playing && g.vol === 10 && g.loop, '계속·크기·반복이 안 됨: ' + JSON.stringify(g));
    // 예배당 화면 창에서 실제로 소리가 남 (방송 창은 '예배당'으로 골랐으니 안 남)
    await c.go(BASE + '/output', 1500);
    const tv = () => c.eval(`(() => bgmEl ? JSON.stringify({ src: bgmEl.src, t: bgmEl.currentTime, paused: bgmEl.paused, vol: bgmEl.volume, loop: bgmEl.loop }) : 'null')()`);
    let r = null; for (let i = 0; i < 25; i++) { r = JSON.parse(await tv()); if (r && !r.paused && r.t > 0.2) break; await sleep(200); }
    ok(r && decodeURIComponent(r.src).endsWith(decodeURIComponent(au.url)) && !r.paused && r.t > 0.2 && Math.abs(r.vol - 0.1) < 0.02 && r.loop, '예배당 화면에서 반주가 안 나옴: ' + JSON.stringify(r));
    ok(!(await c.eval(`!!document.querySelector('#screen audio, #screen video')`)), '반주 때문에 화면에 무엇이 그려짐');
    await api('POST', '/api/live', { bgm: { vol: 100 } });
    // 천천히 멈추기: 소리를 줄이다가 3초 뒤 꺼짐
    g = (await api('POST', '/api/live', { bgm: { fade: true } })).live.bgm;
    ok(g?.fade > 0 && g.playing, '천천히 멈추기가 시작 안 됨: ' + JSON.stringify(g));
    await sleep(1500);
    r = JSON.parse(await tv());
    ok(r && r.vol > 0.2 && r.vol < 0.8, '천천히 줄지 않음: ' + JSON.stringify(r));
    await sleep(2000);
    ok((await api('GET', '/api/state')).live.live.bgm === null, '3초 뒤에도 반주가 남음');
    ok(await until(async () => (await tv()) === 'null', 3000), '예배당 화면에서 반주가 안 멈춤');
    // 반복 아닌 반주가 끝나면 내려감 · 모두 끄기도 천천히
    await api('POST', '/api/live', { itemId: a.id });
    ok(await until(async () => (await api('GET', '/api/state')).live.live.bgm === null, 6000), '한 번만 틀기인데 끝나도 반주가 남음');
    await api('POST', '/api/live', { itemId: a.id });
    g = (await api('POST', '/api/live', { reset: true })).live.bgm;
    ok(g?.fade > 0, '모두 끄기에 반주가 천천히 안 꺼짐: ' + JSON.stringify(g));
    await sleep(3400);
    // 방송 창: '둘 다'일 때만
    await api('PUT', '/api/items/' + a.id, { audio: { ...a.audio, loop: true, sound: 'both' } });
    await api('POST', '/api/live', { itemId: a.id });
    await c.go(BASE + '/overlay', 1500);
    ok(await until(async () => (await tv()) !== 'null', 3000), '둘 다인데 방송 창에서 반주가 안 나옴');
    await api('POST', '/api/live', { bgm: { sound: 'tv' } });
    ok(await until(async () => (await tv()) === 'null', 3000), '예배당만인데 방송 창에서 반주가 나옴');
    // 리모컨: 반주가 나오면 멈춤·천천히 멈추기 · 순서 목록에 🎵
    await c.go(BASE + '/remote', 1500);
    ok(await seen(`!!document.querySelector('[data-g=play]') && !!document.querySelector('[data-g=fade]')`), '리모컨에 반주 단추가 없음');
    await c.eval(`(document.querySelector('[data-g=play]').click(), 1)`); await sleep(700);
    ok((await api('GET', '/api/state')).live.live.bgm?.playing === false, '리모컨 잠깐 멈춤이 안 됨');
    // 리모컨 [배경] 칸에 소리 파일은 안 나옴 (누르면 배경이 꺼지던 문제)
    await c.eval(`(document.querySelector('[data-tab=media]').click(), 1)`);
    ok(await seen(`document.querySelectorAll('[data-bg]').length > 0`), '리모컨 배경 목록이 안 나옴');
    ok(!(await c.eval(`[...document.querySelectorAll('[data-bg]')].some(b => /\\.wav$/i.test(b.dataset.bg))`)), '리모컨 배경 목록에 소리 파일이 나옴');
    // 소리 파일을 지우면 반주도 꺼짐
    await api('POST', '/api/media/delete', { names: [au.name] });
    ok((await api('GET', '/api/state')).live.live.bgm === null, '파일을 지웠는데 반주가 남음');
    await api('POST', '/api/live', { reset: true });
    for (const it of [a, t1, t2]) await api('DELETE', '/api/items/' + it.id);
    noErr();
  });
  await check('🎵 반주·🎬 영상 자료에서 ＋ 빈 슬라이드 (사용자 의견: 반주 칸이 복제됨): 칸이 늘지 않고 그 자료 바로 뒤에 빈 화면 자료 · 예전에 늘어난 반주·영상도 칸 하나', async () => {
    const au = await api('POST', '/api/items', { type: 'audio', title: '빈칸 반주', slides: [{ text: '' }, { text: '' }], place: true });   // 예전 버그로 칸이 둘
    const vi = await api('POST', '/api/items', { type: 'video', title: '빈칸 영상', slides: [{ text: '' }, { text: '' }], place: true, after: au.id });
    await c.go(BASE + '/control', 2000);
    await c.eval(`(select(${JSON.stringify(au.id)}), 1)`); await sleep(500);
    ok(await seen(`document.querySelectorAll('#slides .slide.aslide').length === 1`), '반주 칸이 하나가 아님: ' + await c.eval(`document.querySelectorAll('#slides .slide').length`));
    await c.eval(`(select(${JSON.stringify(vi.id)}), 1)`); await sleep(500);
    ok(await seen(`document.querySelectorAll('#slides .slide.vslide').length === 1`), '영상 칸이 하나가 아님');
    await c.eval(`(select(${JSON.stringify(au.id)}), 1)`); await sleep(400);
    await c.eval(`(document.querySelector('#addBlank').click(), 1)`); await sleep(900);
    const st = await api('GET', '/api/state'), svc = st.services.find(x => x.id === st.currentServiceId);
    const a2 = st.items.find(x => x.id === au.id), nx = st.items.find(x => x.id === svc.itemIds[svc.itemIds.indexOf(au.id) + 1]);
    ok(a2.slides.length === 2, '반주 자료에 칸이 또 늘어남: ' + a2.slides.length);
    ok(nx && nx.type === 'text' && nx.slides.length === 1 && !nx.slides[0].text && nx.id !== vi.id, '반주 바로 뒤에 빈 화면 자료가 안 들어감: ' + JSON.stringify(nx && { type: nx.type, title: nx.title }));
    ok(await seen(`selId === ${JSON.stringify(nx?.id)}`), '넣은 빈 화면이 골라지지 않음');
    for (const id of [au.id, vi.id, nx?.id]) if (id) await api('DELETE', '/api/items/' + id);
    noErr();
  });
  await check('🎬 유튜브 소리: 느린 컴퓨터에서 새 영상이 불러오는 중(3초 넘게)이어도 소리를 막은 것으로 알지 않음 (사용자 의견: 영상 두 개에서 한쪽을 멈추고 다른 쪽을 틀면 안 나옴) · 정말 막히면 그대로 알림', async () => {
    await c.go(BASE + '/control', 2000);
    const run = mode => c.eval(`(async () => {
      const keepYT = window.YT, keepRep = window.WC_report, rep = [];
      class P { constructor(el, o) { this.st = -1; this.m = true; setTimeout(() => o.events.onReady(), 50); }
        getPlayerState() { return this.st; } getCurrentTime() { return 0; } getDuration() { return 100; }
        playVideo() { if (this.st === 1 || this.st === 3) return; if (${JSON.stringify(mode)} === 'slow') { this.st = 3; setTimeout(() => (this.st = 1), 4500); } else if (this.m) { this.st = 1; } else this.st = 2; }
        pauseVideo() { this.st = 2; } seekTo() {} isMuted() { return this.m; } mute() { this.m = true; } unMute() { this.m = false; if (${JSON.stringify(mode)} === 'blocked') this.st = 2; }
        setVolume() {} unloadModule() {} setOption() {} }
      window.YT = { Player: P }; window.WC_YT_PLAYER = true; window.WC_report = m => rep.push(m.type);
      const box = document.createElement('div'); box.className = 'wc-screen'; box.style.cssText = 'width:640px;height:360px;position:fixed;left:0;top:0'; document.body.append(box);
      WC.render(box, { slide: { text: '' }, style: S.style, item: null, live: { yt: { id: 'aaaaaaaaaaa', pos: 0, at: Date.now(), playing: true, dur: 100, tv: true, sound: 'tv', place: 'full' } } }, 'main', { fade: false });
      await new Promise(r => setTimeout(r, 7500));
      const el = box.querySelector('.wc-yt'), out = { rep, muted: el?._player?.isMuted(), st: el?._player?.getPlayerState() };
      box.remove(); window.YT = keepYT; delete window.WC_YT_PLAYER; window.WC_report = keepRep;
      return out; })()`);
    const slow = await run('slow');
    ok(!slow.rep.includes('audioBlocked') && slow.muted === false && slow.st === 1, '불러오는 중인 영상을 소리 막힘으로 알고 소리를 끔: ' + JSON.stringify(slow));
    const blk = await run('blocked');
    ok(blk.rep.includes('audioBlocked') && blk.muted === true, '정말 소리가 막혔는데 알리지 않음: ' + JSON.stringify(blk));
    noErr();
  });
  await check('🔈 유튜브 소리만 (사용자 의견: 화면에는 안 나오고 소리만): 영상 자료 「소리만」 저장 · 띄우면 예배당 화면에 영상이 안 보이고(투명) 소리는 남 · 방송·프롬프터에는 안 띄움 · 운영 화면 조작판에서 켜고 끄기 · 끄면 다시 보임', async () => {
    const it = await api('POST', '/api/items', { type: 'video', title: '소리만 영상', slides: [{ text: '' }], video: { src: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', hide: true, sound: 'tv' }, place: true });
    ok(it.video?.hide === true, '소리만이 저장되지 않음: ' + JSON.stringify(it.video));
    const bad = await api('POST', '/api/items', { type: 'video', title: '보통 영상', slides: [{ text: '' }], video: { src: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', hide: 'x' } });
    ok(bad.video?.hide === true || bad.video?.hide === false, '소리만 값이 참/거짓이 아님');
    await api('DELETE', '/api/items/' + bad.id);
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    let y = (await api('GET', '/api/state')).live.live.yt;
    ok(y?.item === it.id && y.hide === true, '띄운 영상에 소리만이 안 들어감: ' + JSON.stringify(y));
    await openControl();
    const look = yy => c.eval(`(async () => {
      const keepYT = window.YT;
      class P { constructor(el, o) { this.st = -1; this.m = true; setTimeout(() => o.events.onReady(), 30); }
        getPlayerState() { return this.st; } getCurrentTime() { return 0; } getDuration() { return 100; } playVideo() { this.st = 1; } pauseVideo() { this.st = 2; }
        seekTo() {} isMuted() { return this.m; } mute() { this.m = true; } unMute() { this.m = false; } setVolume() {} unloadModule() {} setOption() {} }
      window.YT = { Player: P }; window.WC_YT_PLAYER = true;
      const out = {};
      for (const m of ['main', 'overlay', 'stage']) {
        const box = document.createElement('div'); box.className = 'wc-screen'; box.style.cssText = 'width:640px;height:360px;position:fixed;left:0;top:0'; document.body.append(box);
        WC.render(box, { slide: { text: '가사' }, style: S.style, item: null, live: { yt: { ...${JSON.stringify(yy)}, pos: 0, at: Date.now(), playing: true, dur: 100 } } }, m, { fade: false });
        await new Promise(r => setTimeout(r, 400));
        const el = box.querySelector(':scope > .wc-yt'), yin = el?.querySelector('.wc-yt-in');
        out[m] = el ? { op: getComputedStyle(yin).opacity, muted: el._player?.isMuted(), text: !!box.querySelector('.wc-text, .wc-line') || box.textContent.includes('가사') } : null;
        box.remove();
      }
      window.YT = keepYT; delete window.WC_YT_PLAYER;
      return out; })()`);
    const base = { id: 'aqz-KE-bpKQ', tv: true, obs: true, stage: true, sound: 'tv', place: 'full' };
    const h = await look({ ...base, hide: true });
    ok(h.main && h.main.op === '0' && h.main.muted === false, '소리만인데 예배당 화면에 영상이 보이거나 소리가 안 남: ' + JSON.stringify(h.main));
    ok(h.main.text, '소리만인데 슬라이드 글자가 안 보임');
    ok(h.overlay === null && h.stage === null, '소리만인데 방송·프롬프터에 영상이 띄워짐: ' + JSON.stringify(h));
    const hb = await look({ ...base, hide: true, sound: 'both' });
    ok(hb.overlay && hb.overlay.op === '0' && hb.overlay.muted === false, '소리 「둘 다」면 방송에서도 (안 보이게) 소리가 나야 함: ' + JSON.stringify(hb.overlay));
    const sh = await look({ ...base, hide: false });
    ok(sh.main && sh.main.op === '1' && sh.overlay && sh.stage, '소리만을 끄면 예전처럼 보여야 함: ' + JSON.stringify(sh));
    // 운영 화면 ▶ 영상 조작판: 🔈 소리만 칸
    ok(await seen(`document.querySelector('#ytHide')?.checked === true`), '조작판의 소리만 칸이 켜져 있지 않음');
    await c.eval(`(() => { const b = document.querySelector('#ytHide'); b.checked = false; b.dispatchEvent(new Event('change')); return 1; })()`); await sleep(600);
    ok((await api('GET', '/api/state')).live.live.yt?.hide === false, '조작판에서 소리만을 꺼도 안 바뀜');
    await c.eval(`(() => { const b = document.querySelector('#ytHide'); b.checked = true; b.dispatchEvent(new Event('change')); return 1; })()`); await sleep(600);
    ok((await api('GET', '/api/state')).live.live.yt?.hide === true, '조작판에서 소리만을 켜도 안 바뀜');
    // 영상 자료 칸에 🔈 소리만 표시 · ✎ 편집 창에 칸
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`); await sleep(400);
    ok(await seen(`document.querySelector('#slides .slide.vslide .vinfo')?.textContent.includes('소리만')`), '영상 칸에 소리만 표시가 없음');
    await api('POST', '/api/live', { reset: true });
    await api('DELETE', '/api/items/' + it.id);
    noErr();
  });
  await check('🎬 영상·🎵 반주 칸의 ▶ 단추: 처음 그릴 때부터 「▶ 재생」·「▶ 틀기」 글자가 보임 (사용자 의견: 글자 없는 파란 바로 보여 뜻을 모름)', async () => {
    const vi = await api('POST', '/api/items', { type: 'video', title: '단추 글자 영상', slides: [{ text: '' }], video: { src: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' }, place: true });
    const au = await api('POST', '/api/items', { type: 'audio', title: '단추 글자 반주', slides: [{ text: '' }], place: true });
    await api('POST', '/api/live', { reset: true });
    await openControl();
    const v = await c.eval(`(select(${JSON.stringify(vi.id)}), document.querySelector('#slides .vplay')?.textContent || '(없음)')`);
    ok(v.includes('재생'), '영상 칸 ▶ 단추가 처음에 빈 바: ' + JSON.stringify(v));
    const a = await c.eval(`(select(${JSON.stringify(au.id)}), document.querySelector('#slides .aplay')?.textContent || '(없음)')`);
    ok(a.includes('틀기'), '반주 칸 ▶ 단추가 처음에 빈 바: ' + JSON.stringify(a));
    await api('DELETE', '/api/items/' + vi.id); await api('DELETE', '/api/items/' + au.id);
    noErr();
  });
  await check('⏱ 영상 시작 위치 (사용자 의견: 유튜브 통성기도 음악을 선택한 곳부터): 영상 자료 창에 분:초로 저장 · 칸을 누르면 그 자리에서 멈춘 채 · 잘못 적으면 막음 · 띄운 영상 칸에 위치 막대 → 끌면 그 자리로', async () => {
    const it = await api('POST', '/api/items', { type: 'video', title: '시작 위치 영상', slides: [{ text: '' }], video: { src: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', start: 150 }, place: true });
    ok(it.video?.start === 150, '시작 위치가 저장되지 않음: ' + JSON.stringify(it.video));
    const bad = await api('POST', '/api/items', { type: 'video', title: 'x', slides: [{ text: '' }], video: { src: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', start: -5 } });
    ok(bad.video?.start === 0, '이상한 시작 위치를 받아들임: ' + bad.video?.start);
    await api('DELETE', '/api/items/' + bad.id);
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    let y = (await api('GET', '/api/state')).live.live.yt;
    ok(y?.item === it.id && Math.round(y.pos) === 150 && !y.playing, '칸을 누르면 시작 위치에서 멈춘 채로 안 나옴: ' + JSON.stringify(y && { pos: y.pos, playing: y.playing }));
    await openControl();
    // ✎ 영상 창: 분:초로 보이고 고쳐서 저장
    await c.eval(`(openVideoItem(${JSON.stringify(it.id)}), 1)`); await sleep(800);
    ok(await seen(`document.querySelector('#vStart')?.value === '2:30'`), '영상 창 시작 위치가 2:30 으로 안 보임');
    await c.eval(`(document.querySelector('#vStart').value = '1:xx', document.querySelector('#vSave').click(), 1)`); await sleep(600);
    ok((await api('GET', '/api/state')).items.find(x => x.id === it.id).video.start === 150 && await c.eval(`document.querySelector('#dlg').open`), '잘못 적은 시작 위치를 막지 않음');
    await c.eval(`(document.querySelector('#vStart').value = '1:05', document.querySelector('#vSave').click(), 1)`); await sleep(900);
    ok((await api('GET', '/api/state')).items.find(x => x.id === it.id).video.start === 65, '1:05 가 65초로 저장되지 않음');
    // 띄운 영상 칸의 위치 막대 (길이를 알면 보임) → 끌면 그 자리로
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`); await sleep(400);
    ok(await c.eval(`document.querySelector('#slides .vseek')?.classList.contains('hidden')`), '길이를 모르는데 위치 막대가 보임');
    const r = await c.eval(`(() => { snap.live.yt.dur = 300; markVideoPlay(); const sk = document.querySelector('#slides .vseek');
      const shown = !sk.classList.contains('hidden') && +sk.max === 300; sk.value = 120; sk.dispatchEvent(new Event('input')); sk.dispatchEvent(new Event('change')); return shown; })()`);
    ok(r, '띄운 영상 칸에 위치 막대가 안 보임');
    await sleep(700);
    y = (await api('GET', '/api/state')).live.live.yt;
    ok(Math.round(y.pos) === 120 && y.item === it.id, '위치 막대를 끌어도 그 자리로 안 감: ' + y.pos);
    ok((await api('GET', '/api/state')).live.live.itemId === it.id, '막대를 끄니 송출이 바뀜');
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), 1)`);
    await api('POST', '/api/live', { reset: true });
    await api('DELETE', '/api/items/' + it.id);
    noErr();
  });
  await check('▦ 슬라이드 칸 크기: 자동·1열(크게)·2열·3열 고르기 · 전체 이어 보기에도 · 다시 열어도 기억 (사용자 의견: 성경 구절 자막을 보며 고르기 어려움)', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '칸 크기 점검', slides: Array.from({ length: 6 }, (_, i) => ({ text: '구절 ' + (i + 1) })), place: true });
    await openControl();
    await c.eval(`(select(${JSON.stringify(it.id)}), 1)`); await sleep(400);
    const cols = () => c.eval(`getComputedStyle(document.querySelector('#slides')).gridTemplateColumns.split(' ').length`);
    const pick = v => c.eval(`(() => { const s = document.querySelector('#slideCols'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change')); return 1; })()`);
    for (const n of ['1', '2', '3']) { await pick(n); await sleep(200); ok(await cols() === +n, `${n}열을 골랐는데 ${await cols()}열`); }
    await pick('1'); await sleep(200);
    const w = await c.eval(`(() => { const a = document.querySelector('#slides .slide').getBoundingClientRect().width, b = document.querySelector('#slides').getBoundingClientRect().width; return a / b; })()`);
    ok(w > 0.9, '1열인데 칸이 크지 않음: ' + w);
    // 전체 이어 보기에서도
    await c.eval(`(S.settings.continuous || document.querySelector('#allView').click(), 1)`); await sleep(700);
    ok(await c.eval(`getComputedStyle(document.querySelector('#slides .allsec .grid')).gridTemplateColumns.split(' ').length`) === 1, '전체 이어 보기에서는 1열이 안 됨');
    await c.eval(`(document.querySelector('#allView').click(), 1)`); await sleep(500);
    // 다시 열어도 기억
    await openControl();
    ok(await seen(`document.querySelector('#slideCols').value === '1' && document.querySelector('#slides').dataset.cols === '1'`), '다시 여니 칸 크기를 잊음');
    await pick(''); await sleep(200);
    ok(!(await c.eval(`document.querySelector('#slides').dataset.cols`)) && await c.eval(`localStorage.getItem('wc-cols')`) === '', '자동으로 안 돌아감');
    await api('DELETE', '/api/items/' + it.id);
    noErr();
  });
  await check('📌 슬라이드 위 메뉴 줄 고정 (사용자 의견): 전체 이어 보기에서 아래로 내려도 「전체 이어 보기·칸·빈 슬라이드·곡 구성·✎ 편집」 줄이 맨 위에 보이고 눌림 · 보통 보기도 같음', async () => {
    const a = await api('POST', '/api/items', { type: 'text', title: '고정 점검 1', slides: Array.from({ length: 12 }, (_, i) => ({ text: '가 ' + (i + 1) })), place: true });
    const b = await api('POST', '/api/items', { type: 'text', title: '고정 점검 2', slides: Array.from({ length: 12 }, (_, i) => ({ text: '나 ' + (i + 1) })), place: true });
    await openControl();
    await c.eval(`(select(${JSON.stringify(a.id)}), 1)`); await sleep(300);
    const probe = () => c.eval(`(() => { const m = document.querySelector('.center-main'); m.scrollTop = m.scrollHeight; const r = m.getBoundingClientRect(), h = document.querySelector('.center-main > .row.head').getBoundingClientRect(), e = document.querySelector('#editItem').getBoundingClientRect(); const hit = document.elementFromPoint(e.left + e.width / 2, e.top + e.height / 2); return { scrolled: m.scrollTop > 100, top: Math.abs(h.top - r.top) < 2, hit: hit && (hit.id === 'editItem' || !!hit.closest('#editItem')) }; })()`);
    await c.eval(`(document.querySelector('#slideCols').value = '1', document.querySelector('#slideCols').dispatchEvent(new Event('change')), 1)`); await sleep(200);
    let r = await probe(); ok(r.scrolled && r.top && r.hit, '보통 보기에서 내리면 메뉴 줄이 안 보임: ' + JSON.stringify(r));
    await c.eval(`(S.settings.continuous || document.querySelector('#allView').click(), 1)`); await sleep(700);
    r = await probe(); ok(r.scrolled && r.top && r.hit, '전체 이어 보기에서 내리면 메뉴 줄이 안 보임: ' + JSON.stringify(r));
    await c.eval(`(document.querySelector('#allView').click(), document.querySelector('#slideCols').value = '', document.querySelector('#slideCols').dispatchEvent(new Event('change')), 1)`); await sleep(300);
    await api('DELETE', '/api/items/' + a.id); await api('DELETE', '/api/items/' + b.id);
    noErr();
  });
  await check('🎨 자막 바 모양 (사용자 의견: 이간사 자막바처럼 고르기): 9가지 · 저장·이상한 값 거름 · 고르지 않으면 예전 모양 그대로 · 긴 글도 화면 안 · 밝은 바탕은 진한 글자 · 🏷 이름 자막도 · 자막 스타일 창에서 고르기·색 묶음', async () => {
    const st0 = await api('GET', '/api/state'), before = st0.style, oldProps = st0.props || [];
    ok((before.overlay.bar || 'box') === 'box', '처음 바 모양이 기본이 아님: ' + before.overlay.bar);
    // 서버: 저장·거름
    let st = await api('PUT', '/api/style', { overlay: { bar: 'slant', accent: '#123456' } });
    ok(st.overlay.bar === 'slant' && st.overlay.accent === '#123456', '바 모양·강조 색이 저장 안 됨');
    st = await api('PUT', '/api/style', { overlay: { bar: '<script>', accent: 'red;x' } });
    ok(st.overlay.bar === 'slant' && st.overlay.accent === '#123456', '이상한 값이 들어감: ' + st.overlay.bar + ' ' + st.overlay.accent);
    st = await api('PUT', '/api/style', { overlay: { bar: 'box', accent: '#ffd76a' }, byType: { bible: { overlay: { bar: 'classic' } } } });
    ok(st.byType?.bible?.overlay?.bar === 'classic', '종류별(말씀) 바 모양이 저장 안 됨');
    const props = await api('PUT', '/api/props', { props: [{ text: '설교 · 바 점검', sub: '제목', bar: 'badge' }, { text: '이상한 모양', bar: 'evil' }] });
    ok(props[0].bar === 'badge' && !('bar' in props[1]), '이름 자막 바 모양 저장·거름이 틀림: ' + JSON.stringify(props));
    await openControl();
    // 화면: 모양마다 그려짐 · 긴 글도 화면 안
    const r = await c.eval(`(() => {
      const out = {}, long = Array.from({ length: 4 }, () => '아주 긴 자막 글이 들어와도 바 안에서 줄을 바꾸어 화면 밖으로 나가지 않아야 합니다').join('\\n');
      for (const b of WC.BARS) {
        const d = document.createElement('div'); d.className = 'wc-screen'; d.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:360px'; document.body.append(d);
        WC.render(d, { slide: { text: long, ref: '시편 46:1' }, style: { ...S.style, byType: {}, overlay: { ...S.style.overlay, bar: b } }, live: { black: false, clear: false }, item: { type: 'bible', title: 'x' } }, 'overlay', { fade: false });
        const ov = d.querySelector('.wc-ov'), R = d.getBoundingClientRect(), o = ov.getBoundingClientRect(), tx = ov.querySelector('.wc-ov-text').getBoundingClientRect();
        out[b] = { cls: ov.className, bg: ov.style.background, inside: tx.top >= R.top - 1 && tx.bottom <= R.bottom + 1 && tx.left >= R.left - 1 && tx.right <= R.right + 1,
          color: getComputedStyle(ov.querySelector('.wc-ov-text')).color };
        d.remove();
      }
      const d = document.createElement('div'); d.className = 'wc-screen'; d.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:360px'; document.body.append(d);
      WC.render(d, { slide: { text: '' }, style: S.style, live: {}, prop: { text: '설교 · 홍길동', sub: '제목', pos: 'bottom', where: 'both', bar: 'slant' }, item: null }, 'main', { fade: false });
      out.prop = d.querySelector('.wc-prop')?.className || ''; d.remove();
      return out; })()`);
    ok(!/wc-bar/.test(r.box.cls) && /rgba\(11, 29, 58, 0\.72\)/.test(r.box.bg), '기본 모양이 예전과 다름: ' + JSON.stringify(r.box));
    for (const b of ['capsule', 'slant', 'badge', 'light', 'line', 'frame', 'classic', 'fade']) ok(r[b].cls.includes('wc-bar-' + b), b + ' 모양이 안 그려짐: ' + r[b].cls);
    for (const [b, v] of Object.entries(r)) if (b !== 'prop') ok(v.inside, b + ' 모양에서 긴 글이 화면 밖으로 나감');
    ok(r.light.color === 'rgb(29, 35, 48)', '밝은 바탕인데 글자가 진하지 않음: ' + r.light.color);
    ok(r.prop.includes('wc-bar-slant'), '이름 자막에 바 모양이 안 들어감: ' + r.prop);
    // 자막 스타일 창: 그림 단추로 고르기 · 색 묶음
    await c.eval(`(document.querySelector('#dlg')?.open && closeDlg(), document.querySelector('#styleBtn').click(), 1)`); await sleep(400);
    ok(await c.eval(`document.querySelectorAll('#barPick [data-bar]').length === 9 && document.querySelector('#barPick .on')?.dataset.bar === 'box'`), '자막 스타일 창에 바 모양 9가지가 없거나 기본이 안 골라짐');
    await c.eval(`(document.querySelector('#barPick [data-bar="capsule"]').click(), document.querySelector('#palPick [data-pal="1"]').click(), 1)`); await sleep(200);
    ok(await c.eval(`!!document.querySelector('#sPvOv .wc-bar-capsule') && document.querySelector('#o_box').value === '#4a1530' && document.querySelector('#o_accent').value === '#f2c46d'`), '모양·색 묶음을 눌러도 미리보기·색이 안 바뀜');
    await c.eval(`(document.querySelector('#sSave').click(), 1)`); await sleep(400);
    st = await api('GET', '/api/state').then(x => x.style);
    ok(st.overlay.bar === 'capsule' && st.overlay.box === '#4a1530', '적용을 눌렀는데 저장 안 됨: ' + st.overlay.bar);
    // 🏷 이름 자막 창에 모양 고르기
    await c.eval(`(openProps(), 1)`); await sleep(300);
    ok(await c.eval(`document.querySelector('#pRows [data-k="bar"]')?.value === 'badge'`), '이름 자막 창에 바 모양 고르기가 없음');
    await c.eval(`(closeDlg(), 1)`);
    await api('PUT', '/api/style', { overlay: { bar: 'box', box: before.overlay.box, accent: '#ffd76a', color: before.overlay.color }, byType: before.byType || {} });
    await api('PUT', '/api/props', { props: oldProps });
    noErr();
  });
  await check('🌌 차분한 배경 5가지·절기 배경 6가지 (사용자 의견): 저장되고 · 화면에 그려지고 · 모양(테마)·리모컨 목록에도 · 처음 배경은 그대로', async () => {
    const NEW = ['curtain', 'mist', 'silk', 'glow', 'clouds', 'advent', 'xmas', 'lent', 'easter', 'pentecost', 'harvest'];
    const st0 = await api('GET', '/api/state').then(x => x.style);
    for (const m of NEW) { const st = await api('PUT', '/api/style', { main: { motion: m } }); ok(st.main.motion === m, m + ' 배경이 저장 안 됨: ' + st.main.motion); }
    await api('PUT', '/api/style', { main: { motion: st0.main.motion } });
    await openControl();
    const r = await c.eval(`(() => { const out = {};
      for (const m of ${JSON.stringify(NEW)}) {
        const d = document.createElement('div'); d.className = 'wc-screen'; d.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:360px'; document.body.append(d);
        WC.render(d, { slide: { text: '배경 점검' }, style: { ...S.style, main: { ...S.style.main, motion: m, motionOn: true } }, live: { black: false, clear: false }, item: { type: 'song', title: 'x' } }, 'main', { fade: false });
        const el = d.querySelector('.wc-motion.m-' + m); out[m] = { on: !!el, parts: el ? el.children.length : 0, name: WC.MOTIONS[m] || '', bg: el ? getComputedStyle(el).backgroundImage !== 'none' : false };
        d.remove();
      }
      return out; })()`);
    for (const m of NEW) ok(r[m].on && r[m].parts >= 1 && r[m].bg && r[m].name, m + ' 배경이 안 그려짐: ' + JSON.stringify(r[m]));
    const rem = await fetch(BASE + '/remote').then(x => x.text());
    for (const m of NEW) ok(rem.includes(`['${m}', `), '리모컨 배경 목록에 ' + m + ' 이 없음');
    await api('PUT', '/api/themes/my_bgtest01', { name: '절기 점검', motion: 'advent' });
    const th = await api('GET', '/api/state').then(x => x.settings.themes?.my_bgtest01);
    ok(th?.motion === 'advent', '모양(테마)에 절기 배경이 저장 안 됨: ' + JSON.stringify(th));
    await api('DELETE', '/api/themes/my_bgtest01').catch(() => {});
    noErr();
  });
  await check('⌨ 단축키 안내 창: 머리 [⌨ 단축키] 단추·? 키로 열림 · 넘기기·B·C·L·Esc·O·P·I·[ ]·되돌리기·Delete 가 다 적혀 있음 · 닫기 · 입력칸에서는 ? 가 안 열림', async () => {
    await openControl();
    ok(await c.eval(`!!document.querySelector('#keysBtn')`), '머리에 ⌨ 단축키 단추가 없음');
    await c.eval(`(document.querySelector('#keysBtn').click(), 1)`); await sleep(200);
    ok(await c.eval(`dlg.open && !!document.querySelector('#dlgBody table.keys')`), '단추를 눌러도 안내 창이 안 열림');
    const txt = await c.eval(`document.querySelector('#dlgBody').textContent`);
    for (const w of ['PageDown', 'PageUp', 'Esc', 'Delete', 'Shift+[', '검은 화면', '글자만 지우기', '로고 화면', '방송(유튜브) 자막', '사람 화면', 'TV 그림 끄기', '되돌리기', '다시 하기', '복사·붙여넣기', '빠른 찾기', '무선 프레젠터'])
      ok(txt.includes(w), '안내 창에 「' + w + '」 이 없음');
    const keys = await c.eval(`[...document.querySelectorAll('#dlgBody table.keys kbd')].map(k => k.textContent)`);
    for (const k of ['B', 'C', 'L', 'O', 'P', 'I', '[', ']', '?']) ok(keys.includes(k), '안내 창에 ' + k + ' 키가 없음');
    await c.eval(`(document.querySelector('#keysClose').click(), 1)`); await sleep(150);
    ok(!(await c.eval(`dlg.open`)), '닫기를 눌러도 안 닫힘');
    await c.eval(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', code: 'Slash', shiftKey: true, bubbles: true })), 1)`); await sleep(200);
    ok(await c.eval(`dlg.open && !!document.querySelector('#dlgBody table.keys')`), '? 키로 안내 창이 안 열림');
    await c.eval(`(closeDlg(), 1)`);
    // 입력칸에 커서가 있으면 ? 는 글자로 들어가야 함
    await c.eval(`(document.querySelector('#search').focus(), document.querySelector('#search').dispatchEvent(new KeyboardEvent('keydown', { key: '?', code: 'Slash', shiftKey: true, bubbles: true })), 1)`); await sleep(150);
    ok(!(await c.eval(`dlg.open`)), '찾기 칸에서 ? 를 쳤는데 안내 창이 열림');
    await c.eval(`(document.querySelector('#search').blur(), 1)`);
    noErr();
  });
  await check('📱 휴대폰·태블릿 리모컨 설정에 QR 코드 (사용자 의견: 태블릿 카메라로 비추면 바로 열림) · 리모컨 주소를 담음 · 이상한 주소는 거절', async () => {
    await openControl();
    await c.eval(`(closeDlg(), openSettings(), 1)`);
    ok(await seen(`!!document.querySelector('#stRemote')`, 5000), '설정 창이 안 열림');
    const q = JSON.parse(await until(() => c.eval(`(() => { const im = [...document.querySelectorAll('.rm-qr img')]; return im.length && im.every(i => i.complete && i.naturalWidth > 0) ? JSON.stringify(im.map(i => i.dataset.qr)) : ''; })()`), 6000) || '[]');
    const st = await api('GET', '/api/state');
    const want = [st.lan[0]].filter(Boolean).map(   // 아이폰 이름 주소(.local) QR 은 안 열려 뺌 (목사님 요청) — 글자 주소는 남음
      h => `http://${h}:${st.port}/remote`);
    ok(want.length && JSON.stringify(q) === JSON.stringify(want), 'QR이 리모컨 주소와 다르거나 그림이 안 나옴: ' + JSON.stringify({ q, want }));
    ok(await c.eval(`document.body.innerText.includes('휴대폰·태블릿에서 자막 넘기기 허용')`), '메뉴 이름이 휴대폰·태블릿으로 안 바뀜');
    // QR 그림 = 그 주소를 담은 QR (같은 부품으로 다시 만들어 견줌)
    const r = await fetch(BASE + '/api/qr.svg?u=' + encodeURIComponent(want[0]));
    const svg = await r.text();
    const qr = require('qrcode-generator')(0, 'M'); qr.addData(want[0]); qr.make();
    ok(r.ok && /image\/svg\+xml/.test(r.headers.get('content-type') || '') && svg === qr.createSvgTag({ cellSize: 8, margin: 32 }), 'QR 그림이 리모컨 주소를 담지 않음');
    for (const bad of ['', 'javascript:alert(1)', 'http://a b', 'http://' + 'x'.repeat(400)]) ok((await fetch(BASE + '/api/qr.svg?u=' + encodeURIComponent(bad))).status === 400, '이상한 주소도 QR로 만듦: ' + bad.slice(0, 30));
    await c.eval(`(closeDlg(), 1)`); noErr();
  });
  await check('리모컨 태블릿 화면: 왼쪽 조작·오른쪽 슬라이드 칸(두 줄) · 누르면 송출 · 숨긴 슬라이드는 리모컨에서도 건너뜀 · 휴대폰은 한 줄 그대로', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '리모컨 점검', slides: [{ text: '가 첫 줄\n가 둘째 줄' }, { text: '나 숨김', hidden: true }, { text: '다 첫 줄\n다 둘째 줄' }], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    try {
      await c.viewport(1024, 768);
      await c.go(BASE + '/remote', 1500);
      const t = await c.eval(`(() => { const ctl = document.querySelector('.ctl').getBoundingClientRect(), pick = document.querySelector('.pick').getBoundingClientRect(), bs = [...document.querySelectorAll('.list.slides button')]; return { side: pick.left >= ctl.right - 1 && Math.abs(pick.top - ctl.top) < 40, n: bs.length, two: getComputedStyle(bs[0].querySelector('.t2')).display !== 'none' && bs[0].querySelector('.t2').textContent === '가 둘째 줄', grid: bs.length > 1 && Math.abs(bs[0].getBoundingClientRect().top - bs[1].getBoundingClientRect().top) < 2 }; })()`);
      ok(t.side && t.two && t.grid, '태블릿 배치가 아님: ' + JSON.stringify(t));
      ok(t.n === 2, '숨긴 슬라이드가 리모컨에 나옴: ' + t.n + '칸');
      await c.eval(`(document.querySelectorAll('.list.slides button')[1].click(), 1)`); await sleep(800);
      const s = await api('GET', '/api/state');
      ok(s.live.live.index === 1 && s.live.slide?.text.startsWith('다 첫 줄'), '리모컨 칸을 눌러도 그 슬라이드가 안 나감: ' + JSON.stringify(s.live.live.index));
      await c.viewport(375, 812, true);
      await c.go(BASE + '/remote', 1500);
      const p = await c.eval(`(() => { const ctl = document.querySelector('.ctl').getBoundingClientRect(), pick = document.querySelector('.pick').getBoundingClientRect(), b = document.querySelector('.list.slides button'); return { stacked: pick.top >= ctl.bottom - 1, oneLine: getComputedStyle(b.querySelector('.t2')).display === 'none', noScroll: document.documentElement.scrollWidth <= innerWidth + 1 }; })()`);
      ok(p.stacked && p.oneLine && p.noScroll, '휴대폰 배치가 바뀜: ' + JSON.stringify(p));
    } finally { await c.viewport(); await api('POST', '/api/live', { reset: true }); }
    noErr();
  });
  await check('📱 휴대폰 리모컨: 지금 슬라이드·◀ 이전/다음 ▶ 두 줄이 화면 아래에 고정 (사용자 의견: 내용에 따라 단추가 움직여 누르기 불편) · 긴 가사·아래로 내려도 단추 자리 그대로 · 마지막 칸이 가려지지 않음 · 태블릿은 그대로', async () => {
    const it = await api('POST', '/api/items', { type: 'text', title: '리모컨 고정 점검', slides: [{ text: '짧은 줄' }, { text: '아주 긴 가사 첫 줄입니다 길게 길게 길게 길게\n둘째 줄\n셋째 줄\n넷째 줄' }, ...Array.from({ length: 14 }, (_, i) => ({ text: '가사 ' + (i + 3) }))], place: true });
    await api('POST', '/api/live', { itemId: it.id, index: 0 });
    try {
      await c.viewport(375, 812, true);
      await c.go(BASE + '/remote', 1500);
      const pos = `(() => { const b = document.querySelector('.dock [data-a=next]').getBoundingClientRect(); return Math.round(b.top) + '/' + Math.round(b.bottom); })()`;
      ok(await seen(`!!document.querySelector('.dock [data-a=next]') && getComputedStyle(document.querySelector('.dock')).position === 'fixed'`), '휴대폰에서 아래 고정 바가 없음');
      const a = await c.eval(pos);
      ok(+a.split('/')[1] <= 812 && +a.split('/')[1] > 700, '다음 단추가 화면 아래에 있지 않음: ' + a);
      await c.eval(`(document.querySelector('.dock [data-a=next]').click(), 1)`); await sleep(900);
      ok((await api('GET', '/api/state')).live.live.index === 1, '고정 바의 다음 ▶ 을 눌러도 안 넘어감');
      ok(await seen(`document.querySelector('.dock .now-t').textContent.includes('2 / 16')`), '바의 지금 슬라이드가 안 바뀜');
      const b = await c.eval(pos);
      await c.eval(`(scrollTo(0, document.body.scrollHeight), 1)`); await sleep(400);
      const r = await c.eval(`(() => { const last = [...document.querySelectorAll('.list button')].pop().getBoundingClientRect(), d = document.querySelector('.dock').getBoundingClientRect(); return { last: Math.round(last.bottom), dock: Math.round(d.top), sy: scrollY }; })()`);
      const cc = await c.eval(pos);
      ok(a === b && b === cc, '긴 가사·스크롤에 따라 단추 자리가 움직임: ' + [a, b, cc].join(' → '));
      ok(r.sy > 100 && r.last <= r.dock, '맨 아래 칸이 고정 바에 가려짐: ' + JSON.stringify(r));
      await c.eval(`(document.querySelector('.dock [data-a=prev]').click(), 1)`); await sleep(900);
      ok((await api('GET', '/api/state')).live.live.index === 0, '고정 바의 ◀ 이전 을 눌러도 안 돌아감');
      await c.viewport(1024, 768);
      await c.go(BASE + '/remote', 1500);
      const t = await c.eval(`({ pos: getComputedStyle(document.querySelector('.dock')).position, pad: document.body.style.paddingBottom })`);
      ok(t.pos !== 'fixed' && !t.pad, '태블릿에서도 아래에 고정됨: ' + JSON.stringify(t));
    } finally { await c.viewport(); await api('POST', '/api/live', { reset: true }); await api('DELETE', '/api/items/' + it.id).catch(() => {}); }
    noErr();
  });
  await check('🪟 윈도우: 검은 명령 창 없이 켜기 (사용자 의견) · 본체 글은 자료 폴더 WorshipCaster.log · 예전 실행 파일로 켜도 창 없이 다시 켬 · 다른 명령도 창이 번쩍이지 않음', async () => {
    // win-start.start: 가짜 본체(server.js)를 따로·창 없이 켜고, 본체가 낸 글이 기록 파일에 남는지 (실제 본체·5300번은 켜지 않음)
    const T = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-winstart-'));
    try {
      const app = path.join(T, 'app'), data = path.join(T, 'data');
      fs.mkdirSync(app);
      fs.writeFileSync(path.join(app, 'server.js'), "console.log('본체 켜짐 ' + process.env.WC_DATA_DIR); console.error('오류 줄'); require('fs').writeFileSync('started.txt', String(process.pid));");
      const ws = require(path.join(ROOT, 'lib', 'win-start.js'));
      const child = ws.start({ cwd: app, env: { ...process.env, WC_DATA_DIR: data } });
      ok(child && child.pid, '본체를 켜지 못함');
      ok(await until(() => fs.existsSync(path.join(app, 'started.txt')), 5000), '본체가 안 켜짐');
      const log = path.join(data, 'WorshipCaster.log');
      ok(await until(() => fs.existsSync(log) && fs.readFileSync(log, 'utf8').includes('오류 줄'), 5000), '본체 글이 기록 파일에 안 남음');
      ok(fs.readFileSync(log, 'utf8').includes('본체 켜짐 ' + data), '기록 파일 내용이 이상함: ' + fs.readFileSync(log, 'utf8').slice(0, 200));
      // 1MB 넘으면 .old 로 돌림
      fs.writeFileSync(log, 'x'.repeat(1024 * 1024 + 10));
      ok(ws.logFile(data) === log && fs.existsSync(log + '.old') && !fs.existsSync(log), '큰 기록 파일을 .old 로 돌리지 않음');
    } finally { fs.rmSync(T, { recursive: true, force: true }); }
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    // 예전 '실행.cmd'(검은 창에서 node server.js)로 켠 업데이트 사용자도 창 없이 다시 켬 · 끝없이 다시 켜지 않게 표시
    ok(/process\.platform === 'win32' && process\.stdout\.isTTY && process\.env\.WC_KEEP_CONSOLE !== '1' && !process\.env\.WC_HIDDEN_RELAUNCH/.test(srv) && srv.includes("WC_HIDDEN_RELAUNCH: '1'"), '검은 창에서 켜졌을 때 창 없이 다시 켜는 부분이 없음');
    ok(srv.indexOf("require('./lib/win-start').start({ cwd, env })") < srv.indexOf("const express = require('express')"), '창 없이 다시 켜기는 본체를 다 읽기 전에 해야 함');
    // 업데이트 뒤 다시 켤 때도 창 없이
    ok(srv.includes("winStart.start({ cwd: dir, env })") && !srv.includes('close this window to quit'), '업데이트 뒤 다시 켤 때 검은 창을 띄움');
    // 윈도우에서 부르는 명령(엣지 열기·창 올리기·창 닫기)은 모두 창 없이
    const winCalls = srv.split('\n').filter(l => /exec\(/.test(l) && /(cmd\.exe|powershell)/.test(l));
    ok(winCalls.length >= 4 && winCalls.every(l => (l.match(/exec\(/g) || []).length === (l.match(/windowsHide: true/g) || []).length), '창이 번쩍이는 윈도우 명령이 있음: ' + winCalls.filter(l => !l.includes('windowsHide')).join(' | ').slice(0, 300));
  });
  await check('📖 사진 설명서 PDF: 사진을 넣을 기준 제목이 설명서에 모두 있음 (제목을 바꾸면 PDF가 안 만들어지던 문제)', async () => {
    const md = fs.readFileSync(path.join(__dirname, '..', 'docs', '사용설명서.md'), 'utf8');
    const js = fs.readFileSync(path.join(__dirname, '..', 'tools', 'manual-pdf', 'build-pdf.js'), 'utf8');
    const keys = [...js.matchAll(/^\s*\['([^']+)',\s*'(?:before|after)'/gm)].map(m => m[1]);
    ok(keys.length > 10, 'build-pdf.js 의 기준 줄을 못 읽음: ' + keys.length);
    const miss = keys.filter(k => !md.includes(k));
    ok(!miss.length, '설명서에 없는 기준 줄 (PDF가 안 만들어짐): ' + miss.join(' / '));
  });
  await check('📖 설명서 휴대폰 리모컨: 목록은 첫 줄만 보인다고 안내 (화면과 같게 · 사용자 의견: 설명서에는 목록에서 전체 가사를 본다고 되어 있었음)', async () => {
    const md = fs.readFileSync(path.join(__dirname, '..', 'docs', '사용설명서.md'), 'utf8');
    const sec = md.slice(md.indexOf('### 휴대폰·태블릿 리모컨'), md.indexOf('**안 열리거나 안 넘어갈 때**'));
    ok(sec.length > 100, '설명서에 휴대폰 리모컨 장이 없음');
    ok(!/전체는 슬라이드 목록에서/.test(sec), '설명서가 아직 "가사 전체는 슬라이드 목록에서 본다"고 안내함');
    ok(/첫 줄만/.test(sec), '설명서에 휴대폰 목록은 첫 줄만 보인다는 안내가 없음');
    const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'remote.html'), 'utf8');
    ok(/\.list \.t2 \{ display: none; \}/.test(html), '휴대폰 목록 표시 방식이 바뀜 — 설명서도 함께 고칠 것');
  });
  await check('리모컨 [배경] 칸: 미디어 그림·영상이 보이고 누르면 예배당 배경 · 방송에도 켜고 끄기 · 배경 끄기 (영상에 화면 속 화면 없음)', async () => {
    await api('POST', '/api/live', { mediaBg: null, mediaObs: false });
    await c.go(BASE + '/remote', 1500);
    await c.eval(`(document.querySelector('[data-tab=media]').click(), 1)`); await sleep(1500);
    const r = await c.eval(`({ n: document.querySelectorAll('[data-bg]').length, url: document.querySelector('[data-bg]')?.dataset.bg, pip: [...document.querySelectorAll('.list.media video')].every(v => v.disablePictureInPicture), off: document.querySelector('[data-m=off]').disabled })`);
    ok(r.n > 0 && r.pip && r.off, '배경 칸이 이상함: ' + JSON.stringify(r));
    await c.eval(`(document.querySelector('[data-bg]').click(), 1)`); await sleep(900);
    let s = await api('GET', '/api/state');
    ok(s.live.live.mediaBg === r.url, '눌러도 배경이 안 나감: ' + s.live.live.mediaBg);
    ok(await seen(`document.querySelector('[data-bg].live')?.dataset.bg === ${JSON.stringify(r.url)} && !document.querySelector('[data-m=off]').disabled`), '나가는 배경 표시가 없음');
    await c.eval(`(document.querySelector('[data-m=obs]').click(), 1)`); await sleep(800);
    ok((await api('GET', '/api/state')).live.live.mediaObs === true, '방송에도가 안 켜짐');
    await c.eval(`(document.querySelector('[data-m=obs]').click(), 1)`); await sleep(800);
    await c.eval(`(document.querySelector('[data-m=off]').click(), 1)`); await sleep(800);
    s = await api('GET', '/api/state');
    ok(!s.live.live.mediaBg && !s.live.live.mediaObs, '배경 끄기·방송에도 끄기가 안 됨: ' + JSON.stringify({ bg: s.live.live.mediaBg, obs: s.live.live.mediaObs }));
    // 🌌 움직이는 배경: 고르면 켜지고 그 배경으로, 끄기 (운영 화면 🌌 단추와 같은 설정)
    const st0 = (await api('GET', '/api/state')).style;
    try {
      ok(await seen(`document.querySelectorAll('[data-mo]').length >= 8`), '움직이는 배경 고르기 칸이 없음');
      await c.eval(`(document.querySelector('[data-mo=aurora]').click(), 1)`);
      await until(async () => (await api('GET', '/api/state')).style.main.motion === 'aurora', 5000);
      let m = (await api('GET', '/api/state')).style.main;
      ok(m.motion === 'aurora' && m.motionOn !== false, '리모컨에서 고른 움직이는 배경이 안 됨: ' + JSON.stringify({ motion: m.motion, on: m.motionOn }));
      ok(await seen(`document.querySelector('[data-mo=aurora]').classList.contains('on')`), '고른 움직이는 배경 표시가 없음');
      await c.eval(`(document.querySelector('[data-mo=off]').click(), 1)`);
      await until(async () => (await api('GET', '/api/state')).style.main.motionOn === false, 5000);
      ok((await api('GET', '/api/state')).style.main.motionOn === false, '리모컨에서 움직이는 배경 끄기가 안 됨');
    } finally { await api('PUT', '/api/style', { ...st0, byType: st0.byType || {} }); }
    noErr();
  });

  // ── 자동 업데이트: 가짜 배포(이 컴퓨터 안)에서 받아 확인값 대조 → 자료 폴더에 설치 → 새 버전으로 다시 켜짐 ──
  await check('🔔 자동 업데이트: 안내 창·확인값 틀리면 거절·서명이 틀리면 거절·설치 뒤 새 버전으로 다시 켜짐·자료 그대로·받아 둔 파일이 바뀌면 실행 안 함·서명이 없으면 자동 설치 안 함', async () => {
    const updater = require('../lib/updater');
    ok((() => { try { updater.unpack(require('zlib').gzipSync(Buffer.concat([Buffer.from('WCU1'), (b => (b.writeUInt32BE(JSON.stringify({ version: '1.0.0', files: [['../evil.js', 1]] }).length), b))(Buffer.alloc(4)), Buffer.from(JSON.stringify({ version: '1.0.0', files: [['../evil.js', 1]] })), Buffer.from('x')]))); return false; } catch { return true; } })(), '묶음 밖 경로(../)를 막지 않음');
    // 가짜 새 버전 99.0.0 (부품 node_modules 는 위 폴더의 것을 씀 → 시험 자료 폴더를 저장소 안 임시 폴더로)
    const D2 = fs.mkdtempSync(path.join(ROOT, 'tests', '.upd-'));
    const NEW = path.join(D2, 'src');
    try {
      for (const f of ['server.js', 'package.json', 'lib', 'public']) fs.cpSync(path.join(ROOT, f), path.join(NEW, f), { recursive: true, filter: x => !x.includes(path.join('public', 'samples')) });
      const pj = JSON.parse(fs.readFileSync(path.join(NEW, 'package.json'))); pj.version = '99.0.0'; fs.writeFileSync(path.join(NEW, 'package.json'), JSON.stringify(pj));
      const pkg = updater.pack(NEW);
      // 시험용 서명 열쇠 (실제 열쇠는 쓰지 않음). 앱에는 WC_UPDATE_PUBKEY 로 시험용 공개 열쇠를 알려 줌 (가짜 배포를 쓸 때만 통함)
      const crypto = require('crypto');
      const key = crypto.generateKeyPairSync('ed25519'), other = crypto.generateKeyPairSync('ed25519');
      const signWith = (k, d) => crypto.sign(null, Buffer.from(d), k.privateKey).toString('base64');
      ok(!updater.verifySig('가', signWith(key, '가')), '시험용 공개 열쇠 없이도 서명이 맞다고 함');
      let sums = '0'.repeat(64) + '  WorshipCaster-update.wcu\n';   // 처음엔 틀린 확인값
      let sig = signWith(key, sums), noSig = false;
      const http = require('http');
      const mock = http.createServer((q, r) => {
        const M = `http://localhost:${mock.address().port}`;
        if (q.url === '/release') return r.end(JSON.stringify({ tag_name: 'v99.0.0', html_url: 'https://github.com/x', body: '## 라온예배송출 v99.0.0\n\n### 새로 생긴 것\n- **점검용 새 기능**\n\n### 받기\n| 표 |',
          assets: [{ name: 'WorshipCaster-update.wcu', browser_download_url: M + '/pkg' }, { name: 'SHA256SUMS.txt', browser_download_url: M + '/sums' },
            ...(noSig ? [] : [{ name: 'SHA256SUMS.txt.sig', browser_download_url: M + '/sig' }])] }));
        if (q.url === '/pkg') return r.end(pkg);
        if (q.url === '/sums') return r.end(sums);
        if (q.url === '/sig') return r.end(sig);
        r.statusCode = 404; r.end();
      }).listen(0);
      await sleep(200);
      const P2 = PORT + 30, B2 = `http://localhost:${P2}`;
      const DATA2 = path.join(D2, 'data');
      const env2 = { ...process.env, WC_DATA_DIR: DATA2, NO_OPEN: '1', WC_UPDATE_API: `http://localhost:${mock.address().port}/release`, WC_UPDATE_PUBKEY: updater.publicKeyText(key.publicKey) };
      const s2 = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...env2, PORT: String(P2) }, stdio: 'ignore' });
      let s3;
      const get = async u => (await fetch(B2 + u, { headers: { Origin: B2 } })).json();
      const post = async (u, b) => (await fetch(B2 + u, { method: 'POST', headers: { Origin: B2, 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) })).json();
      try {
        for (let i = 0; i < 50; i++) { try { await fetch(B2 + '/api/me'); break; } catch { await sleep(200); } }
        const item = await post('/api/items', { type: 'song', title: '업데이트 전 찬양', slides: [{ text: '가' }] });
        const u = await get('/api/update');
        ok(u.newer && u.latest === '99.0.0' && u.canInstall, '새 버전을 못 찾음: ' + JSON.stringify(u));
        ok(u.notes.includes('점검용 새 기능') && !u.notes.includes('받기'), '업데이트 내용이 이상함: ' + u.notes);
        // 운영 화면에 안내 창이 저절로 뜸
        await c.go(B2 + '/control', 2500);
        await until(() => c.eval(`!!document.querySelector('#updDlg')?.open`), 6000);   // 바쁜 컴퓨터에서도 창이 뜰 때까지
        const dl = await c.eval(`({ open: !!document.querySelector('#updDlg')?.open, t: document.querySelector('#updDlg')?.innerText || '', btn: !!document.querySelector('#updBtn'), gh: !!document.querySelector('#updDlg a[href*="github"]'),
          why: { dlg: typeof dlg !== 'undefined' && dlg.open ? (document.querySelector('#dlg h3')?.textContent || '창') : '', live: snap?.live?.itemId || null, clear: !!snap?.live?.clear,
            later: localStorage.getItem('wc-upd-later'), notice: !!document.querySelector('#winNotice'), url: location.href } })`);
        ok(dl.open && dl.t.includes('v99.0.0') && dl.t.includes('점검용 새 기능') && dl.t.includes('지금 업데이트') && dl.btn && !dl.gh && !dl.t.includes('GitHub'), '안내 창(깃허브 바로가기는 없어야 함): ' + JSON.stringify(dl));
        await c.eval(`(document.querySelector('#updDlg .upd-later').click(), 1)`);
        // 확인값이 틀리면 설치하지 않음
        const bad = await post('/api/update/install');
        ok(/확인값/.test(bad.error || '') && !fs.existsSync(path.join(DATA2, 'app-update', 'current.json')), '틀린 확인값인데 설치함: ' + JSON.stringify(bad));
        // 확인값은 맞아도 서명이 다른 열쇠로 되어 있으면 설치하지 않음 (깃허브 계정을 빼앗겨 바꿔치기한 경우)
        sums = updater.sha256(pkg) + '  WorshipCaster-update.wcu\n';
        sig = signWith(other, sums);
        const forged = await post('/api/update/install');
        ok(/서명/.test(forged.error || '') && forged.manual && !fs.existsSync(path.join(DATA2, 'app-update', 'current.json')), '서명이 틀린데 설치함: ' + JSON.stringify(forged));
        sig = signWith(key, sums);
        const boot0 = (await get('/api/boot')).boot;
        const r = await post('/api/update/install');
        ok(r.ok && r.version === '99.0.0' && r.restart, '설치 실패: ' + JSON.stringify(r));
        let now = null;
        for (let i = 0; i < 60; i++) { await sleep(300); try { const b = await get('/api/boot'); if (b.boot !== boot0) { now = await get('/api/update'); break; } } catch {} }
        ok(now && now.current === '99.0.0', '다시 켜진 뒤 새 버전이 아님: ' + JSON.stringify(now));
        const st = await get('/api/state');
        ok(st.items.some(i => i.id === item.id && i.title === '업데이트 전 찬양'), '업데이트 뒤 자료가 사라짐');
        ok(fs.existsSync(path.join(DATA2, 'db-before-v99.0.0.json')), '업데이트 전 자료 한 벌이 없음');
        await post('/api/quit');
        await sleep(800);
        // 받아 둔 프로그램 파일을 누가 바꾸면, 켤 때 확인해서 실행하지 않고 앱에 든 버전으로 켬
        const V = path.join(DATA2, 'app-update', '99.0.0');
        ok(fs.existsSync(path.join(V, '.SHA256SUMS.txt.sig')), '설치 때 서명을 남겨 두지 않음');
        fs.appendFileSync(path.join(V, 'lib', 'updater.js'), '\n// 바꿔치기\n');
        // 이번 배포에는 서명 파일이 없음 → 자동 설치 대신 [받는 곳 열기]
        noSig = true;
        const P3 = P2 + 1, B3 = `http://localhost:${P3}`;
        s3 = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...env2, PORT: String(P3) }, stdio: 'ignore' });
        for (let i = 0; i < 50; i++) { try { await fetch(B3 + '/api/me'); break; } catch { await sleep(200); } }
        const g3 = async u => (await fetch(B3 + u, { headers: { Origin: B3 } })).json();
        const u3 = await g3('/api/update');
        ok(u3.current === require('../package.json').version, '바뀐 파일이 있는데 받아 둔 버전으로 켜짐: ' + JSON.stringify(u3));
        ok(!fs.existsSync(V) && fs.readdirSync(path.join(DATA2, 'app-update', 'bad')).some(f => /^99\.0\.0/.test(f)), '바뀐 받아 둔 버전을 치우지 않음');
        ok(u3.newer && !u3.canInstall, '서명 파일이 없는데 자동 설치를 하겠다고 함: ' + JSON.stringify(u3));
        const ns = await (await fetch(B3 + '/api/update/install', { method: 'POST', headers: { Origin: B3, 'Content-Type': 'application/json' }, body: '{}' })).json();
        ok(ns.manual && /서명/.test(ns.error || '') && !fs.existsSync(path.join(DATA2, 'app-update', 'current.json')), '서명 파일이 없는데 설치함: ' + JSON.stringify(ns));
        await c.go(B3 + '/control', 2500);
        const d3 = await c.eval(`({ open: !!document.querySelector('#updDlg')?.open, go: document.querySelector('#updDlg .upd-go')?.textContent || '' })`);
        ok(d3.open && d3.go.includes('받는 곳 열기'), '서명이 없을 때 안내 창 단추: ' + JSON.stringify(d3));
        await c.eval(`(document.querySelector('#updDlg .upd-later').click(), 1)`);
        await fetch(B3 + '/api/quit', { method: 'POST', headers: { Origin: B3 } }).catch(() => {});
      } finally { s2.kill(); s3?.kill(); mock.close(); try { await fetch(B2 + '/api/quit', { method: 'POST', headers: { Origin: B2 } }); } catch {} }
      await sleep(500);
    } finally { fs.rmSync(D2, { recursive: true, force: true }); }
  });
  await check('🔔 윈도우 업데이트를 두 번 이어서 해도 새 버전으로 켜짐 (사용자 의견: 업데이트 뒤 ENOENT … app.html 만 나오고 안 켜짐) · 이미 그렇게 고장 난 본체가 켜져 있으면 다시 켤 때 끄고 새로 켬 · 멀쩡하면 그대로 둠 · 예전 폴더는 켜진 뒤 정리', async () => {
    const updater = require('../lib/updater'), crypto = require('crypto'), http = require('http');
    const D2 = fs.mkdtempSync(path.join(ROOT, 'tests', '.upw-')), DATA2 = path.join(D2, 'data'), key = crypto.generateKeyPairSync('ed25519');
    const win = path.join(D2, 'win.js'); fs.writeFileSync(win, "Object.defineProperty(process, 'platform', { value: 'win32' });");   // 윈도우처럼 (다시 켜는 방식이 다름)
    // 옛 버전을 실제 배포판으로 시험할 때: WC_TEST_OLD_SRC=<v0.27.0 을 푼 폴더>
    const mk = (v, root = ROOT) => {
      const S = path.join(D2, 's' + v);
      for (const f of ['server.js', 'package.json', 'lib', 'public']) fs.cpSync(path.join(root, f), path.join(S, f), { recursive: true, filter: x => !x.includes(path.join('public', 'samples')) });
      const p = JSON.parse(fs.readFileSync(path.join(S, 'package.json'))); p.version = v; fs.writeFileSync(path.join(S, 'package.json'), JSON.stringify(p));
      return updater.pack(S);
    };
    let ver = '98.0.0'; const old = process.env.WC_TEST_OLD_SRC;
    const pk = { '98.0.0': mk('98.0.0', old), '99.0.0': mk('99.0.0') };
    const sums = () => updater.sha256(pk[ver]) + '  WorshipCaster-update.wcu\n';
    const mock = http.createServer((q, r) => {
      const M = `http://localhost:${mock.address().port}`;
      r.end(q.url === '/release' ? JSON.stringify({ tag_name: 'v' + ver, html_url: 'https://github.com/x', body: 'x', assets: [['WorshipCaster-update.wcu', '/pkg'], ['SHA256SUMS.txt', '/sums'], ['SHA256SUMS.txt.sig', '/sig']].map(([name, u]) => ({ name, browser_download_url: M + u })) })
        : q.url === '/pkg' ? pk[ver] : q.url === '/sums' ? sums() : crypto.sign(null, Buffer.from(sums()), key.privateKey).toString('base64'));
    });
    await new Promise(r => mock.listen(0, r));
    const P = await pickPort(), B = `http://localhost:${P}`, H = { Origin: B, 'Content-Type': 'application/json' };
    const env = { ...process.env, PORT: String(P), WC_DATA_DIR: DATA2, NO_OPEN: '1', WC_UPDATE_API: `http://localhost:${mock.address().port}/release`, WC_UPDATE_PUBKEY: updater.publicKeyText(key.publicKey), NODE_OPTIONS: `--require "${win}"` };
    const run = () => spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
    const cur = async () => { try { return (await (await fetch(B + '/api/update', { headers: H })).json()).current; } catch { return ''; } };
    const boot = async () => { try { return (await (await fetch(B + '/api/boot')).json()).boot; } catch { return ''; } };
    const page = async () => (await fetch(B + '/control')).status;
    const install = async () => (await fetch(B + '/api/update/install', { method: 'POST', headers: H, body: '{}' })).json();
    const dir = v => path.join(DATA2, 'app-update', v);
    try {
      run(); ok(await until(cur, 20000), '시험 서버가 안 켜짐');
      let r = await install(); ok(r.ok, '첫 업데이트 실패: ' + JSON.stringify(r));
      ver = '99.0.0';   // 98.0.0 이 켜져 새 버전을 물어보기 전에 바꿔 둠 (한 번 물어본 답은 6시간 기억함)
      ok(await until(async () => await cur() === '98.0.0', 20000), '첫 업데이트 뒤 98.0.0 이 아님: ' + await cur());
      await until(async () => (await (await fetch(B + '/api/update', { headers: H })).json()).canInstall, 8000);
      r = await install(); ok(r.ok, '두 번째 업데이트 실패: ' + JSON.stringify(r));
      if (old) { await sleep(4000); ok(await page() >= 400, '옛 배포판인데 고장이 안 남'); run(); }   // 고장 난 옛 배포판 → 아이콘을 다시 누름
      ok(await until(async () => await cur() === '99.0.0', 20000), '두 번째 업데이트 뒤 새 버전으로 안 켜짐: ' + await cur());
      ok(await page() === 200, '업데이트 뒤 조작 화면이 안 열림');
      ok(await until(() => !fs.existsSync(dir('98.0.0')), 5000) && fs.existsSync(dir('99.0.0')), '예전 버전 폴더 정리가 이상함');
      // 멀쩡히 켜져 있을 때 한 번 더 켜면: 돌던 것을 끄지 않음
      const b0 = await boot(), again = run(); await new Promise(f => again.on('exit', f));
      ok(await boot() === b0, '멀쩡한 본체를 꺼 버림');
      // 이미 고장 난 상태(돌고 있는 폴더의 화면 파일이 없어짐) → 다시 켜면 끄고 새로 켬
      fs.rmSync(dir('99.0.0'), { recursive: true, force: true });
      ok(await page() >= 400, '고장 난 상태를 못 만듦');
      run(); ok(await until(async () => { const b = await boot(); return b && b !== b0 && await page() === 200; }, 20000), '고장 난 본체가 켜져 있으면 다시 켜도 안 살아남');
    } finally { await fetch(B + '/api/quit', { method: 'POST', headers: H }).catch(() => {}); await sleep(800); mock.close(); fs.rmSync(D2, { recursive: true, force: true }); }
  });
  await check('윈도우 아이콘: 배포 폴더에 .ico(16·32·48·256)·바로가기 스크립트가 들어가고, 실행 파일이 시작 메뉴·바탕화면 아이콘을 만듦 (스크립트는 실행하지 않고 내용만 확인)', async () => {
    // 아이콘 파일: 맥 아이콘과 같은 그림을 담은 .ico, 크기 네 가지
    const ico = fs.readFileSync(path.join(ROOT, 'assets', 'icon.ico'));
    ok(ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1, 'assets/icon.ico 가 아이콘 파일이 아님');
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + i * 16] || 256).sort((a, b) => a - b);
    ok([16, 32, 48, 256].every(n => sizes.includes(n)), '아이콘 크기가 모자람: ' + sizes.join(','));
    const b = fs.readFileSync(path.join(ROOT, 'build-dist.sh'), 'utf8');
    ok(b.includes('cp assets/icon.ico "$WIN/icon/worship-caster.ico"'), '배포 폴더에 .ico 를 넣지 않음');
    ok(b.includes('cp assets/windows-shortcuts.ps1 "$WIN/icon/make-shortcuts.ps1"'), '배포 폴더에 바로가기 스크립트를 넣지 않음');
    // 배포 스크립트의 .cmd 만드는 부분만 따로 돌려 실제로 나오는 .cmd 를 확인 (윈도우 명령은 실행하지 않음)
    const blocks = b.match(/printf '%s\\r\\n'[\s\S]*?> "\$WIN\/[^"]+\.cmd"/g) || [];
    ok(blocks.length === 2, '.cmd 만드는 곳이 2개가 아님: ' + blocks.length);
    const W = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-win-'));
    try {
      require('child_process').execFileSync('bash', ['-c', blocks.join('\n')], { env: { ...process.env, WIN: W } });
      const run = fs.readFileSync(path.join(W, '라온예배송출 실행.cmd'), 'latin1');
      const again = fs.readFileSync(path.join(W, '바탕화면 아이콘 만들기.cmd'), 'latin1');
      for (const [n, t] of [['실행', run], ['아이콘 만들기', again]]) {
        ok(/^[\x00-\x7f]*$/.test(t), `${n} .cmd 에 영문 아닌 글자가 있음 (명령 창에서 깨짐)`);
        ok(t.split('\r\n').length > 3 && !/[^\r]\n/.test(t), `${n} .cmd 줄 끝이 윈도우식(CRLF)이 아님`);
        ok(t.includes('-ExecutionPolicy Bypass') && t.includes('-File "%~dp0icon\\make-shortcuts.ps1"'), `${n} .cmd 가 바로가기 스크립트를 부르지 않음`);
      }
      const L = run.split('\r\n');
      const iStart = L.findIndex(l => l === '"%~dp0node\\node.exe" "%~dp0app\\lib\\win-start.js"'), iIcon = L.findIndex(l => l.includes('make-shortcuts.ps1'));
      ok(iStart >= 0, '실행 .cmd 가 검은 창 없이 켜는 win-start.js 를 부르지 않음 (사용자 의견: 검은 창이 떠 있어 불편)');
      ok(/^if errorlevel 1 start .*node\.exe" server\.js$/.test(L[iStart + 1] || ''), '창 없이 켜기가 실패했을 때 예전 방식으로 켜는 줄이 없음: ' + L[iStart + 1]);
      ok(!/^\s*pause\b/im.test(run) && !run.includes('Press any key'), '실행 .cmd 에 pause 가 있음 (아무 키나 누르라는 창이 남음)');
      ok(iStart >= 0 && iIcon > iStart, '프로그램을 켠 뒤에 아이콘을 만들어야 함 (아이콘 실패가 켜기를 막지 않게)');
      ok(/^if exist "%~dp0icon\\make-shortcuts\.ps1" .*-WindowStyle Hidden .*>nul 2>&1$/.test(L[iIcon]), '실행 .cmd 의 아이콘 만들기가 조용히·있을 때만 돌지 않음: ' + L[iIcon]);
      ok(/-Desktop\r?$/m.test(again) && /timeout \/t \d+/.test(again), '바탕화면 아이콘 만들기 .cmd 가 -Desktop 으로 부르지 않음');
    } finally { fs.rmSync(W, { recursive: true, force: true }); }
    // 바로가기 스크립트: 한글이 깨지지 않게 BOM, 같은 폴더의 아이콘·윗 폴더의 실행 파일을 가리킴
    const raw = fs.readFileSync(path.join(ROOT, 'assets', 'windows-shortcuts.ps1'));
    ok(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf, 'windows-shortcuts.ps1 이 UTF-8 BOM 이 아님 (윈도우 PowerShell 5.1 에서 한글이 깨짐)');
    const ps = raw.toString('utf8').slice(1);
    const code = ps.split(/\r?\n/).map(l => l.replace(/(^|\s)#.*$/, '')).join('\n');   // 설명 줄은 빼고
    ok(/\$icon\s*=\s*Join-Path \$PSScriptRoot 'worship-caster\.ico'/.test(code), '아이콘 경로가 배포 폴더의 icon\\worship-caster.ico 가 아님');
    ok(/\$root\s*=\s*Split-Path -Parent \$PSScriptRoot/.test(code) && /\$target\s*=\s*Join-Path \$root '라온예배송출 실행\.cmd'/.test(code), '바로가기 대상이 라온예배송출 실행.cmd 가 아님');
    ok(b.includes('> "$WIN/라온예배송출 실행.cmd"'), '배포 폴더의 실행 파일 이름이 스크립트와 다름');
    ok(code.includes('$l.IconLocation = "$icon,0"') && code.includes('$l.TargetPath = $target') && code.includes('$l.WorkingDirectory = $root'), '바로가기에 아이콘·대상·시작 폴더를 넣지 않음');
    ok(code.includes("GetFolderPath('Programs')") && code.includes("GetFolderPath('Desktop')"), '시작 메뉴·바탕화면 둘 다에 만들지 않음');
    ok(/param\(\[switch\]\$Desktop\)/.test(code) && /if \(\$Desktop -or \(Test-Path -LiteralPath \$desk\) -or -not \(Test-Path -LiteralPath \$mark\)\)/.test(code), '바탕화면 아이콘을 처음 한 번만(또는 -Desktop 때) 만드는 조건이 없음');
    ok(code.includes("'WorshipCaster\\desktop-shortcut-made.txt'"), '처음 한 번 표시를 자료 폴더(%APPDATA%\\WorshipCaster)에 두지 않음');
    ok((code.match(/\btry \{/g) || []).length >= 2 && (code.match(/\} catch \{/g) || []).length >= 2, '바로가기를 못 만들 때 멈추지 않게 try/catch 가 없음');
    const cnt = (re) => (code.match(re) || []).length;
    ok(cnt(/\{/g) === cnt(/\}/g) && cnt(/\(/g) === cnt(/\)/g), '괄호 짝이 맞지 않음');
    ok((code.match(/'/g) || []).length % 2 === 0 && (code.match(/"/g) || []).length % 2 === 0, '따옴표 짝이 맞지 않음');
  });
}

main().catch(e => { results.push([false, '점검 도중 멈춤', e.stack]); console.log(e); }).finally(async () => {
  global.__wcDone = true; chrome?.close(); srv?.kill();
  await sleep(300);
  try { fs.rmSync(DATA, { recursive: true, force: true }); fs.rmSync(TEST_PDF, { force: true }); fs.rmSync(FAKE_LAUNCH, { force: true }); } catch {}
  const bad = results.filter(r => !r[0]);
  console.log(`\n${bad.length ? '✗' : '✓'} ${results.length - bad.length}/${results.length} 통과${bad.length ? ' — 실패: ' + bad.map(r => r[1]).join(', ') : ''}\n`);
  process.exit(bad.length ? 1 : 0);
});
