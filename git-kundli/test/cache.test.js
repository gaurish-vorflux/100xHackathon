import test from 'node:test';
import assert from 'node:assert/strict';
import { cached, CACHE_HOURS } from '../public/js/cache.js';

const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};

test('loads once, ignores letter case, and expires', async () => {
  const storage = memory();
  let loads = 0;
  const load = async () => ++loads;
  assert.equal(await cached(storage, 'Octocat', load, 0), 1);
  assert.equal(await cached(storage, 'octocat', load, 1000), 1);
  assert.equal(await cached(storage, 'octocat', load, CACHE_HOURS * 3600 * 1000 + 1), 2);
});

test('broken storage and failed loads do not get in the way', async () => {
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
  assert.equal(await cached(broken, 'a', async () => 7), 7);
  const storage = memory();
  await assert.rejects(cached(storage, 'a', async () => { throw new Error('no'); }));
  assert.equal(await cached(storage, 'a', async () => 3), 3);
});
