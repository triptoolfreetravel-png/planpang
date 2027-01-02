'use strict';
// 장소 창·검색 목록·새 여행 날짜 수정(2027-01-02 요청 5가지) 검증.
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

// 일정에 이미 있는 장소 찾기 + "1일차 2번 · 16:00" 표시
const poiHelpers = vm.runInNewContext(
  slice('function poiMatchesPlace', 'function poiAlreadyAdded') +
  '\n({findPoiInItinerary, formatPoiAddedLabel});'
);
const days = [
  { label: '1일차', places: [{ name: '도톤보리', placeId: 'a', lat: 34.66, lng: 135.5 }, { name: '오사카성', placeId: 'b', lat: 34.68, lng: 135.52 }] },
  { label: '2일차', places: [{ name: '청수사', placeId: 'c', lat: 35.0, lng: 135.78 }] },
];

test('이미 일정에 있는 장소는 날짜와 순서를 찾는다', () => {
  const found = poiHelpers.findPoiInItinerary({ name: '오사카성', placeId: 'b', lat: 34.68, lng: 135.52 }, days);
  assert.equal(found.dayIndex, 0);
  assert.equal(found.index, 1);
  assert.equal(poiHelpers.formatPoiAddedLabel(found.dayIndex, found.index, '16:00'), '1일차 2번 · 16:00');
});

test('일정 핀을 눌러 연 경우 누른 날짜·순서를 먼저 쓴다', () => {
  const dupDays = [
    { places: [{ name: '같은곳', placeId: 'x', lat: 1, lng: 2 }] },
    { places: [{ name: '같은곳', placeId: 'x', lat: 1, lng: 2 }] },
  ];
  const found = poiHelpers.findPoiInItinerary({ name: '같은곳', placeId: 'x', lat: 1, lng: 2, _dayIndex: 1, _placeIndex: 0 }, dupDays);
  assert.equal(found.dayIndex, 1);
});

test('일정에 없는 장소는 찾지 못한다', () => {
  assert.equal(poiHelpers.findPoiInItinerary({ name: '없는곳', placeId: 'z', lat: 0, lng: 0 }, days), null);
});

test('이미 있는 장소 카드는 구글지도 버튼이 맨 위고 일정 추가 버튼이 없다', () => {
  const card = slice('function renderPoiCard', 'function closePoiCard');
  assert.ok(card.includes('poi-google-top'));
  assert.ok(card.indexOf('구글지도에서 보기') < card.indexOf('poi-added-info'));
  assert.ok(card.includes("addedPlace?'':`<a class=\"poi-detail-link\""));
});

test('장소를 추가하면 장소 창과 검색 목록을 닫고 검색 글자를 지운다', () => {
  const add = slice('function addPoiToItinerary', 'function addPoiToFood');
  assert.ok(add.includes('closeSearchResults();'));
  assert.ok(add.includes('closePoiCard();'));
  assert.ok(add.includes('autocompleteControllers.place.clear()'));
  assert.ok(!add.includes('renderPoiCard(poi);'));
  assert.ok(add.includes('selectedPlaceIndex=daysData[dayIndex].places.length-1'));
});

test('검색하면 자동완성 목록과 늦은 응답을 취소한다', () => {
  assert.ok(html.includes('cancelPending(){clearTimeout(ctrl.timer)'));
  const run = slice('function runPlaceSearch', '// ── 지도 POI 클릭 카드');
  assert.ok(run.includes('autocompleteControllers.place.cancelPending()'));
  const results = slice('function renderSearchResults', 'function highlightSearchMarker');
  assert.ok(results.includes('autocompleteControllers.place.cancelPending()'));
});

test('휴대폰 장소 창은 아래 창 자리에 뜬다', () => {
  assert.ok(html.includes('.poi-card{top:auto;bottom:10px;left:10px;right:10px;max-height:min(calc(var(--sheet-h,52%) - 20px),calc(52% - 20px));min-height:0}'));
});

// 새 여행 날짜: 오늘로 미리 채우지 않는다
const dateHelpers = vm.runInNewContext(
  slice('function isoDate', 'function openCalendar') +
  '\n({createTripDays, resolveCreateDatePick});'
);

test('날짜를 고르기 전에는 여행 일수가 0이다', () => {
  assert.equal(dateHelpers.createTripDays('', ''), 0);
  assert.equal(dateHelpers.createTripDays('2027-02-01', ''), 0);
  assert.equal(dateHelpers.createTripDays('', '2027-02-03'), 0);
  assert.equal(dateHelpers.createTripDays('2027-02-03', '2027-02-01'), 0);
  assert.equal(dateHelpers.createTripDays('2027-02-01', '2027-02-03'), 3);
});

test('출발일을 고르면 도착일을 이어서 고르게 하고, 도착일을 미리 채우지 않는다', () => {
  assert.deepEqual(
    { ...dateHelpers.resolveCreateDatePick('start', '2027-02-01', '', '') },
    { start: '2027-02-01', end: '', nextTarget: 'end' }
  );
  assert.deepEqual(
    { ...dateHelpers.resolveCreateDatePick('end', '2027-02-03', '2027-02-01', '') },
    { start: '2027-02-01', end: '2027-02-03', nextTarget: 'end' }
  );
});

test('이미 정한 기간은 출발일을 바꿔도 유지된다', () => {
  assert.deepEqual(
    { ...dateHelpers.resolveCreateDatePick('start', '2027-03-10', '2027-02-01', '2027-02-03') },
    { start: '2027-03-10', end: '2027-03-12', nextTarget: 'end' }
  );
});

test('새 여행 화면 날짜 칸은 비어 있고 날짜 없이는 만들 수 없다', () => {
  assert.ok(html.includes('id="startDateBtn" onclick="openCalendar(\'start\')">날짜 선택</button><input type="hidden" id="startDate" value="">'));
  assert.ok(html.includes('id="endDateBtn" onclick="openCalendar(\'end\')">날짜 선택</button><input type="hidden" id="endDate" value="">'));
  assert.ok(!html.includes('setDefaultTripDates'));
  assert.ok(html.includes('createBtn.disabled=!selectedCities.length||!d'));
  assert.ok(html.includes("if(!tripDays()){alert('여행 날짜를 골라주세요.');return;}"));
});
