// ⭕ 사람 원 장면 자동 만들기: OBS 에 '라온 사람 원' 장면을 만들어 카메라를 원 자리에 작게 놓음
// - 평소 장면은 읽기만 함. 카메라·자막·소리 소스는 '기존 소스'를 그대로 새 장면에도 넣음 (복사본을 만들지 않음)
// - 우리가 만든 장면이 아닌데 이름이 같으면 건드리지 않음
const { isOurOverlay } = require('./obsws');

const SCENE = '라온 사람 원';
const CAMERA_KIND = /av_capture|avcapture|dshow_input|v4l2|decklink|macos-capture-card|ndi/i;
const AUDIO_KIND = /coreaudio|wasapi|pulse|alsa|jack|audio_(input|output)|sck_audio/i;
const clamp = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
const clean = o => ({ camera: String(o?.camera || '').slice(0, 200), zoom: clamp(o?.zoom, 1, 4, 1), dx: clamp(o?.dx, -1, 1, 0), dy: clamp(o?.dy, -1, 1, 0) });

// 원의 자리 (render.js 의 .wc-circ 와 같은 셈) — W×H 는 16:9 자막 화면
function circleIn(W, H, size, pos) {
  const R = size / 200 * H, v = pos[0], h = pos[1];
  return { R, cx: h === 'r' ? 0.97 * W - R : 0.03 * W + R, cy: v === 't' ? 0.04 * H + R : v === 'm' ? H / 2 : 0.96 * H - R };
}

const listOf = async (req, sceneName) => (await req('GetSceneItemList', { sceneName })).sceneItems || [];
const scenesOf = async req => { const r = await req('GetSceneList'); return { names: (r.scenes || []).map(s => s.sceneName), current: r.currentProgramSceneName }; };

// 평소 장면에서 카메라로 고를 수 있는 것 (자막 브라우저·소리 소스는 뺌)
async function cameras(req, base) {
  const { names, current } = await scenesOf(req);
  const b = base ? (names.includes(base) ? base : '') : current !== SCENE ? current : '';
  if (!b) return { base: '', list: [] };
  const list = (await listOf(req, b)).filter(i => i.inputKind !== 'browser_source' && !AUDIO_KIND.test(i.inputKind || ''))
    .map(i => ({ name: i.sourceName, likely: CAMERA_KIND.test(i.inputKind || '') }));
  return { base: b, list };
}

async function findOverlay(req, port) {
  const { inputs = [] } = await req('GetInputList', { inputKind: 'browser_source' });
  for (const i of inputs) {
    const { inputSettings = {} } = await req('GetInputSettings', { inputName: i.inputName }).catch(() => ({}));
    if (isOurOverlay(inputSettings.url, port)) return i.inputName;
  }
  return '';
}

