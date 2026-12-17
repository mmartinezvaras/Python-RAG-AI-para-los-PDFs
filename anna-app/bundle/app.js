// "Estatuto de los Trabajadores" — Anna App.
// Contents, reader, glossary, guides, tools, search, saved articles and notes all run in the
// bundle with no AI (0 Energy). The "Preguntar" tab is the only AI feature, and it shows its cost.
import { StatuteSearch, highlight } from "./search.js";
import { renderTools, openTool as focusTool, copyText } from "./tools-ui.js";
import { renderGlossary, renderGuides, showTerm, findTerms, searchGlossary } from "./content-ui.js";
import { Chat } from "./chat.js";
import { UI, CALC } from "./i18n.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

let lang = "es";
let userPickedLang = false;
let anna = null;
let data = null;
let search = null;
let chat = null;
let favorites = [];
let notes = {};
let current = null; // open item id
const calcState = {};
const glossaryState = {};
const guideState = {};
let guideProgress = {};
const u = () => UI[lang];

// --- Storage: Anna's per-user app storage, or the browser's when previewed outside Anna ---------
const store = {
  async get(key) {
    if (anna?.storage) {
      try { const r = await anna.storage.get({ key }); return r?.exists === false ? null : r?.value ?? null; } catch { /* fall back */ }
    }
    try { return JSON.parse(localStorage.getItem(`estatuto:${key}`)); } catch { return null; }
  },
  async set(key, value) {
    if (anna?.storage) {
      try { await anna.storage.set({ key, value }); return; } catch { /* fall back */ }
    }
    try { localStorage.setItem(`estatuto:${key}`, JSON.stringify(value)); } catch { /* storage unavailable */ }
  },
};

// --- Language and theme ------------------------------------------------------------------------
function applyLanguage(next) {
  lang = String(next || "").toLowerCase().startsWith("es") ? "es" : "en";
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const v = u()[el.dataset.i18n];
    if (typeof v === "string") el.textContent = v;
  });
  document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  $("#q").placeholder = u().placeholder;
  $("#sq").placeholder = u().searchPlaceholder;
  $("#source-line").textContent = u().source;
  renderChips();
  if (data) {
    renderFilter();
    renderTree();
    renderSaved();
    if (current) openItem(current, null, { keepScroll: true });
    runSearch();
    renderTools($("#calcs"), { lang, labelOf, openItem, state: calcState });
    renderGlossary($("#glossary"), contentCtx(glossaryState));
    renderGuides($("#guides"), contentCtx(guideState));
  }
  if (chat) chat.renderCost();
  else if (data && !anna) $("#cost").textContent = u().standalone;
}

function applyTheme(theme) {
  if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

function listenToHost() {
  const params = new URLSearchParams(location.search);
  applyTheme(params.get("theme"));
  let saved = null;
  try { saved = localStorage.getItem("estatuto:lang"); } catch { /* unavailable */ }
  userPickedLang = saved === "es" || saved === "en";
  applyLanguage(userPickedLang ? saved : params.get("lang") || navigator.language);
  document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => {
    userPickedLang = true;
    try { localStorage.setItem("estatuto:lang", b.dataset.lang); } catch { /* unavailable */ }
    applyLanguage(b.dataset.lang);
  }));
  window.addEventListener("message", (e) => {
    const msg = e.data;
    if (!msg || msg.kind !== "event") return;
    if (msg.event === "locale.changed" && !userPickedLang) applyLanguage(msg.payload?.lang);
    if (msg.event === "theme.changed") applyTheme(msg.payload?.theme);
  });
}

// --- Tabs --------------------------------------------------------------------------------------
function showView(name, { focus = false } = {}) {
  document.querySelectorAll(".tabs [role=tab]").forEach((tab) => {
    const on = tab.dataset.view === name;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    if (on && focus) tab.focus();
  });
  document.querySelectorAll(".view").forEach((v) => { v.hidden = v.id !== `view-${name}`; });
  if (name === "search") $("#sq").focus({ preventScroll: true });
}

function wireTabs() {
  const tabs = [...document.querySelectorAll(".tabs [role=tab]")];
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => showView(tab.dataset.view));
    tab.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (d) showView(tabs[(i + d + tabs.length) % tabs.length].dataset.view, { focus: true });
    });
  });
}

