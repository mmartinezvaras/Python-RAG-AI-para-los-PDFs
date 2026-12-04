// "Pregunta al Estatuto de los Trabajadores" — Anna App.
// Flow per question: (rewrite follow-ups / English into a Spanish search query) → Executa
// `search` (BM25 + embeddings + RRF, relevance gate) → if nothing related, answer "not in the
// documents" WITHOUT calling the LLM → otherwise grounded prompt with numbered passages →
// llm.complete → answer with [n] citations linked to the article, page and official BOE PDF.
import { AnnaAppRuntime } from "/static/anna-apps/_sdk/latest/index.js";

const TOOL_ID = "tool-dev-rag-estatuto";
const MAX_HISTORY_TURNS = 3;

const PROMPT_TEMPLATE = `You answer questions about Spain's Workers' Statute (Estatuto de los Trabajadores) using ONLY the numbered passages below.

Rules:
- Use only facts stated in the passages. Do not use outside knowledge.
- After each fact, cite the passage(s) it comes from with their number in square brackets, e.g. [1] or [2][3].
- If the passages do not contain the answer, say that the documents don't include that information, and nothing else.
- Passages labelled "Disposición transitoria" describe old or temporary rules. Give the current rule from the articles first; mention a transitional rule only if it is the only source, and say that it is transitional.
- Answer in {language}. Be concise: one to four sentences.
{history}
Passages:
{context}

Question: {question}
Answer in {language}:`;

const REWRITE_PROMPT = `Rewrite the user's last question as a single, self-contained search query in Spanish, using the legal wording of Spain's Workers' Statute (Estatuto de los Trabajadores).
For example: "me han echado sin motivo" → "despido improcedente indemnización"; "días libres por boda" → "permiso retribuido por matrimonio"; "baja por paternidad" → "suspensión del contrato por nacimiento y cuidado de menor".
Use the conversation only to resolve references like "y si...", "¿y en ese caso?", "what about...".
If the last message is not a question or request about work or employment rules (a greeting, thanks, chit-chat, a test), reply exactly: NONE
Keep legal terms precise and use the Statute's current wording (e.g. "permiso por nacimiento y cuidado de menor" for paternity or maternity leave). Reply with the query only, no quotes, no explanations.
{history}
Last question: {question}`;

const TEXT = {
  es: {
    notFound: "No he encontrado información sobre esto en el Estatuto de los Trabajadores.",
    searching: "Buscando en el Estatuto",
    writing: "Redactando la respuesta",
    sources: "Fuentes",
    page: "pág.",
    open: "Ver en el BOE",
    more: "Leer entero",
    less: "Ver menos",
    cited: "Citado",
    relevance: "relevancia",
    quota: "Te has quedado sin créditos de IA en Anna, así que no puedo redactar la respuesta. Lo que dice la ley está en los fragmentos de abajo.",
    error: "Algo ha fallado al responder. Inténtalo de nuevo en un momento.",
    standalone: "Vista previa sin Anna: abre la app desde Anna para usarla.",
    offTopic: "Eso no lo regula el Estatuto de los Trabajadores, así que no puedo responderlo. Pregúntame sobre vacaciones, jornada, despidos, permisos, contratos o salario.",
    smallTalk: "¡Hola! Pregúntame lo que quieras sobre el Estatuto de los Trabajadores: vacaciones, jornada, despidos, permisos, contratos… y te respondo con el artículo y la página del BOE.",
  },
  en: {
    notFound: "I couldn't find information about this in the Workers' Statute.",
    searching: "Searching the Statute",
    writing: "Writing the answer",
    sources: "Sources",
    page: "p.",
    open: "Open in the BOE",
    more: "Read all",
    less: "Show less",
    cited: "Cited",
    relevance: "relevance",
    quota: "You're out of AI credits in Anna, so I can't write the answer. What the law says is in the passages below.",
    error: "Something went wrong while answering. Please try again in a moment.",
    standalone: "Preview without Anna: open the app from Anna to use it.",
    offTopic: "That isn't covered by Spain's Workers' Statute, so I can't answer it. Ask me about holidays, working hours, dismissals, leave, contracts or pay.",
    smallTalk: "Hi! Ask me anything about Spain's Workers' Statute: holidays, working hours, dismissals, leave, contracts… and I'll answer with the article and page of the BOE.",
  },
};

