"""Executa for "Pregunta al Estatuto": hybrid retrieval over the Spanish Workers' Statute.

Ported from github.com/mmartinezvaras/Python-RAG-AI-para-los-PDFs (rag/retrieval.py):

* BM25 keyword search (implemented from scratch) + semantic search with the host's embedding
  model, merged with Reciprocal Rank Fusion.
* A relevance gate: if the best passage's cosine similarity with the question is below a
  threshold, the result says ``grounded: false`` so the App answers "not in the documents"
  without calling the LLM at all.

Standard library only. Embeddings come from the Anna host (``embeddings/create``, alias
``anna-managed-v1``), so there are no API keys. The 501 chunk vectors are computed once
and cached in ``embeddings_cache.bin`` next to this file (or in memory if that folder is
read-only); ship that file with the Executa so users never pay to embed the law.

Tools: ``search`` (used by the App), ``calibrate`` (dev: prints the similarity of the
evaluation questions to pick the threshold) and ``ping``.
"""

from __future__ import annotations

import array
import base64
import json
import math
import os
import queue
import re
import sys
import threading
import unicodedata
import uuid
import hashlib
from collections import Counter
from pathlib import Path

# The data modules live next to this file; make them importable however the plugin is launched
# (console-script entry point, editable install or a bundled binary).
sys.path.insert(0, str(Path(__file__).resolve().parent))

from estatuto_chunks import CHUNKS  # noqa: E402

# Same id as the published Executa (and as the binary's file name): Anna's Agent installs and
# looks for the tool under this id, and the official examples keep describe's name equal to it.
NAME = "tool-mmartinezvaras-rag-estatuto-xajks8rs"
VERSION = "0.4.1"
EMBED_MODEL = "anna-managed-v1"
TOP_K = 6
CANDIDATES = 20
# Cosine similarity of the best passage below which the question is "not in the documents".
# Calibrated for anna-managed-v1 on 2026-12-04: answerable min 0.473, off-topic max 0.368.
# Depends on the embedding model: recalibrate with the `calibrate` tool if the model changes.
MIN_RELEVANCE = float(os.getenv("RAG_MIN_RELEVANCE", "0.42"))
CACHE_NAME = "embeddings_cache.bin"


def _cache_candidates() -> list[Path]:
    """Where the precomputed chunk vectors may live, most specific first.

    * inside the PyInstaller one-file binary (``sys._MEIPASS``): the published archive is just the
      executable, with the vectors embedded, like Anna's official PyInstaller examples;
    * ``$EXECUTA_DATA``: a ``data/`` folder next to the binary (older archive layout);
    * ``<archive>/data`` next to ``bin/`` when running as a PyInstaller binary;
    * next to this file in development (``anna-app dev``).
    """
    out: list[Path] = []
    if getattr(sys, "_MEIPASS", None):
        out.append(Path(sys._MEIPASS) / CACHE_NAME)
    if os.getenv("EXECUTA_DATA"):
        out.append(Path(os.environ["EXECUTA_DATA"]) / CACHE_NAME)
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        out += [exe_dir.parent / "data" / CACHE_NAME, exe_dir / "data" / CACHE_NAME]
    out.append(Path(__file__).resolve().parent / CACHE_NAME)
    return out


CACHE_FILE = next((p for p in _cache_candidates() if p.exists()), _cache_candidates()[-1])

BOE_PDF = "https://www.boe.es/buscar/pdf/2015/BOE-A-2015-11430-consolidado.pdf"

# ------------------------------------------------------------------------------------------
# BM25 (same as the original repo)
# ------------------------------------------------------------------------------------------

_STOPWORDS = set(
    """
    a al algo algun alguna algunas alguno algunos ante antes como con contra cual cuales cuando
    de del desde donde durante e el ella ellas ellos en entre era es esa esas ese eso esos esta
    estas este esto estos fue fueron ha han hasta hay la las le les lo los mas me mi mucho muy
    nada ni no nos o os otra otras otro otros para pero poco por porque que quien se sea segun
    ser si sin sino sobre son su sus tambien tan tanto te tiene tienen todo todos tu un una unas
    uno unos y ya yo cuanto cuanta cuantos cuantas puede pueden
    the of and or to in on at for is are was were be been by with as an it its this that what
    which who how many much does do can from
    """.split()
)


