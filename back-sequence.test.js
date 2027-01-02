'use strict';
// 뒤로가기 순서: 검색 종료 → 일정 페이지 → 메인화면 → 웹나가기 (2027-01-02 요청).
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
  assert.ok(html.includes('else if(closeTopmost()){'));
  assert.ok(html.includes('rpPendingNativePopSeq=rpSwipeGestureSeq'));
  const pop = slice("window.addEventListener('popstate'", '// 홈에서도 뒤로가기');
  assert.ok(pop.includes('!rpIsDuplicateSwipePop()'));
});

test('일정 단계 항목은 검색 뒤에도 네 단계가 보장된다', () => {
  assert.ok(!html.includes('rpEnsurePlannerGuards(2)'));
  assert.ok(html.includes("rpHistPushLayerGuards('search',4)"));
});

// 실제 popstate 흐름을 작은 가짜 히스토리로 재현한다. 문자열 확인만으로는
// 빈 항목을 연달아 건너뛰어 일정·메인까지 소비하는 버그를 잡지 못했다.
function makeBackHarness() {
  let screen = 'planner';
  let plannerLowerResult = true;
  let searchLowerResult = false;
  let popHandler = null;
  const counts = { plannerLower: 0, searchLower: 0, searchClose: 0, historyBack: 0, home: 0 };
  const sandbox = {
    console,
    Date,
    document: {
      querySelector(sel) {
        if (sel === '#screen-planner.active') return screen === 'planner' ? {} : null;
        if (sel === '#screen-home.active') return screen === 'home' ? {} : null;
        return null;
      },
    },
    window: {
      addEventListener(type, fn) {
        if (type === 'popstate') popHandler = fn;
      },
    },
    history: {
      pushState() {},
      replaceState() {},
      back() { counts.historyBack++; },
    },
    closePoiCard() {},
    closePlannerMenu() {},
    closePlaceMenus() {},
    closeAutocomplete() {},
    lowerSearchSheetForBack() { counts.searchLower++; return searchLowerResult; },
    rpLowerSheetForBack() { counts.plannerLower++; return plannerLowerResult; },
    closeSearchResults() {
      counts.searchClose++;
      sandbox.__api.rpHistClose('search');
      sandbox.__api.rpRestorePlannerBackSteps();
    },
    showScreen(name) {
      screen = name;
      if (name === 'home') {
        counts.home++;
        sandbox.__api.rpHistClose('planner');
        sandbox.__api.rpArmHomeExit();
      }
    },
  };
  vm.createContext(sandbox);
  const code = slice('let rpHistStack', '// 홈에서도 뒤로가기') + `
    globalThis.__api = {
      rpHistPush, rpHistClose, rpRestorePlannerBackSteps, rpArmHomeExit,
      init: () => { rpHistEntries = [null]; },
      entries: () => [...rpHistEntries],
      stack: () => [...rpHistStack],
      setSwipe: (seq, active, handled = 0, firedAt = 0, endedAt = 0) => {
        rpSwipeGestureSeq = seq;
        rpSwipeTouchActive = active;
        rpSwipeHandledSeq = handled;
        rpSwipeFiredAt = firedAt;
        rpSwipeTouchEndedAt = endedAt;
      },
      popHandledSeq: () => rpPopHandledSeq,
      setPendingNativePop: (seq, at) => { rpPendingNativePopSeq = seq; rpPendingNativePopAt = at; },
      pendingNativePopSeq: () => rpPendingNativePopSeq,
    };`;
  vm.runInContext(code, sandbox);
  sandbox.__api.init();
  return {
    api: sandbox.__api,
    counts,
    closeSearchResults: sandbox.closeSearchResults,
    pop: (target) => popHandler({ state: { rp: target } }),
    screen: () => screen,
    setPlannerLowerResult: (v) => { plannerLowerResult = v; },
    setSearchLowerResult: (v) => { searchLowerResult = v; },
  };
}

test('X로 검색을 끝낸 뒤 밀면 일정 페이지 한 단계만 움직이고 나가지 않는다', () => {
  const h = makeBackHarness();
  h.api.rpHistPush('planner');
  h.api.rpHistPush('search');
  h.closeSearchResults();
  assert.deepEqual([...h.api.stack()], ['planner']);
  assert.equal(h.api.entries().length, 9);
  h.api.setSwipe(1, true);
  h.pop(8); // 이름이 지워진 검색 항목에 도착한 뒤로가기
  assert.equal(h.counts.plannerLower, 1);
  assert.equal(h.counts.historyBack, 0);
  assert.equal(h.screen(), 'planner');
  assert.equal(h.api.popHandledSeq(), 1);
});

