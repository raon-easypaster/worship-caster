// 운영 화면(/control) + 웹 편집기(/editor) 공용 로직
const IS_EDITOR = location.pathname.startsWith('/editor');
const $ = s => document.querySelector(s);
const esc = WC.esc;
const TYPE = { song: '찬양', score: '악보·PDF', bible: '말씀', text: '문구', notice: '광고', ppt: 'PPT', html: 'HTML', video: '영상', audio: '반주' };
const KEEP = new Set(['song', 'score']);   // 자료실에 남는 것: 찬양(가사·악보). 나머지는 예배 순서에서 빼면 지워짐
let obsInfo = null;     // OBS 브라우저 소스가 알려 준 상태

let S = null;           // 서버 데이터
let snap = null;        // 송출 상태
let selId = null;       // 가운데에 보이는 자료
let search = '';

// ── 공통 ─────────────────────────────────────────
async function api(method, url, body) {
  const opt = { method, headers: {} };
  if (body instanceof FormData) opt.body = body;
  else if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const r = await fetch(url, opt);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { toast(j.error || '오류가 발생했습니다'); throw new Error(j.error); }
  // 내가 바꾼 내용은 실시간 연결 상태와 상관없이 바로 화면에 반영
  if (method !== 'GET' && !url.startsWith('/api/live') && S) { clearTimeout(api._t); api._t = setTimeout(() => reload().catch(() => {}), 120); }
  return j;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200); }
const item = id => S.items.find(i => i.id === id);
const mediaName = u => decodeURIComponent(String(u || '').split('/').pop());
const service = () => S.services.find(s => s.id === S.currentServiceId);
// 모양(테마) 고르기 목록: 교회가 만든 '내 모양'을 맨 위에
const myThemes = () => Object.entries(S?.settings?.themes || {});
const themeOpts = cur => (myThemes().length ? `<optgroup label="🎨 내 모양">${myThemes().map(([k, t]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup><optgroup label="기본 모양">` : '')
  + Object.entries(WC.THEMES).map(([k, t]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(t.name)}</option>`).join('') + (myThemes().length ? '</optgroup>' : '');
// 글꼴 목록: 프로그램에 든 글꼴 + 교회가 올린 '내 글꼴'(⚙︎ 설정 → 🔤 내 글꼴)
const allFonts = () => [...WC.FONTS, ...(S?.settings?.fonts || []).map(f => [`'${f.family}', sans-serif`, '🔤 ' + f.name])];
// 새로 넣을 때 처음 쓸 모양 (⚙︎ 설정 → 🎨 모양에서 정함)
const defTheme = (kind, fallback = '') => { const v = S?.settings?.themeDefaults?.[kind]; return v != null && (WC.THEMES[v] || S.settings.themes?.[v]) ? v : fallback; };

async function reload() {
  S = await api('GET', '/api/state');
  WC.setThemes(S.settings?.themes);
  if (!snap) snap = S.live;
  renderAll();
  if (S.recovered && !IS_EDITOR && !$('#dlg').open) showRecovered(S.recovered);
}
// 자료 파일이 깨져 보관본으로 되살렸을 때 한 번 알림 (깨진 파일은 지우지 않고 남겨 둠)
function showRecovered(r) {
  const body = openDlg(`
    <div class="dlg-head"><h3>⚠️ 자료 파일을 되살렸습니다</h3></div>
    <p>저장된 자료 파일(db.json)이 깨져서 읽지 못했습니다.</p>
    ${r.from ? `<p><b>가장 최근 보관본(${esc(r.from)})으로 되살렸습니다.</b> 그 뒤에 고친 내용은 빠졌을 수 있으니 오늘 예배 순서를 한 번 확인해 주세요.</p>`
      : '<p><b>되살릴 보관본이 없어 예시 자료로 시작했습니다.</b> 백업 파일이 있으면 ⚙︎ 설정 → 💾 백업에서 되살리세요.</p>'}
    <p class="muted small">깨진 파일은 지우지 않고 자료 폴더에 <code>${esc(r.broken)}</code> 로 남겨 두었습니다.</p>
    <div class="dlg-foot"><button class="btn primary" id="recOk">확인</button></div>`);
  body.querySelector('#recOk').onclick = () => { api('POST', '/api/recovered/ok').catch(() => {}); S.recovered = null; closeDlg(); };
}

// ── 화면 그리기 ─────────────────────────────────
function renderAll() { renderBrand(); renderServices(); renderLib(); renderSlides(); renderLive(); }
// 맨 위 '라온예배송출' 앞 로고: ⚙︎ 설정 → 타이틀 로고 (없으면 ✝)
function renderBrand() {
  const url = S?.settings?.titleLogo || '', old = $('#brandMark');
  if (!old || (old.dataset.url || '') === url) return;
  const el = url ? Object.assign(document.createElement('img'), { className: 'brand-mark', src: url, alt: '' }) : Object.assign(document.createElement('span'), { className: 'brand-cross', textContent: '✝' });
  el.id = 'brandMark'; el.dataset.url = url;
  old.replaceWith(el);
}

function renderServices() {
  const sel = $('#serviceSel');
  sel.innerHTML = S.services.map(s => `<option value="${s.id}" ${s.id === S.currentServiceId ? 'selected' : ''}>${esc(s.date)} ${esc(s.name)}</option>`).join('') || '<option>예배 순서 없음</option>';
  const svc = service();
  const ol = $('#serviceList');
  ol.innerHTML = '';
  (svc?.itemIds || []).forEach((id, i) => {
    const it = item(id); if (!it) return;
    const li = document.createElement('li');
    li.className = (id === selId ? 'sel ' : '') + (snap?.live.itemId === id ? 'live' : '') + (snap?.live.bgm?.item === id ? ' bgm' : '');
    li.innerHTML = `<span class="badge">${TYPE[it.type] || ''}</span><span class="t">${esc(it.title)}</span>${it.noBroadcast ? '<span class="badge tv" title="유튜브 방송에는 나가지 않음">TV만</span>' : ''}
      <span class="acts"><button class="icon" data-a="copy" title="복제 — 똑같은 것을 바로 아래에 하나 더 (⌘C · ⌘V 도 됨)">⧉</button><button class="icon" data-a="up" title="위로">↑</button><button class="icon" data-a="down" title="아래로">↓</button><button class="icon" data-a="rm" title="순서에서 빼기">✕</button></span>`;
    li.onclick = e => {
      const a = e.target.dataset.a;
      if (!a) return select(id, { scroll: true });   // 📜 전체 이어 보기면 그 자료 자리로 옮김
      e.stopPropagation();
      if (a === 'copy') return copyItem(id, id);
      const ids = [...svc.itemIds];
      if (a === 'rm') {
        if (!KEEP.has(it.type) && !it.kept && !S.services.some(x => x.id !== svc.id && x.itemIds.includes(id)) && !confirm(`'${it.title}'을(를) 순서에서 빼면 지워집니다. 뺄까요?\n(찬양은 자료실에 남습니다)`)) return;
        ids.splice(i, 1);
      }
      if (a === 'up' && i > 0) [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
      if (a === 'down' && i < ids.length - 1) [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]];
      saveService(ids);
    };
    // 끌어서 순서 옮기기 (↑↓ 화살표도 그대로)
    li.draggable = true;
    li.dataset.idx = i;
    li.addEventListener('dragstart', e => { e.dataTransfer.setData('application/x-wc-svc', String(i)); e.dataTransfer.effectAllowed = 'move'; li.classList.add('dragging'); });
    li.addEventListener('dragend', () => { li.classList.remove('dragging'); ol.querySelectorAll('.drop-before,.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after')); });
    li.addEventListener('dragover', e => {
      if (![...e.dataTransfer.types].includes('application/x-wc-svc')) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const r = li.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
      ol.querySelectorAll('.drop-before,.drop-after').forEach(x => x !== li && x.classList.remove('drop-before', 'drop-after'));
      li.classList.toggle('drop-after', after); li.classList.toggle('drop-before', !after);
    });
    li.addEventListener('dragleave', e => { if (!li.contains(e.relatedTarget)) li.classList.remove('drop-before', 'drop-after'); });
    li.addEventListener('drop', e => {
      const from = +e.dataTransfer.getData('application/x-wc-svc');
      if (!Number.isInteger(from)) return;
      e.preventDefault();
      const after = li.classList.contains('drop-after');
      li.classList.remove('drop-before', 'drop-after');
      const ids = moveIdx(svc.itemIds, from, i + (after ? 1 : 0));
      if (ids.join() !== svc.itemIds.join()) saveService(ids);
    });
    ol.appendChild(li);
  });
}
// 순서 목록에서 from 번째를 to 자리(원래 목록 기준, 그 앞)로 옮긴 새 목록
function moveIdx(list, from, to) {
  const ids = [...list];
  if (from < 0 || from >= ids.length) return ids;
  const [x] = ids.splice(from, 1);
  ids.splice(to > from ? to - 1 : to, 0, x);
  return ids;
}

// 같은 자료 알아보기: 찬양 자료실(찬양·악보)에서 제목이 같은 것 (띄어쓰기·대소문자 무시)
const normTitle = t => String(t || '').normalize('NFC').replace(/\s+/g, '').toLowerCase();
const sameInLib = (title, exceptId) => S.items.filter(i => KEEP.has(i.type) && i.id !== exceptId && normTitle(i.title) && normTitle(i.title) === normTitle(title));
function askDup(title, exceptId) {
  const d = sameInLib(title, exceptId);
  if (!d.length) return true;
  return confirm(`찬양 자료실에 똑같은 자료 '${d[0].title}'이(가) 이미 있습니다${d.length > 1 ? ` (${d.length}개)` : ''}.\n\n그래도 하나 더 넣을까요?\n[확인] 하나 더 넣기 · [취소] 넣지 않기 (자료실에서 찾아 ＋로 예배 순서에 넣으세요)`);
}

// 찬양 자료실: 여러 곡 골라 한 번에 지우기
let libPicking = false;
const libPicked = new Set();
let libShown = [];
function libBar() {
  const shown = libShown.filter(i => libPicked.has(i.id)).length;
  $('#libBar').classList.toggle('hidden', !libPicking);
  $('#libPick').classList.toggle('on', libPicking);
  $('#libCnt').textContent = search.trim() ? `${shown}/${libShown.length}곡` : `${libPicked.size}곡`;
  $('#libCnt').title = search.trim() ? `검색된 ${libShown.length}곡 가운데 ${shown}곡을 골랐습니다` : `${libPicked.size}곡을 골랐습니다`;
  $('#libAll').checked = libShown.length > 0 && shown === libShown.length;
  $('#libDel').disabled = !libPicked.size;
}
function initLibPick() {
  $('#libPick').onclick = () => { libPicking = !libPicking; libPicked.clear(); renderLib(); };
  $('#libDone').onclick = () => { libPicking = false; libPicked.clear(); renderLib(); };
  $('#libAll').onchange = e => { libShown.forEach(i => (e.target.checked ? libPicked.add(i.id) : libPicked.delete(i.id))); renderLib(); };
  $('#libDel').onclick = async () => {
    const ids = [...libPicked].filter(id => S.items.some(i => i.id === id));
    if (!ids.length) return toast('지울 곡을 고르세요');
    const inSvc = ids.filter(id => S.services.some(s => s.itemIds.includes(id))).length;
    const names = ids.slice(0, 8).map(id => '· ' + S.items.find(i => i.id === id).title).join('\n') + (ids.length > 8 ? `\n… 외 ${ids.length - 8}곡` : '');
    if (!confirm(`골라 둔 ${ids.length}곡을 자료실에서 지울까요?\n\n${names}${inSvc ? `\n\n이 가운데 ${inSvc}곡은 예배 순서에 들어 있어 순서에서도 빠집니다.` : ''}`)) return;
    const r = await api('POST', '/api/items/delete', { ids });
    if (ids.includes(selId)) selId = null;
    libPicking = false; libPicked.clear();
    toast(`${r.deleted}곡을 지웠습니다`);
  };
}

function renderLib() {
  const ul = $('#libList');
  ul.innerHTML = '';
  const q = search.trim().normalize('NFC').toLowerCase();
  const abc = $('#libSort')?.value === 'abc';
  // 검색하면 찬양 자료실뿐 아니라 모든 자료(말씀·문구·광고·PPT·HTML — 다른 예배 순서의 것도)에서 찾음 (사용자 의견)
  //   제목·글·구절 표시·슬라이드 이름·PPT 글자 칸까지. ☑ 고르기(여러 곡 지우기)는 예전처럼 자료실 것만
  const inLib = i => KEEP.has(i.type) || i.kept;
  const hay = i => [i.title, ...(i.slides || []).flatMap(s => [s.text, s.ref, s.label, ...(s.elements || []).filter(e => e.type === 'text').map(e => e.text)])]
    .filter(Boolean).join('\n').normalize('NFC').toLowerCase();
  const list = S.items.filter(i => (q && !libPicking) || inLib(i)).filter(i => !q || hay(i).includes(q))
    .sort(abc ? (a, b) => a.title.localeCompare(b.title, 'ko') : (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  libShown = list;
  ul.classList.toggle('picking', libPicking);
  for (const it of list) {
    const li = document.createElement('li');
    if (libPicking) {
      li.className = 'pick' + (libPicked.has(it.id) ? ' picked' : '');
      li.innerHTML = `<input type="checkbox" ${libPicked.has(it.id) ? 'checked' : ''} tabindex="-1"><span class="badge">${TYPE[it.type] || ''}</span><span class="t">${esc(it.title)}</span>`;
      li.onclick = e => { e.preventDefault(); libPicked.has(it.id) ? libPicked.delete(it.id) : libPicked.add(it.id); renderLib(); };
      ul.appendChild(li);
      continue;
    }
    li.className = (it.id === selId ? 'sel ' : '') + (snap?.live.itemId === it.id ? 'live' : '');
    // 자료실 밖 자료(예배 순서에 딸린 것)는 어느 예배 순서에 있는지 작게 보이고, 여기서 지우지는 않음 (그 순서에서 ✕)
    const lib = inLib(it), svcs = lib ? [] : S.services.filter(v => v.itemIds.includes(it.id));
    const where = svcs.length ? `<span class="where muted small" title="${esc(svcs.map(v => `${v.date || ''} ${v.name || ''}`.trim()).join(' · '))}">${esc(svcs[0].id === S.currentServiceId ? '지금 순서' : (svcs[0].date || '').slice(5).replace('-', '/') || svcs[0].name || '')}</span>` : '';
    li.innerHTML = `<span class="badge">${TYPE[it.type] || ''}</span><span class="t">${esc(it.title)}</span>${where}${it.noBroadcast ? '<span class="badge tv" title="유튜브 방송에는 나가지 않음">TV만</span>' : ''}
      <span class="acts"><button class="icon" data-a="add" title="예배 순서에 추가">＋</button>${lib ? '<button class="icon" data-a="del" title="삭제">🗑</button>' : ''}</span>`;
    li.onclick = async e => {
      const a = e.target.dataset.a;
      if (!a) return select(it.id);
      e.stopPropagation();
      if (a === 'add') {
        if (!service()) await api('POST', '/api/services', { name: '주일 예배' }).then(s => { S.services.push(s); S.currentServiceId = s.id; });
        const ids = [...service().itemIds], at = ids.indexOf(afterId());
        if (at >= 0) ids.splice(at + 1, 0, it.id); else ids.push(it.id);
        saveService(ids); toast('예배 순서에 넣었습니다');
      }
      if (a === 'del' && confirm(`'${it.title}' 을(를) 삭제할까요?`)) { await api('DELETE', '/api/items/' + it.id); if (selId === it.id) selId = null; }
    };
    ul.appendChild(li);
  }
  if ($('#libBar')) libBar();
}

// 전체 이어 보기: 운영 화면은 서버 설정(이어 넘기기와 함께), 웹 편집기는 이 브라우저에만 기억
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const allViewOn = () => IS_EDITOR ? lsGet('wc-all-view') === '1' : !!S?.settings?.continuous;
const allFold = new Set(JSON.parse(lsGet('wc-all-fold') || '[]'));
let allLiveKey = '';
function slideCard(it, s, i, tag, grp) {
  const d = document.createElement('div');
  const isLive = snap?.live.itemId === it.id && snap.live.index === i;
  d.className = 'slide' + (isLive ? ' live' : '');
  d.dataset.item = it.id; d.dataset.i = i;
  // 곡 구성(1절·후렴…)에 속한 칸: 번호와 아래 띠를 그 구성 색으로 (ProPresenter 처럼 어느 부분인지 한눈에)
  if (grp) { d.classList.add('grouped'); d.style.setProperty('--g', groupColor(grp)); }
  d.innerHTML = `<span class="num">${i + 1}</span>${tag || ''}<div class="wc-screen"></div>`;
  WC.thumb(d.querySelector('.wc-screen'), s, S.style, it);
  d.onclick = () => IS_EDITOR ? openItemEditor(it.id, it.slides.indexOf(s)) : goLive({ itemId: it.id, index: i });
  if (it.type === 'video') return videoCard(d, it);
  if (it.type === 'audio') return audioCard(d, it);
  // 오른쪽 클릭 = 빠른 수정 (오타 등) · 칸 오른쪽 아래 작은 [✎ 빠른 수정] 단추로도 (누르면 송출하지 않고 수정 창만)
  if (!s.elements?.length && !s.html && !s.htmlFile) {
    d.oncontextmenu = e => { e.preventDefault(); quickEdit(it, s); };
    const q = document.createElement('button');
    q.type = 'button'; q.className = 'qedit'; q.textContent = '✎ 빠른 수정'; q.title = '슬라이드 글자만 바로 고칩니다 (오른쪽 클릭과 같음)';
    q.onclick = e => { e.stopPropagation(); quickEdit(it, s); };
    d.appendChild(q);
  }
  // 칸 오른쪽 위 [⤡ 크기]: 그림(PPT 그림·악보·사진·추가 그림)이 있는 장은 마우스로 크기·자리 조절
  if (!IS_EDITOR && canResize(s)) {
    const z = document.createElement('button');
    z.type = 'button'; z.className = 'srz'; z.textContent = '⤡ 크기'; z.title = '그림 크기·자리를 마우스로 바꿉니다 (송출하지 않음)';
    z.onclick = e => { e.stopPropagation(); openResize(it, s); };
    d.appendChild(z);
  }
  // 칸 오른쪽 위 [✋ 글상자]: 글자가 있는 장은 글자 자리를 마우스로 끌어 옮김 (이 슬라이드만, 사용자 의견)
  if (!IS_EDITOR && canTbox(s)) {
    const t = document.createElement('button');
    t.type = 'button'; t.className = 'stb'; t.textContent = '✋ 글상자'; t.title = '글자 자리를 마우스로 끌어 옮깁니다 (송출하지 않음)';
    if (canResize(s)) t.classList.add('under');
    t.onclick = e => { e.stopPropagation(); openTextBox(it, s); };
    d.appendChild(t);
  }
  // 칸 왼쪽 아래 작은 [숨기기]: 이 슬라이드만 송출·이어 넘기기에서 건너뜀 (내용은 그대로, ↺ 다시 보이기로 되돌림)
  const h = document.createElement('button');
  h.type = 'button'; h.className = 'shide'; h.textContent = '숨기기'; h.title = '이 슬라이드만 건너뜁니다. 내용은 지우지 않습니다 (↺ 다시 보이기로 되돌림)';
  h.onclick = e => { e.stopPropagation(); setSlideHidden(it, s, true); };
  d.appendChild(h);
  slideDragOn(d, it, s);
  return d;
}
// 🎬 영상 자료 칸: 영상 그림 · 이름 · 크기·자리, [▶ 재생] (누르면 띄우고 바로 재생, 다시 누르면 일시정지)
const ytIdOf = v => { v = String(v || ''); if (/^[\w-]{11}$/.test(v)) return v; const m = v.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|live|embed|v)\/)([\w-]{11})/); return m ? m[1] : ''; };
const PLACE_NAME = { full: '화면 가득', tr: '오른쪽 위 작게', tl: '왼쪽 위 작게', br: '오른쪽 아래 작게', bl: '왼쪽 아래 작게', free: '✋ 끌어서 정한 자리' };
// 영상 상자 자리 (16:9 화면의 %): 예배당 화면(render.js ytPlaceCss)과 같은 셈 — 16:9 이라 세로 % = 가로 %
const clampN = (n, lo, hi, d) => { n = Number(n); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
function vGeom(v) {
  if (v.place === 'free') { const w = clampN(v.psz, 10, 100, 35); return { x: clampN(v.px, 0, 100 - w, 0), y: clampN(v.py, 0, 100 - w, 0), w }; }
  if (!['tr', 'tl', 'br', 'bl'].includes(v.place)) return { x: 0, y: 0, w: 100 };
  const w = clampN(v.psz, 20, 60, 35), m = 2.5;
  return { x: v.place[1] === 'r' ? 100 - w - m : m, y: v.place[0] === 't' ? m : 100 - w - m, w };
}
// ✋ 끌어서 크기·자리 (⤡ 그림 크기 조절처럼): 가운데를 끌면 옮기고, 모서리를 끌면 크기(16:9 그대로). 끌면 '끌어서 정한 자리'가 됨
//   v: { place, psz, px, py } (이 함수가 고침) · thumb: 상자 안 그림 HTML · onChange(v, done) — done 은 손을 뗐을 때
function vPlaceStage(stage, v, thumb, onChange) {
  stage.innerHTML = `<div class="vp-slide">설교 화면 (뒤로 보임)</div><div class="vp-vid" title="끌어서 옮기기 · 모서리를 끌면 크기">${thumb || '<span>영상</span>'}<i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div>`;
  const bx = stage.querySelector('.vp-vid'), r1 = n => Math.round(n * 10) / 10;
  const paint = () => { const g = vGeom(v); Object.assign(bx.style, { left: g.x + '%', top: g.y + '%', width: g.w + '%', height: g.w + '%' }); };
  let drag = null;
  bx.addEventListener('pointerdown', e => {
    e.preventDefault();
    drag = { h: e.target.dataset.h || 'move', x0: e.clientX, y0: e.clientY, g0: vGeom(v), r: stage.getBoundingClientRect() };
    try { bx.setPointerCapture(e.pointerId); } catch {}
  });
  bx.addEventListener('pointermove', e => {
    if (!drag) return;
    const { h, g0, r } = drag, dx = (e.clientX - drag.x0) / r.width * 100, dy = (e.clientY - drag.y0) / r.height * 100;
    let g;
    if (h === 'move') g = { w: g0.w, x: clampN(g0.x + dx, 0, 100 - g0.w, 0), y: clampN(g0.y + dy, 0, 100 - g0.w, 0) };
    else {
      const sx = h.includes('e') ? dx : -dx, sy = h.includes('s') ? dy : -dy;
      const ax = h.includes('w') ? g0.x + g0.w : g0.x, ay = h.includes('n') ? g0.y + g0.w : g0.y;   // 붙잡아 두는 맞은편 모서리
      const room = Math.min(h.includes('w') ? ax : 100 - ax, h.includes('n') ? ay : 100 - ay);
      const w = clampN(g0.w + (Math.abs(sx) >= Math.abs(sy) ? sx : sy), 10, Math.max(10, room), g0.w);
      g = { w, x: h.includes('w') ? ax - w : ax, y: h.includes('n') ? ay - w : ay };
    }
    Object.assign(v, { place: 'free', psz: Math.round(g.w), px: r1(g.x), py: r1(g.y) });
    paint(); onChange(v, false);
  });
  const end = () => { if (!drag) return; drag = null; onChange(v, true); };
  bx.addEventListener('pointerup', end); bx.addEventListener('pointercancel', end);
  paint();
  return { paint, setThumb: html => { const t = bx.querySelector('.vthumb, span'); if (t) t.outerHTML = html || '<span>영상</span>'; } };
}
// 지금 띄운 영상을 끌어서 크기·자리 맞추기 (▶ 영상 조작판의 [✋ 끌어서]) — 손을 떼면 바로 예배당 화면에
function openYtDrag() {
  const y = snap?.live?.yt; if (!y) return toast('먼저 영상을 띄우세요');
  const g = vGeom(y), v = { place: 'free', psz: Math.round(g.w), px: g.x, py: g.y };
  const body = openDlg(`
    <div class="dlg-head"><h3>✋ 영상 크기·자리</h3><button class="icon" data-x>✕</button></div>
    <p class="muted small" style="margin:0 0 8px">가운데를 끌면 옮기고, 모서리를 끌면 크기가 바뀝니다(비율 그대로). 손을 떼면 바로 예배당 화면에 적용됩니다. 방송(OBS)·프롬프터는 화면 가득.</p>
    <div class="vplace-pv big" id="ydStage"></div>
    <div class="row" style="margin-top:8px"><button class="btn sm" data-yp="full">화면 가득</button><button class="btn sm" data-yp="tr">오른쪽 위</button><button class="btn sm" data-yp="tl">왼쪽 위</button><button class="btn sm" data-yp="br">오른쪽 아래</button><button class="btn sm" data-yp="bl">왼쪽 아래</button><span class="muted small" id="ydInfo"></span></div>
    <div class="dlg-foot"><button class="btn primary" data-x>닫기</button></div>`);
  const info = body.querySelector('#ydInfo');
  const show = () => (info.textContent = `크기 ${v.psz}%`);
  const st = vPlaceStage(body.querySelector('#ydStage'), v, videoThumbHTML(y.file || y.id), (vv, done) => { show(); if (done) goLive({ yt: { place: 'free', psz: vv.psz, px: vv.px, py: vv.py } }).catch(() => {}); });
  body.querySelectorAll('[data-yp]').forEach(b => (b.onclick = () => {
    const p = b.dataset.yp;
    Object.assign(v, { place: p, psz: p === 'full' ? 100 : 35 }); const gg = vGeom(v); st.paint(); show();
    goLive({ yt: { place: p, ...(p === 'full' ? {} : { psz: 35 }) } }).catch(() => {});
    Object.assign(v, { place: 'free', psz: Math.round(gg.w), px: gg.x, py: gg.y });   // 이어서 끌면 그 자리부터
  }));
  show();
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
}
function videoThumbHTML(src) {
  if (/^\/media\//.test(src || '')) return `<video class="vthumb" src="${esc(src)}#t=0.5" muted preload="metadata" disablepictureinpicture></video>`;
  const id = ytIdOf(src);
  return id ? `<div class="vthumb" style="background-image:url('https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg')"></div>` : '<div class="vthumb"></div>';
}
function videoCard(d, it) {
  const v = it.video || {};
  d.classList.add('vslide');
  d.querySelector('.wc-screen').innerHTML = videoThumbHTML(v.src) +
    `<div class="vinfo"><b>🎬 ${esc(it.title)}</b><span>${v.src ? (/^\/media\//.test(v.src) ? '📁 내 영상' : '유튜브') + (v.start ? ' · ⏱ ' + WC.fmt(v.start) + '부터' : '') + ' · ' + (v.hide ? '🔈 소리만' : (PLACE_NAME[v.place] || '화면 가득') + (v.place && v.place !== 'full' ? ` ${v.psz || 35}%` : '')) : '⚠ 영상을 고르세요 (✎ 편집)'}</span></div>`;
  if (IS_EDITOR) return d;
  const p = document.createElement('button');
  p.type = 'button'; p.className = 'vplay'; p.dataset.item = it.id;
  p.title = '이 영상을 띄우고 바로 재생합니다 (칸을 누르면 멈춘 채로 띄움)';
  p.onclick = async e => {
    e.stopPropagation();
    const y = snap?.live?.yt;
    if (y?.item === it.id) return goLive({ yt: { playing: !y.playing } }).catch(() => {});
    await goLive({ itemId: it.id, index: 0 }).catch(() => {});
    if (snap?.live?.yt?.item === it.id) goLive({ yt: { playing: true } }).catch(() => {});
    else toast('영상을 띄우지 못했습니다. ✎ 편집에서 영상을 다시 고르세요');
  };
  // ⏱ 이 영상이 떠 있으면 칸 아래에 위치 막대: 끌어서 원하는 곳으로 옮긴 뒤 ▶ 재생 (사용자 의견: 선택한 곳부터 재생)
  const sk = document.createElement('input');
  sk.type = 'range'; sk.className = 'vseek hidden'; sk.min = 0; sk.max = 100; sk.step = 1; sk.dataset.item = it.id;
  sk.title = '끌어서 원하는 곳으로 — 그 자리부터 나옵니다';
  for (const ev of ['click', 'pointerdown', 'mousedown']) sk.addEventListener(ev, e => e.stopPropagation());   // 칸 누르기(송출)로 번지지 않게
  sk.oninput = () => { sk._drag = true; };
  sk.onchange = () => { sk._drag = false; if (snap?.live?.yt?.item === it.id) goLive({ yt: { seek: +sk.value } }).catch(() => {}); };
  d.append(p, sk);
  markVideoPlay(d);   // 칸을 화면에 붙이기 전에 글자를 넣음 (빈 파란 바로 보이던 것: 사용자 의견)
  return d;
}
function markVideoPlay(root) {
  const y = snap?.live?.yt;
  (root || document).querySelectorAll((root ? '' : '#slides ') + '.vplay:not(.aplay):not(.afade)').forEach(b => {   // 🎵 반주 단추는 markAudioPlay 가
    const on = y?.item === b.dataset.item && y.playing;
    b.textContent = on ? '⏸ 일시정지' : '▶ 재생'; b.classList.toggle('on', !!on);
  });
  (root || document).querySelectorAll((root ? '' : '#slides ') + '.vseek').forEach(sk => {
    const mine = y?.item === sk.dataset.item && y.dur > 0 && !y.error;
    sk.classList.toggle('hidden', !mine);
    if (!mine) return;
    sk.max = y.dur;
    if (!sk._drag) sk.value = Math.round(Math.min(y.dur, Math.max(0, y.pos + (y.playing ? (Date.now() - y.at) / 1000 : 0))));
  });
}
// 🎵 반주 자료 칸: 누르면 화면은 그대로 두고 반주만 처음부터 · [▶/⏸] · [⏹ 천천히 멈추기]
const SOUND_NAME = { tv: '예배당', obs: '방송', both: '예배당·방송' };
const isAud = u => /\.(mp3|m4a|wav|aac)$/i.test(u || '');
const fileName = u => { let n = String(u || '').replace(/^\/media\//, ''); try { n = decodeURIComponent(n); } catch {} return n.replace(/_[0-9a-f]{4}(\.\w+)$/i, '$1'); };
function audioCard(d, it) {
  const a = it.audio || {};
  d.classList.add('vslide', 'aslide');
  d.querySelector('.wc-screen').innerHTML = `<div class="athumb">🎵</div>` +
    `<div class="vinfo"><b>🎵 ${esc(it.title)}</b><span>${a.src ? esc(fileName(a.src)) + ' · ' + (a.loop !== false ? '🔁 반복' : '한 번') + ' · 🔊 ' + (SOUND_NAME[a.sound] || '예배당') : '⚠ 소리 파일을 고르세요 (✎ 편집)'}</span></div>`;
  d.title = '누르면 화면은 그대로 두고 반주만 처음부터 틉니다. 다음 순서로 넘겨도 반주는 계속 나옵니다';
  if (IS_EDITOR) return d;
  const p = document.createElement('button');
  p.type = 'button'; p.className = 'vplay aplay'; p.dataset.item = it.id;
  p.onclick = e => {
    e.stopPropagation();
    const g = snap?.live?.bgm;
    if (g?.item === it.id) return goLive({ bgm: { playing: !g.playing || !!g.fade } }).catch(() => {});
    goLive({ itemId: it.id }).then(() => { if (snap?.live?.bgm?.item !== it.id) toast('반주를 틀지 못했습니다. ✎ 편집에서 소리 파일을 다시 고르세요'); }).catch(() => {});
  };
  const f = document.createElement('button');
  f.type = 'button'; f.className = 'vplay afade'; f.dataset.item = it.id; f.textContent = '⏹ 천천히 멈추기';
  f.title = '3초 동안 소리를 줄인 뒤 멈춥니다';
  f.onclick = e => { e.stopPropagation(); goLive({ bgm: { fade: true } }).catch(() => {}); };
  d.append(p, f);
  markAudioPlay(d);   // 칸을 화면에 붙이기 전에 글자를 넣음
  return d;
}
function markAudioPlay(root) {
  const g = snap?.live?.bgm;
  (root || document).querySelectorAll((root ? '' : '#slides ') + '.aplay').forEach(b => {
    const mine = g?.item === b.dataset.item, on = mine && g.playing && !g.fade;
    b.textContent = on ? '⏸ 잠깐 멈춤' : mine && g.playing ? '▶ 다시 크게' : mine ? '▶ 계속' : '▶ 틀기';
    b.classList.toggle('on', !!on);
    b.nextElementSibling?.classList.toggle('hidden', !mine);
  });
}
// 🎵 반주 자료 만들기·고치기: 소리 파일 · 반복 · 소리 크기 · 나오는 곳
async function openAudioItem(id) {
  const src = id ? item(id) : null;
  // 새 반주는 반복 꺼짐이 처음 값 (사용자 의견: 한 번 나오고 끝나는 게 보통) — 이미 만든 반주는 저장된 값 그대로
  const a = { src: '', loop: false, vol: 80, sound: 'tv', ...(src?.audio || {}) };
  const body = openDlg(`
    <div class="dlg-head"><h3>${src ? '🎵 반주 고치기' : '＋ 반주 (예배 순서에 넣기)'}</h3><button class="icon" data-x>✕</button></div>
    <p class="muted small" style="margin-top:0">대표기도·축도 뒤·통성기도·헌금 때 깔 반주를 예배 순서에 넣어 둡니다. 예배 때 이 칸을 누르면 <b>화면은 그대로 두고 소리만</b> 나옵니다. 다음 순서로 넘겨도 반주는 계속 나오고, <b>⏹ 천천히 멈추기</b>를 누르면 3초 동안 소리를 줄이며 멈춥니다.</p>
    <div class="form">
      <label>제목</label><input id="aTitle" value="${esc(src?.title || '')}" placeholder="예: 대표기도 반주">
      <label>소리 파일</label><div class="row" style="margin:0"><select id="aFile" style="flex:1;min-width:0"><option value="">🎵 소리 파일 고르기…</option></select>
        <label class="btn sm" title="소리 파일 올리기 (mp3·m4a·wav·aac)">＋ 올리기<input type="file" id="aUp" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/aac,.mp3,.m4a,.wav,.aac" hidden></label></div>
      <label></label><div class="row" style="margin:0"><button class="btn sm" id="aTry" type="button" title="이 컴퓨터에서만 들어 봅니다 (예배당에는 안 나감)">🎧 미리 듣기</button></div>
      <label>반복</label><label class="small row" style="margin:0;gap:4px"><input type="checkbox" id="aLoop" ${a.loop !== false ? 'checked' : ''}> 🔁 끝나면 처음부터 다시 (통성기도처럼 길어질 때)</label>
      <label>소리 크기</label><label class="small row" style="margin:0;gap:6px"><input type="range" id="aVol" min="10" max="100" step="5" value="${a.vol}" style="width:160px"> <span id="aVolN">${a.vol}%</span></label>
      <label>나오는 곳</label><select id="aSound" style="width:auto"><option value="tv">예배당 화면 창에서 (TV·스피커)</option><option value="obs">방송(OBS)에서</option><option value="both">둘 다</option></select>
    </div>
    <p class="muted small">교회가 가진 음원을 쓰세요. 유튜브 생중계(방송)에 남의 음원을 내보내면 저작권 알림이 올 수 있어, 처음에는 예배당에서만 나오게 해 두었습니다.</p>
    <div class="dlg-foot"><button class="btn" data-x>취소</button><button class="btn primary" id="aSave">${src ? '저장' : '예배 순서에 넣기'}</button></div>`);
  const $b = q => body.querySelector(q);
  $b('#aSound').value = a.sound;
  const fileSel = $b('#aFile');
  const loadFiles = async keep => {
    const list = (await api('GET', '/api/media').catch(() => [])).filter(f => isAud(f.url));
    fileSel.innerHTML = `<option value="">🎵 소리 파일 고르기… ${list.length ? `(${list.length}개)` : '(＋ 올리기로 넣기)'}</option>` + list.map(f => `<option value="${esc(f.url)}">${esc(fileName(f.url))}</option>`).join('');
    if (list.some(f => f.url === keep)) fileSel.value = keep;
  };
  let trial = null;
  const stopTry = () => { if (trial) { trial.pause(); trial = null; $b('#aTry').textContent = '🎧 미리 듣기'; } };
  $b('#aTry').onclick = () => {
    if (trial) return stopTry();
    if (!fileSel.value) return toast('소리 파일을 고르세요');
    trial = new Audio(fileSel.value); trial.volume = +$b('#aVol').value / 100; trial.play().catch(() => {});
    $b('#aTry').textContent = '⏹ 그만 듣기';
  };
  fileSel.onchange = () => { stopTry(); if (!$b('#aTitle').value.trim() && fileSel.value) $b('#aTitle').placeholder = fileName(fileSel.value).replace(/\.\w+$/, ''); };
  $b('#aVol').oninput = () => { $b('#aVolN').textContent = $b('#aVol').value + '%'; if (trial) trial.volume = +$b('#aVol').value / 100; };
  $b('#aUp').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const fd = new FormData(); fd.append('files', f);
    toast('올리는 중…');
    const up = await api('POST', '/api/media', fd).catch(() => null); if (!up) return;
    const u = up.find(x => isAud(x.url));
    await loadFiles(u?.url);
    if (u) { toast('올렸습니다'); fileSel.onchange(); } else toast('소리 파일(mp3·m4a·wav·aac)만 올릴 수 있습니다');
  };
  await loadFiles(a.src);
  const close = () => { stopTry(); closeDlg(); };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = close));
  $b('#aSave').onclick = async () => {
    if (!fileSel.value) return toast('소리 파일을 고르세요 (없으면 ＋ 올리기)');
    const name = $b('#aTitle').value.trim() || fileName(fileSel.value).replace(/\.\w+$/, '') || '반주';
    const audio = { src: fileSel.value, loop: $b('#aLoop').checked, vol: +$b('#aVol').value, sound: $b('#aSound').value };
    try {
      const saved = src ? await api('PUT', '/api/items/' + id, { title: name, audio })
        : await api('POST', '/api/items', { type: 'audio', title: name, theme: '', slides: [{ text: '' }], audio, place: true, after: afterId() });
      // 지금 나오는 반주를 고쳤으면 반복·크기·나오는 곳을 바로 맞춤
      if (src && snap?.live?.bgm?.item === id) goLive({ bgm: { loop: audio.loop, vol: audio.vol, sound: audio.sound } }).catch(() => {});
      selId = saved.id; close(); toast(src ? '저장했습니다' : '예배 순서에 반주를 넣었습니다 — 예배 때 칸을 누르면 소리만 나옵니다');
    } catch (err) { toast(err.message || '저장하지 못했습니다'); }
  };
}
// 🎬 영상 자료 만들기·고치기: 유튜브 주소 또는 내 영상 · 크기·자리 · 소리 · 보이는 곳 (미리 정해 두고 예배 순서에서 누르기만)
async function openVideoItem(id) {
  const src = id ? item(id) : null;
  const v = { place: 'full', psz: 35, px: 0, py: 0, sound: 'tv', tv: true, obs: false, stage: true, src: '', ...(src?.video || {}) };
  let title = src?.title || '';
  const isFile = /^\/media\//.test(v.src);
  const body = openDlg(`
    <div class="dlg-head"><h3>${src ? '🎬 영상 고치기' : '＋ 영상 (예배 순서에 넣기)'}</h3><button class="icon" data-x>✕</button></div>
    <p class="muted small" style="margin-top:0">설교 중 영상·광고 영상을 예배 순서에 넣어 둡니다. 예배 때 이 칸을 누르면 <b>정해 둔 크기·자리로 멈춘 채</b> 나오고, <b>▶ 재생</b>을 누르면 시작합니다. 다음 자료로 넘어가면 영상은 저절로 내려갑니다.</p>
    <div class="form">
      <label>제목</label><input id="vTitle" value="${esc(title)}" placeholder="예: 설교 예화 영상">
      <label>영상</label><select id="vKind" style="width:auto"><option value="yt" ${isFile ? '' : 'selected'}>유튜브 주소</option><option value="file" ${isFile ? 'selected' : ''}>📁 내 영상 (이 컴퓨터 파일, 인터넷 없이)</option></select>
      <label class="v-yt"></label><input id="vUrl" class="v-yt" placeholder="유튜브 주소를 붙여 넣으세요 (끝에 ?t=90 이면 1분 30초부터)" value="${isFile ? '' : esc(v.src)}">
      <label class="v-file"></label><div class="v-file row" style="margin:0"><select id="vFile" style="flex:1;min-width:0"><option value="">📁 내 영상 고르기…</option></select>
        <label class="btn sm" title="영상 파일 올리기 (mp4·mov·webm)">＋ 올리기<input type="file" id="vUp" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" hidden></label></div>
      <label>크기·자리</label><div class="row wrap" style="margin:0"><select id="vPlace" style="width:auto">${Object.entries(PLACE_NAME).map(([k, n]) => `<option value="${k}" ${v.place === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <label class="small row" id="vSizeRow" style="margin:0;gap:4px">크기 <input type="range" id="vSize" min="20" max="60" step="1" value="${v.psz}" style="width:130px"> <span id="vSizeN"></span></label></div>
      <label></label><div><div class="vplace-pv" id="vPv"></div>
        <span class="muted small">✋ 영상 상자를 끌어서 옮기고, 모서리를 끌어 크기를 바꿉니다. 예배당 화면에서 이렇게 나옵니다(방송(OBS)·프롬프터는 화면 가득).</span></div>
      <label>⏱ 시작 위치</label><div class="row wrap" style="margin:0;gap:8px"><input id="vStart" style="width:90px" placeholder="0:00" value="${v.start ? WC.fmt(v.start) : ''}" title="분:초 (예: 2:30) — 칸을 누르면 여기서부터 멈춘 채로 나옵니다">
        <button class="btn sm" type="button" id="vStartNow" title="지금 띄운 이 영상이 가 있는 자리를 시작 위치로 (▶ 영상 조작판 막대로 옮겨 둔 곳)">⏱ 지금 나가는 자리로</button>
        <span class="muted small">비우면 처음부터. 유튜브 통성기도 음악처럼 중간부터 틀 때</span></div>
      <label>소리</label><select id="vSound" style="width:auto"><option value="tv">예배당 화면에서</option><option value="obs">방송(OBS)에서</option><option value="both">둘 다</option><option value="none">소리 없음</option></select>
      <label>보이는 곳</label><div class="row wrap" style="margin:0;gap:12px">
        <label class="small row" style="margin:0;gap:4px"><input type="checkbox" id="vTv" ${v.tv ? 'checked' : ''}> 📺 예배당</label>
        <label class="small row" style="margin:0;gap:4px"><input type="checkbox" id="vObs" ${v.obs ? 'checked' : ''}> 🎥 유튜브 방송</label>
        <label class="small row" style="margin:0;gap:4px"><input type="checkbox" id="vStage" ${v.stage ? 'checked' : ''}> 🎤 프롬프터</label></div>
      <label></label><label class="small row" style="margin:0;gap:4px" title="영상은 보이지 않고 소리만 나옵니다. 화면에는 지금 슬라이드가 그대로 (찬양 반주·배경 음악으로)"><input type="checkbox" id="vHide" ${v.hide ? 'checked' : ''}> 🔈 소리만 (화면에는 안 보임)</label>
    </div>
    <p class="muted small">유튜브 방송(🎥)에 남의 영상을 내보내면 저작권 문제로 방송이 막힐 수 있습니다. 교회가 만든 영상·허락받은 영상을 쓰세요.</p>
    <div class="dlg-foot"><button class="btn" data-x>취소</button><button class="btn primary" id="vSave">${src ? '저장' : '예배 순서에 넣기'}</button></div>`);
  const $b = q => body.querySelector(q);
  $b('#vSound').value = v.sound;
  const fileSel = $b('#vFile');
  const loadFiles = async keep => {
    const list = (await api('GET', '/api/media').catch(() => [])).filter(f => isVid(f.url));
    fileSel.innerHTML = `<option value="">📁 내 영상 고르기… ${list.length ? `(${list.length}개)` : '(＋ 올리기로 넣기)'}</option>` + list.map(f => `<option value="${esc(f.url)}">${esc(f.name)}</option>`).join('');
    if (list.some(f => f.url === keep)) fileSel.value = keep;
    paint();
  };
  const cur = () => $b('#vKind').value === 'file' ? fileSel.value : $b('#vUrl').value.trim();
  // 크기 막대: 구석에 작게 20~60% · 끌어서 정한 자리 10~100%
  const sizeRange = () => { const free = v.place === 'free', r = $b('#vSize'); r.min = free ? 10 : 20; r.max = free ? 100 : 60; r.value = clampN(v.psz, +r.min, +r.max, 35); };
  const pv = vPlaceStage($b('#vPv'), v, '', (vv, done) => { $b('#vPlace').value = 'free'; sizeRange(); showSize(); });
  const showSize = () => { $b('#vSizeRow').classList.toggle('hidden', v.place === 'full'); $b('#vSizeN').textContent = v.psz + '%'; };
  let lastSrc = null;
  function paint() {
    const file = $b('#vKind').value === 'file';
    body.querySelectorAll('.v-yt').forEach(x => x.classList.toggle('hidden', file));
    body.querySelectorAll('.v-file').forEach(x => x.classList.toggle('hidden', !file));
    if (cur() !== lastSrc) { lastSrc = cur(); pv.setThumb(cur() ? videoThumbHTML(cur()) : ''); }
    showSize(); pv.paint();
  }
  $b('#vPlace').onchange = () => {
    const p = $b('#vPlace').value;
    if (p === 'free') { const g = vGeom(v); Object.assign(v, { px: g.x, py: g.y, psz: Math.round(g.w) }); }   // 지금 보이는 자리에서 끌기 시작
    v.place = p; if (p !== 'free' && p !== 'full') v.psz = clampN(v.psz, 20, 60, 35);
    sizeRange(); paint();
  };
  $b('#vSize').oninput = $b('#vSize').onchange = () => {
    if (v.place === 'free') { const g = vGeom(v), w = +$b('#vSize').value, cx = g.x + g.w / 2, cy = g.y + g.w / 2;   // 가운데를 그대로 두고 크기만
      Object.assign(v, { psz: w, px: Math.round(clampN(cx - w / 2, 0, 100 - w, 0) * 10) / 10, py: Math.round(clampN(cy - w / 2, 0, 100 - w, 0) * 10) / 10 }); }
    else v.psz = +$b('#vSize').value;
    paint();
  };
  ['#vKind', '#vFile'].forEach(q => ($b(q).oninput = $b(q).onchange = paint));
  $b('#vUrl').oninput = paint;
  sizeRange();
  $b('#vUp').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const fd = new FormData(); fd.append('files', f);
    toast('올리는 중… (영상이 크면 시간이 걸립니다)');
    const up = await api('POST', '/api/media', fd).catch(() => null); if (!up) return;
    const u = up.find(x => isVid(x.url));
    await loadFiles(u?.url); drawYtFiles();   // 미디어 배경 칸에는 넣지 않음 (영상 자료로 쓸 파일)
    if (u) toast('올렸습니다');
  };
  await loadFiles(isFile ? v.src : '');
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  // ⏱ 시작 위치: 분:초 · 시:분:초 · 초
  const startOf = str => { const p = String(str || '').trim().split(':').map(Number); if (!p[0] && p.length === 1) return 0; if (p.some(n => !Number.isFinite(n) || n < 0)) return NaN; return p.reduce((a, n) => a * 60 + n, 0); };
  $b('#vStartNow').onclick = () => {
    const y = snap?.live?.yt;
    if (!y || (id && y.item !== id)) return toast('먼저 이 영상 칸을 눌러 띄우고, ▶ 영상 조작판 막대로 자리를 옮기세요');
    const t = Math.round(Math.max(0, y.pos + (y.playing ? (Date.now() - y.at) / 1000 : 0)));
    $b('#vStart').value = t ? WC.fmt(t) : '';
  };
  $b('#vSave').onclick = async () => {
    const s0 = cur();
    const start = startOf($b('#vStart').value);
    if (!Number.isFinite(start)) return toast('시작 위치는 2:30 처럼 분:초로 적으세요');
    if (!s0) return toast($b('#vKind').value === 'file' ? '내 영상을 고르세요 (없으면 ＋ 올리기)' : '유튜브 주소를 붙여 넣으세요');
    if ($b('#vKind').value === 'yt' && !ytIdOf(s0)) return toast('유튜브 주소를 알아보지 못했습니다');
    const name = $b('#vTitle').value.trim() || ($b('#vKind').value === 'file' ? fileSel.selectedOptions[0]?.textContent.replace(/\.\w+$/, '') : '') || '영상';
    const video = { src: s0, place: v.place, psz: v.psz, px: v.px, py: v.py, sound: $b('#vSound').value, tv: $b('#vTv').checked, obs: $b('#vObs').checked, stage: $b('#vStage').checked, hide: $b('#vHide').checked, start };
    try {
      const saved = src ? await api('PUT', '/api/items/' + id, { title: name, video })
        : await api('POST', '/api/items', { type: 'video', title: name, theme: '', slides: [{ text: '' }], video, place: true, after: afterId() });
      loadMediaBin().catch(() => {});   // 영상 자료가 쓰는 파일은 미디어 배경 칸에서 빠짐
      // 지금 나가는 영상 자료를 고쳤으면 크기·자리·소리·보이는 곳을 바로 맞춤 (영상이 바뀌었으면 다시 누르면 새 영상)
      if (src && snap?.live?.yt?.item === id) goLive({ yt: { place: video.place, psz: video.psz, px: video.px, py: video.py, sound: video.sound, tv: video.tv, obs: video.obs, stage: video.stage, hide: video.hide } }).catch(() => {});
      selId = saved.id; closeDlg(); toast(src ? '저장했습니다' : '예배 순서에 영상을 넣었습니다 — 예배 때 칸을 누르면 멈춘 채로 나옵니다');
    } catch (err) { toast(err.message || '저장하지 못했습니다'); }
  };
}
// 슬라이드 칸 끌어서 순서 옮기기 (같은 자료 안에서만). 곡 구성 순서(1절·후렴 반복)를 쓰는 곡은 ✎ 편집에서
let slideDrag = null;   // 끌고 있는 자료 id (dragover 때는 끌고 온 값을 읽을 수 없어서)
const arrOn = it => (it.arr || []).filter(Boolean).length > 0 && it.slides.some(x => x.label);
function slideDragOn(d, it, s) {
  if (arrOn(it)) return;
  d.draggable = true;
  const clear = () => document.querySelectorAll('.slide.drop-before,.slide.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
  d.addEventListener('dragstart', e => {
    slideDrag = it.id;
    e.dataTransfer.setData('application/x-wc-slide', it.id + '|' + it.slides.indexOf(s));
    e.dataTransfer.effectAllowed = 'move'; d.classList.add('dragging');
  });
  d.addEventListener('dragend', () => { slideDrag = null; d.classList.remove('dragging'); clear(); });
  d.addEventListener('dragover', e => {
    if (slideDrag !== it.id) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const r = d.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
    clear(); d.classList.add(after ? 'drop-after' : 'drop-before');
  });
  d.addEventListener('dragleave', e => { if (!d.contains(e.relatedTarget)) d.classList.remove('drop-before', 'drop-after'); });
  d.addEventListener('drop', async e => {
    const [id, f] = String(e.dataTransfer.getData('application/x-wc-slide') || '').split('|');
    if (id !== it.id) return;
    e.preventDefault(); e.stopPropagation();
    const after = d.classList.contains('drop-after'); clear();
    const from = +f, slides = moveIdx(it.slides, from, it.slides.indexOf(s) + (after ? 1 : 0));
    if (!Number.isInteger(from) || slides.every((x, k) => x === it.slides[k])) return;
    try { const u = await api('PUT', '/api/items/' + it.id, { slides }); Object.assign(it, u); renderSlides(); toast('슬라이드 순서를 바꿨습니다'); }
    catch (err) { toast(err.message || '바꾸지 못했습니다'); }
  });
}
// 숨긴 슬라이드 칸: 흐리게 맨 뒤에, [↺ 다시 보이기]만 (눌러도 송출하지 않음)
function hiddenCard(it, s) {
  const d = document.createElement('div');
  d.className = 'slide hid'; d.dataset.item = it.id; d.dataset.hidden = it.slides.indexOf(s);
  d.innerHTML = '<span class="num">숨김</span><div class="wc-screen"></div>';
  WC.thumb(d.querySelector('.wc-screen'), s, S.style, it);
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'shide on'; b.textContent = '↺ 다시 보이기'; b.title = '다시 송출 순서에 넣습니다';
  b.onclick = e => { e.stopPropagation(); setSlideHidden(it, s, false); };
  d.appendChild(b);
  return d;
}
// ⌦ Delete 키로 슬라이드 지우기 (사용자 의견): 마우스를 올린 칸, 없으면 지금 나가는 칸(빨간 테두리). ⌘Z(Ctrl+Z)로 되돌림
async function deleteSlideByKey() {
  const grid = $('#slides');
  const card = grid.querySelector('.slide:hover') || grid.querySelector('.slide.live');
  if (!card) return toast('지울 슬라이드에 마우스를 올리고 Delete 키를 누르세요');
  const it = item(card.dataset.item); if (!it) return;
  const s = card.dataset.hidden != null ? it.slides[+card.dataset.hidden] : WC.seq(it)[+card.dataset.i];
  if (!s) return;
  if (card.dataset.hidden == null && arrOn(it)) return toast('곡 구성(1절·후렴 순서)을 쓰는 곡은 ✎ 편집에서 지우세요');
  if (it.slides.length <= 1) return toast('마지막 한 장은 지울 수 없습니다. 자료를 빼려면 예배 순서에서 지우세요');
  const no = card.dataset.hidden != null ? '숨긴' : (+card.dataset.i + 1) + '번';
  try {
    const u = await api('PUT', '/api/items/' + it.id, { slides: it.slides.filter(x => x !== s) });
    Object.assign(it, u); renderSlides();
    toast(`${no} 슬라이드를 지웠습니다 — ⌘Z(Ctrl+Z)로 되돌리기`);
  } catch (err) { toast(err.message || '지우지 못했습니다'); }
}
async function setSlideHidden(it, s, on) {
  const slides = it.slides.map(x => { if (x !== s) return x; const y = { ...x }; if (on) y.hidden = true; else delete y.hidden; return y; });
  try { const u = await api('PUT', '/api/items/' + it.id, { slides }); Object.assign(it, u); renderSlides(); toast(on ? '슬라이드를 숨겼습니다 (↺ 다시 보이기로 되돌림)' : '슬라이드를 다시 보이게 했습니다'); }
  catch (err) { toast(err.message || '바꾸지 못했습니다'); }
}
function groupSeq(it) {   // 송출 순서의 칸마다 속한 곡 구성 이름 (없으면 '')
  const groupOf = new Map(); let g = '';
  for (const x of it.slides) { if (x.label) g = x.label; groupOf.set(x, g); }
  return WC.seq(it).map(s => groupOf.get(s) || '');
}
function groupTags(it) {   // 곡 구성 이름표 (1절·후렴…): 묶음이 바뀌는 첫 칸에만
  let prev = null; const seqd = WC.seq(it);
  return groupSeq(it).map((grp, i) => {
    const tag = grp && (grp !== prev || seqd[i].label) ? `<span class="glabel" style="--g:${groupColor(grp)}">${esc(grp)}</span>` : '';
    prev = grp; return tag;
  });
}
function renderAllView(grid) {
  grid.className = 'allview';
  const ids = service()?.itemIds || [];
  for (const [k, id] of ids.entries()) {
    const it = item(id); if (!it) continue;
    const list = WC.seq(it), tags = groupTags(it), grps = groupSeq(it), folded = allFold.has(id), hid = it.slides.filter(s => s.hidden && !s.dup);
    const sec = document.createElement('div');
    sec.className = 'allsec' + (id === selId ? ' sel' : '') + (snap?.live.itemId === id ? ' livesec' : '');
    sec.dataset.sec = id;
    sec.innerHTML = `<div class="allhead"><button class="icon fold" title="접기·펴기">${folded ? '▸' : '▾'}</button><span class="badge">${TYPE[it.type] || ''}</span><b class="t">${esc(it.title)}</b><span class="muted small">${list.length}장</span>${hid.length ? `<span class="muted small">숨김 ${hid.length}</span>` : ''}${IS_EDITOR ? '' : '<button type="button" class="allrm" title="예배 순서에서만 뺍니다. 내용은 지우지 않고 자료실에 보관합니다 (＋로 다시 넣기)">✕ 순서에서 빼기</button>'}</div>`;
    sec.querySelector('.allhead').onclick = () => select(id);
    // 순서에서 빼기: 예배 순서에서만 빠지고 내용은 남음 (문구·말씀·광고도 보관 표시를 붙여 지워지지 않게)
    const rm = sec.querySelector('.allrm');
    if (rm) rm.onclick = async e => {
      e.stopPropagation();
      try {
        if (!KEEP.has(it.type) && !it.kept) await api('PUT', '/api/items/' + id, { kept: true });
        const cur = [...(service()?.itemIds || [])], at = cur[k] === id ? k : cur.indexOf(id);
        if (at < 0) return;
        cur.splice(at, 1);
        await saveService(cur);
        toast(`'${it.title}'을(를) 순서에서 뺐습니다 · 자료실에 보관됨`);
      } catch (err) { toast(err.message || '빼지 못했습니다'); }
    };
    sec.querySelector('.fold').onclick = e => {
      e.stopPropagation();
      allFold.has(id) ? allFold.delete(id) : allFold.add(id);
      lsSet('wc-all-fold', JSON.stringify([...allFold])); renderSlides();
    };
    if (!folded) {
      const g = document.createElement('div'); g.className = 'grid';
      list.forEach((s, i) => g.appendChild(slideCard(it, s, i, tags[i], grps[i])));
      if (!list.length && !hid.length) g.innerHTML = '<p class="muted small">슬라이드가 없습니다</p>';
      hid.forEach(s => g.appendChild(hiddenCard(it, s)));
      sec.appendChild(g);
    }
    grid.appendChild(sec);
  }
  if (!grid.children.length) grid.innerHTML = '<p class="muted">예배 순서가 비어 있습니다.</p>';
}
// 지금 나가는 슬라이드가 늘 보이게 (나가는 슬라이드가 바뀌었을 때만 따라감)
function scrollToLive(grid, force) {
  const L = snap?.live, key = L ? L.itemId + ':' + L.index : '';
  if (!force && key === allLiveKey) return;
  allLiveKey = key;
  const el = grid.querySelector('.slide.live') || (force && grid.querySelector('.allsec.sel'));
  el?.scrollIntoView({ block: 'nearest' });
}
// 한 곡 보기에서 나가는 슬라이드만 바뀌면 칸을 다시 그리지 않고 표시만 옮김
//   (칸을 모두 새로 그리면 배경 영상 넣은 찬양은 넘길 때마다 칸 수만큼 영상을 다시 열어 윈도우에서 렉이 걸렸음)
function markOneLive() {
  const grid = $('#slides'), L = snap?.live;
  grid.querySelectorAll('.slide.live').forEach(x => x.classList.remove('live'));
  if (L?.itemId) grid.querySelector(`.slide[data-item="${CSS.escape(L.itemId)}"][data-i="${+L.index}"]:not(.hid)`)?.classList.add('live');
  renderSecNav();
}
// 이어 보기에서 나가는 슬라이드만 바뀌면 다시 그리지 않고 표시만 옮김 (슬라이드가 많아도 빠르게)
function markAllLive() {
  const grid = $('#slides'), L = snap?.live;
  if (!grid.classList.contains('allview')) return renderSlides();
  grid.querySelectorAll('.slide.live').forEach(x => x.classList.remove('live'));
  grid.querySelectorAll('.allsec.livesec').forEach(x => x.classList.remove('livesec'));
  if (L?.itemId) {
    grid.querySelector(`.allsec[data-sec="${CSS.escape(L.itemId)}"]`)?.classList.add('livesec');
    grid.querySelector(`.slide[data-item="${CSS.escape(L.itemId)}"][data-i="${+L.index}"]`)?.classList.add('live');
  }
  scrollToLive(grid);
}

function renderSlides() {
  const it = item(selId);
  const allOn = allViewOn();
  $('#allView').classList.toggle('on', allOn);
  $('#itemTitle').textContent = it ? it.title : '자료를 선택하세요';
  $('#editItem').disabled = !it;
  $('#addBlank').disabled = !it;
  const mv = it?.motionVideo || '';
  $('#itemVid').classList.toggle('hidden', !mv);
  if (mv) $('#itemVid .t').textContent = '🎞 ' + decodeURIComponent(mv.split('/').pop());
  const grid = $('#slides');
  const scroller = grid.closest('.center-main'), keepTop = scroller?.scrollTop || 0;
  grid.innerHTML = ''; grid.className = 'grid'; grid.dataset.sel = allOn ? '' : (it?.id || '');
  if (tagMode && tagMode.id !== it?.id) tagMode = null;   // 다른 자료를 고르면 곡 구성 붙이기는 끝
  $('#tagBtn').disabled = !it || it.type === 'video' || it.slides.length < 2;
  $('#tagBtn').classList.toggle('on', !!tagMode);
  if (tagMode) { grid.dataset.sel = it.id; renderTagGrid(grid, it); renderSecNav(); return; }
  if (allOn) { renderAllView(grid); if (scroller) scroller.scrollTop = keepTop; scrollToLive(grid); renderSecNav(); return; }
  if (!it) return;
  // 곡 구성 순서대로 (같은 후렴이 여러 번 나오면 여러 칸)
  const tags = groupTags(it), grps = groupSeq(it);
  WC.seq(it).forEach((s, i) => grid.appendChild(slideCard(it, s, i, tags[i], grps[i])));
  it.slides.filter(s => s.hidden && !s.dup).forEach(s => grid.appendChild(hiddenCard(it, s)));   // 숨긴 슬라이드는 흐리게 맨 뒤에 (🏷 곡 구성 붙이기가 숨긴 되풀이 후렴(dup)은 안 보임)
  if (!it.slides.length) grid.innerHTML = '<p class="muted">슬라이드가 없습니다. ✎ 편집에서 내용을 넣으세요.</p>';
  renderSecNav();
}
// 곡 구성 네비게이터: 1절·후렴·프리코러스… 단추를 누르면 그 부분 첫 슬라이드로 바로 (슬라이드 그림을 찾지 않아도 됨)
function secMarks(it) {
  const out = [];
  WC.seq(it).forEach((s, i) => { if (s.label) out.push({ label: String(s.label), start: i }); });
  return out;
}
// 🏷 곡 구성 붙이기: 칸을 여러 개 골라 1절·후렴… 이름을 한 번에 붙임 (저장 전까지는 화면에만)
//   같은 이름이 또 나오고 가사도 같으면(복사해 둔 후렴) 첫 묶음만 쓰고 나머지는 숨김(dup) · 부를 순서는 칸 순서대로 저절로
var tagMode = null;   // { id, g: [슬라이드마다 묶음 이름], picked: Set(칸 번호), last }
const TAG_NAMES = ['1절', '2절', '3절', '4절', '5절', '후렴', '프리코러스', '브리지', '엔딩'];
const normText = s => String(s?.text || '').replace(/\s+/g, ' ').trim();
function startTagMode(it) {
  let g = '';
  tagMode = { id: it.id, g: it.slides.map(s => (s.label ? (g = String(s.label)) : g)), picked: new Set(), last: -1 };
  renderSlides();
}
function renderTagGrid(grid, it) {
  const T = tagMode; let prev = null;
  it.slides.forEach((s, i) => {
    const grp = T.g[i] || '', on = T.picked.has(i);
    const tag = grp && grp !== prev ? `<span class="glabel" style="--g:${groupColor(grp)}">${esc(grp)}</span>` : '';
    prev = grp;
    const d = document.createElement('div');
    d.className = 'slide tagpick' + (on ? ' picked' : '') + (s.hidden ? ' hid' : '');
    d.dataset.item = it.id; d.dataset.t = i;
    if (grp) { d.classList.add('grouped'); d.style.setProperty('--g', groupColor(grp)); }
    d.innerHTML = `<span class="num">${i + 1}</span>${tag}<div class="wc-screen"></div><span class="tagchk">${on ? '✔' : ''}</span>`;
    WC.thumb(d.querySelector('.wc-screen'), s, S.style, it);
    d.onclick = e => {   // 누르면 고르기·빼기 · Shift 누른 채 = 앞에 누른 칸부터 이어서
      if (e.shiftKey && T.last >= 0) for (let k = Math.min(T.last, i); k <= Math.max(T.last, i); k++) T.picked.add(k);
      else if (on) T.picked.delete(i); else T.picked.add(i);
      T.last = i; renderSlides();
    };
    grid.appendChild(d);
  });
}
// 같은 가사가 여러 번 나오는 칸 = 후렴, 그 사이 칸들 = 1절·2절… (찬송가처럼 후렴을 복사해 둔 곡)
function autoChorus(it) {
  const txt = it.slides.map(normText), cnt = new Map();
  txt.forEach(t => t && cnt.set(t, (cnt.get(t) || 0) + 1));
  const rep = txt.map(t => !!t && cnt.get(t) > 1);
  if (!rep.some(Boolean)) return toast('여러 번 나오는 같은 가사가 없습니다');
  let v = 0;
  tagMode.g = rep.map((r, i) => (r ? '후렴' : (i === 0 || rep[i - 1] ? `${++v}절` : `${v}절`)));
  tagMode.picked.clear(); renderSlides();
  toast('같은 가사를 후렴으로 붙였습니다 — 확인하고 [저장]을 누르세요');
}
// 묶음 이름(g) → 슬라이드 이름표·숨김(dup)·부를 순서
function buildTags(it, g0) {
  const clean = s => { const y = { ...s }; delete y.label; if (y.dup) { delete y.hidden; delete y.dup; } return y; };
  const slides = it.slides.map(clean), g = [];
  g0.forEach((x, i) => g.push(x || (i ? g[i - 1] : '')));   // 이름 뺀 칸 = 앞 묶음에 붙음
  if (!g.some(Boolean)) return { slides, arr: [] };
  const first = g.findIndex(Boolean);
  for (let k = 0; k < first; k++) g[k] = '처음';   // 이름 없는 앞 칸이 빠지지 않게
  const runs = [];
  g.forEach((x, i) => { if (!i || x !== g[i - 1]) runs.push({ name: x, from: i, to: i }); else runs[runs.length - 1].to = i; });
  const canon = new Map(), arr = [];
  for (const r of runs) {
    const texts = slides.slice(r.from, r.to + 1).map(normText).join('\n');
    let name = r.name;
    if (canon.has(name) && canon.get(name) !== texts) {   // 같은 이름인데 가사가 다름 → '후렴 2' 처럼 따로
      let k = 2; while (canon.has(`${r.name} ${k}`) && canon.get(`${r.name} ${k}`) !== texts) k++;
      name = `${r.name} ${k}`;
    }
    const dup = canon.has(name);
    if (!dup) canon.set(name, texts);
    slides[r.from].label = name;
    if (dup) for (let k = r.from; k <= r.to; k++) if (!slides[k].hidden) { slides[k].hidden = true; slides[k].dup = true; }
    arr.push(name);
  }
  return { slides, arr };
}
function renderTagBar(nav, it) {
  const T = tagMode, n = T.picked.size, dis = n ? '' : ' disabled';
  nav.classList.remove('hidden'); nav.classList.add('editing');
  const extra = [...new Set(T.g.filter(Boolean))].filter(x => !TAG_NAMES.includes(x));
  nav.innerHTML = `<span class="small"><b>🏷 곡 구성 붙이기</b> · ${n ? `<b>${n}장 고름</b>` : '칸을 눌러 고르세요 (Shift = 이어서 고르기)'}</span>`
    + [...TAG_NAMES, ...extra].map(x => `<button class="btn sm arradd" data-tag="${esc(x)}" style="--g:${groupColor(x)}"${dis}>${esc(x)}</button>`).join('')
    + `<button class="btn sm" data-tag="?"${dis}>직접…</button><button class="btn sm" data-tag=""${dis} title="고른 칸의 이름을 빼고 앞 묶음에 붙입니다">이름 빼기</button>`
    + `<span class="arrsep"></span><button class="btn sm" id="tagAuto" title="같은 가사가 여러 번 나오는 칸을 후렴으로, 그 사이 칸을 1절·2절…로 붙입니다">🔁 같은 가사 찾아 후렴으로</button>`
    + `<span class="grow"></span><button class="btn sm" id="tagAll">모두 고르기</button><button class="btn sm primary" id="tagSave">저장</button><button class="btn sm" id="tagCancel">취소</button>`;
  nav.querySelectorAll('[data-tag]').forEach(b => (b.onclick = () => {
    let name = b.dataset.tag;
    if (name === '?') { name = (prompt('곡 구성 이름 (예: 1절, 후렴, 간주)', '') || '').trim().slice(0, 20); if (!name) return; }
    T.picked.forEach(k => (T.g[k] = name)); T.picked.clear(); T.last = -1; renderSlides();
  }));
  nav.querySelector('#tagAuto').onclick = () => autoChorus(it);
  nav.querySelector('#tagAll').onclick = () => { it.slides.forEach((_, k) => T.picked.add(k)); renderSlides(); };
  nav.querySelector('#tagCancel').onclick = () => { tagMode = null; renderSlides(); };
  nav.querySelector('#tagSave').onclick = async () => {
    const { slides, arr } = buildTags(it, T.g);
    try {
      const u = await api('PUT', '/api/items/' + it.id, { slides, arr, arrName: '' });
      Object.assign(it, u); if (!u.arrs) { delete it.arrs; delete it.arrName; }
      tagMode = null; renderSlides();
      toast(arr.length ? `곡 구성을 붙였습니다 — ${arr.join(' ')}` : '곡 구성 이름을 모두 뺐습니다');
    } catch (err) { toast(err.message || '저장하지 못했습니다'); }
  };
}
// 부를 순서 (ProPresenter 의 편곡처럼): 한 곡에 순서를 여러 개 저장해 두고 골라 씀 · ✎ 순서 고치기 = 단추 끌어서 바꾸기·✕ 빼기·＋ 넣기
var arrEdit = null;   // 고치는 중: { id, arr: ['1절','후렴',…] }
const labelNames = it => [...new Set(it.slides.map(x => x.label).filter(Boolean).map(String))];
async function saveArrange(it, body, msg) {
  try {
    const u = await api('PUT', '/api/items/' + it.id, body);
    Object.assign(it, u); if (!u.arrs) { delete it.arrs; delete it.arrName; }   // 마지막 저장본을 지웠으면 칸도 비움
    arrEdit = null; renderSlides(); if (msg) toast(msg);
  } catch (err) { toast(err.message || '바꾸지 못했습니다'); }
}
function arrPicker(it) {
  const saved = it.arrs || [], has = (it.arr || []).length > 0;
  const cur = it.arrName ? 'n:' + it.arrName : has ? 'cur' : 'plain';
  const opt = (v, t) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`;
  return `<select class="arrsel" title="저장해 둔 부를 순서를 고릅니다">${opt('plain', '슬라이드 순서대로')}${has && !it.arrName ? opt('cur', '지금 순서 (이름 없음)') : ''}${saved.map(x => opt('n:' + x.name, '순서: ' + x.name)).join('')}</select>`;
}
function renderSecNav() {
  const nav = $('#secNav'); if (!nav) return;
  const it = item(selId);
  if (tagMode && it && tagMode.id === it.id) return renderTagBar(nav, it);
  const names = it && !IS_EDITOR ? labelNames(it) : [];
  nav.classList.toggle('hidden', !names.length);
  if (!names.length) { nav.innerHTML = ''; arrEdit = null; return; }
  if (arrEdit && arrEdit.id !== it.id) arrEdit = null;
  nav.classList.toggle('editing', !!arrEdit);
  if (arrEdit) return renderArrEdit(nav, it, names);
  const marks = secMarks(it);
  const L = snap?.live, liveHere = L && L.itemId === it.id && !L.clear && !L.black;
  let cur = -1;
  if (liveHere) marks.forEach((m, k) => { if (m.start <= L.index) cur = k; });
  nav.innerHTML = `<span class="muted small">곡 구성</span>` + marks.map((m, k) =>
    `<button class="secbtn${k === cur ? ' on' : ''}" data-start="${m.start}" style="--g:${groupColor(m.label)}">${esc(m.label)}</button>`).join('')
    + `<span class="grow"></span>${arrPicker(it)}<button class="btn sm" id="arrEditBtn" title="부를 순서를 단추로 바꿉니다 (끌어서 옮기기·✕ 빼기·＋ 넣기)">✎ 순서</button>`;
  nav.querySelectorAll('[data-start]').forEach(b => (b.onclick = () => goLive({ itemId: it.id, index: +b.dataset.start })));
  nav.querySelector('.arrsel').onchange = e => {
    const v = e.target.value;
    if (v === 'cur') return;
    if (v === 'plain') return saveArrange(it, { arr: [], arrName: '' }, '슬라이드 순서대로 부릅니다');
    const x = (it.arrs || []).find(a => 'n:' + a.name === v);
    if (x) saveArrange(it, { arr: x.arr, arrName: x.name }, `'${x.name}' 순서로 바꿨습니다`);
  };
  nav.querySelector('#arrEditBtn').onclick = () => {
    arrEdit = { id: it.id, arr: (it.arr || []).length ? [...it.arr] : marks.map(m => m.label) };
    renderSecNav();
  };
}
function renderArrEdit(nav, it, names) {
  const a = arrEdit.arr, nm = it.arrName || '';
  nav.innerHTML = `<span class="muted small">부를 순서</span>`
    + (a.length ? a.map((n, k) => `<span class="arrchip" draggable="true" data-k="${k}" style="--g:${groupColor(n)}" title="끌어서 순서를 옮깁니다">${esc(n)}<button type="button" data-del="${k}" title="빼기">✕</button></span>`).join('')
      : '<span class="muted small">(비어 있음 = 슬라이드 순서대로)</span>')
    + `<span class="arrsep"></span>` + names.map(n => `<button class="btn sm arradd" data-add="${esc(n)}" style="--g:${groupColor(n)}" title="맨 뒤에 넣습니다">＋ ${esc(n)}</button>`).join('')
    + `<span class="grow"></span>`
    + `<button class="btn sm primary" id="arrSave">${nm ? `'${esc(nm)}'에 저장` : '적용'}</button>`
    + `<button class="btn sm" id="arrSaveAs">새 이름으로 저장</button>`
    + (nm ? `<button class="btn sm danger" id="arrDel" title="저장해 둔 이 순서를 목록에서 지웁니다 (슬라이드는 그대로)">이 순서 지우기</button>` : '')
    + `<button class="btn sm" id="arrCancel">취소</button>`;
  nav.querySelectorAll('[data-del]').forEach(b => (b.onclick = () => { a.splice(+b.dataset.del, 1); renderSecNav(); }));
  nav.querySelectorAll('[data-add]').forEach(b => (b.onclick = () => { if (a.length < 60) a.push(b.dataset.add); renderSecNav(); }));
  // 끌어서 옮기기 (놓은 단추의 왼쪽 반 = 앞, 오른쪽 반 = 뒤)
  let from = -1;
  nav.querySelectorAll('.arrchip').forEach(c => {
    c.addEventListener('dragstart', e => { from = +c.dataset.k; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'arr'); c.classList.add('dragging'); });
    c.addEventListener('dragend', () => c.classList.remove('dragging'));
    c.addEventListener('dragover', e => { if (from < 0) return; e.preventDefault(); const r = c.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2; c.classList.toggle('drop-before', !after); c.classList.toggle('drop-after', after); });
    c.addEventListener('dragleave', () => c.classList.remove('drop-before', 'drop-after'));
    c.addEventListener('drop', e => {
      if (from < 0) return; e.preventDefault(); e.stopPropagation();
      const to = +c.dataset.k + (c.classList.contains('drop-after') ? 1 : 0);
      a.splice(to > from ? to - 1 : to, 0, ...a.splice(from, 1)); from = -1; renderSecNav();
    });
  });
  const saved = () => (it.arrs || []).map(x => ({ name: x.name, arr: [...x.arr] }));
  nav.querySelector('#arrSave').onclick = () => {
    if (!a.length) return saveArrange(it, { arr: [], arrName: '' }, '슬라이드 순서대로 부릅니다');
    if (!nm) return saveArrange(it, { arr: [...a] }, '순서를 바꿨습니다');
    saveArrange(it, { arr: [...a], arrs: saved().map(x => (x.name === nm ? { name: nm, arr: [...a] } : x)), arrName: nm }, `'${nm}' 순서를 저장했습니다`);
  };
  nav.querySelector('#arrSaveAs').onclick = () => {
    if (!a.length) return toast('넣은 구성이 없습니다. ＋ 단추로 넣으세요');
    const name = (prompt('이 순서의 이름 (예: 주일 1부, 짧게)', '') || '').trim().slice(0, 20);
    if (!name) return;
    const list = saved();
    if (list.some(x => x.name === name) && !confirm(`'${name}' 순서가 이미 있습니다. 바꿔 쓸까요?`)) return;
    if (!list.some(x => x.name === name) && list.length >= 10) return toast('순서는 한 곡에 10개까지 저장합니다');
    saveArrange(it, { arr: [...a], arrs: [...list.filter(x => x.name !== name), { name, arr: [...a] }], arrName: name }, `'${name}' 순서를 저장했습니다`);
  };
  const del = nav.querySelector('#arrDel');
  if (del) del.onclick = () => {
    if (!confirm(`저장해 둔 '${nm}' 순서를 지울까요? (슬라이드와 지금 부르는 순서는 그대로)`)) return;
    saveArrange(it, { arrs: saved().filter(x => x.name !== nm), arrName: '' }, `'${nm}' 순서를 지웠습니다`);
  };
  nav.querySelector('#arrCancel').onclick = () => { arrEdit = null; renderSecNav(); };
}
// 곡 구성 이름마다 색 (1절·2절 파랑 계열, 후렴 주황, 브리지 보라 …)
function groupColor(g) {
  if (/후렴|chorus/i.test(g)) return '#f08c2e';
  if (/브리지|브릿지|bridge/i.test(g)) return '#8b5cf6';
  if (/절|verse/i.test(g)) return '#2f6df6';
  if (/엔딩|ending|outro|태그|tag/i.test(g)) return '#22a06b';
  let h = 0; for (const c of g) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 60% 45%)`;
}
// 슬라이드마다 정렬·글자 크기 (사용자 의견: 슬라이드마다 왼쪽·가운데·오른쪽 · 기본 크기가 안 맞을 때 · 대표기도 / 김민지 권사처럼 두 줄 크기 따로)
//   빈칸 = 자막 스타일·모양(테마) 그대로 — 예배당 화면에 적용 (방송 자막 바는 자막 스타일 그대로)
const SL_AL = [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']];
const SL_VA = [['top', '위'], ['middle', '가운데'], ['bottom', '아래']];
function slFmtHTML(s) {
  const n = (k, t, tip, lo, hi) => `<label class="small sl-fmt" title="${tip}">${t} <input type="number" data-f="${k}" min="${lo}" max="${hi}" step="5" value="${Number.isFinite(s[k]) ? +s[k] : ''}" placeholder="100" style="width:62px;padding:3px 6px;font-size:12px">%</label>`;
  return `<label class="small sl-fmt" title="이 슬라이드만 가로 정렬을 바꿉니다 (예배당 화면)">↔ <select data-f="align" style="padding:3px 6px;font-size:12px"><option value="">정렬 그대로</option>${SL_AL.map(([v, t]) => `<option value="${v}"${s.align === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` +
    `<label class="small sl-fmt" title="이 슬라이드만 위·가운데·아래 정렬을 바꿉니다 (예배당 화면)">↕ <select data-f="valign" style="padding:3px 6px;font-size:12px"><option value="">세로 그대로</option>${SL_VA.map(([v, t]) => `<option value="${v}" ${s.valign === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` +
    `<label class="small sl-fmt" title="이 슬라이드의 글자를 위·아래로 조금씩 옮깁니다 (화면 높이의 %, − 위로 · + 아래로)">↕ 미세 <input type="number" data-f="ny" data-start="0" min="-30" max="30" step="1" value="${Number.isFinite(s.ny) ? +s.ny : ''}" placeholder="0" style="width:60px;padding:3px 6px;font-size:12px"></label>` +
    n('tsize', '🔠 글자 크기', '이 슬라이드만 글자 크기를 바꿉니다 (100% = 그대로, 빈칸이면 자막 스타일대로)', 30, 300) +
    n('h1', '첫 줄', '두 줄 이상일 때 첫 줄만 크기를 바꿉니다 (예: 대표기도) — 빈칸이면 그대로', 30, 300) +
    n('h2', '나머지 줄', '두 줄 이상일 때 둘째 줄부터 크기를 바꿉니다 (예: 김민지 권사) — 빈칸이면 그대로', 20, 300);
}
// 빈칸(= 100%)에서 ▲▼ 화살표·키를 누르면 100에서 시작해 95·105로 (사용자 의견: 빈칸이면 브라우저가 맨 아래 30·20으로 뛰었음)
function slFmtStart(e) {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || el.type !== 'number' || !el.closest('.sl-fmt') || el.value.trim() !== '') return;
  if (e.type === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(e.key)) return;
  if (e.type === 'pointerdown' && e.clientX < el.getBoundingClientRect().right - 22) return;   // ▲▼ 단추 자리만 (글자 칸을 눌러 숫자를 쓸 때는 그대로)
  if (e.type === 'wheel' && document.activeElement !== el) return;
  el.value = el.dataset.start || '100';
}
document.addEventListener('keydown', slFmtStart, true);
document.addEventListener('pointerdown', slFmtStart, true);
document.addEventListener('wheel', slFmtStart, { capture: true, passive: true });
// 칸 값을 슬라이드에 넣음 (빈칸이면 지움)
function slFmtRead(root, y) {
  root.querySelectorAll('[data-f]').forEach(el => {
    const k = el.dataset.f, v = el.value.trim();
    if (k === 'align') { if (SL_AL.some(a => a[0] === v)) y.align = v; else delete y.align; return; }
    if (k === 'valign') { if (SL_VA.some(a => a[0] === v)) y.valign = v; else delete y.valign; return; }
    const lim = k === 'ny' ? [-30, 30] : k === 'h2' ? [20, 300] : [30, 300], n = Number(v);
    if (v === '' || !Number.isFinite(n)) delete y[k]; else y[k] = Math.min(lim[1], Math.max(lim[0], Math.round(n)));
  });
  return y;
}
// 빠른 수정: 슬라이드 글자만 바로 고침 (운영 중 오타)
function quickEdit(it, s) {
  const body = openDlg(`
    <div class="dlg-head"><h3>빠른 수정 — ${esc(it.title)}</h3><button class="icon" data-x>✕</button></div>
    <textarea id="qeText" rows="5">${esc(s.text || '')}</textarea>
    <div class="row" style="margin:6px 0 0"><label class="small sl-color" title="이 슬라이드만 글자 색을 바꿉니다 (예배당 화면)">🎨 글자 색 <input type="color" id="qeColor" value="${esc(/^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '#ffffff')}"></label>
      <button type="button" class="btn sm" id="qeColorDel" title="모양(테마) 색으로 되돌림"${s.color ? '' : ' hidden'}>기본</button></div>
    <div class="row wrap sl-fmts" id="qeFmt" style="margin:6px 0 0;gap:8px">${slFmtHTML(s)}</div>
    <p class="muted small">저장하면 바로 화면에도 바뀝니다. (⌘/Ctrl + Enter 저장)</p>
    <div class="dlg-foot"><button class="btn" data-x>취소</button><button class="btn primary" id="qeSave">저장</button></div>`);
  const ta = body.querySelector('#qeText');
  let color = s.color || null;   // null = 모양(테마) 색 그대로
  body.querySelector('#qeColor').oninput = e => { color = e.target.value; body.querySelector('#qeColorDel').hidden = false; };
  body.querySelector('#qeColorDel').onclick = e => { color = null; e.target.hidden = true; };
  const save = async () => {
    const slides = it.slides.map(x => { if (x !== s) return x; const y = { ...x, text: ta.value }; if (color) y.color = color; else delete y.color; return slFmtRead(body.querySelector('#qeFmt'), y); });
    await api('PUT', '/api/items/' + it.id, { slides }); closeDlg(); toast('고쳤습니다');
  };
  body.querySelector('#qeSave').onclick = save;
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); });
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  setTimeout(() => { ta.focus(); ta.select(); }, 50);
}
// 빈 슬라이드는 바로 앞 글자 슬라이드의 배경 그림·영상을 이어받음 (사용자 의견). 악보·PDF·PPT 그림은 그 장 자체라서 베끼지 않음
function blankSlide(it, at) {
  if (it.type === 'html') return { text: '', html: '' };
  const s = it.type === 'score' ? null : it.slides.slice(0, at).reverse().find(x => !x.html && !x.htmlFile && !x.elements?.length && (String(x.text || '').trim() || x.bgOnly));
  if (!s?.bg) return { text: '' };
  return { text: '', bg: s.bg, bgOnly: true, ...(s.fit ? { fit: s.fit } : {}), ...(s.bgColor ? { bgColor: s.bgColor } : {}) };
}
// ＋ 빈 슬라이드 (운영 화면): 지금 나가는 슬라이드 바로 뒤에, 이 자료가 나가고 있지 않으면 맨 끝에 빈 화면을 넣고 저장
async function addBlankSlide() {
  const it = item(selId); if (!it) return;
  // 🎵 반주·🎬 영상 자료: 그 안에 넣으면 반주(영상) 칸이 하나 더 생김 → 바로 뒤에 빈 화면 자료를 따로 넣음 (사용자 의견)
  if (it.type === 'audio' || it.type === 'video') {
    const placed = service()?.itemIds.includes(it.id);
    const b = await api('POST', '/api/items', { type: 'text', title: '빈 화면', slides: [{ text: '' }], place: true, ...(placed ? { after: it.id } : {}) });
    selId = b.id;
    return toast(placed ? '이 자료 바로 뒤에 빈 화면을 넣었습니다' : '예배 순서에 빈 화면을 넣었습니다');
  }
  const L = snap?.live, cur = L && L.itemId === it.id && !L.clear && !L.black ? WC.seq(it)[L.index] : null;
  const at = cur ? it.slides.indexOf(cur) + 1 : it.slides.length;
  const blank = blankSlide(it, at);
  const slides = [...it.slides.slice(0, at), blank, ...it.slides.slice(at)];
  await api('PUT', '/api/items/' + it.id, { slides });
  toast(cur ? `지금 슬라이드 뒤(${at + 1}번째)에 빈 슬라이드를 넣었습니다` : '맨 끝에 빈 슬라이드를 넣었습니다');
}
// 새 자료를 넣을 자리: 예배 순서에서 고른 자료 다음
const afterId = () => (service()?.itemIds.includes(selId) ? selId : null);

// 🎬 프롬프터에만 보내기: 송출 중인 화면과 따로 (예배당·방송은 그대로)
function renderStageOnly() {
  const o = snap.stageOnly;
  $('#soBtn').classList.toggle('on', !!o);
  $('#soBar').classList.toggle('hidden', !o);
  $('#stMode').textContent = '지금 프롬프터: ' + (o ? '따로 보낸 영상·그림' : snap.stageMain ? '예배당 화면과 똑같이' : '큰 글자·다음 가사');
  if (!o) return;
  $('#soTitle').textContent = (o.error ? '⚠ 틀 수 없음 — ' : o.kind === 'video' ? (o.ended ? '■ ' : o.playing ? '▶ ' : '⏸ ') : '🖼 ') + o.title;
  for (const id of ['#soPlay', '#soStop', '#soSound']) $(id).closest(id === '#soSound' ? 'label' : 'button').classList.toggle('hidden', o.kind !== 'video');
  $('#soPlay').textContent = o.playing ? '⏸ 잠깐 멈춤' : '▶ 재생';
  $('#soSound').checked = !!o.sound;
}
const sendStage = body => api('POST', '/api/stage', body).then(s => { snap = s; renderLive(); }).catch(e => toast(e.message));
async function openStagePick() {
  const list = (await api('GET', '/api/media?all=1')).filter(f => !/\.(mp3|m4a|wav|aac)$/i.test(f.name));
  const body = openDlg(`<div class="dlg-head"><h3>🎬 프롬프터에만 보내기</h3><button class="icon" data-x>✕</button></div>
    <p class="muted small">예배당 화면과 방송(OBS)은 바뀌지 않습니다. 새 파일은 아래 🎞 미디어 배경의 ＋ 올리기로 넣으세요.</p>
    <div class="so-grid">${list.map(f => `<button data-url="${esc(f.url)}" title="${esc(f.name)}">${isVid(f.url) ? `<video muted preload="metadata" src="${esc(f.url)}#t=0.5"></video>` : `<img loading="lazy" src="${esc(f.url)}">`}<span>${isVid(f.url) ? '▶ ' : ''}${esc(f.name)}</span></button>`).join('') || '<p class="muted">올려 둔 영상·그림이 없습니다</p>'}</div>`);
  body.querySelector('[data-x]').onclick = closeDlg;
  body.querySelectorAll('[data-url]').forEach(b => (b.onclick = () => { closeDlg(); sendStage({ src: b.dataset.url }); }));
}

function renderLive() {
  if (IS_EDITOR || !snap) return;
  const shown = snap.hold || snap;   // 📌 고정 중 미리보기는 실제로 나가는 모습
  WC.render($('#pvMain'), shown, 'main');
  WC.render($('#pvOverlay'), shown, 'overlay', { preview: true });
  $('#holdBar').classList.toggle('hidden', !snap.hold);
  $('#holdBtn').classList.toggle('on', !!snap.hold);
  $('#holdBtn').textContent = snap.hold ? '📌 고정 풀기' : '📌 화면 고정';
  const L = snap.live;
  for (const k of ['black', 'clear', 'logo', 'overlayOff']) $('#' + k).classList.toggle('on', !!L[k]);
  $('#pip').classList.toggle('on', !!L.camOnly);
  $('#obsMain').classList.toggle('on', !!L.obsMain);
  $('#stageMain').classList.toggle('on', !!snap.stageMain);
  $('#stSizeVal').textContent = (snap.stageSize || 100) + '%';
  renderStageOnly();
  $('#tvNoImg').classList.toggle('on', !!L.tvNoImg);
  $('#motionOn').classList.toggle('on', snap.style.main.motionOn !== false);
  $('#szMain').textContent = Math.round(+snap.style.main.size / 6.2 * 100) + '%';
  $('#szOv').textContent = Math.round(+snap.style.overlay.size / 4.6 * 100) + '%';
  $('#szMain').title = `글자 크기 ${snap.style.main.size} (기본 6.2)`; $('#szOv').title = `글자 크기 ${snap.style.overlay.size} (기본 4.6)`;
  markMediaLive(); showOverlayQuick(); renderTools();
  const ovOff = L.overlayOff || snap.item?.noBroadcast;
  $('#ovState').classList.toggle('hidden', !ovOff);
  $('#ovState').textContent = L.overlayOff ? '꺼짐 — 예배당 화면에만 나가는 중' : '이 자료는 방송에 내보내지 않음';
  $('#overlayOff').innerHTML = (L.overlayOff ? '🎥 방송 자막 다시 켜기' : '🎥 방송 자막 끄기') + ' <kbd>O</kbd>';
  // 📌 고정 중: 고른 것은 풀 때 나감
  $('#liveInfo').textContent = snap.item ? `· ${snap.hold ? '풀면: ' : ''}${snap.item.title} ${L.index + 1}/${snap.item.count}` : '· 대기';
  $('#pvNext').textContent = snap.next ? snap.next.text : (snap.item ? '— 마지막 슬라이드 —' : '');
  renderSecNav();
}

function select(id, o = {}) {
  selId = id; renderServices(); renderLib(); renderSlides();
  // 📜 전체 이어 보기에서 예배 순서를 고르면 그 자료가 맨 위에 보이게 (사용자 의견)
  if (o.scroll && allViewOn()) $(`#slides .allsec[data-sec="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'start' });
}

// ── 송출 ─────────────────────────────────────────
// 다른 운영 창이 자막을 넘기는 중이면 이 창은 쉬게 함 (실수로 두 창에서 넘기는 일 방지)
let inactive = false;
let wsNow = null;
let PC = '랩탑';   // 운영 컴퓨터를 부르는 말 (맥 '랩탑', 윈도우 '노트북') — /api/me 의 pc
let bootSeen = '', restarting = false;   // 업데이트 뒤 다시 켜짐 알아채기
let stopped = false;   // 프로그램을 끈 뒤에는 다시 연결하지 않음 (빈 창이 '열린 운영 창'으로 잡히지 않게)
async function goLive(b) { if (!IS_EDITOR && !inactive) { snap = await api('POST', '/api/live', b); if (b.hold !== undefined) renderLive(); } }

function showWindowNotice(kind) {
  inactive = true;
  document.getElementById('winNotice')?.remove();
  const d = document.createElement('div');
  d.id = 'winNotice';
  d.className = 'login';
  d.innerHTML = `<div class="card">
    <h2>${kind === 'dup' ? '운영 화면이 이미 열려 있습니다' : '다른 창에서 운영 중입니다'}</h2>
    <p class="muted">자막을 넘기는 운영 화면은 하나만 씁니다. ${kind === 'dup' ? '먼저 열린 창을 쓰시거나, 이 창에서 계속하세요.' : '이 창은 닫으셔도 됩니다.'}</p>
    <button class="btn primary" id="wnTake">이 창에서 계속</button>
    <button class="btn" id="wnClose">이 창 닫기</button>
    <p class="muted small" id="wnHint"></p></div>`;
  document.body.appendChild(d);
  d.querySelector('#wnTake').onclick = () => {
    wsNow?.send(JSON.stringify({ type: 'takeover' }));
    inactive = false; d.remove(); toast('이 창에서 운영합니다');
  };
  d.querySelector('#wnClose').onclick = () => {
    window.close();
    setTimeout(() => (d.querySelector('#wnHint').textContent = '창이 닫히지 않으면 창 왼쪽 위(윈도우는 오른쪽 위) 닫기 단추를 눌러 주세요.'), 300);
  };
}

// ── 🌏 통역 자막: 이 창이 마이크 소리를 받아 서버로 보냄 (서버가 Google 에 전달) ──
let ipCap = null;   // { stream, ctx } 마이크를 잡고 있는 동안
let ipStarting = false;   // 시작하는 사이에 온 '꺼짐' 신호로 마이크를 놓지 않게
function ipStopMic() {
  if (!ipCap) return;
  ipCap.stream.getTracks().forEach(t => t.stop()); ipCap.ctx.close().catch(() => {}); ipCap = null;
  if ($('#ipLevel')) $('#ipLevel').value = 0;
}
async function ipStartMic() {
  ipStopMic();
  const dev = $('#ipMic').value;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(dev ? { deviceId: { exact: dev } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  const ctx = new AudioContext({ sampleRate: 16000 });
  const node = ctx.createScriptProcessor(2048, 1, 1);   // 0.13초씩
  node.onaudioprocess = e => {
    const f = e.inputBuffer.getChannelData(0), pcm = new Int16Array(f.length);
    let peak = 0;
    for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); peak = Math.max(peak, Math.abs(v)); pcm[i] = v * 32767; }
    $('#ipLevel').value = peak;
    if (wsNow?.readyState !== 1) return;
    let bin = ''; const b = new Uint8Array(pcm.buffer);
    for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
    wsNow.send(JSON.stringify({ type: 'interpAudio', data: btoa(bin) }));
  };
  ctx.createMediaStreamSource(stream).connect(node); node.connect(ctx.destination);
  ctx.resume().catch(() => {});
  ipCap = { stream, ctx };
  stream.getTracks().forEach(t => (t.onended = () => { ipStopMic(); renderInterpret(); }));   // 마이크가 빠지면 알림
}
async function ipMics() {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
  const cur = localStorage.getItem('wcInterpMic') || '';
  $('#ipMic').innerHTML = `<option value="">${I18N.t('기본 마이크')}</option>` + list.filter(d => d.deviceId && d.deviceId !== 'default').map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === cur ? 'selected' : ''}>${esc(d.label || I18N.t('마이크') + ' ' + (i + 1))}</option>`).join('');
}
// 자막 언어 목록: 이름은 브라우저가 지금 화면 언어로 알려 줌 (자주 쓰는 8개는 맨 위)
function ipLangs(j) {
  const ui = I18N.lang === 'en' ? 'en' : 'ko';
  const dn = new Intl.DisplayNames([ui], { type: 'language' });
  const name = c => dn.of(c) || c;
  const opt = c => `<option value="${c}">${esc(name(c))}</option>`;
  const rest = j.langs.slice(j.common).sort((a, b) => name(a).localeCompare(name(b), ui));
  $('#ipLang').innerHTML = j.langs.slice(0, j.common).map(opt).join('') + '<option disabled>──────────</option>' + rest.map(opt).join('');
  $('#ipLang').value = j.lang;
}
function ipKeyShow(has) { $('#ipKeyRow').classList.toggle('hidden', has); $('#ipKeyDone').classList.toggle('hidden', !has); }
function renderInterpret() {
  const ip = snap?.interp; if (!ip || !$('#ipBtn')) return;
  $('#ipBox').classList.toggle('hidden', !ip.use);   // 설정에서 켠 교회만 보임
  $('#ipBtn').classList.toggle('on', !!ip.on);
  $('#ipBtn').textContent = I18N.t(ip.on ? '⏹ 통역 멈춤' : '▶ 통역 시작');
  if (document.activeElement !== $('#ipLang') && ip.lang && $('#ipLang').options.length) $('#ipLang').value = ip.lang;
  $('#ipSizeVal').textContent = (ip.size || 100) + '%';
  if (document.activeElement !== $('#ipPos')) $('#ipPos').value = ip.pos || 'bottom';
  const lost = ip.on && !ipCap && !ipStarting && !IS_EDITOR;   // 창을 새로 고침·마이크가 빠짐: 켜져 있어도 소리가 안 감
  $('#ipState').textContent = lost ? '⚠ ' + I18N.t('마이크가 끊겼습니다 — 멈췄다가 다시 시작하세요') : ip.error ? '⚠ ' + I18N.t(ip.error) : !ip.on ? I18N.t('꺼짐') : ip.status === 'listening' ? (ip.text || I18N.t('듣는 중 — 말하면 자막이 나옵니다')) : I18N.t('Google 에 연결하는 중…');
  $('#ipListen').checked = !!ip.listen;
  $('#ipListenInfo').classList.toggle('hidden', !ip.listen);
  $('#ipCount').textContent = ip.listeners || 0;
  const host = S?.lan?.[0] || S?.host, url = host ? `http://${host}:${S.port}/listen` : '';
  if (ip.listen && url && $('#ipUrl').textContent !== url) { $('#ipUrl').textContent = url; $('#ipQr').src = '/api/qr.svg?u=' + encodeURIComponent(url); }
  if (!ip.on && !ipStarting) ipStopMic();   // 서버가 멈췄거나 다른 창에서 끔 → 마이크도 놓음
}
function initInterpret() {
  if (IS_EDITOR || !$('#ipBtn')) return;
  $('#ipBox').addEventListener('toggle', () => { if (!$('#ipBox').open) return; api('GET', '/api/interpret').then(j => { ipKeyShow(j.hasKey); ipLangs(j); }).catch(() => {}); ipMics().catch(() => {}); });
  $('#ipKeySave').onclick = async () => { const key = $('#ipKey').value.trim(); if (!key) return; const r = await api('PUT', '/api/interpret/key', { key }); $('#ipKey').value = ''; ipKeyShow(r.hasKey); toast('API 키를 저장했습니다'); };
  $('#ipKeyDel').onclick = async () => { if (!confirm(I18N.t('저장한 API 키를 지울까요?'))) return; ipKeyShow((await api('PUT', '/api/interpret/key', { key: '' })).hasKey); };
  $('#ipMic').onchange = e => { localStorage.setItem('wcInterpMic', e.target.value); if (ipCap) ipStartMic().catch(() => toast('마이크를 열 수 없습니다')); };
  $('#ipLang').onchange = e => api('POST', '/api/interpret', { lang: e.target.value }).catch(() => {});
  $('#ipListen').onchange = e => api('POST', '/api/interpret', { listen: e.target.checked }).catch(() => {});
  $('#ipPos').onchange = e => api('POST', '/api/interpret', { pos: e.target.value }).catch(() => {});
  const size = v => api('POST', '/api/interpret', { size: v }).catch(() => {});
  $('#ipSmaller').onclick = () => size((snap?.interp?.size || 100) - 10);
  $('#ipBigger').onclick = () => size((snap?.interp?.size || 100) + 10);
  $('#ipSizeVal').onclick = () => size(100);
  $('#ipBtn').onclick = async () => {
    if (snap?.interp?.on) { ipStopMic(); return api('POST', '/api/interpret', { on: false }); }
    ipStarting = true;
    try { await ipStartMic(); } catch { ipStarting = false; return toast('마이크를 열 수 없습니다 — 마이크 권한을 허용해 주세요'); }
    ipMics().catch(() => {});   // 권한을 받은 뒤에는 장치 이름이 보임
    await api('POST', '/api/interpret', { on: true }).catch(() => ipStopMic());
    ipStarting = false;
  };
}

function connectWS() {
  const ws = new WebSocket('ws://' + location.host + '/ws');
  wsNow = ws;
  ws.onopen = () => {
    // 업데이트로 본체가 다시 켜졌으면 화면도 새 프로그램으로 (다른 운영 창·웹 편집기 포함)
    fetch('/api/boot', { cache: 'no-store' }).then(r => r.json()).then(j => { if (bootSeen && j.boot !== bootSeen && restarting) location.reload(); bootSeen = j.boot; }).catch(() => {});
    if (!IS_EDITOR && !inactive) ws.send(JSON.stringify({ type: 'hello', role: 'control' }));  // "나는 운영 창"
    if (S) reload().catch(() => {});  // 끊겼다 다시 연결되면 놓친 변경 반영
  };
  ws.onmessage = async e => {
    const m = JSON.parse(e.data);
    if (m.type === 'live') {
      const changedItem = snap?.live.itemId !== m.live.itemId;
      snap = m;
      renderLive();
      if (S) {
        if (allViewOn()) {   // 이어 보기: 나가는 자료를 따라 왼쪽 순서도 고름, 슬라이드는 표시만 옮김
          if (changedItem && m.live.itemId && service()?.itemIds.includes(m.live.itemId)) { selId = m.live.itemId; renderServices(); renderLib(); $('#itemTitle').textContent = item(selId)?.title || ''; $('#editItem').disabled = false; $('#slides .allsec.sel')?.classList.remove('sel'); $(`#slides .allsec[data-sec="${CSS.escape(selId)}"]`)?.classList.add('sel'); }
          markAllLive();
        } else if (!changedItem && $('#slides').dataset.sel === (selId || '')) markOneLive();   // 같은 자료 안에서 넘김: 칸은 그대로, 표시만 옮김
        else { renderSlides(); if (changedItem) { renderServices(); renderLib(); } }
      }
    }
    if (m.type === 'data') reload().catch(() => {});
    if (m.type === 'interp' && snap) {   // 🌏 통역 글자만: 슬라이드 목록·도구 칸은 그대로 둠
      snap.interp = m.interp; if (snap.hold) snap.hold.interp = m.interp;
      renderInterpret(); WC.interpret($('#pvMain'), m.interp); WC.interpret($('#pvOverlay'), m.interp);
    }
    if (m.type === 'focus') { window.focus(); toast('라온예배송출 운영 화면입니다'); }
    if (m.type === 'obs') { obsInfo = m; document.dispatchEvent(new Event('obsinfo')); }
    if (m.type === 'undo') api('GET', '/api/undo').then(showUndo).catch(() => {});
    if (m.type === 'toast' && m.msg) toast(String(m.msg));   // 서버가 알려 주는 짧은 알림 (⏺ 녹화 켬·끔 등)
    if (m.type === 'obsws') { if (S?.settings) S.settings.obsWs = m; const el = document.getElementById('owState'); if (el) el.innerHTML = obsWsText(m); }
    if (m.type === 'camErr') { toast('📹 ' + m.msg); clearTimeout($('#toast')._h); $('#toast')._h = setTimeout(() => $('#toast').classList.remove('show'), 9000); }
    if (m.type === 'soBlocked') toast('🔊 프롬프터 창이 소리를 막았습니다 — 프롬프터 창을 한 번 클릭(또는 F 키)하면 소리가 납니다');
    if (m.type === 'audioBlocked') toast('🔊 예배당 화면 창이 소리를 막았습니다 — TV 창을 한 번 클릭(또는 F 키)한 뒤 다시 띄우세요');
    if (m.type === 'dup' || m.type === 'replaced') showWindowNotice(m.type);
    if (m.type === 'raiseHint') { toast('독 아이콘으로 이 창을 앞으로 가져오려면: 맥 시스템 설정 → 개인정보 보호 및 보안 → 손쉬운 사용 → 라온예배송출 켜기'); clearTimeout($('#toast')._h); $('#toast')._h = setTimeout(() => $('#toast').classList.remove('show'), 9000); }
    if (m.type === 'restart') { restarting = true; toast('새 버전으로 다시 켜는 중…'); }
    if (m.type === 'quit') { stopped = true; ws.close(); closeOpenedWins(); setTimeout(() => window.close(), 800); }
    if (m.type === 'quit') document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;font-size:18px">라온예배송출이 종료되었습니다.</div>';
  };
  ws.onclose = () => { if (!stopped) setTimeout(connectWS, 1000); };
}

// ── 예배 순서 ───────────────────────────────────
// 예배 순서 복제·복사/붙여넣기: 새 자료(사본)를 만들어 after 바로 아래에 넣음
let clipId = null;
async function copyItem(srcId, after) {
  try {
    const it = await api('POST', `/api/items/${srcId}/copy`, { serviceId: S.currentServiceId, after });
    await reload(); select(it.id); toast(`'${item(srcId)?.title || it.title}'을(를) 복제했습니다`);
  } catch {}
}
async function saveService(ids) { await api('PUT', '/api/services/' + S.currentServiceId, { itemIds: ids }); }
// ── 콘티: 예배 순서를 찬양팀과 나누기 (키·빠르기·메모 / 카톡용 복사 / 인쇄) ──
// 가사는 넣지 않음 (저작권) — 곡 제목·키·흐름만
const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const KEY_IDX = { C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, F: 5, 'E#': 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11 };
function shiftKey(k, d) {   // 'G' → 'Ab', 'F#m' → 'Gm', 모르는 글자는 그대로
  const m = String(k || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b').match(/^([A-Ga-g])([#b]?)(.*)$/);
  if (!m) return k;
  const i = KEY_IDX[m[1].toUpperCase() + m[2]];
  return i == null ? k : KEYS[(i + d + 120) % 12] + m[3];
}
function contiRows(s) {
  return (s?.itemIds || []).map(item).filter(Boolean);
}
function contiText(s) {
  const rows = contiRows(s);
  const head = `[${s.date || ''} ${s.name || ''}] 콘티`.replace('[ ', '[');
  const lines = rows.map((it, i) => {
    const meta = [it.key, it.bpm ? it.bpm + 'bpm' : ''].filter(Boolean).join(', ');
    const kind = KEEP.has(it.type) ? '' : `${TYPE[it.type] || ''}: `;
    return `${i + 1}. ${kind}${it.title}${meta ? ` (${meta})` : ''}${it.memo ? `\n   └ ${it.memo}` : ''}`;
  });
  return [head, ...lines, ...(s.note ? ['', '📝 ' + s.note] : [])].join('\n');
}
function printConti(s) {
  const rows = contiRows(s);
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>콘티</title><style>
    body{font-family:'Apple SD Gothic Neo','Noto Sans KR',sans-serif;margin:18mm 16mm;color:#111}
    h1{font-size:20pt;margin:0 0 4px}.d{color:#555;margin-bottom:14px}
    table{width:100%;border-collapse:collapse;font-size:12pt}th,td{border-bottom:1px solid #ccc;padding:8px 6px;text-align:left;vertical-align:top}
    th{background:#eee}td.n{width:28px;color:#666}td.k{width:70px;font-weight:700}td.b{width:60px}.memo{color:#444;font-size:10.5pt}
    .note{margin-top:14px;padding:10px;border:1px solid #ccc;white-space:pre-wrap}</style></head><body>
    <h1>${esc(s.name || '예배')} 콘티</h1><div class="d">${esc(s.date || '')}</div>
    <table><tr><th></th><th>순서</th><th>키</th><th>BPM</th><th>흐름 메모</th></tr>
    ${rows.map((it, i) => `<tr><td class="n">${i + 1}</td><td>${KEEP.has(it.type) ? '' : `<span class="memo">${esc(TYPE[it.type] || '')}</span> `}${esc(it.title)}</td>
      <td class="k">${esc(it.key || '')}</td><td class="b">${esc(String(it.bpm || ''))}</td><td class="memo">${esc(it.memo || '')}</td></tr>`).join('')}</table>
    ${s.note ? `<div class="note">${esc(s.note)}</div>` : ''}</body></html>`;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.append(f);
  f.srcdoc = html;
  f.onload = () => { f.contentWindow.print(); setTimeout(() => f.remove(), 60000); };
}
function openConti() {
  const s = service(); if (!s) return toast('예배 순서를 먼저 만드세요');
  const rows = contiRows(s);
  const body = openDlg(`
    <div class="dlg-head"><h3>📋 콘티 — ${esc(s.date || '')} ${esc(s.name || '')}</h3><button class="icon" data-x>✕</button></div>
    <p class="muted small">찬양팀에 미리 보낼 순서표입니다. 가사는 들어가지 않습니다(저작권). 키·빠르기·메모는 곡에 저장되어 다음에도 그대로 나옵니다.</p>
    <table class="conti"><tr><th></th><th>순서</th><th>키</th><th>BPM</th><th>흐름 메모</th></tr>
      ${rows.map((it, i) => `<tr data-id="${esc(it.id)}"><td class="muted">${i + 1}</td><td>${KEEP.has(it.type) ? '' : `<span class="muted small">${esc(TYPE[it.type] || '')}</span> `}${esc(it.title)}</td>
        ${KEEP.has(it.type) ? `<td><input data-f="key" value="${esc(it.key || '')}" maxlength="10" style="width:64px"></td>
        <td><input data-f="bpm" type="number" min="0" max="300" value="${esc(String(it.bpm || ''))}" style="width:64px"></td>
        <td><input data-f="memo" value="${esc(it.memo || '')}" maxlength="200" placeholder="예: 후렴 2번"></td>` : '<td></td><td></td><td></td>'}</tr>`).join('') || '<tr><td colspan="5" class="muted">예배 순서가 비어 있습니다</td></tr>'}
    </table>
    <label class="small" style="display:block;margin-top:10px">인도자 메모</label>
    <textarea id="cNote" rows="2" maxlength="1000" placeholder="예: 3번 곡 끝나고 바로 기도로">${esc(s.note || '')}</textarea>
    <div class="dlg-foot" style="justify-content:space-between">
      <div class="row" style="margin:0"><button class="btn sm" id="cDown" title="모든 곡 키를 반음 내림">전체 키 ♭</button><button class="btn sm" id="cUp" title="모든 곡 키를 반음 올림">전체 키 ♯</button></div>
      <div class="row" style="margin:0"><button class="btn" id="cPrint">🖨 인쇄</button><button class="btn primary" id="cCopy">💬 카톡용 복사</button></div>
    </div>`);
  // 칸을 고치면 곡에 바로 저장
  const save = async (tr, f, v) => {
    const it = item(tr.dataset.id); if (!it) return;
    it[f] = f === 'bpm' ? (+v || 0) : v;
    await api('PUT', '/api/items/' + it.id, { [f]: it[f] }).catch(e => toast(e.message));
  };
  body.querySelectorAll('tr[data-id] input').forEach(inp => inp.onchange = () => save(inp.closest('tr'), inp.dataset.f, inp.value));
  const note = body.querySelector('#cNote');
  note.onchange = () => { s.note = note.value; api('PUT', '/api/services/' + s.id, { note: note.value }).catch(e => toast(e.message)); };
  const shiftAll = async d => {
    for (const inp of body.querySelectorAll('input[data-f=key]')) {
      if (!inp.value.trim()) continue;
      const nv = shiftKey(inp.value, d); if (nv === inp.value) continue;
      inp.value = nv; await save(inp.closest('tr'), 'key', nv);
    }
    toast(d > 0 ? '키를 반음 올렸습니다' : '키를 반음 내렸습니다');
  };
  body.querySelector('#cUp').onclick = () => shiftAll(1);
  body.querySelector('#cDown').onclick = () => shiftAll(-1);
  const sync = () => { s.note = note.value; body.querySelectorAll('tr[data-id] input').forEach(inp => { const it = item(inp.closest('tr').dataset.id); if (it) it[inp.dataset.f] = inp.dataset.f === 'bpm' ? (+inp.value || 0) : inp.value; }); };
  body.querySelector('#cCopy').onclick = async () => {
    sync();
    try { await navigator.clipboard.writeText(contiText(s)); toast('복사했습니다. 카톡에 붙여넣으세요'); }
    catch { prompt('아래 글을 복사하세요', contiText(s)); }
  };
  body.querySelector('#cPrint').onclick = () => { sync(); printConti(s); };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
}

// ── 곡 가져오기: 세라핌·동역 콘티 곡 파일(.json {songs:[{title, lyrics}]}) · 가사 글 파일(.txt) ──
function songsFromJson(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.songs) ? data.songs : data ? [data] : [];
  return list.filter(s => s && typeof s === 'object').map(s => {
    let lyrics = typeof s.lyrics === 'string' ? s.lyrics : typeof s.text === 'string' ? s.text : '';
    const parts = Array.isArray(s.verses) ? s.verses : Array.isArray(s.slides) ? s.slides : null;   // [{label, text}] 모양도 받음
    if (!lyrics && parts) lyrics = parts.map(v => typeof v === 'string' ? v : `${v?.label ? '#' + v.label + '\n' : ''}${v?.text || v?.lyrics || ''}`).join('\n\n');
    return { title: String(s.title || s.name || '').trim(), lyrics: lyrics.trim(), key: typeof s.key === 'string' ? s.key : '' };
  });
}
// 글 파일 읽기: UTF-8 · 옛 메모장의 EUC-KR(ANSI) · 메모장의 '유니코드'(UTF-16)
async function readTextFile(f) {
  const b = new Uint8Array(await f.arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  const t = new TextDecoder('utf-8').decode(b);
  return t.includes('\ufffd') ? new TextDecoder('euc-kr').decode(b) : t;
}
async function importSongs(files) {
  const songs = [];
  for (const f of files) {
    const t = await readTextFile(f);
    if (/\.json$/i.test(f.name) || /^\s*[[{]/.test(t)) {
      try { songs.push(...songsFromJson(JSON.parse(t))); } catch { toast(`${f.name}: 곡 파일 모양이 아닙니다`); }
    } else songs.push({ title: f.name.replace(/\.[^.]+$/, ''), lyrics: t.trim() });
  }
  const have = new Set(S.items.filter(i => KEEP.has(i.type)).map(i => normTitle(i.title)));
  let added = 0, empty = 0;
  const same = [];
  for (const s of songs) {
    if (!s.title) continue;
    if (!s.lyrics) { empty++; continue; }
    if (have.has(normTitle(s.title))) { same.push(s.title); continue; }
    const slides = await api('POST', '/api/split', { text: s.lyrics, lines: 2 });
    await api('POST', '/api/items', { type: 'song', title: s.title, slides, key: s.key || '', theme: defTheme('song') });
    have.add(normTitle(s.title)); added++;
  }
  const msg = [`찬양 ${added}곡을 자료실에 넣었습니다`, same.length && `똑같은 자료가 있어 ${same.length}곡은 건너뜀`, empty && `가사 없는 ${empty}곡은 건너뜀`].filter(Boolean).join(' · ');
  toast(msg);
  // 똑같은 자료(같은 제목)가 자료실에 이미 있으면 어떤 곡인지 알려 줌
  if (same.length) alert(`${msg}\n\n찬양 자료실에 똑같은 자료가 이미 있어 넣지 않은 곡:\n${same.slice(0, 15).map(t => '· ' + t).join('\n')}${same.length > 15 ? `\n… 외 ${same.length - 15}곡` : ''}\n\n새 것으로 바꾸려면 자료실에서 옛 곡을 지운 뒤 다시 가져오세요.`);
}

// 미얀마어 옛 글자 방식(자우기 Zawgyi) 알아보기 — 표준(유니코드) 글꼴에서는 글자가 뒤섞여 보임
// 유니코드에서는 'ေ'(U+1031)가 자음 뒤에 오므로, 낱말 맨 앞이나 받침 기호 앞에 오면 자우기
const looksZawgyi = t => /(^|[\s​(\[“"'])ေ|ေ[ျ-ှ]/m.test(String(t || ''));
function zawgyiCheck(t) {
  if (looksZawgyi(t)) alert('이 미얀마어 글은 옛 방식(자우기, Zawgyi)으로 쓴 것 같습니다.\n화면에서 글자 순서가 뒤섞여 보일 수 있습니다.\n\n휴대폰이나 인터넷의 "Zawgyi → Unicode" 변환기로 유니코드로 바꾼 뒤 다시 붙여넣어 주세요.\n(설명서 11장 참고)');
}

// ── 찬송가: 번호만 치면 바로 예배 순서에 ──
// 가사는 교회가 가진 찬송가 파일에서 (⚙︎ 설정 → 찬송가). 한 번 넣은 찬송가는 자료실에 남아 다음엔 그대로 씀
async function addSongToService(id) {
  if (!service()) await api('POST', '/api/services', { name: '주일 예배' }).then(s => { S.services.push(s); S.currentServiceId = s.id; });
  const ids = [...service().itemIds], at = ids.indexOf(afterId());
  if (at >= 0) ids.splice(at + 1, 0, id); else ids.push(id);
  await saveService(ids);
}
function openHymn() {
  const body = openDlg(`
    <div class="dlg-head"><h3>찬송가 넣기</h3><button class="icon" data-x>✕</button></div>
    <div class="row"><input id="hNum" placeholder="장 번호, 제목, 가사 한 줄 (예: 305, 나 같은 죄인)" style="flex:1;font-size:18px" autofocus>
      <select id="hLines" style="width:auto" title="한 화면에 몇 줄씩 (바꾸면 기억합니다)">${[1, 2, 3, 4].map(n => `<option value="${n}">${n}줄씩</option>`).join('')}</select>
      <button class="btn primary" id="hGo">찾기</button></div>
    <p class="muted small" style="margin:6px 0 0">번호만 치고 Enter면 바로 넣습니다. 처음 쓰는 찬송가는 제목이나 가사로 찾아 넣으면서 장 번호를 적어 두면, 다음부터 번호로 바로 나옵니다.</p>
    <div id="hRes" style="margin-top:10px;max-height:52vh;overflow:auto"></div>
    <div class="dlg-foot"><button class="btn" data-x>닫기</button></div>`);
  const qIn = body.querySelector('#hNum'), res = body.querySelector('#hRes'), linesSel = body.querySelector('#hLines');
  try { linesSel.value = localStorage.getItem('wc-hymn-lines') || '2'; } catch { linesSel.value = '2'; }
  linesSel.onchange = () => { try { localStorage.setItem('wc-hymn-lines', linesSel.value); } catch {} };
  const LINES = () => +linesSel.value || 2;
  const isNum = q => /^(?:찬송가\s*)?\d{1,3}\s*장?$/.test(q.trim());
  const numOf = q => +q.replace(/\D/g, '');
  // 찬송가를 예배 순서에 (자료실에 같은 제목이 있으면 그 곡을 씀)
  async function addHymn(h) {
    const same = S.items.filter(i => KEEP.has(i.type) && i.title.trim() === h.title);
    // 예배 순서에 이미 들어 있는 것을 먼저 (같은 찬송가가 둘 이상이면)
    const inSvc = new Set(service()?.itemIds || []);
    const have = same.find(i => inSvc.has(i.id)) || same[0];
    if (have) {
      // 지금 고른 줄 수와 다르게 나뉘어 있으면 같은 제목 찬송가를 모두 다시 나눔 (1줄·2줄로 바꿔 쓰기)
      if (h.lyrics) {
        const slides = await api('POST', '/api/split', { text: h.lyrics, lines: LINES() });
        for (const it of same) {
          const most = Math.max(1, ...it.slides.map(s => String(s.text || '').split('\n').length));
          const fresh = slides.map(s => ({ ...s, id: undefined }));
          if (most !== Math.max(...slides.map(s => s.text.split('\n').length))) { const u = await api('PUT', '/api/items/' + it.id, { slides: fresh, arr: h.arr || it.arr || [] }); Object.assign(it, u); }
        }
      }
      await addSongToService(have.id); selId = have.id;
      toast(`'${h.title}'은(는) 찬양 자료실에 이미 있어 그 곡을 넣었습니다 (새로 만들지 않음)`);
      return;
    } else {
      const slides = await api('POST', '/api/split', { text: h.lyrics, lines: LINES() });
      const it = await api('POST', '/api/items', { type: 'song', title: h.title, slides, arr: h.arr || [], place: true, after: afterId(), theme: defTheme('song') });
      S.items.push(it);   // 곧바로 다시 넣어도 같은 곡이 둘 생기지 않게
      selId = it.id;
    }
    toast(`'${h.title}'을(를) 넣었습니다`);
  }
  const getHymn = n => fetch('/api/hymns/' + n).then(x => x.json().then(j => (x.ok ? j : Promise.reject(j))));
  async function find(direct) {
    const q = qIn.value.trim(); if (!q) return;
    res.innerHTML = '<div class="muted small">찾는 중…</div>';
    // 1) 번호: 내 찬송가(가져온 파일·기억한 곡)에서
    if (isNum(q)) {
      const h = await getHymn(numOf(q)).catch(() => null);
      if (h && direct) { await addHymn(h); qIn.value = ''; res.innerHTML = ''; qIn.focus(); return; }
      if (h) { draw([{ kind: 'mine', ...h, first: h.lyrics.split('\n').find(l => l && !l.startsWith('#')) }], []); return; }
      res.innerHTML = `<div class="notebox small">찬송가 ${numOf(q)}장은 아직 내 찬송가에 없습니다. 제목이나 가사 한 줄로 찾아 넣으면서 장 번호를 적어 두면, 다음부터 번호로 바로 나옵니다.</div>`;
      return;
    }
    // 2) 제목·가사: 내 찬송가 + 인터넷(가사 찾기와 같은 곳)
    const [mine, net] = await Promise.all([
      api('GET', '/api/hymns-search?q=' + encodeURIComponent(q)).catch(() => []),
      fetch('/api/lyrics?q=' + encodeURIComponent(q)).then(x => x.json().then(j => (x.ok ? j : []))).catch(() => []),
    ]);
    draw(mine.map(m => ({ kind: 'mine', ...m })), Array.isArray(net) ? net : []);
  }
  function draw(mine, net) {
    if (!mine.length && !net.length) { res.innerHTML = '<div class="muted small">찾지 못했습니다. 제목을 줄이거나 가사 한 줄을 넣어 보세요.</div>'; return; }
    res.innerHTML =
      mine.map((m, i) => `<div class="lyrow hrow"><div class="grow"><b>${esc(m.title)}</b><br><span class="muted small">${esc(m.first || '')}</span></div>
        <span class="tag">내 찬송가</span><button class="btn sm primary" data-mine="${i}">넣기</button></div>`).join('') +
      net.map((x, i) => `<div class="lyrow hrow"><div class="grow"><b>${esc(x.title)}</b> <span class="muted small">${esc(x.artist || '')} · ${esc(x.src || '')}</span><br>
        <span class="muted small">${esc(x.text.split('\n').filter(Boolean).slice(0, 2).join(' / '))}</span></div>
        <input data-numfor="${i}" type="number" min="1" max="999" placeholder="장" title="찬송가 장 번호 (적으면 다음부터 번호로 바로)" style="width:70px">
        <button class="btn sm primary" data-net="${i}">넣기</button></div>`).join('');
    res.querySelectorAll('[data-mine]').forEach(b => (b.onclick = async () => {
      const m = mine[+b.dataset.mine];
      const h = m.lyrics ? m : await getHymn(m.num);
      await addHymn(h);
    }));
    res.querySelectorAll('[data-net]').forEach(b => (b.onclick = async () => {
      const x = net[+b.dataset.net], n = +res.querySelector(`[data-numfor="${b.dataset.net}"]`).value;
      const lyrics = cleanLyrics(x.text);
      if (n >= 1 && n <= 999) await addHymn(await api('POST', '/api/hymns/learn', { num: n, title: x.title, lyrics }));   // 번호와 함께 기억
      else await addHymn({ title: x.title, lyrics });
      reload().catch(() => {});
    }));
  }
  body.querySelector('#hGo').onclick = () => find(false);
  qIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); find(true); } };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  setTimeout(() => qIn.focus(), 50);
}

// ＋ 교독문: 번호·제목·본문으로 찾아 예배 순서에 (교독문 파일은 ⚙︎ 설정에서 한 번 가져옴)
function openReading() {
  const body = openDlg(`
    <div class="dlg-head"><h3>교독문 넣기</h3><button class="icon" data-x>✕</button></div>
    <div class="row"><input id="rdQ" placeholder="번호, 제목, 본문 한 줄 (예: 13, 시편 23, 목자)" style="flex:1;font-size:18px" autofocus>
      <select id="rdLines" style="width:auto" title="한 화면에 몇 줄씩 (바꾸면 기억합니다)">${[1, 2, 3, 4].map(n => `<option value="${n}">${n}줄씩</option>`).join('')}</select>
      <button class="btn primary" id="rdGo">찾기</button></div>
    <p class="muted small" style="margin:6px 0 0">번호만 치고 Enter면 바로 넣습니다. 2줄씩이면 한 화면에 인도자·회중 한 줄씩, '(다같이)' 부분은 따로 나옵니다. 줄마다 인도자·회중·다같이 이름표와 색으로 구분됩니다 (⚙︎ 설정 → 📖 교독문에서 끄거나 색을 바꿈).</p>
    <div id="rdRes" style="margin-top:10px;max-height:52vh;overflow:auto">${S.readingCount ? '' : '<div class="notebox small">아직 가져온 교독문이 없습니다. ⚙︎ 설정 → 📖 교독문에서 교회가 가진 교독문 파일(.txt)을 한 번 가져오세요.</div>'}</div>
    <div class="dlg-foot"><button class="btn" data-x>닫기</button></div>`);
  const qIn = body.querySelector('#rdQ'), res = body.querySelector('#rdRes'), linesSel = body.querySelector('#rdLines');
  try { linesSel.value = localStorage.getItem('wc-read-lines') || '2'; } catch { linesSel.value = '2'; }
  linesSel.onchange = () => { try { localStorage.setItem('wc-read-lines', linesSel.value); } catch {} };
  async function add(n) {
    const r = await api('GET', `/api/readings/${n}?lines=${+linesSel.value || 2}`);
    const it = await api('POST', '/api/items', { type: 'bible', title: `교독문 ${r.num} ${r.title}`, theme: defTheme('reading', defTheme('song')), slides: r.slides, after: afterId() });
    selId = it.id;
    toast(`교독문 ${r.num}번 '${r.title}'을(를) 넣었습니다`);
  }
  async function find(direct) {
    const q = qIn.value.trim(); if (!q) return;
    const list = await api('GET', '/api/readings-search?q=' + encodeURIComponent(q)).catch(() => []);
    if (direct && list.length === 1 && /^(?:교독문\s*)?\d{1,3}\s*번?$/.test(q)) { await add(list[0].num); qIn.value = ''; res.innerHTML = ''; qIn.focus(); return; }
    if (!list.length) { res.innerHTML = `<div class="muted small">${S.readingCount ? '찾지 못했습니다. 번호나 제목(예: 시편 23), 본문 한 줄로 찾아 보세요.' : '아직 가져온 교독문이 없습니다. ⚙︎ 설정 → 📖 교독문에서 파일을 가져오세요.'}</div>`; return; }
    res.innerHTML = list.map((m, i) => `<div class="lyrow hrow"><div class="grow"><b>${m.num}. ${esc(m.title)}</b><br><span class="muted small">${esc(m.first || '')}</span></div>
      <button class="btn sm primary" data-rd="${i}">넣기</button></div>`).join('');
    res.querySelectorAll('[data-rd]').forEach(b => (b.onclick = () => add(list[+b.dataset.rd].num)));
  }
  body.querySelector('#rdGo').onclick = () => find(false);
  qIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); find(true); } };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  setTimeout(() => qIn.focus(), 50);
}

// 📥 예배 순서 파일 가져오기: 먼저 살펴보고(겹침·인터넷 필요), 고른 대로 넣음
async function importService(file) {
  const send = async mode => {
    const fd = new FormData(); fd.append('mode', mode); fd.append('file', file);
    const r = await fetch('/api/services/import', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || '가져오지 못했습니다');
    return j;
  };
  const info = await send('check');
  const list = (title, a, note) => a.length ? `<p class="small"><b>${title}</b> — ${note}<br>${a.slice(0, 20).map(esc).join(' · ')}${a.length > 20 ? ' …' : ''}</p>` : '';
  const body = openDlg(`<div class="dlg-head"><h3>📥 예배 순서 가져오기</h3><button class="icon" data-x>✕</button></div>
    <p><b>${esc(info.date)} ${esc(info.name)}</b> · 자료 ${info.count}개</p>
    <p class="muted small">지금 있는 자료와 순서는 그대로 두고, 이 순서를 새로 더합니다.</p>
    ${info.conflicts.length ? list('이미 있는데 내용이 다른 것', info.conflicts, '어떻게 할지 고르세요')
      + `<p><label class="row"><input type="radio" name="imMode" value="add" checked> 따로 추가 (지금 것은 그대로)</label><label class="row"><input type="radio" name="imMode" value="overwrite"> 덮어쓰기 (이 자료를 쓰는 다른 순서에도 바뀝니다)</label></p>` : ''}
    ${list('인터넷이 있어야 나오는 것', info.online, '예배 전에 한 번 틀어 보세요')}
    ${list('파일에 빠져 있는 것', info.missing, '내보낸 컴퓨터에 없던 파일입니다')}
    <div class="dlg-foot"><button class="btn" data-x>취소</button><button class="btn primary" id="imGo">가져오기</button></div>`);
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  body.querySelector('#imGo').onclick = async () => {
    const btn = body.querySelector('#imGo'); btn.disabled = true;
    try {
      await send(body.querySelector('[name=imMode]:checked')?.value || 'add');
      closeDlg(); toast('📥 가져왔습니다 — 예배 순서 목록에서 고르세요');
    } catch (e) { btn.disabled = false; toast(e.message); }
  };
}

async function newService() {
  const T = await api('GET', '/api/templates');
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const body = openDlg(`
    <div class="dlg-head"><h3>새 예배 순서</h3><button class="icon" data-x>✕</button></div>
    <div class="form">
      <label>순서 템플릿</label><select id="nsT">${T.services.map(([k, n, tm]) => `<option value="${k}" data-time="${esc(tm || '')}" ${k === 'sunday' ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <label>예배 이름</label><input id="nsName" value="주일 예배">
      <label>날짜</label><input id="nsDate" type="date" value="${today}">
      <label>예배 시작</label><input id="nsTime" type="time" value="11:00" style="width:140px" title="타이머 '예배 시작까지'에 씁니다">
    </div>
    <p class="muted small">템플릿을 고르면 '예배 준비 → 예배의 부름 → 찬양 → 기도 → 말씀 → 봉헌 → 광고 → 축도' 같은 순서 제목 화면이 미리 들어갑니다.
    순서 제목을 고른 뒤 ＋ 찬양·＋ 성경을 누르면 그 다음 자리에 들어갑니다. 필요 없는 순서는 ✕로 빼세요.</p>
    <div class="dlg-foot"><button class="btn" data-x>취소</button><button class="btn primary" id="nsGo">만들기</button></div>`);
  body.querySelector('#nsT').onchange = e => { const o = e.target.selectedOptions[0]; body.querySelector('#nsName').value = e.target.value ? o.textContent : '새 예배'; if (o.dataset.time) body.querySelector('#nsTime').value = o.dataset.time; };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  body.querySelector('#nsGo').onclick = async () => {
    const s = await api('POST', '/api/services', { name: body.querySelector('#nsName').value, date: body.querySelector('#nsDate').value, time: body.querySelector('#nsTime').value, template: body.querySelector('#nsT').value });
    S.services.push(s); S.currentServiceId = s.id; selId = null; closeDlg(); toast('예배 순서를 만들었습니다');
  };
}

// ── 대화상자 ─────────────────────────────────────
const dlg = $('#dlg');
function openDlg(html) { $('#dlgBody').innerHTML = html; if (!dlg.open) dlg.showModal(); return $('#dlgBody'); }
function closeDlg() { dlg.close(); }
// 바깥(어두운 곳)을 누르면 닫힘 — 누르기 시작한 곳도 바깥일 때만. 글자를 끌어 고르다 창 밖에서 손을 떼면
// 브라우저가 바깥 클릭으로 알려 와 창이 닫히던 것 고침 (사용자 의견: 빠른 수정에서 끌어서 고치면 창이 닫힘)
let dlgDownOut = false;
dlg.addEventListener('pointerdown', e => { dlgDownOut = e.target === dlg; });
dlg.addEventListener('click', e => { if (e.target === dlg && dlgDownOut) closeDlg(); dlgDownOut = false; });

// 자료 편집기
// 인터넷에서 복사한 가사 정리: 코드(G D/F# Em…)·[후렴]·작사/작곡·주소 줄 지우기
// 가사 사이 [후렴]·Verse 1 같은 표시 → 곡 구성 이름 (표시가 아니면 null, 이름 없는 표시면 '')
function sectionName(line) {
  const l = line.replace(/^[\[(<]\s*|\s*[\])>:.]\s*$/g, '').trim();
  if (!/^(verse|chorus|bridge|intro|outro|pre-?chorus|tag|ending|후렴|간주|브릿지|브리지|전주|후주|엔딩|코러스|\d+\s*절)(\s*\d+)?\s*(x\s*\d+|×\s*\d+)?$/i.test(l) && !/^(\[.*\]|\(.*\)|<.*>)$/.test(line)) return null;
  const n = (l.match(/\d+/) || [''])[0];
  if (/^\d+\s*절/.test(l)) return n + '절';
  if (/verse/i.test(l)) return (n || '1') + '절';
  if (/pre-?chorus/i.test(l)) return '프리코러스';
  if (/chorus|후렴|코러스/i.test(l)) return '후렴';
  if (/bridge|브릿지|브리지/i.test(l)) return '브리지';
  if (/ending|outro|tag|엔딩|후주/i.test(l)) return '엔딩';
  if (/intro|전주|간주/i.test(l)) return '';
  return '';
}
function cleanLyrics(t) {
  const chord = /^[\s|]*(([A-G][#b♯♭]?(m|maj|min|sus|dim|aug|add|M)?\d*(\/[A-G][#b♯♭]?)?)[\s|\-–~]*)+$/;
  const out = [];
  for (let line of t.replace(/\r/g, '').replace(/\u00a0/g, ' ').split('\n')) {
    line = line.trim();
    if (line && chord.test(line)) continue;
    const mk = sectionName(line);
    if (mk !== null) { out.push(''); if (mk) out.push('#' + mk); continue; }   // [후렴]·Verse 2 → 곡 구성 이름 '#후렴' '#2절'
    if (/https?:\/\/|www\.|^(작사|작곡|편곡|노래|가수|출처|앨범|copyright)|ⓒ|©|^가사\s*$|^\d+\s*$|더보기|접기/i.test(line)) continue;
    out.push(line.replace(/\s{2,}/g, ' '));
  }
  // 바로 이어지는 같은 줄 반복은 그대로 두되, 빈 줄은 하나로
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const HTML_SAMPLES = {
  count: `<!doctype html><meta charset="utf-8">
<style>
  html,body{margin:0;height:100%;background:radial-gradient(ellipse at 50% 120%,#1c2a5a,#060a18);color:#fff;
    font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;display:grid;place-items:center;text-align:center}
  h1{font-size:7vh;margin:0 0 2vh}#t{font-size:24vh;font-weight:900;letter-spacing:.04em}p{font-size:4.5vh;opacity:.8;margin:2vh 0 0}
</style>
<div><h1>예배가 곧 시작됩니다</h1><div id="t">05:00</div><p>기도로 예배를 준비해 주십시오</p></div>
<script>
  let s = 5 * 60;   // ← 남은 시간(초)
  const t = document.getElementById('t');
  setInterval(() => { s = Math.max(0, s - 1); t.textContent = String(s / 60 | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }, 1000);
</script>`,
  verse: `<!doctype html><meta charset="utf-8">
<style>
  html,body{margin:0;height:100%;background:linear-gradient(135deg,#f7f1e3,#e9dcc0);color:#3b2f1e;
    font-family:'AppleMyungjo','Batang',serif;display:grid;place-items:center;text-align:center}
  .card{padding:6vh 8vw;border:.4vh solid #b08a4a;border-radius:3vh;max-width:75vw;background:rgba(255,255,255,.55)}
  small{font-size:3.5vh;letter-spacing:.3em;color:#8a6a33}h1{font-size:7vh;line-height:1.5;margin:3vh 0}p{font-size:4vh;margin:0;color:#8a6a33}
</style>
<div class="card"><small>오늘의 말씀</small><h1>여기에 말씀을 넣으세요</h1><p>본문 장:절</p></div>`,
};

function openItemEditor(id, focusIndex, preset) {
  const src = id ? item(id) : null;
  if (src?.type === 'video') return openVideoItem(id);
  if (src?.type === 'audio') return openAudioItem(id);
  const it = src ? JSON.parse(JSON.stringify(src)) : (preset ? JSON.parse(JSON.stringify(preset)) : { type: 'song', title: '새 찬양', slides: [], theme: defTheme('song') });
  const bcVal = it.noBroadcast ? 'none' : it.bcFull ? 'full' : 'caption';
  const body = openDlg(`
    <div class="dlg-head"><h3>${src ? '자료 편집' : '새 자료'}</h3><button class="icon" data-x>✕</button></div>
    <div class="form">
      <label>제목</label><input id="eTitle" value="${esc(it.title)}">
      <label>종류</label><div class="row" style="margin:0"><select id="eType" style="width:auto">${Object.entries(TYPE).filter(([k]) => k !== 'video' && k !== 'audio').map(([k, v]) => `<option value="${k}" ${k === it.type ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <span class="muted small" id="eKeepNote"></span></div>
      <label>모양 (테마)</label><div class="row" style="margin:0"><select id="eTheme" style="flex:1">${themeOpts(it.theme || '')}</select>
        <button class="btn sm" id="eThemeShow" type="button">🖼 그림으로 고르기</button></div>
      <div id="eThemePick" class="cards theme-pick" hidden></div>
      <label>유튜브 방송(OBS)</label><select id="eBc">
        <option value="caption" ${bcVal === 'caption' ? 'selected' : ''}>자동 — 글자는 자막 바로, 그림은 화면 그대로</option>
        <option value="full" ${bcVal === 'full' ? 'selected' : ''}>예배당 화면 그대로 보내기 (배경·글꼴까지)</option>
        <option value="none" ${bcVal === 'none' ? 'selected' : ''}>보내지 않기 — 예배당 화면에만 (기도 제목 등)</option></select>
      <label class="bible-only">말씀 배경</label><select id="eScroll" class="bible-only">
        <option value="on" ${it.scroll === 'on' ? 'selected' : ''}>📜 두루마리</option>
        <option value="off" ${it.scroll === 'off' ? 'selected' : ''}>기존 모양 (모양(테마) 배경)</option>
        <option value="" ${!it.scroll ? 'selected' : ''}>🎨 자막 스타일 설정 따르기 (지금: ${bibleScrollDefault() ? '두루마리' : '기존 모양'})</option></select>
      <label class="song-only">가사 찾기</label><div class="song-only"><div class="row" style="margin:0">
        <input id="eLyQ" style="flex:1;min-width:160px" placeholder="곡 제목 (가수를 함께 쓰면 더 잘 찾습니다)"><button class="btn sm" id="eLyGo">🔎 가사 찾아 넣기</button></div>
      <div id="eLyRes" class="lyres"></div>
      <div class="row wrap" style="margin:4px 0 0"><span class="muted small">못 찾으면</span><button class="btn sm" id="eFindB" title="벅스 검색 화면을 브라우저로 엽니다">벅스</button><button class="btn sm" id="eFindM" title="멜론 검색 화면을 브라우저로 엽니다">멜론</button><button class="btn sm" id="eFindG">구글</button><button class="btn sm" id="eFindN">네이버</button>
        <button class="btn sm" id="eClip" title="인터넷에서 복사한 가사를 붙여넣고, 코드·[후렴] 표시·작사/작곡 줄을 지웁니다">📋 복사한 가사 붙여넣고 정리</button></div></div>
      <label class="no-html">가사·글 붙여넣기</label>
      <div class="no-html"><textarea id="ePaste" rows="5" placeholder="가사를 붙여넣으세요. 빈 줄이나 // 에서는 반드시 나뉩니다.&#10;묶음 첫 줄에 #1절 · #후렴 · #브리지 처럼 쓰면 곡 구성 이름이 붙습니다."></textarea>
        <div class="row" style="margin-top:6px"><select id="eLines" style="width:auto">${[1, 2, 3, 4, 5, 6].map(n => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <span class="muted">줄씩</span><button class="btn sm" id="eSplit">나누어 슬라이드 만들기 (덮어쓰기)</button><button class="btn sm" id="eAppend">뒤에 추가</button></div></div>
      <label>모든 슬라이드 배경</label><div class="row"><button class="btn sm" id="eBgAll">배경 선택</button><button class="btn sm" id="eBgNone">배경 없애기</button></div>
      <label class="no-html">곡 구성 (부를 순서)</label><div class="no-html">
        <input id="eArr" placeholder="예: 1절 후렴 2절 후렴 브리지 후렴 — 비우면 슬라이드 순서대로" value="${esc((it.arr || []).join(' '))}">
        <div class="row wrap" id="eArrChips" style="margin:6px 0 0"></div>
        <p class="muted small" style="margin:4px 0 0">슬라이드마다 '이름'(1절·후렴…)을 붙이면, 그 슬라이드부터 다음 이름 전까지가 한 묶음입니다. 후렴을 여러 번 불러도 복사할 필요가 없습니다.</p></div>
      <label class="no-html">전체 글로 고치기</label><div class="no-html"><button class="btn sm" id="eReflow">📝 모든 슬라이드를 한 글로 보고 고치기</button></div>
    </div>
    <datalist id="labelList"><option>1절</option><option>2절</option><option>3절</option><option>4절</option><option>후렴</option><option>프리코러스</option><option>브리지</option><option>엔딩</option></datalist>
    <div class="row wrap sel-bar" id="eSelBar"></div>
    <div id="eSlides"></div>
    <div class="row"><button class="btn sm" id="eAdd">＋ 빈 슬라이드</button></div>
    <div class="dlg-foot">${src ? '<button class="btn danger" id="eDel">삭제</button><div class="grow"></div>' : ''}<button class="btn" data-x>취소</button><button class="btn primary" id="eSave">저장</button></div>`);

  const list = body.querySelector('#eSlides');
  // ☑ 여러 장 골라 남기기·지우기 (사용자 의견: PPT를 불러온 뒤 몇 장만 남기고 지우기) — 저장을 눌러야 바뀜, 저장 뒤에도 ↶ 되돌리기
  let picked = null;   // 고르는 중이면 Set(슬라이드)
  const selBar = body.querySelector('#eSelBar');
  function drawSelBar() {
    if (!picked) {
      selBar.innerHTML = it.slides.length > 1 ? `<button class="btn sm" data-sel="on" title="슬라이드를 여러 장 골라서, 고른 것만 남기거나 고른 것을 한 번에 지웁니다 (PPT·악보·사진)">☑ 여러 장 골라 남기기·지우기</button>` : '';
    } else {
      selBar.innerHTML = `<b class="small">${picked.size}장 고름</b>
        <button class="btn sm" data-sel="all">모두 고르기</button><button class="btn sm" data-sel="none">모두 풀기</button>
        <button class="btn sm primary" data-sel="keep" ${picked.size ? '' : 'disabled'}>고른 것만 남기기</button>
        <button class="btn sm danger" data-sel="rm" ${picked.size ? '' : 'disabled'}>고른 것 지우기</button>
        <button class="btn sm" data-sel="off">그만</button>
        <span class="muted small">그림을 눌러 고릅니다</span>`;
    }
    selBar.querySelectorAll('[data-sel]').forEach(b => (b.onclick = () => {
      const k = b.dataset.sel;
      if (k === 'on') picked = new Set();
      if (k === 'off') picked = null;
      if (k === 'all') it.slides.forEach(x => picked.add(x));
      if (k === 'none') picked.clear();
      if (k === 'keep' || k === 'rm') {
        const left = it.slides.filter(x => (k === 'keep') === picked.has(x));
        if (!left.length) return toast('한 장은 남겨야 합니다');
        const n = it.slides.length - left.length;
        it.slides = left; picked = null;
        toast(`${n}장을 뺐습니다 — [저장]을 누르면 바뀝니다`);
      }
      draw();
    }));
  }
  function draw() {
    list.innerHTML = '';
    drawSelBar();
    it.slides.forEach((s, i) => {
      const row = document.createElement('div');
      row.className = 'slide-edit' + (picked ? ' picking' + (picked.has(s) ? ' picked' : '') : '');
      const elEdit = (s.elements || []).map((e, j) => e.type === 'text'
        ? `<div class="el-edit"><span class="muted small">글자 ${j + 1}</span><textarea data-el="${j}" rows="${Math.min(6, (e.text.match(/\n/g) || []).length + 1)}">${esc(e.text)}</textarea></div>`
        : e.type === 'image' ? `<div class="el-edit"><span class="muted small">그림</span><div class="row"><button class="btn sm" data-img="${j}">그림 바꾸기</button><button class="btn sm" data-imgdel="${j}">그림 삭제</button></div></div>`
        : e.type === 'table' ? `<div class="el-edit"><span class="muted small">표</span><textarea data-tbl="${j}" rows="3" title="칸은 | 로, 줄은 줄바꿈으로">${esc(e.rows.map(r => r.join(' | ')).join('\n'))}</textarea></div>` : '').join('');
      const isHtml = !s.htmlFile && (it.type === 'html' || s.html != null);
      row.innerHTML = `<div class="wc-screen" style="border-radius:6px"></div>
        <div>${isHtml ? `<textarea data-html class="mono" rows="7" placeholder="&lt;h1&gt;안녕하세요&lt;/h1&gt; 처럼 HTML 코드를 넣으세요">${esc(s.html || '')}</textarea>
          <div class="row wrap" style="margin-top:6px"><label class="btn sm">HTML 파일 열기<input type="file" data-hfile accept=".html,.htm,text/html" hidden></label>
          <button class="btn sm" data-hsample="count">예시: 예배 시작 카운트다운</button><button class="btn sm" data-hsample="verse">예시: 오늘의 말씀 카드</button></div>`
        : s.elements?.length ? elEdit : `${s.htmlFile ? `<div class="muted small" style="margin-bottom:4px">HTML 파일 ${(+s.page || 0) + 1}번째 장 · 아래 글은 프롬프터(설교자 화면)에만 보입니다</div>` : ''}<textarea data-text rows="4">${esc(s.text)}</textarea>`}
          ${it.type === 'bible' ? `<input data-ref placeholder="구절 표시 (예: 요한복음 3:16)" value="${esc(s.ref || '')}" style="margin-top:6px">` : ''}
          ${isHtml || s.htmlFile || s.elements?.length ? '' : `<div class="row" style="margin:6px 0 0"><input data-label list="labelList" placeholder="이름 (1절·후렴…)" value="${esc(s.label || '')}" style="width:150px;padding:4px 8px;font-size:12px">
            <label class="small sl-color" title="이 슬라이드만 글자 색을 바꿉니다 (예배당 화면). [기본]을 누르면 모양(테마) 색으로">🎨 글자 색 <input type="color" data-color value="${esc(/^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '#ffffff')}"></label>
            <button type="button" class="btn sm" data-colordel title="이 슬라이드의 글자 색을 모양(테마) 색으로 되돌림"${s.color ? '' : ' hidden'}>기본</button>
            <span class="row wrap sl-fmts" data-fmt style="margin:0;gap:8px">${slFmtHTML(s)}</span>
            ${/\.(mp4|mov|m4v|webm)$/i.test(s.bg || '') ? `<label class="small" style="display:flex;gap:4px;align-items:center;color:var(--text)"><input type="checkbox" data-sound ${s.sound ? 'checked' : ''}> 🔊 소리 켜고 한 번 재생 (예배당 화면)</label>` : ''}</div>`}
          ${isHtml || s.htmlFile ? '' : `<div class="media-row small">
            <span title="슬라이드 뒤에 깔리는 배경">🖼 배경</span> <span class="mname">${s.bg ? esc(mediaName(s.bg)) : '<span class="muted">없음</span>'}</span>
            <button class="btn sm" data-m="bg">${s.bg ? '바꾸기' : '고르기'}</button>${s.bg ? '<button class="btn sm" data-m="bgdel">빼기</button>' : ''}
            <span class="sep">·</span>
            <span title="배경 위에 따로 얹는 그림 (포스터·사진). 빼도 배경은 그대로">🏞 추가 그림</span> <span class="mname">${s.img ? esc(mediaName(s.img)) : '<span class="muted">없음</span>'}</span>
            <button class="btn sm" data-m="img">${s.img ? '바꾸기' : '넣기'}</button>${s.img ? '<button class="btn sm" data-m="imgdel">빼기</button>' : ''}</div>`}</div>
        <div class="tools">
          <button class="icon" data-a="up" title="위로">↑</button><button class="icon" data-a="down" title="아래로">↓</button>
          ${s.elements?.length || s.htmlFile ? '' : '<button class="icon" data-a="split" title="커서 위치에서 나누기">✂</button>'}
          <button class="icon" data-a="merge" title="다음 슬라이드와 합치기">⇣</button>
          <button class="icon" data-a="blank" title="이 뒤에 빈 슬라이드">＋</button>
          <button class="icon" data-a="bg" title="배경">🖼</button>
          <button class="icon" data-a="rm" title="삭제">🗑</button></div>`;
      const pv = row.querySelector('.wc-screen');
      const repaint = () => { pv._wcHTML = null; WC.thumb(pv, s, S.style, it); };
      repaint();
      if (picked) {
        const pk = document.createElement('label'); pk.className = 'sl-pick';
        pk.innerHTML = `<input type="checkbox" data-pick ${picked.has(s) ? 'checked' : ''}> ${i + 1}`;
        row.prepend(pk);
        const flip = on => { on ? picked.add(s) : picked.delete(s); row.classList.toggle('picked', on); pk.querySelector('input').checked = on; drawSelBar(); };
        pk.querySelector('input').onchange = e => flip(e.target.checked);
        pv.style.cursor = 'pointer'; pv.onclick = () => flip(!picked.has(s));
      }
      row.querySelector('[data-text]')?.addEventListener('input', e => { s.text = e.target.value; repaint(); });
      let ht; row.querySelector('[data-html]')?.addEventListener('input', e => { s.html = e.target.value; clearTimeout(ht); ht = setTimeout(repaint, 400); });
      row.querySelector('[data-hfile]')?.addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; s.html = await f.text(); if (!it.title || it.title === '새 HTML') it.title = f.name.replace(/\.html?$/i, ''); draw(); });
      row.querySelectorAll('[data-hsample]').forEach(b => (b.onclick = () => { s.html = HTML_SAMPLES[b.dataset.hsample]; draw(); }));
      row.querySelector('[data-ref]')?.addEventListener('input', e => { s.ref = e.target.value; repaint(); });
      row.querySelector('[data-label]')?.addEventListener('input', e => { const v = e.target.value.trim().slice(0, 20); if (v) s.label = v; else delete s.label; drawChips(); });
      row.querySelector('[data-sound]')?.addEventListener('change', e => { if (e.target.checked) s.sound = true; else delete s.sound; });
      // 슬라이드마다 글자 색: 고르면 이 슬라이드만, [기본]으로 모양 색으로 되돌림
      row.querySelector('[data-color]')?.addEventListener('input', e => { s.color = e.target.value; row.querySelector('[data-colordel]').hidden = false; repaint(); });
      row.querySelector('[data-colordel]')?.addEventListener('click', () => { delete s.color; draw(); });
      row.querySelector('[data-fmt]')?.addEventListener('input', () => { slFmtRead(row.querySelector('[data-fmt]'), s); repaint(); });
      row.querySelector('[data-fmt]')?.addEventListener('change', () => { slFmtRead(row.querySelector('[data-fmt]'), s); repaint(); });
      row.querySelectorAll('[data-el]').forEach(t => t.addEventListener('input', e => {
        s.elements[+t.dataset.el].text = e.target.value;
        s.text = s.elements.filter(x => x.type === 'text').map(x => x.text).join('\n');
        repaint();
      }));
      row.querySelectorAll('[data-tbl]').forEach(t => t.addEventListener('input', e => {
        s.elements[+t.dataset.tbl].rows = e.target.value.split('\n').map(l => l.split('|').map(c => c.trim())); repaint();
      }));
      row.querySelectorAll('[data-img]').forEach(b => b.onclick = () => pickMedia(url => { s.elements[+b.dataset.img].src = url; repaint(); }, () => openItemEditorResume()));
      row.querySelectorAll('[data-imgdel]').forEach(b => b.onclick = () => { s.elements.splice(+b.dataset.imgdel, 1); draw(); });
      // 배경과 추가 그림은 따로: 추가 그림을 빼도 배경은 그대로
      row.querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
        const m = b.dataset.m;
        if (m === 'bg') return pickMedia(url => { s.bg = url; delete s.bgOnly; }, openItemEditorResume);
        if (m === 'img') return pickMedia(url => { s.img = url; }, openItemEditorResume);
        if (m === 'bgdel') { delete s.bg; delete s.bgOnly; }
        if (m === 'imgdel') delete s.img;
        draw();
      });
      row.querySelector('.tools').onclick = e => {
        const a = e.target.dataset.a; if (!a) return;
        const sl = it.slides;
        if (a === 'up' && i > 0) [sl[i - 1], sl[i]] = [sl[i], sl[i - 1]];
        if (a === 'down' && i < sl.length - 1) [sl[i + 1], sl[i]] = [sl[i], sl[i + 1]];
        if (a === 'rm') sl.splice(i, 1);
        if (a === 'blank') sl.splice(i + 1, 0, blankSlide({ type: it.type, slides: sl }, i + 1));
        if (a === 'split') {
          const ta = row.querySelector('[data-text]'); const p = ta.selectionStart;
          const before = s.text.slice(0, p).replace(/\n+$/, ''), after = s.text.slice(p).replace(/^\n+/, '');
          if (!before || !after) return toast('나눌 위치에 커서를 두세요');
          s.text = before; sl.splice(i + 1, 0, { ...s, id: undefined, text: after });
        }
        if (a === 'merge' && i < sl.length - 1) {
          const n = sl[i + 1];
          if (s.elements?.length || n.elements?.length) s.elements = [...(s.elements || []), ...(n.elements || [])];
          s.text = [s.text, n.text].filter(Boolean).join('\n'); sl.splice(i + 1, 1);
        }
        if (a === 'bg') return pickMedia(url => { s.bg = url; delete s.bgOnly; }, openItemEditorResume);
        draw();
      };
      list.appendChild(row);
    });
    if (focusIndex != null) { list.children[focusIndex]?.scrollIntoView({ block: 'center' }); focusIndex = null; }
    if (body.querySelector('#eArrChips')) drawChips();
  }
  // 미디어 고르기 뒤 다시 이 편집기로 돌아오기
  function openItemEditorResume() { dlg.showModal(); $('#dlgBody').replaceChildren(...saved); draw(); }
  let saved;
  const pickMedia = (onPick, back) => { saved = [...$('#dlgBody').childNodes]; openMediaPicker(url => { onPick(url); back(); }, back); };

  body.querySelector('#eTitle').oninput = e => (it.title = e.target.value);
  // 곡 구성: 입력칸 + 이름 단추(누르면 뒤에 붙음)
  const arrIn = body.querySelector('#eArr');
  const readArr = () => (it.arr = arrIn.value.split(/[\s,·→>]+/).map(x => x.trim()).filter(Boolean));
  function drawChips() {
    const names = [...new Set(it.slides.map(x => x.label).filter(Boolean))];
    body.querySelector('#eArrChips').innerHTML = names.length
      ? names.map(n => `<button class="btn sm" data-chip="${esc(n)}" style="border-color:${groupColor(n)};color:${groupColor(n)}">＋ ${esc(n)}</button>`).join('') + '<button class="btn sm" data-chip="">지우기</button>'
      : '<span class="muted small">아래 슬라이드에 이름을 붙이면 여기 단추가 생깁니다.</span>';
    body.querySelectorAll('[data-chip]').forEach(b => (b.onclick = () => {
      arrIn.value = b.dataset.chip ? (arrIn.value.trim() + ' ' + b.dataset.chip).trim() : ''; readArr();
    }));
  }
  arrIn.oninput = readArr;
  // 전체 글로 고치기 (Reflow): 슬라이드 사이 = 빈 줄, 이름은 #후렴 처럼
  body.querySelector('#eReflow').onclick = () => {
    if (it.slides.some(x => x.elements?.length || x.html || x.htmlFile)) return toast('PPT·HTML 슬라이드가 있는 자료는 슬라이드마다 고쳐 주세요');
    const old = it.slides;
    const text = old.map(x => (x.label ? '#' + x.label + '\n' : '') + (x.text || '')).join('\n\n');
    const box = document.createElement('div');
    box.innerHTML = `<textarea rows="16" style="font-size:15px;line-height:1.6">${esc(text)}</textarea>
      <div class="row" style="margin-top:6px"><button class="btn primary sm" data-ok>슬라이드로 다시 나누기</button><button class="btn sm" data-cancel>그만두기</button>
      <span class="muted small">빈 줄 또는 // = 슬라이드 나눔 · #후렴 = 이름</span></div>`;
    list.replaceChildren(box);
    box.querySelector('[data-cancel]').onclick = draw;
    box.querySelector('[data-ok]').onclick = () => {
      const blocks = box.querySelector('textarea').value.replace(/\r/g, '')
        .replace(/([a-z]{2,}:)?[\/／]{2,}/gi, (m, url) => url ? m : '\n\n')   // 나눔 표시 '//' (lib/store.js 의 breakMarks 와 같은 규칙)
        .split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
      it.slides = blocks.map((b, i) => {
        let lines = b.split('\n'), label;
        if (/^#\s*\S/.test(lines[0])) { label = lines[0].replace(/^#\s*/, '').slice(0, 20); lines = lines.slice(1); }
        const keep = { ...(old[i] || {}) }; delete keep.id; delete keep.label;   // 배경 등은 같은 자리 슬라이드 것을 유지
        return { ...keep, id: old[i]?.id, text: lines.join('\n'), ...(label ? { label } : {}) };
      });
      picked = null; draw(); drawChips(); toast(`슬라이드 ${it.slides.length}장으로 나눴습니다`);
    };
  };
  const typeUI = () => {
    body.querySelectorAll('.song-only').forEach(x => x.classList.toggle('hidden', it.type !== 'song'));
    body.querySelectorAll('.bible-only').forEach(x => x.classList.toggle('hidden', it.type !== 'bible'));
    body.querySelectorAll('.no-html').forEach(x => x.classList.toggle('hidden', it.type === 'html'));
    body.querySelector('#eKeepNote').textContent = KEEP.has(it.type) ? '찬양 자료실에 남습니다' : it.kept ? '자료실에 보관된 자료입니다' : '예배 순서에서 빼면 지워집니다';
  };
  drawChips();
  body.querySelector('#eType').onchange = e => {
    it.type = e.target.value;
    if (it.type === 'html') it.slides.forEach(x => { if (x.html == null) x.html = ''; });
    typeUI(); draw();
  };
  // 🖼 그림으로 고르기: 모양마다 이 자료의 첫 글로 작은 화면을 그려 보여 주고, 누르면 그 모양으로
  const themePick = body.querySelector('#eThemePick'), themeShow = body.querySelector('#eThemeShow');
  const markPick = () => themePick.querySelectorAll('[data-pt]').forEach(c => c.classList.toggle('on', c.dataset.pt === (it.theme || '')));
  const drawPick = () => {
    const s = it.slides.find(x => !x.hidden && (x.text || '').trim());
    const sample = s ? { text: s.text, ref: s.ref } : { text: '주님과 함께 걷는 길\n오늘도 감사합니다' };
    themePick.innerHTML = [...body.querySelector('#eTheme').options].map(o => `<div class="c" data-pt="${esc(o.value)}" title="${esc(o.textContent)}"><div class="wc-screen"></div><div class="n">${esc(o.textContent)}</div></div>`).join('');
    themePick.querySelectorAll('[data-pt]').forEach(c => {
      WC.thumb(c.querySelector('.wc-screen'), sample, S.style, { type: it.type, title: it.title, theme: c.dataset.pt });
      c.onclick = () => { body.querySelector('#eTheme').value = c.dataset.pt; it.theme = c.dataset.pt; markPick(); draw(); };
    });
    markPick();
  };
  themeShow.onclick = () => {
    themePick.hidden = !themePick.hidden;
    themeShow.textContent = themePick.hidden ? '🖼 그림으로 고르기' : '▲ 그림 접기';
    if (!themePick.hidden) { drawPick(); themePick.scrollIntoView({ block: 'nearest' }); }
  };
  body.querySelector('#eTheme').onchange = e => { it.theme = e.target.value; markPick(); draw(); };
  body.querySelector('#eBc').onchange = e => { it.noBroadcast = e.target.value === 'none'; it.bcFull = e.target.value === 'full'; };
  body.querySelector('#eScroll').onchange = e => { it.scroll = e.target.value; };
  // 브라우저로 직접 찾기: 사람이 여는 검색 화면은 막히지 않음 → 가사를 복사해 📋 버튼으로 넣음
  const findUrl = (site, title) => {
    const t = encodeURIComponent(title), q = encodeURIComponent(title + ' 가사');
    return { b: `https://music.bugs.co.kr/search/track?q=${t}`, m: `https://www.melon.com/search/song/index.htm?q=${t}`,
      n: `https://search.naver.com/search.naver?query=${q}`, g: `https://www.google.com/search?q=${q}` }[site];
  };
  const find = site => {
    const title = (body.querySelector('#eLyQ').value || body.querySelector('#eTitle').value || '').trim();
    window.open(findUrl(site, title), '_blank');
    toast('가사를 찾아 복사(⌘C / Ctrl+C)한 뒤 📋 버튼을 누르세요');
  };
  // 프로그램 안에서 바로 가사 받기
  const lyQ = body.querySelector('#eLyQ'), lyRes = body.querySelector('#eLyRes');
  const lyOpen = () => lyRes.querySelectorAll('[data-open]').forEach(b => (b.onclick = () => find(b.dataset.open)));
  const lyFind = async () => {
    const q = lyQ.value.trim();
    if (!q) return toast('곡 제목을 넣으세요');
    lyQ.value = q;
    lyRes.innerHTML = '<div class="muted small">인터넷에서 찾는 중…</div>';
    try {
      const r = await fetch('/api/lyrics?q=' + encodeURIComponent(q));
      const list = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(list.error || '오류가 발생했습니다');
      // 벅스가 자동 검색을 막으면 [벅스에서 찾기] 단추를 바로 보여 줌
      const blocked = r.headers.get('X-WC-Bugs') === 'blocked'
        ? '<div class="small" style="margin:2px 0 4px">벅스가 지금 자동 검색을 막았습니다. 벅스에서 직접 찾아 가사를 복사한 뒤 📋 버튼을 누르세요. <button type="button" class="btn sm" data-open="b">벅스에서 찾기</button></div>' : '';
      if (!list.length) { lyRes.innerHTML = blocked + '<div class="muted small">가사를 찾지 못했습니다. 제목을 줄이거나 가수 이름을 넣어 보세요. 아래 벅스·멜론·구글·네이버로 찾아도 됩니다.</div>'; lyOpen(); return; }
      lyRes.innerHTML = blocked + '<div class="muted small">고르면 아래 가사 칸에 들어갑니다</div>' + list.map((x, i) => {
        const pre = x.text.split('\n').filter(Boolean).slice(0, 2).join(' / ');
        return `<button type="button" class="lyrow" data-ly="${i}"><b>${esc(x.title)}</b> <span class="muted">${esc(x.artist)} · ${esc(x.src)}</span><br><span class="muted small">${esc(pre)}</span></button>`;
      }).join('');
      lyRes.querySelectorAll('[data-ly]').forEach(b => b.onclick = () => {
        const x = list[+b.dataset.ly];
        body.querySelector('#ePaste').value = cleanLyrics(x.text);
        // 제목이 비었거나 '새 찬양'이면 찾은 곡 제목으로 (화면 칸과 저장할 값 둘 다)
        const tt = body.querySelector('#eTitle'); if (!tt.value.trim() || tt.value.trim() === '새 찬양') { tt.value = (x.title || q).trim(); it.title = tt.value; }
        lyRes.querySelectorAll('.lyrow').forEach(y => y.classList.toggle('on', y === b));
        toast('가사를 넣었습니다. 확인 후 [나누어 슬라이드 만들기]를 누르세요');
      });
      lyOpen();
    } catch (e) { lyRes.innerHTML = `<div class="err small">${esc(e.message)}</div>`; }
  };
  const t0 = body.querySelector('#eTitle').value.trim();
  lyQ.value = t0 === '새 찬양' ? '' : t0;
  body.querySelector('#eTitle').addEventListener('change', e => { if (!lyQ.value.trim()) lyQ.value = e.target.value.trim(); });
  body.querySelector('#eLyGo').onclick = lyFind;
  lyQ.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); lyFind(); } };
  body.querySelector('#eFindB').onclick = () => find('b');
  body.querySelector('#eFindM').onclick = () => find('m');
  body.querySelector('#eFindG').onclick = () => find('g');
  body.querySelector('#eFindN').onclick = () => find('n');
  body.querySelector('#eClip').onclick = async () => {
    const ta = body.querySelector('#ePaste');
    try { const t = await navigator.clipboard.readText(); if (t.trim()) ta.value = t; } catch {}
    if (!ta.value.trim()) return toast('복사한 가사가 없습니다. 가사 칸에 직접 붙여넣은 뒤 다시 누르세요');
    ta.value = cleanLyrics(ta.value);
    toast('정리했습니다. 확인 후 [나누어 슬라이드 만들기]를 누르세요');
  };
  typeUI();
  const doSplit = async append => {
    const slides = await api('POST', '/api/split', { text: body.querySelector('#ePaste').value, lines: body.querySelector('#eLines').value });
    const bg = it.slides[0]?.bg; if (bg) slides.forEach(s => (s.bg = bg));
    it.slides = append ? [...it.slides, ...slides] : slides;
    body.querySelector('#ePaste').value = ''; draw();
    zawgyiCheck(slides.map(s => s.text).join('\n'));
  };
  body.querySelector('#eSplit').onclick = () => doSplit(false);
  body.querySelector('#eAppend').onclick = () => doSplit(true);
  body.querySelector('#eAdd').onclick = () => { it.slides.push(blankSlide(it, it.slides.length)); draw(); };
  body.querySelector('#eBgAll').onclick = () => pickMedia(url => it.slides.forEach(s => (s.bg = url)), openItemEditorResume);
  body.querySelector('#eBgNone').onclick = () => { it.slides.forEach(s => { delete s.bg; delete s.bgOnly; }); draw(); };
  body.querySelector('#eDel')?.addEventListener('click', async () => {
    if (!confirm('이 자료를 삭제할까요?')) return;
    await api('DELETE', '/api/items/' + id); selId = null; closeDlg();
  });
  body.querySelector('#eSave').onclick = async () => {
    it.title = body.querySelector('#eTitle').value.trim() || it.title;   // 저장할 때 제목 칸을 다시 읽음 (칸만 바뀌고 값이 안 바뀐 경우까지)
    // 가사를 찾아 넣고 [나누어 슬라이드 만들기]를 안 누른 채 저장하면 빈 곡이 되던 문제 →
    //   슬라이드가 비어 있으면 가사 칸의 글을 저절로 나눠 넣고, 이미 슬라이드가 있으면 뒤에 붙일지 물음
    const pasted = it.type !== 'html' && body.querySelector('#ePaste')?.value.trim();
    const blank = x => !String(x.text || '').trim() && !x.bg && !x.img && !x.html && !x.htmlFile && !(x.elements || []).length;
    if (pasted) {
      if (it.slides.every(blank)) await doSplit(false);
      else if (confirm('가사·글 칸에 아직 슬라이드로 만들지 않은 글이 있습니다.\n슬라이드로 만들어 뒤에 붙일까요?\n(취소하면 이 글은 빼고 저장합니다)')) await doSplit(true);
    }
    if (it.slides.every(blank) && it.type !== 'html' && !confirm('슬라이드에 내용이 없습니다. 그래도 저장할까요?\n(가사를 찾았으면 [나누어 슬라이드 만들기]를 누르세요)')) return;
    if (!src && KEEP.has(it.type) && !askDup(it.title)) return;   // 자료실에 똑같은 찬양이 있으면 먼저 알림
    const libOnly = !!it._lib; delete it._lib;   // ＋ 새 곡: 찬양 자료실에만 (예배 순서에는 안 넣음)
    const saved = src ? await api('PUT', '/api/items/' + id, it) : await api('POST', '/api/items', libOnly ? it : { ...it, place: true, after: afterId() });
    selId = saved.id; closeDlg(); toast(libOnly ? '찬양 자료실에 넣었습니다' : '저장했습니다');
    zawgyiCheck(it.slides.map(s => s.text || '').join('\n'));
  };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  draw();
}

// 문구·성찬 템플릿
async function openPhrases() {
  const T = await api('GET', '/api/templates');
  const mine = [...(S.phrases || [])];
  const cats = [...T.phrases, ['내 문구', 'title', mine]];
  const body = openDlg(`
    <div class="dlg-head"><h3>문구·성찬 넣기</h3><button class="icon" data-x>✕</button></div>
    <div class="row"><span class="muted" style="white-space:nowrap">모양</span><select id="phTheme" style="width:auto"><option value="*">분류에 맞게 자동</option>
      ${themeOpts('*')}</select>
      <span class="muted small">누르면 예배 순서에서 고른 자료 다음에 들어갑니다.</span></div>
    <div class="cat">성찬</div>
    <div class="cards"><div class="c" data-comm><div class="wc-screen"></div><div class="n">성찬 예식 (제정의 말씀·떡·잔·기도)</div></div></div>
    ${cats.map(([cat, , list], ci) => `<div class="cat">${esc(cat)}</div><div class="cards">${list.map((t, i) => `<div class="c" data-c="${ci}" data-i="${i}"><div class="wc-screen"></div>
      <div class="row" style="margin:0"><div class="n grow">${esc(t)}</div>${cat === '내 문구' ? `<button class="icon" data-del="${i}" title="내 문구에서 지우기">🗑</button>` : ''}</div></div>`).join('') || '<p class="muted small">아래 \'직접 쓰기\'에서 저장한 문구가 여기에 모입니다.</p>'}</div>`).join('')}
    <div class="cat">직접 쓰기</div>
    <textarea id="phNew" rows="3" placeholder="화면에 띄울 문구 (Enter로 줄바꿈)"></textarea>
    <div class="row" style="margin-top:6px"><button class="btn primary" id="phAdd">이 문구 넣기</button><button class="btn" id="phSave">내 문구로 저장</button></div>
    <div class="dlg-foot"><button class="btn" data-x>닫기</button></div>`);
  const themeFor = ci => { const v = body.querySelector('#phTheme').value; return v === '*' ? cats[ci]?.[1] ?? 'title' : v; };
  const paint = () => {
    body.querySelectorAll('[data-c]').forEach(c => WC.thumb(c.querySelector('.wc-screen'), { text: cats[c.dataset.c][2][c.dataset.i] }, S.style, { theme: themeFor(+c.dataset.c) }));
    const cm = body.querySelector('[data-comm] .wc-screen'); cm._wcHTML = null;
    WC.thumb(cm, { text: '성찬 예식\n주님의 몸과 피를 기억합니다' }, S.style, { theme: body.querySelector('#phTheme').value === '*' ? 'communion' : body.querySelector('#phTheme').value });
  };
  const add = async (text, theme) => {
    const it = await api('POST', '/api/items', { type: 'text', title: text.split('\n')[0].slice(0, 40), theme, slides: [{ text }], after: afterId() });
    selId = it.id; toast(`'${it.title}'을(를) 넣었습니다`);
  };
  body.querySelector('#phTheme').onchange = paint;
  body.querySelectorAll('[data-c]').forEach(c => (c.onclick = async e => {
    const list = cats[c.dataset.c][2];
    if (e.target.dataset.del != null) { list.splice(+e.target.dataset.del, 1); await api('PUT', '/api/phrases', { phrases: list }); S.phrases = list; return openPhrases(); }
    await add(list[c.dataset.i], themeFor(+c.dataset.c)); closeDlg();
  }));
  body.querySelector('[data-comm]').onclick = async () => {
    const it = await api('POST', '/api/templates/communion', { after: afterId() });
    selId = it.id; closeDlg();
    toast(it.slides.length > 7 ? '성찬 예식을 넣었습니다 (제정의 말씀 포함)' : '성찬 예식을 넣었습니다 — 성경 폴더가 없어 말씀은 직접 넣어 주세요');
  };
  body.querySelector('#phAdd').onclick = async () => { const t = body.querySelector('#phNew').value.trim(); if (!t) return; const v = body.querySelector('#phTheme').value; await add(t, v === '*' ? 'title' : v); closeDlg(); };
  body.querySelector('#phSave').onclick = async () => {
    const t = body.querySelector('#phNew').value.trim(); if (!t) return toast('문구를 먼저 쓰세요');
    mine.push(t); S.phrases = await api('PUT', '/api/phrases', { phrases: mine }); toast('내 문구에 저장했습니다'); openPhrases();
  };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  paint();
}

// 성경
function openBible() {
  const body = openDlg(`
    <div class="dlg-head"><h3>성경 구절 불러오기</h3><button class="icon" data-x>✕</button></div>
    <div class="form">
      <label>구절</label><input id="bQ" placeholder="예: 요 3:16, 시 23:1-6, 롬 8장" autofocus>
      <label>번역본</label><select id="bV">${S.bibleVersions.map(v => `<option ${v === S.bibleDefault ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
      <label>함께 보일 번역본</label><select id="bV2"><option value="">없음</option>${S.bibleVersions.map(v => `<option>${esc(v)}</option>`).join('')}</select>
      <label>슬라이드당 절 수</label><select id="bN"><option>1</option><option>2</option><option>3</option></select>
      <label>두루마리</label><label class="ovq-chk" title="켜면 예배당 화면은 펼친 두루마리 위에, 방송 자막도 두루마리 모양으로 나갑니다. 끄면 예전 모양. 다음에도 기억합니다"><input type="checkbox" id="bScroll" ${bibleScrollPick() === 'on' ? 'checked' : ''}> 📜 말씀 두루마리 보이기</label>
      <label>번역본 이름</label><label class="ovq-chk" title="구절 아래 '창세기 3:16 (개역개정)'의 (개역개정) 부분 — 끄면 '창세기 3:16'만 나옵니다. 다음에도 기억합니다"><input type="checkbox" id="bShowV" ${S.settings.bibleNoVer ? '' : 'checked'}> 화면에 번역본 이름 보이기 (예: 개역개정)</label>
    </div>
    <p class="muted small">성경 본문은 ⚙︎ 설정 → 성경 폴더 또는 성경 텍스트 가져오기로 연결합니다.</p>
    <div id="bOut" class="verse-list muted">구절을 입력하고 Enter</div>
    <div class="dlg-foot"><button class="btn" data-x>닫기</button><button class="btn primary" id="bMake" disabled>슬라이드 만들기</button></div>`);
  let res = null, res2 = null;
  const q = body.querySelector('#bQ');
  const run = async () => {
    const get = v => api('GET', `/api/bible?q=${encodeURIComponent(q.value)}&v=${encodeURIComponent(v)}`);
    const v2 = body.querySelector('#bV2').value;
    res = await get(body.querySelector('#bV').value);
    res2 = v2 && !res.error ? await get(v2) : null;
    const out = body.querySelector('#bOut');
    out.dir = 'auto';
    if (res.error) { out.textContent = res.error; body.querySelector('#bMake').disabled = true; return; }
    const v2map = Object.fromEntries((res2 && !res2.error ? res2.verses : []).map(v => [v.v, v.text]));
    out.textContent = `${res.title} (${res.version}${res2 && !res2.error ? ' + ' + res2.version : ''})\n\n` +
      res.verses.map(v => `${v.v} ${v.text}` + (v2map[v.v] ? `\n   ${v2map[v.v]}` : '')).join('\n');
    if (res2?.error) out.textContent += `\n\n※ ${res2.error}`;
    body.querySelector('#bMake').disabled = false;
  };
  q.onkeydown = e => { if (e.key === 'Enter') run(); };
  q.onchange = run;
  body.querySelector('#bV').onchange = run;
  body.querySelector('#bV2').onchange = run;
  body.querySelector('#bMake').onclick = async () => {
    const n = +body.querySelector('#bN').value, slides = [], showV = body.querySelector('#bShowV').checked;
    if (S.settings.bibleNoVer !== !showV) { S.settings.bibleNoVer = !showV; api('PUT', '/api/settings', { bibleNoVer: !showV }).catch(() => {}); }
    for (let i = 0; i < res.verses.length; i += n) {
      const g = res.verses.slice(i, i + n);
      const r = g.length > 1 ? `${g[0].v}-${g[g.length - 1].v}` : g[0].v;
      const v2map = Object.fromEntries((res2 && !res2.error ? res2.verses : []).map(v => [v.v, v.text]));
      const line = (v, t) => (n > 1 ? `${v.v} ` : '') + t;
      let text = g.map(v => line(v, v.text)).join('\n');
      const t2 = g.filter(v => v2map[v.v]).map(v => line(v, v2map[v.v])).join('\n');
      if (t2) text += '\n\n' + t2;
      slides.push({ text, ref: `${res.book} ${res.ch}:${r}` + (showV ? ` (${res.version}${t2 ? ' · ' + res2.version : ''})` : '') });
    }
    const scroll = body.querySelector('#bScroll')?.checked ? 'on' : 'off';
    try { localStorage.setItem('wc-bible-scroll', scroll); } catch {}   // 다음에도 같은 쪽으로
    const it = await api('POST', '/api/items', { type: 'bible', title: showV ? `${res.title} ${res.version}` : res.title, theme: defTheme('bible', defTheme('song')), scroll, slides, after: afterId() });
    selId = it.id; closeDlg(); toast('말씀 슬라이드를 만들고 예배 순서에 넣었습니다');
  };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  setTimeout(() => q.focus(), 50);
}

// PDF·악보: 브라우저에서 PDF 페이지/사진을 이미지로 만들어 슬라이드로
let pdfjsLib = null;
async function loadPdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import('/vendor/pdfjs/pdf.min.mjs');
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
  }
  return pdfjsLib;
}
const canvasBlob = c => new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
async function loadImageCanvas(file) {
  const img = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0); return c;
}
// 한 페이지를 위→아래 n칸으로 자르기 (겹침 4%로 줄 끊김 방지)
function sliceCanvas(c, n) {
  if (n <= 1 || c.width >= c.height) return [c];   // 가로 사진·그림(가로가 더 긴 것)은 나누지 않음 — 세로 악보만 위·아래로
  const out = [], h = c.height / n, ov = n > 1 ? c.height * 0.04 : 0;
  for (let i = 0; i < n; i++) {
    const y0 = Math.max(0, i * h - ov), y1 = Math.min(c.height, (i + 1) * h + ov);
    const p = document.createElement('canvas'); p.width = c.width; p.height = y1 - y0;
    p.getContext('2d').drawImage(c, 0, y0, c.width, y1 - y0, 0, 0, c.width, y1 - y0);
    out.push(p);
  }
  return out;
}
// 흰 여백 자동 잘라내기
function trimCanvas(c) {
  const ctx = c.getContext('2d'), { width: w, height: h } = c;
  const d = ctx.getImageData(0, 0, w, h).data;
  let top = h, bottom = 0, left = w, right = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const i = (y * w + x) * 4;
    if (d[i] < 225 || d[i + 1] < 225 || d[i + 2] < 225) { if (y < top) top = y; if (y > bottom) bottom = y; if (x < left) left = x; if (x > right) right = x; }
  }
  if (bottom <= top || right <= left) return c;
  const pad = Math.round(Math.min(w, h) * 0.02);
  top = Math.max(0, top - pad); left = Math.max(0, left - pad); bottom = Math.min(h, bottom + pad); right = Math.min(w, right + pad);
  const o = document.createElement('canvas'); o.width = right - left; o.height = bottom - top;
  o.getContext('2d').drawImage(c, left, top, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}

// PDF → 페이지마다 그림(canvas). 긴 변 약 2400px
async function pdfCanvases(data, base, onPage) {
  const lib = await loadPdfjs();
  const pdf = await lib.getDocument({ data }).promise, out = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    onPage?.(p, pdf.numPages);
    const page = await pdf.getPage(p);
    const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(4, 2400 / Math.max(v1.width, v1.height)) });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    out.push({ canvas: c, name: `${base}_p${p}` });
  }
  return out;
}

// PPT 가져오기: 그림으로(원본 모양 그대로, 이 컴퓨터의 리브레오피스·키노트·파워포인트로 바꿈) 또는 글자로(고쳐 쓰기)
function openPpt() {
  const mode = 'image';   // 언제나 '그림으로 — 원본 모양 그대로'가 먼저 골라져 있음 (사용자 요청 · 지난번 고른 것을 기억하지 않음)
  const body = openDlg(`
    <div class="dlg-head"><h3>PPT 가져오기</h3><button class="icon" data-x>✕</button></div>
    <div class="form">
      <label>파일</label><input type="file" id="pptIn" accept=".pptx,.ppt,.key">
      <label>가져오는 방식</label>
      <div class="ppt-modes">
        <label class="ppt-mode"><input type="radio" name="pptMode" value="image" ${mode === 'image' ? 'checked' : ''}> <b>그림으로 — 원본 모양 그대로</b> <span class="muted small">(권장) 글자·도형·아이콘·배경이 PPT와 똑같이 나옵니다. 글자는 고칠 수 없습니다.</span></label>
        <label class="ppt-mode"><input type="radio" name="pptMode" value="text" ${mode === 'text' ? 'checked' : ''}> <b>글자로 — 고쳐 쓸 수 있게</b> <span class="muted small">글자·표·그림만 뽑아 넣습니다. 도형·아이콘·디자인은 빠지거나 달라질 수 있습니다. (.pptx만)</span></label>
      </div>
    </div>
    <p class="muted small">그림으로 가져올 때는 이 컴퓨터의 <b>리브레오피스</b>·<b>이음오피스</b>·<b>키노트</b>(맥) 또는 <b>파워포인트</b>(윈도우)로 바꿉니다. 처음 한 번 "키노트를 제어하도록 허용" 질문이 나오면 [허용]을 누르세요.
    잘 안 되면 파워포인트·키노트에서 <b>PDF로 저장</b>한 뒤 [＋ PDF·악보]로 넣으면 똑같이 들어갑니다.</p>
    <div id="pptProg" class="muted"></div>
    <div class="dlg-foot"><button class="btn" data-x>취소</button><button class="btn primary" id="pptGo">가져오기</button></div>`);
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  body.querySelector('#pptGo').onclick = async () => {
    const f = body.querySelector('#pptIn').files[0];
    if (!f) return toast('파일을 고르세요');
    const m = body.querySelector('[name=pptMode]:checked').value;
    const prog = body.querySelector('#pptProg'), go = body.querySelector('#pptGo'); go.disabled = true;
    const base = f.name.replace(/\.[^.]+$/, '');
    try {
      if (m === 'text') {
        if (!/\.pptx$/i.test(f.name)) throw new Error('글자로 가져오기는 .pptx 파일만 됩니다. 그림으로 가져오기를 고르세요');
        const fd = new FormData(); fd.append('file', f); fd.append('after', afterId() || '');
        prog.textContent = 'PPT 가져오는 중…';
        const it = await api('POST', '/api/pptx', fd);
        selId = it.id; closeDlg(); toast(`슬라이드 ${it.slides.length}장을 가져왔습니다`);
        return;
      }
      prog.textContent = '원본 모양 그대로 바꾸는 중… (슬라이드가 많으면 몇 분 걸릴 수 있습니다)';
      const fd = new FormData(); fd.append('file', f);
      const r = await fetch('/api/pptx-pdf', { method: 'POST', body: fd });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || '그림으로 바꾸지 못했습니다'); }
      const pages = await pdfCanvases(await r.arrayBuffer(), base, (p, n) => (prog.textContent = `그림 만드는 중… ${p}/${n}`));
      if (!pages.length) throw new Error('슬라이드가 없습니다');
      const slides = [];
      for (let i = 0; i < pages.length; i += 10) {   // 10장씩 올림
        const fd2 = new FormData();
        for (const pg of pages.slice(i, i + 10)) fd2.append('files', await canvasBlob(pg.canvas), `ppt_${pg.name}.jpg`);
        prog.textContent = `올리는 중… ${Math.min(i + 10, pages.length)}/${pages.length}`;
        (await api('POST', '/api/media', fd2)).forEach(u => slides.push({ text: '', bg: u.url, fit: 'contain', bgColor: '#000000' }));
      }
      const it = await api('POST', '/api/items', { type: 'ppt', title: base, slides, place: true, after: afterId() });
      selId = it.id; closeDlg(); toast(`슬라이드 ${slides.length}장을 원본 모양 그대로 가져왔습니다`);
    } catch (e) { console.error(e); prog.textContent = '가져오기 실패: ' + e.message; go.disabled = false; }
  };
}

function openScore() {
  const body = openDlg(`
    <div class="dlg-head"><h3>PDF·악보 가져오기</h3><button class="icon" data-x>✕</button></div>
    <div class="form">
      <label>파일</label><input type="file" id="scFiles" multiple accept="application/pdf,image/*">
      <label>제목</label><input id="scTitle" placeholder="비우면 파일 이름">
      <label>가져오는 방식</label><select id="scSplit"><option value="1" selected>원본 그대로 — 문서·주보·워크북·PPT (권장)</option><option value="2">악보 — 위·아래 2칸 (흰 여백 자르기)</option><option value="3">악보 — 3칸 (흰 여백 자르기)</option><option value="4">악보 — 4칸 (흰 여백 자르기)</option></select>
      <label>배경색</label><div class="row"><select id="scBg" style="width:auto"><option value="#ffffff">흰색 (악보)</option><option value="#000000">검정</option></select></div>
    </div>
    <p class="muted small">PDF는 페이지마다, 사진(jpg·png)은 장마다 슬라이드가 됩니다. 사진은 나누지 않고 한 장 그대로 들어갑니다(화면 비율이 달라도 화면 안에 맞춰 보임). '가져오는 방식'은 PDF에만 쓰입니다. 「원본 그대로」는 나누지도 여백을 자르지도 않아 페이지 비율 그대로 나옵니다(문서·주보·워크북·PPT). 세로로 긴 악보는 「악보 — 위·아래 2칸」을 고르면 흰 여백을 자르고 나눠 TV에서 크게 보입니다(고른 것은 다음에도 기억합니다).
    악보·그림 슬라이드는 유튜브(OBS)에도 화면 그대로 나갑니다. 예배당에만 보내려면 ✎ 편집 → 유튜브 방송 → '보내지 않기'.</p>
    <div id="scProg" class="muted"></div>
    <div class="dlg-foot"><button class="btn" data-x>취소</button><button class="btn primary" id="scGo">가져오기</button></div>`);
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  // 한 페이지 나누기는 지난번 고른 것을 기억 (포스터·사진을 넣는 교회는 '나누지 않음'으로 한 번만 바꾸면 됨)
  const scSplit = body.querySelector('#scSplit');
  //   (0.19.0 부터 처음 값은 '원본 그대로' — 사용자 의견: 여백을 잘라 표만 남음. 예전에 기억해 둔 값은 한 번 지우고 원본 그대로부터: 새 이름표 wc-score-split3)
  try { const v = localStorage.getItem('wc-score-split3'); if (v && scSplit.querySelector(`option[value="${v}"]`)) scSplit.value = v; } catch {}
  scSplit.onchange = () => { try { localStorage.setItem('wc-score-split3', scSplit.value); } catch {} };
  body.querySelector('#scGo').onclick = async () => {
    const files = [...body.querySelector('#scFiles').files];
    if (!files.length) return toast('파일을 고르세요');
    if (!askDup(body.querySelector('#scTitle').value || files[0].name.replace(/\.[^.]+$/, ''))) return;   // 자료실에 똑같은 악보가 있으면 먼저 알림
    const split = +body.querySelector('#scSplit').value || 1, bgColor = body.querySelector('#scBg').value;
    // 원본 그대로(1): 나누지도 흰 여백을 자르지도 않음 — 페이지 비율 그대로 · 악보(2~4칸): 흰 여백을 자르고 위·아래로 나눔 (가로 페이지는 나누지 않음, sliceCanvas)
    const plan = () => ({ n: split, trim: split > 1 });
    const prog = body.querySelector('#scProg'), go = body.querySelector('#scGo'); go.disabled = true;
    const pages = []; // { canvas, name }
    try {
      for (const f of files) {
        const base = f.name.replace(/\.[^.]+$/, '');
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          pages.push(...await pdfCanvases(await f.arrayBuffer(), base, (p, n) => (prog.textContent = `${f.name}: ${p}/${n} 페이지 변환 중…`)));
        } else pages.push({ canvas: await loadImageCanvas(f), name: base, photo: true });   // 사진은 나누지 않고 한 장 그대로
      }
      const slides = [];
      let k = 0;
      for (const pg of pages) {
        const p = plan(), tr = p.trim && !pg.photo;   // 사진은 언제나 한 장 그대로
        const parts = sliceCanvas(tr ? trimCanvas(pg.canvas) : pg.canvas, pg.photo ? 1 : p.n).map(c => tr ? trimCanvas(c) : c);
        const fd = new FormData();
        // pdf_ 이름표: 미디어 배경 목록에 섞이지 않게 (PPT 장 그림의 ppt_ 처럼)
        for (let i = 0; i < parts.length; i++) fd.append('files', await canvasBlob(parts[i]), `pdf_${pg.name}${parts.length > 1 ? '_' + (i + 1) : ''}.jpg`);
        prog.textContent = `올리는 중… ${++k}/${pages.length}`;
        const up = await api('POST', '/api/media', fd);
        up.forEach(u => slides.push({ text: '', bg: u.url, fit: 'contain', bgColor }));
      }
      const title = body.querySelector('#scTitle').value || files[0].name.replace(/\.[^.]+$/, '');
      const it = await api('POST', '/api/items', { type: 'score', title, slides, place: true, after: afterId() });
      selId = it.id; closeDlg(); toast(`슬라이드 ${slides.length}장을 만들었습니다`);
    } catch (e) { console.error(e); prog.textContent = '가져오기 실패: ' + e.message; go.disabled = false; }
  };
}

// 미디어
async function openMediaPicker(onPick, onCancel) {
  const files = await api('GET', '/api/media' + (onPick ? '' : '?all=1'));   // 🖼 미디어 관리 창은 주인 없이 남은 예전 PDF 장 그림도 보여서 지울 수 있게
  const body = openDlg(`
    <div class="dlg-head"><h3>${onPick ? '배경·그림 선택' : '미디어 관리'}</h3><button class="icon" data-x>✕</button></div>
    <div class="row"><label class="btn primary">＋ 사진·영상 올리기<input type="file" id="mUp" multiple accept="image/png,image/jpeg,image/gif,image/webp,image/bmp,video/*,audio/*" hidden></label>
      <span class="muted small">jpg·png·mp4·mov·webm 등. 영상 배경은 소리 없이 반복 재생됩니다.</span></div>
    <div class="media-grid">${files.map(f => `<div class="m" data-url="${esc(f.url)}">
      ${/\.(mp4|mov|m4v|webm)$/i.test(f.url) ? `<video disablepictureinpicture src="${esc(f.url)}" muted preload="metadata"></video>` : /\.(mp3|m4a|wav|aac)$/i.test(f.url) ? '<div style="aspect-ratio:16/9;display:grid;place-items:center;font-size:28px">🎵</div>' : `<img src="${esc(f.url)}" loading="lazy">`}
      <div class="n">${esc(f.name)}</div>${onPick ? '' : `<button class="icon" data-del="${esc(f.name)}" title="삭제">🗑</button>`}</div>`).join('') || '<p class="muted">아직 올린 파일이 없습니다.</p>'}</div>
    <div class="dlg-foot"><button class="btn" data-x>${onPick ? '취소' : '닫기'}</button></div>`);
  body.querySelector('#mUp').onchange = async e => {
    const fd = new FormData(); [...e.target.files].forEach(f => fd.append('files', f));
    toast('올리는 중…'); await api('POST', '/api/media', fd); loadMediaBin().catch(() => {}); openMediaPicker(onPick, onCancel);
  };
  body.querySelectorAll('.m').forEach(m => m.onclick = async e => {
    if (e.target.dataset.del) { if (await deleteMedia(m.dataset.url, e.target.dataset.del)) openMediaPicker(onPick, onCancel); return; }
    if (onPick) onPick(m.dataset.url);
  });
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = () => onCancel ? onCancel() : closeDlg()));
}

// 스타일
// 종류별 탭: 전체 · 찬양 · 말씀 · 문구 · 광고 — 종류 탭에서 바꾼 값만 그 종류에 따로 적용
const STYLE_TABS = [['', '전체'], ['song', '찬양'], ['bible', '말씀'], ['text', '문구'], ['notice', '광고']];
// 🎨 자막 바 모양 고르기 — 방송 자막(자막 스타일 창)과 🏷 이름 자막이 같이 씀
const BAR_NAMES = { box: '기본 상자', capsule: '캡슐', slant: '방송 사선', badge: '✝ 배지', light: '밝은 바탕', line: '아래 선', frame: '테두리', classic: '클래식 명조', fade: '아래 그라데이션' };
const BAR_PALS = [   // [이름, 바 색, 강조 색, 글자 색]
  ['남색 · 금색 (처음 색)', '#0b1d3a', '#ffd76a', '#ffffff'], ['자주 · 금색', '#4a1530', '#f2c46d', '#ffffff'], ['초록 · 연두', '#123d2c', '#9ad86b', '#ffffff'],
  ['검정 · 빨강', '#111111', '#e5484d', '#ffffff'], ['바다 · 하늘', '#0f4c75', '#bfe6ff', '#ffffff'], ['보라 · 분홍', '#2e1f5e', '#f4a7c9', '#ffffff'], ['먹색 · 주황', '#2b2f36', '#ff9f43', '#ffffff'],
];
function barPicker(cur, id) {
  const c = WC.BARS.includes(cur) ? cur : 'box';
  return `<div class="bar-pick" id="${id}">${WC.BARS.map(v => `<button type="button" class="bp${v === c ? ' on' : ''}" data-bar="${v}" title="${esc(BAR_NAMES[v])}"><span class="bp-s bp-${v}"><b></b><i></i></span><small>${esc(BAR_NAMES[v])}</small></button>`).join('')}</div>`;
}
function bindBarPicker(box, on) {
  box?.querySelectorAll('[data-bar]').forEach(b => (b.onclick = () => {
    box.querySelectorAll('[data-bar]').forEach(x => x.classList.toggle('on', x === b)); on(b.dataset.bar);
  }));
}
const STYLE_SAMPLE = {
  '': [{ text: '주님의 은혜가 오늘도\n나의 삶을 덮으시네' }, 'song', ''],
  song: [{ text: '주님의 은혜가 오늘도\n나의 삶을 덮으시네' }, 'song', 'song'],
  bible: [{ text: '여호와는 나의 목자시니\n내게 부족함이 없으리로다', ref: '시편 23:1' }, 'bible', 'bible'],
  text: [{ text: '예배의 부름\n다 함께 일어나 찬양합시다' }, 'text', ''],
  notice: [{ text: '교회 소식\n이번 주 수요예배는 저녁 7시 30분입니다' }, 'notice', 'notice'],
};
let styleTab = '';
function openStyle(pre, tab) {
  const st = pre || JSON.parse(JSON.stringify(S.style));
  if (tab !== undefined) styleTab = tab; else if (!pre) styleTab = '';
  const T0 = styleTab;
  st.byType ||= {};
  const own = () => (st.byType[T0] ||= { main: {}, overlay: {} });
  const ovr = T0 ? (st.byType[T0] || { main: {}, overlay: {} }) : null;
  const V = T0 ? { main: { ...st.main, ...(ovr.main || {}) }, overlay: { ...st.overlay, ...(ovr.overlay || {}) } } : st;
  const changedN = k => { const o = st.byType[k]; return o ? Object.keys(o.main || {}).length + Object.keys(o.overlay || {}).length : 0; };
  const fonts = allFonts().some(([v]) => v === V.main.font) ? allFonts() : [...allFonts(), [V.main.font, '지금 쓰는 글꼴']];
  const fontSel = (cur, id) => `<select id="${id}">${fonts.map(([v, n]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''} style="font-family:${esc(v)}">${n}</option>`).join('')}</select>`;
  // 장절 글꼴: '' = 지금 그대로 (예배당은 기본 글꼴, 방송은 본문 글꼴)
  const refFontSel = (cur, id) => `<select id="${id}" title="성경 장절의 글꼴"><option value="">기본</option>${allFonts().map(([v, n]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''} style="font-family:${esc(v)}">${n}</option>`).join('')}</select>`;
  const vidName = V.main.motionVideo ? decodeURIComponent(V.main.motionVideo.split('/').pop()) : '고르지 않음';
  const body = openDlg(`
    <div class="dlg-head"><h3>자막 스타일</h3><button class="icon" data-x>✕</button></div>
    <div class="row wrap" id="sTabs" style="margin:0 0 6px">${STYLE_TABS.map(([k, n]) => `<button class="btn sm ${k === T0 ? 'primary' : ''}" data-tab="${k}">${n}${k && changedN(k) ? '<span> •</span>' : ''}</button>`).join('')}</div>
    <p class="muted small" style="margin:0 0 8px">${T0 ? `<b>${STYLE_TABS.find(t => t[0] === T0)[1]}</b> <span>— 이 종류만 따로 바꿉니다. 여기서 바꾼 것만 이 종류에 적용되고(자료의 모양(테마)보다 먼저), 나머지는 전체 설정을 따릅니다.</span>
      ${changedN(T0) ? `<button class="btn sm" id="sTypeReset">↺ 이 종류는 전체 설정 따르기</button>` : ''}` : '모든 자료에 적용됩니다. 찬양·말씀·문구·광고만 다르게 하려면 위에서 그 종류를 고르세요. (• 표시는 따로 바꾼 종류)'}</p>
    <div class="two">
      <div><h4>예배당 화면 (HDMI)</h4><div class="form">
        <label>글꼴</label>${fontSel(V.main.font, 'm_font')}
        <label>글자 크기</label><input type="range" id="m_size" min="3" max="12" step="0.1" value="${esc(V.main.size)}">
        <label>글자 색</label><input type="color" id="m_color" value="${esc(V.main.color)}">
        <label>굵게</label><input type="checkbox" id="m_bold" ${V.main.bold ? 'checked' : ''}>
        <label>그림자</label><input type="checkbox" id="m_shadow" ${V.main.shadow ? 'checked' : ''}>
        <label>테두리 두께</label><input type="range" id="m_strokeWidth" min="0" max="5" step="0.5" value="${esc(V.main.strokeWidth)}">
        <label>테두리 색</label><input type="color" id="m_stroke" value="${esc(V.main.stroke)}">
        <label>가로 정렬</label><select id="m_align">${['left', 'center', 'right'].map(v => `<option value="${v}" ${v === V.main.align ? 'selected' : ''}>${{ left: '왼쪽', center: '가운데', right: '오른쪽' }[v]}</option>`).join('')}</select>
        <label class="mBoth">좌우 여백</label><input class="mBoth" type="range" id="m_textM" min="0" max="30" step="1" value="${esc(V.main.textM ?? (V.main.textW != null ? (100 - V.main.textW) / 2 : 6))}" title="화면 양옆을 비워 둡니다. 늘리면 그 안에서 줄이 바뀝니다 (큰 LED·가로로 긴 화면). 6%가 예전 그대로">
        <label>왼쪽·오른쪽 따로</label><label class="small row" style="margin:0;gap:4px" title="왼쪽 여백과 오른쪽 여백을 다르게 정합니다 (화면 한쪽에 무엇이 있을 때)"><input type="checkbox" id="mSplitM" ${V.main.textML != null || V.main.textMR != null ? 'checked' : ''}> ↔ 왼쪽 여백·오른쪽 여백을 따로 정하기</label>
        <label class="mLR">왼쪽 여백</label><input class="mLR" type="range" id="m_textML" min="0" max="30" step="1" value="${esc(V.main.textML ?? V.main.textM ?? (V.main.textW != null ? (100 - V.main.textW) / 2 : 6))}">
        <label class="mLR">오른쪽 여백</label><input class="mLR" type="range" id="m_textMR" min="0" max="30" step="1" value="${esc(V.main.textMR ?? V.main.textM ?? (V.main.textW != null ? (100 - V.main.textW) / 2 : 6))}">
        <label>가로 위치</label><input type="range" id="m_textX" min="-30" max="30" step="1" value="${esc(V.main.textX ?? 0)}" title="글자를 통째로 왼쪽(−)·오른쪽(+)으로 옮깁니다. 정렬(왼쪽·가운데·오른쪽)은 그 안에서 맞춥니다">
        <label>세로 위치</label><select id="m_valign">${['top', 'middle', 'bottom'].map(v => `<option value="${v}" ${v === V.main.valign ? 'selected' : ''}>${{ top: '위', middle: '가운데', bottom: '아래' }[v]}</option>`).join('')}</select>
        <label>세로 미세 조정</label><input type="range" id="m_textY" min="-30" max="30" step="1" value="${esc(V.main.textY ?? 0)}" title="고른 세로 위치(위·가운데·아래)에서 조금 올리거나(−) 내립니다(+)">
        <label>화면 비율</label><select id="m_aspect" ${T0 ? 'disabled' : ''} title="옛 프로젝터(4:3)면 4:3으로. 방송(OBS)은 늘 16:9">${[['16:9', '16:9 (TV·요즘 프로젝터)'], ['4:3', '4:3 (옛 프로젝터)']].map(([v, t]) => `<option value="${v}" ${(V.main.aspect || '16:9') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <label>배경색</label><input type="color" id="m_bg" value="${esc(V.main.bg)}">
        <label>움직이는 배경</label><select id="m_motion">${Object.entries(WC.MOTIONS).map(([k, n]) => `<option value="${k}" ${k === (V.main.motion || 'none') ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <label>배경 동영상</label><div class="row" style="margin:0"><span class="muted small grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(vidName)}</span><button class="btn sm" id="mvPick">동영상 고르기</button></div>
        ${T0 === 'bible' ? `<label>📜 두루마리 배경</label><input type="checkbox" id="m_scroll" ${V.main.scroll === true ? 'checked' : ''} title="말씀을 펼친 두루마리 위에 (먹색 글자)">` : ''}
        ${T0 === 'bible' ? `<label>장절 글꼴</label>${refFontSel(V.main.refFont || '', 'm_refFont')}
        <label>장절 색</label><input type="color" id="m_refColor" value="${esc(V.main.refColor || '#ffe9a8')}" title="성경 장절(예: 시편 23:1)의 색">
        <label>장절 크기</label><input type="range" id="m_refSize" min="30" max="150" step="5" value="${esc(V.main.refSize ?? 60)}" title="본문 글자 크기의 %">` : ''}
        <label>움직이는 배경 켜기</label><input type="checkbox" id="m_motionOn" ${T0 ? 'disabled title="전체 탭에서 정합니다"' : ''} ${V.main.motionOn !== false ? 'checked' : ''}>
      </div><div id="sPvMain" class="wc-screen pv" style="margin-top:10px"></div>
      <p class="muted small">움직이는 배경은 그림 배경이 없는 글자 슬라이드 뒤에 깔립니다. 자료마다 ✎ 편집 → 모양(테마)으로 따로 정할 수도 있습니다.</p></div>
      <div><h4>방송 자막 (OBS)</h4><div class="form">
        <div class="form-sec">✍ 자막 글자·바</div>
        <label>글꼴</label>${fontSel(V.overlay.font, 'o_font')}
        <label>글자 크기</label><input type="range" id="o_size" min="2.5" max="9" step="0.1" value="${esc(V.overlay.size)}">
        <label>글자 색</label><input type="color" id="o_color" value="${esc(V.overlay.color)}">
        <label>굵게</label><input type="checkbox" id="o_bold" ${V.overlay.bold ? 'checked' : ''}>
        <label>바 모양</label>${barPicker(V.overlay.bar, 'barPick')}
        <label>색 묶음</label><div class="pal-pick" id="palPick">${BAR_PALS.map(([n, b, a], i) => `<button type="button" class="pal" data-pal="${i}" title="${esc(n)}" style="--b:${b};--a:${a}"><i></i><i></i></button>`).join('')}</div>
        <label>자막 바 색</label><input type="color" id="o_box" value="${esc(V.overlay.box)}">
        <label>강조 색</label><input type="color" id="o_accent" value="${esc(V.overlay.accent || '#ffd76a')}" title="곡명·구절 글자와 바 모양의 선·블록·배지 색">
        <label>바 불투명도</label><input type="range" id="o_boxOpacity" min="0" max="1" step="0.05" value="${esc(V.overlay.boxOpacity)}">
        <label>위치</label><select id="o_position"><option value="bottom" ${V.overlay.position === 'bottom' ? 'selected' : ''}>아래</option><option value="middle" ${V.overlay.position === 'middle' ? 'selected' : ''}>가운데</option><option value="top" ${V.overlay.position === 'top' ? 'selected' : ''}>위</option></select>
        ${T0 === 'bible' ? `<label>📜 두루마리 자막 바</label><input type="checkbox" id="o_scroll" ${V.overlay.scroll === true ? 'checked' : ''} title="자막 바를 펼친 두루마리 모양으로 (먹색 글자)">` : ''}
        <label>곡명·구절 표시</label><input type="checkbox" id="o_showTitle" ${V.overlay.showTitle ? 'checked' : ''}>
        ${T0 === 'bible' ? `<label>장절 글꼴</label>${refFontSel(V.overlay.refFont || '', 'o_refFont')}
        <label>장절 색</label><input type="color" id="o_refColor" value="${esc(V.overlay.refColor || V.overlay.accent || '#ffd76a')}" title="방송 자막의 성경 장절 색 (바꾸지 않으면 강조 색)">
        <label>장절 크기</label><input type="range" id="o_refSize" min="30" max="150" step="5" value="${esc(V.overlay.refSize ?? 55)}" title="방송 자막 글자 크기의 %">` : ''}
        <div class="form-sec">🖼 그림 보내기 (악보·사진·PPT)</div>
        <label>보내는 방식</label><select id="o_imgMode" title="악보·사진·PPT 그림 슬라이드를 방송에 어떻게 보낼지">
          ${[['full', '화면 가득'], ['part', '화면 일부 (카메라 보이게)'], ['circle', '화면 가득 + 사람 원'], ['none', '보내지 않기 (자막만)']].map(([v, t]) => `<option value="${v}" ${(V.overlay.imgMode || 'full') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <label>일부 — 크기</label><input type="range" id="o_partSize" min="15" max="70" step="1" value="${esc(V.overlay.partSize ?? 35)}">
        <label>일부 — 위치</label><select id="o_partPos">${Object.entries(PART_POS).map(([v, t]) => `<option value="${v}" ${(V.overlay.partPos || 'tr') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <label>원 — 크기</label><input type="range" id="o_circSize" min="12" max="60" step="1" value="${esc(V.overlay.circSize ?? 30)}">
        <label>원 — 위치</label><select id="o_circPos">${Object.entries(PART_POS).map(([v, t]) => `<option value="${v}" ${(V.overlay.circPos || 'br') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      </div><div id="sPvOv" class="wc-screen pv checker" style="margin-top:10px"></div></div>
    </div>
    <div class="dlg-foot"><button class="btn" data-x>취소</button><button class="btn primary" id="sSave">적용</button></div>`);
  body.querySelector('#mvPick').onclick = () => openMediaPicker(url => {
    if (!/\.(mp4|mov|m4v|webm)$/i.test(url)) return toast('동영상(mp4·mov·webm)을 골라 주세요');
    const g = T0 ? own().main : st.main; g.motionVideo = url; g.motion = 'video'; openStyle(st, T0);
  }, () => openStyle(st, T0));
  body.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => openStyle(st, b.dataset.tab)));
  const rs = body.querySelector('#sTypeReset'); if (rs) rs.onclick = () => { delete st.byType[T0]; openStyle(st, T0); };
  // 슬라이더 옆에 지금 값 표시
  body.querySelectorAll('input[type=range]').forEach(el => {
    const out = document.createElement('span'); out.className = 'muted small'; out.style.cssText = 'min-width:36px;text-align:right';
    const wrap = document.createElement('div'); wrap.className = 'row'; wrap.style.margin = '0';
    el.replaceWith(wrap); wrap.append(el, out);
    const EN = I18N.lang === 'en', v = +el.value;
    const upd = () => (out.textContent = el.id.endsWith('Opacity') ? Math.round(el.value * 100) + '%' : /(part|circ|ref)Size$|textM[LR]?$/.test(el.id) ? el.value + '%'
      : /textX$/.test(el.id) ? (+el.value === 0 ? (EN ? 'center' : '가운데') : +el.value < 0 ? (EN ? 'left ' : '왼쪽 ') + -el.value + '%' : (EN ? 'right ' : '오른쪽 ') + el.value + '%')
      : /textY$/.test(el.id) ? (+el.value === 0 ? (EN ? 'as is' : '그대로') : +el.value < 0 ? (EN ? 'up ' : '위로 ') + -el.value + '%' : (EN ? 'down ' : '아래로 ') + el.value + '%') : el.value);
    el.addEventListener('input', upd); upd();
  });
  const paint = () => {
    const [slide, type, kind] = STYLE_SAMPLE[T0];
    const fake = { slide, next: null, style: st, live: { black: false, clear: false }, item: { type, title: '예시 찬양', theme: kind ? defTheme(kind, defTheme('song')) : '' } };
    WC.render(body.querySelector('#sPvMain'), fake, 'main', { fade: false });
    WC.render(body.querySelector('#sPvOv'), fake, 'overlay', { fade: false });
  };
  body.querySelectorAll('[id^=m_],[id^=o_]').forEach(el => el.addEventListener('input', () => {
    const [grp, key] = [el.id[0] === 'm' ? 'main' : 'overlay', el.id.slice(2)];
    (T0 ? own()[grp] : st[grp])[key] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
    if (key === 'textM') delete (T0 ? own()[grp] : st[grp]).textW;   // 예전 이름(너비 %)은 지움
    if (key === 'textM' || key === 'textML' || key === 'textMR') syncLR(key);
    paint();
  }));
  // ↔ 왼쪽·오른쪽 여백 따로 (사용자 의견): 켜면 두 막대가 보이고 따로 저장, 끄면 좌우 여백 하나로 (따로 정한 값은 지움)
  const splitM = body.querySelector('#mSplitM');
  function syncLR(key) {
    const o = (T0 ? own() : st).main, rng = id => body.querySelector('#m_' + id);
    if (key === 'textM') { o.textML = null; o.textMR = null; for (const id of ['textML', 'textMR']) { rng(id).value = o.textM; const sp = rng(id).nextElementSibling; if (sp) sp.textContent = o.textM + '%'; } }
    else if (key === 'textML' || key === 'textMR') { delete o.textW; const other = key === 'textML' ? 'textMR' : 'textML'; if (o[other] == null) o[other] = +rng(other).value; }
  }
  const showLR = () => {
    body.querySelectorAll('.mLR').forEach(el => ((el.tagName === 'INPUT' ? el.parentElement : el).style.display = splitM.checked ? '' : 'none'));
    body.querySelectorAll('.mBoth').forEach(el => ((el.tagName === 'INPUT' ? el.parentElement : el).style.display = splitM.checked ? 'none' : ''));   // 따로 정하면 좌우 여백 막대는 숨김
  };
  splitM.onchange = () => {
    const o = (T0 ? own() : st).main;
    if (splitM.checked) { o.textML = +body.querySelector('#m_textML').value; o.textMR = +body.querySelector('#m_textMR').value; }
    else { o.textML = null; o.textMR = null; }   // null = 서버에서도 지움
    showLR(); paint();
  };
  // 🎨 바 모양 · 색 묶음 (방송 자막. 🏷 이름 자막도 이 색을 따름)
  const ovG = () => (T0 ? own() : st).overlay;
  bindBarPicker(body.querySelector('#barPick'), v => { ovG().bar = v; paint(); });
  body.querySelectorAll('#palPick [data-pal]').forEach(b => (b.onclick = () => {
    const [, box, accent, color] = BAR_PALS[+b.dataset.pal];
    Object.assign(ovG(), { box, accent, color });
    for (const [k, v] of Object.entries({ box, accent, color })) body.querySelector('#o_' + k).value = v;
    paint();
  }));
  body.querySelector('#sSave').onclick = async () => { await api('PUT', '/api/style', st); closeDlg(); toast('스타일을 적용했습니다'); };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  showLR(); paint();
}

// ⭕ 사람 원 장면 자동 만들기: 카메라를 고르고 얼굴 자리를 맞춤
async function obsCircleBox(box) {
  const baseNow = () => document.getElementById('obsBase')?.value.trim() || '';   // 아직 [장면 저장]을 안 눌렀어도 고른 값을 씀
  const c = await api('GET', '/api/obscircle?base=' + encodeURIComponent(baseNow())).catch(() => null);
  if (!box.isConnected || !c) return;
  if (!c.connected) { box.innerHTML = '<p class="muted small" style="margin:0">쓰려면 먼저 이 창 아래쪽의 「OBS WebSocket」을 켜고 연결해 주세요.</p>'; return; }
  const cam = c.camera && c.cameras.some(x => x.name === c.camera) ? c.camera : (c.cameras.find(x => x.likely) || c.cameras[0])?.name || '';
  const range = (id, label, lo, hi, v) => `<label>${label}</label><input type="range" id="${id}" min="${lo}" max="${hi}" step="0.05" value="${v}">`;
  box.innerHTML = `<div class="form"><label>카메라</label><select id="ocCam">${c.cameras.map(x => `<option ${x.name === cam ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    ${range('ocZoom', '얼굴 키우기', 1, 4, c.zoom)}${range('ocX', '좌우', -1, 1, c.dx)}${range('ocY', '상하', -1, 1, c.dy)}</div>
    <div class="oc-shot"><img id="ocImg" alt=""><i id="ocRing"></i></div>
    <div class="row" style="margin-top:6px"><button class="btn small" id="ocShot">📷 카메라 다시 보기</button><button class="btn small primary" id="ocGo">⭕ 원 장면 만들기</button></div>
    <p class="small muted" id="ocMsg" style="margin:4px 0 0">${esc(c.error || '')}</p>`;
  const q = id => box.querySelector('#' + id);
  const val = () => ({ base: baseNow(), camera: q('ocCam').value, zoom: +q('ocZoom').value, dx: +q('ocX').value, dy: +q('ocY').value });
  let made = c.made, timer = null;
  const ring = () => {   // 사진 위에 원에 담기는 곳을 그려 보임
    const im = q('ocImg'), el = q('ocRing'); if (!im.naturalWidth) { el.style.display = 'none'; return; }
    const v = val(), W = im.naturalWidth, H = im.naturalHeight, side = Math.min(W, H) / v.zoom;
    Object.assign(el.style, { display: 'block', width: side / W * 100 + '%', height: side / H * 100 + '%', left: (W - side) / 2 * (1 + v.dx) / W * 100 + '%', top: (H - side) / 2 * (1 + v.dy) / H * 100 + '%' });
  };
  const shot = async () => {
    if (!q('ocCam').value) return;
    const r = await fetch('/api/obscircle/shot?camera=' + encodeURIComponent(q('ocCam').value)).then(x => x.json()).catch(() => ({}));
    if (r.image && box.isConnected) q('ocImg').src = r.image;
  };
  const apply = async () => {
    const r = await api('POST', '/api/obscircle', val()).catch(e => ({ error: e.message }));
    if (!box.isConnected) return;
    if (r.error) { q('ocMsg').textContent = r.error; return; }
    made = true; S.settings.obsScenes = { ...(S.settings.obsScenes || {}), base: r.base, circle: r.scene };
    for (const [id, v] of [['obsBase', r.base], ['obsCircle', r.scene]]) {
      const el = document.getElementById(id); if (!el) continue;
      if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) el.add(new Option(v, v));
      el.value = v;
    }
    q('ocMsg').textContent = r.imgMode === 'circle' ? '맞췄습니다 — OBS의 「라온 사람 원」 장면을 확인해 보세요' : '맞췄습니다 — 원이 나오게 하려면 자막 스타일의 그림 보내기를 「화면 가득 + 사람 원」으로 바꾸세요';
  };
  q('ocImg').onload = ring;
  q('ocCam').onchange = () => { q('ocImg').removeAttribute('src'); ring(); shot(); if (made) apply(); };
  for (const id of ['ocZoom', 'ocX', 'ocY']) q(id).oninput = () => { ring(); clearTimeout(timer); if (made) timer = setTimeout(apply, 300); };
  q('ocShot').onclick = shot; q('ocGo').onclick = apply;
  const sel = document.getElementById('obsBase');
  if (sel) sel.onchange = () => { if (box.isConnected) obsCircleBox(box); };
  shot();
}

// OBS 안내
function sceneField(id, cur = '') {
  const list = obsInfo?.scenes || [];
  if (!list.length) return `<input id="${id}" value="${esc(cur)}" placeholder="OBS 장면 이름 그대로">`;
  const all = cur && !list.includes(cur) ? [cur, ...list] : list;
  return `<select id="${id}"><option value="">고르세요</option>${all.map(n => `<option ${n === cur ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
}
document.addEventListener('obsinfo', () => { if (dlg.open && $('#obsPipBox')) openOBS(); });
function openOBS() {
  // 주소: ① 같은 컴퓨터 localhost(바뀌지 않음) ② 컴퓨터 이름(공유기가 바뀌어도 그대로) ③ 숫자(바뀔 수 있음)
  const urls = [
    [`http://localhost:${S.port}/overlay`, '같은 컴퓨터의 OBS — 늘 이 주소 (추천)'],
    ...(S.host ? [[`http://${S.host}:${S.port}/overlay`, '다른 컴퓨터의 OBS — 공유기가 다시 켜져도 그대로']] : []),
    ...S.lan.map(ip => [`http://${ip}:${S.port}/overlay`, '숫자 주소 — 공유기가 다시 켜지면 바뀔 수 있음']),
  ];
  const EN = I18N.lang === 'en';
  openDlg(`
    <div class="dlg-head"><h3>🎥 OBS에 자막 얹기</h3><button class="icon" data-x>✕</button></div>
    ${EN ? `<p>In OBS on the streaming computer (Mac/Windows), add <b>Sources ＋ → Browser</b> and enter the address below. Width <b>1920</b>, height <b>1080</b>.
    Put it <b>above</b> the camera source and only the captions are overlaid, transparently. (No capture card or NDI plugin needed.)</p>`
    : `<p>방송 PC(맥/윈도우)의 OBS에서 <b>소스 ＋ → 브라우저</b>를 추가하고 아래 주소를 넣으세요. 너비 <b>1920</b>, 높이 <b>1080</b>.
    카메라 소스 <b>위에</b> 두면 자막만 투명하게 얹힙니다. (캡처 장비·NDI 플러그인 필요 없음)</p>`}
    ${urls.map(([u, n], i) => `<div class="small ${i ? 'muted' : ''}" style="margin:8px 0 2px">${i ? '' : '⭐ '}<span>${n}</span></div><div class="copy row"><input readonly value="${u}"><button class="btn" data-copy="${u}">복사</button></div>`).join('')}
    <p class="muted small">
    ${EN ? '· The streaming computer and this one must be on the same network. Allow it if the firewall asks.' : `· 방송 PC와 이 ${PC}은 같은 공유기(네트워크)에 있어야 합니다. 방화벽이 묻으면 "허용"을 누르세요.`}<br>
    ${EN ? '· Web editor (weekday prep):' : '· 웹 편집기(주중 준비):'} <code>${S.host || S.lan[0] ? `http://${S.host || S.lan[0]}:${S.port}/editor` : '-'}</code> · PIN <b>${esc(S.settings.pin || '')}</b> ${EN ? '(change in ⚙︎ Settings)' : '(⚙︎ 설정에서 변경)'}</p>
    <h4 style="margin:18px 0 6px">🔄 방송 자막이 멈췄거나 옛 화면일 때</h4>
    <div class="notebox">
      <div class="row" style="margin:0"><button class="btn" id="obsRefresh">🔄 OBS 자막 새로고침</button><span id="obsRefMsg" class="muted small"></span></div>
      <p class="small" style="margin:6px 0">열려 있는 방송 자막 화면을 새로고침합니다. OBS를 라온예배송출보다 먼저 켜서 자막이 멈춰 있을 때는 아래 <b>자동 새로고침</b>을 켜 두세요.</p>
      <label class="small"><input type="checkbox" id="owOn" ${S.settings.obsWs?.on ? 'checked' : ''}> OBS와 연결되면 자동으로 자막 새로고침 (OBS WebSocket)</label>
      <div class="row wrap" style="margin:6px 0 0"><span class="small">포트</span><input id="owPort" value="${esc(S.settings.obsWs?.port || 4455)}" style="width:80px">
        <span class="small">비밀번호</span><input id="owPw" type="password" autocomplete="off" placeholder="${S.settings.obsWs?.hasPw ? '저장됨 (바꿀 때만 입력)' : 'OBS 서버 비밀번호'}" style="width:200px">
        <button class="btn sm" id="owSave">저장</button></div>
      <p class="small" style="margin:6px 0 0">상태: <span id="owState">${obsWsText(S.settings.obsWs)}</span></p>
      <p class="muted small" style="margin:4px 0 0">OBS 메뉴 <b>도구 → WebSocket 서버 설정</b> → <b>WebSocket 서버 사용</b> 체크 → [연결 정보 표시]의 <b>서버 비밀번호</b>를 위에 붙여 넣고 저장하세요. 이 프로그램의 자막 소스만 새로고침하고, 다른 소스·장면·방송은 건드리지 않습니다. (OBS 28 이상)</p>
    </div>
    <h4 style="margin:18px 0 6px">⏺ 방송하면서 이 컴퓨터에도 녹화</h4>
    <div class="notebox"><label class="small"><input type="checkbox" id="arOn" ${S.settings.autoRecord?.on ? 'checked' : ''}> OBS에서 방송을 시작하면 녹화도 켜고, 방송이 끝나면 녹화도 끕니다</label>
      <p class="muted small" style="margin:4px 0 0">인터넷이 끊겨도 예배 영상 전체가 OBS 녹화 폴더(OBS 설정 → 출력 → 녹화 경로)에 남습니다. 녹화를 손으로 끄면 그 방송 동안은 다시 켜지 않습니다. 1시간에 2~4GB 쯤 듭니다. (OBS 자동 연결이 켜져 있어야 합니다)</p></div>
    <h4 style="margin:18px 0 6px">🎤 음악이 방송에 나갈 때 마이크 잠시 끄기</h4>
    <div class="notebox" id="mmBox"><span class="muted small">불러오는 중…</span></div>
    <h4 id="obsPipBox" style="margin:18px 0 6px">👤 그림·악보·PPT를 보낼 때 오른쪽 아래에 사람 화면 (선택)</h4>
    <div class="notebox">${EN ? 'Status:' : '상태:'} ${!obsInfo ? '<span class="muted">OBS 자막 소스가 아직 연결되지 않았습니다</span>'
      : obsInfo.level >= 4 ? '<span class="ok">OBS 장면 전환 가능</span>' : obsInfo.level >= 0 ? '<span class="warn">OBS 권한이 부족합니다 — 아래 3번을 해 주세요</span>' : '<span class="warn">이 OBS는 장면 전환을 지원하지 않습니다 (OBS 28 이상 필요)</span>'}
      ${EN ? `<p class="small" style="margin:6px 0 4px"><b>What is this?</b> When a picture (score, PPT) goes to YouTube it fills the stream, so viewers can't see the preacher. Set this up and <b>while a picture is on, the camera shows small in the lower right</b>; when text captions return, the stream goes back to normal. (Optional)</p>
      <div style="display:flex;gap:14px;align-items:center;margin:6px 0 8px;flex-wrap:wrap">
        <div style="text-align:center"><div style="width:150px;height:84px;border-radius:6px;background:#3b4a63;color:#fff;position:relative;font-size:12px;display:flex;align-items:center;justify-content:center">📷 Camera<div style="position:absolute;left:8px;right:8px;bottom:6px;background:rgba(11,29,58,.85);border-radius:3px;font-size:10px;padding:2px">caption bar</div></div><div class="small muted">Text captions</div></div>
        <div style="font-size:20px">→</div>
        <div style="text-align:center"><div style="width:150px;height:84px;border-radius:6px;background:#f3ead6;color:#5a4320;position:relative;font-size:12px;display:flex;align-items:center;justify-content:center">📄 Sermon PPT<div style="position:absolute;right:6px;bottom:6px;width:44px;height:28px;background:#3b4a63;border:2px solid #fff;border-radius:3px;color:#fff;font-size:9px;display:flex;align-items:center;justify-content:center">📷</div></div><div class="small muted">When a picture goes out</div></div></div>
      <ol>
        <li><b>Keep your current scene</b> — e.g. <b>Worship</b> (camera with this caption source on top).</li>
        <li><b>Make one more scene in OBS</b> — e.g. <b>Worship-Picture</b>. Sources ＋ → Browser → <b>Add Existing Source</b> to add the same caption source, then add the camera with <b>Add Existing Source</b> <b>above</b> it, small in the lower right.</li>
        <li><b>Allow scene switching</b> — in OBS double-click the caption source → <b>Page permissions</b> → <b>Advanced access to OBS</b>.</li>
        <li><b>Type both scene names below exactly as in OBS and press [Save scenes]</b> — 'Normal scene': Worship, 'Camera scene': Worship-Picture.</li>
      </ol>
      <p class="small muted" style="margin:4px 0 0">The 👤 Camera only (P) button on the main screen sends just the camera instead of the picture.</p>
      <details style="margin-top:6px"><summary class="small">⭕ Camera circle — a round hole instead of a box (optional)</summary>
        <p class="small" style="margin:4px 0 0">With Send pictures set to 'Full screen + camera circle', the camera shows through a round hole in the picture. For the face to fill the circle, make one more scene (e.g. <b>Worship-Circle</b>) with the caption source on top and the camera <b>below</b> it, shrunk so the face sits in the circle, and type it in 'Camera circle scene' below.</p><div id="ocBox" class="small" style="margin-top:6px"></div><p class="muted small" style="margin:4px 0 0">With OBS WebSocket connected, the button above builds the circle scene for you.</p></details></div>`
      : `<p class="small" style="margin:6px 0 4px"><b>무엇을 하나요?</b> 악보·PPT 같은 그림을 유튜브에 보내면 그림이 화면을 꽉 채워 설교자가 안 보입니다. 이것을 해 두면 <b>그림이 나가는 동안에만 오른쪽 아래에 카메라가 작게</b> 함께 나가고, 글자 자막으로 돌아오면 원래 화면으로 돌아갑니다. (안 써도 됩니다)</p>
      <div style="display:flex;gap:14px;align-items:center;margin:6px 0 8px;flex-wrap:wrap">
        <div style="text-align:center"><div style="width:150px;height:84px;border-radius:6px;background:#3b4a63;color:#fff;position:relative;font-size:12px;display:flex;align-items:center;justify-content:center">📷 카메라<div style="position:absolute;left:8px;right:8px;bottom:6px;background:rgba(11,29,58,.85);border-radius:3px;font-size:10px;padding:2px">자막 바</div></div><div class="small muted">글자 자막일 때</div></div>
        <div style="font-size:20px">→</div>
        <div style="text-align:center"><div style="width:150px;height:84px;border-radius:6px;background:#f3ead6;color:#5a4320;position:relative;font-size:12px;display:flex;align-items:center;justify-content:center">📄 설교 PPT<div style="position:absolute;right:6px;bottom:6px;width:44px;height:28px;background:#3b4a63;border:2px solid #fff;border-radius:3px;color:#fff;font-size:9px;display:flex;align-items:center;justify-content:center">📷</div></div><div class="small muted">그림·PPT가 나갈 때</div></div></div>
      <ol>
        <li><b>지금 장면은 그대로 둡니다</b> — 예: 「<b>예배</b>」 (카메라 위에 이 자막 소스)</li>
        <li><b>OBS에서 장면을 하나 더 만듭니다</b> — 예: 「<b>예배-그림</b>」. 소스 ＋ → 브라우저 → <b>기존 소스 추가</b>로 지금 쓰는 자막 소스를 넣고, 카메라도 <b>기존 소스 추가</b>로 그 <b>위에</b> 넣어 오른쪽 아래에 작게 놓습니다.</li>
        <li><b>장면을 바꿀 수 있게 허락합니다</b> — OBS에서 자막 소스를 두 번 눌러 <b>페이지 권한</b>을 <b>고급 접근 권한</b>으로 바꿉니다.</li>
        <li><b>아래 칸에 두 장면 이름을 OBS와 똑같이 적고 [장면 저장]</b> — 「평소 장면」에 예배, 「사람 화면 장면」에 예배-그림.</li>
      </ol>
      <p class="small muted" style="margin:4px 0 0">운영 화면의 👤 사람 화면(P) 단추는 그림 대신 카메라만 보내는 단추입니다.</p>
      <details style="margin-top:6px"><summary class="small">⭕ 사람 원 — 네모 대신 동그란 구멍으로 (선택)</summary>
        <p class="small" style="margin:4px 0 0">그림 보내기를 '화면 가득 + 사람 원'으로 하면 그림 가운데 동그란 구멍으로 카메라가 보입니다. 아래에서 <b>[⭕ 원 장면 만들기]</b>를 누르면 카메라를 원 자리에 맞춘 OBS 장면 「라온 사람 원」을 대신 만들어 줍니다. 원의 크기·자리를 바꾸면 카메라도 따라갑니다. 평소 장면은 바꾸지 않습니다.</p>
        <div id="ocBox" class="small" style="margin-top:6px"></div>
        <p class="muted small" style="margin:4px 0 0">OBS가 다른 컴퓨터에 있으면 손으로 만듭니다: 장면을 하나 더 만들어(예: <b>예배-원</b>) 자막 소스를 맨 위, 카메라를 그 <b>아래</b>에 두고 얼굴이 원 자리에 오도록 줄인 뒤 아래 '사람 원 장면'에 적으세요.</p></details></div>`}
    <div class="form" style="margin-top:8px">
      <label>평소 장면</label>${sceneField('obsBase', S.settings.obsScenes?.base)}
      <label>사람 화면 장면</label>${sceneField('obsPip', S.settings.obsScenes?.pip)}
      <label>사람 원 장면</label>${sceneField('obsCircle', S.settings.obsScenes?.circle)}
    </div>
    <div class="dlg-foot"><button class="btn" data-x>닫기</button><button class="btn primary" id="obsSave">장면 저장</button></div>`);
  $('#dlgBody').querySelector('#obsSave').onclick = async () => {
    await api('PUT', '/api/settings', { obsScenes: { base: $('#obsBase').value.trim(), pip: $('#obsPip').value.trim(), circle: $('#obsCircle').value.trim() } });
    toast('저장했습니다'); closeDlg();
  };
  const D = $('#dlgBody');
  if (D.querySelector('#ocBox')) obsCircleBox(D.querySelector('#ocBox'));
  D.querySelector('#obsRefresh').onclick = async () => {
    const r = await api('POST', '/api/obs/refresh').catch(e => ({ obs: { ok: false, error: e.message } }));
    const o = r.obs;
    D.querySelector('#obsRefMsg').textContent = !o ? '열려 있는 자막 화면에 새로고침 신호를 보냈습니다'
      : o.ok ? (o.refreshed.length ? 'OBS에서 새로고침했습니다: ' + o.refreshed.join(', ') : 'OBS에 이 프로그램의 자막 소스가 없습니다 (주소를 확인하세요)')
      : 'OBS에 보내지 못했습니다: ' + o.error;
  };
  // 🎤 음악 나갈 때 마이크 끄기: OBS 의 마이크(오디오 입력) 소스 중 고른 것만
  const mmDraw = async () => {
    const box = D.querySelector('#mmBox'); if (!box) return;
    let m; try { m = await api('GET', '/api/micmute'); } catch (e) { box.innerHTML = `<span class="warn">${esc(e.message || '')}</span>`; return; }
    const pick = n => !m.names || m.names.includes(n);
    box.innerHTML = `<label class="small"><input type="checkbox" id="mmOn" ${m.on ? 'checked' : ''}> 유튜브·내 영상 소리가 방송(OBS)에 나가는 동안 아래 마이크를 끄고, 끝나면 다시 켭니다</label>
      <div id="mmList" style="margin:6px 0 0">${m.mics ? (m.mics.length ? m.mics.map(n => `<label class="small" style="display:inline-flex;gap:4px;margin:2px 12px 2px 0"><input type="checkbox" data-mic="${esc(n)}" ${pick(n) ? 'checked' : ''}>${esc(n)}</label>`).join('')
        : '<span class="muted small">OBS에 마이크(오디오 입력) 소스가 없습니다</span>') : `<span class="muted small">${esc(m.error || '')}</span>`}</div>
      <div class="row" style="margin:6px 0 0"><button class="btn sm" id="mmSave">저장</button><span class="muted small">${m.muted?.length ? '지금 끈 마이크: ' + esc(m.muted.join(', ')) : ''}</span></div>
      <p class="muted small" style="margin:4px 0 0">OBS 안의 방송 소리만 끕니다. 교회 스피커·믹서는 그대로입니다. 원래 꺼져 있던 마이크는 건드리지 않습니다. 데스크톱 오디오(음악 소리)는 끄지 않습니다.</p>`;
    box.querySelector('#mmSave').onclick = async () => {
      const boxes = [...box.querySelectorAll('[data-mic]')];
      const names = boxes.length && boxes.some(b => !b.checked) ? boxes.filter(b => b.checked).map(b => b.dataset.mic) : null;   // 모두 고르면 '모든 마이크'(나중에 생긴 마이크도)
      try { await api('PUT', '/api/micmute', { on: box.querySelector('#mmOn').checked, ...(boxes.length ? { names } : {}) }); toast('저장했습니다'); mmDraw(); }
      catch (e) { toast(e.message || '저장하지 못했습니다'); }
    };
  };
  mmDraw();
  D.querySelector('#arOn').onchange = async e => { try { await api('PUT', '/api/autorec', { on: e.target.checked }); S.settings.autoRecord = { on: e.target.checked }; toast(e.target.checked ? '방송하면 녹화도 켭니다' : '방송 녹화 함께 켜기를 껐습니다'); } catch (err) { toast(err.message || '저장하지 못했습니다'); } };
  D.querySelector('#owSave').onclick = async () => {
    const b = { on: D.querySelector('#owOn').checked, port: D.querySelector('#owPort').value.trim() };
    const pw = D.querySelector('#owPw').value; if (pw) b.pw = pw;
    try { S.settings.obsWs = await api('PUT', '/api/obsws', b); D.querySelector('#owPw').value = ''; D.querySelector('#owState').innerHTML = obsWsText(S.settings.obsWs); toast('저장했습니다'); }
    catch (e) { toast(e.message || '저장하지 못했습니다'); }
  };
  D.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('복사했습니다'); });
  D.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
}

// 📜 말씀 배경: 🎨 자막 스타일 → 말씀 탭 설정(기본 두루마리) · ＋ 성경 창은 지난번 고른 쪽
const bibleScrollDefault = () => S.style?.byType?.bible?.main?.scroll === true;   // 기본은 두루마리 없음
function bibleScrollPick() { let v = null; try { v = localStorage.getItem('wc-bible-scroll'); } catch {} return v === 'on' || v === 'off' ? v : (bibleScrollDefault() ? 'on' : 'off'); }

// ✋ 글상자: 상자 가운데를 끌면 글자 자리, 모서리를 끌면 상자 크기(줄바꿈이 달라짐, 글자 크기는 그대로). 화면에 대한 % 로 슬라이드에 저장(tbox)
const canTbox = s => !!String(s.text || '').trim() && !s.html && !s.htmlFile && !s.elements?.length;
function openTextBox(it, s) {
  const many = item(it.id).slides.filter(canTbox).length;
  let box = WC.tboxOf(s), shown = box && { ...box };   // box: 저장할 값(null = 원래 자리) · shown: 점선 상자
  let changed = false;
  const body = openDlg(`
    <div class="dlg-head"><h3>✋ 글상자 — 글자 자리</h3><button class="icon" data-x>✕</button></div>
    <p class="muted small" style="margin:0 0 8px">상자 가운데를 끌면 글자가 옮겨지고, 모서리를 끌면 상자 크기가 바뀝니다(줄바꿈이 달라지고 글자 크기는 그대로). 이 슬라이드만 바뀌며 예배당 화면에 적용됩니다. 방송 자막 바는 그대로입니다.</p>
    <div class="rz-stage"><div class="wc-screen rz-scr"></div><div class="rz-box" title="끌어서 옮기기"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>
    <p class="small" id="tbWarn" hidden style="color:#ffb020;margin:6px 0 0">글이 상자보다 깁니다. 상자를 더 크게 해 주세요.</p>
    <div class="dlg-foot"><button class="btn" id="tbReset">원래대로</button><div class="grow"></div><button class="btn" data-x>취소</button>${many > 1 ? `<button class="btn" id="tbAll" title="이 자료의 글자 장 ${many}장 모두 같은 자리로 저장합니다">모든 장에 같게 (${many}장)</button>` : ''}<button class="btn primary" id="tbSave">${many > 1 ? '이 장만 저장' : '저장'}</button></div>`);
  const scr = body.querySelector('.rz-scr'), bx = body.querySelector('.rz-box'), stage = body.querySelector('.rz-stage');
  const r1 = v => Math.round(v * 10) / 10;
  // 글자(와 구절 표시)가 실제로 차지하는 자리 — 화면에 대한 %
  const inkOf = root => {
    const sc = root.getBoundingClientRect(), rects = [];
    root.querySelectorAll('.wc-text-main, .wc-ref').forEach(el => { const r = document.createRange(); r.selectNodeContents(el); rects.push(...r.getClientRects()); });
    const rs = rects.filter(r => r.width && r.height); if (!rs.length || !sc.width) return null;
    const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top)), rr = Math.max(...rs.map(r => r.right)), b = Math.max(...rs.map(r => r.bottom));
    return { x: (l - sc.left) / sc.width * 100, y: (t - sc.top) / sc.height * 100, w: (rr - l) / sc.width * 100, h: (b - t) / sc.height * 100 };
  };
  const tooLong = (x, b) => {   // 그 상자에 넣으면 글이 넘치는지 (화면 밖에서 그려 재 봄)
    const d = document.createElement('div'); d.className = 'wc-screen'; d.style.cssText = 'position:absolute;left:0;top:0;width:100%;visibility:hidden';
    stage.appendChild(d); WC.thumb(d, { ...x, tbox: b }, S.style, it); const ink = inkOf(d); d.remove();
    return !!ink && (ink.h > b.h + 1 || ink.w > b.w + 1);
  };
  const paint = () => {
    WC.thumb(scr, { ...s, tbox: box || undefined }, S.style, it);
    if (shown) Object.assign(bx.style, { left: shown.x + '%', top: shown.y + '%', width: shown.w + '%', height: shown.h + '%' });
    body.querySelector('#tbWarn').hidden = !(box && tooLong(s, box));
  };
  // 처음 상자: 지금 글자가 있는 자리에 약간 여유를 둠 (열기만 해서는 아무것도 바뀌지 않음)
  const measure = () => {
    const wrap = scr.querySelector('.wc-scrollwrap');
    let m = null;
    if (wrap) { const a = scr.getBoundingClientRect(), b = wrap.getBoundingClientRect(); m = { x: (b.left - a.left) / a.width * 100, y: (b.top - a.top) / a.height * 100, w: b.width / a.width * 100, h: b.height / a.height * 100 }; }
    else { const k = inkOf(scr); if (k) m = { x: k.x - 1.5, y: k.y - 2, w: k.w + 3, h: k.h + 4 }; }
    m = m || { x: 6, y: 7, w: 88, h: 86 };
    const w = Math.min(100, Math.max(10, m.w)), h = Math.min(100, Math.max(8, m.h));
    return { x: r1(Math.min(100 - w, Math.max(0, m.x))), y: r1(Math.min(100 - h, Math.max(0, m.y))), w: r1(w), h: r1(h) };
  };
  const fit = () => { if (!box) { shown = measure(); } paint(); };
  paint(); fit(); document.fonts.ready.then(fit);
  let drag = null;
  bx.addEventListener('pointerdown', e => {
    e.preventDefault(); if (!shown) return;
    drag = { h: e.target.dataset.h || 'move', x0: e.clientX, y0: e.clientY, b0: { ...shown }, r: stage.getBoundingClientRect() };
    try { bx.setPointerCapture(e.pointerId); } catch {}
  });
  const move = e => {
    if (!drag) return;
    const { h, b0, r } = drag, dx = (e.clientX - drag.x0) / r.width * 100, dy = (e.clientY - drag.y0) / r.height * 100;
    if (!dx && !dy) return;
    const cl = (v, lo, hi) => r1(Math.min(hi, Math.max(lo, v)));
    if (h === 'move') shown = { ...b0, x: cl(b0.x + dx, 0, 100 - b0.w), y: cl(b0.y + dy, 0, 100 - b0.h) };
    else {
      const x1 = h.includes('w') ? cl(b0.x + dx, 0, b0.x + b0.w - 10) : b0.x, y1 = h.includes('n') ? cl(b0.y + dy, 0, b0.y + b0.h - 8) : b0.y;
      const x2 = h.includes('e') ? cl(b0.x + b0.w + dx, b0.x + 10, 100) : b0.x + b0.w, y2 = h.includes('s') ? cl(b0.y + b0.h + dy, b0.y + 8, 100) : b0.y + b0.h;
      shown = { x: x1, y: y1, w: r1(x2 - x1), h: r1(y2 - y1) };
    }
    box = { ...shown }; changed = true; paint();
  };
  const up = () => { drag = null; };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  const done = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); closeDlg(); };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = done));
  body.querySelector('#tbReset').onclick = () => { box = null; shown = null; changed = true; paint(); fit(); };
  const save = async all => {
    if (!changed && !(all && box)) return done();
    let long = 0;
    const slides = item(it.id).slides.map((x, i) => {
      if (all ? !canTbox(x) : x.id !== s.id) return x;
      const { tbox: _old, ...rest } = x;
      if (box && all && tooLong(x, box)) long = long || i + 1;
      return box ? { ...rest, tbox: box } : rest;
    });
    try {
      await api('PUT', '/api/items/' + it.id, { slides }); done();
      toast(long ? `저장했습니다. ${long}번 장은 글이 상자보다 깁니다` : box ? (all ? `글자 장 ${many}장 모두 같은 자리로 저장했습니다` : '글자 자리를 저장했습니다') : '글자를 원래 자리로 되돌렸습니다');
    } catch (e) { toast(e.message || '저장하지 못했습니다'); }
  };
  body.querySelector('#tbSave').onclick = () => save(false);
  const allBtn = body.querySelector('#tbAll'); if (allBtn) allBtn.onclick = () => save(true);
}

// ⤡ 그림 크기·자리: 모서리를 끌면 크기(비율 그대로, Shift 는 자유롭게), 가운데를 끌면 자리. 화면에 대한 % 로 슬라이드에 저장(box)
const canResize = s => !!(s.img || s.bg) && !s.html && !s.htmlFile && !s.elements?.length;   // 그림(PPT 그림·악보·사진·추가 그림)이 있는 장
const resizeDef = s => s.img ? { x: 5, y: 5, w: 90, h: 90 } : { x: 0, y: 0, w: 100, h: 100 };
function openResize(it, s) {
  const def = resizeDef(s);
  const many = item(it.id).slides.filter(canResize).length;   // 이 자료에서 크기를 바꿀 수 있는 장 수
  let box = { ...(WC.boxOf(s) || def) };
  // 🖼 둘레 배경: 처음 줄일 때는 지난번에 고른 것(처음이면 자료실의 첫 영상·사진)이 저절로
  let around = s.around !== undefined ? (s.around || '') : null;
  const body = openDlg(`
    <div class="dlg-head"><h3>⤡ 그림 크기·자리</h3><button class="icon" data-x>✕</button></div>
    <p class="muted small" style="margin:0 0 8px">그림의 모서리를 끌면 크기(비율 그대로 · Shift 를 누르면 자유롭게), 가운데를 끌면 자리가 바뀝니다. 저장하면 예배당 화면과 방송(그림 그대로 보낼 때)에 같이 적용됩니다.</p>
    <div class="rz-stage"><div class="wc-screen rz-scr"></div><div class="rz-box" title="끌어서 옮기기"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>
    <div class="row" style="margin-top:8px"><button class="btn sm" data-p="100">꽉 차게</button><button class="btn sm" data-p="80">80%</button><button class="btn sm" data-p="60">60%</button><button class="btn sm" data-p="40">40%</button><label class="small" title="크기를 숫자로 정확히 (예: 57) — 다른 자료의 그림과 똑같이 맞출 때">직접 <input type="number" id="rzPct" min="5" max="100" step="1" style="width:64px;padding:3px 6px">%</label><span class="muted small" id="rzInfo"></span></div>
    <div class="row" style="margin-top:6px"${s.img ? ' hidden' : ''}><label class="small">🖼 줄인 그림 둘레 배경 <select id="rzAround"><option value="">없음 (검정)</option></select></label>
      <span class="muted small">미디어 배경을 따로 띄우면 그것이 먼저 보입니다</span></div>
    <div class="dlg-foot"><button class="btn" id="rzReset">원래대로</button><div class="grow"></div><button class="btn" data-x>취소</button>${many > 1 ? `<button class="btn" id="rzAll" title="이 자료의 그림 장 ${many}장 모두 같은 크기·자리로 저장합니다">모든 장에 같게 (${many}장)</button>` : ''}<button class="btn primary" id="rzSave">${many > 1 ? '이 장만 저장' : '저장'}</button></div>`);
  const scr = body.querySelector('.rz-scr'), bx = body.querySelector('.rz-box'), stage = body.querySelector('.rz-stage'), info = body.querySelector('#rzInfo');
  const r1 = v => Math.round(v * 10) / 10;
  const paint = () => {
    WC.thumb(scr, { ...s, box, around: around || undefined }, S.style, it, true);
    Object.assign(bx.style, { left: box.x + '%', top: box.y + '%', width: box.w + '%', height: box.h + '%' });
    info.textContent = `가로 ${Math.round(box.w)}% · 세로 ${Math.round(box.h)}%`;
    const pc = body.querySelector('#rzPct'); if (pc && document.activeElement !== pc) pc.value = Math.round(box.w);
  };
  let drag = null;
  bx.addEventListener('pointerdown', e => {
    e.preventDefault();
    drag = { h: e.target.dataset.h || 'move', x0: e.clientX, y0: e.clientY, b0: { ...box }, r: stage.getBoundingClientRect() };
    try { bx.setPointerCapture(e.pointerId); } catch {}
  });
  const move = e => {
    if (!drag) return;
    const { h, b0, r } = drag, dx = (e.clientX - drag.x0) / r.width * 100, dy = (e.clientY - drag.y0) / r.height * 100;
    if (h === 'move') { box = { ...b0, x: r1(Math.min(95, Math.max(-b0.w + 5, b0.x + dx))), y: r1(Math.min(95, Math.max(-b0.h + 5, b0.y + dy))) }; return paint(); }
    let w = b0.w + (h.includes('e') ? dx : -dx), hh = b0.h + (h.includes('s') ? dy : -dy);
    if (!e.shiftKey) { const k = Math.abs(w / b0.w - 1) >= Math.abs(hh / b0.h - 1) ? w / b0.w : hh / b0.h; w = b0.w * k; hh = b0.h * k; }   // 비율 그대로 (더 많이 끈 쪽을 따름)
    w = Math.max(5, Math.min(300, w)); hh = Math.max(5, Math.min(300, hh));
    box = { w: r1(w), h: r1(hh), x: r1(h.includes('w') ? b0.x + b0.w - w : b0.x), y: r1(h.includes('n') ? b0.y + b0.h - hh : b0.y) };
    paint();
  };
  const up = () => { drag = null; };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  body.querySelectorAll('[data-p]').forEach(b => (b.onclick = () => { const p = +b.dataset.p; box = { x: (100 - p) / 2, y: (100 - p) / 2, w: p, h: p }; paint(); }));
  // % 직접 넣기 (사용자 의견: 57%처럼 다른 자료와 똑같이 맞추기 어려움) — 가로 크기 기준, 비율·가운데 자리 그대로
  body.querySelector('#rzPct').addEventListener('input', e => {
    const p = Number(e.target.value); if (!Number.isFinite(p) || p < 5 || p > 100) return;
    const k = p / (box.w || 100), h = Math.min(100, box.h * k), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    box = { x: Math.min(100 - p, Math.max(0, cx - p / 2)), y: Math.min(100 - h, Math.max(0, cy - h / 2)), w: p, h };
    paint();
  });
  body.querySelector('#rzReset').onclick = () => { box = { ...def }; paint(); };
  const arSel = body.querySelector('#rzAround');
  api('GET', '/api/media').then(files => {
    const pics = files.filter(f => /\.(png|jpe?g|webp|gif|mp4|mov|m4v|webm)$/i.test(f.url));
    if (around === null) {   // 아직 정한 적 없는 장
      let last = null; try { last = localStorage.getItem('wc-rz-around'); } catch {}
      around = last !== null && (last === '' || pics.some(f => f.url === last)) ? last
        : (pics.find(f => /\.(mp4|mov|m4v|webm)$/i.test(f.url)) || pics[0])?.url || '';
    }
    arSel.insertAdjacentHTML('beforeend', pics.map(f => `<option value="${esc(f.url)}">${esc(f.name)}</option>`).join(''));
    if (around && !pics.some(f => f.url === around)) arSel.insertAdjacentHTML('beforeend', `<option value="${esc(around)}">${esc(around.split('/').pop())}</option>`);
    arSel.value = around; paint();
  }).catch(() => { if (around === null) around = ''; });
  arSel.onchange = () => { around = arSel.value; try { localStorage.setItem('wc-rz-around', around); } catch {} paint(); };
  const done = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); closeDlg(); };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = done));
  // all: 이 자료의 그림 장 모두에 같은 크기·자리 (PPT 를 통째로 줄이거나 옮길 때). 장마다 원래 크기와 같으면 크기 정보를 뺌
  const save = async all => {
    const same = ['x', 'y', 'w', 'h'].every(k => Math.abs(box[k] - def[k]) < 0.05);
    const slides = item(it.id).slides.map(x => {
      if (all ? !canResize(x) : x.id !== s.id) return x;
      const { box: _old, around: _a, ...rest } = x, d = resizeDef(x);
      return ['x', 'y', 'w', 'h'].every(k => Math.abs(box[k] - d[k]) < 0.05) ? rest
        : { ...rest, box: { x: r1(box.x), y: r1(box.y), w: r1(box.w), h: r1(box.h) }, ...(x.img ? {} : { around: around || '' }) };
    });
    try {
      await api('PUT', '/api/items/' + it.id, { slides }); done();
      toast(all ? (same ? `그림 ${many}장을 모두 원래 크기로 되돌렸습니다` : `그림 ${many}장 모두 같은 크기·자리로 저장했습니다`) : same ? '그림을 원래 크기로 되돌렸습니다' : '그림 크기·자리를 저장했습니다');
    } catch (e) { toast(e.message || '저장하지 못했습니다'); }
  };
  body.querySelector('#rzSave').onclick = () => save(false);
  const allBtn = body.querySelector('#rzAll'); if (allBtn) allBtn.onclick = () => save(true);
  paint();
}

// 🚦 방송 전 점검: 초록(좋음)·노랑(확인)·빨강(문제) — 살펴보기만 하고 아무것도 바꾸지 않음
async function openPrecheck() {
  const body = openDlg(`
    <div class="dlg-head"><h3>🚦 방송 전 점검</h3><button class="icon" data-x>✕</button></div>
    <div id="pcSum" class="pc-sum muted">살펴보는 중… (몇 초 걸립니다)</div>
    <div id="pcList" class="pc-list"></div>
    <p class="small" style="margin:8px 0 0"><a href="/help" target="_blank" rel="noopener">🖼 연결이 안 될 때 (그림 안내) 열기</a></p>
    <p class="muted small" style="margin:8px 0 0">살펴보기만 하고 OBS 방송·녹화는 켜거나 끄지 않습니다. 인터넷 업로드 속도는 OBS 설정 → 방송 → '대역폭 테스트'로 확인할 수 있습니다.</p>
    <div class="dlg-foot"><button class="btn" id="pcAgain">↻ 다시 점검</button><div class="grow"></div><button class="btn primary" data-x>닫기</button></div>`);
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  const SUM = { ok: '🟢 방송할 준비가 되었습니다', warn: '🟡 확인할 것이 있습니다', bad: '🔴 고쳐야 할 것이 있습니다' };
  const run = async () => {
    const sum = body.querySelector('#pcSum'), list = body.querySelector('#pcList');
    sum.className = 'pc-sum muted'; sum.textContent = '살펴보는 중… (몇 초 걸립니다)'; list.innerHTML = '';
    let r; try { r = await api('GET', '/api/precheck'); } catch (e) { sum.textContent = '점검하지 못했습니다: ' + (e.message || ''); return; }
    sum.className = 'pc-sum pc-' + r.level; sum.textContent = SUM[r.level] || '';
    list.innerHTML = r.items.map(x => `<div class="pc-row pc-${x.level}"><span class="pc-dot"></span><div><b>${esc(x.title)}</b> <span>${esc(x.detail)}</span>${x.todo ? `<div class="pc-todo">→ ${esc(x.todo)}</div>` : ''}</div></div>`).join('');
  };
  body.querySelector('#pcAgain').onclick = run;
  run();
}

// ↶ 되돌리기 · ↷ 다시 하기
function showUndo(u) {
  const b = $('#undoBtn'), r = $('#redoBtn'); if (!b || !u) return;
  b.disabled = !u.undo; b.title = u.undo ? `되돌리기: ${u.undoLabel} (⌘Z)` : '되돌릴 것이 없습니다';
  r.disabled = !u.redo; r.title = u.redo ? `다시 하기: ${u.redoLabel} (⌘⇧Z)` : '다시 할 것이 없습니다';
}
async function doUndo(redo) {
  try { const r = await api('POST', redo ? '/api/redo' : '/api/undo'); showUndo(r); toast((redo ? '↷ 다시 했습니다: ' : '↶ 되돌렸습니다: ') + r.label); }
  catch (e) { toast(e.message || (redo ? '다시 할 것이 없습니다' : '되돌릴 것이 없습니다')); }
}

// OBS WebSocket 상태 한 줄
function obsWsText(w) {
  if (!w || !w.on) return `<span class="muted">${'꺼짐'}</span>`;
  if (w.connected) return `<span class="ok">${'✓ OBS와 연결됨'}</span>` + (w.refreshed?.length ? ` <span class="muted small">· ${'새로고침한 자막 소스:'} ${esc(w.refreshed.join(', '))}</span>` : '');
  return `<span class="warn">${'연결 안 됨'}</span>` + (w.error ? ` <span class="muted small">· ${esc(w.error)}</span>` : '') + ` <span class="muted small">${'(10초마다 다시 시도)'}</span>`;
}

// 설정
// 🎨 내 모양 만들기·고치기: 시작할 모양을 고른 뒤 글꼴·색·배경을 바꿔 이름 붙여 저장
function openThemeEditor(key, draft) {
  const mainSt = S.style.main || {};
  const fromBase = base => {
    const t = { ...mainSt, ...(WC.THEMES[base] || {}) };
    return { base, font: t.font || WC.FONTS[0][0], size: +t.size || 6.2, color: t.color || '#ffffff', bg: t.bg || '#000000', bgImg: '',
      motion: t.motion && t.motion !== 'video' ? t.motion : 'none', headline: !!t.headline, headColor: t.headColor || '#ffd76a',
      refColor: t.refColor || '#ffe9a8', lineHeight: +t.lineHeight || 1.45, bold: t.bold !== false, shadow: t.shadow !== false,
      headSize: +t.headSize || 1.2, subSize: +t.subSize || 0.8,
      align: '', valign: '', textY: '' };   // 첫 줄 제목 크기·나머지 줄 크기 (글자 크기의 몇 배)
  };
  const d = draft || (key ? { ...fromBase(S.settings.themes[key].base || ''), ...S.settings.themes[key] } : { name: '', ...fromBase('word') });
  const k = key || 'my_' + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  const motions = Object.entries(WC.MOTIONS).filter(([m]) => m !== 'video');
  const body = openDlg(`
    <div class="dlg-head"><h3>🎨 ${key ? '모양 고치기' : '새 모양 만들기'}</h3><button class="icon" data-x>✕</button></div>
    <div class="two"><div class="form narrow" style="grid-template-columns:96px 1fr">
      <label>이름</label><input id="tmName" maxlength="30" placeholder="예: 우리교회 말씀" value="${esc(d.name || '')}">
      <label>시작할 모양</label><select id="tmBase">${Object.entries(WC.THEMES).map(([b, t]) => `<option value="${b}" ${b === (d.base || '') ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
      <label>글꼴</label><select id="tmFont">${allFonts().map(([f, n]) => `<option value="${esc(f)}" ${f === d.font ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <label>글자 크기</label><input type="range" id="tmSize" min="3" max="12" step="0.1" value="${d.size}">
      <label>줄 간격</label><input type="range" id="tmLh" min="1" max="2.2" step="0.05" value="${d.lineHeight}">
      <label>글자 색</label><div class="row" style="margin:0"><input type="color" id="tmColor" style="width:56px;flex:none" value="${d.color}"><label class="small" style="white-space:nowrap"><input type="checkbox" id="tmBold" ${d.bold ? 'checked' : ''}> 굵게</label><label class="small" style="white-space:nowrap"><input type="checkbox" id="tmShadow" ${d.shadow ? 'checked' : ''}> 그림자</label></div>
      <label>첫 줄 제목</label><div class="row" style="margin:0"><label class="small" style="white-space:nowrap"><input type="checkbox" id="tmHead" ${d.headline ? 'checked' : ''}> 크게·다른 색으로</label><input type="color" id="tmHeadColor" style="width:56px;flex:none" value="${d.headColor}"></div>
      <label>첫 줄 크기</label><div class="row" style="margin:0"><input type="range" id="tmHeadSize" min="0.8" max="2.5" step="0.05" value="${d.headSize}" class="grow"><span class="small" id="tmHeadSizeV" style="width:44px;text-align:right">${Math.round(d.headSize * 100)}%</span></div>
      <label>나머지 줄 크기</label><div class="row" style="margin:0"><input type="range" id="tmSubSize" min="0.4" max="1.2" step="0.05" value="${d.subSize}" class="grow"><span class="small" id="tmSubSizeV" style="width:44px;text-align:right">${Math.round(d.subSize * 100)}%</span></div>
      <label>가로 정렬</label><select id="tmAlign"><option value="">자막 스타일대로</option>${SL_AL.map(([v, t]) => `<option value="${v}" ${v === d.align ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <label>세로 위치</label><select id="tmValign"><option value="">자막 스타일대로</option>${SL_VA.map(([v, t]) => `<option value="${v}" ${v === d.valign ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <label>세로 미세 조정</label><input type="number" id="tmTextY" min="-30" max="30" step="1" placeholder="자막 스타일대로" title="화면 높이의 % (− 위로 · + 아래로)" value="${d.textY === '' || d.textY == null ? '' : +d.textY}">
      <label>성경 장절 색</label><input type="color" id="tmRef" style="width:56px;flex:none" value="${d.refColor}">
      <label>배경 색</label><input type="color" id="tmBg" style="width:56px;flex:none" value="${d.bg}">
      <label>움직이는 배경</label><select id="tmMotion">${motions.map(([m, n]) => `<option value="${m}" ${m === d.motion ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <label>배경 사진·영상</label><div class="row" style="margin:0"><span class="small grow">${d.bgImg ? esc(decodeURIComponent(d.bgImg.split('/').pop())) : '<span class="muted">없음</span>'}</span>
        <button class="btn sm" id="tmImg">미디어에서 고르기</button>${d.bgImg ? '<button class="btn sm" id="tmImgDel">빼기</button>' : ''}</div>
    </div><div><div class="wc-screen pv" id="tmPv"></div><div class="wc-screen pv" id="tmPv2" style="margin-top:8px"></div>
      <p class="muted small">배경 사진·영상을 고르면 움직이는 배경 대신 깔립니다. 슬라이드에 따로 넣은 배경이 있으면 그것이 먼저입니다.</p></div></div>
    <div class="dlg-foot"><button class="btn" data-x>닫기</button><button class="btn primary" id="tmSave">저장</button></div>`);
  const $b = sel => body.querySelector(sel);
  const read = () => Object.assign(d, { name: $b('#tmName').value.trim(), font: $b('#tmFont').value, size: +$b('#tmSize').value, lineHeight: +$b('#tmLh').value,
    color: $b('#tmColor').value, bold: $b('#tmBold').checked, shadow: $b('#tmShadow').checked, headline: $b('#tmHead').checked, headColor: $b('#tmHeadColor').value,
    headSize: +$b('#tmHeadSize').value, subSize: +$b('#tmSubSize').value,
    refColor: $b('#tmRef').value, bg: $b('#tmBg').value, motion: $b('#tmMotion').value,
    align: $b('#tmAlign').value, valign: $b('#tmValign').value, textY: $b('#tmTextY').value === '' ? '' : +$b('#tmTextY').value });
  const draw = () => {
    read();
    $b('#tmHeadSizeV').textContent = Math.round(d.headSize * 100) + '%'; $b('#tmSubSizeV').textContent = Math.round(d.subSize * 100) + '%';
    const prev = S.settings.themes || {};
    WC.setThemes({ ...prev, [k]: { ...d } });
    WC.thumb($b('#tmPv'), { text: '여호와는 나의 목자시니\n내게 부족함이 없으리로다', ref: '시편 23:1' }, S.style, { theme: k });
    WC.thumb($b('#tmPv2'), { text: '교회 소식\n이번 주 수요예배는 저녁 7시 30분입니다' }, S.style, { theme: k });
    WC.setThemes(prev);
  };
  body.querySelectorAll('input,select').forEach(x => (x.oninput = x.onchange = draw));
  $b('#tmBase').onchange = () => { const name = $b('#tmName').value; openThemeEditor(key, { ...fromBase($b('#tmBase').value), name, bgImg: d.bgImg }); };
  $b('#tmImg').onclick = () => { read(); openMediaPicker(url => openThemeEditor(key, { ...d, bgImg: url }), () => openThemeEditor(key, d)); };
  $b('#tmImgDel')?.addEventListener('click', () => { read(); openThemeEditor(key, { ...d, bgImg: '' }); });
  $b('#tmSave').onclick = async () => {
    read();
    if (!d.name) { $b('#tmName').focus(); return toast('모양 이름을 적어 주세요'); }
    try { await api('PUT', '/api/themes/' + k, d); await reload(); toast(`'${d.name}' 모양을 저장했습니다`); openSettings(); } catch {}
  };
  draw();
}
function openSettings() {
  const ls = { ...(S.settings.logoStyle || {}) };
  const POSN = { c: '가운데', tl: '왼쪽 위', tc: '위 가운데', tr: '오른쪽 위', bl: '왼쪽 아래', bc: '아래 가운데', br: '오른쪽 아래' };
  const posSel = (id, cur) => `<select id="${id}">${Object.entries(POSN).map(([k, n]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  const body = openDlg(`
    <div class="dlg-head"><h3>설정</h3><button class="icon" data-x>✕</button></div>
    <div class="row" style="margin:0 0 12px"><b class="small">언어 · Language</b>
      <select id="stLang" style="width:auto"><option value="ko" ${I18N.lang !== 'en' ? 'selected' : ''}>한국어</option><option value="en" ${I18N.lang === 'en' ? 'selected' : ''}>English</option></select></div>
    <div class="form">
      <label>웹 편집기 PIN</label><div class="row"><input id="stPin" value="${esc(S.settings.pin || '')}" maxlength="12" placeholder="6~12자리"><button class="btn" id="stPinSave">저장</button></div>
    </div>
    <h4 style="margin:18px 0 8px">로고</h4><div>
        <div class="row">${S.settings.logo ? `<img src="${esc(S.settings.logo)}" style="height:40px;background:#333;border-radius:4px">` : '<span class="muted">없음</span>'}
          <button class="btn" id="stLogo">로고 선택</button>${S.settings.logo ? '<button class="btn" id="stLogoDel">빼기</button>' : ''}</div>
        <div class="row" style="margin-top:8px"><b class="small">타이틀 로고</b> ${S.settings.titleLogo ? `<img src="${esc(S.settings.titleLogo)}" style="height:26px">` : '<span class="muted">✝ (기본)</span>'}
          <button class="btn sm" id="stTitleLogo">고르기</button>${S.settings.titleLogo ? '<button class="btn sm" id="stTitleLogoOff">✝ 로 되돌리기</button>' : ''}
          <span class="muted small">운영 화면 맨 위 '라온예배송출' 앞에 붙는 작은 로고</span></div>
        ${S.settings.logo ? `<div class="two">
          <div><b class="small">로고 화면 (✝ 로고 버튼 · L 키)</b><div class="form narrow">
            <label>바탕</label><select id="lgSBg" title="'배경 위에 로고만'은 미디어 배경(영상·사진)을 그대로 두고 글자 대신 로고만 띄웁니다">
              <option value="black" ${ls.screenBg !== 'over' ? 'selected' : ''}>검은 바탕</option><option value="over" ${ls.screenBg === 'over' ? 'selected' : ''}>지금 배경 위에 로고만</option></select>
            <label>위치</label>${posSel('lgSPos', ls.screenPos)}
            <label>크기</label><input type="range" id="lgSSize" min="10" max="90" step="1" value="${ls.screenSize}">
          </div><div id="lgPv1" class="wc-screen pv"></div></div>
          <div><b class="small">항상 작게 띄우기 (워터마크)</b><div class="form narrow">
            <label>켜기</label><input type="checkbox" id="lgMark" ${ls.mark ? 'checked' : ''}>
            <label>위치</label>${posSel('lgMPos', ls.markPos)}
            <label>크기</label><input type="range" id="lgMSize" min="3" max="30" step="0.5" value="${ls.markSize}">
            <label>진하기</label><input type="range" id="lgMOp" min="0.1" max="1" step="0.05" value="${ls.markOpacity}">
            <label>유튜브에도</label><input type="checkbox" id="lgMOv" ${ls.markOverlay ? 'checked' : ''}>
          </div><div id="lgPv2" class="wc-screen pv"></div></div>
        </div><div class="row" style="margin-top:8px"><button class="btn primary" id="lgSave">로고 설정 저장</button></div>` : '<p class="muted small">교회 로고 그림을 고르면 위치·크기를 정할 수 있습니다. 로고만 깔끔하게 보이려면 배경이 투명한 png를 쓰세요 (jpg는 네모난 바탕이 함께 보입니다).</p>'}</div>
    <h4 style="margin:18px 0 8px">📱 휴대폰·태블릿 리모컨</h4>
    <div class="row wrap"><label class="row" style="margin:0;gap:6px"><input type="checkbox" id="stRemote" ${S.settings.remote ? 'checked' : ''}> 휴대폰·태블릿에서 자막 넘기기 허용</label></div>
    <div class="notebox small" style="margin-top:6px"><b>세팅 방법</b>
      <ol style="margin:6px 0 4px;padding-left:20px">
        <li>위 "휴대폰·태블릿에서 자막 넘기기 허용"을 체크합니다.</li>
        <li>휴대폰·태블릿을 이 컴퓨터와 같은 와이파이에 연결합니다. (휴대폰 데이터로는 안 됩니다)</li>
        <li>카메라로 아래 QR을 비추거나, 브라우저(사파리·크롬) 주소창에 아래 주소를 넣습니다.</li>
        <li>PIN을 넣고 들어갑니다. <span class="muted">PIN:</span> <b>${esc(S.settings.pin || '')}</b></li>
        <li>사파리 공유 단추(크롬은 ⋮) → "홈 화면에 추가"를 하면 다음부터 앱처럼 바로 열립니다.</li>
      </ol>
      ${S.lan[0] ? `<div class="muted" style="margin-top:6px">모든 휴대폰·태블릿</div><div class="copy row"><input readonly value="http://${esc(S.lan[0])}:${S.port}/remote"><button class="btn sm" data-copy="http://${esc(S.lan[0])}:${S.port}/remote">복사</button></div>` : ''}
      ${S.host ? `<div class="muted" style="margin-top:6px">아이폰·아이패드 — 공유기가 다시 켜져도 그대로</div><div class="copy row"><input readonly value="http://${esc(S.host)}:${S.port}/remote"><button class="btn sm" data-copy="http://${esc(S.host)}:${S.port}/remote">복사</button></div>` : ''}
      <div class="row wrap rm-qrs" style="margin-top:8px;gap:16px;align-items:flex-start">${[[S.lan[0], '모든 휴대폰·태블릿']].filter(([h]) => h).map(([h, t]) => { const u = `http://${h}:${S.port}/remote`; return `<figure class="rm-qr" style="margin:0;text-align:center"><img src="/api/qr.svg?u=${encodeURIComponent(u)}" alt="${esc(u)}" data-qr="${esc(u)}" width="150" height="150" style="background:#fff;border-radius:8px;display:block"><figcaption class="muted small" style="margin-top:4px">${t}<br>카메라로 비추세요</figcaption></figure>`; }).join('')}</div>
      <div class="muted" style="margin-top:6px">안 열리면: 같은 와이파이인지, 허용이 켜져 있는지 보세요. 공유기가 다시 켜지면 숫자 주소가 바뀌니 여기서 새 주소를 확인하세요.</div>
    </div>
    <h4 style="margin:18px 0 8px">🎨 모양 (테마)</h4>
    <p class="muted small" style="margin-top:0">교회에 맞는 모양(글꼴·색·배경)을 만들어 두면 자료마다 ✎ 편집 → 모양에서 고를 수 있습니다. 새로 넣을 때 처음부터 쓸 모양도 정해 두세요.</p>
    <div class="form narrow" id="stThemeDefs" style="grid-template-columns:90px 1fr">
      ${[['bible', '성경', null], ['reading', '교독문', null], ['notice', '광고', null], ['song', '새 찬양', '']].map(([k, n, fb]) => `<label>${n}</label><select data-def="${k}">${themeOpts(defTheme(k, fb ?? defTheme('song')))}</select>`).join('')}
    </div>
    <div class="cards" id="stMyThemes" style="margin:8px 0">${myThemes().map(([k, t]) => `<div class="c" data-te="${k}" title="눌러서 고치기"><div class="wc-screen"></div>
      <div class="row" style="margin:0"><div class="n grow">${esc(t.name)}</div><button class="icon" data-tdel="${k}" title="이 모양 지우기">🗑</button></div></div>`).join('')}</div>
    <button class="btn sm" id="stThemeNew">＋ 새 모양 만들기</button>
    <h4 style="margin:18px 0 8px">💾 백업·복원</h4>
    <div class="row wrap"><a class="btn" href="/api/backup" download>자료 전체 백업 받기 (zip)</a>
      <label class="btn">백업 파일로 되살리기<input type="file" id="stRestore" accept=".zip,application/zip" hidden></label></div>
    <p class="muted small">찬양·예배 순서·모양·설정·사진·영상을 파일 하나로 내려받습니다. 컴퓨터를 바꿀 때나 고장에 대비해 가끔 USB에 받아 두세요. 되살리면 지금 자료가 백업 내용으로 바뀝니다(바뀌기 전 자료도 data 폴더에 한 벌 남깁니다).</p>
    <h4 style="margin:18px 0 8px">🎵 찬송가</h4>
    <div class="row wrap"><span>${S.hymnCount ? `가져온 찬송가 ${S.hymnCount}곡` : '<span class="muted">아직 가져온 찬송가가 없습니다</span>'}</span>
      <label class="btn sm" title="여러 파일을 한꺼번에 골라도 됩니다 (⌘A / Ctrl+A)">찬송가 가사 파일 가져오기<input type="file" id="stHymn" accept=".txt,.json,text/plain,application/json" multiple hidden></label>
      <label class="btn sm" title="한 곡이 파일 하나씩인 찬송가 모음 폴더 (파일 이름에 장 번호: 305장.txt)">📁 폴더째 가져오기<input type="file" id="stHymnDir" webkitdirectory hidden></label>
      ${S.hymnCount ? '<button class="btn sm" id="stHymnDel">모두 지우기</button>' : ''}</div>
    <p class="muted small">찬송가 가사는 저작권이 있어 프로그램에 넣지 않았습니다. 교회가 가진 찬송가 가사 파일(.txt)을 한 번 가져오면 ＋ 찬송가에서 번호만 쳐서 바로 넣습니다.</p>
    <p class="muted small">형식: 곡마다 "305장" 또는 "305장 제목" 줄로 시작하고(제목은 없어도 됩니다), 절은 "1." "2.", 후렴은 "후렴" 줄로 나눕니다. 한 곡이 파일 하나씩이면 파일 이름에 장 번호만 있으면 됩니다(305장.txt · 305.txt). UTF-8 또는 EUC-KR.</p>
    <h4 style="margin:18px 0 8px">📖 교독문</h4>
    <div class="row wrap"><span>${S.readingCount ? `가져온 교독문 ${S.readingCount}편` : '<span class="muted">아직 가져온 교독문이 없습니다</span>'}</span>
      <label class="btn sm">교독문 파일 가져오기<input type="file" id="stReading" accept=".txt,.json,text/plain,application/json" hidden></label>
      ${S.readingCount ? '<button class="btn sm" id="stReadingDel">모두 지우기</button>' : ''}</div>
    <p class="muted small">교독문은 성경 본문이라 저작권이 있어 프로그램에 넣지 않았습니다. 교회가 가진 교독문 파일(.txt)을 한 번 가져오면 ＋ 교독문에서 번호·제목으로 바로 넣습니다.</p>
    <p class="muted small">형식: "1. 시편 1편"처럼 번호와 제목 줄로 시작하고, 그 아래 한 줄씩 번갈아 읽을 본문, 다 같이 읽는 부분 앞에는 "(다같이)" 줄. UTF-8 또는 EUC-KR.</p>
    <div class="row wrap" id="stRd" style="margin:8px 0 0;gap:6px 14px">
      <label class="small"><input type="checkbox" id="rdTag" ${S.style?.main?.rdTag !== false ? 'checked' : ''}> 줄 앞에 인도자·회중·다같이 이름표</label>
      <label class="small"><input type="checkbox" id="rdColor" ${S.style?.main?.rdColor !== false ? 'checked' : ''}> 줄마다 색 구분</label>
      <span class="small">회중 색</span><input type="color" id="rdCong" value="${esc(S.style?.main?.rdCong || '#ffd76a')}" style="width:44px;flex:none">
      <span class="small">다같이 색</span><input type="color" id="rdAll" value="${esc(S.style?.main?.rdAll || '#8fd3ff')}" style="width:44px;flex:none"></div>
    <p class="muted small">＋ 교독문으로 넣은 교독문을 인도자·회중·다같이로 나눠 보여 줍니다 (예배당 화면·방송 자막·프롬프터). 인도자 줄은 자막 글자 색 그대로입니다. 예전에 넣어 둔 교독문은 다시 넣으면 나뉩니다.</p>
    <h4 style="margin:18px 0 8px">🔤 내 글꼴</h4>
    <div class="row wrap"><span>${(S.settings.fonts || []).length ? `올린 글꼴 ${S.settings.fonts.length}개` : '<span class="muted">아직 올린 글꼴이 없습니다</span>'}</span>
      <label class="btn sm" title="여러 파일을 한꺼번에 골라도 됩니다">글꼴 파일 올리기<input type="file" id="stFont" accept=".ttf,.otf,.woff,.woff2" multiple hidden></label></div>
    <p class="small warn-note" style="margin:6px 0">⚠ 유료 글꼴(산돌·윤디자인 등)은 영상·방송에 쓰려면 사용 허락(영상용 라이선스)이 따로 필요한 경우가 많습니다. 올리기 전에 그 글꼴의 사용 범위를 확인하세요. 프로그램에 든 글꼴 13가지는 모두 무료(OFL)로 방송에 써도 됩니다.</p>
    <div id="stFontList">${(S.settings.fonts || []).map(f => `<div class="row" style="margin:4px 0"><span class="grow" style="font-family:'${esc(f.family)}', sans-serif;font-size:18px">${esc(f.name)} — 가나다 ABC 123</span><button class="btn sm" data-fontdel="${esc(f.id)}" title="이 글꼴을 지웁니다 (쓰던 곳은 기본 글꼴로)">지우기</button></div>`).join('')}</div>
    <p class="muted small">교회가 가진 글꼴 파일(.ttf · .otf · .woff · .woff2)을 올리면 🎨 자막 스타일과 내 모양의 글꼴 목록 맨 아래에 🔤 표시로 나옵니다. 예배당 화면·방송(OBS)·리모컨 어디서나 같은 글꼴로 보입니다. 글꼴마다 사용 허락(라이선스)이 다르니 교회에서 써도 되는 글꼴인지 확인하세요.</p>
    <h4 style="margin:18px 0 8px">성경</h4>
    <div class="form">
      <label>성경 폴더</label><div>
        <div id="stFolders"></div>
        <div class="row"><input id="stFolderNew" placeholder="폴더 경로 (Finder에서 폴더를 이 칸으로 끌어다 놓아도 됩니다)"><button class="btn" id="stFolderAdd">추가</button></div>
        <p class="muted small">하위 폴더마다 번역본 하나: "한글 (개역개정)/43-요한복음(John) - 개역개정.md" 형식, 절은 "**3:16** 본문". 원본 파일은 읽기만 합니다.</p></div>
      <label>기본 번역본</label><div class="muted">${esc(S.bibleDefault || '-')} (개역개정이 있으면 자동 선택)</div>
      <label>성경 텍스트 가져오기</label><div>
        <div class="row"><input id="stBName" placeholder="번역본 이름 (예: 개역한글)"><label class="btn">파일 선택<input type="file" id="stBFile" accept=".txt,.tsv,.json,text/plain,application/json" hidden></label></div>
        <p class="muted small">텍스트(.txt): 한 줄에 한 절. "창1:1 본문…" 또는 "창세기[탭]1[탭]1[탭]본문". UTF-8 또는 EUC-KR.
        JSON(.json): {"창1:1": "본문"}, 책 → 장 → 절 묶음, 구절마다 {"book", "chapter", "verse", "text"} 같은 흔한 모양을 저절로 알아봅니다.
        현재 번역본: ${S.bibleVersions.map(esc).join(', ')}</p></div>
    </div>
    <div class="row wrap" style="margin-top:16px"><label class="row" style="margin:0;gap:6px"><input type="checkbox" id="stInterp" ${S.settings.interpUse ? 'checked' : ''}> 🌏 통역 자막 사용 (원하는 언어 자막)</label></div>
    <p class="muted small">켜면 오른쪽 도구에 '통역 자막'이 나옵니다. 통역을 시작하면 설교 소리가 Google 로 전송되고, 교회의 API 키로 사용료가 나올 수 있습니다.</p>
    <div class="row wrap" style="margin-top:16px"><label class="row" style="margin:0;gap:6px"><input type="checkbox" id="stUpd" ${S.settings.updateCheck !== false ? 'checked' : ''}> 새 버전이 나오면 알려 주기</label>
      <a class="btn sm" href="https://raon-easypaster.github.io/worship-caster/" target="_blank" rel="noopener">받는 곳 열기</a></div>
    <p class="muted small" style="margin-top:8px">라온예배송출 v0.31.0 · 만든 사람: <b>쉬운목사 이광복</b> · 무료로 나눕니다</p>
    <div class="dlg-foot"><button class="btn" data-x>닫기</button></div>`);
  const folders = [...(S.settings.bibleFolders || [])];
  const saveFolders = async list => { const r = await api('PUT', '/api/bible/folders', { folders: list }); toast(`번역본 ${r.versions.length}개를 읽었습니다`); await reload(); openSettings(); };
  body.querySelector('#stFolders').innerHTML = folders.map((f, i) => `<div class="row"><code class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(f)}">${esc(f)}</code><button class="icon" data-rmf="${i}" title="빼기">✕</button></div>`).join('') || '<p class="muted small">추가된 폴더 없음</p>';
  body.querySelectorAll('[data-rmf]').forEach(b => (b.onclick = () => { folders.splice(+b.dataset.rmf, 1); saveFolders(folders); }));
  const nf = body.querySelector('#stFolderNew');
  nf.addEventListener('dragover', e => e.preventDefault());
  nf.addEventListener('drop', e => { const t = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text/uri-list'); if (t) { e.preventDefault(); nf.value = decodeURIComponent(t.replace(/^file:\/\//, '')).replace(/\/$/, ''); } });
  body.querySelector('#stFolderAdd').onclick = () => { const v = nf.value.trim().replace(/^['"]|['"]$/g, ''); if (v) saveFolders([...folders, v]); };
  body.querySelector('#stPinSave').onclick = async () => { await api('PUT', '/api/settings', { pin: body.querySelector('#stPin').value }); toast('PIN을 바꿨습니다 (기존 접속은 로그아웃)'); };
  body.querySelector('#stLogo').onclick = () => openMediaPicker(async url => {
    await api('PUT', '/api/settings', { logo: url }); await reload(); openSettings();
    if (/\.jpe?g$/i.test(url)) toast('jpg 로고는 네모난 바탕이 함께 보입니다. 로고만 보이게 하려면 배경이 투명한 png를 고르세요');
  }, openSettings);
  body.querySelector('#stLogoDel')?.addEventListener('click', async () => { await api('PUT', '/api/settings', { logo: '' }); await reload(); openSettings(); });
  body.querySelector('#stRestore').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f || !confirm(`'${f.name}' 백업으로 되살릴까요?\n지금 찬양·예배 순서·설정이 백업 내용으로 바뀝니다.`)) return;
    const fd = new FormData(); fd.append('file', f);
    toast('되살리는 중…');
    try { const r = await api('POST', '/api/restore', fd); await reload(); closeDlg(); toast(`되살렸습니다 — 자료 ${r.items}개, 예배 순서 ${r.services}개, 파일 ${r.files}개`); }
    catch (err) { toast(err.message); }
  };
  body.querySelector('#stLang').onchange = async e => { await api('PUT', '/api/settings', { lang: e.target.value }); location.reload(); };
  const hymnUp = async e => {
    const list = [...e.target.files].filter(f => /\.(txt|json)$/i.test(f.name)); e.target.value = '';
    if (!list.length) return toast('찬송가 파일(.txt · .json)이 없습니다');
    const fd = new FormData(); list.forEach(f => fd.append('file', f, f.webkitRelativePath || f.name));
    toast('가져오는 중…');
    try {
      const r = await api('POST', '/api/hymns/upload', fd);
      toast(`찬송가 ${r.count}곡을 가져왔습니다 (모두 ${r.total}곡)` + (r.failed?.length ? ` · 못 읽은 파일 ${r.failed.length}개: ${r.failed.slice(0, 3).join(', ')}${r.failed.length > 3 ? ' …' : ''}` : ''));
      await reload(); openSettings();
    } catch {}
  };
  body.querySelector('#stHymn').onchange = hymnUp;
  body.querySelector('#stHymnDir').onchange = hymnUp;
  body.querySelector('#stReading').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const fd = new FormData(); fd.append('file', f);
    try { const r = await api('POST', '/api/readings/upload', fd); toast(`교독문 ${r.count}편을 가져왔습니다 (모두 ${r.total}편)`); await reload(); openSettings(); } catch {}
  };
  // 🔤 내 글꼴 올리기·지우기
  body.querySelector('#stFont').onchange = async e => {
    const list = [...e.target.files]; e.target.value = ''; if (!list.length) return;
    const fd = new FormData(); list.forEach(f => fd.append('file', f, f.name));
    toast('올리는 중…');
    try { const r = await api('POST', '/api/fonts', fd); WC.reloadMyFonts(); toast(`글꼴 ${r.added}개를 올렸습니다 — 🎨 자막 스타일의 글꼴에서 고르세요`); await reload(); openSettings(); } catch {}
  };
  body.querySelectorAll('[data-fontdel]').forEach(b => b.onclick = async () => {
    const f = (S.settings.fonts || []).find(x => x.id === b.dataset.fontdel);
    if (!f || !confirm(`'${f.name}' 글꼴을 지울까요?\n(이 글꼴을 쓰던 자막은 기본 글꼴로 보입니다)`)) return;
    try { await api('DELETE', '/api/fonts/' + f.id); WC.reloadMyFonts(); await reload(); openSettings(); } catch {}
  });
  // 📖 교독문 인도자·회중 구분 (🎨 자막 스타일 전체에 저장 → 예배당·방송·프롬프터 모두)
  const rdSave = async () => {
    const main = { rdTag: body.querySelector('#rdTag').checked, rdColor: body.querySelector('#rdColor').checked, rdCong: body.querySelector('#rdCong').value, rdAll: body.querySelector('#rdAll').value };
    try { const st = await api('PUT', '/api/style', { main }); if (S.style) S.style = st; toast('저장했습니다'); } catch {}
  };
  ['#rdTag', '#rdColor', '#rdCong', '#rdAll'].forEach(q => body.querySelector(q)?.addEventListener('change', rdSave));
  body.querySelector('#stReadingDel')?.addEventListener('click', async () => { if (!confirm('가져온 교독문을 모두 지울까요?\n(예배 순서에 이미 넣은 교독문은 남습니다)')) return; await api('DELETE', '/api/readings'); await reload(); openSettings(); });
  // 🎨 모양: 기본 모양 정하기 · 내 모양 고치기/지우기/새로
  body.querySelectorAll('#stThemeDefs select').forEach(sel => sel.onchange = async () => {
    const d = {}; body.querySelectorAll('#stThemeDefs select').forEach(x => (d[x.dataset.def] = x.value));
    await api('PUT', '/api/settings', { themeDefaults: d }); await reload(); toast('새로 넣을 때 쓸 모양을 바꿨습니다');
  });
  body.querySelectorAll('#stMyThemes [data-te]').forEach(c => {
    WC.thumb(c.querySelector('.wc-screen'), { text: '여호와는 나의 목자시니\n내게 부족함이 없으리로다', ref: '시편 23:1' }, S.style, { theme: c.dataset.te });
    c.onclick = async e => {
      const del = e.target.dataset.tdel;
      if (!del) return openThemeEditor(c.dataset.te);
      e.stopPropagation();
      const t = S.settings.themes[del];
      if (!confirm(`'${t.name}' 모양을 지울까요?\n이 모양을 쓰던 자료는 기본 모양으로 바뀝니다.`)) return;
      await api('DELETE', '/api/themes/' + del); await reload(); openSettings();
    };
  });
  body.querySelector('#stThemeNew').onclick = () => openThemeEditor(null);
  body.querySelector('#stHymnDel')?.addEventListener('click', async () => { if (!confirm('가져온 찬송가 가사를 모두 지울까요?\n(자료실에 이미 넣은 찬송가는 남습니다)')) return; await api('DELETE', '/api/hymns'); await reload(); openSettings(); });
  body.querySelector('#stInterp').onchange = async e => { await api('PUT', '/api/settings', { interpUse: e.target.checked }); S.settings.interpUse = e.target.checked; toast(e.target.checked ? '통역 자막을 쓸 수 있게 켰습니다' : '통역 자막을 껐습니다'); };
  body.querySelector('#stUpd').onchange = async e => { await api('PUT', '/api/settings', { updateCheck: e.target.checked }); checkUpdate(); };
  body.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('복사했습니다'); });
  body.querySelector('#stRemote').onchange = async e => { await api('PUT', '/api/settings', { remote: e.target.checked }); toast(e.target.checked ? '휴대폰 리모컨을 켰습니다' : '휴대폰 리모컨을 껐습니다'); };
  body.querySelector('#stTitleLogo').onclick = () => openMediaPicker(async url => {
    if (!/\.(png|jpe?g|gif|webp)$/i.test(url)) { toast('타이틀 로고는 사진 파일(png·jpg)만 됩니다'); return openSettings(); }
    await api('PUT', '/api/settings', { titleLogo: url }); await reload(); openSettings();
  }, openSettings);
  body.querySelector('#stTitleLogoOff')?.addEventListener('click', async () => { await api('PUT', '/api/settings', { titleLogo: '' }); await reload(); openSettings(); });
  if (S.settings.logo) {
    const paintLogo = () => {
      const logo = { url: S.settings.logo, ...ls };
      const over = ls.screenBg === 'over';
      WC.render(body.querySelector('#lgPv1'), { slide: null, style: S.style, live: { black: !over, logo: true, mediaBg: over ? snap?.live?.mediaBg : null, mediaFit: snap?.live?.mediaFit }, logo }, 'main', { fade: false, still: true });
      WC.render(body.querySelector('#lgPv2'), { slide: { text: '주님의 은혜가 오늘도\n나의 삶을 덮으시네' }, style: S.style, live: {}, logo, item: { type: 'song' } }, 'main', { fade: false, still: true });
    };
    const bindL = (id, key, conv) => body.querySelector('#' + id).addEventListener('input', e => { ls[key] = conv(e.target); paintLogo(); });
    bindL('lgSBg', 'screenBg', t => t.value); bindL('lgSPos', 'screenPos', t => t.value); bindL('lgSSize', 'screenSize', t => +t.value);
    bindL('lgMark', 'mark', t => t.checked); bindL('lgMPos', 'markPos', t => t.value); bindL('lgMSize', 'markSize', t => +t.value);
    bindL('lgMOp', 'markOpacity', t => +t.value); bindL('lgMOv', 'markOverlay', t => t.checked);
    body.querySelector('#lgSave').onclick = async () => { await api('PUT', '/api/settings', { logoStyle: ls }); toast('로고 설정을 저장했습니다'); };
    paintLogo();
  }
  body.querySelector('#stBFile').onchange = async e => {
    const fd = new FormData(); fd.append('file', e.target.files[0]); fd.append('name', body.querySelector('#stBName').value || e.target.files[0].name);
    const r = await api('POST', '/api/bible/upload', fd);
    toast(r.ok ? `'${r.name}' ${r.books}권을 읽었습니다` : r.error);
    await reload(); openSettings();
  };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
}

// ── 아래부터 smdjoo-stack 님 버전(worship-caster-on)의 아이디어를 옮겨 온 기능 ──────────────

// 글자 크기 바로 조절 (빠르게 여러 번 눌러도 한 번만 저장)
const SIZE_RANGE = { main: [3, 12, 0.4], overlay: [2.5, 9, 0.3] };
let sizePending = null, sizeTimer = null;
function bumpSize(grp, dir) {
  if (!snap) return;
  const st = JSON.parse(JSON.stringify(sizePending || snap.style));
  const [lo, hi, step] = SIZE_RANGE[grp];
  st[grp].size = Math.round(Math.min(hi, Math.max(lo, +st[grp].size + dir * step)) * 10) / 10;
  sizePending = st;
  $(grp === 'main' ? '#szMain' : '#szOv').textContent = Math.round(st[grp].size / (grp === 'main' ? 6.2 : 4.6) * 100) + '%';
  clearTimeout(sizeTimer);
  sizeTimer = setTimeout(async () => { const send = sizePending; sizePending = null; await api('PUT', '/api/style', { [grp]: { size: send[grp].size } }).catch(() => {}); }, 150);
}

// 방송 자막 카드의 바로 조절 (그림 보내기·화면 일부 크기·위치·자막 위치·바 진하기·곡명)
const PART_POS = { tr: '오른쪽 위', mr: '오른쪽 중간', br: '오른쪽 아래', tl: '왼쪽 위', ml: '왼쪽 중간', bl: '왼쪽 아래' };
const OV_DEF = { imgMode: 'full', partSize: 35, partPos: 'tr', circSize: 30, circPos: 'br', position: 'bottom', boxOpacity: 0.72, showTitle: true };
let ovTimer = null;
function showOverlayQuick() {
  const box = document.querySelector('.ovq'); if (!box || !snap) return;
  const o = snap.style.overlay || {};
  box.querySelectorAll('[data-ov]').forEach(el => {
    if (el === document.activeElement && el.type === 'range') return;
    const v = o[el.dataset.ov] ?? OV_DEF[el.dataset.ov];
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  });
  box.querySelectorAll('[data-ovv]').forEach(el => {
    const v = +(o[el.dataset.ovv] ?? OV_DEF[el.dataset.ovv]);
    el.textContent = Math.round(el.dataset.ovv === 'boxOpacity' ? v * 100 : v) + '%';
  });
  box.classList.toggle('no-part', (o.imgMode || 'full') !== 'part');
  box.classList.toggle('no-circ', o.imgMode !== 'circle');
  $('#ovMediaObs').checked = !!snap.live.mediaObs;
}
function initOverlayQuick() {
  document.querySelectorAll('.ovq [data-ov]').forEach(el => el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
    const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
    snap = { ...snap, style: { ...snap.style, overlay: { ...snap.style.overlay, [el.dataset.ov]: v } } };
    renderLive();
    clearTimeout(ovTimer);
    ovTimer = setTimeout(() => api('PUT', '/api/style', { overlay: { [el.dataset.ov]: v } }).catch(() => {}), 200);
  }));
  $('#ovMediaObs').onchange = e => goLive({ mediaObs: e.target.checked }).catch(() => {});
}

// ── 미디어 칸: 누르면 예배당 화면 배경으로 계속 나옴 ──
const isVid = u => /\.(mp4|mov|m4v|webm)$/i.test(u);
let mbFiles = [], mbFilter = 'all';
// ☑ 고르기: 여러 개를 골라 한 번에 지우기 (누르기 · Shift 사이 전부 · 끌어서 네모로)
let mbPick = false, mbLast = null, mbDragged = false;
const mbSel = new Set();
const mbVisible = () => [...document.querySelectorAll('#mbGrid .mb-item')].map(el => el.dataset.url);
function mbSetPick(on) {
  mbPick = on; if (!on) { mbSel.clear(); mbLast = null; }
  $('#mbGrid')?.classList.toggle('picking', on);
  $('#mbBar')?.classList.toggle('hidden', !on);
  $('#mbPick')?.classList.toggle('on', on);
  document.querySelectorAll('#mbGrid .mb-item').forEach(el => (el.draggable = !on));
  mbMark();
}
function mbMark() {
  const vis = mbVisible();
  [...mbSel].forEach(u => { if (!mbFiles.some(f => f.url === u)) mbSel.delete(u); });
  document.querySelectorAll('#mbGrid .mb-item').forEach(el => el.classList.toggle('sel', mbSel.has(el.dataset.url)));
  if (!$('#mbCnt')) return;
  $('#mbCnt').textContent = `${mbSel.size}개 고름`;
  $('#mbDel').disabled = !mbSel.size;
  $('#mbAll').checked = !!vis.length && vis.every(u => mbSel.has(u));
}
function mbToggle(url, shift) {
  const vis = mbVisible();
  if (shift && mbLast && vis.includes(mbLast)) {
    const [a, b] = [vis.indexOf(mbLast), vis.indexOf(url)].sort((x, y) => x - y);
    vis.slice(a, b + 1).forEach(u => mbSel.add(u));
  } else mbSel.has(url) ? mbSel.delete(url) : mbSel.add(url);
  mbLast = url; mbMark();
}
// 빈 곳(고르기 중에는 아무 데서나)에서 끌면 네모 안의 것을 고름. 고르기가 꺼져 있으면 저절로 켜짐
function initMbBand() {
  const grid = $('#mbGrid');
  grid.addEventListener('mousedown', e => {
    if (e.button !== 0 || e.target.closest('button') || mbFilter === 'motion') return;
    const onItem = e.target.closest('.mb-item');
    if (onItem && !mbPick) return;   // 고르기가 꺼져 있으면 사진을 끌어 슬라이드로 놓는 기능 그대로
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, base = e.shiftKey || e.metaKey || e.ctrlKey ? new Set(mbSel) : new Set();
    let band = null;
    const move = ev => {
      const x1 = ev.clientX, y1 = ev.clientY;
      if (!band && Math.hypot(x1 - x0, y1 - y0) < 6) return;
      if (!band) { band = document.createElement('div'); band.className = 'mb-band'; document.body.appendChild(band); if (!mbPick) mbSetPick(true); }
      const L = Math.min(x0, x1), T = Math.min(y0, y1), R = Math.max(x0, x1), B = Math.max(y0, y1);
      Object.assign(band.style, { left: L + 'px', top: T + 'px', width: R - L + 'px', height: B - T + 'px' });
      mbSel.clear(); base.forEach(u => mbSel.add(u));
      grid.querySelectorAll('.mb-item').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.left < R && r.right > L && r.top < B && r.bottom > T) mbSel.add(el.dataset.url);
      });
      mbMark();
    };
    const up = () => {
      document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up);
      if (band) { band.remove(); mbDragged = true; setTimeout(() => (mbDragged = false), 0); }
    };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
  });
}
const fitMem = () => { try { return JSON.parse(localStorage.getItem('wc-mb-fit') || '{}') || {}; } catch { return {}; } };
async function loadMediaBin() {
  if (IS_EDITOR || !$('#mbGrid')) return;
  mbFiles = (await api('GET', '/api/media?bg=1')).filter(f => !/\.(mp3|m4a|wav|aac)$/i.test(f.url));
  renderMediaBin();
}
// 🌌 움직이는 배경 묶음: 프로그램이 직접 그리는 배경(파일 없음)을 그림으로 보고 눌러 켬 — 🎨 자막 스타일의 「움직이는 배경」과 같은 값
const MO_ORDER = ['xmas', 'advent', 'lent', 'easter', 'pentecost', 'harvest', 'curtain', 'mist', 'silk', 'glow', 'clouds'];
const motionList = () => { const all = Object.keys(WC.MOTIONS).filter(k => k !== 'none' && k !== 'video'); return [...MO_ORDER.filter(k => all.includes(k)), ...all.filter(k => !MO_ORDER.includes(k))]; };
const motionNow = () => { const m = snap?.style?.main; return m && m.motionOn !== false && WC.MOTIONS[m.motion] && m.motion !== 'none' ? m.motion : null; };
function renderMotionBin(grid) {
  grid.classList.remove('picking');
  grid.innerHTML = motionList().map(k => `<div class="mo-item" data-mo="${k}" title="${esc(WC.MOTIONS[k])} — 누르면 글자 뒤에 깔립니다"><div class="mb-th"><div class="wc-screen"></div><span class="mb-tag">LIVE</span></div>
      <div class="mb-name"><span class="t">${esc(WC.MOTIONS[k])}</span></div></div>`).join('');
  grid.querySelectorAll('.mo-item').forEach(el => {
    const k = el.dataset.mo, scr = el.querySelector('.wc-screen');
    const paint = still => WC.thumb(scr, { text: '' }, { ...snap.style, byType: {}, main: { ...snap.style.main, motion: k, motionOn: true } }, { type: 'text' }, still);
    paint(true);
    el.addEventListener('mouseenter', () => paint(false));   // 마우스를 올리면 움직임
    el.addEventListener('mouseleave', () => paint(true));
    el.onclick = () => useMotion(k).catch(e => toast(e.message));
  });
  markMediaLive();
}
async function useMotion(k) {
  await api('PUT', '/api/style', { main: { motion: k, motionOn: true } });
  if (snap?.live?.mediaBg) await goLive({ mediaBg: null });   // 미디어 배경이 켜져 있으면 그것이 가리므로 끔
  // 지금 나가는 자료에 따로 정한 배경이 있으면 그것이 먼저 → 왜 안 바뀌는지 알려 줌
  const it = snap?.item, own = it && (it.motionVideo || WC.themeOf(snap)?.motion !== undefined || snap.style.byType?.[it.type]?.main?.motion !== undefined);
  toast(own ? '움직이는 배경을 켰습니다 — 지금 자료는 따로 정한 배경(모양·종류별 스타일)이 먼저 나옵니다' : '움직이는 배경을 켰습니다');
}
function renderMediaBin() {
  const grid = $('#mbGrid'); if (!grid) return;
  $('#mbPick').classList.toggle('hidden', mbFilter === 'motion');
  if (mbFilter === 'motion') return renderMotionBin(grid);
  const list = mbFiles.filter(f => mbFilter === 'all' || (mbFilter === 'video') === isVid(f.url));
  grid.innerHTML = list.map(f => `<div class="mb-item" data-url="${esc(f.url)}" draggable="${mbPick ? 'false' : 'true'}" title="${esc(f.name)} — 누르면 예배당 화면 배경으로${isVid(f.url) ? ' · 위쪽 슬라이드 칸으로 끌어다 놓으면 이 찬양의 배경 영상으로 저장' : ''}">
      <div class="mb-th">${isVid(f.url) ? `<video disablepictureinpicture src="${esc(f.url)}#t=0.5" muted loop playsinline preload="none"></video><span class="mb-dur">영상</span>` : `<img src="${esc(f.url)}" loading="lazy">`}
      <span class="mb-tag">LIVE</span><button class="mb-del" data-del="${esc(f.name)}" title="이 파일 삭제">🗑</button>
      <button class="mb-top" title="화면 위에 띄우기 (배경·슬라이드는 그대로, ⏹ 그림 끄기로 뺌)">⬆ 위에</button></div>
      <div class="mb-name"><span class="t">${esc(f.name)}</span>${isVid(f.url) ? '<span title="반복 재생">🔁</span>' : ''}</div></div>`).join('')
    || '<div class="mbin-empty">사진·영상을 ＋ 올리기로 넣으면 여기에 나옵니다. 누르면 예배당 화면 배경으로 계속 나오고, 슬라이드 글자는 그 위에 얹힙니다.</div>';
  grid.querySelectorAll('.mb-item').forEach(el => {
    const v = el.querySelector('video');
    if (v) {
      // 영상은 미리 열지 않고(preload none) 한 장면만 한 번 떠서 보여 줌 — 길이도 그때 앎
      const dur = d => { const s = Math.round(d || 0); if (s) el.querySelector('.mb-dur').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      WC.vposter(el.dataset.url).then(r => { if (r?.src) v.poster = r.src; if (r) dur(r.dur); });
      v.addEventListener('loadedmetadata', () => dur(v.duration));
      el.addEventListener('mouseenter', () => v.play().catch(() => {}));   // 마우스를 올리면 미리 재생
      el.addEventListener('mouseleave', () => { v.pause(); v.currentTime = 0.5; });
    }
    el.addEventListener('dragstart', e => { e.dataTransfer.setData('application/x-wc-media', el.dataset.url); e.dataTransfer.effectAllowed = 'copyMove'; mbMoving = el.dataset.url; });
    el.addEventListener('dragend', () => { mbMoving = null; grid.querySelectorAll('.mb-drop').forEach(x => x.classList.remove('mb-drop')); });
    // 🎞 순서 바꾸기: 미디어 배경 칸 안에서 끌어다 다른 칸 위에 놓으면 그 앞으로 (슬라이드 칸에 놓으면 예전처럼 그 찬양의 배경 영상)
    el.addEventListener('dragover', e => { if (!mbMoving || mbMoving === el.dataset.url) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; el.classList.add('mb-drop'); });
    el.addEventListener('dragleave', () => el.classList.remove('mb-drop'));
    el.addEventListener('drop', e => { if (!mbMoving) return; e.preventDefault(); e.stopPropagation(); el.classList.remove('mb-drop'); moveMedia(mbMoving, el.dataset.url); });
    el.querySelector('.mb-del').onclick = e => { e.stopPropagation(); deleteMedia(el.dataset.url, e.currentTarget.dataset.del); };
    el.querySelector('.mb-top').onclick = e => { e.stopPropagation(); goLive({ mediaTop: el.dataset.url }).then(() => toast('화면 위에 띄웠습니다 — ⏹ 그림 끄기로 뺍니다')).catch(() => {}); };
    el.onclick = e => {
      if (mbDragged) return;
      if (mbPick) return mbToggle(el.dataset.url, e.shiftKey);
      goLive({ mediaBg: el.dataset.url, mediaFit: fitMem()[el.dataset.url] || 'auto' }).then(() => toast('예배당 화면 배경으로 내보냈습니다')).catch(() => {});
    };
  });
  grid.classList.toggle('picking', mbPick);
  mbMark();
  markMediaLive();
}
// 🎞 미디어 배경 순서: from 을 to 앞으로 옮기고 저장 (전체·영상·사진 어느 탭에서 옮겨도 전체 순서 기준)
let mbMoving = null;
async function moveMedia(from, to) {
  if (!from || from === to) return;
  const names = mbFiles.map(f => f.url), i = names.indexOf(from); if (i < 0) return;
  names.splice(i, 1); const j = names.indexOf(to); names.splice(j < 0 ? names.length : j, 0, from);
  mbFiles.sort((a, b) => names.indexOf(a.url) - names.indexOf(b.url)); renderMediaBin();
  await api('PUT', '/api/media/order', { names: names.map(u => decodeURIComponent(u.replace(/^\/media\//, ''))) }).then(() => toast('배경 순서를 바꿨습니다')).catch(() => loadMediaBin());
}
// 미디어 파일 삭제: 어디서 쓰는지 알려 주고, 지금 배경이면 끄고 지움
async function deleteMedia(url, name) {
  const used = (S?.items || []).filter(it => it.motionVideo === url || (it.slides || []).some(s => s.bg === url || s.img === url || (s.elements || []).some(e => e.src === url)));
  const isLive = snap?.live?.mediaBg === url;
  let msg = `'${name}' 파일을 삭제할까요?\n삭제하면 되돌릴 수 없습니다.`;
  if (S?.settings?.logo === url || S?.settings?.titleLogo === url) msg += '\n\n※ 설정에서 로고로 쓰고 있는 파일입니다.';
  if (S?.style?.main?.motionVideo === url) msg += '\n\n※ 움직이는 배경(내 동영상)으로 쓰고 있는 파일입니다.';
  if (isLive) msg += '\n\n※ 지금 예배당 화면 배경으로 나가는 중입니다. 배경을 끄고 삭제합니다.';
  if (used.length) msg += `\n\n※ 이 파일을 쓰는 자료가 ${used.length}개 있습니다 (${used.slice(0, 3).map(i => i.title).join(', ')}${used.length > 3 ? ' 등' : ''}).\n삭제하면 그 슬라이드에서는 그림이 안 나옵니다.`;
  if (!confirm(msg)) return false;
  await api('DELETE', '/api/media/' + encodeURIComponent(name));
  await loadMediaBin().catch(() => {});
  toast('삭제했습니다');
  return true;
}
// 고른 파일 한 번에 지우기: 어디서 쓰는지 모아서 한 번만 묻고 지움
async function deleteMediaMany(urls) {
  const files = mbFiles.filter(f => urls.includes(f.url)); if (!files.length) return false;
  const set = new Set(files.map(f => f.url));
  const used = (S?.items || []).filter(it => set.has(it.motionVideo) || (it.slides || []).some(s => set.has(s.bg) || set.has(s.img) || (s.elements || []).some(e => set.has(e.src))));
  let msg = `고른 파일 ${files.length}개를 삭제할까요?\n삭제하면 되돌릴 수 없습니다.\n\n` + files.slice(0, 5).map(f => '· ' + f.name).join('\n') + (files.length > 5 ? `\n· … 외 ${files.length - 5}개` : '');
  if (set.has(S?.settings?.logo) || set.has(S?.settings?.titleLogo)) msg += '\n\n※ 설정에서 로고로 쓰고 있는 파일이 들어 있습니다.';
  if (set.has(S?.style?.main?.motionVideo)) msg += '\n\n※ 움직이는 배경(내 동영상)으로 쓰고 있는 파일이 들어 있습니다.';
  if (set.has(snap?.live?.mediaBg) || set.has(snap?.live?.mediaTop)) msg += '\n\n※ 지금 예배당 화면에 나가는 파일이 들어 있습니다. 끄고 삭제합니다.';
  if (used.length) msg += `\n\n※ 이 파일들을 쓰는 자료가 ${used.length}개 있습니다 (${used.slice(0, 3).map(i => i.title).join(', ')}${used.length > 3 ? ' 등' : ''}).\n삭제하면 그 슬라이드에서는 그림이 안 나옵니다.`;
  if (!confirm(msg)) return false;
  const r = await api('POST', '/api/media/delete', { names: files.map(f => f.name) });
  mbSetPick(false);
  await loadMediaBin().catch(() => {});
  toast(`${r.deleted}개를 삭제했습니다`);
  return true;
}
function markMediaLive() {
  if (!$('#mbGrid') || !snap) return;
  const cur = snap.live.mediaBg || null;
  const top = snap.live.mediaTop || null;
  document.querySelectorAll('#mbGrid .mb-item').forEach(el => { el.classList.toggle('live', el.dataset.url === cur); el.classList.toggle('top', el.dataset.url === top); });
  if ($('#mbTopOff')) { $('#mbTopOff').disabled = !top; $('#mbTopOff').classList.toggle('on', !!top); }
  const lab = $('#mbLive'), mo = cur ? null : motionNow();
  document.querySelectorAll('#mbGrid .mo-item').forEach(el => el.classList.toggle('live', el.dataset.mo === mo));
  lab.classList.toggle('on', !!(cur || mo));
  lab.textContent = cur ? '● 배경: ' + decodeURIComponent(cur.split('/').pop()) : mo ? '● 움직이는 배경: ' + WC.MOTIONS[mo] : '배경 없음';
  $('#mbOff').disabled = !cur && !mo;
  const obs = !!snap.live.mediaObs;
  $('#mbObs').classList.toggle('on', obs);
  $('#mbObs').textContent = obs ? '🎥 방송에도 나가는 중' : '🎥 방송에도';
  $('#mbFit').value = snap.live.mediaFit || 'auto';
  const cam = snap.live.cam;
  $('#camBtn').classList.toggle('on', !!cam);
  $('#camBtn').textContent = cam ? (cam.mode === 'bg' ? (cam.bar ? '📹 OBS 화면: 배경 + 아래 자막' : '📹 OBS 화면: 배경') : '📹 OBS 화면: 화면 가득') : '📹 OBS 화면';
}

// ── 📹 OBS 화면을 예배당 화면에: OBS [가상 카메라 시작] → 예배당 창이 그 화면을 카메라처럼 받아 띄움 ──
// 마지막에 쓴 OBS 화면: 프로그램에 기억(settings.camLast — 다시 켜도·리모컨에서도) · 예전 이 브라우저 기억(wc-cam)은 없을 때만
const camMem = () => { const last = snap?.camLast || S?.settings?.camLast; if (last) return { ...last, dev: S?.settings?.camLast?.dev || '' }; try { return JSON.parse(localStorage.getItem('wc-cam') || '{}'); } catch { return {}; } };
async function camDevices() {
  const md = navigator.mediaDevices;
  if (!md?.getUserMedia) throw new Error('이 창에서는 카메라를 쓸 수 없습니다');
  let ds = (await md.enumerateDevices()).filter(d => d.kind === 'videoinput');
  if (!ds.some(d => d.label)) {   // 처음 한 번: 카메라 사용 허용을 받아야 이름이 보임
    (await md.getUserMedia({ video: true, audio: false })).getTracks().forEach(t => t.stop());
    ds = (await md.enumerateDevices()).filter(d => d.kind === 'videoinput');
  }
  return ds;
}
async function openCam() {
  const cur = snap?.live?.cam, mem = camMem();
  const body = openDlg(`<h3>📹 OBS 화면을 예배당 화면에</h3>
    <p class="muted small">OBS 오른쪽 아래 <b>[가상 카메라 시작]</b>을 먼저 누르세요. 그러면 예배당 화면이 OBS 화면을 카메라처럼 받아 띄웁니다.<br>
    처음 한 번은 카메라 사용을 묻습니다 → <b>허용</b>.</p>
    <label class="small">받을 화면</label>
    <div class="row"><select id="camDev" style="flex:1;min-width:0"><option value="">찾는 중…</option></select><button class="btn sm" id="camRe" title="다시 찾기">↻</button></div>
    <p id="camMsg" class="small muted"></p>
    <label class="small">모양</label>
    <div class="ppt-modes">
      <label class="ppt-mode"><input type="radio" name="camMode" value="top"> <b>화면 가득</b> — 슬라이드 대신 OBS 화면만 (다시 끄면 슬라이드로)</label>
      <label class="ppt-mode"><input type="radio" name="camMode" value="bg"> <b>배경으로</b> — OBS 화면을 깔고 그 위에 가사·글자</label>
    </div>
    <div id="camBarRow" style="margin:6px 0 0 22px"><label class="small">배경 위 글자 모양</label>
      <div class="ppt-modes">
        <label class="ppt-mode"><input type="radio" name="camBar" value="0"> <b>큰 글자</b> — 예배당 화면 모양 그대로</label>
        <label class="ppt-mode"><input type="radio" name="camBar" value="1"> <b>방송 자막처럼 아래 바</b> — 🎥 OBS 자막과 같은 모양 (그림·악보·PPT는 그대로 화면에)</label>
      </div></div>
    <div class="row" style="margin-top:12px;justify-content:flex-end">
      ${cur ? '<button class="btn danger" id="camOff">⏹ 끄기</button>' : ''}<div class="grow"></div>
      <button class="btn" id="camClose">닫기</button><button class="btn primary" id="camGo">${cur ? '바꾸기' : '▶ 띄우기'}</button>
    </div>`);
  const sel = body.querySelector('#camDev'), msg = body.querySelector('#camMsg');
  const mode = cur?.mode || mem.mode || 'top';
  body.querySelector(`[name=camMode][value=${mode}]`).checked = true;
  body.querySelector(`[name=camBar][value="${(cur ? cur.bar : mem.bar) ? 1 : 0}"]`).checked = true;
  const barRow = () => body.querySelector('#camBarRow').classList.toggle('hidden', body.querySelector('[name=camMode]:checked').value !== 'bg');
  body.querySelectorAll('[name=camMode]').forEach(r => (r.onchange = barRow)); barRow();
  const fill = async () => {
    sel.innerHTML = '<option value="">찾는 중…</option>'; msg.textContent = '';
    try {
      const ds = await camDevices();
      if (!ds.length) { sel.innerHTML = '<option value="">카메라가 없습니다</option>'; msg.textContent = 'OBS에서 [가상 카메라 시작]을 누른 뒤 ↻ 를 누르세요.'; return; }
      sel.innerHTML = ds.map(d => `<option value="${esc(d.deviceId)}">${esc(d.label || '카메라')}</option>`).join('');
      const want = ds.find(d => cur && d.deviceId === cur.dev) || ds.find(d => cur && d.label === cur.label) || ds.find(d => mem.dev && d.deviceId === mem.dev) || ds.find(d => mem.label && d.label === mem.label) || ds.find(d => /obs/i.test(d.label));
      if (want) sel.value = want.deviceId;
      if (!ds.some(d => /obs/i.test(d.label))) msg.textContent = 'OBS 가상 카메라가 목록에 없습니다. OBS에서 [가상 카메라 시작]을 누른 뒤 ↻ 를 누르세요. (다른 카메라를 골라도 됩니다)';
    } catch (e) {
      sel.innerHTML = '<option value="">—</option>';
      msg.textContent = e && e.name === 'NotAllowedError' ? '카메라 사용이 막혀 있습니다. 창 주소 왼쪽 자물쇠(또는 맥 시스템 설정 → 개인정보 보호 및 보안 → 카메라)에서 허용한 뒤 ↻ 를 누르세요.' : '카메라 목록을 못 읽었습니다: ' + ((e && e.message) || e);
    }
  };
  body.querySelector('#camRe').onclick = fill;
  body.querySelector('#camClose').onclick = closeDlg;
  if (cur) body.querySelector('#camOff').onclick = async () => { await goLive({ cam: null }).catch(() => {}); closeDlg(); toast('OBS 화면을 껐습니다'); };
  body.querySelector('#camGo').onclick = async () => {
    const o = sel.selectedOptions[0];
    if (!o || !o.value) { msg.textContent = '받을 화면을 고르세요.'; return; }
    const m = body.querySelector('[name=camMode]:checked').value, label = o.textContent, bar = m === 'bg' && body.querySelector('[name=camBar]:checked')?.value === '1';
    try { localStorage.setItem('wc-cam', JSON.stringify({ mode: m, label, bar })); } catch {}
    await goLive({ cam: { mode: m, dev: o.value, label, bar } }).catch(() => {});
    closeDlg(); toast(m === 'bg' ? '예배당 화면에 OBS 화면을 배경으로 깔았습니다' : '예배당 화면에 OBS 화면을 띄웠습니다 — 다시 눌러 끄기');
  };
  fill();
}
function setMbFilter(f) {
  mbFilter = f; if (f === 'motion') mbSetPick(false);
  $('#mbFilter').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.f === f));
  renderMediaBin();
}
function initMediaBin() {
  if (IS_EDITOR) return;
  $('#mbFilter').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    setMbFilter(b.dataset.f);
  };
  const size = $('#mbSize'), bin = $('.mbin');
  try { size.value = localStorage.getItem('wc-mb-size') || size.value; if (localStorage.getItem('wc-mb-fold') === '1') bin.classList.add('fold'); } catch {}
  const applySize = () => { bin.style.setProperty('--mb', size.value + 'px'); try { localStorage.setItem('wc-mb-size', size.value); } catch {} };
  size.oninput = applySize; applySize();
  $('#mbFold').onclick = () => { bin.classList.toggle('fold'); try { localStorage.setItem('wc-mb-fold', bin.classList.contains('fold') ? '1' : '0'); } catch {} };
  $('#mbUp').onchange = async e => {
    const fd = new FormData(); [...e.target.files].forEach(f => fd.append('files', f));
    e.target.value = '';
    toast('올리는 중…'); await api('POST', '/api/media', fd); if (mbFilter === 'motion') setMbFilter('all'); await loadMediaBin(); toast('올렸습니다');
  };
  $('#mbPick').onclick = () => mbSetPick(!mbPick);
  $('#mbDone').onclick = () => mbSetPick(false);
  $('#mbAll').onchange = e => { mbVisible().forEach(u => (e.target.checked ? mbSel.add(u) : mbSel.delete(u))); mbMark(); };
  $('#mbDel').onclick = () => deleteMediaMany([...mbSel]).catch(e => toast(e.message));
  initMbBand();
  $('#mbOff').onclick = () => (snap?.live?.mediaBg || !motionNow() ? goLive({ mediaBg: null }) : api('PUT', '/api/style', { main: { motionOn: false } }));
  $('#mbTopOff').onclick = () => goLive({ mediaTop: null });
  $('#mbObs').onclick = () => goLive({ mediaObs: !snap?.live?.mediaObs }).catch(() => {});
  $('#camBtn').onclick = () => openCam();
  // 맞춤은 파일마다 기억 (로고는 '작게', 영상은 '자동' 처럼) — 이 컴퓨터에 저장
  $('#mbFit').onchange = e => {
    const cur = snap?.live?.mediaBg;
    if (cur) { const m = fitMem(); m[cur] = e.target.value; try { localStorage.setItem('wc-mb-fit', JSON.stringify(m)); } catch {} }
    goLive({ mediaFit: e.target.value }).catch(() => {});
  };
  loadMediaBin().catch(() => {});
}

// ── 예배당 화면·프롬프터를 띄울 모니터 고르기 (크롬·엣지의 '창 관리' 권한) ──
const openedWins = new Set();
const track = w => { if (w) openedWins.add(w); return w; };
function closeOpenedWins() { openedWins.forEach(w => { try { w.close(); } catch {} }); openedWins.clear(); }
async function openOnScreen(url) {
  const name = url === '/output' ? '📺 예배당 화면' : '🎤 프롬프터';
  // 예배당 화면은 안내 문구 없이 (?nohint)
  const plainWin = () => track(window.open(url === '/output' ? '/output?nohint' : url, url, 'width=1280,height=720'));
  // 📺 예배당 화면은 모니터가 하나여도(창 관리 권한이 없어도) 이 화면에 처음부터 전체화면 전용 창 — 제목 줄(흰 줄)·안내 없음
  const here = () => ({ x: screen.availLeft || 0, y: screen.availTop || 0, w: screen.width, h: screen.height });
  const fullAt = async b => (await api('POST', '/api/display/open', b).catch(() => null))?.ok;
  const plain = async () => {
    if (url === '/output' && await fullAt(here())) return toast(`${name}을 전체화면으로 열었습니다 (풀기: 맥 ⌃⌘F · 윈도우 F11)`);
    return plainWin();
  };
  if (!('getScreenDetails' in window)) return plain();
  let det;
  try { det = await window.getScreenDetails(); } catch {
    if (url !== '/output') toast('창 관리 권한이 없어 기본 창으로 엽니다 (주소창 왼쪽 자물쇠 → 창 관리 허용)');
    return plain();
  }
  const screens = det.screens;
  if (screens.length < 2) return plain();   // 모니터가 하나면 묻지 않음
  const key = 'wc-screen:' + url;
  let last = null; try { last = localStorage.getItem(key); } catch {}
  const id = s => `${s.left},${s.top},${s.width},${s.height}`;
  const minX = Math.min(...screens.map(s => s.left)), minY = Math.min(...screens.map(s => s.top));
  const maxX = Math.max(...screens.map(s => s.left + s.width)), maxY = Math.max(...screens.map(s => s.top + s.height));
  const k = Math.min(440 / (maxX - minX), 160 / (maxY - minY));
  const map = screens.map((s, i) => `<button class="scr-box${id(s) === last ? ' last' : ''}" data-scr="${i}"
      style="left:${(s.left - minX) * k}px;top:${(s.top - minY) * k}px;width:${s.width * k - 4}px;height:${s.height * k - 4}px">${i + 1}</button>`).join('');
  const list = screens.map((s, i) => `<button class="btn scr-btn${id(s) === last ? ' primary' : ''}" data-scr="${i}">
      <b>${i + 1}. ${esc(s.label || '모니터 ' + (i + 1))}</b> <span class="small">${s.width}×${s.height}
      ${s.isPrimary ? '· 주 모니터' : ''}${s === det.currentScreen ? ' · 지금 운영 화면이 있는 곳' : ''}${id(s) === last ? ' · 지난번 선택' : ''}</span></button>`).join('');
  openDlg(`
    <div class="dlg-head"><h3>${name}을 띄울 모니터</h3><button class="icon" data-x>✕</button></div>
    <style>
      .scr-map { position: relative; height: ${Math.ceil((maxY - minY) * k) + 4}px; width: ${Math.ceil((maxX - minX) * k) + 4}px; margin: 6px auto 14px; }
      .scr-box { position: absolute; border: 2px solid #4a5670; background: #1b2232; color: #fff; font: 700 22px sans-serif; border-radius: 6px; cursor: pointer; }
      .scr-box:hover, .scr-box.last { border-color: #6aa8ff; background: #23345a; }
      .scr-btn { display: flex; width: 100%; justify-content: flex-start; gap: 8px; margin: 6px 0; }
    </style>
    <div class="scr-map">${map}</div>${list}
    <p class="muted small">${url === '/output' ? '그 모니터에 처음부터 전체화면으로 열립니다. 누르거나 F 키를 누를 필요가 없습니다.' : '그 모니터에 전체화면으로 열립니다. 위에 바가 남아 있으면 그 화면을 한 번 누르세요 (F 키도 됩니다).'}</p>
    <div class="dlg-foot"><button class="btn" id="scrPlain">그냥 창으로 열기</button><button class="btn" data-x>취소</button></div>`);
  const body = $('#dlgBody');
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  body.querySelector('#scrPlain').onclick = () => { closeDlg(); plainWin(); };
  body.querySelectorAll('[data-scr]').forEach(b => b.onclick = async () => {
    const s = screens[+b.dataset.scr];
    try { localStorage.setItem(key, id(s)); } catch {}
    closeDlg();
    // 📺 예배당 화면: 라온예배송출이 그 모니터에 '전체화면으로 시작하는' 전용 창을 띄움 → 누르거나 F 키 없이 바로 꽉 찬 화면, 안내 문구 없음
    if (url === '/output') {
      if (await fullAt({ x: s.left, y: s.top, w: s.width, h: s.height })) return toast(`${name}을 ${+b.dataset.scr + 1}번 모니터에 전체화면으로 열었습니다`);
    }
    // 처음부터 전체화면: 크롬·엣지가 '창 관리' 권한으로 전체화면 창 열기를 지원하면 바로 전체화면 (지원하지 않으면 이 낱말은 무시됨)
    // → 안 되면 새 창에 '한 번 누르면 전체화면' 안내가 크게 뜨고, 아무 곳이나 한 번 누르면 전체화면 (?fs=1)
    const w = track(window.open(url === '/output' ? '/output?nohint' : url + '?fs=1', url, `popup,fullscreen,left=${s.availLeft},top=${s.availTop},width=${s.availWidth},height=${s.availHeight}`));
    try { w.moveTo(s.availLeft, s.availTop); w.resizeTo(s.availWidth, s.availHeight); w.focus(); } catch {}
    toast(`${name}을 ${+b.dataset.scr + 1}번 모니터에 열었습니다`);
  });
}

// ── HTML: 직접 만들기 또는 여러 장짜리 HTML 파일(발표 자료) 가져오기 ──
function openHtmlChoice() {
  const body = openDlg(`
    <div class="dlg-head"><h3>＋ HTML</h3><button class="icon" data-x>✕</button></div>
    <div class="cards" style="grid-template-columns:1fr 1fr">
      <label class="c" style="padding:14px"><b>📂 HTML 파일 가져오기</b><div class="muted small" style="margin-top:6px">AI나 다른 프로그램으로 만든 발표 자료(.html). 한 파일에 여러 장이 있으면 장마다 슬라이드가 됩니다.</div>
        <input type="file" id="hfFile" accept=".html,.htm,text/html" multiple hidden></label>
      <div class="c" id="hfCode" style="padding:14px"><b>✏️ 직접 만들기</b><div class="muted small" style="margin-top:6px">HTML 코드를 붙여넣거나 예시(카운트다운·말씀 카드)로 시작합니다.</div></div>
    </div>
    <p class="muted small">HTML 파일 자료는 예배당 화면·프롬프터에만 나가고 유튜브(OBS)에는 나가지 않습니다. (파일 속 프로그램이 OBS를 건드리지 못하게)</p>
    <p id="hfProg" class="muted"></p>
    <div class="dlg-foot"><button class="btn" data-x>닫기</button></div>`);
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  body.querySelector('#hfCode').onclick = () => openItemEditor(null, null, { type: 'html', title: '새 HTML', slides: [{ text: '', html: HTML_SAMPLES.count }] });
  body.querySelector('#hfFile').onchange = async e => {
    const files = [...e.target.files]; e.target.value = '';
    for (const f of files) {
      try {
        body.querySelector('#hfProg').textContent = `'${f.name}' 가져오는 중…`;
        const fd = new FormData(); fd.append('file', f);
        const { url } = await api('POST', '/api/html', fd);
        const info = await countHtmlSlides(url);
        const slides = info.texts.map((text, page) => ({ text, htmlFile: url, page }));
        const it = await api('POST', '/api/items', { type: 'html', title: f.name.replace(/\.html?$/i, ''), slides, after: afterId() });
        selId = it.id;
        toast(`HTML 슬라이드 ${slides.length}장을 가져왔습니다`);
      } catch (err) { toast('HTML 가져오기 실패: ' + (err.message || '')); }
    }
    closeDlg();
  };
}
// HTML 파일 안의 장 수 세기: 숨긴 샌드박스 창에 열어, 파일에 넣은 도우미가 알려 주는 값을 받음
function countHtmlSlides(url) {
  return new Promise(resolve => {
    const f = document.createElement('iframe');
    f.sandbox = 'allow-scripts';
    f.style.cssText = 'position:fixed;left:-30000px;top:0;width:1920px;height:1080px;border:0;visibility:hidden';
    let done = false;
    const finish = r => { if (done) return; done = true; removeEventListener('message', onMsg); f.remove(); resolve(r); };
    const onMsg = e => { if (e.source === f.contentWindow && e.data?.wc === 'count') finish({ n: e.data.n, texts: (e.data.texts || []).map(x => String(x).slice(0, 400)) }); };
    addEventListener('message', onMsg);
    setTimeout(() => finish({ n: 1, texts: [''] }), 10000);
    f.src = url + '#wc=count';
    document.body.append(f);
  });
}

// ── 도구 카드: 타이머 · 무대 메시지 · 이름 자막 · 자동 넘김 (ProPresenter 의 Timers·Stage Messages·Props·Timeline 참고) ──
function renderTools() {
  if ($('#tmSvcTime') && document.activeElement !== $('#tmSvcTime')) $('#tmSvcTime').value = service()?.time || '';
  const box = $('#tools'); if (!box || !snap) return;
  const L = snap.live;
  // 타이머
  $('#tmState').textContent = L.timer ? `${L.timer.label || '타이머'}${L.timer.paused != null ? ' · 멈춤' : ''}${L.timer.hidden ? ' · 숨김' : ''} · ` : '꺼짐';
  $('#tmStop').disabled = !L.timer;
  // 멈춤 ↔ 계속 · 숨기기 ↔ 보이기
  $('#tmPause').disabled = $('#tmHide').disabled = !L.timer;
  $('#tmPause').textContent = L.timer?.paused != null ? '▶ 계속' : '⏸ 멈춤';
  $('#tmHide').textContent = L.timer?.hidden ? '보이기' : '숨기기';
  // 무대 메시지
  $('#msgState').textContent = L.msg ? `보내는 중: ${L.msg}` : '';
  $('#msgClear').disabled = !L.msg;
  // 이름 자막
  const props = S?.props || [];
  $('#propList').innerHTML = props.map(p => `<button class="btn sm toggle ${L.prop === p.id ? 'on' : ''}" data-prop="${p.id}" title="${esc(p.sub || '')}">${esc(p.text)}</button>`).join('')
    || '<span class="muted small">✎ 로 이름 자막을 만드세요</span>';
  $('#propList').querySelectorAll('[data-prop]').forEach(b => (b.onclick = () => goLive({ prop: L.prop === b.dataset.prop ? null : b.dataset.prop })));
  renderInterpret();
  // 자동 넘김
  const a = L.auto;
  $('#autoBtn').classList.toggle('on', !!a);
  $('#autoBtn').textContent = a ? `⏩ 자동 넘김 중 (${a.sec}초)` : '⏩ 자동 넘김 시작';
  if (a) { $('#autoSec').value = String(a.sec); $('#autoLoop').checked = a.loop; }
  // 🎵 반주
  const g = L.bgm;
  $('#bgmBar').classList.toggle('hidden', !g);
  if (g) {
    $('#bgmTitle').textContent = '🎵 ' + (g.title || '반주') + (g.fade ? ' — 줄이는 중…' : g.playing ? '' : ' — 잠깐 멈춤');
    $('#bgmPlay').textContent = g.playing && !g.fade ? '⏸ 잠깐 멈춤' : '▶ 계속';
    $('#bgmPlay').classList.toggle('primary', !g.playing || !!g.fade);
    $('#bgmLoop').checked = !!g.loop; $('#bgmSound').value = g.sound || 'tv';
    if (!$('#bgmVol')._drag) $('#bgmVol').value = g.vol || 80;
  }
  markAudioPlay();
  const tabs = $('#toolsSum'); tabs.textContent = [g && '🎵', L.yt && '▶', L.timer && '⏱', L.msg && '💬', L.prop && '🏷', a && '⏩'].filter(Boolean).join(' ');
  // 유튜브 영상
  const y = L.yt;
  $('#ytCtl').classList.toggle('hidden', !y);
  if (y) {
    $('#ytTitle').textContent = (y.file ? '📁 ' : '') + (y.title || ('YouTube ' + y.id));
    $('#ytPlay').textContent = y.playing ? '⏸ 일시정지' : '▶ 재생';
    $('#ytPlay').classList.toggle('primary', !y.playing);
    $('#ytTv').checked = !!y.tv; $('#ytObs').checked = !!y.obs; $('#ytStage').checked = !!y.stage; $('#ytHide').checked = !!y.hide; $('#ytSound').value = y.sound || 'tv';
    if ($('#ytPlace')) { $('#ytPlace').value = y.place || 'full'; if (!$('#ytSize')._drag) $('#ytSize').value = y.psz || 35; $('#ytSize').closest('label').classList.toggle('hidden', !y.place || y.place === 'full' || y.place === 'free'); }
    if (y.title && !y.file) ytRemember(y.id, y.title);
  }
  // ▶ 영상 조작 막대 (미리보기 아래)
  const vb = $('#vbar');
  if (vb) {
    vb.classList.toggle('hidden', !y);
    if (y) {
      $('#vbTitle').textContent = (y.error ? '⚠ ' : y.file ? '📁 ' : '▶ ') + (y.title || (y.file ? '내 영상' : 'YouTube ' + y.id));
      $('#vbPlay').textContent = y.error ? '▶ 다시' : y.playing ? '⏸ 일시정지' : '▶ 재생';
      $('#vbPlay').classList.toggle('primary', !y.playing);
      vb.classList.toggle('err', !!y.error);
    }
  }
  if (y?.item && y.item !== renderTools._vItem && $('#ytBox')) $('#ytBox').open = true;   // 🎬 영상 자료가 나가면 조작판을 펼쳐 ▶ 재생이 보이게
  renderTools._vItem = y?.item || '';
  markVideoPlay();
  tickTools();
}
// 최근에 띄운 유튜브 영상 (이 컴퓨터에만 기억)
function ytRecent() { try { return JSON.parse(localStorage.getItem('wc-yt-recent') || '[]').filter(r => /^[\w-]{11}$/.test(r.id)); } catch { return []; } }
function ytRemember(id, title) {
  const list = ytRecent();
  if (list[0]?.id === id && list[0]?.title === title) return;
  try { localStorage.setItem('wc-yt-recent', JSON.stringify([{ id, title }, ...list.filter(r => r.id !== id)].slice(0, 6))); } catch {}
  drawYtRecent();
}
function drawYtRecent() {
  const box = $('#ytRecent'); if (!box) return;
  const list = ytRecent();
  box.innerHTML = list.length ? '<span class="small muted">최근</span>' + list.map((r, i) => `<button class="btn sm" data-ytr="${i}" title="${esc(r.title)}" style="max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.title)}</button>`).join('') : '';
  box.querySelectorAll('[data-ytr]').forEach(b => (b.onclick = () => goLive({ yt: { open: list[+b.dataset.ytr].id, playing: false } })));
}
// 내 영상 목록 (🖼 미디어의 영상 파일)
async function drawYtFiles() {
  const sel = $('#ytFile'); if (!sel) return;
  const keep = sel.value;
  const list = (await api('GET', '/api/media').catch(() => [])).filter(f => /\.(mp4|mov|m4v|webm)$/i.test(f.url));
  sel.innerHTML = `<option value="">📁 내 영상 고르기… ${list.length ? `(${list.length}개)` : '(＋ 로 올리기)'}</option>` +
    list.map(f => `<option value="${esc(f.url)}">${esc(f.name)}</option>`).join('');
  if (list.some(f => f.url === keep)) sel.value = keep;
}
const ytNow = () => {
  const y = snap?.live?.yt; if (!y) return 0;
  if (snap.now && !snap._recv) snap._recv = Date.now();
  const now = snap.now + (Date.now() - (snap._recv || Date.now()));
  return Math.max(0, y.pos + (y.playing ? (now - y.at) / 1000 : 0));
};
// 예배당 화면이 영상을 못 틀면 한 번 알림 (같은 영상·같은 오류는 다시 알리지 않음)
const YT_WHY = { '2': '유튜브 주소가 잘못되었습니다', '5': '이 화면에서 재생할 수 없는 영상입니다', '100': '없거나 비공개인 영상입니다', '101': '유튜브 밖에서는 재생할 수 없는 영상입니다 (퍼가기 막힘·끝난 생방송 등)', '150': '유튜브 밖에서는 재생할 수 없는 영상입니다 (퍼가기 막힘·끝난 생방송 등)', stuck: '영상이 시작되지 않습니다 (끝난 생방송·연령 제한 영상 등)', file: '영상 파일을 열 수 없습니다 (mp4 파일을 권합니다)' };
// 퍼가기 막힘(101·150)·화면 확인 실패(152·153)인데 다른 곳 재생이 허용된 영상(서버가 확인) → 영상 탓이 아님 (사용자 의견: 내가 올린 영상도 안 뜸)
const YT_NET = '이 영상은 다른 곳 재생이 허용되어 있는데 이 컴퓨터에서 막혔습니다 · 교회 인터넷의 유해 사이트 차단(유튜브 제한 모드)·보안 프로그램·브라우저 설정을 확인하세요 (휴대폰 핫스팟으로 바꿔 보면 알 수 있습니다)';
const ytWhy = y => (['101', '150', '152', '153'].includes(String(y.error)) && y.embedOk) ? YT_NET : (YT_WHY[y.error] || '알 수 없는 오류');
let ytErrSeen = '';
function ytErrToast(y) {
  const k = y.error ? y.id + '|' + y.error + '|' + (y.embedOk ? 1 : 0) : '';
  if (k === ytErrSeen) return;
  ytErrSeen = k; if (!k) return;
  toast(`⚠ 예배당 화면에서 영상을 틀지 못했습니다 · ${ytWhy(y)} · 화면에서는 영상을 내렸습니다`);
  clearTimeout($('#toast')._h); $('#toast')._h = setTimeout(() => $('#toast').classList.remove('show'), 9000);
}
function tickTools() {
  if (!snap || !$('#tmLeft')) return;
  const y = snap.live.yt;
  if (y) {
    const t = Math.min(ytNow(), y.dur || Infinity), seek = $('#ytSeek');
    $('#ytTime').textContent = WC.fmt(Math.round(t)).replace(/^-/, '') + (y.dur ? ' / ' + WC.fmt(y.dur) : '');
    seek.disabled = !y.dur; seek.max = y.dur || 100;
    if (!seek._drag) seek.value = Math.round(t);
    document.querySelectorAll('#slides .vseek:not(.hidden)').forEach(sk => { if (!sk._drag) sk.value = Math.round(t); });   // 영상 칸의 위치 막대도
    const vs = $('#vbSeek');
    if (vs) {
      $('#vbTime').textContent = y.error ? '틀 수 없음' : y.ended ? '끝남 · ' + WC.fmt(y.dur || 0) : $('#ytTime').textContent;
      vs.disabled = !y.dur || !!y.error; vs.max = y.dur || 100;
      if (!vs._drag) vs.value = Math.round(t);
    }
    $('#ytState').textContent = y.error ? '⚠ 틀 수 없는 영상' : y.ended ? '끝남' : y.playing ? '재생 중' : '일시정지';
    ytErrToast(y);
  } else $('#ytState').textContent = '';
  const t = snap.live.timer;
  if (!t) { $('#tmLeft').textContent = ''; return; }
  if (snap.now && !snap._recv) snap._recv = Date.now();
  const left = t.paused != null ? Math.round(t.paused / 1000) : Math.round((t.end - (snap.now + (Date.now() - (snap._recv || Date.now())))) / 1000);   // 멈췄으면 남은 시간 그대로
  $('#tmLeft').textContent = WC.fmt(left);
  $('#tmLeft').classList.toggle('over', left < 0);
}
function initTools() {
  if (IS_EDITOR || !$('#tools')) return;
  const timer = () => ({ label: $('#tmLabel').value.trim(), tv: $('#tmTv').value, obs: $('#tmObs').checked });
  // [시작]: 분 칸이 비어 있고 시각을 골라 두었으면 그 시각까지 (시각만 바꾸고 시작을 눌러도 5분이 되지 않게)
  $('#tmGo').onclick = () => {
    const m = +$('#tmMin').value, u = $('#tmUntil').value;
    if (!m && u) return goLive({ timer: { ...timer(), until: u } });
    goLive({ timer: { ...timer(), min: m || 5 } });
  };
  $('#tmMin').oninput = () => { if ($('#tmMin').value) $('#tmUntil').value = ''; };   // 둘 중 마지막에 넣은 것으로
  $('#tmUntil').oninput = () => { if ($('#tmUntil').value) $('#tmMin').value = ''; };
  $('#tmUntilGo').onclick = () => { const v = $('#tmUntil').value; if (!v) return toast('시각을 고르세요'); goLive({ timer: { ...timer(), until: v } }); };
  $('#tmStop').onclick = () => goLive({ timer: null });
  $('#tmPause').onclick = () => { const t = snap?.live?.timer; if (t) goLive({ timerPause: t.paused == null }); };
  $('#tmHide').onclick = () => { const t = snap?.live?.timer; if (t) goLive({ timerHide: !t.hidden }).then(() => toast(t.hidden ? '타이머를 다시 보이게 했습니다' : '타이머를 숨겼습니다 (프롬프터에는 보임)')).catch(() => {}); };
  // 예배 시간: 예배 순서마다 저장. 정하거나 ▶를 누르면 '예배 시작까지' 타이머가 바로 시작 (정각에 사라짐)
  const svcTimer = () => {
    const v = $('#tmSvcTime').value; if (!v) return toast('예배 시간을 정하세요');
    // 예배당 화면 표시가 '안 보임'이면: 미디어 배경이 있으면 배경 위에 타이머만(로고처럼), 없으면 화면 가득
    const tv = $('#tmTv').value === 'none' ? (snap?.live?.mediaBg ? 'over' : 'big') : $('#tmTv').value;
    goLive({ timer: { label: '예배 시작까지', tv, obs: $('#tmObs').checked, until: v } }).then(() => toast(`${v} 예배 시작까지 타이머를 시작했습니다`)).catch(() => {});
  };
  $('#tmSvcGo').onclick = svcTimer;
  $('#tmSvcTime').onchange = async () => {
    const s = service(); if (s) { s.time = $('#tmSvcTime').value; await api('PUT', '/api/services/' + s.id, { time: s.time }).catch(() => {}); }
    svcTimer();
  };
  // 표시 방법·유튜브에도를 바꾸면 도는 타이머에 바로 (남은 시간·시각 그대로)
  const retimer = () => {
    const t = snap?.live?.timer; if (!t) return;
    // 멈춤·숨김 상태도 그대로 (멈췄으면 붙잡아 둔 남은 시간으로 다시 만들고 곧바로 멈춤)
    const keep = { ...(t.paused != null ? { timerPause: true } : {}), ...(t.hidden ? { timerHide: true } : {}) };
    goLive({ timer: { ...timer(), label: t.label, ...(t.clock && t.paused == null ? { until: new Date(t.end).toTimeString().slice(0, 5) } : { min: Math.max(0, (t.paused != null ? t.paused : t.end - Date.now()) / 60000) }) }, ...keep });
  };
  $('#tmTv').onchange = retimer; $('#tmObs').onchange = retimer;
  const send = () => { const v = $('#msgIn').value.trim(); if (!v) return; goLive({ msg: v }); $('#msgIn').value = ''; toast('프롬프터에 메시지를 보냈습니다'); };
  $('#msgSend').onclick = send;
  $('#msgIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  $('#msgClear').onclick = () => goLive({ msg: '' });
  initInterpret();
  document.querySelectorAll('[data-msg]').forEach(b => (b.onclick = () => { goLive({ msg: b.dataset.msg }); toast('프롬프터에 메시지를 보냈습니다'); }));
  // 유튜브 영상
  const ytOpen = () => {
    const v = $('#ytUrl').value.trim(); if (!v) return toast('유튜브 주소를 붙여 넣으세요');
    // 멈춘 채로 띄움 (사용자 의견: 바로 재생되면 크기·자리를 맞추는 모습이 그대로 보임) → 크기·자리를 맞춘 뒤 ▶ 재생
    goLive({ yt: { open: v, playing: false } }).then(() => {
      if (!snap?.live?.yt) return toast('유튜브 주소를 알아보지 못했습니다');
      $('#ytUrl').value = ''; toast('멈춘 채로 띄웠습니다 — 크기·자리를 맞춘 뒤 ▶ 재생');
    }).catch(() => {});
  };
  $('#ytOpen').onclick = ytOpen;
  // 내 영상: 🖼 미디어에 올린 영상 파일 (인터넷 없이)
  const fileOpen = () => {
    const f = $('#ytFile').value; if (!f) return toast('틀 영상을 고르세요 (없으면 ＋ 로 올리기)');
    goLive({ yt: { file: f, playing: false } }).then(() => { if (snap?.live?.yt?.file === f) toast('멈춘 채로 띄웠습니다 — 크기·자리를 맞춘 뒤 ▶ 재생'); else toast('영상을 틀지 못했습니다'); }).catch(() => {});
  };
  $('#ytFileOpen').onclick = fileOpen;
  $('#ytFile').ondblclick = fileOpen;
  $('#ytFileUp').onchange = async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    const fd = new FormData(); files.forEach(f => fd.append('files', f));
    toast('올리는 중… (영상이 크면 시간이 걸립니다)');
    const up = await api('POST', '/api/media', fd).catch(() => null); if (!up) return;
    await loadMediaBin().catch(() => {}); await drawYtFiles();
    const v = up.find(x => /\.(mp4|mov|m4v|webm)$/i.test(x.url)); if (v) $('#ytFile').value = v.url;
    toast('올렸습니다. ▶ 띄우기를 누르세요');
  };
  $('#ytBox').addEventListener('toggle', () => { if ($('#ytBox').open) drawYtFiles(); });
  drawYtFiles();
  $('#ytUrl').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ytOpen(); } });
  $('#ytPlay').onclick = () => goLive({ yt: { playing: !snap?.live?.yt?.playing } });
  $('#ytBack').onclick = () => goLive({ yt: { step: -10 } });
  $('#ytFwd').onclick = () => goLive({ yt: { step: 10 } });
  $('#ytRestart').onclick = () => goLive({ yt: { seek: 0 } });
  $('#ytStop').onclick = () => goLive({ yt: null });
  // ▶ 영상 조작 막대 (미리보기 아래) — 도구의 영상 조작판과 같은 명령
  if ($('#vbar')) {
    $('#vbPlay').onclick = () => goLive({ yt: { playing: !snap?.live?.yt?.playing || !!snap?.live?.yt?.error } });
    $('#vbBack').onclick = () => goLive({ yt: { step: -10 } });
    $('#vbFwd').onclick = () => goLive({ yt: { step: 10 } });
    $('#vbRestart').onclick = () => goLive({ yt: { seek: 0 } });
    $('#vbStop').onclick = () => goLive({ yt: null });
    const vs = $('#vbSeek');
    vs.oninput = () => { vs._drag = true; $('#vbTime').textContent = WC.fmt(+vs.value) + (snap?.live?.yt?.dur ? ' / ' + WC.fmt(snap.live.yt.dur) : ''); };
    vs.onchange = () => { vs._drag = false; goLive({ yt: { seek: +vs.value } }).catch(() => {}); };
  }
  const seek = $('#ytSeek');
  seek.oninput = () => { seek._drag = true; };
  seek.onchange = () => { seek._drag = false; goLive({ yt: { seek: +seek.value } }); };
  for (const k of ['tv', 'obs', 'stage', 'hide']) $('#yt' + k[0].toUpperCase() + k.slice(1)).onchange = e => goLive({ yt: { [k]: e.target.checked } });   // hide: 🔈 소리만
  $('#ytSound').onchange = e => goLive({ yt: { sound: e.target.value } });
  // 크기·자리 (예배당 화면): 화면 가득 / 구석에 작게 — 고른 것은 다음 영상에도 그대로
  $('#ytPlace').onchange = e => e.target.value === 'free' ? openYtDrag() : goLive({ yt: { place: e.target.value } });
  $('#ytDrag').onclick = openYtDrag;
  $('#ytSize').oninput = () => { $('#ytSize')._drag = true; };
  $('#ytSize').onchange = e => { $('#ytSize')._drag = false; goLive({ yt: { psz: +e.target.value } }); };
  drawYtRecent();
  $('#propEdit').onclick = openProps;
  $('#autoBtn').onclick = () => {
    if (snap?.live?.auto) return goLive({ auto: null });
    if (!snap?.live?.itemId) return toast('먼저 자료의 슬라이드를 하나 띄우세요');
    goLive({ auto: { sec: +$('#autoSec').value, loop: $('#autoLoop').checked } });
  };
  setInterval(() => {
    tickTools();
    if (snap) { const v = snap.hold || snap; WC.tick($('#pvMain'), v, 'main'); WC.tick($('#pvOverlay'), v, 'overlay'); }
  }, 1000);
}
// 이름 자막 목록 편집
function openProps() {
  const props = JSON.parse(JSON.stringify(S.props || []));
  const body = openDlg(`
    <div class="dlg-head"><h3>🏷 이름 자막</h3><button class="icon" data-x>✕</button></div>
    <p class="muted small">설교자·특송·순서 맡은 분 이름을 화면 아래(또는 위) 띠로 띄웁니다. 운영 화면 도구 카드에서 누르면 켜지고, 다시 누르면 꺼집니다. 슬라이드를 넘겨도 계속 보입니다.<br>🎨 바 모양을 고를 수 있고, 색은 🎨 자막 스타일의 방송 자막 색을 따릅니다.</p>
    <div id="pRows"></div>
    <div class="row"><button class="btn sm" id="pAdd">＋ 이름 자막 추가</button></div>
    <div id="pPv" class="wc-screen pv" style="max-width:480px;margin-top:10px"></div>
    <div class="dlg-foot"><button class="btn" data-x>취소</button><button class="btn primary" id="pSave">저장</button></div>`);
  const rows = body.querySelector('#pRows');
  const paint = p => WC.render(body.querySelector('#pPv'), { slide: { text: '' }, style: S.style, live: {}, prop: p || props[0], item: null }, 'main', { fade: false });
  function draw() {
    rows.innerHTML = props.map((p, i) => `<div class="row wrap" data-i="${i}" style="border-top:1px solid var(--line);padding-top:8px">
      <input data-k="text" placeholder="큰 글 (예: 설교 · 홍길동 목사)" value="${esc(p.text)}" style="flex:2;min-width:200px">
      <input data-k="sub" placeholder="작은 글 (예: 말씀 제목)" value="${esc(p.sub || '')}" style="flex:2;min-width:200px">
      <select data-k="where" style="width:auto"><option value="both" ${p.where === 'both' ? 'selected' : ''}>예배당+유튜브</option><option value="tv" ${p.where === 'tv' ? 'selected' : ''}>예배당만</option><option value="obs" ${p.where === 'obs' ? 'selected' : ''}>유튜브만</option></select>
      <select data-k="pos" style="width:auto"><option value="bottom" ${p.pos !== 'top' ? 'selected' : ''}>아래</option><option value="top" ${p.pos === 'top' ? 'selected' : ''}>위</option></select>
      <select data-k="bar" style="width:auto" title="🎨 바 모양 — 색은 🎨 자막 스타일의 방송 자막 색(바 색·강조 색)을 따릅니다">${WC.BARS.map(v => `<option value="${v}" ${(p.bar || 'box') === v ? 'selected' : ''}>🎨 ${esc(BAR_NAMES[v])}</option>`).join('')}</select>
      <button class="icon" data-rm title="지우기">🗑</button></div>`).join('') || '<p class="muted">아직 없습니다.</p>';
    rows.querySelectorAll('[data-i]').forEach(r => {
      const p = props[+r.dataset.i];
      r.querySelectorAll('[data-k]').forEach(el => el.addEventListener('input', () => { p[el.dataset.k] = el.value; paint(p); }));
      r.querySelector('[data-rm]').onclick = () => { props.splice(+r.dataset.i, 1); draw(); };
      r.addEventListener('focusin', () => paint(p));
    });
    paint();
  }
  body.querySelector('#pAdd').onclick = () => { props.push({ text: '', sub: '', where: 'both', pos: 'bottom' }); draw(); rows.lastElementChild?.querySelector('input')?.focus(); };
  body.querySelector('#pSave').onclick = async () => { S.props = await api('PUT', '/api/props', { props }); closeDlg(); toast('저장했습니다'); };
  body.querySelectorAll('[data-x]').forEach(b => (b.onclick = closeDlg));
  draw();
}

// ── 칸 너비 조절: 경계를 끌면 바뀌고, 이 컴퓨터에 기억 (두 번 누르면 처음대로) ──
const SPLIT = { l: { v: '--lw', min: 180, max: 560, def: 290 }, r: { v: '--rw', min: 300, max: 900, def: 420 } };
function initSplits() {
  const lay = $('.layout');
  const apply = (k, px) => lay.style.setProperty(SPLIT[k].v, px + 'px');
  for (const k of Object.keys(SPLIT)) { try { const v = +localStorage.getItem('wc-split-' + k); if (v) apply(k, v); } catch {} }
  document.querySelectorAll('[data-split]').forEach(h => {
    const k = h.dataset.split, c = SPLIT[k];
    h.addEventListener('pointerdown', e => {
      e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('drag'); document.body.classList.add('resizing');
      const x0 = e.clientX, w0 = (k === 'l' ? $('.left') : $('.right')).getBoundingClientRect().width;
      let w = w0;
      const move = ev => {
        // 가운데 슬라이드 칸이 너무 좁아지지 않게 (최소 360px)
        const room = lay.clientWidth - 12 - 360 - (k === 'l' ? ($('.right')?.offsetWidth || 0) : $('.left').offsetWidth);
        w = Math.round(Math.max(c.min, Math.min(c.max, room, w0 + (k === 'l' ? 1 : -1) * (ev.clientX - x0))));
        apply(k, w);
      };
      const up = () => {
        h.removeEventListener('pointermove', move); h.classList.remove('drag'); document.body.classList.remove('resizing');
        try { localStorage.setItem('wc-split-' + k, w); } catch {}
      };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up, { once: true });
      h.addEventListener('pointercancel', up, { once: true });
    });
    h.addEventListener('dblclick', () => { apply(k, c.def); try { localStorage.removeItem('wc-split-' + k); } catch {} toast('처음 너비로 되돌렸습니다'); });
  });
}

// ── 슬라이드와 미디어 배경 사이 높이 조절 (기억, 두 번 누르면 처음대로) ──
function initHSplit() {
  const h = $('[data-hsplit]'), bin = $('.mbin'), center = $('.center');
  if (!h || !bin) return;
  const apply = px => { bin.style.setProperty('--mbh', px + 'px'); bin.classList.add('sized'); };
  try { const v = +localStorage.getItem('wc-split-m'); if (v) apply(v); } catch {}
  h.addEventListener('pointerdown', e => {
    e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('drag'); document.body.classList.add('vresizing');
    if (bin.classList.contains('fold')) { bin.classList.remove('fold'); try { localStorage.setItem('wc-mb-fold', '0'); } catch {} }
    const y0 = e.clientY, h0 = bin.getBoundingClientRect().height;
    let px = h0;
    const move = ev => {
      // 위쪽 슬라이드 칸은 최소 160px, 미디어 칸은 최소 90px
      const max = center.clientHeight - 160 - h.offsetHeight;
      px = Math.round(Math.max(90, Math.min(max, h0 - (ev.clientY - y0))));
      apply(px);
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.classList.remove('drag'); document.body.classList.remove('vresizing');
      try { localStorage.setItem('wc-split-m', px); } catch {}
    };
    h.addEventListener('pointermove', move);
    h.addEventListener('pointerup', up, { once: true });
    h.addEventListener('pointercancel', up, { once: true });
  });
  h.addEventListener('dblclick', () => {
    bin.classList.remove('sized'); bin.style.removeProperty('--mbh');
    try { localStorage.removeItem('wc-split-m'); } catch {}
    toast('처음 높이로 되돌렸습니다');
  });
}

// ── 프로그램 창 크기·위치 기억: 다음에 켤 때 그 크기로 열림 ──
function initWinMemory() {
  let t;
  const save = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (stopped || document.fullscreenElement) return;
      fetch('/api/window', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ w: outerWidth, h: outerHeight, x: screenX, y: screenY }) }).catch(() => {});
    }, 800);
  };
  addEventListener('resize', save);
  // 창을 옮기기만 할 때는 resize 가 안 생기므로 가끔 위치를 확인
  let last = screenX + ',' + screenY;
  setInterval(() => { const now = screenX + ',' + screenY; if (now !== last) { last = now; save(); } }, 3000);
}

// ── 이벤트 연결 ─────────────────────────────────
function bind() {
  $('#search').oninput = e => { search = e.target.value; renderLib(); };
  try { $('#libSort').value = localStorage.getItem('wc-libSort') || 'recent'; } catch {}
  initLibPick();
  $('#libSort').onchange = e => { try { localStorage.setItem('wc-libSort', e.target.value); } catch {} renderLib(); };
  $('#serviceSel').onchange = async e => { await api('PUT', '/api/current-service', { id: e.target.value }); };
  $('#svcNew').onclick = newService;
  if (IS_EDITOR) $('#svcMove').classList.add('hidden');   // 운영 컴퓨터에서만
  $('#svcExport').onclick = () => {
    const s = service(); if (!s) return toast('내보낼 예배 순서가 없습니다');
    location.href = `/api/services/${s.id}/export`;
    toast('📤 내려받습니다 — 가사·말씀이 들어 있으니 우리 교회 컴퓨터에서만 쓰세요');
  };
  $('#svcImport').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importService(f).catch(err => toast(err.message)); };
  $('#songImport').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; importSongs(fs); };
  $('#svcConti').onclick = () => openConti();
  $('#svcEdit').onclick = async () => {
    const s = service(); if (!s) return;
    const name = prompt('예배 이름', s.name); if (name == null) return;
    const date = prompt('날짜', s.date) ?? s.date;
    await api('PUT', '/api/services/' + s.id, { name, date });
  };
  $('#svcDel').onclick = async () => { const s = service(); if (s && confirm(`'${s.name}' 순서를 삭제할까요?\n(찬양은 자료실에 남고, 말씀·광고·문구는 함께 지워집니다)`)) await api('DELETE', '/api/services/' + s.id); };
  $('#newSong').onclick = () => openItemEditor(null);
  $('#newNotice').onclick = () => openItemEditor(null, null, { type: 'notice', title: '광고', theme: defTheme('notice', defTheme('song')), slides: [{ text: '교회 소식\n내용을 적으세요' }] });
  $('#newHtml').onclick = openHtmlChoice;
  $('#newPhrase').onclick = openPhrases;
  // 빈 편집 창: 고르기 창 없이 바로 직접 적기
  $('#newBlankText').onclick = () => openItemEditor(null, null, { type: 'text', title: '새 문구', theme: '', slides: [{ text: '' }] });
  $('#libNewSong').onclick = () => openItemEditor(null, null, { type: 'song', title: '새 찬양', theme: defTheme('song'), slides: [{ text: '' }], _lib: true });
  $('#newBible').onclick = openBible;
  $('#newHymn').onclick = openHymn;
  $('#newReading').onclick = openReading;
  $('#newScore').onclick = openScore;
  $('#newPpt').onclick = openPpt;
  $('#newVideo').onclick = () => openVideoItem(null);
  $('#newAudio').onclick = () => openAudioItem(null);
  // 🎵 반주 조작판 (반주가 나오는 동안 🧰 도구 맨 위에)
  $('#bgmPlay').onclick = () => { const g = snap?.live?.bgm; if (g) goLive({ bgm: { playing: !g.playing || !!g.fade } }).catch(() => {}); };
  $('#bgmFade').onclick = () => goLive({ bgm: { fade: true } }).catch(() => {});
  $('#bgmLoop').onchange = e => goLive({ bgm: { loop: e.target.checked } }).catch(() => {});
  $('#bgmSound').onchange = e => goLive({ bgm: { sound: e.target.value } }).catch(() => {});
  $('#bgmVol').oninput = () => { $('#bgmVol')._drag = true; };
  $('#bgmVol').onchange = e => { $('#bgmVol')._drag = false; goLive({ bgm: { vol: +e.target.value } }).catch(() => {}); };
  $('#editItem').onclick = () => selId && openItemEditor(selId);
  $('#tagBtn').onclick = () => { if (tagMode) { tagMode = null; renderSlides(); } else if (item(selId)) startTagMode(item(selId)); };
  // ▦ 칸 크기: 이 컴퓨터(브라우저)에 기억
  { const sel = $('#slideCols'), apply = v => { if (['1', '2', '3'].includes(v)) $('#slides').dataset.cols = v; else delete $('#slides').dataset.cols; };
    const v0 = lsGet('wc-cols') || ''; sel.value = ['1', '2', '3'].includes(v0) ? v0 : ''; apply(sel.value);
    sel.onchange = () => { lsSet('wc-cols', sel.value); apply(sel.value); scrollToLive?.($('#slides')); }; }
  $('#allView').onclick = async () => {
    const on = !allViewOn();
    if (IS_EDITOR) lsSet('wc-all-view', on ? '1' : '0');
    else { S.settings.continuous = on; await api('PUT', '/api/settings', { continuous: on }); }
    renderSlides(); if (on) scrollToLive($('#slides'), true);
    toast(on ? '전체 이어 보기 — 자료 끝에서 → 를 누르면 다음 자료로 이어집니다' : '이 자료만 보기');
  };
  // 찬양마다 배경 영상: 아래 자료실의 영상을 슬라이드 칸에 끌어다 놓으면 이 자료에 저장
  const slidesBox = $('#slides');
  const isMediaDrag = e => [...(e.dataTransfer?.types || [])].includes('application/x-wc-media');
  slidesBox.addEventListener('dragover', e => { if (!isMediaDrag(e) || !selId) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; slidesBox.classList.add('drop-on'); });
  slidesBox.addEventListener('dragleave', e => { if (!slidesBox.contains(e.relatedTarget)) slidesBox.classList.remove('drop-on'); });
  slidesBox.addEventListener('drop', async e => {
    slidesBox.classList.remove('drop-on');
    const url = e.dataTransfer.getData('application/x-wc-media');
    if (!url) return;
    e.preventDefault();
    const it = item(selId); if (!it) return;
    if (!isVid(url)) { toast('배경으로 저장할 수 있는 것은 영상(mp4·mov·webm)입니다'); return; }
    await api('PUT', '/api/items/' + it.id, { motionVideo: url });
    it.motionVideo = url; renderSlides();   // 서버 알림을 기다리지 않고 바로 표시
    toast(I18N.lang === 'en' ? `Saved as the background video of '${it.title}' — shown behind its text slides` : `'${it.title}' 배경 영상으로 저장했습니다 — 글자 슬라이드 뒤에 늘 깔립니다`);
  });
  $('#itemVidOff').onclick = async () => {
    const it = item(selId); if (!it) return;
    await api('PUT', '/api/items/' + it.id, { motionVideo: '' });
    it.motionVideo = ''; renderSlides();
    toast('이 자료의 배경 영상을 뺐습니다');
  };
  initSplits();
  $('#addBlank').onclick = () => addBlankSlide().catch(e => toast(e.message));
  // ↶ 되돌리기 · ↷ 다시 하기 (⌘Z · ⌘⇧Z, 윈도우 Ctrl+Z · Ctrl+Y)
  $('#checkBtn') && ($('#checkBtn').onclick = openPrecheck);
  $('#undoBtn').onclick = () => doUndo(false);
  $('#redoBtn').onclick = () => doUndo(true);
  api('GET', '/api/undo').then(showUndo).catch(() => {});
  $('#styleBtn').onclick = () => openStyle();   // 클릭 정보가 '고치던 스타일'로 넘어가지 않게
  $('#mediaBtn').onclick = () => openMediaPicker(null, null);
  if (IS_EDITOR) return;

  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openOnScreen(b.dataset.open));
  $('#obsBtn').onclick = openOBS;
  $('#keysBtn').onclick = openKeys;
  $('#settingsBtn').onclick = openSettings;
  $('#quitBtn').onclick = async () => {
    if (!confirm('라온예배송출 프로그램을 끌까요?\n(예배당 화면·프롬프터 창도 함께 닫히고, OBS 자막도 꺼집니다)')) return;
    stopped = true;
    await api('POST', '/api/quit');   // 서버가 모든 화면에 '종료'를 알림 → 예배당 화면·프롬프터 창이 스스로 닫힘
    closeOpenedWins();
    document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;font-size:18px">라온예배송출을 종료했습니다. 이 창은 닫으셔도 됩니다.</div>';
    setTimeout(() => window.close(), 800);
  };
  $('#prev').onclick = () => goLive({ step: -1 });
  $('#next').onclick = () => goLive({ step: 1 });
  $('#black').onclick = () => goLive({ black: !snap.live.black });
  $('#clear').onclick = () => goLive({ clear: !snap.live.clear });
  $('#logo').onclick = () => goLive({ logo: !snap.live.logo });
  $('#reset').onclick = () => goLive({ reset: true });
  $('#holdBtn').onclick = () => goLive({ hold: !snap.hold });
  $('#soBtn').onclick = () => openStagePick().catch(e => toast(e.message));
  $('#soPlay').onclick = () => sendStage({ playing: !snap.stageOnly?.playing });
  $('#soStop').onclick = () => sendStage({ stop: true });
  $('#soSound').onchange = e => sendStage({ sound: e.target.checked });
  $('#soOff').onclick = () => sendStage({ off: true });
  $('#holdOff').onclick = () => goLive({ hold: false });
  $('#overlayOff').onclick = () => goLive({ overlayOff: !snap.live.overlayOff });
  const stSize = v => api('PUT', '/api/settings', { stageSize: v }).catch(e => toast(e.message));
  $('#stSmaller').onclick = () => stSize((snap.stageSize || 100) - 10);
  $('#stBigger').onclick = () => stSize((snap.stageSize || 100) + 10);
  $('#stSizeVal').onclick = () => stSize(100);   // 숫자를 누르면 처음 크기
  $('#stageMain').onclick = () => { const on = !snap.stageMain; api('PUT', '/api/settings', { stageMain: on }).then(() => toast(on ? '프롬프터에도 예배당 화면과 똑같이 나갑니다' : '프롬프터는 글자·다음 가사·시계로 나옵니다')).catch(() => {}); };
  $('#obsMain').onclick = () => goLive({ obsMain: !snap.live.obsMain }).then(() => toast(snap.live.obsMain ? '유튜브(OBS)에도 예배당 화면과 똑같이 나갑니다' : '유튜브(OBS)는 다시 자막 바로 나갑니다')).catch(() => {});
  // 👤 사람 화면(P): 유튜브에는 그림 대신 사람(카메라) 화면만. 예배당 TV는 그대로
  $('#pip').onclick = () => { const on = !snap.live.camOnly; goLive({ camOnly: on }).catch(() => {}); toast(on ? '유튜브에는 사람(카메라) 화면만 나갑니다 — 그림은 예배당 TV에만' : '유튜브에 그림도 다시 나갑니다'); };
  $('#tvNoImg').onclick = () => { const on = !snap.live.tvNoImg; goLive({ tvNoImg: on }).catch(() => {}); toast(on ? '예배당 TV에 그림을 내보내지 않습니다 (글자는 그대로)' : '예배당 TV에 그림도 다시 나갑니다'); };
  $('#motionOn').onclick = () => api('PUT', '/api/style', { main: { motionOn: snap.style.main.motionOn === false } });
  document.querySelectorAll('[data-size]').forEach(b => b.onclick = () => { const [grp, d] = b.dataset.size.split(':'); bumpSize(grp, +d); });
  initMediaBin();
  initOverlayQuick();
  initWinMemory();
  initHSplit();
  initTools();

  addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && (e.key === 'f' || e.key === 'F') && !dlg.open) { e.preventDefault(); $('#search').focus(); $('#search').select(); return; }   // 빠른 찾기
    if (inactive) return;
    if (dlg.open || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    const k = e.key;
    if (k === '?' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openKeys(); return; }   // ⌨ 단축키 안내
    if ((e.metaKey || e.ctrlKey) && /^[a-z]$/i.test(k)) {   // ⌘C · ⌘V: 예배 순서 항목 복사·붙여넣기 (⌘ 를 누른 채로는 B·C·L 같은 한 글자 단축키가 눌리지 않게)
      if (e.code === 'KeyZ' || k === 'z' || k === 'Z') { e.preventDefault(); doUndo(e.shiftKey); return; }   // ⌘Z 되돌리기 · ⌘⇧Z 다시 하기
      if ((e.code === 'KeyY' || k === 'y' || k === 'Y') && e.ctrlKey) { e.preventDefault(); doUndo(true); return; }   // 윈도우 Ctrl+Y 다시 하기
      if (String(window.getSelection?.() || '')) return;   // 글자를 고른 채면 보통 복사
      const inSvc = id => !!service()?.itemIds.includes(id);
      if ((k === 'c' || k === 'C') && selId && inSvc(selId)) { e.preventDefault(); clipId = selId; toast(`'${item(selId)?.title}' 복사 — ⌘V(Ctrl+V)로 붙여넣기`); }
      else if ((k === 'v' || k === 'V') && clipId && item(clipId)) { e.preventDefault(); copyItem(clipId, inSvc(selId) ? selId : ''); }
      return;
    }
    if (['ArrowRight', ' ', 'PageDown', 'ArrowDown'].includes(k)) { e.preventDefault(); goLive({ step: 1 }); }
    else if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(k)) { e.preventDefault(); goLive({ step: -1 }); }
    else if (k === 'b' || k === 'B') $('#black').click();
    else if (k === 'c' || k === 'C') $('#clear').click();
    else if (k === 'l' || k === 'L') $('#logo').click();
    else if (k === 'o' || k === 'O') $('#overlayOff').click();
    else if (k === 'p' || k === 'P') $('#pip').click();
    else if (k === 'i' || k === 'I') $('#tvNoImg').click();
    else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      e.preventDefault();
      if (e.repeat && e.code === 'BracketLeft') return;   // [ 를 길게 눌러도 한 단계만 줄임 (사용자 의견: 모르는 새 글자가 가장 작게 내려가 있었음)
      bumpSize(e.shiftKey ? 'overlay' : 'main', e.code === 'BracketRight' ? 1 : -1);
    }
    else if (k === 'Escape') $('#reset').click();
    else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); if (!tagMode) deleteSlideByKey(); }   // ⌦ 슬라이드 지우기 (맥 delete 키는 Backspace)
    else if (/^[1-9]$/.test(k) && selId) goLive({ itemId: selId, index: +k - 1 }).catch(() => {});
  });
  // 슬라이드 클릭 시 다른 자료로 넘어가면 그 자료 기준으로 이동
}

// ⌨ 단축키 안내 창 — 머리의 [⌨ 단축키] 단추 또는 ? 키
function openKeys() {
  const M = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const cmd = M ? '⌘' : 'Ctrl+';
  const K = a => a.map(x => `<kbd>${esc(x)}</kbd>`).join(' ');
  const sec = (title, rows) => `<h4>${title}</h4><table class="keys">${rows.map(([k, d]) => `<tr><td>${K(k)}</td><td>${d}</td></tr>`).join('')}</table>`;
  const body = openDlg(`<h3>⌨ 단축키</h3>
    <div class="keys-wrap">
    ${sec('슬라이드 넘기기', [
      [['→', 'Space', '↓', 'PageDown'], '다음 슬라이드'],
      [['←', '↑', 'PageUp'], '이전 슬라이드'],
      [['1', '~', '9'], '고른 자료의 1~9번째 슬라이드로 바로'],
    ])}
    ${sec('화면 끄기·켜기', [
      [['B'], '검은 화면 (켜기·끄기)'],
      [['C'], '글자만 지우기 (배경은 남음)'],
      [['L'], '로고 화면'],
      [['Esc'], '모두 끄기'],
      [['O'], '방송(유튜브) 자막 끄기·켜기'],
      [['P'], '👤 사람 화면 — 그림·악보가 나갈 때 유튜브에는 카메라만'],
      [['I'], '🖼 TV 그림 끄기 — 그림·악보를 예배당 TV에 안 띄움'],
    ])}
    ${sec('글자 크기', [
      [['[', ']'], '예배당 글자 작게·크게'],
      [['Shift+[', 'Shift+]'], '방송 자막 글자 작게·크게'],
    ])}
    ${sec('편집', [
      [[cmd + 'Z'], '되돌리기'],
      [M ? ['⌘⇧Z'] : ['Ctrl+Y'], '다시 하기'],
      [['Delete'], '마우스를 올린 슬라이드 지우기 (칸 밖이면 지금 나가는 슬라이드)'],
      [[cmd + 'C', cmd + 'V'], '예배 순서 항목 복사·붙여넣기'],
      [[cmd + 'F'], '빠른 찾기'],
      [['?'], '이 단축키 안내'],
    ])}
    </div>
    <p class="muted small">무선 프레젠터(넘기개)는 PageDown·PageUp 을 보내므로 그대로 됩니다.<br>
    글자 입력 칸에 커서가 있을 때는 한 글자 단축키가 눌리지 않습니다.<br>
    📺 예배당 화면·🎤 프롬프터 창에서는 <kbd>F</kbd> 키로 전체 화면을 켭니다.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn primary" id="keysClose">닫기</button></div>`);
  body.querySelector('#keysClose').onclick = closeDlg;
}

// ── 시작 ─────────────────────────────────────────
(async function start() {
  document.body.classList.toggle('editor', IS_EDITOR);
  $('#modeTag').textContent = IS_EDITOR ? '웹 편집기 · 준비 전용' : '운영 · 송출';
  const me = await fetch('/api/me').then(r => r.json());
  I18N.setLang(me.lang);   // 메뉴 언어 (⚙︎ 설정)
  if (me.pc) PC = me.pc;
  if (!me.authed) {
    $('#loginHint').textContent = `운영 ${PC}에서 정한 PIN을 입력하세요.`;
    $('#login').classList.remove('hidden');
    $('#loginForm').onsubmit = async e => {
      e.preventDefault();
      const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: $('#pin').value }) });
      if (r.ok) location.reload(); else $('#loginErr').textContent = (await r.json().catch(() => ({}))).error || 'PIN이 맞지 않습니다';
    };
    return;
  }
  bind();
  await reload();
  const first = service()?.itemIds[0];
  if (first) select(first);
  connectWS();
  if (!IS_EDITOR) { checkUpdate(); setInterval(checkUpdate, 6 * 3600e3); }
})();

// 새 버전이 나왔으면 맨 위에 알림 단추 + 업데이트 안내 창 (⚙︎ 설정에서 끌 수 있음)
// 안내 창은 송출 중에는 저절로 뜨지 않음. '나중에'를 누르면 그 버전은 하루 동안 다시 띄우지 않음
let updInfo = null;
async function checkUpdate() {
  const u = await fetch('/api/update').then(r => r.json()).catch(() => null);
  $('#updBtn')?.remove();
  if (!u?.newer || !/^https:\/\//.test(u.url)) return;
  updInfo = u;
  const a = Object.assign(document.createElement('button'), { id: 'updBtn', className: 'btn update', title: '새 버전 안내 보기' });
  a.textContent = `🔔 새 버전 v${u.latest}`;
  a.onclick = () => showUpdate(u);
  $('#styleBtn').before(a);
  let later = {};
  try { later = JSON.parse(localStorage.getItem('wc-upd-later') || '{}'); } catch {}
  const onAir = snap?.live && snap.live.itemId && !snap.live.clear;
  if (!onAir && !dlg.open && !(Date.now() - (later[u.latest] || 0) < 864e5)) showUpdate(u);
}
// 배포 설명(마크다운 조금)을 안전하게 보여 줌
function mdLite(md) {
  const inl = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  let html = '', inList = false;
  for (const raw of String(md || '').split('\n')) {
    const l = raw.trim();
    const li = l.match(/^[-*]\s+(.*)/);
    if (li) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${inl(li[1])}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    if (!l) continue;
    const h = l.match(/^#{1,4}\s+(.*)/);
    if (h) html += `<h4>${inl(h[1])}</h4>`;
    else if (/^>/.test(l)) html += `<p class="muted">${inl(l.replace(/^>\s*/, ''))}</p>`;
    else if (!/^\|/.test(l)) html += `<p>${inl(l)}</p>`;
  }
  return html + (inList ? '</ul>' : '');
}
function showUpdate(u) {
  let d = $('#updDlg');
  if (!d) { d = Object.assign(document.createElement('dialog'), { id: 'updDlg' }); document.body.append(d); }
  d.innerHTML = `<div class="upd-head"><div class="upd-ic">✝</div><h3>새 버전이 있습니다</h3>
      <div class="upd-ver"><span>v${esc(u.current)}</span> → <b>v${esc(u.latest)}</b></div></div>
    <div class="upd-body"><div class="small muted">업데이트 내용</div>
      <div class="upd-notes" data-noi18n>${mdLite(u.notes) || `<p class="muted">설명이 없습니다</p>`}</div>
      <p class="small muted upd-hint">${u.canInstall ? '자료(예배 순서·찬양·설정)는 그대로 남습니다. 받은 뒤 프로그램이 잠깐 꺼졌다가 새 버전으로 다시 켜집니다. 예배 중에는 하지 마세요.' : '이 버전은 자동 설치 파일이 없습니다. 받는 곳에서 새 앱(폴더)을 받아 바꿔 넣으세요. 자료는 그대로 남습니다.'}</p>
      <div class="upd-msg small"></div>
      <button class="btn primary upd-go">${u.canInstall ? '지금 업데이트' : '받는 곳 열기'}</button>
      <button class="btn upd-later">나중에</button></div>`;
  const msg = d.querySelector('.upd-msg'), go = d.querySelector('.upd-go'), later = d.querySelector('.upd-later');
  later.onclick = () => {
    try { const m = JSON.parse(localStorage.getItem('wc-upd-later') || '{}'); m[u.latest] = Date.now(); localStorage.setItem('wc-upd-later', JSON.stringify(m)); } catch {}
    d.close();
  };
  go.onclick = async () => {
    if (!u.canInstall) { window.open(u.url, '_blank', 'noopener'); return; }
    if (snap?.live?.itemId && !snap.live.clear && !confirm('지금 화면에 송출 중입니다. 업데이트하면 잠깐(몇 초) 화면이 멈춥니다. 계속할까요?')) return;
    go.disabled = later.disabled = true;
    msg.textContent = '새 버전을 받는 중입니다… (인터넷에 따라 1~3분)';
    const boot0 = await fetch('/api/boot').then(r => r.json()).then(j => j.boot).catch(() => '');
    const r = await fetch('/api/update/install', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(r => r.json()).catch(e => ({ error: e.message }));
    if (r.error) {
      msg.textContent = '⚠️ ' + r.error; go.disabled = later.disabled = false;
      if (r.manual) { u.canInstall = false; go.textContent = '받는 곳 열기'; }   // 서명이 없거나 틀리면 받는 곳에서 직접 받게
      return;
    }
    if (!r.restart) { msg.textContent = '설치했습니다. 프로그램을 껐다 켜면 새 버전입니다.'; return; }
    msg.textContent = '설치했습니다. 새 버전으로 다시 켜는 중…';
    restarting = true;
    for (let i = 0; i < 90; i++) {
      await new Promise(f => setTimeout(f, 1000));
      const b = await fetch('/api/boot', { cache: 'no-store' }).then(r => r.json()).then(j => j.boot).catch(() => null);
      if (b && b !== boot0) { location.reload(); return; }
    }
    msg.textContent = '다시 켜지지 않았습니다. 라온예배송출을 껐다가 다시 켜 주세요.';
  };
  if (!d.open) d.showModal();
}
