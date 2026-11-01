import test from 'node:test';
import assert from 'node:assert/strict';
import { nextChromeHidden } from './chrome';

test('browser chrome hides on downward scroll and returns on upward scroll', () => {
  assert.equal(nextChromeHidden(40, 70, false), true);
  assert.equal(nextChromeHidden(70, 75, true), true);
  assert.equal(nextChromeHidden(75, 55, true), false);
  assert.equal(nextChromeHidden(55, 0, true), false);
});