def tokenize(text: str) -> list[str]:
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return [t for t in re.findall(r"\w+", text) if t not in _STOPWORDS and (len(t) > 1 or t.isdigit())]


class BM25:
    def __init__(self, documents: list[str], k1: float = 1.5, b: float = 0.75):
        self.k1, self.b = k1, b
        self.docs = [Counter(tokenize(d)) for d in documents]
        self.lengths = [sum(d.values()) for d in self.docs]
        self.avg_len = (sum(self.lengths) / len(self.lengths)) if self.lengths else 0.0
        df: Counter[str] = Counter()
        for d in self.docs:
            df.update(d.keys())
        n = len(self.docs)
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def top(self, query: str, k: int) -> list[int]:
        terms = tokenize(query)
        scores = []
        for doc, length in zip(self.docs, self.lengths):
            s = 0.0
            for t in terms:
                tf = doc.get(t)
                if tf:
                    norm = tf + self.k1 * (1 - self.b + self.b * length / (self.avg_len or 1))
                    s += self.idf[t] * tf * (self.k1 + 1) / norm
            scores.append(s)
        ranked = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)
        return [i for i in ranked[:k] if scores[i] > 0]


def reciprocal_rank_fusion(rankings: list[list[int]], k: int = 60) -> list[int]:
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, item in enumerate(ranking):
            scores[item] = scores.get(item, 0.0) + 1.0 / (k + rank + 1)
    return sorted(scores, key=lambda i: scores[i], reverse=True)


def _normalize(v: list[float]) -> list[float]:
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


def _dot(a, b) -> float:
    return sum(x * y for x, y in zip(a, b))


BM25_INDEX = BM25([c["text"] for c in CHUNKS])
CHUNKS_HASH = hashlib.sha1("\x00".join(c["text"] for c in CHUNKS).encode()).hexdigest()[:16]

# ------------------------------------------------------------------------------------------
# JSON-RPC plumbing: stdin carries both host requests and responses to our reverse requests
# ------------------------------------------------------------------------------------------

_write_lock = threading.Lock()
_pending: dict[str, queue.Queue] = {}


def write(obj: dict) -> None:
    with _write_lock:
        sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
        sys.stdout.flush()


def log(*args) -> None:
    print("[rag-estatuto]", *args, file=sys.stderr, flush=True)


def reverse_call(method: str, params: dict, timeout: float = 90) -> dict:
    rid = str(uuid.uuid4())
    q: queue.Queue = queue.Queue()
    _pending[rid] = q
    write({"jsonrpc": "2.0", "id": rid, "method": method, "params": params})
    try:
        resp = q.get(timeout=timeout)
    finally:
        _pending.pop(rid, None)
    if "error" in resp:
        err = resp["error"]
        raise RuntimeError(f"{method} failed: {err.get('code')} {err.get('message')}")
    return resp["result"]


def embed(texts: list[str], invoke_id: str) -> list[list[float]]:
    vectors: list[list[float]] = []
    for start in range(0, len(texts), 64):  # host limit: 64 inputs per request
        batch = texts[start : start + 64]
        res = reverse_call(
            "embeddings/create",
            {"input": batch, "model": EMBED_MODEL, "metadata": {"executa_invoke_id": invoke_id}},
        )
        data = sorted(res["data"], key=lambda d: d["index"])
        vectors += [_normalize(d["embedding"]) for d in data]
    return vectors


# ------------------------------------------------------------------------------------------
# Chunk vectors: computed once, cached on disk
# ------------------------------------------------------------------------------------------

_chunk_vectors: list[list[float]] | None = None
_vectors_lock = threading.Lock()


