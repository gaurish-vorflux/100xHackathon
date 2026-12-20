import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshotFor } from '../public/js/snapshot.js';
import { match } from '../public/js/engine.js';

test('the saved match works in either order and keeps follow direction', () => {
  const one = snapshotFor('vinayskanse', 'VinayKanse');
  const two = snapshotFor('vinaykanse', 'vinayskanse');
  assert.equal(one.profiles.a.followers, 150);
  assert.equal(one.follows.bFollowsA, true);
  assert.equal(two.follows.aFollowsB, true);
  assert.equal(match(one.profiles.a, one.profiles.b, one.follows).total, match(two.profiles.a, two.profiles.b, two.follows).total);
  assert.equal(snapshotFor('vinayskanse', 'octocat'), null);
});
