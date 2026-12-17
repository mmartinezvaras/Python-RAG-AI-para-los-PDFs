// Every glossary entry and guide step must point to real articles, sections, terms and tools.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GLOSSARY, CATEGORIES } from "../bundle/glossary.js";
import { GUIDES } from "../bundle/guides.js";

const data = JSON.parse(fs.readFileSync(new URL("../bundle/estatuto.json", import.meta.url), "utf8"));
const items = new Map();
for (const t of data.titles) for (const c of t.chapters) for (const s of c.sections) for (const a of s.articles) items.set(a.id, a);
for (const g of data.provisions) for (const p of g.items) items.set(p.id, p);
const TOOLS = ["severance", "finiquito", "holidays", "jornada", "reduccion", "plazos", "notice", "trial", "leaves", "excedencia"];

function checkRef(ref) {
  const [id, ap] = ref.split(":");
  const item = items.get(id);
  assert.ok(item, `missing ${id}`);
  if (ap) assert.ok(item.text.split("\n").some((l) => l.startsWith(`${ap}. `)), `missing section ${ref}`);
}

test("the Statute has every article, 48 bis included", () => {
  assert.equal([...items.keys()].filter((k) => k.startsWith("art-")).length, 95);
  assert.equal(items.get("art-48bis").title, "Permiso parental");
});

test("glossary entries are complete and point to real sections and tools", () => {
  assert.ok(GLOSSARY.length >= 120);
  assert.equal(new Set(GLOSSARY.map((e) => e.t)).size, GLOSSARY.length, "duplicate terms");
  for (const e of GLOSSARY) {
    assert.ok(e.t && e.en && e.d && CATEGORIES[e.c], e.t);
    assert.ok(e.refs.length, `${e.t} has no article`);
    e.refs.forEach(checkRef);
    if (e.tool) assert.ok(TOOLS.includes(e.tool), `${e.t}: unknown tool ${e.tool}`);
  }
});

test("guide steps link to real sections, terms and tools", () => {
  const terms = new Set(GLOSSARY.map((e) => e.t));
  for (const g of GUIDES) {
    assert.ok(g.steps.length >= 4, g.id);
    for (const s of g.steps) {
      (s.refs || []).forEach(checkRef);
      for (const t of s.terms || []) assert.ok(terms.has(t), `${g.id}: unknown term ${t}`);
      if (s.tool) assert.ok(TOOLS.includes(s.tool), `${g.id}: unknown tool ${s.tool}`);
    }
  }
});

test("global search shows only relevant glossary terms", async () => {
  const { searchGlossary } = await import("../bundle/content-ui.js");
  const names = (q) => searchGlossary(q).map((e) => e.t);
  assert.ok(names("me han echado sin motivo").includes("Despido improcedente"));
  assert.ok(!names("me han echado sin motivo").includes("Mecanismo RED"));
  assert.equal(names("finiquito")[0], "Finiquito");
  assert.ok(names("permiso parental").includes("Permiso parental"));
  assert.ok(names("horas extra").includes("Horas extraordinarias"));
  assert.deepEqual(names("receta de paella"), []);
});