// --- Interface language and theme (sent by the Anna host) -------------------------------
const UI = {
  es: {
    title: "Pregunta al Estatuto de los Trabajadores",
    sub: "Respuestas sacadas <strong>solo</strong> del texto oficial del BOE, con el artículo y la página de donde sale cada dato. Puedes preguntar en español o en inglés.",
    hint: "Prueba con una de estas:",
    chips: ["¿Cuántos días de vacaciones me corresponden?", "¿Cuál es la jornada máxima semanal?", "¿Qué indemnización hay por despido improcedente?", "¿Cuántos días libres tengo si me caso?"],
    label: "Tu pregunta",
    placeholder: "Escribe tu pregunta sobre el Estatuto…",
    send: "Preguntar",
    disclaimer: "Información orientativa, no es asesoramiento legal. Comprueba siempre el texto del BOE y tu convenio colectivo.",
    reset: "Limpiar chat",
    calibrate: "Calibrar umbral (dev)",
  },
  en: {
    title: "Ask Spain's Workers' Statute",
    sub: "Answers taken <strong>only</strong> from the official text in the BOE, with the article and page every fact comes from. Ask in English or Spanish.",
    hint: "Try one of these:",
    chips: ["How many days of paid holiday do I get?", "What is the maximum working week?", "What severance pay applies to an unfair dismissal?", "How long is paternity leave?"],
    label: "Your question",
    placeholder: "Ask about the Workers' Statute…",
    send: "Ask",
    disclaimer: "For guidance only, not legal advice. Always check the BOE text and your collective agreement.",
    reset: "Clear chat",
    calibrate: "Calibrate threshold (dev)",
  },
};
let uiLang = "es";
let userPickedLang = false; // once the user picks ES/EN, host locale changes don't override it

function uiLanguageFrom(locale) {
  return String(locale || "").toLowerCase().startsWith("es") ? "es" : "en";
}

function applyUiLanguage(locale) {
  uiLang = uiLanguageFrom(locale);
  const u = UI[uiLang];
  document.documentElement.lang = uiLang;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = u[el.dataset.i18n]; });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => { el.innerHTML = u[el.dataset.i18nHtml]; });
  const input = document.querySelector("#q");
  if (input) input.placeholder = u.placeholder;
  const chips = document.querySelector("#chips");
  if (chips) {
    chips.innerHTML = u.chips.map((c) => `<button class="chip" type="button">${escapeHtml(c)}</button>`).join("");
    chips.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => ask(c.textContent)));
  }
  const cal = document.querySelector("#calibrate");
  if (cal) cal.textContent = u.calibrate;
  document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === uiLang)));
}

function applyTheme(theme) {
  if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme; // follow the system
}

function listenToHost() {
  const params = new URLSearchParams(location.search);
  applyTheme(params.get("theme"));
  let saved = null;
  try { saved = localStorage.getItem("rag-estatuto:lang"); } catch { /* storage unavailable */ }
  userPickedLang = saved === "es" || saved === "en";
  applyUiLanguage(userPickedLang ? saved : params.get("lang") || navigator.language);
  document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => {
    userPickedLang = true;
    try { localStorage.setItem("rag-estatuto:lang", b.dataset.lang); } catch { /* storage unavailable */ }
    applyUiLanguage(b.dataset.lang);
  }));
  window.addEventListener("message", (e) => {
    const msg = e.data;
    if (!msg || msg.kind !== "event") return;
    if (msg.event === "locale.changed" && !userPickedLang) applyUiLanguage(msg.payload?.lang);
    if (msg.event === "theme.changed") applyTheme(msg.payload?.theme);
  });
}

