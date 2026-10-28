import test from 'node:test';
import assert from 'node:assert/strict';
import { HARAJ, initialState, persistableUrl, reducer, resolveAddress, restore, serialize } from './browser';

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
  state = reducer(state, { type: 'favorite', title: 'مثال', url: 'https://example.com/' });
  const restored = restore(serialize(state));
  assert.deepEqual(restored, state);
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
