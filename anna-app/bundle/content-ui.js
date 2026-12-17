// Glossary and guides tabs. Both are static content in the bundle: 0 Energy.
import { GLOSSARY, CATEGORIES } from "./glossary.js";
import { GUIDES } from "./guides.js";
import { normalize, tokenize, expandQuery } from "./search.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const slug = (term) => normalize(term).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const TEXT = {
  es: {
    search: "Buscar un término", all: "Todos", count: (n) => (n === 1 ? "1 término" : `${n} términos`),
    keep: "Ten en cuenta", tool: "Abrir la herramienta", none: "No hay términos con esa búsqueda.",
    guidesIntro: "Pasos concretos para las situaciones más habituales, con los artículos, las herramientas y los plazos de cada paso. Marca lo que ya has hecho: se guarda.",
    progress: (d, n) => `${d} de ${n} pasos`, back: "Todas las guías", reset: "Desmarcar todo", related: "Relacionado",
    step: "Paso", contentLang: "",
  },
  en: {
    search: "Find a term", all: "All", count: (n) => (n === 1 ? "1 term" : `${n} terms`),
    keep: "Good to know", tool: "Open the tool", none: "No terms match.",
    guidesIntro: "Concrete steps for common situations, with the articles, tools and deadlines for each step. Tick what you've done: it's saved.",
    progress: (d, n) => `${d} of ${n} steps`, back: "All guides", reset: "Untick all", related: "Related",
    step: "Step", contentLang: "Definitions are in Spanish, like the law; the English name is shown under each term.",
  },
};

export const termSlug = slug;
export const findTerms = (articleId) => GLOSSARY.filter((e) => e.refs.some((r) => r.split(":")[0] === articleId));

function refLinks(refs, labelOf) {
  return refs.map((r) => {
    const [id, ap] = r.split(":");
    const label = labelOf(id).replace(/^Artículo /, "Art. ").replace(/^Disposición /, "D. ");
    return `<button type="button" class="link" data-open="${id}" ${ap ? `data-anchor="${id}.${ap}"` : ""}>${esc(label)}${ap ? "." + esc(ap) : ""}</button>`;
  }).join(" · ");
}

function wire(root, { openItem, openTool, openTerm }) {
  root.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => openItem(b.dataset.open, b.dataset.anchor || null)));
  root.querySelectorAll("[data-tool]").forEach((b) => b.addEventListener("click", () => openTool(b.dataset.tool)));
  root.querySelectorAll("[data-term]").forEach((b) => b.addEventListener("click", () => openTerm(b.dataset.term)));
}

// --- Glossary ----------------------------------------------------------------------------------
export function renderGlossary(root, ctx) {
  const { lang, state, toolTitle } = ctx;
  const t = TEXT[lang];
  root.innerHTML = `
    <div class="searchbar">
      <label class="sr-only" for="gq">${t.search}</label>
      <input id="gq" type="search" autocomplete="off" placeholder="${t.search}…" value="${esc(state.q || "")}">
    </div>
    <div class="chips cats" role="group">
      <button type="button" class="chip" data-cat="" aria-pressed="${!state.cat}">${t.all}</button>
      ${Object.entries(CATEGORIES).map(([k, v]) => `<button type="button" class="chip" data-cat="${k}" aria-pressed="${state.cat === k}">${esc(v[lang])}</button>`).join("")}
    </div>
    <p class="meta-line"><span class="badge free">${lang === "es" ? "Gratis · sin IA" : "Free · no AI"}</span> <span id="gcount"></span> ${t.contentLang ? `<span class="muted">${t.contentLang}</span>` : ""}</p>
    <div id="glist" class="glist"></div>`;

  const list = root.querySelector("#glist");
  const draw = () => {
    const q = normalize(state.q || "").trim();
    const items = GLOSSARY.filter((e) => (!state.cat || e.c === state.cat) &&
      (!q || normalize(`${e.t} ${e.en} ${e.d} ${e.k || ""}`).includes(q)))
      .sort((a, b) => a.t.localeCompare(b.t, "es"));
    root.querySelector("#gcount").textContent = "· " + t.count(items.length);
    list.innerHTML = items.length ? items.map((e) => `
      <article class="term" id="term-${slug(e.t)}">
        <h3>${esc(e.t)} <span class="en">${esc(e.en)}</span></h3>
        <p>${esc(e.d)}</p>
        ${e.k ? `<p class="keep"><b>${t.keep}:</b> ${esc(e.k)}</p>` : ""}
        <p class="term-links">${refLinks(e.refs, ctx.labelOf)}${e.tool ? ` · <button type="button" class="link" data-tool="${e.tool}">${t.tool}: ${esc(toolTitle(e.tool))}</button>` : ""}</p>
        <span class="tag">${esc(CATEGORIES[e.c][lang])}</span>
      </article>`).join("") : `<p class="hint">${t.none}</p>`;
    wire(list, ctx);
  };
  root.querySelector("#gq").addEventListener("input", (e) => { state.q = e.target.value; draw(); });
  root.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => {
    state.cat = b.dataset.cat || null;
    root.querySelectorAll("[data-cat]").forEach((x) => x.setAttribute("aria-pressed", String((x.dataset.cat || null) === state.cat)));
    draw();
  }));
  draw();
}

