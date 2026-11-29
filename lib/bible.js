// 성경: 한글 약어 파서 + 텍스트 파일 가져오기
// 지원 파일 형식 (UTF-8 .txt):
//   1) "창1:1 본문..."  (약어+장:절 공백 본문)
//   2) "창세기\t1\t1\t본문..."   (TSV)
const fs = require('fs');
const path = require('path');

const BOOKS = [
  ['창세기', '창'], ['출애굽기', '출'], ['레위기', '레'], ['민수기', '민'], ['신명기', '신'],
  ['여호수아', '수'], ['사사기', '삿'], ['룻기', '룻'], ['사무엘상', '삼상'], ['사무엘하', '삼하'],
  ['열왕기상', '왕상'], ['열왕기하', '왕하'], ['역대상', '대상'], ['역대하', '대하'], ['에스라', '스'],
  ['느헤미야', '느'], ['에스더', '에'], ['욥기', '욥'], ['시편', '시'], ['잠언', '잠'],
  ['전도서', '전'], ['아가', '아'], ['이사야', '사'], ['예레미야', '렘'], ['예레미야애가', '애'],
  ['에스겔', '겔'], ['다니엘', '단'], ['호세아', '호'], ['요엘', '욜'], ['아모스', '암'],
  ['오바댜', '옵'], ['요나', '욘'], ['미가', '미'], ['나훔', '나'], ['하박국', '합'],
  ['스바냐', '습'], ['학개', '학'], ['스가랴', '슥'], ['말라기', '말'],
  ['마태복음', '마'], ['마가복음', '막'], ['누가복음', '눅'], ['요한복음', '요'], ['사도행전', '행'],
  ['로마서', '롬'], ['고린도전서', '고전'], ['고린도후서', '고후'], ['갈라디아서', '갈'], ['에베소서', '엡'],
  ['빌립보서', '빌'], ['골로새서', '골'], ['데살로니가전서', '살전'], ['데살로니가후서', '살후'], ['디모데전서', '딤전'],
  ['디모데후서', '딤후'], ['디도서', '딛'], ['빌레몬서', '몬'], ['히브리서', '히'], ['야고보서', '약'],
  ['베드로전서', '벧전'], ['베드로후서', '벧후'], ['요한일서', '요일'], ['요한이서', '요이'], ['요한삼서', '요삼'],
  ['유다서', '유'], ['요한계시록', '계'],
];
const ALIASES = { '시편': '시', '계시록': '계', '요한1서': '요일', '요한2서': '요이', '요한3서': '요삼', '애가': '애' };

function toAbbr(name) {
  name = String(name).replace(/\s/g, '');
  if (ALIASES[name]) return ALIASES[name];
  for (const [full, ab] of BOOKS) if (name === full || name === ab) return ab;
  return null;
}
const fullName = ab => (BOOKS.find(b => b[1] === ab) || [ab])[0];

const BIBLE_DIR = path.join(require('./store').DATA_DIR, 'bible');

// 번역본: name -> { lang, source, books: {abbr: {ch:{v:text}}}, files: {abbr: mdPath} (필요할 때 읽음) }
const versions = {};
const EN = {}; // 영어 책 이름(소문자, 공백 없음) -> abbr  (마크다운 파일명에서 수집)
// 기본 영어 책 이름: 텍스트 파일로 넣은 번역본에서도 "John 3:16" 으로 찾을 수 있게 (smdjoo-stack 님 버전에서 가져옴)
['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Songs', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
  'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation',
].forEach((n, i) => (EN[n.toLowerCase().replace(/\s/g, '')] = BOOKS[i][1]));
Object.assign(EN, { psalm: '시', songofsolomon: '아', song: '아', revelations: '계' });

function parseText(txt) {
  const data = {};
  const put = (ab, c, v, t) => {
    ((data[ab] ||= {})[c] ||= {})[v] = t.trim();
  };
  for (const raw of txt.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const tsv = line.split('\t');
    if (tsv.length >= 4) {
      const ab = toAbbr(tsv[0]);
      if (ab) { put(ab, +tsv[1], +tsv[2], tsv.slice(3).join(' ')); continue; }
    }
    const m = line.match(/^([가-힣]+)\s*(\d+):(\d+)\s+(.*)$/);
    if (m) {
      const ab = toAbbr(m[1]);
      if (ab) put(ab, +m[2], +m[3], m[4].replace(/^<[^>]*>\s*/, ''));
    }
  }
  return data;
}

