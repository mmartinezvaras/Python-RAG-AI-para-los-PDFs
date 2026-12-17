"""Builds bundle/estatuto.json: the Workers' Statute split by Título > Capítulo > Sección > Artículo.

This is the data behind the parts of the app that work without any AI model (index, reader,
local search and calculators), so it ships inside the UI bundle and costs the user 0 Energy.

Usage (dev only, needs `pypdf`):
    uv run --with pypdf python tools/build_articles.py ../data/estatuto_trabajadores.pdf
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from pypdf import PdfReader

BOE_PDF = "https://www.boe.es/buscar/pdf/2015/BOE-A-2015-11430-consolidado.pdf"
BOE_HTML = "https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430"

NOISE = re.compile(
    r"^\s*(BOLET[IÍ]N OFICIAL DEL ESTADO|LEGISLACI[OÓ]N CONSOLIDADA|P[aá]gina\s+\d+(\s+de\s+\d+)?)\s*$",
    re.IGNORECASE,
)
START = "TEXTO REFUNDIDO DE LA LEY DEL ESTATUTO DE LOS TRABAJADORES"
TITULO = re.compile(r"^T[IÍ]TULO\s+([IVXL]+)\s*$")
CAPITULO = re.compile(r"^CAP[IÍ]TULO\s+([IVXL]+)\s*$")
SECCION = re.compile(r"^Secci[oó]n\s+(\d+\.ª)\s+(.+)$")
ARTICULO = re.compile(r"^Art[ií]culo\s+(\d+)(\s?(?:bis|ter|quater))?\.\s*(.*?)\s*$")
# Articles whose heading in the consolidated PDF has no title.
MISSING_TITLES = {"48bis": "Permiso parental"}
DISPOSICION = re.compile(
    r"^Disposici[oó]n\s+(adicional|transitoria|derogatoria|final)(?:\s+([a-záéíóú]+))?\.\s+(.+?)\s*$"
)
GROUP = re.compile(r"^Disposiciones\s+(adicionales|transitorias|derogatorias|finales)\s*$", re.IGNORECASE)
GROUP_NAMES = {
    "adicional": "Disposiciones adicionales",
    "transitoria": "Disposiciones transitorias",
    "derogatoria": "Disposición derogatoria",
    "final": "Disposiciones finales",
}


def lines_with_pages(pdf: Path):
    started = False
    for number, page in enumerate(PdfReader(str(pdf)).pages, start=1):
        for raw in (page.extract_text() or "").split("\n"):
            line = raw.rstrip()
            if not started:
                started = line.strip() == START
                continue
            if NOISE.match(line) or not line.strip():
                continue
            yield number, line


def slug(kind: str, num: str) -> str:
    return f"{kind}-{num}".lower().replace(" ", "").replace(".ª", "")


def join_lines(lines: list[str]) -> str:
    """PDF lines → paragraphs: a line that ends a sentence (or a numbered item start) breaks."""
    paras: list[str] = []
    for line in lines:
        text = line.strip()
        starts_item = re.match(r"^(\d+\.|[a-zñ]\)|\d+\.ª|[a-z]\.\d)\s", text)
        if paras and not starts_item and not re.search(r"[.:;]$", paras[-1]):
            paras[-1] = (paras[-1][:-1] if paras[-1].endswith("-") else paras[-1] + " ") + text
        else:
            paras.append(text)
    return "\n".join(re.sub(r"\s{2,}", " ", p) for p in paras)


def build(pdf: Path) -> dict:
    titles: list[dict] = []
    provisions: list[dict] = []
    current: dict | None = None
    pending: str | None = None  # "titulo" / "capitulo": the next line is its name
    expected = 1

    def section_list():
        if not titles:
            raise ValueError("Artículo antes del primer Título")
        t = titles[-1]
        if not t["chapters"]:
            t["chapters"].append({"id": slug(t["id"], "c0"), "label": "", "name": "", "sections": []})
        c = t["chapters"][-1]
        if not c["sections"]:
            c["sections"].append({"id": slug(c["id"], "s0"), "label": "", "name": "", "articles": []})
        return c["sections"][-1]["articles"]

    for page, line in lines_with_pages(pdf):
        text = line.strip()
        if pending:
            target = titles[-1] if pending == "titulo" else titles[-1]["chapters"][-1]
            target["name"] = text
            pending = None
            continue
        if m := TITULO.match(text):
            titles.append({"id": slug("t", m[1]), "label": f"Título {m[1]}", "name": "", "chapters": []})
            pending, current = "titulo", None
            continue
        if m := CAPITULO.match(text):
            t = titles[-1]
            t["chapters"].append({"id": slug(t["id"] + "-c", m[1]), "label": f"Capítulo {m[1]}", "name": "", "sections": []})
            pending, current = "capitulo", None
            continue
        if (m := SECCION.match(text)) and len(text) < 90 and not provisions:
            c = titles[-1]["chapters"][-1]
            c["sections"].append({"id": slug(c["id"] + "-s", m[1]), "label": f"Sección {m[1]}", "name": m[2].strip(), "articles": []})
            current = None
            continue
        m = ARTICULO.match(text)
        if m and not provisions and int(m[1]) in (expected, expected - 1):
            num = m[1] + (m[2] or "").replace(" ", "")
            current = {"id": f"art-{num}", "num": num, "kind": "articulo", "label": f"Artículo {m[1]}" + (f" {m[2].strip()}" if m[2] else ""),
                       "title": m[3].rstrip(".") or MISSING_TITLES.get(num, ""), "page": page, "lines": []}
            section_list().append(current)
            expected = int(m[1]) + 1
            continue
        if GROUP.match(text):
            continue
        if m := DISPOSICION.match(text):
            kind, ordinal = m[1], (m[2] or "única")
            current = {"id": slug(f"d-{kind}", ordinal), "num": ordinal, "kind": kind,
                       "label": f"Disposición {kind} {ordinal}" if m[2] else f"Disposición {kind}",
                       "title": m[3].rstrip("."), "page": page, "lines": []}
            provisions.append(current)
            continue
        if current is not None:
            current["lines"].append(text)

    for item in iter_items(titles, provisions):
        item["text"] = join_lines(item.pop("lines"))

    groups = []
    for kind, name in GROUP_NAMES.items():
        items = [p for p in provisions if p["kind"] == kind]
        if items:
            groups.append({"id": f"g-{kind}", "label": name, "items": items})
    return {
        "source": {"ref": "BOE-A-2015-11430", "pdf": BOE_PDF, "html": BOE_HTML,
                   "name": "Real Decreto Legislativo 2/2015, texto refundido de la Ley del Estatuto de los Trabajadores"},
        "titles": titles,
        "provisions": groups,
    }


def iter_items(titles, provisions):
    for t in titles:
        for c in t["chapters"]:
            for s in c["sections"]:
                yield from s["articles"]
    yield from provisions


def main() -> None:
    pdf = Path(sys.argv[1] if len(sys.argv) > 1 else "../data/estatuto_trabajadores.pdf")
    data = build(pdf)
    out = Path(__file__).resolve().parent.parent / "bundle" / "estatuto.json"
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    arts = [a for t in data["titles"] for c in t["chapters"] for s in c["sections"] for a in s["articles"]]
    provs = [p for g in data["provisions"] for p in g["items"]]
    print(f"{len(data['titles'])} títulos, {len(arts)} artículos, {len(provs)} disposiciones → {out} ({out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
