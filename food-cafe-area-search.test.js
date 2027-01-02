'use strict';
// 맛집·카페가 보이는 지도 안에서 퍼지게 추천되고,
// 지도를 옮기면 이 지역에서 다시 검색할 수 있는지 검증.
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
const helpers = vm.runInNewContext(
  slice('function haversineMeters', 'function clearSearchMarkers') +
    slice('function foodQualityScore', 'function filterFoodCategoryPairs') +
    '\n({haversineMeters,categorySearchRadiusFromVisible,searchAreaButtonShouldShow,spreadCategoryPairs});',
  {}
);

test('검색 반경은 보이는 지도 크기를 따르고 너무 작거나 크지 않다', () => {
  // 가로 4km·세로 6km 지도에서 아래 절반이 시트에 가려진 경우
  const radius = helpers.categorySearchRadiusFromVisible(4000, 6000, 0.9, 0.5);
  assert.ok(radius > 2000 && radius < 2600, String(radius));
  assert.equal(helpers.categorySearchRadiusFromVisible(200, 200, 1, 1), 600);
  assert.equal(helpers.categorySearchRadiusFromVisible(60000, 60000, 1, 1), 10000);
});

test('핀은 가까운 곳만 몰리지 않고 지도 안에 퍼지게 고른다', () => {
  // 중심 근처에 몰린 10곳과 사방으로 퍼진 10곳. 품질은 몰린 쪽이 조금 높다.
  const center = { lat: 34.6937, lng: 135.5023 };
  const mk = (dLat, dLng, reviews, type) => ({
    item: {
      lat: center.lat + dLat, lng: center.lng + dLng,
      rating: 4.6, userRatingCount: reviews, dist: 500, primaryType: type || 'restaurant',
    },
  });
  const clustered = Array.from({ length: 10 }, (_, i) => mk(0.0004 * i, 0.0004 * i, 3000 - i * 50));
  const spread = [
    mk(0.018, 0, 1800, 'japanese_restaurant'), mk(-0.018, 0, 1700, 'korean_restaurant'),
    mk(0, 0.022, 1600, 'italian_restaurant'), mk(0, -0.022, 1500, 'chinese_restaurant'),
    mk(0.013, 0.016, 1400, 'ramen_restaurant'), mk(-0.013, -0.016, 1300, 'sushi_restaurant'),
    mk(0.013, -0.016, 1200, 'barbecue_restaurant'), mk(-0.013, 0.016, 1100, 'seafood_restaurant'),
    mk(0.009, 0.009, 1000, 'cafe'), mk(-0.009, -0.009, 900, 'bakery'),
  ];
  const picked = helpers.spreadCategoryPairs([...clustered, ...spread], 3000, 10);
  assert.equal(picked.length, 10);
  const spreadPicked = picked.filter((x) => spread.includes(x)).length;
  assert.ok(spreadPicked >= 6, '퍼진 곳이 여럿 골라져야 한다: ' + spreadPicked);
  let minGap = Infinity;
  for (let i = 0; i < picked.length; i++) {
    for (let j = i + 1; j < picked.length; j++) {
      minGap = Math.min(minGap, helpers.haversineMeters(picked[i].item, picked[j].item));
    }
  }
  assert.ok(minGap > 250, '핀끼리 너무 붙지 않는다: ' + Math.round(minGap) + 'm');
});

test('지도를 옮긴 뒤에만 이 지역 검색 버튼이 뜬다', () => {
  const active = { label: '맛집', center: { lat: 34.6937, lng: 135.5023 }, radius: 3000 };
  const near = { lat: 34.6947, lng: 135.5033 };
  const far = { lat: 34.72, lng: 135.53 };
  // 프로그램이 핀에 맞춰 옮긴 이동(제스처 없음)에는 뜨지 않는다.
  assert.equal(helpers.searchAreaButtonShouldShow(active, far, 3000, false, true), false);
  // 조금만 옮기면 뜨지 않고, 멀리 옮기면 뜬다.
  assert.equal(helpers.searchAreaButtonShouldShow(active, near, 3000, true, true), false);
  assert.equal(helpers.searchAreaButtonShouldShow(active, far, 3000, true, true), true);
  // 크게 확대·축소해 보이는 영역이 달라져도 뜬다.
  assert.equal(helpers.searchAreaButtonShouldShow(active, near, 8000, true, true), true);
  // 목록이 닫혀 있으면 뜨지 않는다.
  assert.equal(helpers.searchAreaButtonShouldShow(active, far, 3000, true, false), false);
});

test('맛집·카페는 보이는 영역 인기순 후보에서 고르고 재검색 버튼이 연결돼 있다', () => {
  const run = slice('async function runCategorySearch', 'function searchCategory');
  assert.ok(run.includes('categorySearchArea()'));
  assert.ok(run.includes('SearchNearbyRankPreference.POPULARITY'));
  assert.ok(run.includes('spreadCategoryPairs(filtered.pairs,radius,10)'));
  assert.ok(run.includes('activeCategorySearch={label:cat.label,center,radius}'));
  assert.ok(html.includes('id="searchAreaBtn"'));
  assert.ok(html.includes('onclick="searchThisArea(event)"'));
  assert.ok(html.includes("btn.textContent='이 지역에서 '+activeCategorySearch.label+' 검색'"));
  assert.ok(html.includes("gmap.addListener('idle'"));
  assert.ok(html.includes('noteCategorySearchGesture'));
  // 약국·병원처럼 가까운 곳이 중요한 검색은 거리순을 유지한다.
  assert.ok(run.includes('SearchNearbyRankPreference.DISTANCE'));
});
