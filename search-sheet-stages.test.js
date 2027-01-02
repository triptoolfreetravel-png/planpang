'use strict';
// 검색 목록 상단·중단·하단과 뒤로가기 종료 순서 검증 (2027-01-02 요청).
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
  'const SEARCH_SHEET_SNAPS=[25,52,85];\n' +
    slice('function searchSheetBackDecision', 'function isMobileSearchSheet') +
    '\n({searchSheetBackDecision,searchSheetSnapStage});'
);

test('뒤로가기는 상단에서 중단, 중단에서 하단으로 내린다', () => {
  assert.deepEqual({...helpers.searchSheetBackDecision(2, 0, 1000)}, { action: 'lower', stageIdx: 1 });
  assert.deepEqual({...helpers.searchSheetBackDecision(1, 0, 1000)}, { action: 'lower', stageIdx: 0 });
});

test('하단에서 밀면 토스트를 보여주고 다시 밀 때만 검색을 끝낸다', () => {
  assert.deepEqual({...helpers.searchSheetBackDecision(0, 0, 1000)}, { action: 'toast', stageIdx: 0 });
  assert.deepEqual({...helpers.searchSheetBackDecision(0, 1000, 2000)}, { action: 'close', stageIdx: 0 });
  // 토스트를 본 뒤 오래 지나면 다시 토스트부터 보여준다.
  assert.deepEqual({...helpers.searchSheetBackDecision(0, 1000, 5000)}, { action: 'toast', stageIdx: 0 });
});

test('목록 드래그는 가까운 단계에 붙고 던지면 한 단계 움직인다', () => {
  assert.equal(helpers.searchSheetSnapStage(30, 0, 0), 0);
  assert.equal(helpers.searchSheetSnapStage(45, 0, 0), 1);
  assert.equal(helpers.searchSheetSnapStage(70, 1, 0), 2);
  assert.equal(helpers.searchSheetSnapStage(30, 0, 0.5), 1);
  assert.equal(helpers.searchSheetSnapStage(80, 2, -0.5), 1);
});

test('검색은 X와 뒤로가기로만 끝나고 지도 클릭·재검색으로는 끝나지 않는다', () => {
  assert.ok(html.includes("if(!e.placeId){closePoiCard();return;}"));
  assert.ok(!html.includes('closePoiCard();closeSearchResults();return;'));
  const area = slice('function searchThisArea', 'function clearSearchMarkers');
  assert.ok(area.includes('event.preventDefault();event.stopPropagation();'));
  assert.ok(html.includes('onclick="searchThisArea(event)" onpointerdown="event.stopPropagation()"'));
  const render = slice('function renderSearchResults', 'function highlightSearchMarker');
  assert.ok(render.includes('aria-label="검색 종료" onclick="closeSearchResults()"'));
  // X로 끝낸 뒤 늦게 도착한 검색 결과가 목록을 다시 열지 않는다.
  assert.ok(html.includes('if(seq!==searchRequestSeq)return;'));
});

test('검색 목록 단계는 일정 시트와 분리돼 있다', () => {
  assert.ok(html.includes('--search-sheet-h,52%'));
  assert.ok(html.includes('class="sr-handle"'));
  assert.ok(html.includes('class="sr-list"'));
  assert.ok(html.includes('initSearchSheetDrag();'));
  const render = slice('function renderSearchResults', 'function highlightSearchMarker');
  assert.ok(!render.includes('applySheetRatio('), '일정 시트 높이를 바꾸지 않는다');
  // 재검색은 지금 단계를 유지하고 새 검색만 중단에서 시작한다.
  assert.ok(render.includes('if(!searchSessionActive){searchSheetStageIdx=1;'));
  // 뒤로가기 단계 항목을 미리 쌓아 한 번에 한 단계만 움직인다.
  assert.ok(html.includes("rpHistPushLayerGuards('search',4)"));
  assert.ok(html.includes("lowerSearchSheetForBack()"));
  assert.ok(html.includes('한 번 더 밀면 검색을 종료해요.'));
});