// ── JSON 성경 파일: 만든 곳마다 모양이 달라서 많이 쓰는 모양을 저절로 알아봄 ──
//   ① {"창1:1": "본문"}                                  (한국어 성경 JSON에 흔함)
//   ② [{"book": "창세기", "chapter": 1, "verse": 1, "text": "…"}]   (구절마다 한 칸, 이름은 book_name·b·c·v·t 등도)
//   ③ {"창세기": {"1": {"1": "…"}}}  또는 장·절이 배열       (책 → 장 → 절)
//   ④ [{"abbrev": "gn", "chapters": [["1절", "2절"], …]}]     (책 배열, 영어 성경 JSON에 흔함)
//   ⑤ {"books": [{"name": "Genesis", "chapters": [{"chapter": 1, "verses": [{"verse": 1, "text": "…"}]}]}]}
//   ⑥ {"resultset": {"row": [{"field": [1001001, 1, 1, 1, "…"]}]}}   (책 번호·장·절·본문)
// 책 이름은 한글(창세기·창)·영어(Genesis·John·1 John)·영어 약어(gn·jn)·책 번호(1~66)를 알아봄
const EN_ABBR = ['gn', 'ex', 'lv', 'nm', 'dt', 'js', 'jud', 'rt', '1sm', '2sm', '1kgs', '2kgs', '1ch', '2ch', 'ezr', 'ne', 'et', 'job', 'ps', 'prv',
  'ec', 'so', 'is', 'jr', 'lm', 'ez', 'dn', 'ho', 'jl', 'am', 'ob', 'jn', 'mi', 'na', 'hk', 'zp', 'hg', 'zc', 'ml',
  'mt', 'mk', 'lk', 'jo', 'act', 'rm', '1co', '2co', 'gl', 'eph', 'ph', 'cl', '1ts', '2ts', '1tm', '2tm', 'tt', 'phm', 'hb', 'jm',
  '1pe', '2pe', '1jo', '2jo', '3jo', 'jd', 're'];
function bookOf(x, pos) {
  if (typeof x === 'number' || /^\d{1,2}$/.test(String(x ?? '').trim())) { const b = BOOKS[+x - 1]; return b ? b[1] : null; }
  const s = String(x ?? '').normalize('NFC').trim();
  if (!s) return pos != null && BOOKS[pos] ? BOOKS[pos][1] : null;
  const k = s.toLowerCase().replace(/[\s.]/g, '');
  return toAbbr(s) || EN[k] || (EN_ABBR.indexOf(k) >= 0 ? BOOKS[EN_ABBR.indexOf(k)][1] : null);
}
const pick = (o, names) => { for (const n of names) if (o[n] != null && o[n] !== '') return o[n]; return undefined; };
const B_KEYS = ['book', 'book_name', 'bookName', 'book_id', 'bookId', 'b', 'name', 'abbrev', 'abbr'];
const C_KEYS = ['chapter', 'chapter_number', 'chapterNumber', 'c', 'ch', 'number'];
const V_KEYS = ['verse', 'verse_number', 'verseNumber', 'v', 'vs', 'number'];
const T_KEYS = ['text', 't', 'content', 'verse_text', 'verseText', 'body'];
function parseJson(txt) {
  let j; try { j = JSON.parse(String(txt).replace(/^﻿/, '')); } catch { return {}; }
  const data = {};
  let n = 0;
  const put = (ab, c, v, t) => {
    c = +c; v = +v;
    if (!ab || !(c > 0) || !(v > 0) || c > 200 || v > 200 || t == null || typeof t === 'object') return;
    t = String(t).replace(/\s+/g, ' ').trim();
    if (t) { ((data[ab] ||= {})[c] ||= {})[v] = t; n++; }
  };
  const entries = o => (Array.isArray(o) ? o.map((x, i) => [i + 1, x]) : Object.entries(o || {}));
  // 장 하나: [절, 절…] · {"1": 절} · [{verse, text}]
  const chap = (ab, c, vs) => {
    if (!vs || typeof vs !== 'object') return;
    if (!Array.isArray(vs) && Array.isArray(vs.verses)) vs = vs.verses;
    for (const [i, x] of entries(vs)) {
      if (x && typeof x === 'object' && !Array.isArray(x)) put(ab, c, pick(x, V_KEYS) ?? i, pick(x, T_KEYS));
      else put(ab, c, i, x);
    }
  };
  // 책 하나의 장들: [[…], […]] · {"1": {…}} · [{chapter, verses}]
  const chaps = (ab, cs) => {
    for (const [i, x] of entries(cs)) {
      if (x && typeof x === 'object' && !Array.isArray(x) && (x.verses || pick(x, C_KEYS) != null) && !Object.keys(x).every(k => /^\d+$/.test(k))) chap(ab, pick(x, C_KEYS) ?? i, x.verses || x);
      else chap(ab, i, x);
    }
  };
  const tryOn = node => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((x, i) => {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x.field) && x.field.length >= 5) { const f = x.field; put(bookOf(f[1]), f[2], f[3], f[4]); return; }   // ⑥
        if (Array.isArray(x) && x.length >= 4 && typeof x[x.length - 1] === 'string') { const f = x.length >= 5 ? x.slice(1) : x; put(bookOf(f[0]), f[1], f[2], f[3]); return; }
        const t = pick(x, T_KEYS), c = pick(x, C_KEYS);
        if (t != null && typeof t !== 'object' && c != null) { put(bookOf(pick(x, B_KEYS)), c, pick(x, V_KEYS), t); return; }   // ②
        if (x.chapters) chaps(bookOf(pick(x, B_KEYS), i), x.chapters);   // ④⑤
      });
      return;
    }
    for (const [k, val] of Object.entries(node)) {
      const m = String(k).normalize('NFC').match(/^(.+?)\s*(\d+)\s*[:장]\s*(\d+)(?:\s*[-~]\s*\d+)?\s*절?$/);   // ① "창1:1" · "창세기 1:1" · "John 3:16" · 합친 절 "신6:18-19"(첫 절에)
      if (m && (typeof val === 'string' || typeof val === 'number')) { put(bookOf(m[1]), m[2], m[3], val); continue; }
      const ab = bookOf(k);
      if (ab && val && typeof val === 'object') chaps(ab, val.chapters || val);   // ③
    }
  };
  tryOn(j);
  // 한 겹 감싼 모양: {"books": […]} · {"verses": […]} · {"resultset": {"row": […]}} · {"version": …, "bible": {…}}
  for (let depth = 0, cur = [j]; !n && depth < 2; depth++) {
    const next = [];
    for (const o of cur) if (o && typeof o === 'object' && !Array.isArray(o)) for (const v of Object.values(o)) if (v && typeof v === 'object') { tryOn(v); next.push(v); }
    cur = next;
  }
  return data;
}

