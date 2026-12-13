/* Methodology page. Every number here mirrors the code in lib/engine.ts, lib/evidence.ts and lib/score.ts:
   change one, change the other. */

const F = ({ children }: { children: React.ReactNode }) => <pre className="formula">{children}</pre>;

export default function HowItWorks() {
  return (
    <section className="page on method">
      <div className="shead">
        <h1>How it <em style={{ color: 'var(--red)' }}>works</em></h1>
        <p className="lede" style={{ margin: 0 }}>The method behind every verdict: what we measure, which models read the research, and exactly how a score is calculated.</p>
      </div>

      <div className="trust">
        <div><b>300M+</b><span>scholarly works searchable via OpenAlex</span></div>
        <div><b>k = 6</b><span>nearest papers retrieved per claim</span></div>
        <div><b>≤ 30</b><span>abstract sentences read per claim</span></div>
        <div><b>0</b><span>verdicts issued without a cited source</span></div>
      </div>

      <article className="paper">
        <h2><span>Abstract</span></h2>
        <p>
          No Fluff estimates how well a marketing post is supported by published research. It combines three layers:
          (1) a rule-based detector of rhetorical &ldquo;fluff&rdquo; signals, (2) dense semantic retrieval of the most relevant
          scholarly papers for each factual claim, and (3) a natural-language-inference (NLI) model that classifies each
          retrieved abstract as supporting, contradicting or neutral to the claim. Stance evidence is weighted by citation
          impact, venue and retrieval rank, aggregated into a seven-level verdict with a confidence estimate, and combined
          with the rule signals into a 0–100 fluff score and an A–E grade. All inference runs on the reader&apos;s device; no
          post text is stored.
        </p>

        <h2><span>1</span>Signal detection</h2>
        <p>The post is segmented into sentences (line breaks count as boundaries, since social posts rarely use full stops). Each sentence is scanned with curated lexicons and patterns:</p>
        <div className="tablewrap"><table>
          <thead><tr><th>Signal</th><th>What counts</th><th>Weight</th></tr></thead>
          <tbody>
            <tr><td>Appeal to unnamed research</td><td>&ldquo;studies show&rdquo;, &ldquo;research proves&rdquo;, &ldquo;experts agree&rdquo; (18 patterns)</td><td>+3.0 fluff</td></tr>
            <tr><td>Unsourced quantity</td><td>a percentage, multiplier or count with no source in the same sentence</td><td>+2.0 fluff</td></tr>
            <tr><td>Hype</td><td>&ldquo;game-changer&rdquo;, &ldquo;secret&rdquo;, &ldquo;X is dead&rdquo;, engagement bait (22 patterns)</td><td>+1.5 fluff</td></tr>
            <tr><td>Anecdote as proof</td><td>first-person results: &ldquo;I tested&rdquo;, &ldquo;my client&rdquo;, &ldquo;we got&rdquo;</td><td>+1.5 fluff</td></tr>
            <tr><td>Attributed source</td><td>named researchers or bodies, a year in brackets, &ldquo;et al.&rdquo;, a DOI or link (max 2 per sentence)</td><td>+3.0 support</td></tr>
          </tbody>
        </table></div>

        <h2><span>2</span>Claim extraction</h2>
        <p>Not every sentence is a testable claim. Each sentence gets a claim score (main terms below); those scoring ≥ 3 qualify, and the top four are checked:</p>
        <F>{`claim score = 2·[number] + 2·[causal or comparative verb] + 1·[general subject: people, brands, ads…]
            + 1·[appeal to research] + 1·[attributed source]
            − 6·[question, or < 4 content words] − 4·[anecdote] − 3·[plan or opinion: "I'd", "let's"]`}</F>
        <p>Before retrieval each claim is normalised: framing (&ldquo;Unpopular opinion:&rdquo;, &ldquo;Studies show that&rdquo;) and attributions (&ldquo;X&apos;s analysis found that…&rdquo;) are removed, and a trailing contrast (&ldquo;…, not by loyalty&rdquo;) is split off, so the model tests the core assertion. Posts with no qualifying claim and no sources are labelled <i>opinion</i> and are not graded.</p>
        <p><b>With the AI reader on</b> (see step 4), an AI model picks up to four claims instead, restates each as one testable sentence, and writes a search phrase in the language research papers use (LinkedIn wording rarely matches paper wording). The rules above remain the fallback.</p>

        <h2><span>3</span>Evidence retrieval</h2>
        <p>Each claim is sent to <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">OpenAlex</a>, an open catalogue of 300M+ scholarly works, using its semantic search. OpenAlex embeds every work&apos;s title, abstract and venue with <i>Qwen3-Embedding-0.6B</i> into a 1,024-dimensional vector and returns the works nearest in meaning to the query, so a claim about &ldquo;goldfish attention spans&rdquo; also finds papers on &ldquo;sustained attention&rdquo;.</p>
        <F>{`query   = normalised claim (+ the preceding sentence if the claim leans on it: "their later work…")
filters = has_abstract = true, language = English
k       = 6 nearest works`}</F>

        <h2><span>4</span>Stance detection</h2>
        <p>Each abstract is split into sentences, and the five with the highest lexical overlap with the claim are kept (the closing sentence, where conclusions usually sit, gets a bonus). Every pair is scored by an NLI cross-encoder, <i>DeBERTa-v3-xsmall</i> fine-tuned on the SNLI and MultiNLI corpora (<code>Xenova/nli-deberta-v3-xsmall</code>, 8-bit quantised, run in the browser with Transformers.js):</p>
        <F>{`premise = abstract sentence        hypothesis = claim
P(entailment), P(contradiction), P(neutral) = softmax(logits)

supports     if  max P(entail) ≥ 0.65  and exceeds P(contra) by ≥ 0.20   (sentence shares ≥ 2 content words)
contradicts  if  max P(contra) ≥ 0.80  and exceeds P(entail) by ≥ 0.50   (sentence shares ≥ 3 content words)
related      otherwise`}</F>
        <p>The overlap gates stop the model from taking a stance on sentences that are only loosely on-topic. Contradiction is held to a stricter bar because NLI models over-predict it on unrelated text.</p>
        <p><b>AI reader (optional, used first when set up).</b> If the site is connected to an Inference Switchboard (one endpoint in front of several free AI providers), a larger AI model reads the claim and all six abstracts at once, at temperature 0, and returns a stance, a strength (0–1) and the sentence that shows it. Two guards keep it honest: the quoted sentence must appear in that abstract or the reading is discarded, and a strength below 0.35 counts as <i>related</i>. Its reading is mapped onto the same scale (supports → P(entail) = 0.65 + 0.3·strength; contradicts → P(contra) = 0.80 + 0.15·strength), so steps 5–7 are unchanged. The AI never adds papers or facts: evidence comes only from OpenAlex. If the switchboard is busy or not set up, the in-browser NLI model above takes over, and each verdict says which reader judged it.</p>

        <h2><span>5</span>Evidence weighting</h2>
        <p>Papers do not count equally. Each paper&apos;s weight combines retrieval rank, citation impact and venue:</p>
        <F>{`w = 1 / (1 + 0.25·rank)  ×  (0.6 + 0.4·min(1, log10(citations + 1) / 3))  ×  (1.25 if top-tier journal)

weak source = < 10 citations and not a top-tier journal  →  shown, but cannot decide a verdict`}</F>
        <p>Top-tier venues include the Journal of Marketing, Journal of Marketing Research, Journal of Consumer Research, Marketing Science, Journal of the Academy of Marketing Science, Journal of Consumer Psychology, IJRM, Journal of Retailing, Journal of Advertising (Research), Management Science, Psychological Science, Nature, Science and PNAS. Named researchers in the post (e.g. Binet &amp; Field, Ehrenberg-Bass, Kahneman) add a capped prior of up to +0.6, plus +0.6 if one of their own papers is among those retrieved. A named source with no direct test can reach &ldquo;Partly supported&rdquo;, never higher.</p>

        <h2><span>6</span>Verdict and confidence</h2>
        <div className="tablewrap"><table>
          <thead><tr><th>Verdict</th><th>Rule (S = supporting, C = contradicting papers; strong sources only)</th></tr></thead>
          <tbody>
            <tr><td><b>Well supported</b></td><td>S ≥ 2 and C = 0, or one supporting paper plus weighted support ≥ 1.2</td></tr>
            <tr><td><b>Partly supported</b></td><td>one supporting paper and no contradiction, or a named research source with no direct test</td></tr>
            <tr><td><b>Contested</b></td><td>both S and C present, neither side ≥ 1.8× the other</td></tr>
            <tr><td><b>Doubtful</b></td><td>contradiction outweighs support ≥ 1.8×, or a single contradiction below weight 1</td></tr>
            <tr><td><b>Contradicted</b></td><td>C ≥ 2, or weighted contradiction ≥ 1, with no support</td></tr>
            <tr><td><b>Not proven</b></td><td>relevant papers exist, but none takes a side on the claim as stated</td></tr>
            <tr><td><b>No research found</b></td><td>retrieval returned no usable papers</td></tr>
          </tbody>
        </table></div>
        <F>{`confidence = min(92%,  35 + 40·|support − contradiction| / total weight  +  6·max(S, C)  +  8·[named author's paper found])`}</F>
        <p>Confidence is capped at 92%: an automated reading of abstracts should never claim certainty.</p>

        <h2><span>7</span>Fluff score and grade</h2>
        <F>{`fluff   = Σ signal weights  +  evidence penalty   (Contradicted +5, Doubtful +3, Not proven +2, Contested +1.5, No research +1)
backing = Σ source weights  +  evidence credit    (Well supported +5, Partly supported +2.5)

score   = 100 · (fluff + 2) / (fluff + backing + 4 + 0.6 · plain sentences)`}</F>
        <p>Plain sentences add neutral weight, so a long, careful post with one stray phrase is not scored as fluff. Grades: <b>A</b> &lt; 20 · <b>B</b> 20–39 · <b>C</b> 40–59 · <b>D</b> 60–79 · <b>E</b> ≥ 80.</p>

        <h2><span>8</span>Fluff → Fact</h2>
        <p>For claims that are not supported, we show the most relevant finding on the topic: the contradicting sentence if one exists; otherwise the abstract sentence that states a result (numbers, effects, comparisons) with the highest overlap, ranked by paper weight and recency (×1.35 for 2015 onwards, ×0.6 before 1995).</p>

        <h2><span>9</span>Limitations</h2>
        <ul>
          <li>The model reads abstracts, not full papers. A finding stated only in the body will be missed.</li>
          <li>Six papers per claim is a sample, not a systematic review. &ldquo;Not proven&rdquo; means &ldquo;not found in the closest research&rdquo;, not &ldquo;false&rdquo;.</li>
          <li>The NLI model is small and general-purpose; it can misread hedged or technical language. The AI reader handles nuance better but can still be wrong, and different free providers may answer. That is why every verdict shows its papers and says which reader judged it.</li>
          <li>English-language research only, and only works OpenAlex indexes with an abstract.</li>
          <li>Rule lexicons are hand-built and will miss new phrasings of old fluff.</li>
        </ul>

        <h2><span>10</span>Reproducibility and privacy</h2>
        <p>All components are open: OpenAlex data (CC0), the DeBERTa NLI model, and Transformers.js. Retrieval and reading happen in your browser, and checked claims are cached on your device only. Without the AI reader, the only server step is fetching the text of a link you paste. With it, the post&apos;s sentences and the abstracts are sent through the app&apos;s server to the switchboard&apos;s AI providers to be read; nothing is stored by the app. Fact Snacks are written from recently published, peer-reviewed papers and refreshed weekly.</p>
      </article>
    </section>
  );
}
