// Two made-up developers so the app can be shown without network or rate limits.

function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const pick = (rand, list) => list[Math.floor(rand() * list.length)];

function commits(seed, hours, days, messages) {
  const rand = random(seed);
  const list = [];
  while (list.length < 100) {
    const date = new Date(Date.UTC(2026, 8, 1) + Math.floor(rand() * 90) * 86400000);
    if (!days.includes(date.getUTCDay()) && rand() < 0.85) continue;
    const hour = String(pick(rand, hours)).padStart(2, '0');
    list.push({ date: `${date.toISOString().slice(0, 10)}T${hour}:15:00.000+05:30`, message: pick(rand, messages) });
  }
  return list;
}

function repos(spec) {
  return spec.flatMap(([count, language, extra = {}]) =>
    Array.from({ length: count }, () => ({ language, fork: false, private: false, stars: 2, ...extra })));
}

export const DEMO = {
  a: {
    login: 'asha-nightowl',
    name: 'Asha (sample)',
    avatarUrl: '',
    createdAt: '2019-03-10T00:00:00Z',
    followers: 214,
    following: 80,
    privateKnown: true,
    totalCommits: 1840,
    repos: repos([[14, 'TypeScript', { stars: 9 }], [9, 'Python'], [4, 'Rust'], [6, 'JavaScript', { fork: true }], [11, 'TypeScript', { private: true }]]),
    commits: commits(7, [22, 23, 23, 0, 1, 1, 2, 15, 17], [0, 2, 4, 6], [
      'feat: add realtime leaderboard', 'fix: race in websocket reconnect', 'chore: bump deps', 'refactor: split auth service', 'wip', 'docs: explain the deploy steps',
    ]),
  },
  b: {
    login: 'ravi-earlybird',
    name: 'Ravi (sample)',
    avatarUrl: '',
    createdAt: '2021-07-22T00:00:00Z',
    followers: 58,
    following: 131,
    privateKnown: true,
    totalCommits: 620,
    repos: repos([[8, 'Python'], [5, 'TypeScript', { stars: 4 }], [3, 'Jupyter Notebook'], [13, 'Python', { fork: true }], [5, 'Python', { private: true }]]),
    commits: commits(21, [6, 7, 7, 8, 9, 10, 14, 20], [1, 2, 3, 4, 5], [
      'Add data loader', 'fix typo', 'Update README', 'Train model with new features', 'fix', 'Clean up notebook outputs',
    ]),
  },
  follows: { aFollowsB: true, bFollowsA: false },
};
