// GitHub REST access. A token, when given, stays in memory and is sent only to
// api.github.com. `base` can point at the local server's read-only proxy instead.

const API = 'https://api.github.com';
const MAX_REPO_PAGES = 5;

export class GitHubError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

export function normalizeLogin(input) {
  const login = String(input).trim().replace(/^https?:\/\/github\.com\//i, '').replace(/^@/, '').replace(/\/+$/, '');
  if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(login)) throw new GitHubError(`"${input}" is not a GitHub username.`, 400);
  return login;
}

export function createClient({ token, base = API, fetchImpl = (...args) => fetch(...args) } = {}) {
  return async function get(path, { allow404 = false } = {}) {
    const headers = { Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetchImpl(base + path, { headers });

    if (res.status === 404 && allow404) return { status: 404, data: null, headers: res.headers };
    if (res.ok) return { status: res.status, data: res.status === 204 ? null : await res.json(), headers: res.headers };

    if ((res.status === 403 || res.status === 429) && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.get('retry-after'))) {
      const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
      const hint = !token && base === API ? ' Connecting GitHub raises the limit a lot.' : '';
      const error = new GitHubError(`GitHub rate limit reached.${hint}`, res.status);
      error.resetAt = reset || Date.now() + 60_000;
      throw error;
    }
    if (res.status === 401) throw new GitHubError('GitHub rejected the token. Check it or connect again.', 401);
    if (res.status === 404) throw new GitHubError('GitHub user not found.', 404);
    throw new GitHubError(`GitHub request failed (${res.status}).`, res.status);
  };
}

/** Anyone can author a commit with any email and date, so drop impossible dates and duplicates. */
export function cleanCommits(items, now = new Date()) {
  const seen = new Set();
  const commits = [];
  for (const item of items) {
    const date = item.commit?.author?.date;
    const time = Date.parse(date);
    if (!date || Number.isNaN(time) || time > now.getTime() || time < Date.UTC(2008, 0, 1)) continue;
    const message = item.commit.message ?? '';
    const key = `${date}|${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    commits.push({ date, message });
  }
  return commits;
}

export async function fetchViewer(get) {
  const { data, headers } = await get('/user');
  // Classic and OAuth tokens list their scopes; fine-grained tokens send no header.
  const scopes = headers.get('x-oauth-scopes');
  const seesPrivate = scopes === null || scopes.split(',').map((s) => s.trim()).includes('repo');
  return { login: data.login, avatarUrl: data.avatar_url, seesPrivate };
}

const toRepo = (r) => ({ fork: r.fork, private: r.private, stars: r.stargazers_count, language: r.language });

async function fetchRepos(get, path) {
  const repos = [];
  for (let page = 1; page <= MAX_REPO_PAGES; page += 1) {
    const { data } = await get(`${path}&per_page=100&page=${page}`);
    repos.push(...data);
    if (data.length < 100) break;
  }
  return repos.map(toRepo);
}

/** viewer is the result of fetchViewer when `get` carries this person's own token. */
export async function fetchProfile(get, login, { viewer = null, now = new Date() } = {}) {
  const { data: user } = await get(`/users/${login}`);
  if (user.type !== 'User') throw new GitHubError(`${user.login} is an organisation. Kundli needs a person.`, 400);
  const repoPath = viewer
    ? '/user/repos?visibility=all&affiliation=owner'
    : `/users/${user.login}/repos?type=owner&sort=pushed`;
  // Anyone but the token's owner is searched in public repos only, so a borrowed
  // token never reveals what its owner can see privately.
  const scope = viewer ? '' : ' is:public';
  const query = encodeURIComponent(`author:${user.login} author-date:<=${now.toISOString().slice(0, 10)}${scope}`);
  // The unrestricted total counts a commit once per copy of its repo, so the
  // count shown is limited to the person's own repos.
  const ownQuery = `${query}+${encodeURIComponent(`user:${user.login}`)}`;
  // GitHub answers 422 to `user:` for an account with nothing searchable, so skip
  // that search when there are no original repos, and read a 422 as zero.
  const none = { data: { total_count: 0 } };
  const repoList = fetchRepos(get, repoPath);
  const ownCount = repoList.then((list) => (list.every((r) => r.fork)
    ? none
    : get(`/search/commits?q=${ownQuery}&per_page=1`).catch((error) => {
      if (error.status === 422) return none;
      throw error;
    })));
  const [repos, search, own] = await Promise.all([
    repoList,
    get(`/search/commits?q=${query}&sort=author-date&order=desc&per_page=100`),
    ownCount,
  ]);
  return {
    login: user.login,
    name: user.name || user.login,
    avatarUrl: user.avatar_url,
    createdAt: user.created_at,
    followers: user.followers,
    following: user.following,
    repos,
    privateKnown: Boolean(viewer?.seesPrivate),
    commits: cleanCommits(search.data.items, now),
    totalCommits: own.data.total_count,
  };
}

/**
 * Public fallback for when the hourly limit is used up: GitHub's search API has
 * its own per-minute limit. It cannot tell followers, following or join date,
 * so those are left empty and the age is estimated from the oldest repo.
 */
export async function fetchProfileBySearch(get, login, { now = new Date() } = {}) {
  // GitHub answers 422 when a search names nobody, or somebody with nothing to show.
  const search = (kind, q, extra = '') => get(`/search/${kind}?q=${encodeURIComponent(q)}${extra}`).catch((error) => {
    if (error.status === 422) return { data: { total_count: 0, items: [] } };
    throw error;
  });
  const want = login.toLowerCase();
  const { data: found } = await search('users', `user:${login}`);
  const user = found.items.find((u) => u.login.toLowerCase() === want);
  if (!user) throw new GitHubError('GitHub user not found.', 404);
  if (user.type !== 'User') throw new GitHubError(`${user.login} is an organisation. Kundli needs a person.`, 400);

  const { data: repos } = await search('repositories', `user:${user.login} fork:true`, '&per_page=100');
  const query = `author:${user.login} author-date:<=${now.toISOString().slice(0, 10)} is:public`;
  const { data: commits } = await search('commits', query, '&sort=author-date&order=desc&per_page=100');
  const own = repos.items.some((r) => !r.fork) ? (await search('commits', `${query} user:${user.login}`, '&per_page=1')).data.total_count : 0;

  return {
    login: user.login,
    name: user.login,
    avatarUrl: user.avatar_url,
    createdAt: repos.items.map((r) => r.created_at).sort()[0] ?? null,
    ageEstimated: true,
    followers: null,
    following: null,
    repos: repos.items.map(toRepo),
    privateKnown: false,
    // Commit search can return strangers' commits, so keep only this person's.
    commits: cleanCommits(commits.items.filter((c) => c.author?.login?.toLowerCase() === want), now),
    totalCommits: own,
  };
}

export async function checkFollow(get, from, to) {
  const { status } = await get(`/users/${from}/following/${to}`, { allow404: true });
  return status === 204;
}
