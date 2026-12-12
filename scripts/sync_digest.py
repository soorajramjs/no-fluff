"""Sync Fact Snacks from The Daily Reader's research papers.

Reads (never writes) the "Research Papers" sheet of The Daily Reader's tracker workbook and turns every
consumer / marketing paper into a bite-sized snack in content/snacks.json.
Hand-written headlines in content/snacks_curated.json win over the automatic ones (matched by link).

Run:   python scripts/sync_digest.py            (or: npm run sync)
       python scripts/sync_digest.py --commit   also commits content/snacks.json if this is a git repo
"""
import json, re, sys, os, subprocess, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Where the tracker workbook lives: the DIGEST_TRACKER environment variable, or the first line of
# scripts/tracker_path.txt (git-ignored, so your local path never reaches GitHub).
_path_file = os.path.join(ROOT, 'scripts', 'tracker_path.txt')
TRACKER = os.environ.get('DIGEST_TRACKER') or (
    open(_path_file, encoding='utf-8').readline().strip() if os.path.exists(_path_file) else '')
OUT = os.path.join(ROOT, 'content', 'snacks.json')
CURATED = os.path.join(ROOT, 'content', 'snacks_curated.json')

MARKETING_VENUES = re.compile(r'marketing|consumer|retail|advertising', re.I)
TAGS = [
    ('Pricing', r'\bpric|\bpay|cash|card payment|\btip|discount|promotion|subscription|spend'),
    ('Reviews', r'review|rating|\bnps\b|net promoter|word of mouth|recommendation'),
    ('Ads', r'\bads?\b|advert|message|influencer|email|subject line|puffery|campaign|visuals?\b|communication'),
    ('Brand', r'brand|logo|\bname|colou?r|status|packag'),
    ('Retail', r'store|retail|shopper|basket|grocer|private label|supermarket|search interface|discounter'),
    ('AI', r'\bai\b|chatbot|language model|\bllm|algorithm|generative'),
]
NUM = re.compile(r'(?:[+\-−~≈]\s?)?(?:[£$₹€]\s?)?\d[\d,]*(?:\.\d+)?\s?(?:%|x\b| ?pts?\b| ?points?\b| ?Mn\b| ?Bn\b| ?million\b| ?days?\b| ?SD\b)?', re.I)


def month(d):
    try:
        return datetime.date.fromisoformat(str(d)[:10]).strftime('%b %Y')
    except Exception:
        return str(d or '')[:7]


def split_simple(t):
    """'Did: X. Conclusion: Y' or 'X | Y | Z' or plain text -> (body, head)."""
    t = re.sub(r'\s*\((abstract only|from abstract)\)\s*', ' ', t or '')
    t = re.sub(r'\s+([.,;])', r'\1', t).strip()
    m = re.search(r'Did:\s*(.*?)\s*Conclu(?:sion|ded)s?:\s*(.*)', t, re.S | re.I)
    if m:
        return m.group(1).strip(' .'), m.group(2).strip()
    parts = [p.strip() for p in t.split('|') if p.strip() and not re.match(r'(limitation|caveat|note)s?\b', p.strip(), re.I)]
    if len(parts) >= 2:
        return ' '.join(parts[:-1]), parts[-1]
    sents = re.split(r'(?<=[.;])\s+', t)
    if len(sents) >= 2:
        return sents[0], ' '.join(sents[1:])
    return '', t


def big_of(head, title):
    nums = [n.strip() for n in NUM.findall(head) if re.search(r'\d', n)]
    nums = [n for n in nums if not re.fullmatch(r'(19|20)\d\d', n)]
    nums = [n for n in nums if not re.search(r'N\s*=\s*' + re.escape(n), head)]   # sample sizes are not findings
    best = next((n for n in nums if re.search(r'[%x+\-£$₹€]|pts|Mn|Bn|days', n, re.I)), nums[0] if nums else '')
    if best:
        return best.replace('−', '-')
    # no number: use the opening words of the finding itself
    clause = re.split(r'[;,:(]| via | because | but | and | while ', head)[0].strip(' .')
    words = clause.split()
    return (' '.join(words[:5])[:1].upper() + ' '.join(words[:5])[1:]) if words else ' '.join(re.sub(r'^[A-Z]+:\s*', '', title).split()[:4])


