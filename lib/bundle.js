// 📦 예배 순서 하나만 내보내기·가져오기 (사용자 의견)
// 전체 백업(db.json)과 다른 모양(service.json)이라 [되살리기]에 잘못 넣어도 거절됨
// 담는 것: 그 순서 · 순서에 든 자료 · 그 자료가 쓰는 내 모양(테마)·사진·영상·HTML·글꼴. PIN·설정·성경 파일은 담지 않음
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const JSZip = require('jszip');

const FORMAT = 'worship-caster-service';
const ID = /^[a-f0-9]{12}$/;
const KEEP = new Set(['song', 'score']);   // 자료실에 남는 자료(찬양·악보): 제목이 같으면 같은 자료로 봄. 나머지는 순서마다 따로라 id 가 같을 때만
const MEDIA_REF = /\/media\/[^/\\"'<>()\s?#]+/g;   // 글(HTML·CSS) 속에 섞인 주소
const WHOLE_REF = /^\/media\/[^/\\"<>?#\n]+$/;          // 그 글 전체가 주소 하나 (이름에 띄어쓰기·괄호가 있어도)
const mediaRefs = s => (WHOLE_REF.test(s) ? [s] : s.match(MEDIA_REF) || []);
const SLIDE_REF = /\/slides\/[a-f0-9]{12}\.html/g;
const FONT_REF = /WCF ([a-f0-9]{12})/g;
const MEDIA_OK = /\.(png|jpe?g|gif|webp|bmp|mp4|mov|m4v|webm|mp3|m4a|wav|aac)$/i;

const dec = s => { try { return decodeURIComponent(s); } catch { return s; } };
const nfc = s => s.normalize('NFC');
const mediaName = ref => nfc(dec(ref.slice('/media/'.length)));
// 객체 속 모든 글자를 훑음 (필드를 하나씩 적으면 새 필드가 생길 때 빠뜨림)
function walk(v, fn) {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map(x => walk(x, fn));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, fn)]));
  return v;
}
function refs(obj) {
  const media = new Set(), slides = new Set(), fonts = new Set();
  walk(obj, s => {
    for (const m of mediaRefs(s)) media.add(mediaName(m));
    for (const m of s.match(SLIDE_REF) || []) slides.add(m.slice('/slides/'.length));
    for (const m of s.matchAll(FONT_REF)) fonts.add(m[1]);
    return s;
  });
  return { media, slides, fonts };
}
// 인터넷이 있어야 나오는 것 (유튜브 영상, HTML 속 바깥 주소)
function online(items) {
  return items.filter(i => {
    let hit = false;
    walk(i, s => { if (/https?:\/\/[^\s"']+/i.test(s) && (i.type === 'video' || i.type === 'html' || /<\w/.test(s))) hit = true; return s; });
    return hit;
  }).map(i => i.title);
}
// 폴더에서 이름 찾기 (맥·윈도우의 한글 이름 모양 차이를 흡수)
function finder(dir) {
  let list = [];
  try { list = fs.readdirSync(dir); } catch {}
  const map = new Map(list.map(f => [nfc(f), f]));
  return name => map.get(nfc(name));
}
const hashFile = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const hashBuf = b => crypto.createHash('sha256').update(b).digest('hex');

function pack({ db, serviceId, dirs, version }) {
  const svc = db.services.find(s => s.id === serviceId);
  if (!svc) return null;
  const items = svc.itemIds.map(id => db.items.find(i => i.id === id)).filter(Boolean);
  const themes = {};
  for (const i of items) if (db.settings.themes?.[i.theme]) themes[i.theme] = db.settings.themes[i.theme];
  const zip = new JSZip(), missing = [];
  const r = refs([items, themes]);
  const findSlide = finder(dirs.slides);
  for (const name of r.slides) {
    const f = findSlide(name);
    if (!f) { missing.push(name); continue; }
    const buf = fs.readFileSync(path.join(dirs.slides, f));
    zip.file('slides/' + name, buf);
    const inner = refs(buf.toString('utf8'));
    inner.media.forEach(m => r.media.add(m)); inner.fonts.forEach(x => r.fonts.add(x));
  }
  const findMedia = finder(dirs.media);
  for (const name of r.media) {
    const f = findMedia(name);
    if (!f) { missing.push(name); continue; }
    zip.file('media/' + nfc(f), fs.createReadStream(path.join(dirs.media, f)), { binary: true, compression: 'STORE' });
  }
  const fonts = [];
  for (const x of db.settings.fonts || []) {
    if (!r.fonts.has(x.id)) continue;
    const p = path.join(dirs.fonts, path.basename(x.file));
    if (!fs.existsSync(p)) { missing.push(x.name); continue; }
    fonts.push(x); zip.file('fonts/' + path.basename(x.file), fs.readFileSync(p));
  }
  zip.file('service.json', JSON.stringify({ format: FORMAT, version: 1, app: version, service: svc, items, themes, fonts, missing }, null, 1));
  return { zip, service: svc, missing };
}

async function read(buf) {
  const zip = await JSZip.loadAsync(buf).catch(() => { throw new Error('zip 파일이 아니거나 깨졌습니다'); });
  const f = zip.file('service.json');
  if (!f) throw new Error(zip.file('db.json') ? '전체 백업 파일입니다 — ⚙︎ 설정의 [되살리기]에서 쓰세요' : '예배 순서 파일이 아닙니다');
  let data; try { data = JSON.parse(await f.async('string')); } catch { throw new Error('예배 순서 파일이 깨졌습니다'); }
  if (data?.format !== FORMAT || !Array.isArray(data.items) || !data.service || typeof data.service !== 'object') throw new Error('예배 순서 파일이 아닙니다');
  if (data.version !== 1) throw new Error('더 새 버전에서 만든 파일입니다 — 프로그램을 업데이트하세요');
  return { zip, data };
}

// 가져오기 계획: 무엇이 겹치는지 살핌 (아무것도 바꾸지 않음)
// deps: db, dirs, uid, clean(item) → 검사한 자료, cleanTheme
async function plan(buf, { db, dirs, uid, clean, cleanTheme }) {
  const { zip, data } = await read(buf);
  const items = data.items.slice(0, 2000).filter(x => x && typeof x === 'object').map(x => ({ id: ID.test(x.id) ? x.id : uid(), ...clean(x) }));
  items.forEach(i => i.slides.forEach(s => { if (!ID.test(s.id)) s.id = uid(); }));

  // 사진·영상: 같은 이름이 있으면 내용까지 같은지
  const files = [];
  const findMedia = finder(dirs.media), findSlide = finder(dirs.slides);
  for (const [name, f] of Object.entries(zip.files)) {
    const m = !f.dir && name.match(/^(media|slides)\/([^/\\]+)$/);
    if (!m || m[2].startsWith('.')) continue;
    const base = nfc(path.basename(m[2]));
    if (m[1] === 'media' ? !MEDIA_OK.test(base) || /["<>?#\u0000-\u001f]/.test(base) : !/^[a-f0-9]{12}\.html$/.test(base)) continue;
    const have = (m[1] === 'media' ? findMedia : findSlide)(base);
    const body = await f.async('nodebuffer');
    const state = !have ? 'new' : hashFile(path.join(dirs[m[1]], have)) === hashBuf(body) ? 'same' : 'differs';
    files.push({ kind: m[1], name: base, body, state });
  }
  const themes = [];
  for (const [key, t] of Object.entries(data.themes && typeof data.themes === 'object' ? data.themes : {})) {
    if (!/^my_[a-z0-9]{4,20}$/.test(key)) continue;
    const theme = cleanTheme(t), have = db.settings.themes?.[key];
    themes.push({ key, theme, state: !have ? 'new' : JSON.stringify(cleanTheme(have)) === JSON.stringify(theme) ? 'same' : 'differs' });
  }
  const sig = i => JSON.stringify(clean(i), (k, v) => (k === 'kept' || k === 'id' ? undefined : v));
  // 같은 id 를 먼저 짝짓고, 제목 짝은 아직 아무도 안 가져간 자료하고만 (같은 제목 곡 두 개가 하나로 합쳐지지 않게)
  const byId = items.map(it => db.items.find(x => x.id === it.id));
  const claimed = new Set(byId.filter(Boolean));
  const matches = items.map((it, n) => {
    let have = byId[n];
    if (!have && KEEP.has(it.type)) {
      have = db.items.find(x => x.type === it.type && x.title === it.title && !claimed.has(x));
      if (have) claimed.add(have);
    }
    return { it, have, state: !have ? 'new' : sig(have) === sig(it) ? 'same' : 'differs' };
  });
  // 글꼴도 여기서 미리 읽음 → 넣는 동안(지금 나가는 장을 기억해 둔 뒤)에는 기다리는 일이 없게
  const fonts = [];
  for (const x of Array.isArray(data.fonts) ? data.fonts.slice(0, 200) : []) {
    if (!x || !ID.test(x.id)) continue;
    const file = String(x.file || '');
    const z = new RegExp('^' + x.id + '\\.(ttf|otf|woff2?)$', 'i').test(file) && zip.file('fonts/' + file);
    if (z) fonts.push({ id: x.id, family: 'WCF ' + x.id, file, name: String(x.name || '').normalize('NFC').replace(/[<>"'`\\]/g, '').trim().slice(0, 60) || '내 글꼴', body: await z.async('nodebuffer') });
  }
  // 파일에도 없고 이 컴퓨터에도 없는 것은 조용히 넘기지 않고 알려 줌
  const want = refs([items, themes.map(t => t.theme), files.filter(f => f.kind === 'slides').map(f => f.body.toString('utf8'))]);
  const got = new Set(files.map(f => f.kind + '/' + f.name));
  const missing = new Set((Array.isArray(data.missing) ? data.missing : []).map(String));
  for (const n of want.media) if (!got.has('media/' + n) && !findMedia(n)) missing.add(n);
  for (const n of want.slides) if (!got.has('slides/' + n) && !findSlide(n)) missing.add(n);
  const sv = data.service;
  const info = {
    name: String(sv.name || '예배').slice(0, 100), date: String(sv.date || '').slice(0, 20),
    count: items.length,
    conflicts: [...matches.filter(m => m.state === 'differs').map(m => m.it.title),
      ...files.filter(f => f.state === 'differs' && f.kind === 'media').map(f => f.name),
      ...themes.filter(t => t.state === 'differs').map(t => '모양: ' + t.theme.name)],
    online: online(items),
    missing: [...missing].slice(0, 50),
  };
  return { data, items, matches, files, themes, fonts, info };
}

// 실제로 넣기. choice: 'add' 겹치면 따로 추가(기본) · 'overwrite' 겹치면 덮어쓰기
function apply(p, choice, { db, dirs, uid }) {
  const over = choice === 'overwrite';
  const mediaMap = new Map(), slideMap = new Map(), themeMap = new Map(), writes = [];
  const taken = new Set();
  const findMedia = finder(dirs.media);
  const swap = m => { const to = mediaMap.get(mediaName(m)); return to ? '/media/' + (m.includes('%') ? encodeURIComponent(to) : to) : m; };
  const rewrite = s => (WHOLE_REF.test(s) ? swap(s) : s.replace(MEDIA_REF, swap))
    .replace(SLIDE_REF, m => { const to = slideMap.get(m.slice('/slides/'.length)); return to ? '/slides/' + to : m; });
  // 사진·영상을 먼저 (이름이 바뀌면 그것을 쓰는 HTML·모양·자료도 새 이름을 가리켜야 함)
  for (const f of [...p.files].sort((a, b) => (a.kind === 'media' ? 0 : 1) - (b.kind === 'media' ? 0 : 1))) {
    let body = f.body, state = f.state;
    if (f.kind === 'slides' && mediaMap.size) {
      body = Buffer.from(rewrite(f.body.toString('utf8')), 'utf8');
      if (state === 'same' && !body.equals(f.body)) state = 'differs';
    }
    if (state === 'same') continue;
    let name = f.name;
    if (state === 'differs' && !over) {
      if (f.kind === 'slides') { name = uid() + '.html'; slideMap.set(f.name, name); }
      else {
        const ext = path.extname(name), stem = name.slice(0, -ext.length);
        do { name = `${stem}_${uid().slice(0, 4)}${ext}`; } while (findMedia(name) || taken.has(name));
        mediaMap.set(f.name, name);
      }
    }
    taken.add(name);
    // 덮어쓸 때는 지금 있는 파일 이름 그대로 (한글 이름 모양이 달라 두 개가 되지 않게)
    const at = (state === 'differs' && over && finder(dirs[f.kind])(name)) || name;
    writes.push([path.join(dirs[f.kind], at), body]);
  }
  const themes = {};
  for (const t of p.themes) {
    const theme = walk(t.theme, rewrite);
    const moved = JSON.stringify(theme) !== JSON.stringify(t.theme);
    if (t.state === 'same' && !moved) continue;
    let key = t.key;
    if (t.state !== 'new' && !over) { key = 'my_' + uid().slice(0, 8); themeMap.set(t.key, key); }
    themes[key] = theme;
  }
  const ids = new Map(), put = [], replace = [];
  for (const m of p.matches) {
    const it = walk(m.it, rewrite);
    if (themeMap.has(it.theme)) it.theme = themeMap.get(it.theme);
    // 내용이 같아도 사진·모양 이름이 바뀌었으면 지금 자료와는 다른 것
    const moved = JSON.stringify(it) !== JSON.stringify(m.it);
    if (m.state === 'same' && !moved) { ids.set(m.it.id, m.have.id); continue; }
    if (m.have && over) { replace.push([m.have, { ...it, id: m.have.id }]); ids.set(m.it.id, m.have.id); continue; }
    const id = !m.have && !db.items.some(x => x.id === it.id) ? it.id : uid();
    ids.set(m.it.id, id);
    put.push({ ...it, id, title: m.have && KEEP.has(it.type) ? `${it.title} (가져옴)`.slice(0, 200) : it.title, updatedAt: Date.now() });
  }

  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
  for (const [file, body] of writes) fs.writeFileSync(file, body);
  // 글꼴: 프로그램이 붙인 이름이라 같은 id 면 같은 글꼴
  const fonts = Array.isArray(db.settings.fonts) ? db.settings.fonts : (db.settings.fonts = []);
  for (const { body, ...x } of p.fonts) {
    if (fonts.some(y => y.id === x.id)) continue;
    fs.writeFileSync(path.join(dirs.fonts, x.file), body);
    fonts.push(x);
  }
  if (Object.keys(themes).length) db.settings.themes = { ...(db.settings.themes || {}), ...themes };
  for (const [have, next] of replace) Object.assign(have, next, { kept: !!(have.kept || next.kept), updatedAt: Date.now() });   // 보관 표시는 잃지 않음
  db.items.push(...put);
  const sv = p.data.service;
  const service = {
    id: uid(), name: p.info.name, date: p.info.date,
    itemIds: (Array.isArray(sv.itemIds) ? sv.itemIds : []).map(id => ids.get(id)).filter(Boolean),
    ...(sv.note ? { note: String(sv.note).slice(0, 1000) } : {}),
    ...(/^([01]\d|2[0-3]):[0-5]\d$/.test(sv.time || '') ? { time: sv.time } : {}),
  };
  db.services.push(service);
  return { service, added: put.length, replaced: replace.length };
}

module.exports = { pack, plan, apply, refs };
