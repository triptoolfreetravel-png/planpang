'use strict';
// +추가 자리 숙소 버튼, 빈 날 안내 순서, 바우처 탭 숙소 입력창, 바우처 잘림 방지 검증.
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

test('숙소 버튼이 +추가 자리에 직접 있고 +추가 메뉴는 없다', () => {
  assert.ok(html.includes(
    '<button class="lodging-chip empty" id="lodgingChip" type="button" aria-label="숙소 추가" onclick="openLodgingInVoucher()">⌂ 숙소 추가</button>'
  ));
  assert.ok(!html.includes('id="plannerAddBtn"'));
  assert.ok(!html.includes('id="addMenu"'));
  assert.ok(!html.includes('toggleAddMenu'));
  // 제목 줄에서 숙소 버튼 다음에 ··· 메뉴가 온다.
  const hero = slice('id="lodgingChip"', 'id="plannerMenu"');
  assert.ok(hero.includes('aria-label="더보기"'));
});

test('빈 날 안내는 장소 검색 → 자유 일정(투어·예약) → AI → 영상·사진 순서다', () => {
  const guide = slice('어디부터 가볼까요?', 'const sectionHead=');
  const order = ['장소 검색하기', '자유 일정 추가', 'AI로 채우기', '영상·사진으로 찾기']
    .map((label) => guide.indexOf(label));
  assert.ok(order.every((i) => i >= 0), guide);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(guide.includes('투어·예약 일정 등'));
  assert.ok(guide.includes('onclick="openAddCustomPlaceModal()"'));
});

test('일정이 있는 날에도 자유 일정 추가 버튼이 일정 아래에 남는다', () => {
  assert.ok(html.includes(
    'class="timeline-custom-add" onclick="openAddCustomPlaceModal()">＋ 자유 일정 추가 <span>투어·예약 일정 등</span></button>'
  ));
});

function openLodging(calls, lodging) {
  const helpers = vm.runInNewContext(
    slice('function openLodgingInVoucher', 'function setLodgingStatus') +
      '\n({openLodgingInVoucher});',
    {
      activeTrip: { id: 'trip-1' },
      current: 0,
      isSampleReadOnly: () => false,
      canViewTripInfo: () => true,
      closePlannerMenu: () => calls.push('closeMenu'),
      lodgingEndpointsForDay: () => ({ start: lodging, end: lodging }),
      setPlannerTab: (tab) => calls.push('tab:' + tab),
      editLodgingEntry: (id) => calls.push('edit:' + id),
      addLodgingEntry: () => calls.push('add'),
    }
  );
  helpers.openLodgingInVoucher();
}

test('숙소 추가를 누르면 바우처 탭으로 가서 새 숙소 상세 입력창을 연다', () => {
  const calls = [];
  openLodging(calls, null);
  assert.deepEqual(calls, ['closeMenu', 'tab:info', 'add']);
});

test('오늘 숙소가 있으면 바우처 탭에서 그 숙소 편집창을 연다', () => {
  const calls = [];
  openLodging(calls, { id: 'lodging-1' });
  assert.deepEqual(calls, ['closeMenu', 'tab:info', 'edit:lodging-1']);
});

test('숙소 입력창을 열면 시트 안에서 그 자리까지 스크롤한다', () => {
  const focus = slice('function focusInfoEditor', 'function infoField');
  assert.ok(focus.includes("document.querySelector('#sheetScroll')"));
  assert.ok(focus.includes('scroller.scrollTop+='));
  assert.ok(focus.includes("input.focus({preventScroll:true})"));
});

test('바우처 탭 내용이 옆으로 잘리지 않게 최소 너비와 줄바꿈을 푼다', () => {
  for (const rule of [
    '.info-section{grid-template-columns:minmax(0,1fr);min-width:0;max-width:100%}',
    '.info-saved-list,.voucher-box-list,.info-actions{grid-template-columns:minmax(0,1fr)}',
    '.info-summary-row b,.info-summary-row span,.info-saved-lines span{overflow-wrap:anywhere}',
    '.info-section .form-field input,.info-section .form-field select{min-width:0;max-width:100%}',
    '.info-actions button{min-width:0;white-space:normal;overflow-wrap:anywhere}',
    '.voucher-box-actions button{max-width:100%;white-space:normal;overflow-wrap:anywhere}',
    '.voucher-line{min-width:0;max-width:100%}',
  ]) {
    assert.ok(html.includes(rule), rule);
  }
});
