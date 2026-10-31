import test from 'node:test';
import assert from 'node:assert/strict';
import { fitPageScale, HARAJ, initialState, persistableUrl, QUICK_SITES, reducer, resolveAddress, restore, serialize, splitBoxes } from './browser';

test('addresses accept websites and Arabic search but reject executable URLs and embedded credentials', () => {
  assert.equal(resolveAddress('haraj.com.sa'), HARAJ);
  assert.equal(resolveAddress('https://example.com/a'), 'https://example.com/a');
  assert.match(resolveAddress('سيارة مستعملة')!, /google.com\/search\?q=/);
  for (const value of ['javascript:alert(1)', 'file:///secret', 'data:text/html,a', 'https://user:password@example.com']) assert.equal(resolveAddress(value), null);
});
test('native navigation updates last URL without changing the mounted source', () => {
  let state = reducer(initialState(), { type: 'open', url: HARAJ });
  state = reducer(state, { type: 'navigated', id: state.activeId, url: 'https://haraj.com.sa/search/', title: 'حراج' });
  assert.equal(state.tabs[0]!.url, 'https://haraj.com.sa/search/');
  assert.equal(state.tabs[0]!.loadUrl, HARAJ);
  assert.equal(restore(serialize(state)).tabs[0]!.loadUrl, 'https://haraj.com.sa/search/');
});
test('split creates two distinct tabs and selecting another tab changes only the focused pane', () => {
  let state = reducer(initialState(), { type: 'split' });
  const { topId, bottomId } = state.split;
  assert.notEqual(topId, bottomId); assert.equal(state.tabs.length, 2);
  state = reducer(state, { type: 'select', id: bottomId });
  state = reducer(state, { type: 'new' });
  assert.equal(state.split.topId, topId);
  assert.equal(state.split.bottomId, state.activeId);
});
test('fullscreen and home preserve both tabs and source identities', () => {
  let state = reducer(initialState(), { type: 'split' });
  const ids = state.tabs.map(t => t.id);
  state = reducer(state, { type: 'expand', id: state.split.topId });
  assert.equal(state.split.expandedId, state.split.topId);
  state = reducer(state, { type: 'home' });
  state = reducer(state, { type: 'browser' });
  state = reducer(state, { type: 'expand', id: state.split.topId });
  assert.equal(state.split.expandedId, null); assert.deepEqual(state.tabs.map(t => t.id), ids);
});
test('state survives a full serialization round trip including order, favorites, mode and divider position', () => {
  let state = reducer(initialState(), { type: 'open', url: HARAJ });
  state = reducer(state, { type: 'open', url: 'https://example.com/', newTab: true });
  state = reducer(state, { type: 'split' });
  state = reducer(state, { type: 'ratio', value: 0.63 });
  state = reducer(state, { type: 'splitOrientation', orientation: 'side-by-side' });
  state = reducer(state, { type: 'favorite', title: 'مثال', url: 'https://example.com/' });
  const restored = restore(serialize(state));
  assert.deepEqual(restored, state);
});

test('side-by-side split places independent RTL panes at 50/50, 60/40 and 70/30', () => {
  const fifty = splitBoxes('side-by-side', 0.5, 390, 700, 18);
  assert.deepEqual(fifty.primary, { top: 0, left: 204, width: 186, height: 700 });
  assert.deepEqual(fifty.secondary, { top: 0, left: 0, width: 186, height: 700 });
  assert.deepEqual(fifty.divider, { top: 0, left: 186, width: 18, height: 700 });

  const sixty = splitBoxes('side-by-side', 0.6, 390, 700, 18);
  assert.equal(sixty.primary.width, 223);
  assert.equal(sixty.secondary.width, 149);
  const seventy = splitBoxes('side-by-side', 0.7, 390, 700, 18);
  assert.equal(seventy.primary.width, 260);
  assert.equal(seventy.secondary.width, 112);
  assert.equal(seventy.primary.width + seventy.secondary.width + seventy.divider.width, 390);
});

test('changing split orientation and expanding a pane preserves both tab identities and saved ratio', () => {
  let state = reducer(initialState(), { type: 'split' });
  const ids = [state.split.topId, state.split.bottomId];
  state = reducer(state, { type: 'ratio', value: 0.7 });
  state = reducer(state, { type: 'toggleSplitOrientation' });
  state = reducer(state, { type: 'expand', id: state.split.bottomId });
  state = reducer(state, { type: 'expand', id: state.split.bottomId });
  assert.deepEqual([state.split.topId, state.split.bottomId], ids);
  assert.equal(state.split.orientation, 'side-by-side');
  assert.equal(state.split.ratio, 0.7);
  assert.equal(state.split.expandedId, null);
});

test('older version 2 sessions default to stacked split while restoring side-by-side sessions', () => {
  const state = reducer(initialState(), { type: 'split' });
  const legacy = JSON.parse(serialize(state));
  delete legacy.split.orientation;
  assert.equal(restore(JSON.stringify(legacy)).split.orientation, 'stacked');
  legacy.split.orientation = 'side-by-side';
  assert.equal(restore(JSON.stringify(legacy)).split.orientation, 'side-by-side');
});

test('full mobile page fit maps the measured viewport exactly onto a 390 point WebView frame', () => {
  assert.equal(390 * fitPageScale(195, true), 195);
  assert.equal(390 * fitPageScale(234, true), 234);
  assert.equal(390 * fitPageScale(273, true), 273);
  assert.equal(fitPageScale(390, true), 1);
  assert.equal(fitPageScale(430, true), 1);
  assert.equal(fitPageScale(100, false), 1);
  assert.equal(fitPageScale(0, true), 1);
  assert.equal(390 * fitPageScale(74, true), 74);
});