// --- Cross-links between tabs ------------------------------------------------------------------
function toolTitle(id) {
  const c = CALC[lang];
  return c[id] || id;
}
function openTool(id) {
  showView("calc");
  focusTool($("#calcs"), id);
}
function openTerm(term) {
  glossaryState.q = "";
  glossaryState.cat = null;
  showView("glossary");
  renderGlossary($("#glossary"), contentCtx(glossaryState));
  showTerm($("#glossary"), term);
}
function contentCtx(state) {
  return {
    lang, labelOf, openItem, openTool, openTerm, toolTitle, state,
    get progress() { return guideProgress; },
    saveProgress: () => store.set("guides", guideProgress),
  };
}

// --- Contents and reader -----------------------------------------------------------------------
const labelOf = (id) => search?.byId.get(id)?.label || id;
const ordered = () => search.items;

function itemRow(a) {
  const saved = favorites.includes(a.id);
  return `<li><button type="button" class="item" data-open="${a.id}"><span class="num">${esc(a.label.replace(/^Disposición /, "D. "))}</span><span class="ttl">${esc(a.title)}</span>${saved ? '<span class="star" aria-hidden="true">★</span>' : ""}</button></li>`;
}

function renderTree() {
  const parts = data.titles.map((t) => `
    <details class="lvl1"><summary><span class="lbl">${esc(t.label)}</span> ${esc(t.name)}</summary>
      ${t.chapters.map((c) => `
        <details class="lvl2" ${t.chapters.length === 1 ? "open" : ""}><summary><span class="lbl">${esc(c.label)}</span> ${esc(c.name)}</summary>
          ${c.sections.map((s) => `${s.label ? `<p class="lvl3"><span class="lbl">${esc(s.label)}</span> ${esc(s.name)}</p>` : ""}<ul class="items">${s.articles.map(itemRow).join("")}</ul>`).join("")}
        </details>`).join("")}
    </details>`);
  parts.push(`<details class="lvl1"><summary><span class="lbl">${u().provisions}</span></summary>
    ${data.provisions.map((g) => `<details class="lvl2"><summary>${esc(g.label)}</summary><ul class="items">${g.items.map(itemRow).join("")}</ul></details>`).join("")}
  </details>`);
  const open = [...document.querySelectorAll("#tree details[open] > summary")].map((s) => s.textContent);
  $("#tree").innerHTML = parts.join("");
  document.querySelectorAll("#tree details > summary").forEach((s) => { if (open.includes(s.textContent)) s.parentElement.open = true; });
  $("#tree").querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => openItem(b.dataset.open)));
}

function renderSaved() {
  const el = $("#saved");
  const items = favorites.map((id) => search.byId.get(id)).filter(Boolean);
  const withNotes = Object.keys(notes).filter((id) => search.byId.has(id));
  el.hidden = !items.length && !withNotes.length;
  el.innerHTML = el.hidden ? "" : `<div class="saved-head"><h2>${u().saved}</h2>
      <button type="button" class="clear small" id="export-notes">${u().exportNotes}</button></div>
    <ul class="items">${items.map(itemRow).join("")}</ul>
    ${withNotes.filter((id) => !favorites.includes(id)).length ? `<p class="muted small">${u().notesElsewhere(withNotes.filter((id) => !favorites.includes(id)).map(labelOf).join(", "))}</p>` : ""}`;
  el.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => openItem(b.dataset.open)));
  el.querySelector("#export-notes")?.addEventListener("click", async (e) => {
    const ids = [...new Set([...favorites, ...withNotes])].filter((id) => search.byId.has(id));
    const md = [`# ${u().title} — ${u().saved}`, ""].concat(ids.flatMap((id) => {
      const it = search.byId.get(id);
      return [`## ${it.label}. ${it.title} (${u().page} ${it.page})`, notes[id] ? `${u().notes}: ${notes[id]}` : "", `${data.source.pdf}#page=${it.page}`, ""];
    })).join("\n");
    if (await copyText(md)) { e.target.textContent = u().copied; setTimeout(() => { e.target.textContent = u().exportNotes; }, 1500); }
  });
}

function paragraphs(text, query) {
  return text.split("\n").map((line) => {
    const m = line.match(/^(\d+)\.\s/);
    const body = query ? highlight(esc(line), query) : esc(line);
    return `<p ${m ? `id="ap-${m[1]}" class="ap"` : ""}>${m ? body.replace(/^(\d+\.)/, "<b>$1</b>") : body}</p>`;
  }).join("");
}

