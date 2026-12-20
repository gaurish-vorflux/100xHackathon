// Hangs a limbu mirchi on your own "good enough" GitHub repos, to keep nazar away.

const ALWAYS = ['wispr-blow']; // your best repos: protected whatever they score
const GOOD_ENOUGH = 4;

// "/owner/repo/anything" -> { owner, repo }, otherwise null.
function repoFromPath(pathname) {
  const [owner, repo] = pathname.split('/').filter(Boolean);
  return owner && repo ? { owner, repo } : null;
}

function score({ stars, forks, website, description, readme }) {
  return (stars > 0 ? 2 : 0) + (forks > 0 ? 1 : 0) + (website ? 2 : 0) +
    (description ? 1 : 0) + (readme ? 1 : 0);
}

// Reads the signals from a repo's front page.
function signals(doc) {
  const about = [...doc.querySelectorAll('h2')]
    .find((h) => h.textContent.trim() === 'About')?.parentElement;
  const count = (suffix) =>
    parseFloat(doc.querySelector(`a[href$="/${suffix}"]`)?.textContent) || 0;
  const og = doc.querySelector('meta[property="og:description"]')?.content || '';
  return {
    stars: count('stargazers'),
    forks: count('forks'),
    website: !!about?.querySelector('a[href^="http"]'),
    // GitHub fills this filler text in when a repo has no description.
    description: og !== '' && !og.startsWith('Contribute to '),
    readme: !!doc.querySelector('article.markdown-body'),
  };
}

function start() {
  const ID = 'limbu-mirchi';
  const verdicts = new Map(); // "owner/repo" -> Promise<boolean>

  async function judge({ owner, repo }) {
    if (ALWAYS.includes(repo.toLowerCase())) return true;
    // Fetch the front page so issues, files etc. get the same verdict.
    const res = await fetch(`/${owner}/${repo}`);
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    return score(signals(doc)) >= GOOD_ENOUGH;
  }

  // The repo on screen, only if it belongs to the signed-in user.
  function myRepo() {
    const me = document.querySelector('meta[name="user-login"]')?.content;
    const at = repoFromPath(location.pathname);
    return me && at && at.owner.toLowerCase() === me.toLowerCase() ? at : null;
  }

  const keyOf = (at) => (at ? `${at.owner}/${at.repo}`.toLowerCase() : '');

  async function update() {
    const at = myRepo();
    const key = keyOf(at);
    let protect = false;
    if (at) {
      if (!verdicts.has(key)) verdicts.set(key, judge(at));
      try {
        protect = await verdicts.get(key);
      } catch (err) {
        verdicts.delete(key); // try again on the next tick
        console.warn('limbu mirchi:', err.message);
      }
      if (keyOf(myRepo()) !== key) return; // moved on while we were fetching
    }
    const charm = document.getElementById(ID);
    if (!protect) return charm?.remove();
    if (charm) return;
    const img = document.createElement('img');
    img.id = ID;
    img.src = chrome.runtime.getURL('limbu-mirchi.svg');
    img.alt = 'Limbu mirchi: buri nazar wale, tera muh kala';
    img.style.cssText =
      'position:fixed;top:96px;right:12px;width:clamp(56px,6vw,96px);z-index:100;pointer-events:none';
    document.body.append(img);
  }

  // GitHub swaps pages without reloading, so keep checking. Cheap: verdicts are cached.
  update();
  setInterval(update, 1000);
}

if (typeof module !== 'undefined') module.exports = { repoFromPath, score, signals, GOOD_ENOUGH };
else if (!document.currentScript?.hasAttribute('data-practice')) start();
