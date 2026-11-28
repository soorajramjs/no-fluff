# No Fluff

*By Sooraj Ram*

Paste a LinkedIn post or article link. No Fluff reads the "nutrition label" of the post, checks each claim against real research, and tells you what the post says versus what the evidence says.

Three aisles:
- **Check a post** (`/`): Polygraph, A–E fluff grade, the Fluff Facts label, "What the post says / The truth", Fluff → Fact, and a claim-by-claim evidence check with cited papers.
- **Fact Snacks** (`/snacks`): bite-sized findings from new research, synced weekly from The Daily Reader.
- **Play** (`/play`): Fact or Fluff, Colour Code and Guess the Number, new rounds every day.

## Run it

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

`scripts/sync_digest.py` reads the **Research Papers** sheet of the Digest Tracker (read-only) and writes every consumer / marketing paper to `content/snacks.json`.
Hand-written headlines in `content/snacks_curated.json` (matched by paper link) win over automatic ones.

- Run by hand: `npm run sync`
- Automatic: Windows Task Scheduler task **"No Fluff weekly digest sync"**, Fridays 16:00 (runs on next start-up if the laptop was off). Log: `logs/sync.log`.
- Once this folder is a git repo, the task also commits the new `content/snacks.json`. Push it with GitHub Desktop and Vercel redeploys.

## Deploy

1. GitHub Desktop: File → Add local repository → `D:\Musings\no-fluff` → Publish (`.gitignore` keeps `node_modules`, `.next`, `prototype/`, `logs/` off GitHub).
2. Vercel: Add New → Project → import the repo. No environment variables needed.

`prototype/` holds the HTML prototypes the design came from (not deployed).