function openItem(id, anchor = null, { query = null, keepScroll = false } = {}) {
  const item = search.byId.get(id);
  if (!item) return;
  current = id;
  const list = ordered();
  const i = list.findIndex((x) => x.id === id);
  const prev = list[i - 1], next = list[i + 1];
  const saved = favorites.includes(id);
  const reader = $("#reader");
  const pane = $("#view-index"); // the scrolling container
  const scroll = pane.scrollTop;
  reader.innerHTML = `
    <nav class="reader-nav">
      <button type="button" class="link" id="r-back">← ${u().back}</button>
      <span class="spacer"></span>
      ${prev ? `<button type="button" class="link" data-open="${prev.id}" title="${esc(prev.label)}">‹ ${u().prev}</button>` : ""}
      ${next ? `<button type="button" class="link" data-open="${next.id}" title="${esc(next.label)}">${u().next} ›</button>` : ""}
    </nav>
    <p class="crumbs">${esc(item.path)}</p>
    <h2>${esc(item.label)}. ${esc(item.title)}</h2>
    <div class="reader-actions">
      <button type="button" class="clear" id="r-save" aria-pressed="${saved}">${saved ? "★ " + u().unsave : "☆ " + u().save}</button>
      <a class="clear" href="${data.source.pdf}#page=${item.page}" target="_blank" rel="noopener noreferrer">${u().boe} · ${u().page} ${item.page}</a>
      <button type="button" class="clear" id="r-copy">${u().copyArticle}</button>
      <button type="button" class="clear" id="r-ask">${u().askAbout} <span class="badge ai">${u().ai}</span></button>
    </div>
    <div class="law">${paragraphs(item.text, query)}</div>
    ${findTerms(id).length ? `<div class="related"><h3>${u().relatedTerms}</h3><p class="term-links">${findTerms(id).map((e) => `<button type="button" class="link" data-term="${esc(e.t)}">${esc(e.t)}</button>`).join(" · ")}</p></div>` : ""}
    <label class="notes"><span>${u().notes} <span id="n-state" class="muted"></span></span>
      <textarea id="r-notes" rows="3" placeholder="${esc(u().notesPlaceholder)}">${esc(notes[id] || "")}</textarea>
    </label>`;
  $("#tree-wrap").hidden = true;
  reader.hidden = false;
  showView("index");

  reader.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => openItem(b.dataset.open)));
  reader.querySelectorAll("[data-term]").forEach((b) => b.addEventListener("click", () => openTerm(b.dataset.term)));
  $("#r-copy").addEventListener("click", async (e) => {
    const text = `${item.label}. ${item.title}\n\n${item.text}\n\n${u().source} · ${data.source.pdf}#page=${item.page}`;
    if (await copyText(text)) { e.target.textContent = u().copied; setTimeout(() => { e.target.textContent = u().copyArticle; }, 1500); }
  });
  $("#r-back").addEventListener("click", closeReader);
  $("#r-save").addEventListener("click", async () => {
    favorites = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id];
    await store.set("favorites", favorites);
    openItem(id, null, { keepScroll: true });
    renderSaved();
    renderTree();
  });
  $("#r-ask").addEventListener("click", () => {
    showView("ask");
    const q = lang === "es" ? `Explícame el ${item.label} (${item.title})` : `Explain ${item.label} (${item.title}) in plain English`;
    $("#q").value = q;
    $("#q").focus();
  });
  let timer = null;
  $("#r-notes").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const v = e.target.value.trim();
      if (v) notes[id] = v; else delete notes[id];
      await store.set("notes", notes);
      $("#n-state").textContent = "· " + u().notesSaved;
      renderSaved();
    }, 500);
  });

  if (keepScroll) { pane.scrollTop = scroll; return; }
  const target = anchor && anchor.includes(".") ? document.getElementById(`ap-${anchor.split(".").pop()}`) : null;
  if (target) { target.scrollIntoView({ block: "start" }); target.classList.add("flash"); }
  else pane.scrollTop = 0;
}

function closeReader() {
  current = null;
  $("#reader").hidden = true;
  $("#tree-wrap").hidden = false;
  $("#view-index").scrollTop = 0;
}

