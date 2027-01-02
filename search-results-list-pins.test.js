'use strict';
// 검색 목록을 보여줄 때 장소 카드는 숨기고, 목록과 번호 핀이 함께 보이는지 검증.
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

function paddingFor(mapRect, panelRect, base) {
  const elements = {
    '#map': { getBoundingClientRect: () => mapRect },
    '#searchResults': { hidden: false, getBoundingClientRect: () => panelRect },
  };
  const helpers = vm.runInNewContext(
    slice('function searchResultsMapPadding', 'function renderSearchMarkers') +
      '\n({searchResultsMapPadding});',
    {
      document: { querySelector: (selector) => elements[selector] || null },
      mapVisiblePadding: () => ({ ...base }),
    }
  );
  return helpers.searchResultsMapPadding();
}

test('휴대폰 목록은 아래 창 자리에 뜨고 위쪽 지도가 핀 자리로 남는다', () => {
  assert.ok(html.includes(
    '.search-results{top:auto;bottom:10px;left:10px;right:10px;max-height:min(calc(var(--sheet-h,52%) - 20px),calc(52% - 20px))}'
  ));
  assert.ok(!html.includes('.search-results{top:118px;bottom:calc(var(--sheet-h,52%) + 12px)'));
  const pad = paddingFor(
    { left: 0, top: 0, right: 390, bottom: 800, width: 390, height: 800 },
    { left: 10, top: 404, right: 380, bottom: 790, width: 370, height: 386 },
    { top: 118, right: 36, bottom: 434, left: 36 }
  );
  assert.ok(pad.bottom >= 412, '목록 위쪽까지 여백을 둔다');
  assert.ok(pad.top + pad.bottom < 800, '핀을 맞출 지도 영역이 남는다');
});

test('PC 목록이 오른쪽에 있으면 핀은 목록 왼쪽 지도에 맞춘다', () => {
  const pad = paddingFor(
    { left: 0, top: 0, right: 900, bottom: 800, width: 900, height: 800 },
    { left: 462, top: 64, right: 882, bottom: 764, width: 420, height: 700 },
    { top: 72, right: 56, bottom: 40, left: 40 }
  );
  assert.equal(pad.right, 454);
  assert.ok(pad.left + pad.right < 900, '핀을 맞출 지도 영역이 남는다');
});

test('검색 목록을 열면 장소 카드와 미리보기 핀을 숨긴다', () => {
  const results = slice('function renderSearchResults', 'function highlightSearchMarker');
  assert.ok(results.includes('searchPanelSuspended=false;\n closePoiCard();\n clearPreviewMarker();'));
  assert.ok(results.includes('mapOverview=false'));
  assert.ok(!results.includes('applySheetRatio(52)'), '일정 시트 높이는 건드리지 않는다');
  assert.ok(results.includes('applySearchSheetRatio(SEARCH_SHEET_SNAPS[searchSheetStageIdx])'));
  assert.ok(results.includes('panel.hidden=false'));
  assert.ok(results.includes('renderSearchMarkers(items)'));
});

test('장소 카드에서 목록으로 돌아오면 목록 핀을 다시 맞춘다', () => {
  const close = slice('function closePoiCard', 'let pendingDuplicatePoi');
  assert.ok(close.includes('panel.hidden=false'));
  assert.ok(close.includes('renderSearchMarkers(searchResultsData)'));
  assert.ok(close.includes('highlightSearchMarker(selectedSearchIndex,false)'));
});
