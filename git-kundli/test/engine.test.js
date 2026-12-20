import test from 'node:test';
import assert from 'node:assert/strict';
import { localTime, match, summarize, verdict } from '../public/js/engine.js';
import { DEMO } from '../public/js/demo.js';

const NOW = new Date('2026-12-20T00:00:00Z');
const empty = { login: 'x', createdAt: '2026-01-01T00:00:00Z', followers: 0, following: 0, repos: [], commits: [], totalCommits: 0, privateKnown: false };

test('hour and weekday come from the author timezone, not UTC', () => {
  assert.deepEqual(localTime('2026-12-20T01:30:00.000+05:30'), { hour: 1, day: 0 });
  assert.equal(localTime('nonsense'), null);
});

test('koota maximums add up to 36 and scores stay in range', () => {
  const result = match(DEMO.a, DEMO.b, DEMO.follows, NOW);
  assert.equal(result.kootas.reduce((n, k) => n + k.max, 0), 36);
  for (const k of result.kootas) assert.ok(k.score >= 0 && k.score <= k.max, k.name);
  assert.equal(result.total, result.kootas.reduce((n, k) => n + k.score, 0));
});

test('demo pair shows a night owl and an early bird', () => {
  const { a, b } = match(DEMO.a, DEMO.b, DEMO.follows, NOW);
  assert.equal(a.gana, 'Rakshasa');
  assert.equal(b.gana, 'Deva');
});

test('identical people match on everything except Nadi', () => {
  const result = match(DEMO.a, DEMO.a, { aFollowsB: true, bFollowsA: true }, NOW);
  assert.equal(result.total, 28);
  assert.equal(result.kootas.find((k) => k.name === 'Nadi').score, 0);
});

test('empty accounts get half points and no invented values', () => {
  const result = match(empty, empty, {}, NOW);
  for (const name of ['Yoni', 'Graha Maitri', 'Gana', 'Bhakoot', 'Nadi']) {
    const koota = result.kootas.find((k) => k.name === name);
    assert.equal(koota.missing, true);
    assert.equal(koota.score, koota.max / 2);
  }
  assert.equal(result.a.privateRepos, null);
  assert.doesNotMatch(JSON.stringify(result.kootas), /null ·|undefined/);
  assert.equal(result.a.peakHour, null);
  assert.ok(Number.isFinite(result.total));
});

test('private repos are counted only when the token can see them', () => {
  assert.equal(summarize(DEMO.a, NOW).privateRepos, 11);
  assert.equal(summarize({ ...DEMO.a, privateKnown: false }, NOW).privateRepos, null);
});

test('verdict boundaries', () => {
  assert.equal(verdict(17.5).title, 'Merge Conflict');
  assert.equal(verdict(18).title, 'Madhyam Milan');
  assert.equal(verdict(25).title, 'Shubh Milan');
  assert.equal(verdict(33).title, 'Uttam Milan');
});

test('unknown join date and follow status get half points, not a guess', () => {
  const basic = { ...DEMO.a, createdAt: null, followers: null, following: null };
  const result = match(basic, DEMO.b, { aFollowsB: null, bFollowsA: null }, NOW);
  for (const name of ['Varna', 'Vashya']) {
    const koota = result.kootas.find((k) => k.name === name);
    assert.equal(koota.score, koota.max / 2, name);
    assert.equal(koota.missing, true, name);
  }
  assert.equal(result.a.years, null);
});
