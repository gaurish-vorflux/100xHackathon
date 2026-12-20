const test = require('node:test');
const assert = require('node:assert');
const { repoFromPath, score, signals, GOOD_ENOUGH } = require('./content.js');

test('repo pages and subpages map to the repo', () => {
  assert.deepStrictEqual(repoFromPath('/a/b'), { owner: 'a', repo: 'b' });
  assert.deepStrictEqual(repoFromPath('/a/b/issues/3'), { owner: 'a', repo: 'b' });
  assert.strictEqual(repoFromPath('/a'), null);
  assert.strictEqual(repoFromPath('/'), null);
});

test('what counts as good enough', () => {
  const none = { stars: 0, forks: 0, website: false, description: false, readme: false };
  const good = (s) => score({ ...none, ...s }) >= GOOD_ENOUGH;
  assert.ok(good({ website: true, description: true, readme: true }));
  assert.ok(good({ stars: 2, description: true, readme: true }));
  assert.ok(!good({ description: true, readme: true }));
  assert.ok(!good({ stars: 1, readme: true }));
});

test('signals read from a front page', () => {
  const doc = (links, og) => ({
    querySelectorAll: () => [{ textContent: ' About ', parentElement: { querySelector: () => links.website } }],
    querySelector: (s) => {
      if (s.includes('stargazers')) return { textContent: ' 2 stars ' };
      if (s.includes('og:description')) return { content: og };
      return null;
    },
  });
  assert.deepStrictEqual(signals(doc({ website: {} }, 'A thing')),
    { stars: 2, forks: 0, website: true, description: true, readme: false });
  assert.strictEqual(signals(doc({}, 'Contribute to a/b development')).description, false);
});
