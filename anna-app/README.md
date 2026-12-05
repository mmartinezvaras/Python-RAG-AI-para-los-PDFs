# Pregunta al Estatuto de los Trabajadores — Anna App

The RAG of this repository as an app for [Anna](https://anna.partners): ask about Spain's Workers'
Statute and get an answer that cites the exact article and page of the official BOE PDF, or
"that isn't covered by the Statute" when the question is unrelated.

## How it works

```
question ──► greeting? → short reply, no model call
         ──► rewrite into a self-contained Spanish query in the Statute's legal wording
             (follow-ups, English questions, everyday words; "NONE" if off-topic → refused)
         ──► Executa `search`: BM25 + embeddings (anna-managed-v1) for the user's words AND the
             rewrite, all rankings fused with RRF
               └─ best cosine similarity < 0.42 → "not in the Statute" (no answer call)
         ──► grounded prompt with numbered passages ──► llm.complete
         ──► answer with [n] citations → source cards (article · page · relevance · BOE link)
```

| Piece | File |
|---|---|
| UI: chat, citations, sources, ES/EN, light/dark, "Limpiar chat" | `bundle/index.html`, `bundle/app.js`, `bundle/styles.css` |
| Retrieval Executa (standard library only, JSON-RPC over stdio) | `executas/rag-estatuto/rag_estatuto_plugin.py` |
| 487 chunks of the Statute with article / provision and page | `executas/rag-estatuto/estatuto_chunks.py` (generated) |
| Precomputed chunk embeddings (`anna-managed-v1`, 1536 dims) | `executas/rag-estatuto/embeddings_cache.bin` |
| Evaluation questions from `../eval/` (for `calibrate`) | `executas/rag-estatuto/eval_questions.py` |
| Chunk builder | `tools/build_chunks.py` |
| Binary build + smoke test + archive (per platform) | `tools/build_executa.py` |
| Executa metadata and distribution (dev: local, published: binaries from GitHub releases) | `executas/rag-estatuto/executa.json` |
| Store icon and screenshots | `assets/` |

Changes from the original pipeline:

- **Chunks:** the BOE table of contents is dropped, and additional / transitional / final
  provisions get their own label ("Disposición transitoria séptima") instead of inheriting
  "Art. 92". This matters: an old transitional rule (13 days of paternity leave) was being
  presented as if it were the current one (19 weeks, art. 48).
- **Queries:** everyday words are mapped to the law's wording (paternidad → nacimiento y cuidado
  de menor, despido sin causa → despido improcedente…), both in the rewrite prompt and in the
  Executa, and the user's words and the rewrite are searched together.
- **Embeddings** come from the host, so the chunk vectors are cached in a file keyed by the model
  alias and a hash of the chunks: change the chunks and they are recomputed once.

## Results

Retrieval with Anna's embeddings on this repository's 35 evaluation questions (`calibrate` tool):

| | |
|---|---|
| Right article in the top 5 | **30 / 30** answerable questions |
| Best similarity, answerable questions | min 0.473 · median 0.677 |
| Best similarity, off-topic questions | max 0.368 |
| Relevance threshold | 0.42 |

Manual check inside Anna's dev harness, 16 real questions, all correct: dismissal without cause
(33 days per year, max. 24 months, art. 56), overtime (80 a year, art. 35), marriage (15 days,
art. 37), a grandparent's death (2 days + 2 if travelling, art. 37), probation period and the
follow-up "¿y si el contrato es de 3 meses?" (art. 14), birth leave (19 weeks, art. 48),
dismissal while pregnant (null), shift change (art. 41), unpaid overtime (art. 35), an English
question, and off-topic / prompt-injection messages refused. Answers take 4–8 s; refusals under 2 s.

## Develop

Needs Node 22+, [uv](https://docs.astral.sh/uv/) and the Anna CLI (`npm i -g @anna-ai/cli`).

```bash
anna-app login --host https://anna.partners
anna-app dev               # http://localhost:5180/
anna-app validate --strict
```

The UI reloads on refresh; changes to the Executa need `anna-app dev` restarted. On localhost the
footer shows **Calibrar umbral (dev)**, which runs the evaluation questions and suggests the
threshold; set `MIN_RELEVANCE` in `rag_estatuto_plugin.py` to it if the embedding model changes.

Rebuild the chunks only if the PDF changes (the embeddings cache is then recomputed once):

```bash
uv run --with pypdf python tools/build_chunks.py ../data/estatuto_trabajadores.pdf
```

## Publish

The Executa ships as a PyInstaller one-file binary per platform (it uses only the standard library,
so the binary is just Python + the chunks + the precomputed embeddings). Each archive holds that single
executable at its root, named after the published tool_id, exactly like Anna's official PyInstaller
examples (no `manifest.json`, `bin/` or `data/`):

1. Bump `version` in `executas/rag-estatuto/executa.json` (and the URLs in its `binary_urls`) if the
   Executa changed, then push a tag: `git tag anna-executa-v0.2.0 && git push origin anna-executa-v0.2.0`.
   [`anna-executa.yml`](../.github/workflows/anna-executa.yml) builds linux x86_64/aarch64, macOS
   arm64/x86_64 and Windows x86_64 with [`tools/build_executa.py`](tools/build_executa.py),
   smoke-tests each binary and attaches the archives to a GitHub release.
2. From this folder:

   ```bash
   anna-app validate --strict
   anna-app apps publish        # push + cut: mints the real tool_id for bundled:rag-estatuto,
                                # writes bundle/anna-tool-ids.js and freezes the Executa version
   anna-app apps submit-review  # DRAFT → PENDING_REVIEW; follow it in Developer Console → My Apps
   anna-app apps release 0.1.0  # once approved: go live
   ```

   `executa.json` has two binary profiles: `binary` (active; Anna pull-mirrors the GitHub release
   assets listed in `binary_urls`) and `upload` (`binary_artifacts`: the same archives uploaded
   straight from `executas/rag-estatuto/dist/`). To use the second one, download the release assets
   into that `dist/` folder and run `anna-app apps publish --profile upload`.

`app.json` holds the store listing (name, tagline, description, icon in `assets/icon.png`,
screenshots in `assets/`) and declares the Executa under `bundled_executas`; the manifest refers to
it as `bundled:rag-estatuto`, so the same files work in `anna-app dev` and once published.

## Next steps

- Let users add their collective agreement (convenio colectivo) next to the Statute

Not legal advice: answers are for guidance and always point to the official text.
