// 공용 렌더러: 운영 화면 미리보기·썸네일과 실제 송출 화면이 같은 코드를 씀
// 크기 단위는 cqh/cqw(컨테이너 기준) → 어떤 크기에서도 같은 비율
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isVideo = u => /\.(mp4|mov|m4v|webm)$/i.test(u || '');

  // ── 값 검증: 스타일 속성에 들어가는 값은 모두 여기서 걸러서 HTML/CSS 주입을 막음 ──
  const col = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : d);
  const num = (n, d, lo = -1e4, hi = 1e4) => { n = Number(n); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const T = s => (window.I18N ? window.I18N.t(s) : s);   // 메뉴 언어 (i18n.js)
  const DEFAULT_FONT = "'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
  // 고른 글꼴에 없는 글자(베트남어 성조·태국어·미얀마어)는 함께 들어 있는 Noto 글꼴로 — 인터넷 없이도 나옴
  const INTL = "'Noto Sans', 'Noto Sans Thai', 'Noto Sans Myanmar'";
  const withIntl = f => { const m = String(f).match(/^(.*?)(,\s*(?:sans-serif|serif|cursive|monospace))?\s*$/); return `${m[1]}, ${INTL}${m[2] || ', sans-serif'}`; };
  const font = f => withIntl(/^[\w\s',\-가-힣]{1,120}$/.test(String(f || '')) ? f : DEFAULT_FONT);
  // 미얀마어·태국어는 글자 위아래 표시가 높아 줄 간격을 넓혀야 겹치지 않음
  const lhFor = (text, base) => /[\u1000-\u109F\uA9E0-\uA9FF\uAA60-\uAA7F]/.test(text) ? Math.max(base, 1.9)
    : /[\u0E00-\u0E7F\u0E80-\u0EFF]/.test(text) ? Math.max(base, 1.65) : base;
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const mediaUrl = u => (/^\/media\/[^"'<>()\\\s]+$/.test(String(u || '')) ? u : '');

  // 오래된 브라우저(OBS 28 이하 내장 브라우저 등)는 cqh/cqw 단위를 몰라 글자가 아주 작게 나옴.
  // 송출 화면은 화면을 꽉 채우므로 vh/vw 로 바꿔도 결과가 같음. (smdjoo-stack 님 버전에서 가져옴)
  const NO_CQ = !(window.CSS && CSS.supports && CSS.supports('height', '1cqh'));
  const toVp = h => (NO_CQ ? String(h).replace(/(\d)cq([hw])\b/g, '$1v$2') : h);
  if (NO_CQ) {
    fetch('/render.css').then(r => r.text()).then(t => {
      const el = document.createElement('style');
      el.textContent = toVp(t.replace(/@import[^;]*;/g, ''));
      document.head.appendChild(el);
    }).catch(() => {});
  }
  // 창이 가려져 있어도 확실히 나타나게: requestAnimationFrame 은 창이 안 보이면 멈춰서
  // 새 화면이 투명한 채로 남는 문제가 있었음 → 강제로 한 번 그린 뒤 바꾸고, 타이머로 한 번 더 보장
  // PPT·악보·사진 장: 그림을 미리 받아 그릴 준비를 해 둠 → 넘길 때 그림이 늦게 떠 빈 화면이 끼지 않음 (최근 24장 기억)
  const PIC = new Map();
  function warm(u) {
    u = mediaUrl(u); if (!u || isVideo(u)) return null;
    let p = PIC.get(u);
    if (p) { PIC.delete(u); PIC.set(u, p); return p; }
    const im = new Image(); im.decoding = 'async'; im.src = u;
    p = (im.decode ? im.decode() : new Promise(r => { im.onload = im.onerror = r; })).catch(() => {});
    p.im = im;   // 그림을 붙잡아 두어 다시 받지 않게
    PIC.set(u, p);
    if (PIC.size > 24) PIC.delete(PIC.keys().next().value);
    return p;
  }
  const picsIn = el => [...el.querySelectorAll('.wc-bg, .wc-img, .wc-media, img.wc-el')]
    .map(e => e.tagName === 'IMG' ? e.getAttribute('src') : ((e.style.backgroundImage || '').match(/url\(["']?(.*?)["']?\)/) || [])[1]);
  const slidePics = s => (s ? [s.bg, s.img, ...(s.elements || []).filter(e => e.type === 'image').map(e => e.src)] : []);

  function fadeIn(el, ms = 320) {
    void el.offsetWidth;
    el.style.opacity = 1;
    setTimeout(() => (el.style.opacity = 1), ms);
  }

  // 내 글꼴(교회가 올린 글꼴 파일, 이름표 'WCF <id>'): /fonts-mine.css 를 붙이고,
  // 처음 보는 내 글꼴이 쓰이면 한 번 다시 불러옴 → 열려 있는 예배당·OBS 화면도 새로고침 없이 새 글꼴이 나옴
  const seenMy = new Set();
  function myFontsLink(fresh) {
    if (typeof document === 'undefined') return;
    let l = document.getElementById('wc-myfonts');
    if (!l) { l = document.createElement('link'); l.id = 'wc-myfonts'; l.rel = 'stylesheet'; (document.head || document.documentElement).appendChild(l); fresh = true; }
    if (fresh) l.href = '/fonts-mine.css?v=' + Date.now();
  }
  myFontsLink();
  function ensureMyFonts(snap) {
    const found = JSON.stringify([snap.style, snap.themes || CUSTOM]).match(/WCF [0-9a-f]{12}/g) || [];
    const fresh = found.filter(f => !seenMy.has(f));
    if (!fresh.length) return;
    fresh.forEach(f => seenMy.add(f));
    if (!document.fonts || !fresh.every(f => document.fonts.check(`16px '${f}'`))) myFontsLink(true);
  }

  // 글꼴 (프로그램에 함께 들어 있어 인터넷 없이도 나옴)
  const FONTS = [
    [DEFAULT_FONT, '본고딕 (Noto Sans KR)'],
    ["'Nanum Gothic', sans-serif", '나눔고딕'],
    ["'Gowun Dodum', sans-serif", '고운돋움'],
    ["'Nanum Myeongjo', serif", '나눔명조'],
    ["'Gowun Batang', serif", '고운바탕'],
    ["'Song Myung', serif", '송명 (붓 느낌 명조)'],
    ["'Black Han Sans', sans-serif", '검은고딕 (아주 굵게)'],
    ["'Do Hyeon', sans-serif", '도현'],
    ["'Jua', sans-serif", '주아 (둥근 글씨)'],
    ["'Nanum Pen Script', cursive", '나눔손글씨 펜'],
    ["'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif", '컴퓨터 기본 고딕'],
    ["'Noto Sans', 'Noto Sans Thai', 'Noto Sans Myanmar', sans-serif", '다국어 Noto Sans (베트남·태국·미얀마어)'],
  ];
  const MYEONGJO = "'Nanum Myeongjo', serif", BATANG = "'Gowun Batang', serif";

  // 움직이는 배경 (동영상 파일 없이 화면에서 바로 그림 → 가볍고 끊김 없이 반복)
  const MOTIONS = { none: '없음', galaxy: '은하수', water: '물결', rays: '빛줄기', bokeh: '빛망울', aurora: '오로라', dawn: '새벽 하늘', embers: '촛불빛', curtain: '빛의 커튼', mist: '안개 능선', silk: '비단 물결', glow: '고요한 빛', clouds: '구름 하늘', advent: '대림절 · 네 촛불', xmas: '성탄 · 눈 내리는 밤', lent: '사순절 · 십자가 빛', easter: '부활절 · 아침 햇살', pentecost: '성령강림 · 바람과 불꽃', harvest: '추수감사 · 황금 들녘', video: '내 동영상 (미디어에서 고르기)' };

  // 자료 모양(테마): 전체 자막 스타일 위에 덮어씀
  const THEMES = {
    '': { name: '기본 (자막 스타일 따름)' },
    song_galaxy: { name: '찬양 · 은하수', motion: 'galaxy' },
    song_water: { name: '찬양 · 물결', motion: 'water' },
    song_aurora: { name: '찬양 · 오로라', motion: 'aurora' },
    song_rays: { name: '찬양 · 빛줄기', motion: 'rays' },
    word: { name: '말씀 · 명조', font: MYEONGJO, bg: '#0f1a2e', motion: 'none', refColor: '#ffd76a', lineHeight: 1.6 },
    word_dawn: { name: '말씀 · 새벽 하늘', font: MYEONGJO, motion: 'dawn', refColor: '#ffe9a8', lineHeight: 1.6 },
    notice: { name: '광고 · 제목 강조', headline: true, headColor: '#ffd76a', bg: '#10294a', motion: 'none' },
    notice_light: { name: '광고 · 밝은 화면', headline: true, headColor: '#b4530c', bg: '#f7f3ea', color: '#1d2330', shadow: false, motion: 'none' },
    prayer: { name: '기도 · 빛망울', motion: 'bokeh', font: BATANG, bold: false, lineHeight: 1.6 },
    title: { name: '순서 제목', headline: true, headColor: '#ffffff', motion: 'aurora', size: 7.5 },
    communion: { name: '성찬 · 촛불빛', motion: 'embers', font: MYEONGJO, headline: true, headColor: '#f3c77a', lineHeight: 1.6 },
  };

  const safeMain = st => ({
    ...st, font: font(st.font), size: num(st.size, 6.2, 1, 30), color: col(st.color, '#ffffff'), stroke: col(st.stroke, '#000000'),
    strokeWidth: num(st.strokeWidth, 0, 0, 10), align: pick(st.align, ['left', 'center', 'right'], 'center'),
    valign: pick(st.valign, ['top', 'middle', 'bottom'], 'middle'), bg: col(st.bg, '#000000'), lineHeight: num(st.lineHeight, 1.45, 0.8, 3),
    motion: pick(st.motion, Object.keys(MOTIONS), 'none'), headColor: col(st.headColor, '#ffd76a'), refColor: col(st.refColor, '#ffe9a8'), refSize: num(st.refSize, 60, 30, 150), refFont: st.refFont ? font(st.refFont) : '',
  });
  const safeOverlay = st => ({
    ...st, refColor: col(st.refColor, ''), refSize: num(st.refSize, 55, 30, 150), refFont: st.refFont ? font(st.refFont) : '', font: font(st.font), size: num(st.size, 4.6, 1, 20), color: col(st.color, '#ffffff'), box: col(st.box, '#0b1d3a'),
    boxOpacity: num(st.boxOpacity, 0.72, 0, 1), position: pick(st.position, ['top', 'middle', 'bottom'], 'bottom'), lineHeight: num(st.lineHeight, 1.35, 0.8, 3),
    // 방송에 그림 보내는 방식: full 화면 가득 / part 화면 일부(크기·위치) / circle 화면 가득 + 사람 원 / none 보내지 않음
    imgMode: pick(st.imgMode, ['full', 'part', 'circle', 'none'], 'full'), partSize: num(st.partSize, 35, 15, 70),
    partPos: pick(st.partPos, ['tr', 'mr', 'br', 'tl', 'ml', 'bl'], 'tr'),
    circSize: num(st.circSize, 30, 12, 60), circPos: pick(st.circPos, ['tr', 'mr', 'br', 'tl', 'ml', 'bl'], 'br'),
  });
  const safeEl = e => ({
    ...e, x: num(e.x, 0), y: num(e.y, 0), w: num(e.w, 100, 0), h: num(e.h, 100, 0), size: num(e.size, 24, 1, 400),
    color: col(e.color, '#ffffff'), fill: col(e.fill, null), align: pick(e.align, ['left', 'center', 'right'], 'left'),
  });

  // ── 움직이는 배경 그리기 ─────────────────────────────
  function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
  const cache = {};
  function stars(n, seed, maxR) {
    const k = `s${n}_${seed}`;
    if (cache[k]) return cache[k];
    const r = rng(seed), out = [];
    for (let i = 0; i < n; i++) {
      const s = 0.06 + r() * maxR, a = (0.35 + r() * 0.65).toFixed(2);
      out.push(`radial-gradient(circle at ${(r() * 100).toFixed(2)}% ${(r() * 100).toFixed(2)}%,rgba(255,255,255,${a}) 0 ${s.toFixed(2)}cqh,transparent ${(s * 2.2).toFixed(2)}cqh)`);
    }
    return (cache[k] = out.join(','));
  }
  function particles(n, seed, colors, smin, smax, dmin, dmax, cls = 'pt') {
    const r = rng(seed); let h = '';
    for (let i = 0; i < n; i++) {
      const s = smin + r() * (smax - smin), d = dmin + r() * (dmax - dmin), c = colors[i % colors.length];
      h += `<i class="${cls}" style="left:${(r() * 100).toFixed(1)}%;width:${s.toFixed(1)}cqh;height:${s.toFixed(1)}cqh;` +
        `background:radial-gradient(circle,${c} 0%,transparent 68%);animation-duration:${d.toFixed(1)}s;animation-delay:-${(r() * d).toFixed(1)}s"></i>`;
    }
    return h;
  }
  // 영상의 멈춘 그림: 슬라이드 칸(썸네일)마다 <video> 를 따로 열지 않고, 영상마다 한 장면을 한 번만 떠서 같이 씀
  //   (윈도우에서 영상 넣은 찬양을 열거나 넘길 때 칸마다 영상을 열어 렉이 걸리던 문제)
  const VPD = new Map(), VPP = new Map(); let vpQ = Promise.resolve();
  function grabFrame(url) {
    return new Promise(res => {
      const v = document.createElement('video'); let done = false;
      const fin = r => { if (done) return; done = true; clearTimeout(t); try { v.removeAttribute('src'); v.load(); } catch {} res(r); };
      const t = setTimeout(() => fin(null), 10000);
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.onloadedmetadata = () => { try { v.currentTime = Math.min(1, (v.duration || 2) / 2); } catch { fin(null); } };
      v.onseeked = () => {
        const dur = v.duration || 0;
        try {
          const w = 480, h = Math.max(1, Math.round(w * (v.videoHeight || 9) / (v.videoWidth || 16)));
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').drawImage(v, 0, 0, w, h);
          fin({ src: c.toDataURL('image/jpeg', 0.8), dur });
        } catch { fin({ src: '', dur }); }
      };
      v.onerror = () => fin(null);
      v.src = url;
    });
  }
  // 한 번에 하나씩 뜸 (영상 여러 개를 한꺼번에 열지 않게). 결과: { src: 그림, dur: 길이(초) } 또는 null
  function vposter(url) {
    if (!url) return Promise.resolve(null);
    if (!VPP.has(url)) VPP.set(url, vpQ = vpQ.then(() => grabFrame(url)).catch(() => null).then(r => (VPD.set(url, r), r)));
    return VPP.get(url);
  }
  const vstill = (u, cls, style) => `<div class="${cls} wc-vstill" data-vsrc="${esc(u)}" style="${style}"></div>`;
  function fillStills(root) {
    root.querySelectorAll('.wc-vstill:not([data-vf])').forEach(el => {
      el.dataset.vf = '1';
      const u = el.dataset.vsrc, put = r => { if (r && r.src) el.style.backgroundImage = `url("${r.src}")`; };
      if (VPD.has(u)) put(VPD.get(u)); else vposter(u).then(put);
    });
  }

  function motionHTML(key, still) {
    if (!key) return '';
    if (key.startsWith('video:')) {
      const u = mediaUrl(key.slice(6)); if (!u) return '';
      return still ? `<div class="wc-motion m-video">${vstill(u, 'wc-bg', 'background-size:cover')}</div>`
        : `<div class="wc-motion m-video"><video disablepictureinpicture class="wc-bg" src="${esc(u)}" autoplay muted loop playsinline></video></div>`;
    }
    const st = (n, seed, max, dur, cls = '') => `<i class="g-st ${cls}" style="background-image:${stars(n, seed, max)};animation-duration:${dur}s"></i>`;
    const M = {
      galaxy: () => `<i class="g-neb"></i><i class="g-band"></i>${st(90, 11, 0.12, 360)}${st(60, 29, 0.18, 220)}${st(30, 47, 0.26, 140, 'tw')}`,
      water: () => `<i class="w-glow"></i><i class="w-ray"></i><i class="mw w1"></i><i class="mw w2"></i><i class="mw w3"></i>${particles(14, 7, ['rgba(200,240,255,.55)'], 0.6, 1.8, 14, 26, 'pt bub')}`,
      rays: () => `<i class="r-glow"></i><i class="r-rays"></i>${particles(22, 5, ['rgba(255,236,190,.7)', 'rgba(255,255,255,.6)'], 0.4, 1.2, 18, 34, 'pt dust')}`,
      bokeh: () => particles(18, 3, ['rgba(255,200,120,.55)', 'rgba(255,140,170,.45)', 'rgba(150,180,255,.45)', 'rgba(255,240,200,.5)'], 6, 22, 22, 40),
      aurora: () => `${st(70, 13, 0.1, 999, 'still')}<i class="a-b a1"></i><i class="a-b a2"></i><i class="a-b a3"></i>`,
      dawn: () => `<i class="d-sun"></i><i class="d-cl c1"></i><i class="d-cl c2"></i>`,
      embers: () => `<i class="e-glow"></i>${particles(26, 9, ['rgba(255,170,80,.85)', 'rgba(255,120,40,.75)', 'rgba(255,220,150,.8)'], 0.6, 2.4, 9, 18, 'pt ember')}`,
      // ── 차분한 배경 (사용자 의견: 너무 정신없지 않게) · 절기 배경 — 모두 이 프로그램에서 새로 그린 것 ──
      curtain: () => `<i class="cu-glow"></i><i class="cu c1"></i><i class="cu c2"></i><i class="cu c3"></i>`,
      mist: () => `<i class="mi-sun"></i><i class="mi-r r1"></i><i class="mi-fog f1"></i><i class="mi-r r2"></i><i class="mi-fog f2"></i><i class="mi-r r3"></i>`,
      silk: () => `<i class="sk s1"></i><i class="sk s2"></i><i class="sk s3"></i>`,
      glow: () => `<i class="gl-c"></i>${particles(10, 17, ['rgba(255,230,180,.45)'], 0.4, 1, 40, 70, 'pt dust')}`,
      clouds: () => `<i class="cl-sun"></i><i class="d-cl cl c1"></i><i class="d-cl cl c2"></i>`,
      advent: () => `${st(40, 23, 0.1, 999, 'still')}<i class="ad-c" style="left:30%;animation-duration:4.1s"></i><i class="ad-c" style="left:43.3%;animation-duration:5.3s"></i><i class="ad-c" style="left:56.6%;animation-duration:4.7s"></i><i class="ad-c" style="left:70%;animation-duration:5.9s"></i><i class="ad-floor"></i>`,
      xmas: () => `<i class="xm-star"></i>${st(50, 31, 0.12, 999, 'still')}<i class="xm-hill"></i>${particles(36, 21, ['rgba(255,255,255,.9)', 'rgba(220,235,255,.8)'], 0.5, 1.5, 16, 32, 'pt snow')}`,
      lent: () => `<i class="le-v"></i><i class="le-h"></i><i class="le-halo"></i>`,
      easter: () => `<i class="ea-rays"></i><i class="ea-sun"></i>${particles(12, 33, ['rgba(255,250,230,.6)'], 0.4, 1.1, 24, 44, 'pt dust')}`,
      pentecost: () => `<i class="sk pe p1"></i><i class="sk pe p2"></i><i class="sk pe p3"></i>${particles(12, 41, ['rgba(255,190,110,.7)', 'rgba(255,140,80,.6)'], 0.5, 1.6, 18, 32, 'pt ember')}`,
      harvest: () => `<i class="hv-sun"></i><i class="hv-f h1"></i><i class="hv-f h2"></i>${particles(14, 45, ['rgba(255,225,150,.6)'], 0.4, 1.2, 26, 46, 'pt dust')}`,
    };
    return M[key] ? `<div class="wc-motion m-${key}">${M[key]()}</div>` : '';
  }

  // sound: 소리 켜고 한 번 재생 (예배당 화면에서만 — 미리보기·방송에서는 소리 없이)
  // ⤡ 그림 크기·자리 (운영 화면 슬라이드 칸의 [⤡ 크기]에서 마우스로 정함): 화면에 대한 % — 없으면 원래대로
  function boxOf(s) {
    const b = s && s.box; if (!b || typeof b !== 'object') return null;
    const w = num(b.w, 100, 5, 300), h = num(b.h, 100, 5, 300);
    return { x: num(b.x, 0, -w + 5, 95), y: num(b.y, 0, -h + 5, 95), w, h };
  }
  // inset:auto 를 맨 앞에: 뒤에 두면 inset(=top·right·bottom·left 한꺼번에)이 left·top 을 지워 자리가 안 바뀌던 문제
  const boxCss = b => `inset:auto;left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%;`;
  // ✋ 글상자 (운영 화면 슬라이드 칸의 [✋ 글상자]에서 끌어 정함): 화면에 대한 % — 없으면 자막 스타일의 글자 자리 그대로
  function tboxOf(s) {
    const b = s && s.tbox; if (!b || ![b.x, b.y, b.w, b.h].every(v => typeof v === 'number' && Number.isFinite(v))) return null;
    const w = num(b.w, 88, 10, 100), h = num(b.h, 86, 8, 100);
    return { x: Math.min(100 - w, Math.max(0, b.x)), y: Math.min(100 - h, Math.max(0, b.y)), w, h };
  }
  // ⤡ 배경 그림(PPT·악보·사진 장)을 줄였는지 — 줄였으면 남은 자리에 미디어 배경이 보이게 (검게 가리지 않음)
  const boxedBg = s => !!(s && s.bg && !s.html && !s.htmlFile && boxOf(s) && !mediaUrl(s.img));
  // ⤡ 줄인 그림 둘레에 저절로 까는 배경(⤡ 크기 창에서 고름, 슬라이드의 around). 미디어 배경을 따로 띄우면 그것이 먼저
  // ov: 방송 화면 — '방송에도'를 켠 미디어 배경이 있을 때만 그것이 먼저
  function aroundOf(snap, ov) {
    const s = snap.slide, L = snap.live || {};
    if (!boxedBg(s)) return '';
    const u = mediaUrl(s.around); if (!u) return '';
    if (mediaUrl(L.mediaBg) && (!ov || L.mediaObs)) return '';
    if (!ov && camBg(L)) return '';
    return u;
  }
  function bgHTML(url, cover = true, sound = false, still = false, box = null) {
    if (!url) return '';
    if (box) cover = false;   // 상자 안에서는 잘리지 않게
    const bs = box ? boxCss(box) : '';
    if (isVideo(url) && still) return vstill(url, 'wc-bg', `${bs}background-size:${cover ? 'cover' : 'contain'}`);
    if (isVideo(url) && sound) return `<video disablepictureinpicture class="wc-bg" src="${esc(url)}" autoplay playsinline data-sound="1" style="${bs}object-fit:${cover ? 'cover' : 'contain'}"></video>`;
    if (isVideo(url)) return `<video disablepictureinpicture class="wc-bg" src="${esc(url)}" autoplay muted loop playsinline style="${bs}object-fit:${cover ? 'cover' : 'contain'}"></video>`;
    return `<div class="wc-bg" style="${bs}background-image:url('${esc(url)}');background-size:${cover ? 'cover' : 'contain'}"></div>`;
  }

  function textShadow(st) { return st.shadow ? '0 0.4cqh 1.2cqh rgba(0,0,0,.85)' : 'none'; }

  function elementsHTML(slide) {
    const ptH = num(slide.ptH, 540, 1, 1e5);
    return (slide.elements || []).map(e0 => {
      const e = safeEl(e0);
      const box = `left:${e.x}%;top:${e.y}%;width:${e.w}%;height:${e.h}%`;
      if (e.type === 'image') return `<img class="wc-el" style="${box};object-fit:contain" src="${esc(e.src)}">`;
      const fs = ((e.size || 24) / ptH * 100).toFixed(2) + 'cqh';
      if (e.type === 'table') {
        return `<table class="wc-el wc-table" style="${box};font-size:${fs};color:${e.color}">` +
          e.rows.map(r => '<tr>' + r.map(c => `<td>${esc(c).replace(/\n/g, '<br>')}</td>`).join('') + '</tr>').join('') + '</table>';
      }
      return `<div class="wc-el wc-text" style="${box};font-size:${fs};color:${e.color};` +
        `font-weight:${e.bold ? 700 : 400};text-align:${e.align};${e.fill ? `background:${e.fill};` : ''}">${esc(e.text).replace(/\n/g, '<br>')}</div>`;
    }).join('');
  }

  // 로고
  const POS = {
    c: 'left:50%;top:50%;transform:translate(-50%,-50%)', tl: 'left:4cqh;top:4cqh', tc: 'left:50%;top:4cqh;transform:translateX(-50%)',
    tr: 'right:4cqh;top:4cqh', bl: 'left:4cqh;bottom:4cqh', bc: 'left:50%;bottom:4cqh;transform:translateX(-50%)', br: 'right:4cqh;bottom:4cqh',
  };
  const logoObj = l => (typeof l === 'string' ? { url: l } : (l || {}));
  function logoImg(url, pos, size, opacity = 1) {
    url = mediaUrl(url); if (!url) return '';
    return `<img class="wc-logo" src="${esc(url)}" style="position:absolute;${POS[pos] || POS.c};height:${num(size, 40, 2, 95)}cqh;max-width:92cqw;object-fit:contain;opacity:${num(opacity, 1, 0.05, 1)}">`;
  }

  // 교회가 만든 '내 모양'(my_…): 송출 화면은 snap.themes, 운영 화면 미리보기는 setThemes 로 받음
  let CUSTOM = {};
  const setThemes = o => { CUSTOM = o && typeof o === 'object' ? o : {}; };
  function themeOf(snap) {
    const key = snap.item?.theme, my = /^my_/.test(key || '') ? (snap.themes || CUSTOM)[key] : null;
    if (my) return { ...(THEMES[my.base] || {}), ...my };
    return THEMES[key] || THEMES[''];
  }
  // 내 모양의 배경 사진: 글자만 있는 슬라이드에 배경으로 깔기 (슬라이드에 따로 넣은 배경·미디어 배경이 먼저)
  function withThemeBg(snap) {
    const s = snap.slide, u = mediaUrl(themeOf(snap).bgImg);
    if (!u || isVideo(u) || !s || s.bg || s.html || s.htmlFile || (s.elements && s.elements.length) || mediaUrl(snap.live?.mediaBg)) return snap;
    return { ...snap, slide: { ...s, bg: u } };
  }
  // 🎨 자막 스타일에서 종류별(찬양·말씀·문구·광고)로 따로 바꾼 값 — 전체 스타일·모양(테마)보다 먼저
  function typeStyle(snap) {
    const o = snap.style?.byType?.[snap.item?.type];
    return { main: (o && o.main) || {}, overlay: (o && o.overlay) || {} };
  }
  function mainStyle(snap) {
    const { name, motion, base, bgImg, ...t } = themeOf(snap);
    const { motionOn, aspect, ...ty } = typeStyle(snap).main;
    // 모양·종류별(예: 말씀 탭)에서 좌우 여백을 하나로 정했으면, 전체에서 따로 정한 왼쪽·오른쪽 여백보다 그것이 먼저
    const out = { ...snap.style.main };
    for (const o of [t, ty]) {
      if ((o.textM != null || o.textW != null) && o.textML == null && o.textMR == null) { delete out.textML; delete out.textMR; }
      Object.assign(out, o);
    }
    return safeMain(out);
  }
  // 유튜브·내 영상 크기·자리 (예배당 화면): 구석에 16:9 상자, 그 뒤로 슬라이드·배경이 그대로 보임
  function ytPlaceCss(y) {
    const shadow = 'border-radius:1.2cqh;overflow:hidden;box-shadow:0 1cqh 3cqh rgba(0,0,0,.55);';
    // ✋ 끌어서 정한 자리: 왼쪽 위 모서리(px 가로 %, py 세로 %) · 너비 psz % (16:9 그대로)
    if (y?.place === 'free') {
      const w = num(y.psz, 35, 10, 100);
      return `inset:auto;left:${num(y.px, 0, 0, 90)}cqw;top:${num(y.py, 0, 0, 90)}cqh;width:${w}cqw;height:${+(w * 9 / 16).toFixed(3)}cqw;` + (w < 100 ? shadow : '');
    }
    const p = y && ['tr', 'tl', 'br', 'bl'].includes(y.place) ? y.place : '';
    if (!p) return '';
    const w = num(y.psz, 35, 20, 60), m = 2.5;
    return `inset:auto;width:${w}cqw;height:${+(w * 9 / 16).toFixed(3)}cqw;${p[0] === 't' ? 'top' : 'bottom'}:${m}cqh;${p[1] === 'r' ? 'right' : 'left'}:${m}cqw;` +
      'border-radius:1.2cqh;overflow:hidden;box-shadow:0 1cqh 3cqh rgba(0,0,0,.55);';
  }
  // 글자 영역: 좌우 여백·가로 위치·세로 위치 미세 조정 (🎨 자막 스타일 → 예배당 화면, 사용자 의견: 큰 LED에서 구절이 너무 길게 · 3단계뿐이라 미세 조정이 어려움)
  //   textM: 좌우 여백(화면 너비의 %, 0~30, 예전 그대로는 6) — 예전(0.19 개발 중) textW(너비 %)로 저장된 값도 읽음
  //   textX: 가로 위치(가운데에서 왼쪽 − · 오른쪽 + %, -30~30) · textY: 세로 위치 미세 조정(위 − · 아래 + %, -30~30)
  //   모두 예전 값이면 '' (CSS 그대로 — 기존 화면은 바뀌지 않음)
  function areaCss(st, scroll = false) {
    const m = st.textM != null ? num(st.textM, 6, 0, 30) : st.textW != null ? (100 - num(st.textW, 88, 40, 100)) / 2 : 6;
    // textML·textMR: 왼쪽·오른쪽 여백 따로 (사용자 의견) — 없으면 좌우 여백(textM) 그대로
    const ml = st.textML != null ? num(st.textML, m, 0, 30) : m, mr = st.textMR != null ? num(st.textMR, m, 0, 30) : m;
    const x = num(st.textX, 0, -30, 30), y = num(st.textY, 0, -30, 30);
    if (ml === 6 && mr === 6 && x === 0 && y === 0) return '';
    const by = scroll ? 4 : 7, sb = v => (scroll && v === 6 ? 3.5 : v);
    const l = Math.max(0, sb(ml) + x), r = Math.max(0, sb(mr) - x), t = Math.max(0, by + y), b = Math.max(0, by - y);
    return `left:${+l.toFixed(2)}cqw;right:${+r.toFixed(2)}cqw;top:${+t.toFixed(2)}cqh;bottom:${+b.toFixed(2)}cqh;`;
  }
  // 📖 교독문 인도자·회중 구분: 슬라이드에 줄마다 읽는 사람(roles)이 있고 줄 수가 맞을 때만 (글을 고쳐 줄 수가 달라지면 예전처럼)
  //   설정은 🎨 자막 스타일 전체(main)의 rdTag(이름표)·rdColor(색)·rdCong(회중 색)·rdAll(다같이 색) — 예배당·방송·프롬프터 같은 설정
  const RD_TAG = { lead: '인도자', cong: '회중', all: '다같이' };
  function readingBody(snap, s, base) {
    const roles = s && Array.isArray(s.roles) ? s.roles : null;
    if (!roles) return null;
    const lines = String(s.text || '').split('\n');
    if (lines.length !== roles.length) return null;
    const m = snap.style?.main || {};
    const tag = m.rdTag !== false, colorOn = m.rdColor !== false;
    if (!tag && !colorOn) return null;
    const cc = col(m.rdCong, '#ffd76a'), ca = col(m.rdAll, '#8fd3ff');
    const out = [];
    lines.forEach((l, i) => {
      const r = roles[i];
      if (r === 'hdr') { if (!tag) out.push(`<div class="wc-rl wc-rl-hdr"${colorOn ? ` style="color:${ca}"` : ''}>${esc(l)}</div>`); return; }   // 이름표가 있으면 '(다같이)' 줄 대신 이름표로
      const c = colorOn && r === 'cong' ? cc : colorOn && r === 'all' ? ca : '';
      out.push(`<div class="wc-rl wc-rl-${RD_TAG[r] ? r : 'lead'}"${c ? ` style="color:${c}"` : ''}>${tag && RD_TAG[r] ? `<span class="wc-rtag">${esc(T(RD_TAG[r]))}</span>` : ''}${esc(l)}</div>`);
    });
    return out.join('');
  }
  const ovStyle = snap => safeOverlay({ ...(snap.style.overlay || {}), ...typeStyle(snap).overlay });
  // 📜 성경 말씀 두루마리 배경 (고를 때만 — 기본은 예전 모양): 말씀(성경·교독문) 글자 슬라이드를 펼친 두루마리 위에
  //   자료마다(✎ 편집·＋ 성경): 'on' 두루마리 · 'off' 기존 모양 · 비우면 🎨 자막 스타일 → 말씀 탭 체크(기본 꺼짐)
  const scrollOn = (snap, grp) => snap.item?.type === 'bible' && (snap.item.scroll === 'on' || (snap.item.scroll !== 'off' && typeStyle(snap)[grp].scroll === true));
  // 이 슬라이드 뒤에 깔 움직이는 배경 (그림·PPT·HTML 슬라이드에는 깔지 않음)
  function motionKey(snap, st) {
    const L = snap.live || {}, s = snap.slide, main = snap.style.main || {};
    if (L.black || !s || s.bg || s._bg || s.html || s.htmlFile || (s.elements && s.elements.length) || main.motionOn === false || mediaUrl(L.mediaBg) || camBg(L)) return '';
    const iv = mediaUrl(snap.item?.motionVideo);   // 이 찬양에 저장해 둔 배경 영상이 먼저
    if (iv) return 'video:' + iv;
    const t = themeOf(snap);
    const tv = mediaUrl(t.bgImg);   // 내 모양의 배경 영상
    if (tv && isVideo(tv)) return 'video:' + tv;
    const ty = typeStyle(snap).main;
    const m = ty.motion !== undefined ? ty.motion : t.motion !== undefined ? t.motion : st.motion;
    if (!MOTIONS[m] || m === 'none') return '';
    if (m === 'video') { const u = mediaUrl(ty.motionVideo || main.motionVideo); return u ? 'video:' + u : ''; }
    return m;
  }
  // 방송에 '화면 그대로' 보낼 슬라이드: 그림·HTML·PPT (PPT는 글자로 가져온 것도 칸 배치가 있어 자막 바로 만들지 않음)
  const isVisual = s => !!(s && (s.html || s.htmlFile || s.ppt || mediaUrl(s.img) || (s.elements || []).some(e => e.type === 'image') || (s.bg && !s.bgOnly && !String(s.text || '').trim())));   // bgOnly: 빈 슬라이드가 이어받은 배경 (그림 슬라이드가 아님)
  const isHtmlFile = s => /^\/slides\/[a-f0-9]{12}\.html$/.test(String(s?.htmlFile || ''));

  // HTML 파일(여러 장짜리 발표 자료): 1920×1080 으로 그린 뒤 화면 크기에 맞춰 줄임. 몇 번째 장인지는 #wc=번호
  function htmlFileHTML(s) {
    const page = Math.max(0, Math.floor(num(s.page, 0, 0, 9999)));
    return `<iframe class="wc-hfile" src="${esc(s.htmlFile)}#wc=${page}" sandbox="allow-scripts" scrolling="no" tabindex="-1" loading="lazy"></iframe>`;
  }
  function fitHtml(container) {
    const k = container.clientWidth / 1920;
    container.querySelectorAll('iframe.wc-hfile').forEach(f => (f.style.transform = `scale(${k})`));
  }
  const postPage = f => { try { f.contentWindow && f.contentWindow.postMessage({ wc: 'show', page: f._wcPage }, '*'); } catch {} };

  // 미디어 배경(미디어 칸에서 고른 사진·영상): 슬라이드와 다른 층 → 슬라이드를 넘겨도 영상이 처음부터 다시 시작하지 않음
  // fit: auto(영상 꽉 채우기·사진 전체 보이기) / cover / contain / small(가운데 작게 — 로고용)
  const FITS = ['auto', 'cover', 'contain', 'small'];
  const fitOf = (url, fit) => (['cover', 'contain', 'small'].includes(fit) ? fit : (isVideo(url) ? 'cover' : 'contain'));
  function fitStyle(f) {
    return `object-fit:${f === 'cover' ? 'cover' : 'contain'};background-size:${f === 'cover' ? 'cover' : 'contain'};` +
      (f === 'small' ? 'left:30%;top:30%;width:40%;height:40%;' : 'left:0;top:0;width:100%;height:100%;');
  }
  function mediaHTML(url, fit, still) {
    url = mediaUrl(url); if (!url) return '';
    const f = fitOf(url, fit);
    if (isVideo(url)) return still ? vstill(url, 'wc-bg wc-media', fitStyle(f))
      : `<video disablepictureinpicture class="wc-bg wc-media" style="${fitStyle(f)}" src="${esc(url)}" autoplay muted loop playsinline></video>`;
    return `<div class="wc-bg wc-media" style="${fitStyle(f)}background-image:url('${esc(url)}')"></div>`;
  }

  // noScript: OBS 브라우저 소스에서는 HTML 속 스크립트를 돌리지 않음.
  // (OBS가 페이지에 넣어 주는 장면 전환·방송 제어 기능을 HTML 자료가 건드리지 못하게)
  function slideInner(snap, st, still, noScript, audio) {
    const s = snap.slide;
    if (isHtmlFile(s)) return htmlFileHTML(s);
    if (s.html) return `<iframe class="wc-html" sandbox="${still || noScript ? '' : 'allow-scripts'}" srcdoc="${esc(s.html)}" tabindex="-1"></iframe>`;
    // ⤡ 크기 상자는 '추가 그림'이 있으면 그 그림에, 없으면 배경 그림(PPT·악보·사진 장)에
    const img = mediaUrl(s.img), bx = boxOf(s);
    let inner = bgHTML(s.bg, s.fit !== 'contain', !!(audio && s.sound), still, img ? null : bx);
    const ar = s._bg ? '' : aroundOf(snap, noScript);   // 예배당 화면에서는 아래 층(wc-sbg)에 깔림 → 여기서는 방송·미리보기
    if (ar) inner = bgHTML(ar, true, false, still) + inner;
    // 추가 그림: 배경 위에 따로 얹음 (포스터·사진) — 빼도 배경은 그대로
    const ibs = img && bx ? boxCss(bx) : '';
    if (img) inner += isVideo(img) && still ? vstill(img, 'wc-img', ibs) : isVideo(img) ? `<video disablepictureinpicture class="wc-img" src="${esc(img)}" autoplay muted loop playsinline${ibs ? ` style="${ibs}"` : ''}></video>` : `<div class="wc-img" style="${ibs}background-image:url('${esc(img)}')"></div>`;
    if (s.elements && s.elements.length) return inner + elementsHTML(s);
    const jc = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[pick(s.valign, ['top', 'middle', 'bottom'], st.valign)] || 'center';
    // 이 슬라이드만 위·아래 미세 조정 (화면 높이의 %, - 위로 · + 아래로) — 자막 스타일의 여백·세로 조정이나 글상자 자리에 더해서
    const ny = num(s.ny, 0, -30, 30), mv = ny ? `transform:translateY(${ny}cqh);` : '';
    const ref = s.ref ? `<div class="wc-ref" style="font-size:${(st.size * st.refSize / 100).toFixed(2)}cqh;color:${st.refColor}${st.refFont ? `;font-family:${st.refFont}` : ''}">${esc(s.ref)}</div>` : '';
    const lines = String(s.text || '').split('\n');
    // 슬라이드마다 글자 색 (✎ 편집·빠른 수정에서 고름) — 정하면 이 슬라이드만 모양(테마)·자막 스타일의 글자 색 대신
    const sc = /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : null;
    // 슬라이드마다 정렬·글자 크기 (✎ 편집·빠른 수정, 사용자 의견) — 정하지 않으면 자막 스타일·모양(테마) 그대로
    //   align: 왼쪽·가운데·오른쪽 · tsize: 글자 크기 %(100 = 그대로) · h1·h2: 첫 줄·나머지 줄 크기 %(두 줄 이상일 때, 예: 대표기도 / 김민지 권사)
    const al = pick(s.align, ['left', 'center', 'right'], st.align);
    const fsz = +(st.size * num(s.tsize, 100, 30, 300) / 100).toFixed(3);
    const h1 = s.h1 != null && s.h1 !== '' ? num(s.h1, 100, 30, 300) / 100 : null, h2 = s.h2 != null && s.h2 !== '' ? num(s.h2, 100, 20, 300) / 100 : null;
    let body;
    if (st.headline && lines[0].trim()) {
      const rest = lines.slice(1).join('\n').trim();
      // 첫 줄 크기·나머지 줄 크기: 모양(테마)에서 고름 (없으면 예전 1.2배 · 0.8배, 한 줄뿐이면 첫 줄을 1.3/1.2 만큼 더 크게) — 슬라이드에서 정하면 그 값
      const hs = num(st.headSize, 1.2, 0.6, 3), ss = h2 ?? num(st.subSize, 0.8, 0.3, 1.5);
      body = `<div class="wc-head" style="color:${sc || st.headColor};font-size:${+(h1 ?? (rest ? hs : hs * 1.3 / 1.2)).toFixed(3)}em">${esc(lines[0])}</div>` +
        (rest ? `<div class="wc-sub" style="font-size:${ss}em">${esc(rest).replace(/\n/g, '<br>')}</div>` : '');
    } else if ((h1 != null || h2 != null) && lines.length > 1 && !(s.roles && readingBody(snap, s) != null)) {
      const rest = lines.slice(1).join('\n');
      body = `<div class="wc-l1" style="font-size:${h1 ?? 1}em">${esc(lines[0])}</div><div class="wc-l2" style="font-size:${h2 ?? 1}em">${esc(rest).replace(/\n/g, '<br>')}</div>`;
    } else body = readingBody(snap, s) ?? esc(s.text).replace(/\n/g, '<br>');
    const tb = tboxOf(s);   // 이 슬라이드만 글상자를 정했으면 자막 스타일의 여백·자리 대신
    if (scrollOn(snap, 'main')) {
      const rf = s.ref ? `<div class="wc-ref" style="font-size:${(st.size * st.refSize / 100).toFixed(2)}cqh${st.refFont ? `;font-family:${st.refFont}` : ''}">${esc(s.ref)}</div>` : '';
      return inner + `<div class="wc-scrollwrap" style="${tb ? boxCss(tb) : areaCss(st, true)}${mv}"><div class="wc-scroll"><i class="wc-rod"></i>
        <div class="wc-paper" style="justify-content:${jc};text-align:${al}">
        <div class="wc-text-main" dir="auto" style="font-family:${st.font};font-size:${fsz}cqh;font-weight:${st.bold ? 700 : 400};
          line-height:${lhFor(s.text || '', st.lineHeight)}${sc ? `;color:${sc}` : ''}">${body}</div>${rf}</div><i class="wc-rod"></i></div></div>`;
    }
    return inner + `<div class="wc-textwrap" style="${tb ? boxCss(tb) : areaCss(st)}${mv}justify-content:${jc};text-align:${al}">
      <div class="wc-text-main" dir="auto" style="font-family:${st.font};font-size:${fsz}cqh;color:${sc || st.color};font-weight:${st.bold ? 700 : 400};
        line-height:${lhFor(s.text || '', st.lineHeight)};text-shadow:${textShadow(st)};${st.strokeWidth ? `-webkit-text-stroke:${st.strokeWidth / 10}cqh ${st.stroke};paint-order:stroke fill;` : ''}">${body}</div>${ref}</div>`;
  }

  function mainHTML(snap, opts = {}) {
    const L = snap.live || {};
    // 🖼 TV 그림 끄기(I): 그림만 있는 슬라이드(악보·사진·PPT 그림)는 빈 화면, 글자 슬라이드는 얹은 그림만 뺌 (배경은 그대로)
    if (snap.slide && L.tvNoImg) {
      const s0 = snap.slide, text = String(s0.text || '').trim(), imgEl = (s0.elements || []).some(e => e.type === 'image');
      const picOnly = !text && !s0.html && !s0.htmlFile && (s0.bg || mediaUrl(s0.img) || imgEl) && !(s0.elements || []).some(e => e.type !== 'image');
      snap = { ...snap, slide: picOnly ? null : { ...s0, img: undefined, elements: s0.elements && s0.elements.filter(e => e.type !== 'image') } };
    }
    const st = mainStyle(snap), s = snap.slide;
    if (L.black || L.logo || !s || timerOver(snap)) {
      const lg = logoObj(snap.logo);
      const logo = L.logo && lg.url ? logoImg(lg.url, lg.screenPos || 'c', lg.screenSize || 50) : '';
      // 띄운 슬라이드가 없거나 '배경 위에 로고만'이면 미디어 배경이 보이게 (검은 화면을 켠 때만 가림)
      const see = !L.black && (mediaUrl(L.mediaBg) || camBg(L));
      return `<div class="wc-layer" style="background:${see ? 'transparent' : '#000'}">${logo}</div>`;
    }
    // 📹 OBS 화면 배경 + '방송 자막처럼': 글자 슬라이드는 큰 글자 대신 OBS 화면 위 아래쪽 자막 바 (그림·악보·PPT·HTML 은 그대로)
    if (camBg(L) && L.cam.bar && !isVisual(s) && !s.html && !isHtmlFile(s)) {
      return `<div class="wc-layer wc-cam-bar" data-tr="1" style="background:transparent">${L.clear || !String(s.text || '').trim() ? '' : barInner(snap)}</div>`;
    }
    const mk = motionKey(snap, st);
    const under = mk || s._bg || (mediaUrl(L.mediaBg) && (!s.bg || boxedBg(s)) && !isHtmlFile(s)) || (camBg(L) && (!s.bg || boxedBg(s)) && !isHtmlFile(s));   // 아래에 움직이는 배경이나 미디어 배경이 깔림 → 바탕을 투명하게
    const bg = under ? 'transparent' : L.clear ? '#000' : col(s.bgColor, st.bg);   // 글자 지움·모두 끄기는 검정 (악보·밝은 테마의 흰 바탕이 남지 않게)
    const vis = !L.clear && isVisual(s) ? ' data-vis="1"' : '';   // 그림·PPT 장: 그림 장끼리는 서서히 바꾸지 않고 바로 넘김 (깜빡임 없게)
    return `<div class="wc-layer"${under ? ' data-tr="1"' : ''}${vis} style="background:${bg}">${L.clear ? '' : slideInner(snap, st, opts.still, false, opts.audio)}</div>`;
  }

  // 🎨 자막 바 모양 — 방송 자막과 🏷 이름 자막이 같이 씀 (box 는 예전 모양)
  const BARS = ['box', 'capsule', 'slant', 'badge', 'light', 'line', 'frame', 'classic', 'fade'];
  function hexA(hex, a) {
    const n = parseInt((hex || '#000000').slice(1), 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }

  // 방송(OBS)에 무엇을 보낼지: off(카메라만) · caption(자막 바) · full(슬라이드 화면 그대로: 그림·악보·PPT 그림·HTML)
  function bcMode(snap) {
    const s = snap.slide, L = snap.live || {};
    if (L.black || L.logo || L.clear || L.overlayOff || snap.item?.noBroadcast || !s) return 'off';
    if (timerOver(snap) && L.timer.obs) return 'off';
    if (isHtmlFile(s)) return 'off';   // HTML 파일 자료는 스크립트가 돌아야 해서 OBS에는 보내지 않음 (OBS 제어 기능 보호)
    // 👤 사람 화면(P): 그림·악보·PPT·HTML 은 유튜브에 보내지 않음 → 카메라만 보임 (예배당 TV에는 그대로)
    if (L.camOnly && (isVisual(s) || snap.item?.bcFull)) return 'off';
    if (snap.item?.bcFull) return 'full';
    if (isVisual(s)) return ovStyle(snap).imgMode === 'none' ? 'off' : 'full';
    return String(s.text || '').trim() ? 'caption' : 'off';
  }

  function overlayHTML(snap, opts = {}) {
    const mode = bcMode(snap), s = snap.slide;
    if (mode === 'off') return '<div class="wc-layer"></div>';
    if (mode === 'full') {
      const st = mainStyle(snap), mk = motionKey(snap, st), ov = ovStyle(snap);
      // 화면 일부(구석 작은 화면): 예배당 화면을 줄여 넣는 것이므로, 줄인 그림 둘레에 예배당 화면의 미디어 배경도 같이 ('방송에도'를 꺼도)
      //   ('방송에도'를 켜면 그 배경이 OBS 화면 전체(카메라 위)에 깔리므로 구석 화면은 이것으로 충분)
      const L1 = snap.live || {}, part = ov.imgMode === 'part' && !snap.item?.bcFull;
      const partBg = part && boxedBg(s) && !L1.mediaObs ? mediaUrl(L1.mediaBg) : '';
      const screen = `${motionHTML(mk, opts.still)}${partBg ? mediaHTML(partBg, L1.mediaFit, opts.still) : ''}${slideInner(partBg ? { ...snap, live: { ...L1, mediaObs: true } } : snap, st, opts.still, true)}`;
      const seeMedia = boxedBg(s) && snap.live?.mediaObs && mediaUrl(snap.live?.mediaBg);   // ⤡ 줄인 그림 둘레에 방송용 미디어 배경이 보이게
      const bg = mk ? '#000' : seeMedia && ov.imgMode !== 'circle' ? 'transparent' : col(s.bgColor, st.bg);
      if (ov.imgMode === 'part' && !snap.item?.bcFull) {
        // 화면 일부: 원래 크기로 그린 뒤 줄여서 구석에 → 나머지는 카메라가 보임
        const v = { t: 'top', m: 'center', b: 'bottom' }[ov.partPos[0]], h = ov.partPos[1] === 'r' ? 'right' : 'left';
        const vCss = v === 'center' ? 'top:0' : `${v}:4%`;
        return `<div class="wc-layer" data-vis="1"><div class="wc-part" style="${vCss};${h}:3%;transform:scale(${ov.partSize / 100});transform-origin:${v} ${h};background:${bg}">${screen}</div></div>`;
      }
      if (ov.imgMode === 'circle' && !snap.item?.bcFull) {
        // 화면 가득 + 사람 원: 그림에 동그란 구멍을 뚫어 그 아래 OBS 카메라가 동그랗게 보임 (구멍 둘레에 흰 테)
        const r = ov.circSize / 2, v = ov.circPos[0], h = ov.circPos[1];
        const cx = h === 'r' ? `calc(97cqw - ${r}cqh)` : `calc(3cqw + ${r}cqh)`;
        const cy = v === 't' ? `${4 + r}cqh` : v === 'm' ? '50cqh' : `${96 - r}cqh`;
        const mask = `radial-gradient(circle at ${cx} ${cy},transparent ${r}cqh,#000 calc(${r}cqh + 1px))`;
        const ph = opts.preview ? `<span class="wc-circ-ph">${T('👤 설교자')}</span>` : '';
        return `<div class="wc-layer" data-vis="1"><div class="wc-circ-img" style="background:${bg};-webkit-mask-image:${mask};mask-image:${mask}">${screen}</div>` +
          `<div class="wc-circ" style="left:${cx};top:${cy};width:${ov.circSize}cqh">${ph}</div></div>`;
      }
      const pip = snap.live?.pip && snap.obs?.base && snap.obs?.pip && opts.preview ? `<div class="wc-pip-ph">${T('👤 사람 화면')}<small>${T('(OBS 장면 전환)')}</small></div>` : '';
      return `<div class="wc-layer" data-vis="1" style="background:${bg}">${screen}${pip}</div>`;
    }
    return `<div class="wc-layer">${barInner(snap)}</div>`;
  }
  // 방송 자막 바 — OBS 자막과, 예배당 화면의 '📹 OBS 화면 배경 + 방송 자막처럼 아래 바'가 함께 씀
  function barInner(snap) {
    const s = snap.slide, st = ovStyle(snap);
    const title = st.showTitle && (s.ref || (snap.item?.type === 'song' ? snap.item.title : ''));
    const pos = st.position === 'top' ? 'top:4cqh' : st.position === 'middle' ? 'top:50%;transform:translateY(-50%)' : 'bottom:5cqh';
    const scr = scrollOn(snap, 'overlay');
    // 🎨 바 모양 (box = 예전 모양 그대로). 두루마리 자막은 모양을 따르지 않음
    const bar = !scr && BARS.includes(st.bar) && st.bar !== 'box' ? st.bar : '';
    const ac = /^#[0-9a-f]{6}$/i.test(st.accent || '') ? st.accent : '#ffd76a';
    const vars = bar ? `--bx:${hexA(st.box, st.boxOpacity)};--bxs:${st.box};--ac:${ac};` : '';
    return `<div class="wc-ov${scr ? ' wc-ov-scroll' : ''}${bar ? ' wc-bar wc-bar-' + bar : ''}" data-pos="${st.position === 'top' ? 'top' : st.position === 'middle' ? 'middle' : 'bottom'}" style="${pos};${vars}${scr ? '' : `background:${bar ? 'var(--bx)' : hexA(st.box, st.boxOpacity)};`}font-family:${st.font}">
      ${title ? `<div class="wc-ov-title" style="font-size:${(st.size * st.refSize / 100).toFixed(2)}cqh${st.refColor && s.ref && !scr ? `;color:${st.refColor}` : bar || ac === '#ffd76a' ? '' : `;color:${ac}`}${st.refFont && s.ref ? `;font-family:${st.refFont}` : ''}">${esc(title)}</div>` : ''}
      <div class="wc-ov-text" dir="auto" style="font-size:${st.size}cqh;${scr ? '' : `color:${st.color};`}font-weight:${st.bold ? 700 : 400};line-height:${lhFor(s.text || '', st.lineHeight)}">${readingBody(snap, s) ?? esc(s.text).replace(/\n/g, '<br>')}</div>
    </div>`;
  }

  function stageHTML(snap) {
    const s = snap.slide, n = snap.next, L = snap.live;
    const now = new Date().toLocaleTimeString(window.I18N?.lang === 'en' ? 'en-US' : 'ko-KR', { hour: '2-digit', minute: '2-digit' });
    const status = T(L.black ? '■ 검은 화면' : L.clear ? '◻ 글자 지움' : '● 송출 중') +
      (L.overlayOff || snap.item?.noBroadcast ? ' ' + T('· 방송 자막 꺼짐') : '');
    const txt = x => x?.htmlFile ? (x.text || T('[HTML 화면]')) : x?.html ? T('[HTML 화면]') : (x?.text || (x?.bg || x?.img || x?.elements?.length ? T('[그림]') : ''));
    // 🖼 그림·악보·PPT 장은 [그림] 글자 대신 실제 모습을 보여 줌 (사용자 의견)
    const hasPic = x => !!x && !x.html && !x.htmlFile && !!(x.img || (x.elements || []).some(e => e.type === 'image') || (x.bg && !x.bgOnly && !String(x.text || '').trim()));
    const pic = x => `<div class="wc-st-pic">${mainHTML({ ...snap, slide: x, live: {} }, { still: true })}</div>`;
    return `<div class="wc-layer wc-stage" style="--st:${(snap.stageSize || 100) / 100}">
      <div class="wc-st-top"><span>${esc(snap.item?.title || T('대기'))}</span><span>${snap.item ? `${L.index + 1} / ${snap.item.count}` : ''}</span><span class="wc-st-status">${status}</span><span class="wc-clock">${now}</span></div>
      ${hasPic(s) ? `<div class="wc-st-cur has-pic">${pic(s)}</div>` : `<div class="wc-st-cur" dir="auto" style="line-height:${lhFor(txt(s), 1.35)}">${(s && !s.html && !s.htmlFile && readingBody(snap, s)) || esc(txt(s)).replace(/\n/g, '<br>')}${s?.ref ? `<div class="wc-st-ref">${esc(s.ref)}</div>` : ''}</div>`}
      <div class="wc-st-next${hasPic(n) ? ' has-pic' : ''}"><b>${T('다음')}</b> ${hasPic(n) ? pic(n) : esc(n ? txt(n) : T('— 끝 —')).replace(/\n/g, ' / ')}</div>
    </div>`;
  }

  const RENDER = { main: mainHTML, overlay: overlayHTML, stage: stageHTML };

  // 바뀔 때만 다시 그리는 고정 층 (움직이는 배경은 슬라이드가 넘어가도 끊기지 않게)
  function persist(container, cls, key, make, top, fade) {
    const old = container.querySelector(`:scope > .${cls}`);
    if ((old?._key || '') === key) return;
    if (old) {
      old.className = cls + '-old';
      if (fade) { old.style.transition = 'opacity .7s'; old.style.opacity = 0; setTimeout(() => old.remove(), 750); } else old.remove();
    }
    if (!key) return;
    const el = document.createElement('div');
    el.className = cls; el._key = key; el.innerHTML = toVp(make());
    el.style.cssText = `position:absolute;inset:0;pointer-events:none;${top ? 'z-index:5;' : ''}`;
    if (top) container.appendChild(el); else container.prepend(el);
    if (fade) { el.style.opacity = 0; el.style.transition = 'opacity .7s'; fadeIn(el, 750); }
  }

  // ── 📹 OBS 화면을 예배당 화면에: OBS [가상 카메라 시작]을 카메라처럼 받아 띄움 ──
  //   top: 화면 가득(슬라이드 위) · bg: 배경으로 깔고 가사는 그 위에. 실제 예배당 창에서만 카메라를 열고, 운영 화면 미리보기는 그림 표시만
  const camOn = L => !!(L && L.cam && !L.black && (L.cam.mode === 'top' || L.cam.mode === 'bg'));
  const camBg = L => camOn(L) && L.cam.mode === 'bg';
  const obsAsMain = snap => { const L = snap.live || {}; return !!L.obsMain && !L.overlayOff && !snap.item?.noBroadcast; };
  const CAM = { stream: null, key: '', p: null, want: '' };
  function camStop() { if (CAM.stream) CAM.stream.getTracks().forEach(t => t.stop()); CAM.stream = null; CAM.key = ''; }
  async function camOpen(c) {
    const md = navigator.mediaDevices;
    if (!md?.getUserMedia) throw new Error('이 화면에서는 카메라를 쓸 수 없습니다');
    const get = id => md.getUserMedia({ audio: false, video: { ...(id ? { deviceId: { exact: id } } : {}), width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
    const find = async () => {
      const ds = (await md.enumerateDevices()).filter(d => d.kind === 'videoinput');
      return { ds, d: ds.find(d => c.dev && d.deviceId === c.dev) || ds.find(d => c.label && d.label === c.label) || (!c.dev && !c.label ? ds.find(d => /obs/i.test(d.label)) : null) };
    };
    let f = await find();
    if (!f.d && !f.ds.some(d => d.label)) { (await get()).getTracks().forEach(t => t.stop()); f = await find(); }   // 허용 전에는 이름이 안 보여 한 번 열어 허용받음
    if (!f.d) throw new Error((c.label || 'OBS 가상 카메라') + '를 찾지 못했습니다 — OBS에서 [가상 카메라 시작]을 눌렀는지 보세요');
    return get(f.d.deviceId);
  }
  function camLayer(container, L, opts, fade) {
    const on = camOn(L), real = !!window.WC_YT_PLAYER && !opts.still && !opts.obs;
    const key = on && !opts.obs ? L.cam.mode + '|' + (real ? 'r' : 'p') : '';
    persist(container, 'wc-cam', key, () => real
      ? '<video class="wc-cam-v" autoplay muted playsinline disablepictureinpicture></video>'
      : '<div class="wc-cam-ph"><span>📹 OBS 화면</span></div>', on && L.cam.mode === 'top', fade);
    const el = container.querySelector(':scope > .wc-cam');
    if (el && L.cam.mode === 'bg') {   // 배경: 미디어 배경 위, 슬라이드 배경·글자 아래
      const at = container.querySelector(':scope > .wc-sbg, :scope > .wc-layer');
      if (at) { if (el.nextElementSibling !== at) container.insertBefore(el, at); }
      else container.insertBefore(el, container.querySelector(':scope > .wc-mtop, :scope > .wc-yt, :scope > .wc-mark'));
    }
    if (!real) return;
    const want = on ? (L.cam.dev || '') + '|' + (L.cam.label || '') : '';
    CAM.want = want;
    if (!want) return camStop();
    const v = el && el.querySelector('video');
    const attach = () => { if (v && CAM.stream && v.srcObject !== CAM.stream) { v.srcObject = CAM.stream; v.play().catch(() => {}); } };
    if (CAM.stream && CAM.key === want && CAM.stream.active) return attach();
    if (CAM.p && CAM.pk === want) return void CAM.p.then(attach);
    camStop();
    CAM.pk = want;
    CAM.p = camOpen(L.cam).then(s => {
      if (CAM.want !== want) { s.getTracks().forEach(t => t.stop()); return; }   // 그사이 껐거나 바꿈
      CAM.stream = s; CAM.key = want;
      const cur = container.querySelector(':scope > .wc-cam video');
      if (cur) { cur.srcObject = s; cur.play().catch(() => {}); }
    }).catch(e => {
      if (window.WC_report) window.WC_report({ type: 'camErr', msg: String(e && e.name === 'NotAllowedError' ? '예배당 화면 창에서 카메라 사용이 막혀 있습니다 — 그 창 주소 왼쪽(또는 맥 시스템 설정 → 개인정보 보호 → 카메라)에서 허용해 주세요' : (e && e.message) || e).slice(0, 300) });
    }).finally(() => { if (CAM.pk === want) { CAM.p = null; CAM.pk = ''; } });
  }

  // 예배당 화면: 슬라이드 배경을 슬라이드 층에서 떼어 냄 (소리 내는 영상·그림만 있는 슬라이드를 TV에서 끈 때는 그대로)
  //   떼어 내는 것: 글자 뒤 배경, 영상 배경, 지금 깔린 것과 같은 배경. 그림만 있는 슬라이드(악보·PPT 그림·사진)는 장마다 그림이 달라 그대로 둠
  function liftBg(snap, container) {
    const s = snap.slide, L = snap.live || {}, url = mediaUrl(s?.bg);
    const picOnly = s && !String(s.text || '').trim() && !(s.elements || []).some(e => e.type !== 'image');
    if (!url || L.black || L.logo || L.clear || timerOver(snap) || s.html || s.htmlFile || s.sound || (L.tvNoImg && picOnly)) return { snap, key: '' };
    // ⤡ 줄인 배경은 슬라이드 안에서 상자대로 그림 (화면 가득 깔면 크기가 무시됨). 둘레 배경이 있으면 그것을 아래 층에 깔아
    //    장을 넘겨도 영상이 처음부터 다시 시작하지 않게
    if (boxedBg(s)) { const a = aroundOf(snap, false); return a ? { snap: { ...snap, slide: { ...s, _bg: a } }, key: a + '|1', url: a, cover: true } : { snap, key: '' }; }
    const cover = s.fit !== 'contain', key = url + '|' + (cover ? 1 : 0);
    const cur = container?.querySelector(':scope > .wc-sbg')?._key;
    if (picOnly && !isVideo(url) && cur !== key) return { snap, key: '' };
    return { snap: { ...snap, slide: { ...s, bg: undefined, _bg: url } }, key, url, cover };
  }

  // 페이드 전환 렌더
  function render(container, snap, mode, opts = {}) {
    // 📺 방송도 예배당처럼: OBS(방송 자막) 화면도 예배당 화면과 똑같이 그림 (자막 바 대신 화면 가득)
    if (mode === 'overlay' && obsAsMain(snap)) { mode = 'main'; opts = { ...opts, obs: true, audio: false }; }
    // 🎤 프롬프터도 예배당처럼: 예배당 화면과 똑같이 그림. 무대 메시지는 계속 보이고 영상 소리는 안 냄
    let mirror = false;
    if (mode === 'stage') {
      snap = stageView(snap);
      mirror = !!snap.stageMain;
      if (container._mirror !== undefined && container._mirror !== mirror) { container.replaceChildren(); container._wcHTML = null; delete container.dataset.ar; }   // 바꿀 때 앞 모습의 층을 모두 치움
      container._mirror = mirror;
      if (mirror) { mode = 'main'; snap = { ...snap, _mirror: true }; }
    }
    const xm = opts.obs ? 'overlay' : mode;   // 이름 자막·타이머·유튜브 영상은 방송 설정 그대로
    snap = withThemeBg(snap);
    ensureMyFonts(snap);
    const fade = opts.fade !== false;
    container.classList.toggle('wc-still', !!opts.still);
    if (!opts.still) slidePics(snap.next).forEach(warm);   // 다음 장 그림을 미리 받아 둠
    const L0 = snap.live || {};
    // 예배당 화면 비율: 4:3 프로젝터면 화면 틀을 4:3 으로 (방송·프롬프터는 늘 16:9)
    if (mode === 'main' && snap.style) container.dataset.ar = !opts.obs && snap.style.main?.aspect === '4:3' ? '43' : '';
    if (mode === 'main' || mode === 'overlay') {
      // 미디어 배경: 예배당 화면에는 늘, 방송에는 '방송에도'를 켰을 때만 (검은 화면·방송 자막 끄기면 안 나감)
      const url = mediaUrl(L0.mediaBg);
      const on = url && !L0.black && (mode === 'main' || (L0.mediaObs && !L0.overlayOff));
      const key = on ? url + '|' + fitOf(url, L0.mediaFit) : '';
      const cur = container.querySelector(':scope > .wc-mlayer');
      if (cur && key && cur._url === url && cur._key !== key) {        // 같은 파일에서 맞춤만 바뀜 → 영상을 다시 불러오지 않음
        cur.firstElementChild.style.cssText += ';' + fitStyle(fitOf(url, L0.mediaFit)); cur._key = key;
      } else {
        persist(container, 'wc-mlayer', key, () => mediaHTML(url, L0.mediaFit, opts.still), false, fade);
        const n = container.querySelector(':scope > .wc-mlayer'); if (n) n._url = url;
      }
    }
    if (mode === 'main' || mode === 'overlay') {
      // 화면 위 그림: 슬라이드·배경 위에 그림만 크게 (예배당 화면에는 늘, 방송에는 '방송에도'를 켰을 때만)
      const top = mediaUrl(L0.mediaTop);
      const on = top && !L0.black && (mode === 'main' ? !L0.tvNoImg : (L0.mediaObs && !L0.overlayOff));
      persist(container, 'wc-mtop', on ? top : '', () => isVideo(top)
        ? `<div class="wc-mtop-in"><video disablepictureinpicture src="${esc(top)}" autoplay muted loop playsinline></video></div>`
        : `<div class="wc-mtop-in"><div style="background-image:url('${esc(top)}')"></div></div>`, true, fade);
    }
    {
      // 유튜브 영상: 예배당 화면·방송·프롬프터 맨 위에 (운영 화면 미리보기는 그림만)
      // 틀지 못한 영상(y.error)은 예배당·방송·프롬프터에서 내림 (운영 화면 미리보기에는 ⚠ 로 남김)
      const real = !!window.WC_YT_PLAYER && !opts.still, y = L0.yt, on = ytShown(L0, xm) && !(real && y.error);
      const key = on ? (real ? 'p:' + y.id : 't:' + y.id + ':' + (y.playing ? 1 : 0) + (y.error ? 'e' : '')) : '';
      const st = mode === 'stage' ? ' st' : '';
      persist(container, 'wc-yt', key, () => real
        ? (y.file ? `<div class="wc-yt-in${st}"><video disablepictureinpicture class="wc-yt-p wc-yt-v" src="${esc(y.file)}" playsinline preload="auto" muted></video></div>`
          : `<div class="wc-yt-in${st}"><div class="wc-yt-p"></div></div>`)
        : y.file ? `<div class="wc-yt-in${st}"><video disablepictureinpicture class="wc-yt-p wc-yt-v" src="${esc(y.file)}#t=${Math.max(0.5, Math.floor(y.pos || 0))}" muted preload="metadata"></video><div class="wc-yt-thumb" style="background:none"><span class="mine">${esc(ytLabel(y, snap))}</span></div></div>`
        : `<div class="wc-yt-in${st}"><div class="wc-yt-thumb" style="background-image:url('https://i.ytimg.com/vi/${esc(y.id)}/hqdefault.jpg')"><span>${esc(ytLabel(y, snap))}</span></div></div>`, true, fade);
      if (on && real) ytSync(container, snap, mirror ? 'stage' : xm);   // 프롬프터에서는 소리 없이
      // 크기·자리: 예배당 화면만 구석에 작게 (방송·프롬프터는 화면 가득 그대로). 겉 크기만 바꿔서 영상은 처음부터 다시 시작하지 않음
      const yin = container.querySelector(':scope > .wc-yt .wc-yt-in');
      if (yin) yin.style.cssText = (on && mode === 'main' ? ytPlaceCss(y) : '') + (on && y.hide ? (real ? ';opacity:0' : ';opacity:.3') : '');   // 🔈 소리만: 예배당·방송에서는 안 보임 (운영 화면 미리보기는 흐리게)
    }
    if (mode === 'main') {
      // 슬라이드에 넣은 배경(사진·영상): 같은 배경이면 슬라이드를 넘겨도 처음부터 다시 시작하지 않고 계속 이어짐
      // 📹 OBS 화면 배경 + '방송 자막처럼 아래 바'에서 글자 슬라이드면: 슬라이드 배경·움직이는 배경을 깔지 않음 (OBS 화면을 가리지 않게)
      const s0 = snap.slide, camBar = camBg(L0) && L0.cam.bar && s0 && !isVisual(s0) && !s0.html && !isHtmlFile(s0);
      const lb = camBar ? { snap, key: '' } : liftBg(snap, container); snap = lb.snap;
      persist(container, 'wc-sbg', lb.key + (opts.still ? '|still' : ''), () => bgHTML(lb.url, lb.cover, false, opts.still), false, fade);
      // 미디어 배경보다 위, 슬라이드 글자보다 아래에 (예전처럼 슬라이드 배경이 미디어 배경을 가림)
      const sb = container.querySelector(':scope > .wc-sbg'), firstLayer = container.querySelector(':scope > .wc-layer');
      if (sb && firstLayer && sb.nextElementSibling !== firstLayer) container.insertBefore(sb, firstLayer);
      else if (sb && !firstLayer) container.insertBefore(sb, container.querySelector(':scope > .wc-mtop, :scope > .wc-yt, :scope > .wc-mark'));
      const mk = camBar ? '' : motionKey(snap, mainStyle(snap));
      persist(container, 'wc-mbase', mk, () => motionHTML(mk, opts.still), false, fade);
      camLayer(container, L0, opts, fade);
    } else ['wc-sbg', 'wc-mbase', 'wc-cam'].forEach(c => persist(container, c, '', null, false, false));   // 방송도 예배당처럼을 끄면 그 층들을 치움
    if (mode === 'main' || mode === 'overlay') {
      const lg = logoObj(snap.logo), L = snap.live || {};
      const show = lg.url && lg.mark && !L.black && (mode === 'main' || lg.markOverlay);
      const html = show ? logoImg(lg.url, lg.markPos || 'tr', lg.markSize || 10, lg.markOpacity ?? 0.85) : '';
      persist(container, 'wc-mark', html, () => html, true, false);
    }
    if (!opts.still) { extras(container, snap, xm); container._wcIp = { snap, mode: xm }; interpLayer(container); }
    if (mode === 'stage' && !opts.still) soLayer(container, snap);
    fillStills(container);
    const html = toVp(RENDER[mode](snap, opts));
    if (container._wcHTML === html) return;
    // 같은 HTML 파일에서 장만 바뀌면 다시 불러오지 않고 '이 장 보여 줘' 신호만 보냄
    const fm = html.match(/iframe class="wc-hfile" src="([^"#]+)#wc=(\d+)"/);
    const frameKey = fm ? html.replace(/#wc=\d+"/, '"') : null;
    if (frameKey && container._wcFrameKey === frameKey) {
      const f = container.querySelector(':scope > .wc-layer:last-of-type iframe.wc-hfile');
      if (f) { container._wcHTML = html; f._wcPage = +fm[2]; postPage(f); return; }
    }
    container._wcFrameKey = frameKey;
    container._wcHTML = html;
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    const layer = tmp.firstElementChild;
    const olds = [...container.querySelectorAll(':scope > .wc-layer')];
    const mark = container.querySelector(':scope > .wc-mark');
    container.insertBefore(layer, mark || null);
    fillStills(layer);
    if (mode === 'stage') fitStage(layer);
    const frames = [...layer.querySelectorAll('iframe.wc-hfile')];
    frames.forEach(f => { f._wcPage = fm ? +fm[2] : 0; f.addEventListener('load', () => postPage(f)); });
    if (frames.length) {
      fitHtml(container);
      if (!container._wcRO && window.ResizeObserver) (container._wcRO = new ResizeObserver(() => fitHtml(container))).observe(container);
    }
    // 그림 장 → 그림 장(PPT 넘기기): 옛 장을 숨기고 서서히 띄우면 그 사이 바탕이 비쳐 깜빡임 → 새 그림이 준비되면 바로 바꿈
    const last = olds[olds.length - 1];
    const cut = !!(layer.dataset.vis && last && last.dataset.vis);
    const pics = picsIn(layer).map(warm).filter(Boolean);
    const swap = () => {
      if (!layer.isConnected) return;   // 기다리는 사이 다음 장으로 넘어감
      layer.style.visibility = '';
      if (fade && !cut) {
        // 잔상 없게: 옛 화면의 글자·그림은 바로 숨기고(바탕색만 남김) 새 화면이 그 위에 나타남 → 두 화면이 겹쳐 보이지 않음
        olds.forEach(o => {
          o.querySelectorAll(':scope > :not(.wc-ov), .wc-ov-text, .wc-ov-title').forEach(ch => (ch.style.visibility = 'hidden'));
          o.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
        });
        fadeIn(layer);
        if (layer.dataset.tr || mode === 'overlay') olds.forEach(o => (o.style.opacity = 0));  // 투명 층은 서로 겹쳐 보이지 않게 같이 바꿈
        setTimeout(() => olds.forEach(o => o.remove()), 320);
      } else olds.forEach(o => o.remove());
    };
    if (fade && !cut) layer.style.opacity = 0;
    // HTML 파일은 다 그려진 뒤 바꿈 (깜빡임 방지, 최대 1.5초)
    if (frames.length && fade) {
      let done = false;
      const go = () => { if (!done) { done = true; setTimeout(swap, 80); } };
      frames[0].addEventListener('load', go, { once: true });
      setTimeout(go, 1500);
    } else if (pics.length && olds.length) {
      // 그림이 다 준비된 뒤 바꿈 (그동안 옛 장이 그대로 보임, 최대 1초)
      layer.style.visibility = 'hidden';
      let done = false;
      const go = () => { if (!done) { done = true; swap(); } };
      Promise.all(pics).then(go);
      setTimeout(go, 1000);
    } else swap();
  }

  // 프롬프터 글자는 크게(12cqh, 처음의 150%) — 가사가 길어 화면을 넘치면 그 슬라이드만 맞을 때까지 줄임 (최소 35%)
  function fitStage(layer) {
    const el = layer.querySelector('.wc-st-cur');
    if (!el || !el.clientHeight) return;
    el.style.fontSize = '';
    let px = parseFloat(getComputedStyle(el).fontSize) || 0;
    const min = px * 0.35;
    for (let n = 0; n < 40 && px > min && el.scrollHeight > el.clientHeight + 1; n++) { px *= 0.92; el.style.fontSize = px + 'px'; }
    // 창 크기가 바뀌면(전체화면 등) 다시 맞춤 — 한 번만 등록
    if (!fitStage._rs) { fitStage._rs = true; let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => document.querySelectorAll('.wc-stage').forEach(s => fitStage(s.closest('.wc-layer') || s)), 150); }); }
  }

  // 썸네일용: 특정 슬라이드를 즉시 렌더 (움직임 멈춤)
  function thumb(container, slide, style, item, still = true) {
    render(container, { slide, style, live: {}, item }, 'main', { fade: false, still });   // 썸네일에는 미디어 배경 없음
  }

  // ── 곡 구성(Arrangement): 슬라이드에 '1절·후렴·브리지' 이름을 붙이고, 부를 순서를 정함 ──
  // 이름 붙은 슬라이드부터 다음 이름 전까지가 한 묶음. 순서(arr)가 없으면 원래 순서 그대로
  // 숨긴 슬라이드(hidden)는 건너뜀 — lib/store.js 의 seq 와 같아야 함
  function seq(it) {
    const sl = it?.slides || [], arr = (it?.arr || []).filter(Boolean);
    const shown = x => x.filter(s => !s?.hidden);
    if (it?.type === 'audio' || it?.type === 'video') return shown(sl).slice(0, 1);   // 🎵 반주·🎬 영상 자료는 칸 하나 (빈 슬라이드를 넣어 칸이 둘로 늘던 것: 사용자 의견)
    if (!arr.length || !sl.some(s => s.label)) return shown(sl);
    const groups = new Map(); let cur = null;   // Map: 이름이 '__proto__' 같아도 안전
    for (const s of sl) { if (s.label) { cur = String(s.label); if (!groups.has(cur)) groups.set(cur, []); } if (cur) groups.get(cur).push(s); }
    const out = arr.flatMap(l => groups.get(String(l)) || []);
    return shown(out.length ? out : sl);
  }

  // ── 타이머·무대 메시지·이름 자막: 슬라이드와 따로 위에 얹는 층 (1초마다 숫자만 바뀜) ──
  function timeLeft(snap) {
    const t = snap.live?.timer; if (!t || !t.end) return null;
    if (t.paused != null) return Math.round(t.paused / 1000);   // ⏸ 멈춤: 남은 시간 그대로
    if (snap.now && !snap._recv) snap._recv = Date.now();
    const now = snap.now ? snap.now + (Date.now() - snap._recv) : Date.now();
    return Math.round((t.end - now) / 1000);
  }
  function fmt(sec) {
    const neg = sec < 0, a = Math.abs(sec), h = Math.floor(a / 3600), m = Math.floor(a / 60) % 60, s = a % 60;
    return (neg ? '+' : '') + (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }
  const timerUp = snap => { const t = snap.live?.timer; return !!(t && t.end && timeLeft(snap) > 0); };
  const timerOver = snap => snap.live?.timer?.tv === 'over' && !snap.live.timer.hidden && timerUp(snap);   // '배경 위에 타이머만': 슬라이드 글자 대신 타이머 (숨기면 슬라이드로)
  function extrasHTML(snap, mode) {
    const L = snap.live || {}, t = L.timer, p = snap.prop, parts = [];
    // 예배당 화면의 타이머는 0이 되면 사라짐 (프롬프터에는 넘긴 시간 +0:05 처럼 계속 보여 설교 시간 관리)
    // '몇 시까지' 타이머는 정시가 되면 프롬프터에서도 사라짐. '몇 분' 타이머는 프롬프터에 넘긴 시간을 계속 보임
    const shown = ['corner', 'big', 'over'].includes(t?.tv) && !t.hidden && timerUp(snap);   // 숨기면 예배당·유튜브에서 빠짐 (프롬프터에는 보임)
    const timerOn = t && t.end && ((mode === 'stage' && (!t.clock || timeLeft(snap) > 0)) || (mode === 'main' && shown && !L.black)
      || (mode === 'overlay' && shown && t.obs && !L.overlayOff && !L.black));   // 유튜브에도: 예배당 화면과 같은 모양
    if (timerOn) {
      const kind = mode === 'stage' ? 'stage' : t.tv;
      // 프롬프터에는 멈춤·숨김 상태도 표시
      const st = mode === 'stage' ? [t.paused != null && T('⏸ 멈춤'), t.hidden && T('숨김')].filter(Boolean).join(' · ') : '';
      const lab = [t.label, st && `(${st})`].filter(Boolean).join(' ');
      parts.push(`<div class="wc-tm wc-tm-${kind}${t.paused != null ? ' paused' : ''}">${lab ? `<div class="wc-tm-l">${esc(lab)}</div>` : ''}<div class="wc-tm-v"></div></div>`);
    }
    if (p && p.text && !L.black && ((mode === 'main' && p.where !== 'obs') || (mode === 'overlay' && p.where !== 'tv' && !L.overlayOff))) {
      const pb = BARS.includes(p.bar) && p.bar !== 'box' ? p.bar : '', po = snap.style?.overlay || {};   // 🏷 이름 자막 모양 — 색은 🎨 방송 자막 색을 따름
      const pv = pb ? ` style="--bx:${hexA(/^#[0-9a-f]{6}$/i.test(po.box || '') ? po.box : '#0b1d3a', 0.92)};--bxs:${/^#[0-9a-f]{6}$/i.test(po.box || '') ? po.box : '#0b1d3a'};--ac:${/^#[0-9a-f]{6}$/i.test(po.accent || '') ? po.accent : '#ffd76a'}"` : '';
      parts.push(`<div class="wc-prop wc-prop-${p.pos === 'top' ? 'top' : 'bottom'}${pb ? ' wc-bar wc-bar-' + pb : ''}"${pv}><div class="wc-prop-t">${esc(p.text)}</div>${p.sub ? `<div class="wc-prop-s">${esc(p.sub)}</div>` : ''}</div>`);
    }
    if ((mode === 'stage' || snap._mirror) && L.msg) parts.push(`<div class="wc-msg">${esc(L.msg)}</div>`);
    return parts.join('');
  }
  // 🌏 통역 자막: 예배당 화면과 방송 (검은 화면·방송 자막 끄기면 안 나감)
  //   글자가 자주 바뀌므로 따로 된 칸 하나를 두고 글자만 고침 — 이름 자막·타이머가 깜박이지 않게
  function interpLayer(container) {
    const { snap, mode } = container._wcIp || {};
    if (!snap) return;
    const ip = snap.interp, L = snap.live || {};
    let el = container.querySelector(':scope > .wc-interp');
    if (!(ip?.on && ip.text && !L.black && (mode === 'main' || (mode === 'overlay' && !L.overlayOff)))) { el?.remove(); return; }
    if (!el) { el = document.createElement('div'); el.dir = 'auto'; el.appendChild(document.createElement('span')); container.appendChild(el); }
    el.className = 'wc-interp wc-interp-' + (ip.pos === 'top' ? 'top' : 'bottom');
    el.style.setProperty('--ips', (+ip.size || 100) / 100);
    if (el.firstChild.textContent !== ip.text) el.firstChild.textContent = ip.text;
  }
  // 통역 글자만 새로 왔을 때 (화면은 다시 그리지 않음)
  function interpret(container, ip) {
    if (!container?._wcIp) return;
    container._wcIp.snap.interp = ip; interpLayer(container);
  }
  function extras(container, snap, mode) {
    const html = toVp(extrasHTML(snap, mode));
    persist(container, 'wc-extra', html, () => html, true, false);
    const el = container.querySelector(':scope > .wc-extra .wc-tm-v');
    if (el) {
      const left = timeLeft(snap);
      el.textContent = left == null ? '' : fmt(left);
      el.parentElement.classList.toggle('over', left != null && left < 0);
    }
  }
  // 1초마다 부름: 타이머 숫자만 바꿈 (슬라이드는 다시 그리지 않음)
  // ── 유튜브 영상 ──────────────────────────────
  function ytShown(L, mode) {
    const y = L.yt;
    if (!y || y.ended || !(/^[\w-]{11}$/.test(y.id || '') || (y.file && mediaUrl(y.file) && isVideo(y.file)))) return false;
    // 🔈 소리만: 소리가 나오는 창에만 (보이지 않게) 띄움 · 프롬프터에는 안 띄움
    if (y.hide) {
      if (mode === 'main') return (y.sound === 'tv' || y.sound === 'both') && !L.black;
      if (mode === 'overlay') return (y.sound === 'obs' || y.sound === 'both') && !L.overlayOff;
      return false;
    }
    if (mode === 'main') return !!y.tv && !L.black;
    if (mode === 'overlay') return !!y.obs && !L.overlayOff;
    if (mode === 'stage') return !!y.stage;
    return false;
  }
  // 운영 화면 미리보기 그림 위 글자: ▶ YouTube 0:32 / 22:24 (1초마다 tick 에서 바꿈) · 못 틀면 ⚠
  function ytLabel(y, snap) {
    const name = y.file ? '내 영상' : 'YouTube';
    if (y.error) return '⚠ ' + name + ' — 틀 수 없음';
    const t = Math.round(Math.min(ytTarget(snap), y.dur || Infinity));
    return (y.ended ? '■' : y.playing ? '▶' : '⏸') + ' ' + name + ' ' + fmt(t) + (y.dur ? ' / ' + fmt(y.dur) : '');
  }
  // 예배당 화면이 영상을 못 틀었음을 운영 화면에 알림 (code: 유튜브 오류 번호 · stuck · file)
  const ytFail = (el, code) => { if (el._failSent) return; el._failSent = true; window.WC_report?.({ type: 'ytError', id: el._snap.live.yt?.id, code: String(code) }); };
  let ytApi = null;
  function ytLoad() {
    if (window.YT?.Player) return Promise.resolve();
    if (!ytApi) ytApi = new Promise(res => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { try { prev?.(); } catch {} res(); };
      const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
    });
    return ytApi;
  }
  // 서버가 정한 재생 위치 (화면마다 같은 자리)
  function ytTarget(snap) {
    const y = snap.live.yt;
    return Math.max(0, y.pos + (y.playing ? (Date.now() + (snap._off || 0) - y.at) / 1000 : 0));
  }
  function ytSync(container, snap, mode) {
    const el = container.querySelector(':scope > .wc-yt');
    if (!el) return;
    el._snap = snap; el._mode = mode;
    if (el._ready) return ytApply(el);
    if (el._loading) return;
    el._loading = true;
    if (snap.live.yt.file) return fileSync(el);
    ytLoad().then(() => {
      if (!el.isConnected) return;
      const y = el._snap.live.yt;
      el._player = new YT.Player(el.querySelector('.wc-yt-p'), {
        videoId: y.id, width: '100%', height: '100%',
        playerVars: { autoplay: y.playing ? 1 : 0, mute: 1, start: Math.floor(ytTarget(el._snap)), controls: 0, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, fs: 0, disablekb: 1, cc_load_policy: 0 },   // cc_load_policy 0: 유튜브 자막(CC) 기본은 끔
        events: {
          onReady: () => {
            el._ready = true;
            const d = el._player.getDuration?.() || 0;
            if (d > 0) window.WC_report?.({ type: 'ytInfo', id: y.id, dur: d });
            ytApply(el);
            ytNoCC(el._player);
          },
          // 유튜브 자막(CC)·자동 생성 자막이 예배당 화면에 나오지 않게: 자막 기능이 불려 오면 바로 내림
          // (유튜브는 보는 사람 설정이나 영상 설정으로 자막을 켜서 열기도 함 → cc_load_policy 만으로는 안 꺼짐)
          onApiChange: () => ytNoCC(el._player),
          onStateChange: e => { if (e.data === 1) ytNoCC(el._player); if (e.data === 0) window.WC_report?.({ type: 'ytEnded', id: el._snap.live.yt?.id }); },
          onError: e => ytFail(el, e.data),   // 2 주소 · 5 재생기 · 100 없음·비공개 · 101·150 퍼가기 막힘
        },
      });
    }).catch(() => {});
  }
  function ytNoCC(p) {
    for (const m of ['captions', 'cc']) { try { p?.unloadModule?.(m); } catch {} }
    try { p?.setOption?.('captions', 'track', {}); } catch {}
  }
  // 내 영상(파일): <video> 를 유튜브 플레이어와 같은 모양으로 감싸 같은 맞추기(ytApply)를 씀
  function fileSync(el) {
    const v = el.querySelector('video.wc-yt-v');
    if (!v) return;
    let st = -1;   // -1 준비 전, 0 끝, 1 재생, 2 멈춤, 3 불러오는 중
    v.addEventListener('playing', () => (st = 1));
    v.addEventListener('pause', () => { if (st !== 0) st = 2; });
    v.addEventListener('waiting', () => (st = 3));
    v.addEventListener('ended', () => { st = 0; window.WC_report?.({ type: 'ytEnded', id: el._snap.live.yt?.id }); });
    v.addEventListener('error', () => ytFail(el, 'file'));
    el._player = {
      getPlayerState: () => st,
      getCurrentTime: () => v.currentTime,
      getDuration: () => (Number.isFinite(v.duration) ? v.duration : 0),
      seekTo: t => { try { v.currentTime = t; } catch {} },
      playVideo: () => { const p = v.play(); if (p) p.catch(e => { if (e.name === 'NotAllowedError' && !v.muted) { el._blocked = true; v.muted = true; v.play().catch(() => {}); window.WC_report?.({ type: 'audioBlocked' }); } }); },
      pauseVideo: () => v.pause(),
      isMuted: () => v.muted, mute: () => { v.muted = true; }, unMute: () => { v.muted = false; }, setVolume: n => { v.volume = Math.max(0, Math.min(1, n / 100)); },
    };
    const ready = () => {
      if (el._ready) return;
      el._ready = true; st = 2;
      const y = el._snap.live.yt, d = el._player.getDuration();
      if (d > 0) window.WC_report?.({ type: 'ytInfo', id: y.id, dur: d });
      ytApply(el);
    };
    if (v.readyState >= 1) ready(); else v.addEventListener('loadedmetadata', ready, { once: true });
  }
  function ytApply(el) {
    const p = el._player, snap = el._snap, y = snap?.live?.yt;
    if (!y || !p?.getPlayerState) return;
    const want = ytTarget(snap), cur = p.getCurrentTime?.() || 0, st = p.getPlayerState();
    const m = el._mode, sound = m === 'main' ? (y.sound === 'tv' || y.sound === 'both') : m === 'overlay' ? (y.sound === 'obs' || y.sound === 'both')
      : m === 'stage' ? (!!y.stage && !y.tv && !y.obs && y.sound !== 'none') : false;   // 🎤 프롬프터에만 띄운 영상은 프롬프터에서 소리
    if (sound && !el._blocked) { if (p.isMuted()) { p.unMute(); p.setVolume(100); } } else if (!p.isMuted()) p.mute();
    if (y.playing) {
      if (y.dur > 0 && Math.abs(cur - want) > 2) p.seekTo(want, true);   // 생방송(길이 없음)은 건드리지 않음
      if (st !== 1 && st !== 3) p.playVideo();
      // 오류 없이 시작조차 안 되는 영상 (끝난 생방송 등): 15초 동안 처음 그대로면 못 튼 것으로
      if (st === -1 && cur === 0) { el._stuck ||= Date.now(); if (Date.now() - el._stuck > 15000) ytFail(el, 'stuck'); } else el._stuck = 0;
      // 브라우저가 소리 재생을 막으면 소리 없이라도 재생하고 운영 화면에 알림
      // 불러오는 중(3)은 기다림 — 느린 컴퓨터에서 새 영상이 3초 안에 시작하지 않는다고 소리를 막은 것으로 잘못 알고
      // 소리를 꺼 버리던 것 고침 (사용자 의견: 영상 두 개에서 한쪽을 멈추고 다른 쪽을 틀면 안 나옴)
      if (sound && !el._checked) {
        el._checked = true;
        const t0 = Date.now();
        const look = () => {
          if (!el.isConnected || el._blocked) return;
          const s = p.getPlayerState(), y2 = el._snap?.live?.yt;
          if (s === 1 || !y2?.playing) return;   // 잘 나옴 · 그새 멈춤
          const waited = Date.now() - t0;
          if ((s === 3 || s === -1) && waited < 12000) return setTimeout(look, 1000);   // 아직 불러오는 중
          el._blocked = true; p.mute(); p.playVideo(); window.WC_report?.({ type: 'audioBlocked' });
        };
        setTimeout(look, 3000);
      }
    } else {
      if (st === 1 || st === 3) p.pauseVideo();
      // 멈출 때 늦게 실행된 재생 요청 때문에 0.5초쯤 더 가 있을 수 있음 → 멈춰 있을 땐 조금만 어긋나도 제자리로
      if (Math.abs(cur - want) > 0.3) p.seekTo(want, true);
    }
  }

  // ── 🎤 프롬프터에만 보낸 영상·그림: 위 줄(곡명·시계) 아래를 덮음. 예배당 영상 재생기와 따로 ──
  // 프롬프터에만 띄울 것이 있으면: 예배당 따라 하기와 예배당 영상은 잠시 내려놓음
  const stageView = snap => snap?.stageOnly ? { ...snap, stageMain: false, live: { ...snap.live, yt: null } } : snap;
  function soLayer(container, snap) {
    const o = snap.stageOnly, src = o && mediaUrl(o.src);
    persist(container, 'wc-so', src ? src : '', () => o.kind === 'video'
      ? `<div class="wc-so-in"><video disablepictureinpicture src="${esc(src)}" muted playsinline preload="auto"></video></div>`
      : `<div class="wc-so-in"><div style="background-image:url('${esc(src)}')"></div></div>`, true, false);
    const v = src && o.kind === 'video' && container.querySelector(':scope > .wc-so video');
    if (!v) return;
    v._so = o; v._off = snap._off || 0;
    if (!v._wired) {
      v._wired = true;
      const say = m => window.WC_report?.({ ...m, src: v._so.src });
      v.addEventListener('loadedmetadata', () => { if (Number.isFinite(v.duration) && v.duration > 0) say({ type: 'soInfo', dur: v.duration }); soApply(v); });
      v.addEventListener('ended', () => say({ type: 'soEnded' }));
      v.addEventListener('error', () => say({ type: 'soError' }));
    }
    if (v.readyState >= 1) soApply(v);
  }
  function soApply(v) {
    const o = v._so, D = v.duration || o.dur || 0;
    let want = o.pos + (o.playing ? (Date.now() + v._off - o.at) / 1000 : 0);
    want = Math.max(0, D ? Math.min(want, D) : want);
    if (!v._blocked) v.muted = !o.sound;   // 소리는 기본으로 끔
    if (!o.sound) { v._blocked = false; v.muted = true; }
    if (o.playing) {
      if (Math.abs(v.currentTime - want) > 2) v.currentTime = want;
      if (v.paused && !v.ended) v.play().catch(e => { if (e.name === 'NotAllowedError' && !v.muted) { v._blocked = true; v.muted = true; v.play().catch(() => {}); window.WC_report?.({ type: 'soBlocked' }); } });
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) > 0.3) v.currentTime = want;
    }
  }

  function tick(container, snap, mode) {
    if (!snap || !container) return;   // 화면 칸이 아직(또는 더 이상) 없으면 건너뜀 (운영 화면이 열리거나 닫히는 순간)
    if (mode === 'stage') { snap = stageView(snap); soLayer(container, snap); }
    const ytEl = container.querySelector(':scope > .wc-yt');
    if (ytEl?._ready && snap.live?.yt) { ytEl._snap = snap; ytApply(ytEl); }
    const ytTag = !ytEl?._ready && snap.live?.yt && ytEl?.querySelector('.wc-yt-thumb > span');   // 미리보기 그림의 재생 시간
    if (ytTag) { const s = ytLabel(snap.live.yt, snap); if (ytTag.textContent !== s) ytTag.textContent = s; }
    if (snap.live?.timer?.tv === 'over' && mode !== 'stage') render(container, snap, mode, { fade: true });   // 0이 되는 순간 슬라이드로 돌아옴
    if (mode === 'stage' && snap.stageMain) return extras(container, { ...snap, _mirror: true }, 'main');
    extras(container, snap, mode);
  }

  // 브라우저가 소리를 막았던 프롬프터 창: 한 번 누르면(F 키) 바로 소리가 다시 남 (다시 보내지 않아도 됨)
  function soUnblock() {
    if (location.pathname !== '/stage') return;
    document.querySelectorAll('.wc-so video').forEach(v => { if (v._blocked) { v._blocked = false; soApply(v); } });
    document.querySelectorAll('.wc-yt').forEach(el => { if (el._blocked) { el._blocked = false; ytApply(el); } });
  }
  addEventListener('pointerdown', soUnblock); addEventListener('keydown', soUnblock);

  window.WC = { BARS, tboxOf, boxOf, render, thumb, vposter, esc, bcMode, obsAsMain, FONTS, reloadMyFonts: () => myFontsLink(true), MOTIONS, THEMES, POS, FITS, seq, tick, interpret, fmt, ytShown, setThemes, themeOf };
})();