// 화면용 본문 정리: "| 주석: …" 각주와 ①② 표시 제거
function clean(t) {
  return t.replace(/\s*\|\s*주석:.*$/, '').replace(/[①-⓿❶-➓]/g, '').replace(/\s{2,}/g, ' ').trim();
}

// 옵시디언 마크다운: "## 3장" + "**3:16** 본문"
function parseMarkdownBook(file) {
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\*\*(\d+):(\d+)\*\*\s*(.*)$/);
    if (m) (out[+m[1]] ||= {})[+m[2]] = clean(m[3]);
  }
  return out;
}

// 폴더 안의 하위 폴더 = 번역본, 파일명 "43-요한복음(John) - 개역개정.md"
function scanMarkdownFolder(root) {
  let count = 0;
  let dirs;
  try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()); }
  catch (e) { console.warn('성경 폴더를 열 수 없음:', root, e.message); return 0; }
  for (const d of dirs) {
    const files = {};
    let lang = '';
    for (const f of fs.readdirSync(path.join(root, d.name))) {
      const m = f.normalize('NFC').match(/^(\d{1,2})-([^(]+)\(([^)]+)\).*\.md$/);
      if (!m) continue;
      const book = BOOKS[+m[1] - 1];
      if (!book) continue;
      files[book[1]] = path.join(root, d.name, f);
      EN[m[3].toLowerCase().replace(/\s/g, '')] = book[1];
    }
    if (!Object.keys(files).length) continue;
    const dname = d.name.normalize('NFC');
    const pm = dname.match(/^(.*?)\s*\((.+)\)\s*$/);   // "한글 (개역개정)" → 개역개정
    const name = pm ? pm[2] : dname;
    lang = pm ? pm[1] : '';
    versions[name] = { lang, source: root, files, books: {} };
    count++;
  }
  return count;
}