def _load_cache() -> list[list[float]] | None:
    try:
        raw = json.loads(CACHE_FILE.read_text())
    except (OSError, ValueError):
        return None
    if raw.get("model") != EMBED_MODEL or raw.get("chunks_hash") != CHUNKS_HASH:
        return None
    flat = array.array("f")
    flat.frombytes(base64.b64decode(raw["vectors"]))
    dim = raw["dimensions"]
    return [list(flat[i * dim : (i + 1) * dim]) for i in range(len(CHUNKS))]


def _save_cache(vectors: list[list[float]]) -> None:
    flat = array.array("f", [x for v in vectors for x in v])
    payload = {
        "model": EMBED_MODEL,
        "count": len(vectors),
        "chunks_hash": CHUNKS_HASH,
        "dimensions": len(vectors[0]),
        "vectors": base64.b64encode(flat.tobytes()).decode(),
    }
    try:
        CACHE_FILE.write_text(json.dumps(payload))
        log(f"saved chunk embeddings to {CACHE_FILE}")
    except OSError as exc:  # read-only install: keep them in memory only
        log(f"could not save embeddings cache ({exc}); keeping them in memory")


def chunk_vectors(invoke_id: str) -> list[list[float]]:
    global _chunk_vectors
    with _vectors_lock:
        if _chunk_vectors is None:
            _chunk_vectors = _load_cache()
        if _chunk_vectors is None:
            log(f"embedding {len(CHUNKS)} chunks (one time)…")
            _chunk_vectors = embed([c["text"] for c in CHUNKS], invoke_id)
            _save_cache(_chunk_vectors)
        return _chunk_vectors


# ------------------------------------------------------------------------------------------
# Tools
# ------------------------------------------------------------------------------------------


def provision_label(items: list[str]) -> str:
    """['38'] → 'Art. 38'; ['37', '38'] → 'Art. 37–38'; ['Disposición transitoria séptima'] → as is."""
    if not items:
        return ""
    if all(i[:1].isdigit() for i in items):
        return f"Art. {items[0]}" if len(items) == 1 else f"Art. {items[0]}–{items[-1]}"
    fmt = [f"Art. {i}" if i[:1].isdigit() else i for i in items]
    return fmt[0] if len(fmt) == 1 else f"{fmt[0]} – {fmt[-1]}"


def _passage(idx: int, number: int, relevance: float | None) -> dict:
    c = CHUNKS[idx]
    label = provision_label(c["articles"])
    return {
        "number": number,
        "id": c["id"],
        "page": c["page"],
        "articles": c["articles"],
        "label": label,
        "text": c["text"],
        "relevance": None if relevance is None else round(relevance, 4),
        "url": f"{BOE_PDF}#page={c['page']}",
    }


# Everyday words that the current Statute no longer uses: add the law's own wording so both
# BM25 and the embeddings find the rule in force, not only old transitional provisions.
QUERY_EXPANSIONS = [
    (re.compile(r"paternidad|maternidad|paternity|maternity|baja por (?:hijo|beb[eé])", re.I),
     "suspensión del contrato por nacimiento y cuidado de menor, semanas de cada progenitor (artículo 48.4)"),
    (re.compile(r"\bbaja m[eé]dica|sick leave|enfermedad com[uú]n", re.I),
     "incapacidad temporal suspensión del contrato"),
    (re.compile(r"\bfiniquito\b", re.I), "liquidación indemnización extinción del contrato"),
    (re.compile(r"(desp[ie]d|ech(ad|ar)|fired|dismiss).*(sin (causa|motivo|raz[oó]n)|injust|improcedente|unfair)|"
                r"(sin (causa|motivo|raz[oó]n)|injust|unfair).*(desp[ie]d|ech|fired|dismiss)", re.I),
     "despido improcedente indemnización días de salario por año de servicio"),
]


def expand_query(query: str) -> str:
    extra = [text for pattern, text in QUERY_EXPANSIONS if pattern.search(query)]
    return f"{query} ({'; '.join(extra)})" if extra else query


