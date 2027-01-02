'use strict';
// index.html 안의 요청 장소 해석 함수만 꺼내 검증한다.
// '공항이동만' 같은 이동 지시를 장소로 뽑으면 지도에서 못 찾았다며
// 모든 날짜 일정을 버리는 사고가 난다(2027-01-02 캡처).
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
const code = [
  slice('function normPlaceText', '// 꼭 가고 싶은 곳에 다른 도시명'),
  slice('// 요청 문맥 해석', '// 지점명에 들어간 도시명'),
  slice('// \'공항이동만\'', 'function parseAiExcludedEntry'),
  '({parseMustVisitItems,parseExtraRequestedPlaces,requestedAiItems,isMovementOnlyRequestName,parseAiRequestContext,aiRequestTextForDay,aiDayDirectiveFor})',
].join('\n');
const api = vm.runInNewContext(code);
const arr = v => [...v]; // vm 영역 배열을 이쪽 배열로 바꾼다

const captureRequest = [
  '첫날은 오사카에서 야경보고싶고',
  '두번째날은 교토당일치기여행하고싶어',
  '마지막날은 공항일정이 오후12시라',
  '숙소 - 공항이동만 넣어줘',
].join('\n');

test('캡처 요청에서 공항이동만을 장소로 뽑지 않는다', () => {
  for (const day of [1, 2, 3]) {
    assert.deepEqual(arr(api.requestedAiItems({ mustVisitText: '', extraRequest: captureRequest }, day, 3)),
      [], day + '일차');
  }
});

test('이동 지시 이름은 장소가 아니다', () => {
  for (const name of ['공항이동만', '공항이동', '숙소이동', '숙소-공항이동', '이동만']) {
    assert.equal(api.isMovementOnlyRequestName(name), true, name);
  }
  assert.deepEqual(arr(api.parseMustVisitItems('공항이동만')), []);
  assert.deepEqual(arr(api.parseExtraRequestedPlaces('숙소 - 공항이동만 넣어줘')), []);
});

test('날짜 지정 요청은 그 날짜에만 적용된다', () => {
  const text = '첫날은 도톤보리 넣어줘\n둘째날은 청수사 넣어줘\n마지막날은 공항이동만 넣어줘';
  assert.deepEqual(arr(api.parseExtraRequestedPlaces(text, 1, 3)), ['도톤보리']);
  assert.deepEqual(arr(api.parseExtraRequestedPlaces(text, 2, 3)), ['청수사']);
  assert.deepEqual(arr(api.parseExtraRequestedPlaces(text, 3, 3)), []);
});

test('날짜 지정 없는 실제 장소 요청은 그대로 뽑힌다', () => {
  assert.deepEqual(arr(api.parseExtraRequestedPlaces('청수사 넣어줘', 1, 3)), ['청수사']);
  assert.deepEqual(arr(api.requestedAiItems({ mustVisitText: '여우신사, 니넨자카', extraRequest: '' }, 2, 3)),
    ['여우신사', '니넨자카']);
});

test('요청을 날짜별 지시로 나눠 문맥을 파악한다', () => {
  const ctx = api.parseAiRequestContext(captureRequest, 3);
  assert.equal(ctx.hasDayMarkers, true);
  assert.match(ctx.days[1].text, /오사카에서 야경/);
  assert.ok(ctx.days[1].directives.includes('night-view'));
  assert.equal(ctx.days[1].emptyOnly, false);
  assert.match(ctx.days[2].text, /교토당일치기/);
  assert.ok(ctx.days[2].directives.includes('day-trip'));
  // 마지막날 공항이동만은 장소가 아니라 비우는 지시다.
  assert.equal(ctx.days[3].movementOnly, true);
  assert.equal(ctx.days[3].emptyOnly, true);
  assert.equal(api.aiDayDirectiveFor(captureRequest, 3, 3).emptyOnly, true);
});

test('오늘 지시만 추려 다른 날짜 지시가 섞이지 않는다', () => {
  const day1 = api.aiRequestTextForDay(captureRequest, 1, 3);
  assert.match(day1, /야경/);
  assert.doesNotMatch(day1, /교토|공항이동/);
  const day2 = api.aiRequestTextForDay(captureRequest, 2, 3);
  assert.match(day2, /교토/);
  assert.doesNotMatch(day2, /야경|공항이동/);
});

test('이동만인 날에는 꼭 갈 곳도 그날 필수로 세지 않는다', () => {
  assert.deepEqual(
    arr(api.requestedAiItems({ mustVisitText: '청수사', extraRequest: captureRequest }, 3, 3)), []);
  assert.deepEqual(
    arr(api.requestedAiItems({ mustVisitText: '청수사', extraRequest: captureRequest }, 2, 3)), ['청수사']);
});

test('날짜 지정 없는 요청은 공통 지시로 그대로 쓴다', () => {
  assert.equal(api.aiRequestTextForDay('야경 보고 싶어', 1, 3), '야경 보고 싶어');
  assert.equal(api.aiDayDirectiveFor('야경 보고 싶어', 1, 3).emptyOnly, false);
});

test('모바일 두 줄 방지 CSS가 있다', () => {
  assert.match(html, /#aiExistingGrid \.city,#aiStyleGrid \.city\{[^}]*white-space:nowrap/);
  assert.match(html, /\.explore-booking-links\.providers \.provider-name b\{[^}]*white-space:nowrap/);
});