function loadAll(folders = []) {
  for (const k of Object.keys(versions)) delete versions[k];
  const folderCount = folders.reduce((n, f) => n + scanMarkdownFolder(f), 0);
  fs.mkdirSync(BIBLE_DIR, { recursive: true });
  for (const f of fs.readdirSync(BIBLE_DIR)) {
    if (!/\.(txt|tsv)$/i.test(f)) continue;
    try {
      const buf = fs.readFileSync(path.join(BIBLE_DIR, f));
      let txt = buf.toString('utf8');
      if (txt.includes('�')) txt = new TextDecoder('euc-kr').decode(buf); // 옛 한글 텍스트 파일
      const parsed = parseText(txt);
      const vname = f.normalize('NFC').replace(/\.(txt|tsv)$/i, '');
      // 이름이 한글이면 한글 번역본(목록 앞), 영문이면 영어 번역본
      if (Object.keys(parsed).length) versions[vname] = { lang: /[가-힣]/.test(vname) ? '한글' : /^[A-Za-z0-9 ]+$/.test(vname) ? '영어' : '', books: parsed, files: {} };
    } catch (e) { console.warn('성경 파일 읽기 실패', f, e.message); }
  }
}

function chapter(vname, ab, ch) {
  const v = versions[vname];
  if (!v) return null;
  if (!v.books[ab] && v.files[ab]) {
    try { v.books[ab] = parseMarkdownBook(v.files[ab]); } catch (e) { console.warn('성경 읽기 실패', v.files[ab], e.message); }
  }
  return v.books[ab]?.[ch] || null;
}

// 한글이 먼저, 그다음 영어, 원어 순
const LANG_ORDER = ['한글', '영어', '헬라어', '히브리어'];
function versionNames() {
  return Object.keys(versions).sort((a, b) => {
    const la = LANG_ORDER.indexOf(versions[a].lang), lb = LANG_ORDER.indexOf(versions[b].lang);
    return (la < 0 ? 9 : la) - (lb < 0 ? 9 : lb);
  });
}
function defaultVersion() {
  const names = versionNames();
  return names.find(n => n === '개역개정') || names.find(n => versions[n].lang === '한글') || names[0];
}

// "요 3:16", "시23:1-3", "요한복음 3장 16절", "롬 8:28-30", "John 3:16", "1 John 1:9", "요한1서 1:9"
function parseRef(q) {
  const m = String(q).trim().match(/^(\d?\s*[가-힣A-Za-z]+(?:\d[가-힣]+)?)\.?\s*(\d+)\s*(?:[:장]\s*(\d+)\s*절?\s*(?:[-~]\s*(\d+)\s*절?)?)?\s*장?$/);
  if (!m) return null;
  const ab = toAbbr(m[1]) || EN[m[1].toLowerCase().replace(/\s/g, '')];
  if (!ab) return null;
  return { ab, ch: +m[2], from: m[3] ? +m[3] : 1, to: m[4] ? +m[4] : (m[3] ? +m[3] : 999) };
}

function lookup(q, version) {
  const ref = parseRef(q);
  if (!ref) return { error: '형식 예: 요 3:16, 시 23:1-3, 롬 8장, John 3:16' };
  if (!versionNames().length) return { error: '성경 본문이 없습니다. ⚙︎ 설정 → 성경 폴더 또는 성경 텍스트 가져오기로 본문을 연결하세요.' };
  const vname = version && versions[version] ? version : defaultVersion();
  const chap = chapter(vname, ref.ab, ref.ch);
  if (!chap) return { error: `${fullName(ref.ab)} ${ref.ch}장을 '${vname}'에서 찾지 못했습니다.` };
  const verses = [];
  for (let v = ref.from; v <= ref.to; v++) if (chap[v]) verses.push({ v, text: chap[v] });
  if (!verses.length) return { error: '해당 절이 없습니다.' };
  const range = verses.length > 1 ? `${verses[0].v}-${verses[verses.length - 1].v}` : `${verses[0].v}`;
  return { version: vname, lang: versions[vname].lang, title: `${fullName(ref.ab)} ${ref.ch}:${range}`, book: fullName(ref.ab), ch: ref.ch, from: ref.from, to: ref.to, verses };
}

// JSON 성경 → 라온예배송출 텍스트 형식(책[탭]장[탭]절[탭]본문)으로 바꿔 저장해 두면 다음부터 txt 처럼 읽음
function toText(data) {
  const out = [];
  for (const [, ab] of BOOKS) for (const c of Object.keys(data[ab] || {}).sort((a, b) => a - b)) for (const v of Object.keys(data[ab][c]).sort((a, b) => a - b)) out.push(`${ab}\t${c}\t${v}\t${data[ab][c][v]}`);
  return out.join('\n') + '\n';
}

module.exports = { loadAll, lookup, versions, versionNames, defaultVersion, BIBLE_DIR, parseText, parseJson, toText };