def search(args: dict, ctx: dict) -> dict:
    """``queries``: the user's question and, ideally, a rewrite in the Statute's legal wording
    (people say "me han echado sin motivo", the law says "despido improcedente"). Every query
    is searched with BM25 and with embeddings and all rankings are fused with RRF."""
    raw = args.get("queries") or [args.get("query") or ""]
    queries: list[str] = []
    for q in raw:
        q = expand_query(str(q).strip())
        if q and q not in queries:
            queries.append(q)
    if not queries:
        return {"success": False, "error": "query is required"}
    queries = queries[:3]
    k = max(1, min(int(args.get("k") or TOP_K), 10))
    invoke_id = ctx.get("invoke_id", "")
    keyword_rankings = [BM25_INDEX.top(q, CANDIDATES) for q in queries]

    try:
        vectors = chunk_vectors(invoke_id)
        q_vecs = embed(queries, invoke_id)
    except Exception as exc:  # no embeddings available: keyword search still works
        log(f"embeddings unavailable, keyword only: {exc}")
        ranked = reciprocal_rank_fusion(keyword_rankings)[:k]
        return {
            "success": True,
            "data": {
                "grounded": bool(ranked),
                "keyword_only": True,
                "best_relevance": None,
                "threshold": MIN_RELEVANCE,
                "queries": queries,
                "passages": [_passage(i, n, None) for n, i in enumerate(ranked, 1)],
            },
        }

    sims = [max(_dot(qv, v) for qv in q_vecs) for v in vectors]
    vector_rankings = []
    for qv in q_vecs:
        per_query = [_dot(qv, v) for v in vectors]
        vector_rankings.append(sorted(range(len(per_query)), key=lambda i: per_query[i], reverse=True)[:CANDIDATES])
    ranked = reciprocal_rank_fusion(vector_rankings + keyword_rankings)[:k]
    best = max(sims)
    grounded = best >= MIN_RELEVANCE
    return {
        "success": True,
        "data": {
            "grounded": grounded,
            "keyword_only": False,
            "best_relevance": round(best, 4),
            "threshold": MIN_RELEVANCE,
            "queries": queries,
            "passages": [_passage(i, n, sims[i]) for n, i in enumerate(ranked, 1)] if grounded else [],
        },
    }


