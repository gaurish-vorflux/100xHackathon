// Pure scoring logic: no DOM, no network. Modelled on Ashtakoot Guna Milan
// (8 kootas, 36 gunas), with GitHub activity in place of birth details.

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MAX_GUNAS = 36;

const ANIMALS = {
  JavaScript: 'Monkey', TypeScript: 'Elephant', Python: 'Snake', Go: 'Gopher', Rust: 'Crab',
  Java: 'Buffalo', C: 'Lion', 'C++': 'Tiger', 'C#': 'Horse', Ruby: 'Cat', PHP: 'Ox',
  Swift: 'Swallow', Kotlin: 'Deer', Shell: 'Dog', HTML: 'Peacock', CSS: 'Parrot',
  'Jupyter Notebook': 'Owl', Dart: 'Hummingbird', Solidity: 'Fox',
};

const VARNAS = ['Shishya (learner)', 'Vaishya (builder)', 'Kshatriya (veteran)', 'Rishi (sage)'];

// Points out of 6 for each pair of temperaments.
const GANA_POINTS = {
  Deva: { Deva: 6, Manushya: 5, Rakshasa: 1 },
  Manushya: { Deva: 5, Manushya: 6, Rakshasa: 3 },
  Rakshasa: { Deva: 1, Manushya: 3, Rakshasa: 6 },
};

const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const half = (n) => Math.round(n * 2) / 2;
const sum = (list) => list.reduce((total, n) => total + n, 0);
const ratio = (part, whole) => (whole ? part / whole : 0);
const shares = (counts) => counts.map((n) => ratio(n, sum(counts)));
const overlap = (p, q) => sum(p.map((v, i) => Math.min(v, q[i])));

/** Reads hour and weekday in the author's own timezone, straight from the ISO string. */
export function localTime(iso) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d)/.exec(iso);
  if (!m) return null;
  return { hour: Number(m[4]), day: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay() };
}

export function summarize(profile, now = new Date()) {
  const repos = profile.repos;
  const own = repos.filter((r) => !r.fork);
  const hourCounts = new Array(24).fill(0);
  const dayCounts = new Array(7).fill(0);
  let subjectChars = 0;
  let conventional = 0;
  let tiny = 0;
  let timed = 0;

  for (const commit of profile.commits) {
    const time = localTime(commit.date);
    if (!time) continue;
    timed += 1;
    hourCounts[time.hour] += 1;
    dayCounts[time.day] += 1;
    const subject = commit.message.split('\n')[0].trim();
    subjectChars += subject.length;
    if (/^(feat|fix|chore|docs|refactor|test|style|perf|ci|build|revert)(\([^)]*\))?!?:/i.test(subject)) conventional += 1;
    if (subject.length < 10) tiny += 1;
  }

  const hourShare = shares(hourCounts);
  const dayShare = shares(dayCounts);
  const morningShare = sum(hourShare.slice(5, 12));
  const nightShare = sum(hourShare.slice(21)) + sum(hourShare.slice(0, 5));

  const langCounts = {};
  for (const repo of own) {
    if (repo.language) langCounts[repo.language] = (langCounts[repo.language] || 0) + 1;
  }
  const langTotal = sum(Object.values(langCounts));
  const languages = Object.entries(langCounts)
    .map(([name, count]) => ({ name, share: count / langTotal }))
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));

  const forked = repos.length - own.length;
  const totalCommits = profile.totalCommits ?? timed;
  const years = profile.createdAt ? Math.max(0, (now - new Date(profile.createdAt)) / (365.25 * 24 * 3600 * 1000)) : null;
  const tier = years === null ? null : years < 2 ? 0 : years < 5 ? 1 : years < 9 ? 2 : 3;
  const commitsPerRepo = ratio(totalCommits, own.length);

  // With no repos at all there is no building style to read.
  let nadi = repos.length ? 'Aadi (Starter)' : null;
  if (ratio(forked, repos.length) >= 0.4) nadi = 'Antya (Explorer)';
  else if (commitsPerRepo >= 25) nadi = 'Madhya (Finisher)';

  let gana = null;
  if (timed) gana = nightShare >= 0.35 ? 'Rakshasa' : morningShare >= 0.35 ? 'Deva' : 'Manushya';

  return {
    login: profile.login,
    publicRepos: repos.filter((r) => !r.private).length,
    privateRepos: profile.privateKnown ? repos.filter((r) => r.private).length : null,
    ownRepos: own.length,
    forkedRepos: forked,
    stars: sum(own.map((r) => r.stars)),
    followers: profile.followers,
    following: profile.following,
    totalCommits,
    sampledCommits: timed,
    hourShare,
    dayShare,
    peakHour: timed ? hourCounts.indexOf(Math.max(...hourCounts)) : null,
    morningShare,
    nightShare,
    deepNightShare: sum(hourShare.slice(0, 5)),
    weekendShare: dayShare[0] + dayShare[6],
    avgSubject: timed ? subjectChars / timed : null,
    conventionalShare: ratio(conventional, timed),
    tinyShare: ratio(tiny, timed),
    languages,
    primaryLanguage: languages[0]?.name ?? null,
    animal: languages[0] ? ANIMALS[languages[0].name] ?? 'Unicorn' : null,
    years,
    tier,
    varna: tier === null ? 'Unknown' : VARNAS[tier],
    ageEstimated: Boolean(profile.ageEstimated),
    gana,
    nadi,
  };
}