test('fit mode is independent for each pane and survives serialization', () => {
  let state = reducer(initialState(), { type: 'split' });
  assert.equal(state.split.fitTop, true);
  assert.equal(state.split.fitBottom, true);
  state = reducer(state, { type: 'togglePaneFit', pane: 'bottom' });
  assert.equal(state.split.fitTop, true);
  assert.equal(state.split.fitBottom, false);
  assert.deepEqual(restore(serialize(state)), state);
});
test('closing a pane repairs split selection; closing the final tab creates a blank tab without clearing site storage', () => {
  let state = reducer(initialState(), { type: 'split' });
  state = reducer(state, { type: 'close', id: state.split.topId });
  assert.equal(state.split.enabled, false); assert.equal(state.tabs.length, 1);
  state = reducer(state, { type: 'close', id: state.activeId });
  assert.equal(state.tabs.length, 1); assert.equal(state.tabs[0]!.url, '');
});
test('saved links omit obvious sign-in tokens and never serialize a second loadUrl copy', () => {
  assert.equal(persistableUrl('https://example.com/callback?code=secret&x=1#access_token=secret'), 'https://example.com/callback?x=1');
  const state = reducer(initialState(), { type: 'open', url: 'https://example.com/?otp=123456&x=2' });
  assert.doesNotMatch(serialize(state), /123456|loadUrl/);
});
test('invalid saved data is repaired and divider remains reachable', () => {
  for (const raw of ['not-json', '{}', '{"version":1,"tabs":[]}']) assert.equal(restore(raw).tabs.length, 1);
  let state = reducer(initialState(), { type: 'split' });
  state = reducer(state, { type: 'ratio', value: -500 }); assert.equal(state.split.ratio, 0.2);
  state = reducer(state, { type: 'ratio', value: 500 }); assert.equal(state.split.ratio, 0.8);
  const data = JSON.parse(serialize(state)); data.tabs.push(data.tabs[0]); data.activeId = 'missing'; data.split.topId = 'missing';
  const restored = restore(JSON.stringify(data)); assert.equal(restored.tabs.length, 2); assert.ok(restored.tabs.some(t => t.id === restored.activeId));
});

test('version 1 sessions migrate without losing saved sites and receive the new quick sites once', () => {
  const old = initialState();
  const legacy = JSON.parse(serialize(old));
  legacy.version = 1;
  legacy.favorites = [{ id: 'legacy', title: 'موقعي', url: 'https://example.com/' }, { id: 'haraj', title: 'حراج', url: HARAJ }];
  const migrated = restore(JSON.stringify(legacy));
  assert.equal(migrated.version, 2);
  assert.ok(migrated.favorites.some(site => site.id === 'legacy'));
  for (const site of QUICK_SITES) assert.ok(migrated.favorites.some(saved => saved.url === site.url));
  assert.equal(migrated.favorites.filter(site => site.url === HARAJ).length, 1);
  assert.deepEqual(restore(serialize(migrated)).favorites, migrated.favorites);
});

test('quick sites can be edited, removed and reordered without returning after a version 2 restore', () => {
  let state = initialState();
  const first = state.favorites[0]!;
  state = reducer(state, { type: 'updateFavorite', id: first.id, title: 'حراج السعودية', url: HARAJ });
  state = reducer(state, { type: 'moveFavorite', id: first.id, direction: 1 });
  assert.equal(state.favorites[1]!.title, 'حراج السعودية');
  state = reducer(state, { type: 'removeFavorite', id: first.id });
  assert.ok(!state.favorites.some(site => site.id === first.id));
  assert.ok(!restore(serialize(state)).favorites.some(site => site.id === first.id));
});

test('split panes can be assigned and swapped while preserving the parked tab URL', () => {
  let state = reducer(initialState(), { type: 'open', url: HARAJ });
  const originalId = state.activeId;
  state = reducer(state, { type: 'navigated', id: originalId, url: 'https://haraj.com.sa/search/', title: 'بحث' });
  state = reducer(state, { type: 'split' });
  const bottomId = state.split.bottomId;
  state = reducer(state, { type: 'new' });
  const replacementId = state.activeId;
  assert.equal(state.tabs.find(tab => tab.id === originalId)!.loadUrl, 'https://haraj.com.sa/search/');
  state = reducer(state, { type: 'assignPane', pane: 'top', id: bottomId });
  assert.equal(state.split.topId, bottomId);
  assert.equal(state.split.bottomId, replacementId);
  state = reducer(state, { type: 'swapPanes' });
  assert.equal(state.split.topId, replacementId);
  assert.equal(state.split.bottomId, bottomId);
});

test('leaving split parks the hidden pane at its latest URL before its WebView is released', () => {
  let state = reducer(initialState(), { type: 'split' });
  const hiddenId = state.split.bottomId;
  state = reducer(state, { type: 'navigated', id: hiddenId, url: 'https://example.com/latest', title: 'مثال' });
  state = reducer(state, { type: 'unsplit' });
  const hidden = state.tabs.find(tab => tab.id === hiddenId)!;
  assert.equal(hidden.url, 'https://example.com/latest');
  assert.equal(hidden.loadUrl, 'https://example.com/latest');
});