// --- Language detection (same heuristic as the original repo) ------------------------------
const SPANISH_CHARS = /[¿¡ñáéíóúü]/i;
const SPANISH_WORDS = new Set(
  "que qué cuanto cuantos cuantas cuál cual como cómo donde dónde cuando cuándo puede pueden tengo los las del para por de la el en y con se me mi mis hay algo pone dice si es son al lo un una sobre trabajador trabajadora empresa contrato dias días horas despido jubilacion jubilación edad vacaciones salario permiso año ano paga jornada excedencia baja nomina nómina indemnizacion".split(" "),
);
const ENGLISH_WORDS = new Set(
  "the what how many much is are do does did can could my i of to in for about when where which who after before have has get worker workers company contract days hours dismissal law age retirement holiday holidays leave pay salary overtime notice severance year per paid unfair paternity maternity".split(" "),
);

function detectLanguage(text) {
  if (SPANISH_CHARS.test(text)) return "es";
  const words = text.toLowerCase().match(/[a-záéíóúüñ]+/g) || [];
  let es = 0, en = 0;
  for (const w of words) { if (SPANISH_WORDS.has(w)) es++; if (ENGLISH_WORDS.has(w)) en++; }
  return en > es ? "en" : "es";
}

// Greetings, thanks and the like: answered right away, without searching or calling the model.
const SMALL_TALK = /^[\s¡¿]*(hola|holi|buenas|buenos d[ií]as|buenas (tardes|noches)|hey|hi|hello|good (morning|afternoon|evening)|gracias|muchas gracias|thanks|thank you|ok|okay|vale|perfecto|genial|adi[oó]s|bye|test|prueba)[\s!.¡?¿,:)]*$/i;
const ENGLISH_SMALL_TALK = /^\s*(hi|hello|hey|good|thanks|thank|ok|okay|bye|test)\b/i;

// --- Helpers --------------------------------------------------------------------------------
const $ = (sel) => document.querySelector(sel);
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function citedNumbers(text) {
  const seen = [];
  for (const m of text.matchAll(/\[(\d+)\]/g)) { const n = Number(m[1]); if (!seen.includes(n)) seen.push(n); }
  return seen;
}

function unwrap(out) {
  // tools.invoke may return the Executa envelope ({success, data}) or just the data.
  if (out && typeof out === "object" && "success" in out) {
    if (!out.success) throw new Error(out.error || "tool_failed");
    return out.data;
  }
  return out?.data ?? out;
}

function isQuotaError(e) {
  const code = String(e?.code || e?.message || "");
  return /quota/i.test(code);
}

// --- State ----------------------------------------------------------------------------------
let anna = null;
let busy = false;
const history = []; // {question, answer}

function historyBlock() {
  const turns = history.slice(-MAX_HISTORY_TURNS);
  if (!turns.length) return "";
  return "\nConversation so far:\n" + turns.map((t) => `User: ${t.question}\nAssistant: ${t.answer}`).join("\n") + "\n";
}

async function complete(prompt, maxTokens) {
  const reply = await anna.llm.complete({
    messages: [{ role: "user", content: { type: "text", text: prompt } }],
    maxTokens,
  });
  return (reply?.content?.text || "").trim();
}