function kootas(a, b, follows) {
  const hasTime = a.sampledCommits > 0 && b.sampledCommits > 0;
  const hasLang = a.languages.length > 0 && b.languages.length > 0;
  const list = [];
  const add = (name, meaning, max, score, aValue, bValue, note, missing = false) =>
    list.push({ name, meaning, max, score: missing ? max / 2 : half(score), aValue, bValue, note: missing ? 'Not enough data, so half points are given.' : note, missing });

  const tierGap = Math.abs(a.tier - b.tier);
  add('Varna', 'Experience level', 1, tierGap <= 1 ? 1 : tierGap === 2 ? 0.5 : 0, a.varna, b.varna,
    tierGap <= 1 ? 'You are at a similar stage.' : 'One of you will be doing the mentoring.', a.tier === null || b.tier === null);

  const ab = follows.aFollowsB === true;
  const ba = follows.bFollowsA === true;
  const bond = ab && ba ? 2 : ab || ba ? 1.5 : 0.5;
  // null means GitHub could not be asked, which is different from "does not follow".
  const unasked = follows.aFollowsB === null || follows.bFollowsA === null;
  const followText = (value) => (value === null ? 'Unknown' : value === true ? 'Follows' : 'Does not follow');
  add('Vashya', 'Mutual attraction', 2, bond, followText(follows.aFollowsB), followText(follows.bFollowsA),
    ab && ba ? 'You follow each other.' : ab || ba ? 'One-sided interest so far.' : 'Strangers. Press that follow button.', unasked);

  const starGap = Math.abs(Math.log10(a.stars + 1) - Math.log10(b.stars + 1));
  add('Tara', 'Star power', 3, 3 * clamp(1 - starGap / 3), `${a.stars} stars`, `${b.stars} stars`,
    starGap < 0.7 ? 'Your stars are aligned.' : 'One star shines much brighter.');

  let yoni = 0;
  if (hasLang) {
    const names = [...new Set([...a.languages, ...b.languages].map((l) => l.name))];
    const vector = (s) => names.map((n) => s.languages.find((l) => l.name === n)?.share ?? 0);
    yoni = 4 * overlap(vector(a), vector(b));
    if (a.primaryLanguage === b.primaryLanguage) yoni = Math.max(yoni, 3);
  }
  const tongue = (s) => (s.primaryLanguage ? `${s.animal} · ${s.primaryLanguage}` : 'No public code');
  add('Yoni', 'Language chemistry', 4, yoni, tongue(a), tongue(b),
    yoni >= 3 ? 'You speak the same tongue.' : yoni >= 1.5 ? 'Some shared vocabulary.' : 'You will need an API between you.', !hasLang);

  let maitri = 0;
  if (hasTime) {
    const lengthSim = ratio(Math.min(a.avgSubject, b.avgSubject), Math.max(a.avgSubject, b.avgSubject));
    maitri = 5 * (lengthSim + 1 - Math.abs(a.conventionalShare - b.conventionalShare)) / 2;
  }
  const style = (s) => (s.avgSubject === null ? 'No commits' : `${Math.round(s.avgSubject)} chars per message`);
  add('Graha Maitri', 'Commit message friendship', 5, maitri, style(a), style(b),
    maitri >= 4 ? 'Your git logs read like one author.' : 'Code review will be a lively place.', !hasTime);

  const gana = hasTime ? GANA_POINTS[a.gana][b.gana] : 0;
  add('Gana', 'Commit-hour temperament', 6, gana, a.gana ?? 'Unknown', b.gana ?? 'Unknown',
    gana >= 5 ? 'Your body clocks agree.' : 'One sleeps while the other pushes.', !hasTime);

  const week = hasTime ? overlap(a.dayShare, b.dayShare) : 0;
  const weekend = (s) => `${Math.round(s.weekendShare * 100)}% on weekends`;
  add('Bhakoot', 'Weekly rhythm', 7, 7 * clamp((week - 0.4) / 0.5), weekend(a), weekend(b),
    week >= 0.75 ? 'You ship on the same days.' : 'Your weeks run on different calendars.', !hasTime);

  const sameNadi = a.nadi === b.nadi;
  const cancelled = sameNadi && hasLang && a.primaryLanguage !== b.primaryLanguage;
  add('Nadi', 'Builder type (opposites complete)', 8, !sameNadi ? 8 : cancelled ? 4 : 0, a.nadi ?? 'Unknown', b.nadi ?? 'Unknown',
    !sameNadi ? 'Different building styles balance each other.'
      : cancelled ? 'Nadi dosha, partly cancelled by different main languages.'
        : 'Nadi dosha: you both build the same way.', a.nadi === null || b.nadi === null);

  return list;
}

