import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFollow, cleanCommits, createClient, fetchProfile, fetchProfileBySearch, fetchViewer, normalizeLogin } from '../public/js/github.js';

const reply = (body, status = 200, headers = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
const commit = (date, message = 'm') => ({ commit: { author: { date }, message } });

test('usernames accept @ and profile URLs but no path tricks', () => {
  assert.equal(normalizeLogin(' @octocat '), 'octocat');
  assert.equal(normalizeLogin('https://github.com/octocat/'), 'octocat');
  assert.throws(() => normalizeLogin('a/../b'));
  assert.throws(() => normalizeLogin(''));
});

test('forged future dates and duplicates are dropped', () => {
  const items = [commit('2099-12-31T23:59:59.000+03:00'), commit('2001-01-01T00:00:00Z'), commit('2026-01-01T10:00:00+05:30'), commit('2026-01-01T10:00:00+05:30')];
  assert.equal(cleanCommits(items, new Date('2026-12-20')).length, 1);
});

test('profile with own token reads private repos and never leaks the token elsewhere', async () => {
  const calls = [];
  const fetchImpl = async (url, { headers }) => {
    calls.push({ url, auth: headers.Authorization });
    if (url.endsWith('/user')) return reply({ login: 'me', avatar_url: 'u' }, 200, { 'x-oauth-scopes': 'read:user, repo' });
    if (url.includes('/user/repos')) return reply([{ fork: false, private: true, stargazers_count: 3, language: 'Go' }]);
    if (url.includes('/search/commits')) return reply({ total_count: 1, items: [commit('2026-01-01T10:00:00Z')] });
    return reply({ login: 'me', type: 'User', created_at: '2020-01-01T00:00:00Z', followers: 1, following: 2 });
  };
  const get = createClient({ token: 't', fetchImpl });
  const viewer = await fetchViewer(get);
  const profile = await fetchProfile(get, 'me', { viewer });
  assert.equal(profile.privateKnown, true);
  assert.equal(profile.repos[0].private, true);
  assert.equal(profile.commits.length, 1);
  assert.ok(calls.some((c) => c.url.includes('user%3Ame')), 'commit count is limited to own repos');
  assert.ok(calls.every((c) => c.url.startsWith('https://api.github.com/') && c.auth === 'Bearer t'));
});

test('a token without repo scope reports private repos as unknown', async () => {
  const get = createClient({ token: 't', fetchImpl: async () => reply({ login: 'me' }, 200, { 'x-oauth-scopes': 'read:user' }) });
  assert.equal((await fetchViewer(get)).seesPrivate, false);
});

test('follow check reads 204 and 404', async () => {
  assert.equal(await checkFollow(createClient({ fetchImpl: async () => reply(null, 204) }), 'a', 'b'), true);
  assert.equal(await checkFollow(createClient({ fetchImpl: async () => reply({}, 404) }), 'a', 'b'), false);
});

test('rate limit and missing user give readable errors', async () => {
  const limited = createClient({ fetchImpl: async () => reply({}, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' }) });
  await assert.rejects(limited('/users/a'), /rate limit/);
  const missing = createClient({ fetchImpl: async () => reply({}, 404) });
  await assert.rejects(missing('/users/a'), /not found/);
});

test('looking up someone else asks for public commits only, even with a borrowed token', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.includes('/repos')) return reply([{ fork: false }]);
    if (url.includes('/search/')) return reply({ total_count: 0, items: [] });
    return reply({ login: 'you', type: 'User', created_at: '2020-01-01T00:00:00Z' });
  };
  await fetchProfile(createClient({ token: 'theirs', fetchImpl }), 'you');
  const searches = urls.filter((u) => u.includes('/search/'));
  assert.equal(searches.length, 2);
  assert.ok(searches.every((u) => u.includes('is%3Apublic')));
});

test('a rate limit error says when it resets, and a server client uses its own base', async () => {
  const urls = [];
  const get = createClient({ base: '/api/github', fetchImpl: async (url) => { urls.push(url); return reply({}, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' }); } });
  await assert.rejects(get('/users/a'), (e) => e.resetAt === 1800000000000 && !/Connecting/.test(e.message));
  assert.equal(urls[0], '/api/github/users/a');
});

test('an account with no public repos still gets a profile', async () => {
  const run = async (repos) => {
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(url);
      if (url.includes('/repos')) return reply(repos);
      if (url.includes('user%3Anew')) return reply({ message: 'Validation Failed' }, 422);
      if (url.includes('/search/')) return reply({ total_count: 0, items: [] });
      return reply({ login: 'new', type: 'User', created_at: '2026-01-01T00:00:00Z' });
    };
    const profile = await fetchProfile(createClient({ fetchImpl }), 'new');
    return { total: profile.totalCommits, searches: urls.filter((u) => u.includes('/search/')).length };
  };
  assert.deepEqual(await run([]), { total: 0, searches: 1 });
  assert.deepEqual(await run([{ fork: false }]), { total: 0, searches: 2 });
});

test('search fallback reads public data only and ignores strangers commits', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.includes('/search/users')) return reply({ items: [{ login: 'Me', type: 'User', avatar_url: 'a' }] });
    if (url.includes('/search/repositories')) return reply({ items: [{ fork: false, private: false, stargazers_count: 4, language: 'Go', created_at: '2021-05-05T00:00:00Z' }] });
    if (url.includes('per_page=1') && url.includes('user%3AMe') && !url.includes('per_page=100')) return reply({ total_count: 8, items: [] });
    return reply({ total_count: 999, items: [{ ...commit('2026-01-01T10:00:00Z'), author: { login: 'me' } }, { ...commit('2026-01-02T10:00:00Z'), author: { login: 'someone' } }] });
  };
  const profile = await fetchProfileBySearch(createClient({ fetchImpl }), 'me');
  assert.equal(urls.length, 4);
  assert.ok(urls.every((u) => u.includes('/search/')));
  assert.equal(profile.commits.length, 1);
  assert.equal(profile.totalCommits, 8);
  assert.equal(profile.createdAt, '2021-05-05T00:00:00Z');
  assert.equal(profile.followers, null);
});

test('search fallback: empty account works, unknown name is reported', async () => {
  const nothing = reply.bind(null, { message: 'Validation Failed' }, 422);
  const empty = createClient({ fetchImpl: async (url) => (url.includes('/search/users') ? reply({ items: [{ login: 'new', type: 'User' }] }) : nothing()) });
  const profile = await fetchProfileBySearch(empty, 'new');
  assert.deepEqual([profile.repos.length, profile.commits.length, profile.totalCommits, profile.createdAt], [0, 0, 0, null]);
  await assert.rejects(fetchProfileBySearch(createClient({ fetchImpl: async () => nothing() }), 'ghost'), /not found/);
});