// 장면을 만들거나(처음) 자리·크기만 다시 맞춤(다음부터) → { base, scene, camera }
// ours: 이 장면을 우리가 만든 적이 있음 · mine: 그 장면에 우리가 넣은 소스 이름 (사용자가 더 넣은 것은 지우지 않음) · onCreate: 장면을 만든 직후
async function build(req, { base, camera, zoom, dx, dy, size, pos, port, ours, mine = [], onCreate = () => {} }) {
  const { names, current } = await scenesOf(req);
  if (base && !names.includes(base)) throw new Error(`OBS 에 평소 장면 「${base}」이(가) 없습니다 — 평소 장면을 다시 골라 주세요`);
  const b = base || current;   // 평소 장면을 안 정했을 때만 지금 켜져 있는 장면
  if (!b || b === SCENE) throw new Error('평소 장면을 먼저 고르고 [장면 저장]을 눌러 주세요');
  if (names.includes(SCENE) && !ours) throw new Error(`OBS 에 「${SCENE}」 장면이 이미 있습니다 — 그 장면의 이름을 바꾸거나 지운 뒤 다시 눌러 주세요`);
  const overlay = await findOverlay(req, port);
  if (!overlay) throw new Error('OBS 에서 이 프로그램의 자막 브라우저 소스를 찾지 못했습니다 — 먼저 자막 주소를 OBS 에 넣어 주세요');
  const baseItems = await listOf(req, b), cam = (await cameras(req, b)).list;
  const camName = cam.some(c => c.name === camera) ? camera : camera ? '' : (cam.find(c => c.likely) || (cam.length === 1 ? cam[0] : null))?.name;
  if (!camName) throw new Error(camera ? `평소 장면에 「${camera}」 소스가 없습니다 — 카메라를 다시 골라 주세요` : '카메라 소스를 골라 주세요');
  const sounds = baseItems.filter(i => AUDIO_KIND.test(i.inputKind || '') && i.sceneItemEnabled !== false).map(i => i.sourceName);
  const want = [camName, ...sounds, overlay];   // 아래에서 위 순서
  // 카메라가 들어오는지 장면을 만들기 전에 확인
  const camItem = baseItems.find(i => i.sourceName === camName);
  const src = (await req('GetSceneItemTransform', { sceneName: b, sceneItemId: camItem.sceneItemId })).sceneItemTransform || {};
  if (!src.sourceWidth || !src.sourceHeight) throw new Error(`「${camName}」 화면이 OBS 에 안 들어오고 있습니다 — 카메라를 켜고 다시 눌러 주세요`);
  if (!names.includes(SCENE)) { await req('CreateScene', { sceneName: SCENE }); onCreate(); }
  const have = await listOf(req, SCENE), ids = new Map();
  for (const i of have) {
    if (want.includes(i.sourceName) && !ids.has(i.sourceName)) ids.set(i.sourceName, i.sceneItemId);
    else if (mine.includes(i.sourceName)) await req('RemoveSceneItem', { sceneName: SCENE, sceneItemId: i.sceneItemId });   // 우리가 넣었던 옛 것만
  }
  for (const n of want) if (!ids.has(n)) ids.set(n, (await req('CreateSceneItem', { sceneName: SCENE, sourceName: n, sceneItemEnabled: true })).sceneItemId);
  const total = (await listOf(req, SCENE)).length;   // 카메라는 맨 아래, 자막은 맨 위
  await req('SetSceneItemIndex', { sceneName: SCENE, sceneItemId: ids.get(camName), sceneItemIndex: 0 });
  await req('SetSceneItemIndex', { sceneName: SCENE, sceneItemId: ids.get(overlay), sceneItemIndex: total - 1 });

  const { baseWidth: cw, baseHeight: ch } = await req('GetVideoSettings');
  const get = async n => (await req('GetSceneItemTransform', { sceneName: SCENE, sceneItemId: ids.get(n) })).sceneItemTransform || {};
  const set = (n, t) => req('SetSceneItemTransform', { sceneName: SCENE, sceneItemId: ids.get(n), sceneItemTransform: t });
  const flat = { rotation: 0, cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0, boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0 };
  // 자막: 화면에 꽉 차게
  await set(overlay, { ...flat, positionX: 0, positionY: 0, alignment: 5, boundsWidth: cw, boundsHeight: ch });
  const o = await get(overlay), sw = o.sourceWidth || cw, sh = o.sourceHeight || ch;
  const k = Math.min(cw / sw, ch / sh), W = Math.min(sw, sh * 16 / 9), H = W * 9 / 16;
  const c = circleIn(W, H, size, pos);
  const cx = (cw - sw * k) / 2 + ((sw - W) / 2 + c.cx) * k, cy = (ch - sh * k) / 2 + ((sh - H) / 2 + c.cy) * k, D = 2 * c.R * k * 1.01;
  // 카메라: 정사각형으로 잘라 원 자리에
  const t = await get(camName), vw = t.sourceWidth, vh = t.sourceHeight;
  if (!vw || !vh) throw new Error(`「${camName}」 화면이 OBS 에 안 들어오고 있습니다 — 카메라를 켜고 다시 눌러 주세요`);
  const side = Math.floor(Math.min(vw, vh) / zoom), left = Math.round((vw - side) / 2 * (1 + dx)), top = Math.round((vh - side) / 2 * (1 + dy));
  await set(camName, { ...flat, positionX: cx, positionY: cy, alignment: 0, boundsWidth: D, boundsHeight: D,
    cropLeft: left, cropRight: vw - side - left, cropTop: top, cropBottom: vh - side - top });
  return { base: b, scene: SCENE, camera: camName, items: want };
}

module.exports = { SCENE, build, cameras, circleIn, clean };
