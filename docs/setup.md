# Setup guide

Everything you need to run No Fluff on your own machine, keep Fact Snacks fresh, and put it on Vercel.

No Fluff needs no API keys and no environment variables.

## Run it

You need Node and npm.

```
npm install
npm run dev        # http://localhost:3000
npm run build      # must pass before pushing
```

## No API keys, nothing to run out

| Part | How | Limit |
|---|---|---|
| Fluff signals | Plain rules in `lib/engine.ts` | none |
| Research search | OpenAlex meaning-based search, called from each visitor's browser (keyless) | about 100 searches a day per visitor's network |
| Claim reader | Open model `Xenova/nli-deberta-v3-xsmall` via Transformers.js, runs in the browser (about 90 MB, downloaded once, then cached) | none |
| Link reader | The app's own `/api/fetch` route (a Vercel function) | Vercel free tier |

Checked claims are cached in the visitor's browser, so repeat checks cost nothing.

## Fact Snacks: weekly digest sync

`scripts/sync_digest.py` reads the **Research Papers** sheet of The Daily Reader's tracker workbook (read-only) and writes every consumer / marketing paper to `content/snacks.json`.
Hand-written headlines in `content/snacks_curated.json` (matched by paper link) win over automatic ones.

- Run by hand: `npm run sync` (needs Python).
- Point it at your own tracker file: set the `DIGEST_TRACKER` environment variable, or put the file's full path on the first line of `scripts/tracker_path.txt` (git-ignored, so your path stays on your machine).
- `python scripts/sync_digest.py --commit` also commits `content/snacks.json` if the folder is a git repo.
- Automatic: Windows Task Scheduler task **"No Fluff weekly digest sync"**, Fridays 16:00 (runs on next start-up if the laptop was off). It runs `scripts/weekly_sync.cmd`. Log: `logs/sync.log`.
- The task also commits the new `content/snacks.json`. Push it with GitHub Desktop and Vercel redeploys.

If you fork this without a digest of your own, skip the sync. The app reads whatever is in `content/snacks.json`.

## Deploy

1. GitHub Desktop: File → Add local repository → your `no-fluff` folder → Publish (`.gitignore` keeps `node_modules`, `.next`, `prototype/`, `logs/` off GitHub).
2. Vercel: Add New → Project → import the repo. No environment variables needed.

## Prototypes

`prototype/` holds the HTML prototypes the design came from (not deployed, and kept off GitHub).