def tag_of(title, text):
    for t in (title, text):                      # the title says what the paper is about; the summary is the fallback
        for tag, pat in TAGS:
            if re.search(pat, t, re.I):
                return tag
    return 'Consumer'


def first_sentence(t, n=32):
    w = t.split()
    return ' '.join(w[:n]) + ('…' if len(w) > n else '')


def main():
    import openpyxl
    if not TRACKER or not os.path.exists(TRACKER):
        sys.exit('Tracker workbook not found. Set DIGEST_TRACKER or put its full path in scripts/tracker_path.txt.')
    wb = openpyxl.load_workbook(TRACKER, read_only=True, data_only=True)
    rows = list(wb['Research Papers'].iter_rows(values_only=True))
    head = [str(h or '').strip() for h in rows[0]]
    col = {h: i for i, h in enumerate(head)}
    get = lambda r, k: (str(r[col[k]]).strip() if k in col and r[col[k]] is not None else '')

    curated = {}
    if os.path.exists(CURATED):
        for c in json.load(open(CURATED, encoding='utf-8')):
            curated[c['link'].lower()] = c

    seen, snacks, skipped = set(), [], 0
    for r in rows[1:]:
        title, topic, venue = get(r, 'Title'), get(r, 'Topic').lower(), get(r, 'Journal / venue')
        simple, link, pub = get(r, 'In simple words'), get(r, 'DOI / link'), get(r, 'Published')
        if not title or 'recovered from the sent email' in simple:
            skipped += 1; continue
        is_consumer = 'consumer' in topic
        is_mkt_ai = 'ai' in topic and MARKETING_VENUES.search(venue or '')
        if not (is_consumer or is_mkt_ai):
            continue
        key = (link or title).lower()
        if key in seen:
            continue
        seen.add(key)
        body, conclusion = split_simple(simple)
        snack = {
            'tag': tag_of(title, simple) if not is_mkt_ai else 'AI',
            'big': big_of(conclusion, title),
            'head': first_sentence(conclusion[:1].upper() + conclusion[1:], 34) if conclusion else title,
            'body': first_sentence(body, 30) if body else '',
            'src': venue, 'date': month(pub), 'published': str(pub)[:10], 'link': link, 'title': title,
            'auto': True,
        }
        c = curated.get(link.lower())
        if c:
            snack.update({k: c[k] for k in ('tag', 'big', 'head', 'body') if c.get(k)}); snack['auto'] = False
        snacks.append(snack)

    snacks.sort(key=lambda s: s['published'], reverse=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    old = open(OUT, encoding='utf-8').read() if os.path.exists(OUT) else ''
    new = json.dumps(snacks, ensure_ascii=False, indent=1)
    changed = old.strip() != new.strip()
    if changed:
        open(OUT, 'w', encoding='utf-8').write(new + '\n')
    print(f'{len(snacks)} snacks ({sum(not s["auto"] for s in snacks)} hand-written headlines), {skipped} rows skipped, {"updated" if changed else "no change"}.')

    if changed and '--commit' in sys.argv and os.path.isdir(os.path.join(ROOT, '.git')):
        subprocess.run(['git', '-C', ROOT, 'add', 'content/snacks.json'], check=False)
        subprocess.run(['git', '-C', ROOT, 'commit', '-m', f'Weekly digest sync: {len(snacks)} snacks'], check=False)
        if '--push' in sys.argv:
            subprocess.run(['git', '-C', ROOT, 'push'], check=False)


if __name__ == '__main__':
    main()