export function showTerm(root, term) {
  const el = root.querySelector(`#term-${slug(term)}`);
  if (!el) return false;
  el.scrollIntoView({ block: "start" });
  el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1200);
  return true;
}

// --- Guides ------------------------------------------------------------------------------------
export function renderGuides(root, ctx) {
  const { lang, progress, saveProgress, state, toolTitle } = ctx;
  const t = TEXT[lang];
  const done = (g) => g.steps.filter((_, i) => progress[`${g.id}.${i}`]).length;

  if (!state.open) {
    root.innerHTML = `<p class="meta-line"><span class="badge free">${lang === "es" ? "Gratis · sin IA" : "Free · no AI"}</span> ${t.guidesIntro}</p>
      ${t.contentLang ? `<p class="muted small">${lang === "en" ? "Guides are in Spanish, like the law." : ""}</p>` : ""}
      <div class="guides">${GUIDES.map((g) => `
        <button type="button" class="guide-card" data-guide="${g.id}">
          <span class="g-icon" aria-hidden="true">${g.icon}</span>
          <span class="g-body"><strong>${esc(g.t)}</strong>${lang === "en" ? `<span class="en">${esc(g.en)}</span>` : ""}<span class="muted">${esc(g.d)}</span>
            <span class="g-progress"><span class="bar"><span style="width:${(100 * done(g)) / g.steps.length}%"></span></span> ${t.progress(done(g), g.steps.length)}</span></span>
        </button>`).join("")}</div>`;
    root.querySelectorAll("[data-guide]").forEach((b) => b.addEventListener("click", () => { state.open = b.dataset.guide; renderGuides(root, ctx); root.scrollTop = 0; }));
    return;
  }

  const g = GUIDES.find((x) => x.id === state.open);
  root.innerHTML = `
    <nav class="reader-nav"><button type="button" class="link" id="g-back">← ${t.back}</button><span class="spacer"></span>
      <span class="muted" id="g-progress">${t.progress(done(g), g.steps.length)}</span></nav>
    <h2 class="guide-title"><span aria-hidden="true">${g.icon}</span> ${esc(g.t)}</h2>
    <p class="muted">${esc(g.d)}</p>
    <ol class="steps">${g.steps.map((st, i) => `
      <li class="step ${progress[`${g.id}.${i}`] ? "done" : ""}">
        <label class="step-check"><input type="checkbox" data-step="${i}" ${progress[`${g.id}.${i}`] ? "checked" : ""}>
          <span class="sr-only">${t.step} ${i + 1}</span></label>
        <div>
          <h3>${esc(st.t)}</h3>
          <p>${esc(st.d)}</p>
          <p class="term-links">${refLinks(st.refs || [], ctx.labelOf)}${st.tool ? ` · <button type="button" class="link" data-tool="${st.tool}">${t.tool}: ${esc(toolTitle(st.tool))}</button>` : ""}</p>
          ${st.terms?.length ? `<p class="term-links muted">${t.related}: ${st.terms.map((x) => `<button type="button" class="link" data-term="${esc(x)}">${esc(x)}</button>`).join(" · ")}</p>` : ""}
        </div>
      </li>`).join("")}</ol>
    <p><button type="button" class="clear small" id="g-reset">${t.reset}</button></p>`;
  root.querySelector("#g-back").addEventListener("click", () => { state.open = null; renderGuides(root, ctx); });
  root.querySelector("#g-reset").addEventListener("click", () => {
    g.steps.forEach((_, i) => delete progress[`${g.id}.${i}`]);
    saveProgress();
    renderGuides(root, ctx);
  });
  root.querySelectorAll("[data-step]").forEach((c) => c.addEventListener("change", () => {
    const key = `${g.id}.${c.dataset.step}`;
    if (c.checked) progress[key] = true; else delete progress[key];
    c.closest(".step").classList.toggle("done", c.checked);
    root.querySelector("#g-progress").textContent = t.progress(done(g), g.steps.length);
    saveProgress();
  }));
  wire(root, ctx);
}

// Glossary entries matching a search query (for the global search tab). Whole words only (same
// tokenizer, stemming and everyday-word expansions as the article search), and at least one of
// them must be in the term's name, so "sin" never matches "Mecanismo".
export function searchGlossary(query, limit = 4) {
  const own = new Set(tokenize(query));
  const terms = [...new Set(tokenize(expandQuery(query)))];
  if (!terms.length) return [];
  const scored = GLOSSARY.map((e) => {
    const title = new Set(tokenize(`${e.t} ${e.en}`));
    const body = new Set(tokenize(`${e.d} ${e.k || ""}`));
    let inTitle = 0, score = 0;
    for (const t of terms) {
      const w = own.has(t) ? 2 : 1;
      if (title.has(t)) { inTitle++; score += 3 * w; } else if (body.has(t)) score += w;
    }
    if (inTitle && [...title].every((t) => terms.includes(t))) score += 5; // the whole name matches
    return [inTitle ? score : 0, e];
  }).filter(([sc]) => sc >= 4).sort((a, b) => b[0] - a[0]);
  const best = scored.length ? scored[0][0] : 0;
  return scored.filter(([sc]) => sc >= best * 0.6).slice(0, limit).map(([, e]) => e);
}