test('밀어 검색을 끝낸 뒤 다음 밀기는 일정 페이지 한 단계만 움직인다', () => {
  const h = makeBackHarness();
  h.api.rpHistPush('planner');
  h.api.rpHistPush('search');
  h.setSearchLowerResult(false); // 하단 토스트 뒤 다시 민 상태
  h.api.setSwipe(1, true);
  h.pop(8); // 브라우저 뒤로가기가 먼저 검색을 끝낸다
  assert.equal(h.counts.searchClose, 1);
  assert.equal(h.counts.plannerLower, 0);
  assert.equal(h.api.popHandledSeq(), 1); // 같은 밀기의 앱 제스처는 다시 처리하지 않는다
  h.api.setSwipe(2, true);
  h.pop(7); // 남은 빈 검색 항목
  assert.equal(h.counts.plannerLower, 1);
  assert.equal(h.counts.historyBack, 0);
  assert.equal(h.screen(), 'planner');
});

test('앱 제스처가 먼저 검색을 끝내도 같은 밀기의 브라우저 신호로 또 움직이지 않는다', () => {
  const h = makeBackHarness();
  h.api.rpHistPush('planner');
  h.api.rpHistPush('search');
  h.closeSearchResults(); // 앱 제스처가 먼저 끝낸 상태
  const now = Date.now();
  // 카카오톡 인앱에서 가장자리를 천천히 밀어 오래 잡으면 앱 제스처가
  // 처리한 뒤 한참 뒤에야 브라우저 뒤로가기 신호가 도착할 수 있다.
  // 터치가 끝난 지 오래됐어도 같은 밀기 신호는 버려야 한다.
  h.api.setSwipe(1, false, 1, now - 6000, now - 5000);
  h.api.setPendingNativePop(1, now - 6000);
  h.pop(8); // 같은 밀기의 브라우저 뒤로가기
  assert.equal(h.counts.plannerLower, 0);
  assert.equal(h.counts.historyBack, 0);
  assert.equal(h.api.pendingNativePopSeq(), 0);
  h.api.setSwipe(2, true);
  h.pop(7);
  assert.equal(h.counts.plannerLower, 1);
  assert.equal(h.counts.historyBack, 0);
  assert.equal(h.screen(), 'planner');
});

test('중복 신호 기억이 만료된 뒤의 뒤로가기는 진짜 다음 단계로 처리한다', () => {
  const h = makeBackHarness();
  h.api.rpHistPush('planner');
  h.api.setPendingNativePop(1, Date.now() - 11000);
  h.pop(4);
  assert.equal(h.counts.plannerLower, 1);
  assert.equal(h.counts.historyBack, 0);
  assert.equal(h.screen(), 'planner');
});

test('중복 신호 버리기는 일정·검색뿐 아니라 모든 레이어에 적용된다', () => {
  const pop = slice("window.addEventListener('popstate'", '// 홈에서도 뒤로가기');
  assert.ok(!pop.includes("(layer==='planner'||layer==='search')&&rpIsDuplicateSwipePop()"));
  assert.ok(html.includes('rpPendingNativePopSeq=rpSwipeGestureSeq;rpPendingNativePopAt=Date.now();'));
});

test('메인에 도착한 그 밀기로는 나가지 않고 다음 밀기에서만 나간다', () => {
  const h = makeBackHarness();
  h.api.rpHistPush('planner');
  h.setPlannerLowerResult(false); // 일정 하단에서 메인으로 나가는 상태
  h.api.setSwipe(1, true);
  h.pop(4);
  assert.equal(h.screen(), 'home');
  assert.equal(h.counts.historyBack, 0);
  // 앱 제스처로 메인에 온 경우 같은 밀기의 늦은 신호는 버리고,
  // 그 다음 진짜 뒤로가기에서만 웹을 나간다.
  h.api.setPendingNativePop(1, Date.now() - 6000);
  h.pop(4); // 같은 밀기의 중복 신호
  assert.equal(h.counts.historyBack, 0);
  assert.equal(h.screen(), 'home');
  h.api.setSwipe(2, true);
  h.pop(3); // 다음 진짜 뒤로가기는 한 항목 더 뒤로 간다
  assert.equal(h.counts.historyBack, 1);
});

test('빈 히스토리 항목을 자동으로 연달아 건너뛰지 않는다', () => {
  const pop = slice("window.addEventListener('popstate'", '// 홈에서도 뒤로가기');
  // history.back()은 메인에서 웹을 나갈 때만 쓴다.
  assert.equal((pop.match(/try\{history\.back\(\);\}/g) || []).length, 1);
  assert.ok(html.includes('if(rpPopHandledSeq===rpSwipeGestureSeq)rpSwipeHandledSeq=rpSwipeGestureSeq;'));
});
