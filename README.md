<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
    <img src="docs/assets/banner-light.svg" alt="No Fluff: what's really in this post?" width="100%">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1f7a4a?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Next.js-16-111111?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/API%20keys-optional-1f7a4a?style=flat-square" alt="API keys: optional">
  <img src="https://img.shields.io/badge/research-OpenAlex-e4362b?style=flat-square" alt="Research from OpenAlex">
</p>

<p align="center">
  <b>Paste a LinkedIn post. See what's really in it.</b><br>
  It reads the post's nutrition label, checks each claim against real research, and grades the fluff A to E.
</p>

<p align="center">
  <a href="#how-it-works">How it works</a> ·
  <a href="#what-you-get">What you get</a> ·
  <a href="#run-your-own">Run your own</a> ·
  <a href="docs/setup.md">Setup guide</a>
</p>

<br>

## What is this

Paste a LinkedIn post or an article link. No Fluff reads the "nutrition label" of the post.

It spots the fluff: hype, "studies show" with no study, numbers with no source, one person's story used as proof.

Then it checks each claim against published research, and shows you what the post says next to what the evidence says. Every verdict cites its papers.

There are three aisles:

- **Check a post** (`/`): the grade, the label, and a claim-by-claim evidence check.
- **Fact Snacks** (`/snacks`): bite-sized findings from new research, synced weekly from The Daily Reader.
- **Play** (`/play`): Fact or Fluff, Colour Code and Guess the Number, with new rounds every day.

## Why open source

A tool that judges other people's claims should show its own working.

Every rule, weight and threshold sits in `lib/`, and the How it works page (`/how`) spells out the maths. You can check how a grade was reached, and disagree with it.

Fork it, tune the word lists, and point it at whatever posts annoy you most.

## Caveats

- **OpenAlex has limits.** Searches are keyless and come from each visitor's browser, at about 100 a day per network. It only covers English-language works that have an abstract.
- **It reads abstracts, not papers.** A finding stated only in the body of a paper will be missed.
- **Six papers is a sample.** Each claim is checked against the 6 closest papers, not a full review of the field.
- **A research match isn't proof.** "Not proven" means "not found in the closest research", not "false". A supporting paper doesn't make a post right either.
- **The rules can misjudge.** The fluff signals come from hand-built word lists. They will miss new phrasings, and can flag a careful sentence that happens to sound like hype.
- **The model is small, unless you add the AI reader.** Out of the box, the claim reader is a small, general-purpose model that can misread hedged or technical language. The optional AI reader is better at nuance but can still be wrong. Either way, every verdict shows its papers and says which reader judged it. Confidence is capped at 92%.
- **The AI reader sends text out.** With it on, the post's sentences and the paper abstracts go through the app's server to the switchboard's AI providers. Without it, everything stays in the browser.
- **Some links won't open.** Pages behind a login can't be read. Paste the text instead.
- **The first check is slow.** The claim reader is about 90 MB. It downloads once, then it's cached.

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/how-it-works-dark.svg">
    <img src="docs/assets/how-it-works-light.svg" alt="A post goes into the browser, which spots fluff, finds papers on OpenAlex, reads them with a small open model, and returns a grade and verdicts" width="100%">
  </picture>
</p>

Almost everything runs in your browser. The only server steps are opening a link you paste and, if you switch it on, the AI reader. No post text is stored.

It works with no API keys. One optional add-on makes the reading sharper:

| Part | How | Limit |
|---|---|---|
| Fluff signals | Plain rules in `lib/engine.ts` | none |
| Research search | OpenAlex meaning-based search, called from each visitor's browser (keyless) | about 100 searches a day per visitor's network |
| Claim reader | Open model `Xenova/nli-deberta-v3-xsmall` via Transformers.js, runs in the browser (about 90 MB, downloaded once, then cached) | none |
| Link reader | The app's own `/api/fetch` route (a Vercel function) | Vercel free tier |
| AI reader (optional) | The app's `/api/ai` route calls my Inference Switchboard on its `json` lane. It picks the claims, phrases a research-style search, and reads the abstracts. Quotes it can't show in the abstract are thrown out. Off or busy: the small model above takes over | the app's daily cap on the switchboard; repeat posts come from a 7-day cache |

Checked claims are cached in the visitor's browser, so repeat checks cost nothing.

## What you get

| | |
|---|---|
| **Polygraph** | A live trace of the post, sentence by sentence, with the fluff score and grade |
| **A–E fluff grade** | From A (sourced) to E (pure fluff), scored 0 to 100 |
| **Fluff Facts label** | A nutrition label for the post: saturated hype, artificial numbers, "studies show", added anecdotes, research protein |
| **What the post says / The truth** | The post's main claim next to what the research found |
| **Fluff → Fact** | For claims that aren't backed, the most relevant finding on the topic, with its paper |
| **Claim-by-claim evidence** | Up to four claims, each with a verdict, a confidence, and the papers behind it |
| **Fact Snacks** | Short findings from recently published, peer-reviewed papers, refreshed weekly |
| **Play** | Three daily games and a streak |
| **How it works page** | The full method: signals, search, stance, weights and the scoring formula |
| **Five colours** | Mint, lilac, pink, tomato or navy, remembered on your device |

## Run your own

You need Node. No keys, no accounts, no environment variables.

```bash
git clone https://github.com/soorajramplum-netizen/no-fluff.git
cd no-fluff
npm install && npm run dev
```

The [setup guide](docs/setup.md) covers building, the weekly Fact Snacks sync, and deploying to Vercel.

## Files that matter

| File | What it holds |
|---|---|
| [`lib/engine.ts`](lib/engine.ts) | Fluff signals and claim picking. The word lists you'd tune |
| [`lib/evidence.ts`](lib/evidence.ts) | OpenAlex search, the claim reader, and verdicts |
| [`lib/score.ts`](lib/score.ts) | The fluff score and A–E grades |
| [`app/api/fetch/route.ts`](app/api/fetch/route.ts) | The link reader, the app's only server code |
| [`components/HowItWorks.tsx`](components/HowItWorks.tsx) | The method page. Its numbers mirror `lib/` |
| `content/` | Fact Snacks, curated headlines, and the game rounds |
| [`scripts/sync_digest.py`](scripts/sync_digest.py) | The weekly Fact Snacks sync |

## Third-party

| Part | License |
|---|---|
| Research data from [OpenAlex](https://openalex.org) | CC0 |
| [Transformers.js](https://github.com/huggingface/transformers.js) (loaded from jsDelivr) | Apache 2.0 |
| `Xenova/nli-deberta-v3-xsmall` model (from Hugging Face) | Apache 2.0 |
| Libre Franklin and Shrikhand fonts (via `next/font/google`) | SIL Open Font License 1.1 |

Colour Code uses brand names and their colours for a guessing game. Those names belong to their owners.

## License

MIT. Use it, fork it, build your own.
