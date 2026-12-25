// 메뉴 언어 (한국어 · English)
// 한국어 문장을 그대로 열쇠로 씀 → 영어가 빠진 곳은 한국어로 나올 뿐 깨지지 않음
// 가사·말씀 같은 자막 내용(.wc-screen 안)과 입력칸은 번역하지 않음
(function () {
  const EN = {
    // ── 맨 위 · 공통 ──
    '라온예배송출': 'Raon Worship Caster', '운영 · 송출': 'Operator', '웹 편집기 · 준비 전용': 'Web editor · prep only',
    '📺 예배당 화면 열기': '📺 Open Main Screen', '🎤 프롬프터 열기': '🎤 Open Prompter', '🎥 OBS 자막 주소': '🎥 OBS Caption URL',
    '🎨 자막 스타일': '🎨 Caption Style', '🖼 미디어': '🖼 Media', '⚙︎ 설정': '⚙︎ Settings', '⏻ 종료': '⏻ Quit', '프로그램 종료': 'Quit the program',
    '설정': 'Settings', '닫기': 'Close', '취소': 'Cancel', '저장': 'Save', '적용': 'Apply', '삭제': 'Delete', '추가': 'Add', '빼기': 'Remove',
    '복사': 'Copy', '만들기': 'Create', '고르기': 'Choose', '고르세요': 'Choose', '들어가기': 'Enter', '켜기': 'On', '꺼짐': 'Off', '없음': 'None',
    '오류': 'Error', '오류가 발생했습니다': 'Something went wrong', '저장했습니다': 'Saved', '삭제했습니다': 'Deleted', '복사했습니다': 'Copied',
    '고쳤습니다': 'Updated', '올렸습니다': 'Uploaded', '올리는 중…': 'Uploading…', '불러오는 중…': 'Loading…', '잘못된 값': 'Invalid value',
    '연결 끊김': 'Disconnected', '서버 연결 끊김 — 재연결 중': 'Server disconnected — reconnecting', '파일 선택': 'Choose file', '파일 없음': 'No file',
    '파일을 고르세요': 'Choose a file', '파일': 'File', '이름': 'Name', '날짜': 'Date', '제목': 'Title', '종류': 'Type', '크기': 'Size', '위치': 'Position',
    '시작': 'Start', '정지': 'Stop', '보내기': 'Send', '지우기': 'Clear', '위로': 'Up', '아래로': 'Down', '또는': 'or', '까지': 'until', '분': 'min',
    '쉬운목사 이광복': 'Easy Pastor Lee Kwangbok', '라온예배송출 · 만든 사람: 쉬운목사 이광복': 'Raon Worship Caster · made by Easy Pastor Lee Kwangbok',
    '· 무료로 나눕니다': '· free to share',
    // ── 새 버전 안내 · 자동 업데이트 ──
    '독 아이콘으로 이 창을 앞으로 가져오려면: 맥 시스템 설정 → 개인정보 보호 및 보안 → 손쉬운 사용 → 라온예배송출 켜기': 'To bring this window forward from the Dock icon: Mac System Settings → Privacy & Security → Accessibility → turn on Raon Worship Caster',
    '새 버전 안내 보기': 'See what is new', '새 버전이 있습니다': 'A new version is available', '업데이트 내용': "What's new",
    '설명이 없습니다': 'No description', 'GitHub에서 전체 보기': 'See it all on GitHub', '지금 업데이트': 'Update now', '받는 곳 열기': 'Open download page', '나중에': 'Later',
    '자료(예배 순서·찬양·설정)는 그대로 남습니다. 받은 뒤 프로그램이 잠깐 꺼졌다가 새 버전으로 다시 켜집니다. 예배 중에는 하지 마세요.': 'Your data (services, songs, settings) stays. After the download the program closes for a moment and restarts in the new version. Do not do this during a service.',
    '이 버전은 자동 설치 파일이 없습니다. 받는 곳에서 새 앱(폴더)을 받아 바꿔 넣으세요. 자료는 그대로 남습니다.': 'This version has no automatic install file. Download the new app (folder) and replace the old one. Your data stays.',
    '⚠️ 이 배포에는 서명이 없어 자동으로 설치하지 않습니다. 받는 곳에서 새 앱을 받아 바꿔 넣으세요': '⚠️ This release is not signed, so it will not install automatically. Download the new app and replace the old one.',
    '⚠️ 배포 파일의 서명이 맞지 않아 설치하지 않았습니다. 받는 곳에서 새 앱을 받아 바꿔 넣으세요': '⚠️ The release signature did not match, so nothing was installed. Download the new app and replace the old one.',
    '지금 화면에 송출 중입니다. 업데이트하면 잠깐(몇 초) 화면이 멈춥니다. 계속할까요?': 'Something is on screen right now. Updating pauses the screens for a few seconds. Continue?',
    '새 버전을 받는 중입니다… (인터넷에 따라 1~3분)': 'Downloading the new version… (1–3 min depending on your internet)',
    '설치했습니다. 프로그램을 껐다 켜면 새 버전입니다.': 'Installed. Restart the program to use the new version.',
    '설치했습니다. 새 버전으로 다시 켜는 중…': 'Installed. Restarting in the new version…', '새 버전으로 다시 켜는 중…': 'Restarting in the new version…',
    '다시 켜지지 않았습니다. 라온예배송출을 껐다가 다시 켜 주세요.': 'It did not restart. Please quit Raon Worship Caster and open it again.',
    // ── 로그인 ──
    '라온예배송출 웹 편집기': 'Raon Worship Caster Web Editor', '운영 랩탑에서 정한 PIN을 입력하세요.': 'Enter the PIN set on the operator computer.', '운영 노트북에서 정한 PIN을 입력하세요.': 'Enter the PIN set on the operator computer.',
    'PIN이 맞지 않습니다': 'Wrong PIN', 'PIN 로그인이 필요합니다': 'PIN login required',
    // ── 왼쪽: 예배 순서 · 자료실 ──
    '새 예배 순서': 'New service', '이름·날짜 변경': 'Rename / change date', '예배 순서 삭제': 'Delete service',
    '콘티 — 키·빠르기·메모, 카톡용 복사, 인쇄': 'Setlist — key, tempo, notes, copy for chat, print',
    '예배 순서에 넣기': 'Add to service', '＋ 찬양': '＋ Song', '＋ 성경': '＋ Bible', '＋ 문구·성찬': '＋ Text · Communion', '＋ 광고': '＋ Notice',
    'PPT 가져오기': 'Import PPT', '가져오는 방식': 'How to import', '그림으로 — 원본 모양 그대로': 'As pictures — exactly like the original',
    '(권장) 글자·도형·아이콘·배경이 PPT와 똑같이 나옵니다. 글자는 고칠 수 없습니다.': '(Recommended) Text, shapes, icons and backgrounds look exactly like the PPT. Text cannot be edited.',
    '글자로 — 고쳐 쓸 수 있게': 'As text — editable', '글자·표·그림만 뽑아 넣습니다. 도형·아이콘·디자인은 빠지거나 달라질 수 있습니다. (.pptx만)': 'Takes only text, tables and pictures. Shapes, icons and design may be lost or look different. (.pptx only)',
    '파워포인트·키노트 발표 자료 가져오기 (원본 모양 그대로 그림으로, 또는 글자로)': 'Import a PowerPoint/Keynote presentation (as pictures exactly like the original, or as text)',
    '그림으로 가져올 때는 이 컴퓨터의 ': 'Picture import uses ', '리브레오피스': 'LibreOffice', '키노트': 'Keynote', '파워포인트': 'PowerPoint', '이음오피스': 'IeumOffice',
    '(맥) 또는 ': '(Mac) or ', '(윈도우)로 바꿉니다. 처음 한 번 "키노트를 제어하도록 허용" 질문이 나오면 [허용]을 누르세요.': '(Windows) on this computer. If asked once to allow control of Keynote, press [Allow].',
    '잘 안 되면 파워포인트·키노트에서 ': 'If it does not work, save it ', 'PDF로 저장': 'as PDF', '한 뒤 [＋ PDF·악보]로 넣으면 똑같이 들어갑니다.': ' in PowerPoint/Keynote and add it with [＋ PDF · Score] — it looks the same.',
    '원본 모양 그대로 바꾸는 중… (슬라이드가 많으면 몇 분 걸릴 수 있습니다)': 'Converting exactly like the original… (many slides can take a few minutes)',
    'PPT 가져오는 중…': 'Importing PPT…', '그림으로 바꾸지 못했습니다': 'Could not convert to pictures',
    '글자로 가져오기는 .pptx 파일만 됩니다. 그림으로 가져오기를 고르세요': 'Text import works only with .pptx files. Choose picture import',
    '☑ 고르기': '☑ Select', '여러 곡을 골라 한 번에 지우기 (검색한 뒤 [모두]로 검색된 곡 전체를 고를 수 있습니다)': 'Pick several songs and delete them at once (search first, then [All] picks every song found)',
    '모두': 'All', '🗑 지우기': '🗑 Delete', '그만': 'Done', '지울 곡을 고르세요': 'Choose songs to delete', '지울 자료를 고르세요': 'Choose items to delete',
    'PDF 한 페이지 나누기': 'Split a PDF page',
    '＋ PPT': '＋ PPT', '＋ PDF·악보': '＋ PDF · Score', '＋ HTML': '＋ HTML',
    "'지금은 기도로 예배를 준비하는 시간입니다' 같은 문구, 성찬 예식": "Phrases like 'Let us prepare for worship in prayer', and Communion",
    '웹 페이지(HTML)를 화면에 띄우기': 'Show a web page (HTML) on screen',
    '새 자료는 순서에서 고른 자료 다음에 들어갑니다.': 'New items go right after the item selected in the service.', '다음': 'Next',
    '찬양 자료실': 'Song Library', '최근순': 'Recent', '가나다순': 'A–Z', '가져오기': 'Import', '찬양 검색 (제목·가사)': 'Search songs (title, lyrics)',
    '세라핌·동역 콘티에서 받은 곡 파일(.json)이나 가사 글 파일(.txt)을 자료실에 넣기': 'Import song files (.json from Seraphim/Dongyeok, or lyric .txt files) into the library',
    '예배 순서 없음': 'No service', '예배 순서가 비어 있습니다': 'The service is empty', '예배 순서에서 자료를 고르세요': 'Choose an item from the service',
    '순서에서 빼기': 'Remove from service', '예배 순서에 추가': 'Add to service', '예배 순서에 넣었습니다': 'Added to the service',
    '예배 순서를 만들었습니다': 'Service created', '예배 순서를 먼저 만드세요': 'Create a service first',
    '찬양 자료실에 남습니다': 'Stays in the song library', '예배 순서에서 빼면 지워집니다': 'Deleted when removed from the service',
    '아직 없습니다.': 'Nothing yet.',
    // 종류
    '찬양': 'Song', '말씀': 'Scripture', '성경': 'Bible', '문구': 'Text', '광고': 'Notice', '악보·PDF': 'Score · PDF', 'PPT': 'PPT', 'HTML': 'HTML',
    // ── 가운데: 슬라이드 · 미디어 배경 ──
    '자료를 선택하세요': 'Select an item', '✎ 편집': '✎ Edit', '슬라이드': 'Slides',
    '슬라이드가 없습니다. ✎ 편집에서 내용을 넣으세요.': 'No slides yet. Add content with ✎ Edit.',
    '📜 전체 이어 보기': '📜 Whole Service', '예배 순서 전체 슬라이드를 한 화면에 이어서 보기 — 켜면 자료 끝에서 → 를 누르면 다음 자료로 이어집니다': 'Show every slide of the service on one screen — when on, → at the end of an item goes on to the next item',
    '전체 이어 보기 — 자료 끝에서 → 를 누르면 다음 자료로 이어집니다': 'Whole service view — → at the end of an item goes on to the next item', '이 자료만 보기': 'This item only',
    '접기·펴기': 'Fold · unfold', '예배 순서가 비어 있습니다.': 'The service is empty.', '슬라이드가 없습니다': 'No slides',
    '프로그램이 직접 그리는 배경 — 절기·차분한 배경 등 (파일 없음)': 'Backgrounds drawn by the program — church seasons, calm ones (no files)',
    '움직이는 배경을 켰습니다': 'Animated background is on', '움직이는 배경을 켰습니다 — 지금 자료는 따로 정한 배경(모양·종류별 스타일)이 먼저 나옵니다': 'Animated background is on — but the current item uses its own background (look or per-type style)',
    '🎞 미디어 배경': '🎞 Media Background', '미디어 배경': 'Media background', '방송에도 내보내기': 'Also send to stream', '· 대기': '· Standby', '전체': 'All', '영상': 'Video', '사진': 'Photo', '배경 없음': 'No background', '미리보기 크기': 'Thumbnail size',
    '＋ 올리기': '＋ Upload', '배경 크기 맞춤 (파일마다 기억)': 'Background fit (remembered per file)', '맞춤: 자동': 'Fit: Auto', '꽉 채우기': 'Fill',
    '전체 보이기': 'Fit whole', '작게 (로고)': 'Small (logo)', '🎥 방송에도': '🎥 Also on stream', '미디어 배경을 방송(OBS)에도 똑같이 내보내기': 'Send the media background to the stream (OBS) too',
    '📹 OBS 화면': '📹 OBS screen', '📹 OBS 화면: 배경': '📹 OBS screen: background', '📹 OBS 화면: 화면 가득': '📹 OBS screen: full', 'OBS 화면(가상 카메라)을 예배당 화면에 띄웁니다 — 화면 가득 또는 배경으로': 'Shows the OBS screen (virtual camera) on the sanctuary screen — full screen or as background',
    "📹 OBS 화면: 배경 + 아래 자막": "📹 OBS screen: background + bottom captions", "배경 위 글자 모양": "Text over the background", "큰 글자": "Large text", "— 예배당 화면 모양 그대로": "— the usual sanctuary screen look", "방송 자막처럼 아래 바": "Bottom bar like the stream captions", "— 🎥 OBS 자막과 같은 모양 (그림·악보·PPT는 그대로 화면에)": "— same look as the 🎥 OBS captions (images, sheet music and PPT stay full screen)",
    '📹 OBS 화면을 예배당 화면에': '📹 OBS screen on the sanctuary screen', '받을 화면': 'Source', '배경으로': 'As background', '— 슬라이드 대신 OBS 화면만 (다시 끄면 슬라이드로)': '— only the OBS screen instead of slides (turn off to return to slides)', '— OBS 화면을 깔고 그 위에 가사·글자': '— OBS screen underneath, lyrics/text on top',
    '다시 찾기': 'Search again', '카메라가 없습니다': 'No camera', '받을 화면을 고르세요.': 'Choose a source.', 'OBS 화면을 껐습니다': 'OBS screen turned off',
    '예배당 화면에 OBS 화면을 배경으로 깔았습니다': 'OBS screen set as background on the sanctuary screen', '예배당 화면에 OBS 화면을 띄웠습니다 — 다시 눌러 끄기': 'OBS screen shown on the sanctuary screen — press again to turn off',
    'OBS에서 [가상 카메라 시작]을 누른 뒤 ↻ 를 누르세요.': 'In OBS press [Start Virtual Camera], then press ↻.', 'OBS 가상 카메라가 목록에 없습니다. OBS에서 [가상 카메라 시작]을 누른 뒤 ↻ 를 누르세요. (다른 카메라를 골라도 됩니다)': 'OBS Virtual Camera is not in the list. In OBS press [Start Virtual Camera], then press ↻. (You can also pick another camera)',
    '카메라 사용이 막혀 있습니다. 창 주소 왼쪽 자물쇠(또는 맥 시스템 설정 → 개인정보 보호 및 보안 → 카메라)에서 허용한 뒤 ↻ 를 누르세요.': 'Camera access is blocked. Allow it from the lock icon left of the address (or Mac System Settings → Privacy & Security → Camera), then press ↻.',
    '📺 방송도 예배당처럼': '📺 Stream like sanctuary', '켜면 유튜브(OBS)에도 자막 바 대신 예배당 화면과 똑같이(배경·글자 화면 가득) 나갑니다. 끄면 지금처럼 자막 바로': 'When on, YouTube (OBS) gets exactly the sanctuary screen (background and text, full screen) instead of the caption bar. Off = caption bar as before',
    '유튜브(OBS)에도 예배당 화면과 똑같이 나갑니다': 'YouTube (OBS) now gets the same screen as the sanctuary', '유튜브(OBS)는 다시 자막 바로 나갑니다': 'YouTube (OBS) is back to the caption bar',
    '⏹ 배경 끄기': '⏹ Background off', '예배당 화면의 미디어 배경 끄기': 'Turn off the media background on the main screen', '미디어 칸 접기·펴기': 'Collapse / expand media',
    '사진·영상을 ＋ 올리기로 넣으면 여기에 나옵니다. 누르면 예배당 화면 배경으로 계속 나오고, 슬라이드 글자는 그 위에 얹힙니다.':
      'Photos and videos you add with ＋ Upload appear here. Click one to keep it as the main-screen background; slide text sits on top.',
    '예배당 화면 배경으로 내보냈습니다': 'Sent to the main-screen background',
    '끌어서 왼쪽 칸 너비 조절 · 두 번 누르면 처음대로': 'Drag to resize the left panel · double-click to reset',
    '끌어서 오른쪽 칸 너비 조절 · 두 번 누르면 처음대로': 'Drag to resize the right panel · double-click to reset',
    '끌어서 슬라이드·미디어 배경 높이 조절 · 두 번 누르면 처음대로': 'Drag to resize slides / media · double-click to reset',
    '처음 너비로 되돌렸습니다': 'Width reset', '처음 높이로 되돌렸습니다': 'Height reset',
    // ── 오른쪽: 미리보기 · 송출 ──
    '📺 예배당 화면': '📺 Main Screen', '🎥 방송 자막 (OBS)': '🎥 Stream Captions (OBS)', '방송 바로 조절': 'Quick stream settings',
    '예배당 글자 크기 ( [ / ] 키 )': 'Main screen text size ( [ / ] keys )', '방송 글자 크기 ( Shift+[ / Shift+] 키 )': 'Stream text size ( Shift+[ / Shift+] )',
    '🎛 송출 조작': '🎛 Output Controls', '◀ 이전': '◀ Prev', '다음 ▶': 'Next ▶', '■ 검은화면': '■ Black', '■ 검은 화면': '■ Black screen',
    '◻ 글자 지우기': '◻ Clear text', '◻ 글자 지움': '◻ Text cleared', '✝ 로고': '✝ Logo', '모두 끄기': 'All off', '🎥 방송 자막 끄기': '🎥 Stream captions off',
    '🎥 방송 자막 다시 켜기': '🎥 Stream captions on', '🎥 방송 끄기': '🎥 Stream off', '👤 사람 화면': '👤 Camera only', '🌌 움직이는 배경': '🌌 Motion background',
    '예배당 TV에는 그대로 나가고, 유튜브(OBS)에만 자막을 끕니다': 'Keeps the main TV on and turns captions off only on YouTube (OBS)',
    '그림·악보·PPT를 유튜브에 보낼 때 오른쪽 아래에 사람(카메라) 화면을 작게 띄웁니다 (OBS 장면 전환 설정 필요)':
      'When sending pictures, scores or PPT to YouTube, show the camera small in the lower right (needs OBS scene setup)',
    '움직이는 배경 켜기/끄기': 'Motion background on/off', '⏭ 다음 슬라이드': '⏭ Next slide', '— 마지막 슬라이드 —': '— Last slide —', '— 끝 —': '— End —',
    '단축키: → Space 다음 · ← 이전 · 숫자키 1~9 슬라이드 · O 방송 자막 끄기 · P 사람 화면 · [ ] 글자 크기 (Shift: 방송)':
      'Keys: → Space next · ← prev · 1–9 slide · O stream captions off · P camera PiP · [ ] text size (Shift: stream)',
    '🎥 방송에도 나가는 중': '🎥 Also on stream', '꺼짐 — 예배당 화면에만 나가는 중': 'Off — main screen only',
    '먼저 자료의 슬라이드를 하나 띄우세요': 'Show a slide from an item first',
    '사람 화면을 쓰려면 🎥 OBS 자막 주소 → 사람 화면 설정을 해 주세요': 'To use Camera PiP, set it up in 🎥 OBS Caption URL → camera scene',
    '바꾸면 바로 방송에 적용됩니다': 'Changes apply to the stream immediately', '그림 보내기': 'Pictures', '✍ 자막 글자·바': '✍ Caption text & bar', '🖼 그림 보내기 (악보·사진·PPT)': '🖼 Pictures (sheet music, photos, PPT)', '보내는 방식': 'How to send', '✎ 빠른 수정': '✎ Quick edit', '✕ 순서에서 빼기': '✕ Remove from order', '숨기기': 'Hide', '⏸ 멈춤': '⏸ Pause', '🔤 내 글꼴': '🔤 My fonts', '글꼴 파일 올리기': 'Upload font files', '아직 올린 글꼴이 없습니다': 'No fonts uploaded yet', '여러 파일을 한꺼번에 골라도 됩니다': 'You can pick several files at once', '이 글꼴을 지웁니다 (쓰던 곳은 기본 글꼴로)': 'Deletes this font (captions using it fall back to the default)', '교회가 가진 글꼴 파일(.ttf · .otf · .woff · .woff2)을 올리면 🎨 자막 스타일과 내 모양의 글꼴 목록 맨 아래에 🔤 표시로 나옵니다. 예배당 화면·방송(OBS)·리모컨 어디서나 같은 글꼴로 보입니다. 글꼴마다 사용 허락(라이선스)이 다르니 교회에서 써도 되는 글꼴인지 확인하세요.': 'Upload font files your church owns (.ttf · .otf · .woff · .woff2). They appear with 🔤 at the bottom of the font lists in Caption Style and My themes, and look the same on the sanctuary screen, OBS and the remote. Check each font’s license allows church use.', '■ 배경 끄기': '■ Background off', '같은 배경을 유튜브(OBS)에도': 'Send the same background to YouTube (OBS)', '미디어 파일이 없습니다. 운영 노트북의 🖼 미디어에서 올리세요': 'No media files. Upload them from 🖼 Media on the main computer', '🎨 글자 색': '🎨 Text color', '기본': 'Default', '이 슬라이드만 글자 색을 바꿉니다 (예배당 화면). [기본]을 누르면 모양(테마) 색으로': 'Changes the text color of this slide only (sanctuary screen). [Default] goes back to the theme color', '이 슬라이드만 글자 색을 바꿉니다 (예배당 화면)': 'Changes the text color of this slide only (sanctuary screen)', '이 슬라이드의 글자 색을 모양(테마) 색으로 되돌림': 'Back to the theme color for this slide', '모양(테마) 색으로 되돌림': 'Back to the theme color', '▶ 계속': '▶ Resume', '보이기': 'Show', '남은 시간을 멈춰 둡니다. ▶ 계속을 누르면 그 시간부터 다시': 'Freezes the time left. ▶ Resume continues from there', '예배당 화면·유튜브에서만 안 보이게 합니다. 시간은 계속 흐르고 프롬프터에는 보입니다': 'Hides it from the sanctuary screen and YouTube only. Time keeps running and the prompter still shows it', '타이머를 다시 보이게 했습니다': 'Timer shown again', '타이머를 숨겼습니다 (프롬프터에는 보임)': 'Timer hidden (still on the prompter)', '↺ 다시 보이기': '↺ Show again', '숨김': 'Hidden', '이 슬라이드만 건너뜁니다. 내용은 지우지 않습니다 (↺ 다시 보이기로 되돌림)': 'Skips just this slide. The content is not deleted (undo with ↺ Show again)', '다시 송출 순서에 넣습니다': 'Puts it back in the running order', '슬라이드를 숨겼습니다 (↺ 다시 보이기로 되돌림)': 'Slide hidden (undo with ↺ Show again)', '슬라이드를 다시 보이게 했습니다': 'Slide shown again', '슬라이드 순서를 바꿨습니다': 'Slide order changed', '예배 순서에서만 뺍니다. 내용은 지우지 않고 자료실에 보관합니다 (＋로 다시 넣기)': 'Removes it from the order only. The content is kept in the library (add it back with ＋)', '자료실에 보관된 자료입니다': 'Kept in the library', '슬라이드 글자만 바로 고칩니다 (오른쪽 클릭과 같음)': 'Fix just the slide text (same as right-click)', '화면 가득': 'Full screen',
    '화면 일부 (카메라 보이게)': 'Part of screen (camera visible)', '화면 가득 + 사람 원': 'Full screen + camera circle', '번역본 이름': 'Translation name', ' 화면에 번역본 이름 보이기 (예: 개역개정)': ' Show the translation name on screen (e.g. NIV)', '화면에 번역본 이름 보이기 (예: 개역개정)': 'Show the translation name on screen (e.g. NIV)', '원 — 크기': 'Circle — size', '원 — 위치': 'Circle — position', '사람 원 장면': 'Camera circle scene', '👤 설교자': '👤 Speaker', '화면 일부': 'Part of screen', '보내지 않기 (자막만)': "Don't send (captions only)",
    '보내지 않기': "Don't send", '자막 위치': 'Caption position', '바 진하기': 'Bar opacity', '위': 'Top', '아래': 'Bottom',
    '오른쪽 위': 'Top right', '오른쪽 중간': 'Middle right', '오른쪽 아래': 'Bottom right', '왼쪽 위': 'Top left', '왼쪽 중간': 'Middle left', '왼쪽 아래': 'Bottom left',
    '위 가운데': 'Top center', '아래 가운데': 'Bottom center', '가운데': 'Center', '왼쪽': 'Left', '오른쪽': 'Right', '구석에 작게': 'Small in a corner',
    // ── 도구 ──
    '🧰 도구': '🧰 Tools', '⏱ 타이머': '⏱ Timer', '타이머': 'Timer', '💬 무대 메시지': '💬 Stage Message', '🏷 이름 자막': '🏷 Name Caption', '⏩ 자동 넘김': '⏩ Auto Advance',
    '이름 (예: 예배 시작까지)': 'Label (e.g. Service starts in)', '시각을 고르세요': 'Choose a time', '화면 가득 크게': 'Full screen', 'TV만': 'TV only',
    '예배당 화면': 'Main screen', '안 보임 (프롬프터만)': 'Hidden (prompter only)', '(프롬프터에만)': '(prompter only)',
    '설교자·찬양팀에게 보낼 말 (Enter)': 'Message to preacher / worship team (Enter)', '프롬프터에 메시지를 보냈습니다': 'Message sent to the prompter',
    '예배가 곧 시작됩니다': 'Service starts soon', '마이크 확인': 'Check mic', '한 번 더': 'One more time', '마무리': 'Wrap up',
    '✎ 로 이름 자막을 만드세요': 'Create name captions with ✎', '이름 자막 만들기·고치기': 'Create / edit name captions', '＋ 이름 자막 추가': '＋ Add name caption',
    '큰 글 (예: 설교 · 홍길동 목사)': 'Main line (e.g. Sermon · Pastor Kim)', '작은 글 (예: 말씀 제목)': 'Second line (e.g. sermon title)',
    '예배당+유튜브': 'Main + YouTube', '예배당만': 'Main only', '유튜브만': 'YouTube only',
    '설교자·특송·순서 맡은 분 이름을 화면 아래(또는 위) 띠로 띄웁니다. 운영 화면 도구 카드에서 누르면 켜지고, 다시 누르면 꺼집니다. 슬라이드를 넘겨도 계속 보입니다.':
      "Shows a speaker's name as a band at the bottom (or top). Click it in the Tools card to show, click again to hide. It stays while slides change.",
    '⏩ 자동 넘김 시작': '⏩ Start auto advance', '(광고 반복 등)': '(e.g. looping notices)', '끝나면 처음부터': 'Loop at the end',
    '지금 띄운 자료의 슬라이드를 정한 시간마다 넘깁니다. 다른 자료를 띄우거나 모두 끄기(Esc)를 누르면 멈춥니다.':
      'Advances the current item every few seconds. Stops when you show another item or press All off (Esc).',
    '5초': '5 s', '8초': '8 s', '10초': '10 s', '15초': '15 s', '20초': '20 s', '30초': '30 s', '1분': '1 min', '5분 남음': '5 min left',
    // ── 자료 편집 ──
    '자료 편집': 'Edit item', '새 자료': 'New item', '새 찬양': 'New song', '모양 (테마)': 'Look (theme)', '🖼 그림으로 고르기': '🖼 Pick by picture', '▲ 그림 접기': '▲ Hide pictures', '모양': 'Look', '유튜브 방송(OBS)': 'YouTube stream (OBS)',
    '자동 — 글자는 자막 바로, 그림은 화면 그대로': 'Auto — text as a caption bar, pictures as they are',
    '예배당 화면 그대로 보내기 (배경·글꼴까지)': 'Send the main screen as is (background and font)',
    '보내지 않기 — 예배당 화면에만 (기도 제목 등)': "Don't send — main screen only (prayer requests etc.)",
    '이 자료는 방송에 내보내지 않음': 'This item is not sent to the stream', '유튜브 방송에는 나가지 않음': 'Not sent to YouTube',
    '콘티': 'Setlist', '키 (예: G)': 'Key (e.g. G)', '흐름 메모 (예: 후렴 2번, 마지막 조용히)': 'Flow notes (e.g. chorus twice, end softly)',
    '가사 찾기': 'Find lyrics', '곡 제목 (가수를 함께 쓰면 더 잘 찾습니다)': 'Song title (adding the artist helps)', '🔎 가사 찾아 넣기': '🔎 Find lyrics',
    '못 찾으면': 'Not found?', '구글': 'Google', '네이버': 'Naver', '벅스': 'Bugs', '📋 복사한 가사 붙여넣고 정리': '📋 Paste & clean copied lyrics',
    '인터넷에서 복사한 가사를 붙여넣고, 코드·[후렴] 표시·작사/작곡 줄을 지웁니다': 'Pastes lyrics copied from the web and removes chords, [Chorus] marks and credit lines',
    '인터넷에서 찾는 중…': 'Searching the web…', '고르면 아래 가사 칸에 들어갑니다': 'Choose one to put it in the lyrics box below', '곡 제목을 넣으세요': 'Enter a song title',
    '가사를 찾지 못했습니다. 제목을 줄이거나 가수 이름을 넣어 보세요. 아래 구글·네이버로 찾아도 됩니다.':
      'No lyrics found. Try a shorter title or add the artist, or search Google / Naver below.',
    '인터넷에 연결할 수 없습니다': 'No internet connection',
    '인터넷에 연결할 수 없습니다. 이 컴퓨터의 인터넷 연결을 확인하세요': 'No internet connection. Check this computer\'s internet.',
    '가사 사이트가 지금 대답하지 않습니다. 잠시 뒤 다시 찾거나, 아래 구글·네이버로 찾아 붙여 넣으세요': 'The lyrics sites are not responding right now. Try again later, or search Google/Naver below and paste.',
    '가사를 넣었습니다. 확인 후 [나누어 슬라이드 만들기]를 누르세요': 'Lyrics added. Check them, then press [Split into slides]',
    '정리했습니다. 확인 후 [나누어 슬라이드 만들기]를 누르세요': 'Cleaned up. Check, then press [Split into slides]',
    '복사한 가사가 없습니다. 가사 칸에 직접 붙여넣은 뒤 다시 누르세요': 'Nothing copied. Paste into the lyrics box, then press again',
    '가사를 찾아 복사(⌘C / Ctrl+C)한 뒤 📋 버튼을 누르세요': 'Find the lyrics, copy them (⌘C / Ctrl+C), then press 📋',
    '가사·글 붙여넣기': 'Paste lyrics / text', '줄씩': 'lines each', '나누어 슬라이드 만들기 (덮어쓰기)': 'Split into slides (replace)', '뒤에 추가': 'Append',
    '가사를 붙여넣으세요. 빈 줄이나 // 에서는 반드시 나뉩니다.&#10;묶음 첫 줄에 #1절 · #후렴 · #브리지 처럼 쓰면 곡 구성 이름이 붙습니다.':
      'Paste lyrics. A blank line or // always starts a new slide.\nStart a group with #Verse1 · #Chorus · #Bridge to name it.',
    '모든 슬라이드 배경': 'Background for all slides', '배경 선택': 'Choose background', '배경 없애기': 'Remove background',
    '곡 구성 (부를 순서)': 'Arrangement (singing order)', '예: 1절 후렴 2절 후렴 브리지 후렴 — 비우면 슬라이드 순서대로': 'e.g. Verse1 Chorus Verse2 Chorus Bridge Chorus — empty = slide order',
    '아래 슬라이드에 이름을 붙이면 여기 단추가 생깁니다.': 'Name the slides below and buttons appear here.',
    "슬라이드마다 '이름'(1절·후렴…)을 붙이면, 그 슬라이드부터 다음 이름 전까지가 한 묶음입니다. 후렴을 여러 번 불러도 복사할 필요가 없습니다.":
      'Give slides a name (Verse 1, Chorus…). Each name starts a group that runs until the next name, so a repeated chorus needs no copies.',
    '📝 모든 슬라이드를 한 글로 보고 고치기': '📝 Edit all slides as one text', '전체 글로 고치기': 'Edit as one text', '빈 줄 또는 // = 슬라이드 나눔 · #후렴 = 이름': 'Blank line or // = new slide · #Chorus = name',
    '슬라이드로 다시 나누기': 'Split into slides again', '＋ 빈 슬라이드': '＋ Blank slide', '이름 (1절·후렴…)': 'Name (Verse 1, Chorus…)',
    '1절': 'Verse 1', '2절': 'Verse 2', '3절': 'Verse 3', '4절': 'Verse 4', '후렴': 'Chorus', '브리지': 'Bridge', '프리코러스': 'Pre-chorus', '엔딩': 'Ending',
    '그림 바꾸기': 'Change picture', '그림 삭제': 'Remove picture', '다음 슬라이드와 합치기': 'Merge with next slide', '커서 위치에서 나누기': 'Split at cursor',
    '나눌 위치에 커서를 두세요': 'Put the cursor where you want to split', '구절 표시 (예: 요한복음 3:16)': 'Reference (e.g. John 3:16)',
    '🔊 소리 켜고 한 번 재생 (예배당 화면)': '🔊 Play once with sound (main screen)', '이 자료를 삭제할까요?': 'Delete this item?',
    '저장하면 바로 화면에도 바뀝니다. (⌘/Ctrl + Enter 저장)': 'Saving updates the screen right away. (⌘/Ctrl + Enter to save)',
    'PPT·HTML 슬라이드가 있는 자료는 슬라이드마다 고쳐 주세요': 'Items with PPT/HTML slides must be edited slide by slide',
    '칸은 | 로, 줄은 줄바꿈으로': 'Cells with |, rows with line breaks', '표': 'Table', '글자': 'Text', '그림': 'Picture',
    // ── 성경 ──
    '성경 구절 불러오기': 'Load Bible verses', '구절을 입력하고 Enter': 'Type a reference and press Enter', '예: 요 3:16, 시 23:1-6, 롬 8장': 'e.g. John 3:16, Ps 23:1-6, Rom 8',
    '번역본': 'Version', '함께 보일 번역본': 'Second version', '슬라이드당 절 수': 'Verses per slide', '결과:': 'Result:', '슬라이드 만들기': 'Make slides',
    '말씀 슬라이드를 만들고 예배 순서에 넣었습니다': 'Scripture slides added to the service',
    '성경 본문은 ⚙︎ 설정 → 성경 폴더 또는 성경 텍스트 가져오기로 연결합니다.': 'Connect Bible text in ⚙︎ Settings → Bible folder or Import Bible text.',
    // ── 문구 · 성찬 ──
    '문구·성찬 넣기': 'Add text / Communion', '누르면 예배 순서에서 고른 자료 다음에 들어갑니다.': 'Click to add it after the selected item in the service.',
    '성찬 예식 (제정의 말씀·떡·잔·기도)': 'Communion (words of institution, bread, cup, prayer)', '내 문구': 'My phrases', '직접 쓰기': 'Write your own',
    "아래 '직접 쓰기'에서 저장한 문구가 여기에 모입니다.": "Phrases saved below under 'Write your own' appear here.",
    '화면에 띄울 문구 (Enter로 줄바꿈)': 'Text to show (Enter for a new line)', '이 문구 넣기': 'Add this text', '내 문구로 저장': 'Save to my phrases',
    '내 문구에 저장했습니다': 'Saved to my phrases', '내 문구에서 지우기': 'Remove from my phrases', '문구를 먼저 쓰세요': 'Write the text first',
    '성찬 예식을 넣었습니다 (제정의 말씀 포함)': 'Communion added (with words of institution)',
    '성찬 예식을 넣었습니다 — 성경 폴더가 없어 말씀은 직접 넣어 주세요': 'Communion added — no Bible folder, so please enter the scripture yourself',
    '예배 준비': 'Preparing for worship', '기도': 'Prayer', '교제·광고': 'Fellowship · Notices', '마침': 'Closing',
    // ── 새 예배 · 템플릿 ──
    '새 예배': 'New service', '예배 이름': 'Service name', '순서 템플릿': 'Order template', '빈 순서': 'Empty', '주일 예배': 'Sunday Service', '성찬 주일': 'Communion Sunday',
    '주일 오후 예배': 'Sunday Afternoon', '찬양 예배': 'Praise Service', '수요 예배': 'Wednesday Service', '금요 기도회': 'Friday Prayer', '새벽 기도회': 'Dawn Prayer',
    "템플릿을 고르면 '예배 준비 → 예배의 부름 → 찬양 → 기도 → 말씀 → 봉헌 → 광고 → 축도' 같은 순서 제목 화면이 미리 들어갑니다. 순서 제목을 고른 뒤 ＋ 찬양·＋ 성경을 누르면 그 다음 자리에 들어갑니다. 필요 없는 순서는 ✕로 빼세요.":
      'A template adds title screens such as Preparation → Call to Worship → Songs → Prayer → Sermon → Offering → Notices → Benediction. Select a title, then ＋ Song / ＋ Bible to add after it. Remove what you do not need with ✕.',
    // ── 테마 · 움직이는 배경 · 글꼴 ──
    '기본 (자막 스타일 따름)': 'Default (follows caption style)', '찬양 · 은하수': 'Song · Galaxy', '찬양 · 물결': 'Song · Waves', '찬양 · 오로라': 'Song · Aurora',
    '찬양 · 빛줄기': 'Song · Light rays', '말씀 · 명조': 'Scripture · Serif', '말씀 · 새벽 하늘': 'Scripture · Dawn sky', '광고 · 제목 강조': 'Notice · Bold title',
    '광고 · 밝은 화면': 'Notice · Bright', '기도 · 빛망울': 'Prayer · Bokeh', '순서 제목': 'Order title', '성찬 · 촛불빛': 'Communion · Candlelight',
    '은하수': 'Galaxy', '물결': 'Waves', '빛줄기': 'Light rays', '빛망울': 'Bokeh', '오로라': 'Aurora', '새벽 하늘': 'Dawn sky', '촛불빛': 'Candlelight',
    '내 동영상 (미디어에서 고르기)': 'My video (choose from media)',
    '본고딕 (Noto Sans KR)': 'Noto Sans KR', '나눔고딕': 'Nanum Gothic', '고운돋움': 'Gowun Dodum', '나눔명조': 'Nanum Myeongjo', '고운바탕': 'Gowun Batang',
    '송명 (붓 느낌 명조)': 'Song Myung (brush serif)', '검은고딕 (아주 굵게)': 'Black Han Sans (extra bold)', '도현': 'Do Hyeon', '주아 (둥근 글씨)': 'Jua (rounded)',
    '나눔손글씨 펜': 'Nanum Pen Script', '컴퓨터 기본 고딕': 'System sans-serif', '다국어 Noto Sans (베트남·태국·미얀마어)': 'Multilingual Noto Sans (Vietnamese · Thai · Myanmar)',
    // ── 자막 스타일 ──
    '— 이 종류만 따로 바꿉니다. 여기서 바꾼 것만 이 종류에 적용되고(자료의 모양(테마)보다 먼저), 나머지는 전체 설정을 따릅니다.': '— change this type only. Only what you change here applies to this type (before the item theme); everything else follows All.',
    '↺ 이 종류는 전체 설정 따르기': '↺ Follow All for this type',
    '모든 자료에 적용됩니다. 찬양·말씀·문구·광고만 다르게 하려면 위에서 그 종류를 고르세요. (• 표시는 따로 바꾼 종류)': 'Applies to everything. To style songs, scripture, text or notices differently, pick that type above. (• = changed separately)',
    '전체 탭에서 정합니다': 'Set this in the All tab',
    '이 뒤에 빈 슬라이드': 'Blank slide after this', '맨 끝에 빈 슬라이드를 넣었습니다': 'Added a blank slide at the end', '이 자료 바로 뒤에 빈 화면을 넣었습니다': 'Added a blank screen right after this item', '예배 순서에 빈 화면을 넣었습니다': 'Added a blank screen to the order', '빈 화면': 'Blank screen', '🔈 소리만 (화면에는 안 보임)': '🔈 Sound only (hidden on screen)', '🔈 소리만 (화면에서 숨기기)': '🔈 Sound only (hide on screen)', '영상은 보이지 않고 소리만 나옵니다. 화면에는 지금 슬라이드가 그대로 (찬양 반주·배경 음악으로)': 'The video stays hidden and only its sound plays. The current slide stays on screen (for accompaniment or background music)', '영상은 숨기고 소리만 냅니다. 화면에는 지금 슬라이드가 그대로. 끄면 다시 보입니다': 'Hides the video and plays only its sound. The current slide stays on screen. Uncheck to show it again', '🔈 소리만': '🔈 Sound only', '⏱ 시작 위치': '⏱ Start at', '⏱ 지금 나가는 자리로': '⏱ Use current position', '비우면 처음부터. 유튜브 통성기도 음악처럼 중간부터 틀 때': 'Leave empty to start from the beginning. For starting partway, e.g. prayer music on YouTube', '분:초 (예: 2:30) — 칸을 누르면 여기서부터 멈춘 채로 나옵니다': 'min:sec (e.g. 2:30) — clicking the card shows it paused here', '지금 띄운 이 영상이 가 있는 자리를 시작 위치로 (▶ 영상 조작판 막대로 옮겨 둔 곳)': 'Use where this video is now as the start (after moving it with the ▶ video panel bar)', '먼저 이 영상 칸을 눌러 띄우고, ▶ 영상 조작판 막대로 자리를 옮기세요': 'First click this video card to show it, then move the ▶ video panel bar', '시작 위치는 2:30 처럼 분:초로 적으세요': 'Write the start as min:sec, like 2:30', '끌어서 원하는 곳으로 — 그 자리부터 나옵니다': 'Drag to where you want — it plays from there', '▦ 칸: 자동': '▦ Cards: auto', '▦ 1열 (크게)': '▦ 1 column (large)', '▦ 2열': '▦ 2 columns', '▦ 3열': '▦ 3 columns', '슬라이드 칸 크기 — 1열이면 칸이 하나씩 크게(아래로 스크롤), 2열·3열은 한 줄에 그만큼 (옆 창을 끌지 않아도 됨)': 'Slide card size — 1 column shows one large card per row (scroll down), 2 or 3 columns per row (no need to drag the side panels)',
    '빈 화면 슬라이드 넣기 — 지금 나가는 슬라이드 바로 뒤에(이 자료가 나가고 있지 않으면 맨 끝에)': 'Add a blank slide — right after the slide on screen (or at the end if this item is not on screen)',
    '벅스': 'Bugs', '멜론': 'Melon', '벅스에서 찾기': 'Search on Bugs', '벅스 검색 화면을 브라우저로 엽니다': 'Opens the Bugs search page in your browser', '멜론 검색 화면을 브라우저로 엽니다': 'Opens the Melon search page in your browser',
    '벅스가 지금 자동 검색을 막았습니다. 벅스에서 직접 찾아 가사를 복사한 뒤 📋 버튼을 누르세요.': 'Bugs is blocking automatic search right now. Search on Bugs yourself, copy the lyrics, then press 📋.',
    '가사를 찾지 못했습니다. 제목을 줄이거나 가수 이름을 넣어 보세요. 아래 벅스·멜론·구글·네이버로 찾아도 됩니다.': 'No lyrics found. Try a shorter title or add the artist. You can also search Bugs, Melon, Google or Naver below.',
    '가사 사이트가 지금 대답하지 않습니다 (벅스가 자동 검색을 막았을 수 있습니다). 아래 [벅스]·[멜론]을 눌러 찾은 뒤, 가사를 복사해 📋 버튼으로 넣으세요': 'The lyrics sites are not responding (Bugs may be blocking automatic search). Press [Bugs] or [Melon] below, copy the lyrics, then use 📋.',
    '누르거나 끌어서 고르기 · Shift: 사이 전부': 'Click or drag to select · Shift: range',
    '여러 개를 골라 한 번에 지우기 — 누르거나, 빈 곳에서 끌어서 네모로 고르기 (Shift: 사이 전부)': 'Select several to delete at once — click, or drag a box from an empty spot (Shift: range)',
    '＋ 빈 문구': '＋ Blank text', '＋ 새 곡': '＋ New song', '새 문구': 'New text', '찬양 자료실에 넣었습니다': 'Added to the song library',
    '빈 편집 창 열기 — 제목과 내용을 직접 적어 예배 순서에 넣기': 'Open a blank editor — type a title and text and add it to the service',
    '빈 편집 창 열기 — 제목과 가사를 직접 적어 찬양 자료실에만 넣기 (예배 순서에는 안 들어감)': 'Open a blank editor — type a title and lyrics and add it to the song library only (not to the service)',
    '가사·글 칸에 아직 슬라이드로 만들지 않은 글이 있습니다.\n슬라이드로 만들어 뒤에 붙일까요?\n(취소하면 이 글은 빼고 저장합니다)': 'There is text in the lyrics box that has not been made into slides yet.\nMake slides and add them at the end?\n(Cancel saves without this text)',
    '슬라이드에 내용이 없습니다. 그래도 저장할까요?\n(가사를 찾았으면 [나누어 슬라이드 만들기]를 누르세요)': 'The slides are empty. Save anyway?\n(If you found lyrics, press [Split into slides])',
    '자막 스타일': 'Caption Style', '방송 자막 (OBS)': 'Stream captions (OBS)', '글꼴': 'Font', '글자 크기': 'Text size', '글자 색': 'Text color', '굵게': 'Bold',
    '그림자': 'Shadow', '테두리 두께': 'Outline width', '테두리 색': 'Outline color', '가로 정렬': 'Alignment', '세로 위치': 'Vertical position',
    '화면 비율': 'Aspect ratio', '16:9 (TV·요즘 프로젝터)': '16:9 (TVs, modern projectors)', '4:3 (옛 프로젝터)': '4:3 (older projectors)',
    '옛 프로젝터(4:3)면 4:3으로. 방송(OBS)은 늘 16:9': 'Use 4:3 for older projectors. The stream (OBS) is always 16:9',
    '배경색': 'Background color', '움직이는 배경': 'Motion background', '배경 동영상': 'Background video', '동영상 고르기': 'Choose video', '고르지 않음': 'Not chosen',
    '움직이는 배경 켜기': 'Motion background on', '동영상(mp4·mov·webm)을 골라 주세요': 'Please choose a video (mp4, mov, webm)',
    '움직이는 배경은 그림 배경이 없는 글자 슬라이드 뒤에 깔립니다. 자료마다 ✎ 편집 → 모양(테마)으로 따로 정할 수도 있습니다.':
      'The motion background goes behind text slides without a picture. You can also set it per item in ✎ Edit → Look (theme).',
    '자막 바 색': 'Caption bar color', '바 불투명도': 'Bar opacity', '곡명·구절 표시': 'Show song title / reference', '곡명·구절': 'Title / reference',
    '악보·사진·PPT 그림 슬라이드를 방송에 어떻게 보낼지': 'How to send score / photo / PPT picture slides to the stream',
    '일부 — 크기': 'Part — size', '일부 — 위치': 'Part — position', '스타일을 적용했습니다': 'Style applied',
    // ── 설정 ──
    '언어 · Language': 'Language · 언어',
    '웹 편집기 PIN': 'Web editor PIN', '6~12자리': '6–12 characters', 'PIN은 6~12자리 숫자/영문으로 정하세요': 'Use 6–12 letters or digits for the PIN',
    'PIN을 바꿨습니다 (기존 접속은 로그아웃)': 'PIN changed (other sessions signed out)', '로고': 'Logo', '로고 선택': 'Choose logo', '로고 설정 저장': 'Save logo settings',
    '로고 설정을 저장했습니다': 'Logo settings saved', '로고 화면 (✝ 로고 버튼 · L 키)': 'Logo screen (✝ Logo button · L key)', '항상 작게 띄우기 (워터마크)': 'Always show small (watermark)',
    '진하기': 'Opacity', '유튜브에도': 'Also on YouTube', '교회 로고 그림(png 권장, 배경이 투명하면 더 좋음)을 고르면 위치·크기를 정할 수 있습니다.':
      'Choose your church logo (PNG recommended, transparent is best) to set its position and size.',
    '타이틀 로고': 'Title logo', '✝ (기본)': '✝ (default)', '✝ 로 되돌리기': 'Back to ✝', "운영 화면 맨 위 '라온예배송출' 앞에 붙는 작은 로고": "Small logo before 'Raon Worship Caster' at the top",
    '타이틀 로고는 사진 파일(png·jpg)만 됩니다': 'The title logo must be an image (png, jpg)',
    '📱 휴대폰 리모컨': '📱 Phone Remote', '휴대폰에서 자막 넘기기 허용': 'Allow advancing slides from a phone',
    '📱 휴대폰·태블릿 리모컨': '📱 Phone & Tablet Remote', '휴대폰·태블릿에서 자막 넘기기 허용': 'Allow advancing slides from a phone or tablet',
    '위 "휴대폰·태블릿에서 자막 넘기기 허용"을 체크합니다.': 'Check "Allow advancing slides from a phone or tablet" above.',
    '휴대폰·태블릿을 이 컴퓨터와 같은 와이파이에 연결합니다. (휴대폰 데이터로는 안 됩니다)': 'Connect the phone or tablet to the same Wi-Fi as this computer. (Mobile data will not work.)',
    '카메라로 아래 QR을 비추거나, 브라우저(사파리·크롬) 주소창에 아래 주소를 넣습니다.': 'Point the camera at the QR code below, or enter the address below in the browser (Safari, Chrome).',
    '모든 휴대폰·태블릿': 'Any phone or tablet', '아이폰·아이패드 — 공유기가 다시 켜져도 그대로': 'iPhone/iPad — stays the same after the router restarts',
    '아이폰·아이패드': 'iPhone/iPad', '카메라로 비추세요': 'Scan with the camera', '⚙︎ 설정 → 📱 휴대폰·태블릿 리모컨': '⚙︎ Settings → 📱 Phone & Tablet Remote',
    '같은 와이파이의 휴대폰 브라우저에서 이 주소 → PIN 입력': 'Open this address on a phone on the same Wi-Fi → enter PIN',
    '휴대폰 리모컨을 켰습니다': 'Phone remote on', '휴대폰 리모컨을 껐습니다': 'Phone remote off',
    '💾 백업·복원': '💾 Backup & Restore', '자료 전체 백업 받기 (zip)': 'Download full backup (zip)', '백업 파일로 되살리기': 'Restore from backup',
    '찬양·예배 순서·모양·설정·사진·영상을 파일 하나로 내려받습니다. 컴퓨터를 바꿀 때나 고장에 대비해 가끔 USB에 받아 두세요. 되살리면 지금 자료가 백업 내용으로 바뀝니다(바뀌기 전 자료도 data 폴더에 한 벌 남깁니다).':
      'Downloads songs, services, styles, settings, photos and videos as one file. Keep a copy on USB now and then. Restoring replaces current data (a copy of the old data is kept in the data folder).',
    '되살리는 중…': 'Restoring…', '되살리지 못했습니다': 'Could not restore', 'zip 파일이 아니거나 깨졌습니다': 'Not a zip file, or the file is damaged',
    '라온예배송출 백업 파일이 아닙니다': 'Not a Raon Worship Caster backup', '라온예배송출 백업 파일이 아닙니다 (db.json 없음)': 'Not a Raon Worship Caster backup (no db.json)',
    '백업 파일(zip)을 고르세요': 'Choose a backup file (zip)',
    '성경 폴더': 'Bible folder', '폴더 경로 (Finder에서 폴더를 이 칸으로 끌어다 놓아도 됩니다)': 'Folder path (you can drag a folder here)', '추가된 폴더 없음': 'No folders added',
    '하위 폴더마다 번역본 하나: "한글 (개역개정)/43-요한복음(John) - 개역개정.md" 형식, 절은 "**3:16** 본문". 원본 파일은 읽기만 합니다.':
      'One version per subfolder, e.g. "Korean (NKRV)/43-John - NKRV.md", verses as "**3:16** text". Files are only read.',
    '기본 번역본': 'Default version', '성경 텍스트 가져오기': 'Import Bible text', '번역본 이름 (예: 개역한글)': 'Version name (e.g. KJV)',
    '구절을 하나도 읽지 못했습니다. 형식을 확인하세요.': 'No verses could be read. Check the format.', '폴더를 찾을 수 없습니다:': 'Folder not found:',
    '새 버전이 나오면 알려 주기': 'Tell me when a new version is out', '받는 곳 열기': 'Open download page',
    // ── 미디어 고르기 ──
    '미디어 관리': 'Media', '배경·그림 선택': 'Choose background / picture', '＋ 사진·영상 올리기': '＋ Upload photos / videos', '아직 올린 파일이 없습니다.': 'No files uploaded yet.',
    'jpg·png·mp4·mov·webm 등. 영상 배경은 소리 없이 반복 재생됩니다.': 'jpg, png, mp4, mov, webm… Video backgrounds loop without sound.',
    '이 파일 삭제': 'Delete this file', '반복 재생': 'Loop',
    // ── OBS ──
    '🎥 OBS에 자막 얹기': '🎥 Captions in OBS', '방송 PC(맥/윈도우)의 OBS에서': 'In OBS on the streaming PC (Mac/Windows),', '소스 ＋ → 브라우저': 'Sources ＋ → Browser',
    '를 추가하고 아래 주소를 넣으세요. 너비': 'and enter the address below. Width', ', 높이': ', height', '두면 자막만 투명하게 얹힙니다. (캡처 장비·NDI 플러그인 필요 없음)': 'and only the captions are overlaid transparently. (No capture card or NDI plugin needed)',
    '· 방송 PC와 이 랩탑은 같은 공유기(네트워크)에 있어야 합니다. 방화벽이 묻으면 "허용"을 누르세요.': '· The streaming PC and this computer must be on the same network. Allow it if the firewall asks.', '· 방송 PC와 이 노트북은 같은 공유기(네트워크)에 있어야 합니다. 방화벽이 묻으면 "허용"을 누르세요.': '· The streaming PC and this computer must be on the same network. Allow it if the firewall asks.',
    '· 같은 맥에서 OBS를 돌릴 때:': '· When OBS runs on this same computer:',
    '👤 그림·악보·PPT를 보낼 때 오른쪽 아래에 사람 화면 (선택)': '👤 Camera in the lower right when sending pictures (optional)',
    '평소 장면': 'Normal scene', '사람 화면 장면': 'Camera PiP scene', '장면 저장': 'Save scenes', 'OBS 장면 이름 그대로': 'Exact OBS scene name',
    'OBS 장면 전환 가능': 'OBS scene switching available', 'OBS 자막 소스가 아직 연결되지 않았습니다': 'The OBS caption source is not connected yet',
    'OBS 권한이 부족합니다 — 아래 3번을 해 주세요': 'OBS permission missing — do step 3 below', '이 OBS는 장면 전환을 지원하지 않습니다 (OBS 28 이상 필요)': 'This OBS cannot switch scenes (needs OBS 28+)',
    '페이지 권한': 'Page permissions', '고급 접근 권한': 'Advanced access', '자막 브라우저 소스 속성 →': 'Caption browser source properties →', '기존 소스 추가': 'Add Existing Source',
    // ── 콘티 ──
    '찬양팀에 미리 보낼 순서표입니다. 가사는 들어가지 않습니다(저작권). 키·빠르기·메모는 곡에 저장되어 다음에도 그대로 나옵니다.':
      'An order sheet to send to the worship team. Lyrics are not included (copyright). Key, tempo and notes are saved with each song.',
    '순서': 'Order', '키': 'Key', '흐름 메모': 'Flow notes', '인도자 메모': "Leader's note", '예: 3번 곡 끝나고 바로 기도로': 'e.g. go straight to prayer after song 3',
    '예: 후렴 2번': 'e.g. chorus twice', '전체 키 ♭': 'All keys ♭', '전체 키 ♯': 'All keys ♯', '모든 곡 키를 반음 내림': 'Lower every key a half step',
    '모든 곡 키를 반음 올림': 'Raise every key a half step', '🖨 인쇄': '🖨 Print', '💬 카톡용 복사': '💬 Copy for chat', '키를 반음 올렸습니다': 'Keys raised a half step',
    '키를 반음 내렸습니다': 'Keys lowered a half step', '복사했습니다. 카톡에 붙여넣으세요': 'Copied. Paste it into your chat', '아래 글을 복사하세요': 'Copy the text below',
    // ── PDF · HTML · PPT ──
    'PDF·악보 가져오기': 'Import PDF / score', '위·아래 2칸 (악보 권장)': 'Top / bottom halves (for scores)', '가져오는 방식': 'How to import', '원본 그대로 — 문서·주보·워크북·PPT (권장)': 'As is — documents, bulletins, workbooks, PPT (recommended)', '악보 — 위·아래 2칸 (흰 여백 자르기)': 'Score — top / bottom halves (trim white margins)', '악보 — 3칸 (흰 여백 자르기)': 'Score — 3 parts (trim white margins)', '악보 — 4칸 (흰 여백 자르기)': 'Score — 4 parts (trim white margins)', '3칸': '3 parts', '4칸': '4 parts', '나누지 않음 (PDF 문서·주보)': "Don't split (documents)",
    '흰 여백 잘라내기': 'Trim white margins', '흰색 (악보)': 'White (scores)', '검정': 'Black', '한 페이지 나누기': 'Split a page',
    'PPT 가져오는 중…': 'Importing PPT…', 'PPT 가져오기 실패:': 'PPT import failed:', '가져오기 실패:': 'Import failed:', 'HTML 가져오기 실패:': 'HTML import failed:',
    '새 HTML': 'New HTML', '📂 HTML 파일 가져오기': '📂 Import HTML file', '✏️ 직접 만들기': '✏️ Write your own', 'HTML 파일 열기': 'Open HTML file',
    'AI나 다른 프로그램으로 만든 발표 자료(.html). 한 파일에 여러 장이 있으면 장마다 슬라이드가 됩니다.': 'Slides made with AI or other tools (.html). Each page becomes a slide.',
    'HTML 코드를 붙여넣거나 예시(카운트다운·말씀 카드)로 시작합니다.': 'Paste HTML code or start from an example (countdown, verse card).',
    '예시: 예배 시작 카운트다운': 'Example: service countdown', '예시: 오늘의 말씀 카드': 'Example: verse of the day card', '30MB 이하의 .html 파일만 가져올 수 있습니다': 'Only .html files up to 30 MB',
    'HTML 파일 자료는 예배당 화면·프롬프터에만 나가고 유튜브(OBS)에는 나가지 않습니다. (파일 속 프로그램이 OBS를 건드리지 못하게)':
      'HTML files go only to the main screen and prompter, not to YouTube (OBS), so code in the file cannot touch OBS.',
    '[HTML 화면]': '[HTML screen]', '[그림]': '[Picture]',
    // ── 모니터 · 창 ──
    '모니터': 'Monitor', '그냥 창으로 열기': 'Open as a normal window', '· 주 모니터': '· main monitor', '· 지금 운영 화면이 있는 곳': '· where this window is', '· 지난번 선택': '· last used',
    '창 관리 권한이 없어 기본 창으로 엽니다 (주소창 왼쪽 자물쇠 → 창 관리 허용)': 'No window-management permission, opening a normal window (lock icon → allow window management)',
    '운영 화면이 이미 열려 있습니다': 'The operator screen is already open', '다른 창에서 운영 중입니다': 'Another window is operating',
    '먼저 열린 창을 쓰시거나, 이 창에서 계속하세요.': 'Use the first window, or continue here.', '이 창은 닫으셔도 됩니다.': 'You can close this window.',
    '이 창에서 계속': 'Continue here', '이 창 닫기': 'Close this window', '이 창에서 운영합니다': 'Operating from this window',
    '라온예배송출 프로그램을 끌까요?\n(예배당 화면·프롬프터 창도 함께 닫히고, OBS 자막도 꺼집니다)': 'Quit Raon Worship Caster?\n(The main screen and prompter windows close, and OBS captions stop.)',
    '라온예배송출을 종료했습니다. 이 창은 닫으셔도 됩니다.': 'Raon Worship Caster has quit. You can close this window.', '라온예배송출이 종료되었습니다. 이 창은 닫으셔도 됩니다.': 'Raon Worship Caster has quit. You can close this window.',
    '라온예배송출이 종료되었습니다.': 'Raon Worship Caster has quit.', '창이 닫히지 않으면 창 왼쪽 위(윈도우는 오른쪽 위) 닫기 단추를 눌러 주세요.': "If the window doesn't close, use its close button.",
    // ── 화면 · 프롬프터 · 리모컨 ──
    'F 키 또는 더블클릭 = 전체화면': 'F key or double-click = full screen',
    '화면을 한 번 누르면 전체화면': 'Click the screen once for full screen',
    '↶ 되돌리기': '↶ Undo',
    '연결이 안 될 때 — 그림 안내': 'When it will not connect — picture guide',
    '🖼 연결이 안 될 때 (그림 안내) 열기': '🖼 Open the connection help (with pictures)',
    '❓ 연결이 안 될 때': '❓ Connection help',
    '⏺ 방송하면서 이 컴퓨터에도 녹화': '⏺ Also record on this computer while streaming',
    'OBS에서 방송을 시작하면 녹화도 켜고, 방송이 끝나면 녹화도 끕니다': 'When OBS starts streaming, start recording too; stop it when the stream ends',
    '인터넷이 끊겨도 예배 영상 전체가 OBS 녹화 폴더(OBS 설정 → 출력 → 녹화 경로)에 남습니다. 녹화를 손으로 끄면 그 방송 동안은 다시 켜지 않습니다. 1시간에 2~4GB 쯤 듭니다. (OBS 자동 연결이 켜져 있어야 합니다)': 'Even if the internet drops, the whole service is saved in the OBS recording folder (OBS Settings → Output → Recording path). If you stop recording by hand, it will not restart during that stream. About 2–4 GB per hour. (OBS auto-connect must be on)',
    '방송하면 녹화도 켭니다': 'Recording will start with the stream',
    '방송 녹화 함께 켜기를 껐습니다': 'Record-with-stream turned off',
    '⏺ 방송이 시작되어 이 컴퓨터에도 녹화를 켰습니다': '⏺ Stream started — recording on this computer too',
    '⏺ 방송이 끝나 녹화도 껐습니다 (OBS 녹화 폴더에 저장됨)': '⏺ Stream ended — recording stopped (saved in the OBS recording folder)',
    '방송하면서 녹화': 'Record while streaming',
    '🎤 음악이 방송에 나갈 때 마이크 잠시 끄기': '🎤 Mute mics while music goes to the stream',
    '유튜브·내 영상 소리가 방송(OBS)에 나가는 동안 아래 마이크를 끄고, 끝나면 다시 켭니다': 'While YouTube/my-video sound goes to the stream (OBS), mute the mics below and turn them back on afterwards',
    'OBS에 마이크(오디오 입력) 소스가 없습니다': 'OBS has no mic (audio input) source',
    'OBS 안의 방송 소리만 끕니다. 교회 스피커·믹서는 그대로입니다. 원래 꺼져 있던 마이크는 건드리지 않습니다. 데스크톱 오디오(음악 소리)는 끄지 않습니다.': 'Only the stream sound inside OBS is muted. Church speakers and mixer are untouched. Mics that were already muted are left alone. Desktop audio (the music) is never muted.',
    'OBS 자동 연결(OBS WebSocket)을 먼저 켜세요': 'Turn on OBS auto-connect (OBS WebSocket) first',
    '🚦 방송 전 점검': '🚦 Pre-stream check',
    '예배 전에 인터넷·유튜브·OBS·화면·저장 공간을 한 번에 살펴봅니다': 'Check internet, YouTube, OBS, screens and storage before the service',
    '살펴보는 중… (몇 초 걸립니다)': 'Checking… (takes a few seconds)',
    '↻ 다시 점검': '↻ Check again',
    '🟢 방송할 준비가 되었습니다': '🟢 Ready to stream',
    '🟡 확인할 것이 있습니다': '🟡 Some things to check',
    '🔴 고쳐야 할 것이 있습니다': '🔴 Some things need fixing',
    "살펴보기만 하고 OBS 방송·녹화는 켜거나 끄지 않습니다. 인터넷 업로드 속도는 OBS 설정 → 방송 → '대역폭 테스트'로 확인할 수 있습니다.": "It only looks; it never starts or stops OBS streaming or recording. Check upload speed with OBS Settings → Stream → 'bandwidth test'.",
    '인터넷': 'Internet',
    '유튜브 방송 서버': 'YouTube ingest server',
    '방송 키': 'Stream key',
    '카메라': 'Camera',
    '마이크': 'Mic',
    '녹화 공간': 'Recording space',
    'OBS 컴퓨터 부담': 'OBS computer load',
    'OBS 자막 화면': 'OBS caption page',
    '이 컴퓨터 저장 공간': 'Storage on this computer',
    'OBS 방송 연결': 'OBS stream connection',
    '⚠ 유료 글꼴(산돌·윤디자인 등)은 영상·방송에 쓰려면 사용 허락(영상용 라이선스)이 따로 필요한 경우가 많습니다. 올리기 전에 그 글꼴의 사용 범위를 확인하세요. 프로그램에 든 글꼴 13가지는 모두 무료(OFL)로 방송에 써도 됩니다.': '⚠ Paid fonts often need a separate license to be used in video or streaming. Check the font\'s terms before uploading. The 13 fonts included in this program are all free (OFL) for streaming.',
    '⤡ 크기': '⤡ Size',
    '그림 크기·자리를 마우스로 바꿉니다 (송출하지 않음)': 'Change the picture size and position with the mouse (does not go live)',
    '⤡ 그림 크기·자리': '⤡ Picture size & position',
    '꽉 차게': 'Fill',
    '원래대로': 'Reset',
    '끌어서 옮기기': 'Drag to move',
    '그림을 원래 크기로 되돌렸습니다': 'Picture size reset',
    '그림 크기·자리를 저장했습니다': 'Picture size & position saved',
    '이 장만 저장': 'Save this slide only',
    '🖼 줄인 그림 둘레 배경': '🖼 Background around a shrunk picture',
    '없음 (검정)': 'None (black)',
    '미디어 배경을 따로 띄우면 그것이 먼저 보입니다': 'A media background you send separately is shown first',
    '저장하지 못했습니다': 'Could not save',
    '그림의 모서리를 끌면 크기(비율 그대로 · Shift 를 누르면 자유롭게), 가운데를 끌면 자리가 바뀝니다. 저장하면 예배당 화면과 방송(그림 그대로 보낼 때)에 같이 적용됩니다.': 'Drag a corner to resize (keeps proportions · hold Shift for free resize), drag the middle to move. Saved size applies to the main screen and to the stream (when the picture is sent as is).',
    '끄기': 'Off',
    '바꾸지 못했습니다': 'Could not change it',
    '두루마리': 'Scroll', '📜 말씀 두루마리 보이기': '📜 Show scripture on a scroll',
    '말씀 배경': 'Scripture background', '📜 두루마리': '📜 Scroll', '기존 모양 (모양(테마) 배경)': 'Usual look (theme background)', '기존 모양': 'Usual look', '배경': 'Background',
    '모양(테마) 되돌리기는 운영 컴퓨터에서만 할 수 있습니다': 'Theme changes can only be undone on the operator computer',
    '되돌릴 것이 없습니다': 'Nothing to undo',
    '다시 할 것이 없습니다': 'Nothing to redo',
    '자료 복제': 'Duplicate item',
    '자료 지우기': 'Delete item',
    '자료 만들기': 'New item',
    '자료 고치기': 'Edit item',
    '예배 순서 지우기': 'Delete service',
    '예배 순서 만들기': 'New service',
    '예배 순서 고치기': 'Edit service',
    '자막 스타일': 'Caption style',
    '문구': 'Phrases',
    '모양(테마)': 'Theme',
    '자료 바꾸기': 'Change',
    '🔄 방송 자막이 멈췄거나 옛 화면일 때': '🔄 When the stream captions are frozen or out of date',
    '🔄 OBS 자막 새로고침': '🔄 Refresh OBS captions',
    '열려 있는 방송 자막 화면을 새로고침합니다. OBS를 라온예배송출보다 먼저 켜서 자막이 멈춰 있을 때는 아래': 'Refreshes the open stream caption pages. If OBS was started before Raon Worship Caster and the captions are stuck, turn on',
    '자동 새로고침': 'auto refresh',
    '을 켜 두세요.': ' below.',
    'OBS와 연결되면 자동으로 자막 새로고침 (OBS WebSocket)': 'Refresh captions automatically when OBS connects (OBS WebSocket)',
    '포트': 'Port',
    '비밀번호': 'Password',
    '저장됨 (바꿀 때만 입력)': 'Saved (type only to change)',
    'OBS 서버 비밀번호': 'OBS server password',
    '상태:': 'Status:',
    '꺼짐': 'Off',
    '✓ OBS와 연결됨': '✓ Connected to OBS',
    '새로고침한 자막 소스:': 'Refreshed caption sources:',
    '연결 안 됨': 'Not connected',
    '(10초마다 다시 시도)': '(retrying every 10 s)',
    'OBS 메뉴': 'In OBS, menu',
    '도구 → WebSocket 서버 설정': 'Tools → WebSocket Server Settings',
    'WebSocket 서버 사용': 'Enable WebSocket server',
    '체크 → [연결 정보 표시]의': '→ [Show Connect Info] →',
    '서버 비밀번호': 'Server Password',
    '를 위에 붙여 넣고 저장하세요. 이 프로그램의 자막 소스만 새로고침하고, 다른 소스·장면·방송은 건드리지 않습니다. (OBS 28 이상)': ': paste it above and save. Only the caption sources of this program are refreshed; other sources, scenes and the stream are not touched. (OBS 28 or later)',
    '열려 있는 자막 화면에 새로고침 신호를 보냈습니다': 'Sent a refresh signal to the open caption pages',
    'OBS에 이 프로그램의 자막 소스가 없습니다 (주소를 확인하세요)': 'OBS has no caption source for this program (check the address)',
    'OBS가 꺼져 있거나 OBS의 WebSocket 서버가 꺼져 있습니다': 'OBS or its WebSocket server is off',
    'OBS WebSocket 비밀번호가 틀립니다': 'Wrong OBS WebSocket password',
    'OBS WebSocket 비밀번호가 필요합니다': 'OBS WebSocket password needed',
    'OBS가 답하지 않습니다': 'OBS is not responding',
    'OBS와 연결이 끊겼습니다': 'Disconnected from OBS',
    'OBS와 연결되어 있지 않습니다': 'Not connected to OBS',
    '포트 번호가 이상합니다 (보통 4455)': 'Invalid port (usually 4455)',
    '📜 두루마리 배경': '📜 Scroll background',
    '📜 두루마리 자막 바': '📜 Scroll caption bar',
    '말씀을 펼친 두루마리 위에 (먹색 글자)': 'Scripture on an open scroll (dark ink text)',
    '자막 바를 펼친 두루마리 모양으로 (먹색 글자)': 'Caption bar shaped like an open scroll (dark ink text)',
    '그 모니터에 처음부터 전체화면으로 열립니다. 누르거나 F 키를 누를 필요가 없습니다.': 'Opens full screen on that monitor right away. No need to click or press F.',
    'JSON 성경 파일의 모양을 알아보지 못했습니다. 파일의 처음 몇 줄을 만든 사람에게 보내 주세요.': 'Could not recognize the layout of this JSON Bible file. Please send its first few lines to the developer.', 'F 키도 됩니다': 'The F key works too',
    '그 모니터에 전체화면으로 열립니다. 위에 바가 남아 있으면 그 화면을 한 번 누르세요 (F 키도 됩니다).': 'It opens full screen on that monitor. If a bar is still at the top, click that screen once (the F key works too).', '프롬프터': 'Prompter', '방송 자막(OBS)': 'Stream captions (OBS)',
    '대기': 'Standby', '● 송출 중': '● Live', '· 방송 자막 꺼짐': '· stream captions off', '· 검은 화면': '· black screen', '· 글자 지움': '· text cleared',
    '👤 사람 화면': '👤 Camera only', '(OBS 장면 전환)': '(OBS scene switch)',
    '✝ 라온예배송출 리모컨': '✝ Raon Worship Caster Remote', '라온예배송출 리모컨': 'Raon Worship Caster Remote', '운영 컴퓨터의': 'Enter the', '⚙︎ 설정 → 웹 편집기 PIN': '⚙︎ Settings → Web editor PIN',
    '을 넣으세요.': 'from the operator computer.', '휴대폰 리모컨이 꺼져 있습니다.': 'The phone remote is off.', '⚙︎ 설정 → 📱 휴대폰 리모컨': '⚙︎ Settings → 📱 Phone Remote',
    '을 켠 뒤 새로고침하세요.': 'on the operator computer, then reload.', '예배 순서': 'Service',
    '구절': 'Reference', '예배당 화면 (HDMI)': 'Main screen (HDMI)', '분류에 맞게 자동': 'Auto by category', '성찬': 'Communion', '배경': 'Background',
    '비우면 파일 이름': 'Empty = file name', '한국어': '한국어',
    '가사를 붙여넣으세요. 빈 줄이나 // 에서는 반드시 나뉩니다. 묶음 첫 줄에 #1절 · #후렴 · #브리지 처럼 쓰면 곡 구성 이름이 붙습니다.':
      'Paste lyrics. A blank line or // always starts a new slide.\nStart a group with #Verse1 · #Chorus · #Bridge to name it.',
    'PDF는 페이지마다, 사진(jpg·png)은 장마다 슬라이드가 됩니다. 사진은 나누지 않고 한 장 그대로 들어갑니다(화면 비율이 달라도 화면 안에 맞춰 보임). \'가져오는 방식\'은 PDF에만 쓰입니다. 「원본 그대로」는 나누지도 여백을 자르지도 않아 페이지 비율 그대로 나옵니다(문서·주보·워크북·PPT). 세로로 긴 악보는 「악보 — 위·아래 2칸」을 고르면 흰 여백을 자르고 나눠 TV에서 크게 보입니다(고른 것은 다음에도 기억합니다). 악보·그림 슬라이드는 유튜브(OBS)에도 화면 그대로 나갑니다. 예배당에만 보내려면 ✎ 편집 → 유튜브 방송 → \'보내지 않기\'.':
      "Each PDF page or photo (jpg, png) becomes a slide. Photos are never split and go in whole (fitted to the screen even if not 16:9). 'How to import' applies to PDFs only. 'As is' keeps every page exactly as it is, with no splitting or trimming (documents, bulletins, workbooks, PPTs). For tall scores choose 'Score — top / bottom halves' to trim white margins and split so they look bigger on the TV (your choice is remembered). Score and picture slides also go to YouTube (OBS) as they are; to keep one on the main screen only, use ✎ Edit → YouTube stream → \"Don't send\".",
    // ── 찬송가 ──
    '＋ 찬송가': '＋ Hymn', '찬송가 넣기': 'Add hymn', '장 번호 (예: 305)': 'Hymn number (e.g. 305)', '찾지 못했습니다': 'Not found',
    '찬송가 번호만 치면 바로 넣기 (찬송가 가사 파일을 ⚙︎ 설정에서 한 번 가져와야 함)': 'Type a hymn number to add it (import a hymnal lyrics file once in ⚙︎ Settings)',
    '찬송가 가사 파일을 먼저 가져오세요. ⚙︎ 설정 → 🎵 찬송가에서 한 번만 하면 됩니다.': 'Import a hymnal lyrics file first. Do it once in ⚙︎ Settings → 🎵 Hymns.',
    '찬송가 가사는 저작권이 있어 프로그램에 넣지 않았습니다. 교회가 가진 찬송가 가사 파일을 쓰세요.': "Hymn lyrics are copyrighted, so they are not included. Use your church's own hymnal lyrics file.",
    '🎵 찬송가': '🎵 Hymns', '아직 가져온 찬송가가 없습니다': 'No hymns imported yet', '찬송가 가사 파일 가져오기': 'Import hymnal lyrics file', '모두 지우기': 'Clear all',
    '찬송가 가사는 저작권이 있어 프로그램에 넣지 않았습니다. 교회가 가진 찬송가 가사 파일(.txt)을 한 번 가져오면 ＋ 찬송가에서 번호만 쳐서 바로 넣습니다.':
      "Hymn lyrics are copyrighted, so they are not included. Import your church's hymnal lyrics file (.txt) once, then add any hymn by number with ＋ Hymn.",
    '형식: 곡마다 "305장 제목" 줄로 시작하고, 절은 "1." "2.", 후렴은 "후렴" 줄로 나눕니다. UTF-8 또는 EUC-KR.':
      'Format: each hymn starts with a "305장 Title" line; verses start with "1." "2."; the refrain starts with a "후렴" line. UTF-8 or EUC-KR.',
    '형식: 곡마다 "305장" 또는 "305장 제목" 줄로 시작하고(제목은 없어도 됩니다), 절은 "1." "2.", 후렴은 "후렴" 줄로 나눕니다. 한 곡이 파일 하나씩이면 파일 이름에 장 번호만 있으면 됩니다(305장.txt · 305.txt). UTF-8 또는 EUC-KR.':
      'Format: each hymn starts with a "305장" or "305장 Title" line (the title is optional); verses start with "1." "2."; the refrain starts with a "후렴" line. If each hymn is its own file, the number in the file name is enough (305장.txt · 305.txt). UTF-8 or EUC-KR.',
    '📁 폴더째 가져오기': '📁 Import a whole folder', '여러 파일을 한꺼번에 골라도 됩니다 (⌘A / Ctrl+A)': 'You can pick many files at once (⌘A / Ctrl+A)',
    '한 곡이 파일 하나씩인 찬송가 모음 폴더 (파일 이름에 장 번호: 305장.txt)': 'A folder with one file per hymn (number in the file name: 305장.txt)',
    '찬송가 파일(.txt · .json)이 없습니다': 'No hymn files (.txt · .json)', '가져오는 중…': 'Importing…',
    '찬송가를 하나도 읽지 못했습니다. 파일 안에 "305장" 줄이 있거나, 파일 이름에 장 번호(예: 305장.txt)가 있어야 합니다.': 'No hymns could be read. Each file needs a "305장" line inside, or the hymn number in its file name (e.g. 305장.txt).',
    // ── 예배 순서 복제 ──
    '복제 — 똑같은 것을 바로 아래에 하나 더 (⌘C · ⌘V 도 됨)': 'Duplicate — add an identical copy right below (⌘C · ⌘V also work)',
    // ── 🎨 모양 (테마) ──
    '🎨 모양 (테마)': '🎨 Themes', '🎨 내 모양': '🎨 My themes', '기본 모양': 'Built-in themes', '새 찬양': 'New songs', '성경': 'Scripture', '교독문': 'Responsive reading', '광고': 'Notices',
    '교회에 맞는 모양(글꼴·색·배경)을 만들어 두면 자료마다 ✎ 편집 → 모양에서 고를 수 있습니다. 새로 넣을 때 처음부터 쓸 모양도 정해 두세요.':
      "Make themes (font, colors, background) for your church and pick them in each item's ✎ Edit → Theme. You can also set which theme new items start with.",
    '＋ 새 모양 만들기': '＋ New theme', '🎨 새 모양 만들기': '🎨 New theme', '🎨 모양 고치기': '🎨 Edit theme', '눌러서 고치기': 'Click to edit', '이 모양 지우기': 'Delete this theme',
    '시작할 모양': 'Start from', '글꼴': 'Font', '글자 크기': 'Text size', '줄 간격': 'Line spacing', '글자 색': 'Text color', '굵게': 'Bold', '그림자': 'Shadow',
    '☑ 여러 장 골라 남기기·지우기': '☑ Pick slides to keep or delete', '슬라이드를 여러 장 골라서, 고른 것만 남기거나 고른 것을 한 번에 지웁니다 (PPT·악보·사진)': 'Pick several slides, then keep only those or delete them at once (PPT, scores, photos)',
    '모두 고르기': 'Select all', '모두 풀기': 'Select none', '고른 것만 남기기': 'Keep selected', '고른 것 지우기': 'Delete selected', '그만': 'Done', '그림을 눌러 고릅니다': 'Click a picture to select it', '한 장은 남겨야 합니다': 'Keep at least one slide',
    '자료 검색 (제목·가사·내용)': 'Search (title, lyrics, text)', '찬양 자료실과 예배 순서의 모든 자료(말씀·문구·광고·PPT…)에서 찾습니다 · ⌘F': 'Searches the song library and every item in your services (scripture, text, notices, PPT…) · ⌘F', '지금 순서': 'This service',
    '첫 줄 제목': 'First line', '배경 순서를 바꿨습니다': 'Background order changed', '크기·자리': 'Size & place', '오른쪽 위 작게': 'Small, top right', '왼쪽 위 작게': 'Small, top left', '오른쪽 아래 작게': 'Small, bottom right', '왼쪽 아래 작게': 'Small, bottom left', '크기': 'Size', '예배당 화면에서 영상을 구석에 작게 띄우면 뒤로 슬라이드(가사·설교 PPT)가 그대로 보입니다. 방송·프롬프터는 화면 가득 그대로': 'Show the video small in a corner of the sanctuary screen so the slide (lyrics, sermon PPT) stays visible behind it. Stream and prompter stay full screen', '좌우 여백': 'Side margins', '가로 위치': 'Horizontal position', '세로 미세 조정': 'Vertical fine-tune', '화면 양옆을 비워 둡니다. 늘리면 그 안에서 줄이 바뀝니다 (큰 LED·가로로 긴 화면). 6%가 예전 그대로': 'Leaves space on both sides. Larger = lines wrap inside (big LED / very wide screens). 6% is the old default', '글자를 통째로 왼쪽(−)·오른쪽(+)으로 옮깁니다. 정렬(왼쪽·가운데·오른쪽)은 그 안에서 맞춥니다': 'Moves the text left (−) or right (+) as a whole. Alignment (left / center / right) applies inside', '고른 세로 위치(위·가운데·아래)에서 조금 올리거나(−) 내립니다(+)': 'Nudges the text up (−) or down (+) from the chosen vertical position (top / middle / bottom)', '첫 줄 크기': 'First line size', '나머지 줄 크기': 'Other lines size', '크게·다른 색으로': 'Larger, in another color', '성경 장절 색': 'Reference color', '배경 색': 'Background color',
    '움직이는 배경': 'Moving background', '배경 사진·영상': 'Background picture/video', '미디어에서 고르기': 'Choose from media', '예: 우리교회 말씀': 'e.g. Our sermon',
    '배경 사진·영상을 고르면 움직이는 배경 대신 깔립니다. 슬라이드에 따로 넣은 배경이 있으면 그것이 먼저입니다.': 'A background picture/video replaces the moving background. A background set on the slide itself comes first.',
    '모양 이름을 적어 주세요': 'Enter a theme name', '새로 넣을 때 쓸 모양을 바꿨습니다': 'Changed the theme for new items',
    '모양 이름표가 맞지 않습니다': 'Invalid theme id', '내 모양은 60개까지 만들 수 있습니다': 'You can make up to 60 themes', '없는 모양': 'Theme not found',
    '복제할 자료가 없습니다': 'Nothing to duplicate', '예배 순서가 없습니다': 'No service',
    '찬송가 가사 파일을 먼저 가져오세요 (⚙︎ 설정 → 찬송가)': 'Import a hymnal lyrics file first (⚙︎ Settings → Hymns)',
    '찬송가를 하나도 읽지 못했습니다. "305장 제목" 줄로 곡이 시작되는지 확인하세요.': 'No hymns could be read. Check that each hymn starts with a "305장 Title" line.',
    '가져온 찬송가 가사를 모두 지울까요?\n(자료실에 이미 넣은 찬송가는 남습니다)': 'Clear all imported hymn lyrics?\n(Hymns already added to the library stay)',
    // ── 유튜브 영상 ──
    '▶ 유튜브 영상': '▶ YouTube video', '유튜브 주소를 붙여 넣고 Enter': 'Paste a YouTube link and press Enter', '▶ 띄우기': '▶ Show',
    '최근': 'Recent', '끌어서 원하는 곳으로': 'Drag to jump', '처음부터': 'From the start', '10초 뒤로': 'Back 10 s', '10초 앞으로': 'Forward 10 s',
    '⏪ 10초': '⏪ 10 s', '10초 ⏩': '10 s ⏩', '⏸ 일시정지': '⏸ Pause', '▶ 재생': '▶ Play', '⏹ 끄기': '⏹ Stop', '영상 끄기 (화면에서 빼기)': 'Stop the video (take it off the screens)',
    '보이는 곳': 'Show on', '📺 예배당': '📺 Sanctuary', '🎥 유튜브 방송': '🎥 YouTube stream', '🎤 프롬프터': '🎤 Prompter', '소리': 'Sound',
    '예배당 화면에서': 'From the sanctuary screen', '방송(OBS)에서': 'From the stream (OBS)', '둘 다': 'Both', '소리 없음': 'No sound',
    '인터넷이 연결되어 있어야 합니다. 영상에 따라 광고가 나오거나, 다른 곳에서 틀 수 없게 막힌 영상도 있습니다.': 'Needs an internet connection. Some videos show ads, and some cannot be played outside YouTube.',
    '재생 중': 'Playing', '⚠ 틀 수 없는 영상': '⚠ Cannot play', '⚠ 예배당 화면에서 영상을 틀지 못했습니다': '⚠ The sanctuary screen could not play the video', '화면에서는 영상을 내렸습니다': 'It was taken off the screens', '유튜브 주소가 잘못되었습니다': 'The YouTube link is wrong', '이 화면에서 재생할 수 없는 영상입니다': 'This video cannot be played here', '없거나 비공개인 영상입니다': 'The video does not exist or is private', '이 영상은 다른 곳 재생이 허용되어 있는데 이 컴퓨터에서 막혔습니다 · 교회 인터넷의 유해 사이트 차단(유튜브 제한 모드)·보안 프로그램·브라우저 설정을 확인하세요 (휴대폰 핫스팟으로 바꿔 보면 알 수 있습니다)': 'This video allows playback on other sites, but this computer is blocked · Check the church internet filter (YouTube Restricted Mode), security software or browser settings (try a phone hotspot to tell)', '▶ 다시': '▶ Retry', '틀 수 없음': 'Cannot play', '지금 나가는 영상 조작': 'Control the video on screen', '유튜브 밖에서는 재생할 수 없는 영상입니다 (퍼가기 막힘·끝난 생방송 등)': 'This video cannot be played outside YouTube (embedding blocked, ended live stream, etc.)', '영상이 시작되지 않습니다 (끝난 생방송·연령 제한 영상 등)': 'The video does not start (ended live stream, age-restricted, etc.)', '영상 파일을 열 수 없습니다 (mp4 파일을 권합니다)': 'Cannot open the video file (mp4 recommended)', '알 수 없는 오류': 'Unknown error', '일시정지': 'Paused', '끝남': 'Ended', '유튜브 주소를 붙여 넣으세요': 'Paste a YouTube link', '유튜브 주소를 알아보지 못했습니다': 'Could not read that YouTube link',
    '유튜브 영상을 띄웠습니다': 'YouTube video is on', '⏮': '⏮',
    // ── 교독문 ──
    '＋ 교독문': '＋ Responsive reading', '교독문 넣기': 'Add responsive reading', '📖 교독문': '📖 Responsive readings',
    '교독문 번호·제목으로 찾아 바로 넣기 (교독문 파일을 ⚙︎ 설정에서 한 번 가져와야 함)': 'Find a responsive reading by number or title and add it (import a readings file once in ⚙︎ Settings)',
    '번호, 제목, 본문 한 줄 (예: 13, 시편 23, 목자)': 'Number, title or a line (e.g. 13, Psalm 23)',
    "번호만 치고 Enter면 바로 넣습니다. 2줄씩이면 한 화면에 인도자·회중 한 줄씩, '(다같이)' 부분은 따로 나옵니다.": "Type a number and press Enter to add it at once. With 2 lines per slide, each slide has one leader line and one congregation line; the '(다같이)' (all together) part gets its own slides.",
    "번호만 치고 Enter면 바로 넣습니다. 2줄씩이면 한 화면에 인도자·회중 한 줄씩, '(다같이)' 부분은 따로 나옵니다. 줄마다 인도자·회중·다같이 이름표와 색으로 구분됩니다 (⚙︎ 설정 → 📖 교독문에서 끄거나 색을 바꿈).": "Type a number and press Enter to add it at once. With 2 lines per slide, each slide has one leader line and one congregation line; the '(다같이)' (all together) part gets its own slides. Each line is marked Leader / People / All with a label and color (turn off or change colors in ⚙︎ Settings → 📖 Responsive readings).",
    '인도자': 'Leader', '회중': 'People', '다같이': 'All',
    '줄 앞에 인도자·회중·다같이 이름표': 'Leader / People / All label before each line', '줄마다 색 구분': 'Different color per reader', '회중 색': 'People color', '다같이 색': 'All color',
    '＋ 교독문으로 넣은 교독문을 인도자·회중·다같이로 나눠 보여 줍니다 (예배당 화면·방송 자막·프롬프터). 인도자 줄은 자막 글자 색 그대로입니다. 예전에 넣어 둔 교독문은 다시 넣으면 나뉩니다.': 'Responsive readings added with ＋ Responsive reading are shown split into Leader / People / All (sanctuary screen, stream captions, prompter). Leader lines keep the caption text color. Readings added before this update are split when you add them again.',
    '아직 가져온 교독문이 없습니다. ⚙︎ 설정 → 📖 교독문에서 교회가 가진 교독문 파일(.txt)을 한 번 가져오세요.': "No responsive readings imported yet. Import your church's readings file (.txt) once in ⚙︎ Settings → 📖 Responsive readings.",
    '아직 가져온 교독문이 없습니다. ⚙︎ 설정 → 📖 교독문에서 파일을 가져오세요.': 'No responsive readings imported yet. Import a file in ⚙︎ Settings → 📖 Responsive readings.',
    '찾지 못했습니다. 번호나 제목(예: 시편 23), 본문 한 줄로 찾아 보세요.': 'Not found. Try a number, a title (e.g. Psalm 23) or a line of the text.',
    '아직 가져온 교독문이 없습니다': 'No responsive readings imported yet', '교독문 파일 가져오기': 'Import readings file',
    '교독문은 성경 본문이라 저작권이 있어 프로그램에 넣지 않았습니다. 교회가 가진 교독문 파일(.txt)을 한 번 가져오면 ＋ 교독문에서 번호·제목으로 바로 넣습니다.':
      "Responsive readings are Bible text and copyrighted, so they are not included. Import your church's readings file (.txt) once, then add any reading by number or title with ＋ Responsive reading.",
    '형식: "1. 시편 1편"처럼 번호와 제목 줄로 시작하고, 그 아래 한 줄씩 번갈아 읽을 본문, 다 같이 읽는 부분 앞에는 "(다같이)" 줄. UTF-8 또는 EUC-KR.':
      'Format: each reading starts with a number and title line like "1. Psalm 1", then one line per turn; put a "(다같이)" line before the part read together. UTF-8 or EUC-KR.',
    '교독문 파일을 먼저 가져오세요 (⚙︎ 설정 → 📖 교독문)': 'Import a readings file first (⚙︎ Settings → 📖 Responsive readings)',
    '교독문을 하나도 읽지 못했습니다. "1. 시편 1편"처럼 번호와 제목 줄로 시작하는지 확인하세요.': 'No readings could be read. Check that each reading starts with a number and title line like "1. Psalm 1".',
    '가져온 교독문을 모두 지울까요?\n(예배 순서에 이미 넣은 교독문은 남습니다)': 'Clear all imported readings?\n(Readings already in a service stay)',
    // ── 배경 · 추가 그림 ──
    '🖼 배경': '🖼 Background', '🏞 추가 그림': '🏞 Extra picture', '바꾸기': 'Change', '넣기': 'Add',
    '슬라이드 뒤에 깔리는 배경': 'Background behind the slide', '배경 위에 따로 얹는 그림 (포스터·사진). 빼도 배경은 그대로': 'A picture placed over the background (poster, photo). Removing it keeps the background',
    // ── 로고 바탕 ──
    '바탕': 'Backdrop', '검은 바탕': 'Black', '지금 배경 위에 로고만': 'Logo only, over the current background',
    "'배경 위에 로고만'은 미디어 배경(영상·사진)을 그대로 두고 글자 대신 로고만 띄웁니다": "'Logo only' keeps the media background (video/photo) and shows just the logo instead of text",
    'jpg 로고는 네모난 바탕이 함께 보입니다. 로고만 보이게 하려면 배경이 투명한 png를 고르세요': 'A jpg logo shows its rectangular background. For the logo alone, choose a png with a transparent background',
    '교회 로고 그림을 고르면 위치·크기를 정할 수 있습니다. 로고만 깔끔하게 보이려면 배경이 투명한 png를 쓰세요 (jpg는 네모난 바탕이 함께 보입니다).':
      'Choose your church logo to set its position and size. For a clean logo, use a png with a transparent background (a jpg shows its rectangle).',
    // ── OBS 주소 ──
    '같은 컴퓨터의 OBS — 늘 이 주소 (추천)': 'OBS on this computer — always this address (recommended)',
    '다른 컴퓨터의 OBS — 공유기가 다시 켜져도 그대로': 'OBS on another computer — stays the same after the router restarts',
    '숫자 주소 — 공유기가 다시 켜지면 바뀔 수 있음': 'Number address — may change when the router restarts',
    // ── 휴대폰 리모컨 세팅 ──
    '세팅 방법': 'How to set up', '위 "휴대폰에서 자막 넘기기 허용"을 체크합니다.': 'Check "Allow advancing slides from a phone" above.',
    '휴대폰을 이 컴퓨터와 같은 와이파이에 연결합니다. (휴대폰 데이터로는 안 됩니다)': 'Connect the phone to the same Wi-Fi as this computer. (Mobile data will not work.)',
    '휴대폰 브라우저(사파리·크롬) 주소창에 아래 주소를 넣습니다.': "Enter the address below in the phone's browser (Safari, Chrome).",
    'PIN을 넣고 들어갑니다.': 'Enter the PIN.', 'PIN:': 'PIN:',
    '사파리 공유 단추(크롬은 ⋮) → "홈 화면에 추가"를 하면 다음부터 앱처럼 바로 열립니다.': 'Share (⋮ in Chrome) → "Add to Home Screen" to open it like an app next time.',
    '모든 휴대폰': 'Any phone', '아이폰 — 공유기가 다시 켜져도 그대로': 'iPhone — stays the same after the router restarts',
    '안 열리면: 같은 와이파이인지, 허용이 켜져 있는지 보세요. 공유기가 다시 켜지면 숫자 주소가 바뀌니 여기서 새 주소를 확인하세요.':
      "Not opening? Check the Wi-Fi and that it is allowed. The number address changes when the router restarts, so check the new one here.",
    '배경으로 저장할 수 있는 것은 영상(mp4·mov·webm)입니다': 'Only videos (mp4·mov·webm) can be saved as a background',
    '이 자료의 배경 영상을 뺐습니다': 'Removed this item\'s background video', '이 찬양의 배경 영상 빼기': 'Remove this item\'s background video',
    '이 찬양의 글자 슬라이드 뒤에 늘 깔리는 배경 영상': 'Background video always shown behind this item\'s text slides',
    '⚠️ 자료 파일을 되살렸습니다': '⚠️ Your data was restored', '저장된 자료 파일(db.json)이 깨져서 읽지 못했습니다.': 'The saved data file (db.json) was damaged and could not be read.',
    '되살릴 보관본이 없어 예시 자료로 시작했습니다.': 'No saved copy was found, so it started with sample data.',
    // 🎬 영상 자료 (예배 순서) · 멈춘 채 띄우기 · Delete 키
    '✋ 끌어서 정한 자리': '✋ Dragged position', '✋ 끌어서': '✋ Drag', '✋ 영상 크기·자리': '✋ Video size & position',
    '끌어서 옮기기 · 모서리를 끌면 크기': 'Drag to move · drag a corner to resize', '먼저 영상을 띄우세요': 'Show a video first',
    '영상 상자를 끌어서 옮기고, 모서리를 끌어 크기를 바꿉니다 (그림 크기 조절처럼)': 'Drag the video box to move it and drag a corner to resize (like picture resizing)',
    '가운데를 끌면 옮기고, 모서리를 끌면 크기가 바뀝니다(비율 그대로). 손을 떼면 바로 예배당 화면에 적용됩니다. 방송(OBS)·프롬프터는 화면 가득.': 'Drag the middle to move and a corner to resize (keeps the shape). It applies to the main screen as soon as you let go. Broadcast (OBS) and prompter stay full screen.',
    '✋ 영상 상자를 끌어서 옮기고, 모서리를 끌어 크기를 바꿉니다. 예배당 화면에서 이렇게 나옵니다(방송(OBS)·프롬프터는 화면 가득).': '✋ Drag the video box to move it, drag a corner to resize. This is how it looks on the main screen (broadcast (OBS) and prompter stay full screen).',
    "＋ 반주": "＋ Music", "반주": "Music", "＋ 반주 (예배 순서에 넣기)": "＋ Background music (add to the service)", "🎵 반주 고치기": "🎵 Edit background music", "대표기도·축도 뒤·통성기도 때 깔 반주 음악을 예배 순서에 넣기 — 누르면 화면은 그대로 두고 소리만 나옴": "Add background music for prayers to the service — clicking it plays sound only and leaves the screen as it is", "소리 파일": "Sound file", "🎵 소리 파일 고르기…": "🎵 Choose a sound file…", "소리 파일 올리기 (mp3·m4a·wav·aac)": "Upload a sound file (mp3·m4a·wav·aac)", "🎧 미리 듣기": "🎧 Preview", "⏹ 그만 듣기": "⏹ Stop preview", "이 컴퓨터에서만 들어 봅니다 (예배당에는 안 나감)": "Plays on this computer only (not in the sanctuary)", "반복": "Repeat", "🔁 끝나면 처음부터 다시 (통성기도처럼 길어질 때)": "🔁 Start over when it ends (for long prayer times)", "소리 크기": "Volume", "나오는 곳": "Plays on", "예배당 화면 창에서 (TV·스피커)": "Sanctuary screen window (TV · speakers)", "예배당에서": "Sanctuary", "🔁 반복": "🔁 Repeat", "▶ 틀기": "▶ Play", "⏸ 잠깐 멈춤": "⏸ Pause", "▶ 계속": "▶ Resume", "▶ 다시 크게": "▶ Full volume again", "⏹ 천천히 멈추기": "⏹ Fade out", "3초 동안 소리를 줄인 뒤 멈춥니다": "Fades out over 3 seconds, then stops", "끝나면 처음부터 다시": "Start over when it ends", "소리 파일을 고르세요": "Choose a sound file", "소리 파일을 고르세요 (없으면 ＋ 올리기)": "Choose a sound file (or ＋ Upload)", "소리 파일(mp3·m4a·wav·aac)만 올릴 수 있습니다": "Only sound files (mp3·m4a·wav·aac) can be uploaded", "예배 순서에 반주를 넣었습니다 — 예배 때 칸을 누르면 소리만 나옵니다": "Music added to the service — click its tile during worship to play sound only", "반주를 틀지 못했습니다. ✎ 편집에서 소리 파일을 다시 고르세요": "Could not play the music. Choose the sound file again in ✎ Edit", "누르면 화면은 그대로 두고 반주만 처음부터 틉니다. 다음 순서로 넘겨도 반주는 계속 나옵니다": "Click to play the music from the start without changing the screen. It keeps playing when you move on", "⚠ 소리 파일을 고르세요 (✎ 편집)": "⚠ Choose a sound file (✎ Edit)", "한 번": "Once", " — 줄이는 중…": " — fading…", " — 잠깐 멈춤": " — paused", "교회가 가진 음원을 쓰세요. 유튜브 생중계(방송)에 남의 음원을 내보내면 저작권 알림이 올 수 있어, 처음에는 예배당에서만 나오게 해 두었습니다.": "Use music your church owns. Sending others' music to the YouTube stream can trigger copyright claims, so by default it plays in the sanctuary only.", "예: 대표기도 반주": "e.g. Prayer music",
    '＋ 영상': '＋ Video', '＋ 영상 (예배 순서에 넣기)': '＋ Video (add to the service)', '🎬 영상 고치기': '🎬 Edit video',
    '설교 영상·광고 영상(유튜브·내 영상)을 예배 순서에 넣기 — 크기·자리를 미리 정해 두고, 누르면 멈춘 채로 나옴': 'Add a sermon or notice video (YouTube or your file) to the service — set size and position ahead; it appears paused when you click it',
    '유튜브 주소': 'YouTube URL', '📁 내 영상 (이 컴퓨터 파일, 인터넷 없이)': '📁 My video (file on this computer, no internet)',
    '유튜브 주소를 붙여 넣으세요 (끝에 ?t=90 이면 1분 30초부터)': 'Paste a YouTube URL (?t=90 at the end starts at 1:30)', '예: 설교 예화 영상': 'e.g. sermon illustration video',
    '설교 화면 (뒤로 보임)': 'Sermon screen (shows behind)', '예배당 화면에서 이렇게 나옵니다. 방송(OBS)·프롬프터는 화면 가득.': 'This is how it looks on the main screen. Broadcast (OBS) and prompter stay full screen.',
    '유튜브 방송(🎥)에 남의 영상을 내보내면 저작권 문제로 방송이 막힐 수 있습니다. 교회가 만든 영상·허락받은 영상을 쓰세요.': "Sending someone else's video to the YouTube broadcast (🎥) can get the stream blocked for copyright. Use videos your church made or has permission for.",
    '⏹ 영상 끄기': '⏹ Stop video', '📁 내 영상': '📁 My video', '유튜브': 'YouTube',
    '⚠ 영상을 고르세요 (✎ 편집)': '⚠ Choose a video (✎ Edit)', '이 영상을 띄우고 바로 재생합니다 (칸을 누르면 멈춘 채로 띄움)': 'Shows this video and plays it right away (clicking the card shows it paused)',
    '예배 순서에 영상을 넣었습니다 — 예배 때 칸을 누르면 멈춘 채로 나옵니다': 'Video added to the service — during worship, click its card and it appears paused',
    '내 영상을 고르세요 (없으면 ＋ 올리기)': 'Choose your video (or ＋ Upload)',
    '영상을 띄우지 못했습니다. ✎ 편집에서 영상을 다시 고르세요': 'Could not show the video. Choose it again in ✎ Edit',
    '멈춘 채로 띄웠습니다 — 크기·자리를 맞춘 뒤 ▶ 재생': 'Shown paused — set size and position, then ▶ Play', '멈춘 채로 띄웁니다. 크기·자리를 맞춘 뒤 ▶ 재생': 'Shows it paused. Set size and position, then ▶ Play',
    '올렸습니다. ▶ 띄우기를 누르세요': 'Uploaded. Press ▶ Show',
    '지울 슬라이드에 마우스를 올리고 Delete 키를 누르세요': 'Point at the slide to delete and press Delete', '곡 구성(1절·후렴 순서)을 쓰는 곡은 ✎ 편집에서 지우세요': 'For songs with an arrangement (verse · chorus order), delete in ✎ Edit',
    '마지막 한 장은 지울 수 없습니다. 자료를 빼려면 예배 순서에서 지우세요': 'The last slide cannot be deleted. Remove the item from the service instead', '지우지 못했습니다': 'Could not delete',
    '▶ 영상 (유튜브·내 영상)': '▶ Video (YouTube · my files)', '▶ 틀기': '▶ Play', '📁 내 영상 고르기…': '📁 Choose my video…',
    '틀 영상을 고르세요 (없으면 ＋ 로 올리기)': 'Choose a video (or add one with ＋)', '내 영상을 띄웠습니다': 'Playing your video', '영상을 틀지 못했습니다': 'Could not play the video',
    '올리는 중… (영상이 크면 시간이 걸립니다)': 'Uploading… (large videos take a while)', '올렸습니다. ▶ 틀기를 누르세요': 'Uploaded. Press ▶ Play',
    '영상 파일 올리기 (mp4·mov·webm)': 'Add a video file (mp4·mov·webm)', '🖼 미디어에 올린 영상 파일을 인터넷 없이 틉니다': 'Plays video files from 🖼 Media without the internet',
    '유튜브는 인터넷이 있어야 하고, 영상에 따라 광고가 나오거나 막힌 영상도 있습니다.': 'YouTube needs the internet; some videos show ads or are blocked.', '내 영상': 'My videos',
    '은 이 컴퓨터의 파일이라 인터넷 없이 안정적으로 나옵니다. 녹화본(방송)에 넣지 않으려면 보이는 곳에서 🎥 를 끄세요.': ' are files on this computer, so they play reliably without the internet. To keep a video out of the recording/stream, turn off 🎥 under Show on.',
    '⬆ 위에': '⬆ On top', '⏹ 그림 끄기': '⏹ Picture off', '화면 위에 띄우기 (배경·슬라이드는 그대로, ⏹ 그림 끄기로 뺌)': 'Show on top (background and slide stay; remove with ⏹ Picture off)',
    '⬆ 위에 띄운 그림만 빼기 (배경·슬라이드는 그대로)': 'Remove only the picture shown on top (background and slide stay)',
    '화면 위에 띄웠습니다 — ⏹ 그림 끄기로 뺍니다': 'Shown on top — remove it with ⏹ Picture off',
    '슬라이드 순서대로': 'Slide order', '지금 순서 (이름 없음)': 'Current order (unnamed)', '저장해 둔 부를 순서를 고릅니다': 'Choose a saved song order',
    '✎ 순서': '✎ Order', '부를 순서를 단추로 바꿉니다 (끌어서 옮기기·✕ 빼기·＋ 넣기)': 'Change the song order with buttons (drag to move, ✕ remove, ＋ add)',
    '부를 순서': 'Song order', '(비어 있음 = 슬라이드 순서대로)': '(empty = slide order)', '끌어서 순서를 옮깁니다': 'Drag to move', '맨 뒤에 넣습니다': 'Add at the end',
    '새 이름으로 저장': 'Save as new', '이 순서 지우기': 'Delete this order', '저장해 둔 이 순서를 목록에서 지웁니다 (슬라이드는 그대로)': 'Removes this saved order from the list (slides stay)',
    '슬라이드 순서대로 부릅니다': 'Using the slide order', '순서를 바꿨습니다': 'Order changed', '넣은 구성이 없습니다. ＋ 단추로 넣으세요': 'No sections yet. Add them with the ＋ buttons',
    '이 순서의 이름 (예: 주일 1부, 짧게)': 'Name for this order (e.g. Sunday 1st, Short)', '순서는 한 곡에 10개까지 저장합니다': 'Up to 10 orders per song',
    '🏷 곡 구성 붙이기': '🏷 Tag sections', '칸을 여러 개 골라 1절·후렴 같은 곡 구성 이름을 한 번에 붙입니다': 'Pick several slides and tag them as verse, chorus and so on at once',
    '칸을 눌러 고르세요 (Shift = 이어서 고르기)': 'Click slides to pick them (Shift = pick a range)', '직접…': 'Custom…', '이름 빼기': 'Remove tag',
    '고른 칸의 이름을 빼고 앞 묶음에 붙입니다': 'Removes the tag so the slides join the section before', '🔁 같은 가사 찾아 후렴으로': '🔁 Find repeated lyrics as chorus',
    '같은 가사가 여러 번 나오는 칸을 후렴으로, 그 사이 칸을 1절·2절…로 붙입니다': 'Tags repeated lyrics as chorus and the slides between them as verse 1, 2…',
    '여러 번 나오는 같은 가사가 없습니다': 'No repeated lyrics found', '같은 가사를 후렴으로 붙였습니다 — 확인하고 [저장]을 누르세요': 'Repeated lyrics tagged as chorus — check, then press [Save]',
    '곡 구성 이름 (예: 1절, 후렴, 간주)': 'Section name (e.g. Verse 1, Chorus, Interlude)', '곡 구성 이름을 모두 뺐습니다': 'Removed all section tags',
    '곡 구성': 'Sections', '곡 구성 바로가기 — 누르면 그 부분 첫 슬라이드가 바로 나갑니다': 'Section shortcuts — click to show the first slide of that part',
    '켜면 그림·악보·PPT가 나갈 때 유튜브에는 사람(카메라) 화면만 나갑니다. 예배당 TV에는 그림이 그대로 나갑니다': 'When on, YouTube shows only the camera while pictures, scores or PPT are on. The main TV still shows the picture',
    '유튜브에는 사람(카메라) 화면만 나갑니다 — 그림은 예배당 TV에만': 'YouTube shows only the camera — the picture stays on the main TV', '유튜브에 그림도 다시 나갑니다': 'Pictures go to YouTube again',
    '장 번호, 제목, 가사 한 줄 (예: 305, 나 같은 죄인)': 'Number, title or a lyric line (e.g. 305)', '찾기': 'Search', '찾는 중…': 'Searching…', '내 찬송가': 'My hymns', '장': 'No.',
    '번호만 치고 Enter면 바로 넣습니다. 처음 쓰는 찬송가는 제목이나 가사로 찾아 넣으면서 장 번호를 적어 두면, 다음부터 번호로 바로 나옵니다.':
      'Type a number and press Enter to add it. For a new hymn, search by title or lyrics and enter its number once; next time the number works.',
    '찬송가 장 번호 (적으면 다음부터 번호로 바로)': 'Hymn number (remembered for next time)',
    '찾지 못했습니다. 제목을 줄이거나 가사 한 줄을 넣어 보세요.': 'Nothing found. Try a shorter title or a lyric line.',
    '🖼 TV 그림 끄기': '🖼 TV pictures off', '켜면 그림·악보·사진이 예배당 TV에 나가지 않습니다 (글자 슬라이드는 그대로). 유튜브는 👤 사람 화면으로 따로': 'When on, pictures/scores/photos are not shown on the main TV (text slides stay). For YouTube use 👤 Camera only',
    '예배당 TV에 그림을 내보내지 않습니다 (글자는 그대로)': 'Pictures are not sent to the main TV (text stays)', '예배당 TV에 그림도 다시 나갑니다': 'Pictures go to the main TV again',
    '예배 시간': 'Service time', '▶ 예배 시작까지': '▶ Until service starts', '예배 시작': 'Service starts', '예배 시작까지': 'Until service starts', '예배 시간을 정하세요': 'Set the service time',
    "이 예배 순서의 시작 시각 — 바꾸면 '예배 시작까지' 타이머가 바로 시작됩니다": "Start time of this service — changing it starts the 'until service' timer right away",
    "타이머 '예배 시작까지'에 씁니다": "Used for the 'until service starts' timer",
    '까지 시작': 'Start until',
    '배경 위에 타이머만 (로고처럼)': 'Timer only, over the background (like the logo)', '🎥 유튜브에도': '🎥 Also on YouTube', '예배당 화면과 같은 타이머를 유튜브(OBS)에도': 'Show the same timer on YouTube (OBS) too',
    '1줄씩': '1 line', '2줄씩': '2 lines', '3줄씩': '3 lines', '4줄씩': '4 lines', '한 화면에 몇 줄씩 (바꾸면 기억합니다)': 'Lines per slide (remembered)',
    // ── 서버 안내 ──
    '송출 제어는 운영 랩탑에서만 가능합니다': 'Only the operator computer can do this', '송출 제어는 운영 노트북에서만 가능합니다': 'Only the operator computer can do this',
    '송출 조작은 운영 컴퓨터에서만 됩니다 (⚙︎ 설정에서 휴대폰 리모컨을 켜면 휴대폰에서도 됨)': 'Output controls work only on the operator computer (turn on the phone remote in ⚙︎ Settings to use a phone)',
    '다른 사이트에서 온 요청은 막혀 있습니다': 'Requests from other sites are blocked', '허용되지 않은 주소입니다': 'Address not allowed',
    '슬라이드 파일이 없습니다': 'Slide file not found',
    // ── 0.24: 왼쪽·오른쪽 여백 따로 · 슬라이드마다 정렬·글자 크기 · 그림 크기 % ──
    '왼쪽·오른쪽 따로': 'Left / right separately', '↔ 왼쪽 여백·오른쪽 여백을 따로 정하기': '↔ Set the left and right margins separately',
    '왼쪽 여백과 오른쪽 여백을 다르게 정합니다 (화면 한쪽에 무엇이 있을 때)': 'Sets different left and right margins (when something sits on one side of the screen)',
    '왼쪽 여백': 'Left margin', '오른쪽 여백': 'Right margin', '정렬 그대로': 'Align as set',
    '이 슬라이드만 가로 정렬을 바꿉니다 (예배당 화면)': 'Changes the alignment of this slide only (sanctuary screen)',
    '🔠 글자 크기': '🔠 Text size', '첫 줄': 'First line', '나머지 줄': 'Other lines',
    '이 슬라이드만 글자 크기를 바꿉니다 (100% = 그대로, 빈칸이면 자막 스타일대로)': 'Changes the text size of this slide only (100% = as is, empty = Caption Style)',
    '두 줄 이상일 때 첫 줄만 크기를 바꿉니다 (예: 대표기도) — 빈칸이면 그대로': 'With two or more lines, sizes the first line only (e.g. a title) — empty = as is',
    '두 줄 이상일 때 둘째 줄부터 크기를 바꿉니다 (예: 김민지 권사) — 빈칸이면 그대로': 'With two or more lines, sizes the second line onward (e.g. a name) — empty = as is',
    '직접': 'Exact', '크기를 숫자로 정확히 (예: 57) — 다른 자료의 그림과 똑같이 맞출 때': 'Type an exact size (e.g. 57) — to match a picture in another item',
    '⌨ 단축키': '⌨ Shortcuts', '단축키 안내 (? 키)': 'Keyboard shortcuts (? key)', '슬라이드 넘기기': 'Moving slides', '다음 슬라이드': 'Next slide', '이전 슬라이드': 'Previous slide', '고른 자료의 1~9번째 슬라이드로 바로': 'Jump to slide 1–9 of the selected item', '화면 끄기·켜기': 'Screens on / off', '검은 화면 (켜기·끄기)': 'Black screen (on / off)', '글자만 지우기 (배경은 남음)': 'Clear text only (background stays)', '로고 화면': 'Logo screen', '방송(유튜브) 자막 끄기·켜기': 'Broadcast (YouTube) captions off / on', '👤 사람 화면 — 그림·악보가 나갈 때 유튜브에는 카메라만': '👤 People view — YouTube shows only the camera while pictures or scores are up', '🖼 TV 그림 끄기 — 그림·악보를 예배당 TV에 안 띄움': '🖼 No pictures on TV — pictures and scores are not shown on the church TV', '예배당 글자 작게·크게': 'Church screen text smaller / larger', '방송 자막 글자 작게·크게': 'Broadcast caption text smaller / larger', '편집': 'Editing', '되돌리기': 'Undo', '다시 하기': 'Redo', '마우스를 올린 슬라이드 지우기 (칸 밖이면 지금 나가는 슬라이드)': 'Delete the slide under the mouse (or the live slide if the mouse is not on a card)', '예배 순서 항목 복사·붙여넣기': 'Copy / paste a service item', '빠른 찾기': 'Quick search', '이 단축키 안내': 'This shortcut list', '무선 프레젠터(넘기개)는 PageDown·PageUp 을 보내므로 그대로 됩니다.': 'Wireless presenters (clickers) send PageDown / PageUp, so they just work.', '글자 입력 칸에 커서가 있을 때는 한 글자 단축키가 눌리지 않습니다.': 'Single-letter shortcuts do not work while the cursor is in a text box.', '📺 예배당 화면·🎤 프롬프터 창에서는': 'In the 📺 main screen and 🎤 prompter windows, press', '키로 전체 화면을 켭니다.': 'for full screen.',
    '바 모양': 'Bar shape', '색 묶음': 'Color set', '강조 색': 'Accent color', '곡명·구절 글자와 바 모양의 선·블록·배지 색': 'Color of the song title / verse reference and the lines, blocks and badges of the bar shape', '🎨 바 모양 — 색은 🎨 자막 스타일의 방송 자막 색(바 색·강조 색)을 따릅니다': '🎨 Bar shape — colors follow the broadcast caption colors (bar and accent) in 🎨 Caption Style', '🎨 바 모양을 고를 수 있고, 색은 🎨 자막 스타일의 방송 자막 색을 따릅니다.': 'You can pick a 🎨 bar shape; colors follow the broadcast caption colors in 🎨 Caption Style.', '기본 상자': 'Basic box', '🎨 기본 상자': '🎨 Basic box', '캡슐': 'Capsule', '🎨 캡슐': '🎨 Capsule', '방송 사선': 'Broadcast slant', '🎨 방송 사선': '🎨 Broadcast slant', '✝ 배지': '✝ Badge', '🎨 ✝ 배지': '🎨 ✝ Badge', '밝은 바탕': 'Light', '🎨 밝은 바탕': '🎨 Light', '아래 선': 'Underline', '🎨 아래 선': '🎨 Underline', '테두리': 'Frame', '🎨 테두리': '🎨 Frame', '클래식 명조': 'Classic serif', '🎨 클래식 명조': '🎨 Classic serif', '아래 그라데이션': 'Bottom fade', '🎨 아래 그라데이션': '🎨 Bottom fade', '남색 · 금색 (처음 색)': 'Navy · gold (original)', '자주 · 금색': 'Plum · gold', '초록 · 연두': 'Green · lime', '검정 · 빨강': 'Black · red', '바다 · 하늘': 'Sea · sky', '보라 · 분홍': 'Purple · pink', '먹색 · 주황': 'Charcoal · orange',
    '빛의 커튼': 'Curtain of light', '안개 능선': 'Misty ridges', '비단 물결': 'Silk waves', '고요한 빛': 'Quiet light', '구름 하늘': 'Cloudy sky', '대림절 · 네 촛불': 'Advent · four candles', '성탄 · 눈 내리는 밤': 'Christmas · snowy night', '사순절 · 십자가 빛': 'Lent · light of the cross', '부활절 · 아침 햇살': 'Easter · morning sun', '성령강림 · 바람과 불꽃': 'Pentecost · wind and flame', '추수감사 · 황금 들녘': 'Thanksgiving · golden field',
  };
  // 숫자·이름이 들어가는 문장
  const RX = [
    [/^곡 구성을 붙였습니다 — (.+)$/, 'Sections tagged — $1'],
    [/^'(.+)' 순서로 바꿨습니다$/, "Switched to '$1'"], [/^'(.+)' 순서를 저장했습니다$/, "Saved '$1'"], [/^'(.+)' 순서를 지웠습니다$/, "Deleted '$1'"],
    [/^'(.+)'에 저장$/, "Save to '$1'"], [/^순서: (.+)$/, 'Order: $1'], [/^'(.+)' 순서가 이미 있습니다\. 바꿔 쓸까요\?$/, "'$1' already exists. Replace it?"],
    [/^저장해 둔 '(.+)' 순서를 지울까요\? \(슬라이드와 지금 부르는 순서는 그대로\)$/, "Delete the saved order '$1'? (Slides and the current order stay)"],
    [/^(\d+)번 슬라이드를 지웠습니다 — ⌘Z\(Ctrl\+Z\)로 되돌리기$/, 'Deleted slide $1 — ⌘Z (Ctrl+Z) to undo'], [/^숨긴 슬라이드를 지웠습니다 — ⌘Z\(Ctrl\+Z\)로 되돌리기$/, 'Deleted the hidden slide — ⌘Z (Ctrl+Z) to undo'],
    [/^(\d+)장 고름$/, '$1 selected'], [/^(\d+)장을 뺐습니다 — \[저장\]을 누르면 바뀝니다$/, 'Removed $1 slides — press [Save] to apply'],
    [/^찬양 (\d+)곡을 자료실에 넣었습니다$/, 'Added $1 songs to the library'],
    [/^같은 제목 (\d+)곡은 건너뜀$/, 'skipped $1 with the same title'], [/^가사 없는 (\d+)곡은 건너뜀$/, 'skipped $1 without lyrics'],
    [/^슬라이드 (\d+)장으로 나눴습니다$/, 'Split into $1 slides'], [/^슬라이드 (\d+)장을 가져왔습니다$/, 'Imported $1 slides'],
    [/^슬라이드 (\d+)장을 만들었습니다$/, 'Made $1 slides'], [/^HTML 슬라이드 (\d+)장을 가져왔습니다$/, 'Imported $1 HTML slides'],
    [/^'(.+)'을\(를\) 넣었습니다$/, "Added '$1'"], [/^'(.+)' 을\(를\) 삭제할까요\?$/, "Delete '$1'?"],
    [/^'(.+)'을\(를\) 순서에서 빼면 지워집니다\. 뺄까요\?\n\(찬양은 자료실에 남습니다\)$/, "'$1' will be deleted when removed from the service. Remove it?\n(Songs stay in the library)"],
    [/^'(.+)' 순서를 삭제할까요\?\n\(찬양은 자료실에 남고, 말씀·광고·문구는 함께 지워집니다\)$/, "Delete the service '$1'?\n(Songs stay in the library; scripture, notices and texts are deleted with it)"],
    [/^'(.+)' 파일을 삭제할까요\?\n삭제하면 되돌릴 수 없습니다\.([\s\S]*)$/, "Delete the file '$1'?\nThis cannot be undone.$2"],
    [/^'(.+)' 백업으로 되살릴까요\?\n지금 찬양·예배 순서·설정이 백업 내용으로 바뀝니다\.$/, "Restore from '$1'?\nCurrent songs, services and settings will be replaced."],
    [/^되살렸습니다 — 자료 (\d+)개, 예배 순서 (\d+)개, 파일 (\d+)개$/, 'Restored — $1 items, $2 services, $3 files'],
    [/^번역본 (\d+)개를 읽었습니다$/, 'Read $1 versions'], [/^'(.+)' (\d+)권을 읽었습니다$/, "Read '$1' ($2 books)"],
    [/^빠른 수정 — (.+)$/, 'Quick edit — $1'], [/^(.) 내 영상 ([\d:]+(?: \/ [\d:]+)?)$/, '$1 My video $2'], [/^⚠ (YouTube|내 영상) — 틀 수 없음$/, '⚠ Cannot play'], [/^숨김 (\d+)$/, 'Hidden $1'], [/^'(.+)'을\(를\) 순서에서 뺐습니다 · 자료실에 보관됨$/, "Removed '$1' from the order · kept in the library"], [/^📋 콘티 — (.*)$/, '📋 Setlist — $1'], [/^(.*) 콘티$/, '$1 setlist'],
    [/^🔔 새 버전 v([\d.]+)$/, '🔔 New version v$1'], [/^지금 v([\d.]+) → 새 버전 v([\d.]+)\. 받아서 앱\(폴더\)만 바꾸면 자료는 그대로 남습니다$/, 'You have v$1 → new v$2. Replace just the app (folder); your data stays.'],
    [/^글자 크기 ([\d.]+) \(기본 ([\d.]+)\)$/, 'Text size $1 (default $2)'], [/^보내는 중: ([\s\S]+)$/, 'Showing: $1'], [/^⏩ 자동 넘김 중 \((\d+)초\)$/, '⏩ Auto advancing ($1 s)'],
    [/^● 배경: (.+)$/, '● Background: $1'], [/^● 움직이는 배경: (.+)$/, (m, n) => '● Animated background: ' + (EN[n] || n)], [/^(.+) — 누르면 글자 뒤에 깔립니다$/, (m, n) => (EN[n] || n) + ' — click to put it behind the text'], [/^(.+) — 누르면 예배당 화면 배경으로$/, '$1 — click to use as the main-screen background'],
    [/^(.+)을 띄울 모니터$/, 'Monitor for $1'], [/^(.+)을 (\d+)번 모니터에 열었습니다$/, 'Opened $1 on monitor $2'], [/^(.+)을 (\d+)번 모니터에 전체화면으로 열었습니다$/, 'Opened $1 full screen on monitor $2'], [/^OBS에서 새로고침했습니다: (.+)$/, 'Refreshed in OBS: $1'], [/^↶ 되돌렸습니다: (.+)$/, '↶ Undone: $1'], [/^가로 (\d+)% · 세로 (\d+)%$/, 'Width $1% · Height $2%'], [/^모든 장에 같게 \((\d+)장\)$/, 'Same for all ($1 slides)'], [/^이 자료의 그림 장 (\d+)장 모두 같은 크기·자리로 저장합니다$/, 'Saves the same size & position on all $1 picture slides of this item'], [/^그림 (\d+)장 모두 같은 크기·자리로 저장했습니다$/, 'Saved the same size & position on all $1 pictures'], [/^그림 (\d+)장을 모두 원래 크기로 되돌렸습니다$/, 'Reset all $1 pictures to original size'], [/^🎨 자막 스타일 설정 따르기 \(지금: (두루마리|기존 모양)\)$/, (m, a) => `Follow 🎨 Caption style (now: ${a === '두루마리' ? 'scroll' : 'usual look'})`], [/^↷ 다시 했습니다: (.+)$/, '↷ Redone: $1'], [/^되돌리기: (.+) \(⌘Z\)$/, 'Undo: $1 (⌘Z)'], [/^다시 하기: (.+) \(⌘⇧Z\)$/, 'Redo: $1 (⌘⇧Z)'], [/^(.+)을 전체화면으로 열었습니다 \(풀기: 맥 ⌃⌘F · 윈도우 F11\)$/, 'Opened $1 full screen (exit: Mac ⌃⌘F · Windows F11)'], [/^OBS에 보내지 못했습니다: (.+)$/, 'Could not send to OBS: $1'],
    [/^올리는 중… (\d+)\/(\d+)$/, 'Uploading… $1/$2'], [/^(\d+)\/(\d+)곡$/, '$1/$2'], [/^검색된 (\d+)곡 가운데 (\d+)곡을 골랐습니다$/, '$2 of $1 found songs selected'], [/^(\d+)곡을 골랐습니다$/, '$1 songs selected'], [/^(\d+)곡을 지웠습니다$/, 'Deleted $1 songs'], [/^그림 만드는 중… (\d+)\/(\d+)$/, 'Making pictures… $1/$2'], [/^슬라이드 (\d+)장을 원본 모양 그대로 가져왔습니다$/, 'Imported $1 slides exactly like the original'], [/^(.+): (\d+)\/(\d+) 페이지 변환 중…$/, '$1: converting page $2/$3…'],
    [/^(.+): 곡 파일 모양이 아닙니다$/, '$1: not a song file'], [/^'(.+)' 가져오는 중…$/, "Importing '$1'…"],
    [/^잠시 후 다시 시도하세요 \((\d+)초\)$/, 'Try again in a moment ($1 s)'], [/^다음: ([\s\S]*)$/, 'Next: $1'], [/^모니터 (\d+)$/, 'Monitor $1'],
    [/^HTML 파일 (\d+)번째 장 · 아래 글은 프롬프터\(설교자 화면\)에만 보입니다$/, 'HTML file page $1 · the text below shows only on the prompter'],
    [/^폴더를 찾을 수 없습니다: (.+)$/, 'Folder not found: $1'],
    [/^(\d\d:\d\d) 예배 시작까지 타이머를 시작했습니다$/, 'Countdown to the $1 service started'],
    [/^가져온 교독문 (\d+)편$/, '$1 readings imported'], [/^교독문 (\d+)편을 가져왔습니다 \(모두 (\d+)편\)$/, 'Imported $1 readings ($2 in total)'],
    [/^교독문 (\d+)번이 가져온 파일에 없습니다$/, 'Reading $1 is not in the imported file'], [/^교독문 (\d+)번 '(.*)'을\(를\) 넣었습니다$/, "Added reading $1 '$2'"],
    [/^가져온 찬송가 (\d+)곡$/, '$1 hymns imported'], [/^찬송가 (\d+)곡을 가져왔습니다 \(모두 (\d+)곡\)$/, 'Imported $1 hymns ($2 in total)'],
    [/^찬송가 (\d+)곡을 가져왔습니다 \(모두 (\d+)곡\) · 못 읽은 파일 (\d+)개: (.*)$/, 'Imported $1 hymns ($2 in total) · $3 files could not be read: $4'],
    [/^'(.+)'을\(를\) 복제했습니다$/, "Duplicated '$1'"], [/^'(.+)' 복사 — ⌘V\(Ctrl\+V\)로 붙여넣기$/, "Copied '$1' — paste with ⌘V (Ctrl+V)"],
    [/^'(.+)' 모양을 저장했습니다$/, "Saved the theme '$1'"], [/^'(.+)' 모양을 지울까요\?\n이 모양을 쓰던 자료는 기본 모양으로 바뀝니다\.$/, "Delete the theme '$1'?\nItems using it go back to the default theme."],
    [/^찬송가 (\d+)장이 가져온 파일에 없습니다$/, 'Hymn $1 is not in the imported file'],
    [/^찬송가 (\d+)장은 아직 내 찬송가에 없습니다\. .*$/, 'Hymn $1 is not in your hymns yet. Search by title or lyrics and enter its number once; next time the number works.'],
    [/^(.*) \(개역개정이 있으면 자동 선택\)$/, '$1 (chosen automatically)'],
    [/^텍스트\(\.txt\): 한 줄에 한 절\. .*현재 번역본: ?(.*)$/s, 'Text (.txt): one verse per line, "Gen1:1 text…" or "Genesis[tab]1[tab]1[tab]text". UTF-8 or EUC-KR. JSON (.json): common layouts such as {"Gen1:1": "text"}, book → chapter → verse, or {"book", "chapter", "verse", "text"} per verse are recognized automatically. Current versions: $1'],
    [/^라온예배송출 v([\d.]+) · 만든 사람:$/, 'Raon Worship Caster v$1 · made by'],
  ];
  // 미얀마 자우기 안내 (여러 줄)
  EN['이 미얀마어 글은 옛 방식(자우기, Zawgyi)으로 쓴 것 같습니다.\n화면에서 글자 순서가 뒤섞여 보일 수 있습니다.\n\n휴대폰이나 인터넷의 "Zawgyi → Unicode" 변환기로 유니코드로 바꾼 뒤 다시 붙여넣어 주세요.\n(설명서 11장 참고)'] =
    'This Myanmar text looks like the old Zawgyi encoding.\nLetters may appear jumbled on screen.\n\nConvert it with a "Zawgyi → Unicode" converter and paste it again.';

  let lang = 'ko';
  const HAS_KO = /[가-힣]/;
  function t(s) {
    if (lang !== 'en' || s == null) return s;
    const str = String(s);
    let k = str.trim();
    if (!k || !HAS_KO.test(k)) return str;
    let v = EN[k];
    if (v == null) {   // HTML 안에서 줄이 바뀐 글: 공백 하나로
      const k2 = k.replace(/\s+/g, ' ');
      if (EN[k2] != null) { k = k2; v = EN[k2]; }
    }
    if (v == null) for (const [re, r] of RX) if (re.test(k)) { v = k.replace(re, r); break; }
    if (v == null && k.includes('\n')) {   // 여러 줄은 줄마다
      const parts = k.split('\n').map(l => (EN[l.trim()] ?? l));
      if (parts.join('\n') !== k) v = parts.join('\n');
    }
    if (v == null && k.includes(' · ')) {   // 'A · B' 꼴
      const parts = k.split(' · ').map(p => EN[p.trim()] ?? (RX.find(([re]) => re.test(p.trim())) ? t(p) : p));
      if (parts.join(' · ') !== k) v = parts.join(' · ');
    }
    if (v == null) return str;
    const lead = str.match(/^\s*/)[0], tail = str.match(/\s*$/)[0];
    return lead + v + tail;
  }
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE']);
  const skip = el => !el || SKIP.has(el.tagName) || el.closest?.('.wc-screen,[data-noi18n],[contenteditable]');
  const skipAttr = el => !el || el.closest?.('.wc-screen,[data-noi18n]');
  function apply(root) {
    if (lang !== 'en' || !root) return;
    if (root.nodeType === 3) { if (!skip(root.parentElement)) { const v = t(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; } return; }
    if (root.nodeType !== 1 || skipAttr(root)) return;
    for (const a of ['title', 'placeholder', 'aria-label']) {
      root.querySelectorAll?.(`[${a}]`).forEach(el => { if (!skipAttr(el)) { const v = t(el.getAttribute(a)); if (v !== el.getAttribute(a)) el.setAttribute(a, v); } });
      if (root.hasAttribute?.(a) && !skipAttr(root)) { const v = t(root.getAttribute(a)); if (v !== root.getAttribute(a)) root.setAttribute(a, v); }
    }
    if (skip(root)) return;   // 입력칸 안의 글(사용자 내용)은 그대로
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!HAS_KO.test(n.nodeValue) || skip(n.parentElement)) continue;
      const v = t(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v;
    }
  }
  let obs = null;
  function setLang(l) {
    lang = l === 'en' ? 'en' : 'ko';
    document.documentElement.lang = lang;
    if (lang !== 'en') return;
    document.title = t(document.title);
    apply(document.body);
    if (!obs && window.MutationObserver) {
      obs = new MutationObserver(list => {
        for (const m of list) {
          if (m.type === 'characterData') apply(m.target);
          else if (m.type === 'attributes') apply(m.target);
          else m.addedNodes.forEach(apply);
        }
      });
      obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder', 'aria-label'] });
    }
    // 알림 창 글도
    const A = window.alert.bind(window), C = window.confirm.bind(window), P = window.prompt.bind(window);
    window.alert = m => A(t(m)); window.confirm = m => C(t(m)); window.prompt = (m, d) => P(t(m), d);
  }
  window.I18N = { t, setLang, apply, get lang() { return lang; } };
})();
