'use strict';
// index.html 안의 본도시 판정 함수만 꺼내 검증한다.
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
  "const CITY_CENTERS={'오사카':{lat:34.6937,lng:135.5023},'교토':{lat:35.0116,lng:135.7681},'나라':{lat:34.6851,lng:135.8048},'고베':{lat:34.6901,lng:135.1956},'히메지':{lat:34.8151,lng:134.6853},'우지':{lat:34.8845,lng:135.7999}};",
  'function aiDistanceKm(a,b){if(!a||!b||!Number.isFinite(a.lat)||!Number.isFinite(b.lat))return 0;return Math.hypot((a.lat-b.lat)*111,(a.lng-b.lng)*111*Math.cos(a.lat*Math.PI/180));}',
  slice('const AI_PLACE_ALIASES={', 'function isOtherCityMustItem'),
  slice('const AI_PLACE_HOME_CITY={', '// 날짜별 테마·요청 절 도시 판정'),
  slice('const MUST_CATEGORY_RULES=[', 'function aiDistanceKm'),
  '({aiPlaceHomeCity,aiPlaceBaseCity,placeHomeCityMismatch,mustItemRepresented})',
].join('\n');
const api = vm.runInNewContext(code);
const osaka = { name: '오사카' };
const kyotoKiyomizu = { name: '기요미즈데라', lat: 34.9949, lng: 135.7850 };
const osakaKiyomizu = { name: '기요미즈데라', lat: 34.6525, lng: 135.5063 };

test('오사카 날짜 + 청수사 요청은 교토가 기준 도시다', () => {
  const base = api.aiPlaceBaseCity(
    { name: '청수사', mustVisit: true, mustVisitFor: '청수사', themeCity: '오사카', requestCity: '오사카' }, osaka);
  assert.equal(base.city, '교토');
  assert.equal(base.source, 'file');
});

test('Kiyomizu-dera 영문 이름도 교토로 알아본다', () => {
  assert.equal(api.aiPlaceHomeCity({ name: 'Kiyomizu-dera' }, osaka), '교토');
  assert.equal(api.aiPlaceBaseCity({ name: 'Kiyomizu-dera', themeCity: '오사카' }, osaka).city, '교토');
});

test('清水寺 일본어 이름도 교토로 알아본다', () => {
  assert.equal(api.aiPlaceHomeCity({ name: '清水寺' }, osaka), '교토');
});

test('오사카 장소 ID로 확정된 좌표는 본도시 밖이라 버려진다', () => {
  // 직접 ID 조회 결과에 같은 검사를 적용하는 기준: 오사카 좌표는 교토 30km 밖이다.
  assert.equal(api.placeHomeCityMismatch(osakaKiyomizu, osaka), true);
  assert.equal(api.placeHomeCityMismatch(kyotoKiyomizu, osaka), false);
  assert.match(html, /장소 ID로 바로 조회해도 이름 검색과 같은 검사를 거친다/);
});

test('기존 오사카 카드는 반영된 것으로 세지 않는다', () => {
  assert.equal(api.mustItemRepresented('청수사', [osakaKiyomizu], osaka), false);
  assert.equal(api.mustItemRepresented('청수사', [kyotoKiyomizu], osaka), true);
  assert.equal(api.mustItemRepresented('Kiyomizu-dera', [{ name: '清水寺', ...kyotoKiyomizu }], osaka), true);
});
