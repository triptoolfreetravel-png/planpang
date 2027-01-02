'use strict';
// 뒤로가기 순서: 검색 종료 → 일정 페이지 → 메인화면 → 웹나가기 (2027-01-02 요청).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
function slice(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return html.slice(a, b);
}

test('검색을 종료하면 일정 페이지 뒤로가기 단계를 다시 채운다', () => {
  const close = slice('function closeSearchResults', 'function normalizeSearchPlace');
  assert.ok(close.includes("rpHistClose('search');"));
  assert.ok(close.includes('rpRestorePlannerBackSteps();'));
  const restore = slice('function rpRestorePlannerBackSteps', 'function rpArmHomeExit');
  assert.ok(restore.includes("document.querySelector('#screen-planner.active')"));
  assert.ok(restore.includes("rpHistStack.push('planner')"));
  assert.ok(restore.includes('rpEnsurePlannerGuards(4)'));
});

test('일정 페이지에서 메인으로 돌아온 뒤 다음 뒤로가기에서만 웹을 나간다', () => {
  const show = slice('function showScreen', '// ── 체크리스트');
  assert.ok(show.includes("const leavingPlanner=name==='home'"));
  assert.ok(show.includes('if(leavingPlanner)rpArmHomeExit();'));
  assert.ok(show.includes("if(name!=='home')rpHomeExitArmed=false;"));
  const pop = slice("window.addEventListener('popstate'", '// 홈에서도 뒤로가기');
  assert.ok(pop.includes("rpHomeExitArmed&&!rpHistStack.length&&document.querySelector('#screen-home.active')"));
  assert.ok(pop.includes('history.back();'));
});

test('메인에 도착한 그 밀기의 중복 신호로는 바로 나가지 않는다', () => {
  assert.ok(html.includes('let rpSwipeHandledSeq=0;'));
  assert.ok(html.includes('if(closeTopmost())rpSwipeHandledSeq=rpSwipeGestureSeq;'));
  assert.ok(html.includes('rpSwipeHandledSeq===rpSwipeGestureSeq'));
  const pop = slice("window.addEventListener('popstate'", '// 홈에서도 뒤로가기');
  assert.ok(pop.includes('!rpIsDuplicateSwipePop()'));
});

test('일정 단계 항목은 검색 뒤에도 네 단계가 보장된다', () => {
  assert.ok(!html.includes('rpEnsurePlannerGuards(2)'));
  assert.ok(html.includes("rpHistPushLayerGuards('search',4)"));
});