async function searchQuery(question) {
  try {
    const q = await complete(REWRITE_PROMPT.replace("{history}", historyBlock()).replace("{question}", question), 120);
    const line = q.split("\n")[0].replace(/^["']|["']$/g, "").trim();
    if (/^none\.?$/i.test(line)) return null; // not a question about the Statute
    return line || question;
  } catch {
    return question; // the semantic search still matches across languages, only a bit worse
  }
}

// --- Rendering ------------------------------------------------------------------------------
function addMessage(cls, html) {
  $("#empty")?.remove();
  $("#reset").hidden = false;
  const el = document.createElement("div");
  el.className = `msg ${cls}`;
  el.innerHTML = html;
  $("#thread").appendChild(el);
  return el;
}

function renderAnswer(text, passages, t) {
  const numbers = new Set(passages.map((p) => p.number));
  const html = escapeHtml(text)
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, "<br>").replace(/\[(\d+)\]/g, (m, n) =>
      numbers.has(Number(n)) ? `<button type="button" class="cite" data-n="${n}" aria-label="Fuente ${n}">${n}</button>` : m)}</p>`)
    .join("");
  return html;
}

function renderSources(passages, cited, t) {
  if (!passages.length) return "";
  const ordered = [...passages].sort((a, b) => (cited.includes(b.number) - cited.includes(a.number)) || a.number - b.number);
  const cards = ordered.map((p, i) => {
    const isCited = cited.includes(p.number);
    return `<article class="src${isCited ? " cited" : ""}" data-n="${p.number}" style="animation-delay:${i * 50}ms">
      <div class="src-head">
        <span class="src-num">[${p.number}]</span>
        <span class="src-label">${escapeHtml(p.label || "Estatuto")}</span>
        <span class="src-page">· ${t.page} ${p.page}</span>
        ${typeof p.relevance === "number" ? `<span class="src-page" title="Similitud con tu pregunta / similarity to your question">· ${t.relevance} ${Math.round(p.relevance * 100)} %</span>` : ""}
        ${isCited ? `<span class="stamp">${t.cited}</span>` : ""}
      </div>
      <p class="src-text">${escapeHtml(p.text)}</p>
      <div class="src-actions">
        <button type="button" class="link toggle">${t.more}</button>
        <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer">${t.open}</a>
      </div>
    </article>`;
  }).join("");
  return `<div class="sources"><div class="status">${t.sources}</div>${cards}</div>`;
}

function wire(el, t) {
  el.querySelectorAll(".cite").forEach((b) => b.addEventListener("click", () => {
    const card = el.querySelector(`.src[data-n="${b.dataset.n}"]`);
    if (!card) return;
    card.scrollIntoView({ block: "nearest", behavior: "smooth" });
    card.classList.add("flash");
    setTimeout(() => card.classList.remove("flash"), 900);
  }));
  el.querySelectorAll(".toggle").forEach((b) => b.addEventListener("click", () => {
    const card = b.closest(".src");
    card.classList.toggle("open");
    b.textContent = card.classList.contains("open") ? t.less : t.more;
  }));
}

// --- Main flow ------------------------------------------------------------------------------
async function ask(question) {
  if (busy || !question.trim()) return;
  busy = true;
  $("#send").disabled = true;
  const lang = SMALL_TALK.test(question)
    ? (ENGLISH_SMALL_TALK.test(question) ? "en" : /^[\s¡¿]*(hola|holi|buenas|buenos|gracias|vale|perfecto|genial|adi[oó]s|prueba)/i.test(question) ? "es" : uiLang)
    : detectLanguage(question);
  const t = TEXT[lang];

  const userEl = addMessage("user", escapeHtml(question));
  // Keep the question at the top of the view: the answer and the most relevant sources sit
  // right below it, so there's no reason to jump to the bottom of the source list.
  const pinQuestion = () => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    userEl.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  };
  pinQuestion();
  if (SMALL_TALK.test(question)) {
    addMessage("bot", `<div class="answer muted"><p>${t.smallTalk}</p></div>`);
    busy = false;
    $("#send").disabled = false;
    return;
  }
  const bot = addMessage("bot", `<div class="status"><span class="dots">${t.searching}</span></div>`);

  let passages = [];
  try {
    const query = await searchQuery(question);
    if (query === null) {
      // Not about the Statute (decided by the rewrite step): no search, no answer call.
      bot.innerHTML = `<div class="answer muted"><p>${t.offTopic}</p></div>`;
      history.push({ question, answer: t.offTopic });
      return;
    }
    // Search with the user's own words AND the legal rewrite; a follow-up ("¿y si...?") only
    // makes sense rewritten, so then the rewrite goes alone.
    const queries = history.length ? [query] : [question, query];
    const res = unwrap(await anna.tools.invoke({ tool_id: TOOL_ID, method: "search", args: { queries, k: 6 } }));
    passages = res?.passages || [];

    if (!res?.grounded || !passages.length) {
      // Relevance gate: nothing in the law is related, so no LLM call at all.
      bot.innerHTML = `<div class="answer muted"><p>${t.notFound}</p></div>`;
      history.push({ question, answer: t.notFound });
      return;
    }

    bot.innerHTML = `<div class="status"><span class="dots">${t.writing}</span></div>`;
    const context = passages
      .map((p) => `[${p.number}] (Estatuto de los Trabajadores · p. ${p.page}${p.label ? " · " + p.label : ""})\n${p.text}`)
      .join("\n\n");
    const prompt = PROMPT_TEMPLATE
      .replaceAll("{language}", lang === "es" ? "Spanish" : "English")
      .replace("{history}", historyBlock())
      .replace("{context}", context)
      .replace("{question}", query !== question ? `${question}\n(Search query in Spanish: ${query})` : question);

    const text = await complete(prompt, 700);
    const cited = citedNumbers(text);
    bot.innerHTML = `<div class="answer">${renderAnswer(text, passages, t)}</div>${renderSources(passages, cited, t)}`;
    wire(bot, t);
    history.push({ question, answer: text });
    try { await anna.storage.set({ key: "rag-estatuto:history", value: history.slice(-10) }); } catch { /* optional */ }
  } catch (e) {
    console.error(e);
    const msg = isQuotaError(e) ? t.quota : t.error;
    bot.innerHTML = `<div class="answer muted"><p>${msg}</p></div>${isQuotaError(e) ? renderSources(passages, [], t) : ""}`;
    wire(bot, t);
  } finally {
    busy = false;
    $("#send").disabled = false;
    pinQuestion();
  }
}

async function main() {
  const form = $("#ask");
  const input = $("#q");
  listenToHost();

  try {
    anna = await AnnaAppRuntime.connect();
    await anna.window.set_title({ title: "Pregunta al Estatuto" });
  } catch {
    $("#send").disabled = true;
    addMessage("bot", `<div class="answer muted"><p>${TEXT.es.standalone}</p></div>`);
    return;
  }

  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 140) + "px";
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    input.value = "";
    input.style.height = "auto";
    ask(q);
  });
  // Dev only (anna-app dev runs on localhost): calibrate the relevance threshold.
  if (["localhost", "127.0.0.1"].includes(location.hostname)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "link";
    b.id = "calibrate";
    b.textContent = UI[uiLang].calibrate;
    b.addEventListener("click", async () => {
      const el = addMessage("bot", `<div class="status"><span class="dots">Calibrando (la primera vez calcula los embeddings de los 501 fragmentos)</span></div>`);
      try {
        const r = unwrap(await anna.tools.invoke({ tool_id: TOOL_ID, method: "calibrate", args: {} }));
        el.innerHTML = `<div class="answer"><pre style="white-space:pre-wrap;margin:0">${escapeHtml(JSON.stringify(r, null, 2))}</pre></div>`;
      } catch (e) {
        el.innerHTML = `<div class="answer muted"><p>Error: ${escapeHtml(e.message || e)}</p></div>`;
      }
    });
    $(".foot").appendChild(b);
  }

  $("#reset").addEventListener("click", () => {
    if (busy) return;
    history.length = 0;
    $("#reset").hidden = true;
    $("#thread").innerHTML = `<div id="empty" class="empty"><p class="hint" data-i18n="hint"></p><div class="chips" id="chips"></div></div>`;
    applyUiLanguage(uiLang === "es" ? "es" : "en");
    input.focus();
  });
}

main();