// --- Search ------------------------------------------------------------------------------------
function renderFilter() {
  const sel = $("#sfilter");
  const value = sel.value;
  sel.innerHTML = `<option value="">${u().allTitles}</option>` +
    data.titles.map((t) => `<option value="${t.id}">${esc(t.label)}. ${esc(t.name)}</option>`).join("") +
    data.provisions.map((g) => `<option value="${g.id}">${esc(g.label)}</option>`).join("");
  sel.value = value;
}

function runSearch() {
  const q = $("#sq").value.trim();
  const out = $("#sresults");
  if (!q) {
    $("#scount").textContent = "";
    out.innerHTML = `<p class="hint">${u().searchHint}</p><div class="chips">${u().searchChips.map((c) => `<button type="button" class="chip">${esc(c)}</button>`).join("")}</div>`;
    out.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => { $("#sq").value = c.textContent; runSearch(); }));
    return;
  }
  const results = search.search(q, { k: 30, titleId: $("#sfilter").value || null });
  const terms = $("#sfilter").value ? [] : searchGlossary(q);
  $("#scount").textContent = "· " + u().results(results.length);
  const termBlock = terms.length ? `<div class="in-glossary"><h3>${u().inGlossary}</h3>${terms.map((e) => `
    <button type="button" class="result term-result" data-term="${esc(e.t)}"><span class="r-head"><b>${esc(e.t)}</b></span><span class="r-text">${esc(e.d)}</span></button>`).join("")}</div>` : "";
  out.innerHTML = termBlock + (results.length ? results.map((r) => `
    <button type="button" class="result" data-open="${r.itemId}" data-anchor="${esc(r.id)}">
      <span class="r-head"><b>${esc(r.label)}</b> ${esc(r.title)} <span class="muted">· ${u().page} ${r.page}</span></span>
      <span class="r-text">${highlight(esc(r.text.slice(0, 320)), q)}${r.text.length > 320 ? "…" : ""}</span>
    </button>`).join("") : `<p class="hint">${u().noResults}</p>`);
  out.querySelectorAll("[data-term]").forEach((b) => b.addEventListener("click", () => openTerm(b.dataset.term)));
  out.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => openItem(b.dataset.open, b.dataset.anchor, { query: q })));
}

// --- Chat --------------------------------------------------------------------------------------
function renderChips() {
  const chips = $("#chips");
  if (!chips) return;
  chips.innerHTML = u().chips.map((c) => `<button class="chip" type="button">${esc(c)}</button>`).join("");
  chips.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => chat ? chat.ask(c.textContent) : null));
  const hint = document.querySelector("#empty .hint");
  if (hint) hint.textContent = u().hint;
}

function wireChat() {
  const form = $("#ask"), input = $("#q");
  input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 140) + "px"; });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q || !chat) return;
    input.value = "";
    input.style.height = "auto";
    chat.ask(q);
  });
  $("#reset").addEventListener("click", () => { chat?.reset(); renderChips(); input.focus(); });
}

// --- Start -------------------------------------------------------------------------------------
async function connect() {
  try {
    const { AnnaAppRuntime } = await import("/static/anna-apps/_sdk/latest/index.js");
    const rt = await Promise.race([AnnaAppRuntime.connect(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000))]);
    try { await rt.window.set_title({ title: "Estatuto de los Trabajadores" }); } catch { /* optional */ }
    return rt;
  } catch {
    return null; // previewed outside Anna: everything but the AI tab still works
  }
}

async function main() {
  listenToHost();
  wireTabs();
  wireChat();
  $("#search-form").addEventListener("submit", (e) => e.preventDefault());
  let t = null;
  $("#sq").addEventListener("input", () => { clearTimeout(t); t = setTimeout(runSearch, 120); });
  $("#sfilter").addEventListener("change", runSearch);

  const [rt, json] = await Promise.all([
    connect(),
    fetch("./estatuto.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).catch(() => null),
  ]);
  anna = rt;
  if (!json) { $("#tree").innerHTML = `<p class="hint">${u().loadError}</p>`; return; }
  data = json;
  search = new StatuteSearch(data);
  favorites = (await store.get("favorites")) || [];
  notes = (await store.get("notes")) || {};
  guideProgress = (await store.get("guides")) || {};
  applyLanguage(lang);

  if (anna) {
    chat = new Chat({ anna, search, store, ui: u, openItem, getLang: () => lang });
    await chat.init();
  } else {
    $("#send").disabled = true;
    $("#q").disabled = true;
    $("#cost").textContent = u().standalone;
  }
}

main();
