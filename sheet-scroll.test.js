'use strict';
// index.html 안의 시트 드래그 판정 함수만 꺼내 검증한다.
// 중단(52%)에서 일정카드 스크롤이 안 되고 끝까지 올려야만 되던 문제(2027-01-02 지적).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
function slice(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return html.slice(a, b);
}
const decide = vm.runInNewContext(
  slice('function sheetFlickDecision', 'window.__rpSheetFlickDecision') + '\nsheetFlickDecision;'
);
// dy<0: 손가락을 위로(다음 카드 보기), dy>0: 아래로(이전 카드 보기)
const mid = { ratio: 52, dx: 0, atTop: false, atBottom: false, canScroll: true };

test('중단에서는 카드 드래그가 목록 스크롤로 간다', () => {
  assert.equal(decide({ ...mid, dy: -40 }), 'scroll');
  assert.equal(decide({ ...mid, dy: 40 }), 'scroll');
  assert.equal(decide({ ...mid, dy: -40, atTop: true }), 'scroll');
});

test('중단에서 목록 맨 위를 아래로 끌 때만 시트가 내려간다', () => {
  assert.equal(decide({ ...mid, dy: 40, atTop: true }), 'lower');
});

test('중단에서 목록 맨 아래를 위로 끌거나 스크롤할 내용이 없으면 시트가 올라간다', () => {
  assert.equal(decide({ ...mid, dy: -40, atBottom: true }), 'raise');
  assert.equal(decide({ ...mid, dy: -40, canScroll: false, atTop: true, atBottom: true }), 'raise');
  assert.equal(decide({ ...mid, dy: 40, canScroll: false, atTop: true, atBottom: true }), 'lower');
});

test('상단에서도 스크롤이 우선이고 맨 위에서만 내려간다', () => {
  const top = { ...mid, ratio: 85 };
  assert.equal(decide({ ...top, dy: -40 }), 'scroll');
  assert.equal(decide({ ...top, dy: 40 }), 'scroll');
  assert.equal(decide({ ...top, dy: 40, atTop: true }), 'lower');
});

test('하단에서는 기존처럼 카드 드래그로 시트를 올리고 내린다', () => {
  const bottom = { ...mid, ratio: 25 };
  assert.equal(decide({ ...bottom, dy: -40 }), 'raise');
  assert.equal(decide({ ...bottom, dy: 40 }), 'lower');
});

test('작은 움직임과 가로 이동은 판정하지 않는다', () => {
  assert.equal(decide({ ...mid, dy: 2 }), 'wait');
  assert.equal(decide({ ...mid, dy: -10, dx: 40 }), 'ignore');
});

const padHeight = vm.runInNewContext(
  slice('function mapSheetPadHeight', '// 창에 가려지지 않는 지도 영역') + '\nmapSheetPadHeight;'
);

test('시트 상단(85%)에서는 지도 맞춤이 중단(52%) 배경 그대로다', () => {
  // 끝까지 올리면 보이는 지도 띠에 핀을 다 넣으려 일본 전체까지 축소되던 문제(2027-01-02 지적).
  const mapH = 800;
  assert.equal(padHeight(800 * 0.25, mapH), 200);
  assert.equal(padHeight(800 * 0.52, mapH), 416);
  assert.equal(padHeight(800 * 0.85, mapH), padHeight(800 * 0.52, mapH));
});

const shouldRefit = vm.runInNewContext(
  slice('function shouldRefitMapForSheet', 'function scheduleMapRefit') + '\nshouldRefitMapForSheet;'
);

test('중단에서 다른 곳으로 옮긴 지도는 상단까지 올렸다 내려도 그대로 둔다', () => {
  // 중단에서 핀 아닌 곳을 찍어 본 뒤 상단→중단으로 돌아오면 핀 쪽으로 복귀하던 문제(2027-01-02 결정).
  assert.equal(shouldRefit(52, 85, true), false);
  assert.equal(shouldRefit(85, 52, true), false);
  assert.equal(shouldRefit(52, 25, true), false);
});

test('옮기지 않은 지도는 중단과 상단 사이에서는 다시 맞추지 않고, 하단을 오갈 때만 맞춘다', () => {
  assert.equal(shouldRefit(52, 85, false), false);
  assert.equal(shouldRefit(85, 52, false), false);
  assert.equal(shouldRefit(25, 52, false), true);
  assert.equal(shouldRefit(52, 25, false), true);
  assert.equal(shouldRefit(85, 25, false), true);
});

test('사용자가 지도를 옮기면 표시가 남고, 날짜를 바꾸는 맞춤 뒤에는 풀린다', () => {
  assert.match(html, /gmap\.addListener\('dragstart'.*mapUserMoved=true/);
  assert.match(html, /mapOverview=false;mapUserMoved=true;/);
  assert.match(html, /scheduleMapRefit\(\{fromRatio,toRatio:target\}\)/);
});

test('중단에서는 브라우저 기본 스크롤을 막는 클래스가 붙지 않는다', () => {
  // sheet-raise-mode(touch-action:none)는 하단 단계에서만 켜져야 한다.
  assert.match(html, /const raiseMode=sheetRatio<38\.5&&/);
  assert.doesNotMatch(html, /const raiseMode=sheetRatio<84/);
});
