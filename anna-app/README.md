# Estatuto de los Trabajadores — Anna App

Spain's Workers' Statute as a standalone tool for [Anna](https://anna.partners): read it by
article, search it, run the usual labour calculations and keep notes, all **without AI and at
0 Energy**. Asking the AI is an optional extra, and it shows its cost before and after.

Version 0.2.0 was a redesign after the first submission (a chat-only RAG) was rejected under Anna's
App Publishing Standards v1.0: apps must be useful on their own, with AI as an accelerator.
Version 0.3.0 answers the second review ("more like a small lookup tool than a complete reference
app"): a 127-term glossary, 8 step-by-step guides and 10 tools instead of 5.

## What it does

| Tab | What | AI / Energy |
|---|---|---|
| Índice | Títulos › capítulos › secciones › 95 artículos + 43 disposiciones; reader with BOE page link, previous/next, related glossary terms, copy, saved articles and per-article notes (exportable) | No · 0 |
| Glosario | 127 labour-law terms in plain Spanish (with the English name), "good to know" context, the article and section behind each rule and the tool that calculates it; 9 categories and filter | No · 0 |
| Guías | 8 step-by-step guides (dismissed, having a baby, quitting, changed conditions, new job, unpaid wages, sanctioned, caring for a relative) linking articles, glossary and tools; progress is saved | No · 0 |
| Buscar | Instant BM25 search over the article sections plus glossary matches, everyday words mapped to legal wording ("me han echado" → despido), direct jumps ("art. 37", "48.4"), filter by título, highlighted matches | No · 0 |
| Herramientas | 10 tools: severance pay (unfair, objective, end of fixed-term; 45/33-day rule for pre-12/02/2012 contracts and its caps), final settlement (finiquito), prorated holidays, working-time checker, reduced hours for care, claim deadlines (art. 59–60), notice, trial period, paid leave with end date, leaves of absence; results can be copied and link to their articles | No · 0 |
| Preguntar | Short answers grounded only in the Statute's text, with [n] citations that open the article | Yes · estimated before, measured after |

## How the AI tab stays cheap and transparent

```
question ──► greeting? → local reply, no model call
         ──► rewrite into the Statute's legal wording (cheapest model, 60 tokens; "NONE" → off-topic, stop)
         ──► local BM25 search (free) for the user's words and the rewrite
               └─ nothing related → "not in the Statute", no answer call
         ──► one grounded call (cheapest model, ≤ 450 tokens, 5 passages)
         ──► answer with citations + "this answer cost X Energy" (from _meta.quotaConsumed)
```

- Both calls send `modelPreferences: { costPriority: 1 }`, low temperature and small `maxTokens`.
- The estimate shown before asking is the average real cost of the last questions on that
  account (stored in app storage), `DEFAULT_ESTIMATE` (1 Energy, measured in Anna: 0.6–1.1 per answer) until the first one.
- Above 20 Energy it asks for confirmation; with too little balance it doesn't call the model.
- No automatic retries; after two failures in a row the AI pauses for a minute (circuit breaker).

## Files

| Piece | File |
|---|---|
| Statute by título / capítulo / sección / artículo (generated) | `bundle/estatuto.json` |
| Builder from the BOE PDF | `tools/build_articles.py` |
| Search (BM25, expansions, highlighting) | `bundle/search.js` |
| Tools (pure functions) and their UI | `bundle/calc.js`, `bundle/tools-ui.js` |
| Glossary and guides (content) and their UI | `bundle/glossary.js`, `bundle/guides.js`, `bundle/content-ui.js` |
| AI chat | `bundle/chat.js` |
| App shell, contents, reader, saved articles, notes | `bundle/app.js`, `bundle/index.html`, `bundle/styles.css`, `bundle/i18n.js` |
| Tests (19 tools + 3 content) | `tests/calc.test.mjs`, `tests/content.test.mjs` (`node --test anna-app/tests/*.mjs`) |
| Store icon and screenshots | `assets/` |

Search quality on the repo's evaluation set (`executas/rag-estatuto/eval_questions.py`, no AI):
the right article is first in 27/30 questions and in the top 5 in 30/30.

`executas/` and `tools/build_executa.py` hold the previous retrieval Executa (BM25 + embeddings).
The app no longer bundles it: search runs in the UI, so there's nothing to install in the cloud
agent and no cold start.

## Develop and publish

```bash
cd anna-app
uv run --with pypdf python tools/build_articles.py ../data/estatuto_trabajadores.pdf  # only if the PDF changes
node --test tests/*.mjs
anna-app dev                      # local harness with real LLM access
anna-app validate --strict
anna-app apps publish             # then install in the Developer Console and test in Anna
anna-app apps submit-review
```

Outside Anna (`python3 -m http.server -d bundle`) everything but the AI tab works.

Information for guidance only, not legal advice.
