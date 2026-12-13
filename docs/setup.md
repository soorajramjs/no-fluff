# Setup guide

Everything you need to run No Fluff on your own machine, keep Fact Snacks fresh, and put it on Vercel.

No Fluff runs with no API keys. One optional add-on, the AI reader, needs two environment variables (see below).

## Run it

You need Node and npm.

```
npm install
npm run dev        # http://localhost:3000
npm run build      # must pass before pushing
```

## What runs where

| Part | How | Limit |
|---|---|---|
| Fluff signals | Plain rules in `lib/engine.ts` | none |
| Research search | OpenAlex meaning-based search, called from each visitor's browser (keyless) | about 100 searches a day per visitor's network |
| Claim reader | Open model `Xenova/nli-deberta-v3-xsmall` via Transformers.js, runs in the browser (about 90 MB, downloaded once, then cached) | none |
| Link reader | The app's own `/api/fetch` route (a Vercel function) | Vercel free tier |
| AI reader (optional) | The app's `/api/ai` route, through the Inference Switchboard's `json` lane | the app's daily cap on the switchboard |

Checked claims are cached in the visitor's browser, so repeat checks cost nothing.

## Optional: the AI reader

With it on, an AI model picks the claims, writes a research-style search for each, and reads the six abstracts. Without it, the rules and the small in-browser model do that job. Nothing else changes: papers still come only from OpenAlex, and the grade maths is the same.

1. In the switchboard folder: `npm run new-app-key -- no-fluff 300` (300 calls a day; one check uses about 5), then `npm run sync-keys`.
2. Copy `.env.example` to `.env.local` and fill in `SWITCHBOARD_URL` and `SWITCHBOARD_KEY`. On Vercel, add the same two under Project > Settings > Environment Variables and redeploy.
3. Check a post. Each verdict card says "Read by an AI model" or "Read by the small in-browser model".

Guards: quotes the AI gives must appear in the abstract or its reading is dropped; temperature is 0; identical requests reuse the switchboard's answer for 7 days; each visitor gets at most 40 AI requests per 10 minutes. If the switchboard is busy (503), the app waits a minute and uses the small model meanwhile.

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
