# Git Kundli

Guna Milan for two developers, using GitHub activity instead of birth details. For fun only.

```bash
npm start      # http://localhost:3000
npm test
```

No dependencies and no build step. "Try a sample match" works offline.

## Three ways to bring in a person

| Way | Sees private repos | Setup |
|---|---|---|
| Type a username | No | None |
| Personal access token | Yes, the ones the token allows | Create a token |
| Connect with GitHub | Yes, if ticked | OAuth app client ID |

### Connect with GitHub

1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Use `http://localhost:3000` for both URLs and tick **Enable Device Flow**.
3. `GITHUB_CLIENT_ID=your_id npm start` (or put that line in `.env`). No client secret is needed.

Use Connect next to a developer. Each person enters a one-time code on github.com, so the second person can approve from their own phone.

### Privacy

- Tokens entered in the page stay in memory. Reloading forgets them. They are sent only to api.github.com.
- Only counts are shown. Private repo names are never displayed.
- **The OAuth `repo` scope also grants write access to private repos**; GitHub offers no read-only version.
  This app only reads. For read-only access, use a fine-grained token with "Metadata" and "Contents" set to
  read-only, or untick "Include private repos". Revoke access any time in GitHub → Settings → Applications.

## The 36 gunas

| Koota | Points | GitHub signal |
|---|---|---|
| Varna | 1 | Years on GitHub |
| Vashya | 2 | Whether you follow each other |
| Tara | 3 | Stars earned (log scale) |
| Yoni | 4 | Overlap of repo languages |
| Graha Maitri | 5 | Commit message length and conventional-commit habit |
| Gana | 6 | Morning (Deva), day (Manushya) or night (Rakshasa) committer |
| Bhakoot | 7 | Overlap of weekday pattern |
| Nadi | 8 | Starter, Finisher or Explorer; same type is a dosha |

18 or more is workable, 25 or more is good, 33 or more is excellent. Doshas and remedies are flavour and do not
change the score. The rules live in `public/js/engine.js`.

## Limits

- Timing uses up to the 100 most recent commits found by GitHub commit search, in each author's recorded timezone.
  Commit search covers default branches only, and commits made with someone's email by others can slip in.
- The commit count covers the person's own repos only. Counting everywhere repeats each commit once per repo copy.
- Up to 500 repos per person. Commit counts from search are approximate.

## Rate limits

Without a token GitHub allows 60 requests an hour and 10 searches a minute, shared by everything on your network
address. A new person costs 1 request per 100 repos plus 2, and 2 searches.

To get 5,000 an hour, start the server with a token. A fine-grained token with no extra permissions is enough:

```bash
GITHUB_TOKEN=your_token npm start      # or put GITHUB_TOKEN=... in .env
```

The token stays on the server, which uses it only for public lookups and only for requests from this machine.
Connecting either person also lends their token to the other person's lookup, again for public data only.

Public results are saved in the browser for 6 hours, so matching the same names again costs nothing. Results read
with a person's own token are never saved. Clear the site data to force a fresh fetch.


When the hourly limit is used up, the app switches by itself to GitHub's search API, which has a separate limit of
10 a minute (about one new match a minute). Followers, following and follow status are not available that way, and
account age is estimated from the oldest public repo (shown with a "+"). The result says when this happened.

## Saved demo match

`vinayskanse` and `vinaykanse` are saved in `public/js/snapshot.js` (public data, 20 Dec 2026). Both names are
pre-filled and that pair needs no API calls. The figures do not update; delete the pair from the file to fetch live.