export function doshas(s) {
  const found = [];
  if (s.deepNightShare >= 0.2) found.push({ name: 'Manglik (midnight) dosha', why: `${Math.round(s.deepNightShare * 100)}% of commits land between 12 and 5 AM.`, remedy: 'No git push after midnight for 11 Tuesdays.' });
  if (s.weekendShare >= 0.35) found.push({ name: 'Shani (weekend) dosha', why: `${Math.round(s.weekendShare * 100)}% of commits are on weekends.`, remedy: 'Keep one Saturday completely free of terminals.' });
  if (s.tinyShare >= 0.3) found.push({ name: 'Rahu (vague message) dosha', why: `${Math.round(s.tinyShare * 100)}% of messages are under 10 characters.`, remedy: 'Write "why", not "fix", for your next 21 commits.' });
  if (s.forkedRepos >= 4 && s.forkedRepos > s.ownRepos) found.push({ name: 'Kaal Sarp (fork) dosha', why: `${s.forkedRepos} forks against ${s.ownRepos} original repos.`, remedy: 'Finish one original project and give it a README.' });
  if (s.privateRepos !== null && s.privateRepos > s.publicRepos) found.push({ name: 'Gupt (secret repo) dosha', why: `${s.privateRepos} private repos against ${s.publicRepos} public.`, remedy: 'Open-source one side project at an auspicious hour.' });
  return found;
}

export function verdict(total) {
  if (total >= 33) return { title: 'Uttam Milan', line: 'Ship it straight to production.', level: 'good' };
  if (total >= 25) return { title: 'Shubh Milan', line: 'Approved. Great pair to build with.', level: 'good' };
  if (total >= 18) return { title: 'Madhyam Milan', line: 'LGTM with comments. Workable with effort.', level: 'warning' };
  return { title: 'Merge Conflict', line: 'Resolve differences before pairing.', level: 'critical' };
}

export function match(profileA, profileB, follows = {}, now = new Date()) {
  const a = summarize(profileA, now);
  const b = summarize(profileB, now);
  const list = kootas(a, b, follows);
  const total = sum(list.map((k) => k.score));
  return { a, b, kootas: list, total, verdict: verdict(total), doshas: { a: doshas(a), b: doshas(b) } };
}
