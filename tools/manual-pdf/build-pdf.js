// 사용설명서.md + 화면 캡처 → PDF
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const { launch } = require('./cdp');
const [W, MD, OUT] = process.argv.slice(2);

let md = fs.readFileSync(MD, 'utf8').replace('자막 프로그램\n> 만든', '자막 프로그램  \n> 만든');
// 운영 화면 글자 그림(ASCII)은 실제 화면 캡처로 대신
md = md.replace(/### 운영 화면\n\n```[\s\S]*?```\n/, '### 운영 화면\n\n@@01-control|운영 화면 — 왼쪽 예배 순서, 가운데 슬라이드, 오른쪽 미리보기와 송출 버튼@@\n');

const fig = (f, cap, w = 100) => `\n<figure style="width:${w}%"><img src="shots/${f}.jpg"><figcaption>${cap}</figcaption></figure>\n`;
md = md.replace(/@@([\w-]+)\|([^@]+)@@/g, (_, f, c) => fig(f, c));

// [기준 줄, 앞/뒤, 그림들]
const INS = [
  ['## 3. 화면 둘러보기', 'before', [['05-dup', '운영 화면이 이미 열려 있을 때 나오는 안내', 38]]],
  ['## 4. 처음 한 번 해 둘 설정', 'before', [['02-output', '예배당 화면 (TV·프로젝터) — 모양 "찬양 · 은하수"'], ['03-overlay', '방송 자막 (OBS) — 카메라 영상 위에 자막 바만 얹힘. 회색 부분이 실제로는 카메라 영상입니다'], ['04-stage', '프롬프터 — 지금·다음 가사, 시계, 무대 메시지(노란 띠), 타이머']]],
  ['### ② 자막 모양 정하기 — 🎨 자막 스타일', 'before', [['06-bible', '⚙︎ 설정 → 성경']]],
  ['**글꼴** — 12가지 중에서 고릅니다.', 'before', [['07-style', '🎨 자막 스타일 — 왼쪽 예배당 화면, 오른쪽 방송 자막']]],
  ['- 동영상 파일 없이 화면에서 바로 그리므로', 'before', [['08-motions', '움직이는 배경 7가지 (실제로는 천천히 움직입니다)']]],
  ['### ④ 웹 편집기 PIN 확인', 'before', [['09-logo', '⚙︎ 설정 → 로고 — 왼쪽 로고 화면(L 키), 오른쪽 구석 워터마크']]],
  ['**전체 글로 고치기**', 'before', [['10-song', '찬양 편집 — 가사 찾기, 곡 구성(1절 후렴 2절 후렴…), 슬라이드마다 이름', 58]]],
  ['### 성경 — ＋ 성경', 'after', [['11-bible', '＋ 성경 — 구절을 넣고 Enter', 80]]],
  ['### 광고 — ＋ 광고', 'before', [['12-phrases', '＋ 문구·성찬 — 카드를 누르면 예배 순서에 바로 들어감']]],
  ['### 모양(테마) — 자료마다 다른 분위기', 'before', [['14-html', '＋ HTML — 파일 가져오기 또는 직접 만들기', 75]]],
  ['### PPT — ＋ PPT', 'before', [['15-themes', '모양(테마) 모아 보기']]],
  ['### 배경 사진·영상 — 🖼 미디어', 'before', [['13-score', '＋ PDF·악보', 80]]],
  ['**순서 템플릿** — 고르면 순서 제목 화면들이 미리 들어갑니다.', 'before', [['16-newservice', '새 예배 순서 — 템플릿 고르기', 70]]],
  ['## 7. 주일 예배 진행하기', 'before', [['17-service', '"주일 예배" 템플릿으로 만든 순서에 찬양·말씀·광고를 넣은 모습', 30]]],
  ['### ③ 단축키 (운영 화면에서)', 'before', [['27-quickedit', '슬라이드 오른쪽 클릭 → 빠른 수정', 62], ['18-controls', '오른쪽 칸 — 예배당·방송 미리보기, 송출 조작, 도구, 다음 슬라이드', 33]]],
  ['### ⑤ 미디어 배경 — 영상·사진을 배경으로 계속', 'after', [['22-mediabin', '가운데 아래 미디어 배경 칸 — 지금 배경인 영상에 LIVE 표시']]],
  ['### ⑥ 도구 — 유튜브 영상 · 타이머 · 무대 메시지 · 이름 자막 · 자동 넘김', 'after', [['23-tools', '🧰 도구 카드 (제목을 누르면 펼쳐짐)', 48]]],
  ['## 8. 유튜브 생중계에 자막 얹기 (OBS)', 'before', [['24-timer', '타이머 "화면 가득 크게" — 예배 시작 전 카운트다운 (뒤는 미디어 배경 영상)'], ['25-prop', '이름 자막 — 설교자 이름과 말씀 제목 띠']]],
  ['### 8-2. 카메라 연결하기', 'before', [['28-part', '방송 바로 조절 — 그림을 "화면 일부"로 보내면 구석에 작게, 나머지는 카메라', 50]]],
  ['### 8-5. 그림을 보낼 때 오른쪽 아래에 사람 화면', 'before', [['19-obs', '🎥 OBS 자막 주소 — 주소 복사, 사람 화면 장면 설정']]],
  ['이제 그림·악보·PPT 그림·HTML을 띄우면', 'before', [['20-pip', '그림을 보낼 때 방송 미리보기 — 점선 자리에 OBS가 카메라를 띄움', 75]]],
  ['### 휴대폰·태블릿 리모컨', 'before', [['21-login', '웹 편집기 들어가기 (PIN 입력)', 45]]],
  ['### 휴대폰·태블릿 리모컨', 'after', [['26b-remote-set', '⚙︎ 설정 → 📱 휴대폰 리모컨', 80], ['26-remote', '휴대폰 리모컨 화면', 32]]],
];
for (const [key, where, figs] of INS) {
  const i = md.indexOf(key);
  if (i < 0) throw new Error('기준 줄 없음: ' + key);
  const block = figs.map(([f, c, w]) => fig(f, c, w)).join('') + '\n';
  md = where === 'before' ? md.slice(0, i) + block + md.slice(i) : md.slice(0, i + key.length) + '\n' + block + md.slice(i + key.length);
}

// 한글 바로 앞뒤의 **굵게** 가 풀리지 않는 문제: 코드(`…`) 밖에서만 직접 <strong> 으로
md = md.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((seg, i) => i % 2 ? seg : seg.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')).join('');
const body = marked.parse(md, { gfm: true });
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
@page { size: A4; margin: 18mm 16mm 20mm; }
body { font-family: 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif; font-size: 10.5pt; line-height: 1.7; color: #222; }
h1 { font-size: 26pt; color: #4b2a8a; font-weight: 600; margin: 0 0 10px; }
h2 { font-size: 18pt; color: #4b2a8a; font-weight: 500; margin: 28px 0 10px; break-after: avoid; }
h3 { font-size: 13pt; color: #5b3aa0; font-weight: 600; margin: 20px 0 8px; break-after: avoid; }
h4 { break-after: avoid; }
blockquote { margin: 10px 0; padding: 6px 14px; border: 1px solid #b9a7e0; background: #faf8ff; color: #555; }
blockquote p { margin: 4px 0; }
table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 9.5pt; break-inside: avoid; }
th { background: #ece7f8; text-align: left; font-weight: 500; }
th, td { padding: 7px 10px; border-bottom: 1px solid #ddd; vertical-align: top; }
code { font-family: Menlo, monospace; font-size: 9pt; color: #6a3fb5; }
pre { background: #f6f5fa; padding: 10px 12px; border-radius: 6px; font-size: 8.5pt; line-height: 1.45; break-inside: avoid; }
pre code { color: #333; }
a { color: #6a3fb5; text-decoration: none; }
hr { border: 0; height: 0; margin: 0; display: none; }
figure { margin: 12px auto 16px; break-inside: avoid; text-align: center; }
figure img { width: 100%; border-radius: 6px; box-shadow: 0 1px 6px rgba(0,0,0,.25); }
figcaption { font-size: 9pt; color: #666; margin-top: 6px; }
li { margin: 2px 0; }
</style></head><body>${body}</body></html>`;
fs.writeFileSync(path.join(W, 'manual.html'), html);

(async () => {
  const c = await launch(W + '/chrome', 9349);
  await c.size(1200, 900, 1);
  await c.go('file://' + path.join(W, 'manual.html'), 2500);
  await c.pdf(OUT, {
    displayHeaderFooter: true, headerTemplate: '<div></div>',
    footerTemplate: `<div style="font-size:8px;color:#888;width:100%;padding:0 16mm;display:flex;justify-content:space-between;font-family:'Apple SD Gothic Neo'">
      <span>라온예배송출 사용설명서 · v${(md.match(/버전 ([\d.]+)/) || [0, ''])[1]}</span><span><span class="pageNumber"></span></span></div>`,
  });
  c.close();
})();