def calibrate(args: dict, ctx: dict) -> dict:
    """Best similarity per evaluation question, split into answerable / not answerable."""
    from eval_questions import QUESTIONS

    invoke_id = ctx.get("invoke_id", "")
    vectors = chunk_vectors(invoke_id)
    q_vecs = embed([q["question"] for q in QUESTIONS], invoke_id)
    answerable, unanswerable, hits = [], [], 0
    for q, qv in zip(QUESTIONS, q_vecs):
        sims = [_dot(qv, v) for v in vectors]
        best = max(sims)
        if q["article"] is None:
            unanswerable.append(round(best, 3))
            continue
        answerable.append(round(best, 3))
        vector_ids = sorted(range(len(sims)), key=lambda i: sims[i], reverse=True)[:CANDIDATES]
        ranked = reciprocal_rank_fusion([vector_ids, BM25_INDEX.top(q["question"], CANDIDATES)])[:TOP_K]
        hits += any(q["article"] in CHUNKS[i]["articles"] for i in ranked)
    answerable.sort()
    unanswerable.sort()
    suggested = round((answerable[0] + unanswerable[-1]) / 2, 3) if answerable and unanswerable else None
    return {
        "success": True,
        "data": {
            "answerable_min": answerable[0] if answerable else None,
            "answerable_median": answerable[len(answerable) // 2] if answerable else None,
            "not_answerable_max": unanswerable[-1] if unanswerable else None,
            "suggested_threshold": suggested,
            "current_threshold": MIN_RELEVANCE,
            "hit_at_5": f"{hits}/{len(answerable)}",
            "answerable": answerable,
            "not_answerable": unanswerable,
        },
    }


TOOLS = {
    "search": search,
    "calibrate": calibrate,
    "ping": lambda args, ctx: {
        "success": True,
        "data": {"pong": True, "chunks": len(CHUNKS), "embeddings_cache": CACHE_FILE.exists()},
    },
}

# Same shape as Anna's official examples (anna-executa-examples): parameters are a LIST of
# {name, type, description, required}, not a JSON Schema object. The cloud Agent rejected the
# JSON Schema form with "describe handshake failed". host_capabilities must declare llm.embed,
# or the host refuses embeddings/create in production (-32501 EMBED_NOT_GRANTED).
MANIFEST = {
    "name": NAME,
    "display_name": "Estatuto de los Trabajadores — búsqueda",
    "version": VERSION,
    "description": (
        "Hybrid retrieval (BM25 + embeddings, RRF) over Spain's Workers' Statute with article, "
        "page and BOE link for every passage."
    ),
    "author": "Marcos Martínez Varas",
    "host_capabilities": ["llm.embed"],
    "tools": [
        {
            "name": "search",
            "description": (
                "Hybrid search (BM25 + embeddings, fused with RRF) over the Spanish Workers' Statute "
                "(Estatuto de los Trabajadores, BOE). Returns numbered passages with article, page and "
                "a link to the official PDF, plus grounded=false when nothing in the law is related."
            ),
            "parameters": [
                {
                    "name": "query",
                    "type": "string",
                    "description": "Question or search text, in Spanish.",
                    "required": False,
                },
                {
                    "name": "queries",
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Up to 3 phrasings (e.g. the user's words and a legal-wording rewrite); searched together.",
                    "required": False,
                },
                {
                    "name": "k",
                    "type": "integer",
                    "description": "Number of passages (1-10, default 5).",
                    "required": False,
                    "default": 5,
                },
            ],
        },
        {
            "name": "calibrate",
            "description": "Developer tool: similarity of the evaluation questions, to choose the relevance threshold.",
            "parameters": [],
        },
        {
            "name": "ping",
            "description": "Smoke-test method.",
            "parameters": [],
        },
    ],
}

# ------------------------------------------------------------------------------------------
# Main loop
# ------------------------------------------------------------------------------------------


def handle(req: dict) -> None:
    method = req.get("method")
    rid = req.get("id")
    try:
        if method == "initialize":
            proto = (req.get("params") or {}).get("protocolVersion") or "1.1"
            result = {
                "protocolVersion": proto if proto in ("1.1", "2.0") else "2.0",
                "serverInfo": {"name": NAME, "version": VERSION},
                "client_capabilities": {"embeddings": {}} if proto == "2.0" else {},
                "capabilities": {},
            }
        elif method == "describe":
            result = MANIFEST
        elif method == "health":
            result = {"status": "ready", "message": "", "details": {"chunks": len(CHUNKS)}}
        elif method == "invoke":
            params = req.get("params") or {}
            tool = TOOLS.get(params.get("tool"))
            if tool is None:
                result = {"success": False, "error": f"unknown tool: {params.get('tool')}"}
            else:
                result = tool(params.get("arguments") or {}, params.get("context") or {})
        else:
            if rid is not None:
                write({"jsonrpc": "2.0", "id": rid, "error": {"code": -32601, "message": f"unknown rpc: {method}"}})
            return
        if rid is not None:
            write({"jsonrpc": "2.0", "id": rid, "result": result})
    except Exception as exc:  # noqa: BLE001
        log(f"{method} failed: {exc!r}")
        if method == "invoke":
            write({"jsonrpc": "2.0", "id": rid, "result": {"success": False, "error": str(exc)}})
        else:
            write({"jsonrpc": "2.0", "id": rid, "error": {"code": -32603, "message": str(exc)}})


def main() -> None:
    workers: list[threading.Thread] = []
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            log("ignoring non-JSON line")
            continue
        if "method" in msg:
            # Invokes run in their own thread: they may wait for our reverse requests,
            # whose responses arrive on this same stdin loop.
            if msg["method"] == "invoke":
                t = threading.Thread(target=handle, args=(msg,), daemon=True)
                t.start()
                workers.append(t)
            else:
                handle(msg)
        elif (q := _pending.get(msg.get("id"))) is not None:
            q.put(msg)
    # stdin closed: let in-flight invokes write their answers before exiting (a reverse request
    # can no longer be answered, so those give up on their own timeout).
    for t in workers:
        t.join(timeout=30)


if __name__ == "__main__":
    main()
