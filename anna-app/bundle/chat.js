// "Preguntar": the only part of the app that uses AI (Energy).
// Per question: (rewrite into the Statute's legal wording, tiny call) → local BM25 search over
// the articles (free) → nothing related? answer without a second call → otherwise one grounded
// call with the numbered passages → answer with [n] citations that open the article.
// Both calls ask the host for its cheapest model, with short outputs, and the real cost
// (`_meta.quotaConsumed`) is shown after each answer and drives the next estimate.

const MAX_HISTORY_TURNS = 3;
const MODEL_PREFS = { costPriority: 1, speedPriority: 0.6, intelligencePriority: 0.2 };
const REWRITE_TOKENS = 60;
const ANSWER_TOKENS = 450;
const PASSAGES = 5;
const PASSAGE_CHARS = 1100;
// Shown before the first question is measured for this user; replaced by the real average.
// Measured in Anna (dev harness, 14 Dec 2026, Gemini 3 Flash): 0.64, 0.70, 1.10 Energy per
// answered question and 0.15 for an off-topic one.
export const DEFAULT_ESTIMATE = 1;
const CONFIRM_ABOVE = 20; // Publishing Standards: >20 Energy needs explicit confirmation
const BREAKER_FAILURES = 2;
const BREAKER_MS = 60_000;

const PROMPT = `You answer questions about Spain's Workers' Statute (Estatuto de los Trabajadores) using ONLY the numbered passages below.

Rules:
- Use only facts stated in the passages. Do not use outside knowledge.
- After each fact, cite the passage(s) it comes from with their number in square brackets, e.g. [1] or [2][3].
- If the passages do not contain the answer, say that the Statute's text shown doesn't include that information, and nothing else.
- Passages labelled "Disposición transitoria" describe old or temporary rules. Give the current rule from the articles first.
- Answer in {language}. Be concise: one to four sentences.
{history}
Passages:
{context}

Question: {question}
Answer in {language}:`;

const REWRITE = `Rewrite the user's last question as a short search query in Spanish, using the legal wording of Spain's Workers' Statute.
Examples: "me han echado sin motivo" → "despido improcedente indemnización"; "días libres por boda" → "permiso retribuido matrimonio"; "baja por paternidad" → "suspensión nacimiento cuidado de menor".
Use the conversation only to resolve references like "y si...", "what about...".
If the last message is not about work or employment rules (greeting, thanks, chit-chat, other topics), reply exactly: NONE
Reply with the query only.
{history}
Last question: {question}`;

const TEXT = {
  es: {
    notFound: "No he encontrado nada sobre esto en el Estatuto de los Trabajadores.",
    offTopic: "Eso no lo regula el Estatuto de los Trabajadores. Pregúntame sobre vacaciones, jornada, despidos, permisos, contratos o salario.",
    smallTalk: "¡Hola! Pregúntame sobre el Estatuto de los Trabajadores y te respondo citando el artículo.",
    searching: "Buscando en el Estatuto", writing: "Redactando la respuesta",
    sources: "Fuentes", page: "pág.", read: "Leer el artículo", cited: "Citado",
    quota: "No te quedan Energy para la IA. Aquí tienes lo que dice la ley sobre tu pregunta:",
    error: "Algo ha fallado al responder. Inténtalo de nuevo en un momento.",
  },
  en: {
    notFound: "I couldn't find anything about this in the Workers' Statute.",
    offTopic: "That isn't covered by Spain's Workers' Statute. Ask me about holidays, working hours, dismissals, leave, contracts or pay.",
    smallTalk: "Hi! Ask me about Spain's Workers' Statute and I'll answer citing the article.",
    searching: "Searching the Statute", writing: "Writing the answer",
    sources: "Sources", page: "p.", read: "Read the article", cited: "Cited",
    quota: "You're out of Energy for the AI. Here's what the law says about your question:",
    error: "Something went wrong while answering. Please try again in a moment.",
  },
};

const SMALL_TALK = /^[\s¡¿]*(hola|holi|buenas|buenos d[ií]as|buenas (tardes|noches)|hey|hi|hello|good (morning|afternoon|evening)|gracias|muchas gracias|thanks|thank you|ok|okay|vale|perfecto|genial|adi[oó]s|bye|test|prueba)[\s!.¡?¿,:)]*$/i;
const SPANISH = /[¿¡ñáéíóú]|\b(que|qué|cu[aá]nt[oa]s?|c[oó]mo|tengo|puedo|los|las|del|para|por|me|mi|hay|despido|vacaciones|permiso|jornada|contrato)\b/i;
const ENGLISH = /\b(the|what|how|many|much|is|are|do|does|can|my|i|get|leave|holiday|dismissal|pay)\b/i;
const detectLanguage = (q, fallback) => (SPANISH.test(q) ? "es" : ENGLISH.test(q) ? "en" : fallback);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export class Chat {
  constructor({ anna, search, store, ui, openItem, getLang }) {
    Object.assign(this, { anna, search, store, ui, openItem, getLang });
    this.history = [];
    this.busy = false;
    this.failures = 0;
    this.pausedUntil = 0;
    this.costs = []; // Energy of the last questions measured on this device
    this.remaining = null;
  }

  async init() {
    const saved = await this.store.get("energy-per-question");
    if (Array.isArray(saved)) this.costs = saved.filter((x) => typeof x === "number" && x >= 0).slice(-10);
    await this.refreshBalance();
    this.renderCost();
  }

  estimate() {
    if (!this.costs.length) return DEFAULT_ESTIMATE;
    const avg = this.costs.reduce((a, b) => a + b, 0) / this.costs.length;
    return Math.max(0.1, Math.round(avg * 10) / 10);
  }

  async refreshBalance() {
    try {
      const cat = await this.anna.llm.catalog();
      const r = cat?.quota?.remainingCU ?? cat?.quota?.remaining_cu ?? cat?.remainingCU;
      this.remaining = typeof r === "number" ? r : null;
    } catch { this.remaining = null; }
  }

  fmt(x) {
    return new Intl.NumberFormat(this.getLang() === "es" ? "es-ES" : "en-GB", { maximumFractionDigits: 2 }).format(x);
  }

  renderCost(after) {
    const u = this.ui();
    const el = document.querySelector("#cost");
    let text = u.costBefore(this.fmt(this.estimate()));
    if (this.remaining !== null) text += u.costRemaining(this.fmt(Math.floor(this.remaining)));
    if (after !== undefined) text = (after > 0 ? u.costAfter(this.fmt(Math.round(after * 100) / 100)) : u.costFree) + " " + text;
    el.textContent = text;
  }

  async complete(prompt, maxTokens) {
    const reply = await this.anna.llm.complete({
      messages: [{ role: "user", content: prompt }],
      maxTokens,
      temperature: 0.2,
      modelPreferences: MODEL_PREFS,
    });
    this.spent += Number(reply?._meta?.quotaConsumed) || 0;
    return (reply?.content?.text || "").trim();
  }

  historyBlock() {
    const turns = this.history.slice(-MAX_HISTORY_TURNS);
    return turns.length ? "\nConversation so far:\n" + turns.map((t) => `User: ${t.question}\nAssistant: ${t.answer}`).join("\n") + "\n" : "";
  }

  addMessage(cls, html) {
    document.querySelector("#empty")?.remove();
    document.querySelector("#reset").hidden = false;
    const el = document.createElement("div");
    el.className = `msg ${cls}`;
    el.innerHTML = html;
    document.querySelector("#thread").appendChild(el);
    return el;
  }

  // Both the user's words and the legal rewrite are searched; results are interleaved.
  retrieve(question, query) {
    const lists = [this.search.top(query, PASSAGES)];
    if (query !== question && !this.history.length) lists.push(this.search.top(question, PASSAGES));
    const out = [];
    for (let i = 0; out.length < PASSAGES && i < PASSAGES; i++) {
      for (const list of lists) {
        const p = list[i];
        if (p && !out.some((o) => o.id === p.id) && out.length < PASSAGES) out.push(p);
      }
    }
    return out.map((p, i) => ({ ...p, number: i + 1 }));
  }

  renderSources(passages, cited, t) {
    const ordered = [...passages].sort((a, b) => (cited.includes(b.number) - cited.includes(a.number)) || a.number - b.number);
    return `<div class="sources"><div class="status">${t.sources}</div>${ordered.map((p) => `
      <article class="src${cited.includes(p.number) ? " cited" : ""}" data-n="${p.number}">
        <div class="src-head"><span class="src-num">[${p.number}]</span><span class="src-label">${esc(p.label)}. ${esc(p.title)}</span>
          <span class="src-page">· ${t.page} ${p.page}</span>${cited.includes(p.number) ? `<span class="stamp">${t.cited}</span>` : ""}</div>
        <p class="src-text">${esc(p.text)}</p>
        <div class="src-actions"><button type="button" class="link" data-open="${p.itemId}" data-anchor="${esc(p.id)}">${t.read}</button></div>
      </article>`).join("")}</div>`;
  }

  wire(el) {
    el.querySelectorAll(".cite").forEach((b) => b.addEventListener("click", () => {
      const card = el.querySelector(`.src[data-n="${b.dataset.n}"]`);
      card?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      card?.classList.add("flash");
      setTimeout(() => card?.classList.remove("flash"), 900);
    }));
    el.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => this.openItem(b.dataset.open, b.dataset.anchor)));
  }

  async confirmCost(estimate) {
    if (estimate <= CONFIRM_ABOVE) return true;
    const dialog = document.querySelector("#confirm");
    document.querySelector("#confirm-text").textContent = this.ui().confirmCost(this.fmt(estimate));
    dialog.showModal();
    return new Promise((resolve) => dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), { once: true }));
  }

  async ask(question) {
    if (this.busy || !question.trim()) return;
    const lang = SMALL_TALK.test(question) ? this.getLang() : detectLanguage(question, this.getLang());
    const t = TEXT[lang];
    const u = this.ui();
    const userEl = this.addMessage("user", esc(question));
    userEl.scrollIntoView({ block: "start" });

    if (SMALL_TALK.test(question)) { // answered locally, no AI
      this.addMessage("bot", `<div class="answer muted"><p>${t.smallTalk}</p></div>`);
      this.renderCost(0);
      return;
    }
    if (Date.now() < this.pausedUntil) { this.addMessage("bot", `<div class="answer muted"><p>${u.paused}</p></div>`); return; }
    if (this.remaining !== null && this.remaining < this.estimate()) {
      this.addMessage("bot", `<div class="answer muted"><p>${u.lowBalance}</p></div>`);
      return;
    }
    if (!(await this.confirmCost(this.estimate()))) return;

    this.busy = true;
    this.spent = 0;
    document.querySelector("#send").disabled = true;
    const bot = this.addMessage("bot", `<div class="status"><span class="dots">${t.searching}</span></div>`);
    let passages = [];
    let usedAI = false;
    try {
      let query = question;
      try {
        usedAI = true;
        const q = (await this.complete(REWRITE.replace("{history}", this.historyBlock()).replace("{question}", question), REWRITE_TOKENS)).split("\n")[0].replace(/^["']|["']$/g, "").trim();
        if (/^none\.?$/i.test(q)) {
          bot.innerHTML = `<div class="answer muted"><p>${t.offTopic}</p></div>`;
          this.history.push({ question, answer: t.offTopic });
          return;
        }
        if (q) query = q;
      } catch (e) {
        if (/quota/i.test(String(e?.code || e?.message))) throw e;
        // The rewrite is a nice-to-have: local search with the user's words still works.
      }

      passages = this.retrieve(question, query);
      if (!passages.length) { // nothing related in the law: no second call
        bot.innerHTML = `<div class="answer muted"><p>${t.notFound}</p></div>`;
        this.history.push({ question, answer: t.notFound });
        return;
      }

      bot.innerHTML = `<div class="status"><span class="dots">${t.writing}</span></div>`;
      const context = passages.map((p) => `[${p.number}] (${p.label}. ${p.title} · p. ${p.page})\n${p.text.slice(0, PASSAGE_CHARS)}`).join("\n\n");
      const prompt = PROMPT.replaceAll("{language}", lang === "es" ? "Spanish" : "English")
        .replace("{history}", this.historyBlock())
        .replace("{context}", context)
        .replace("{question}", query !== question ? `${question}\n(Search query in Spanish: ${query})` : question);
      const text = await this.complete(prompt, ANSWER_TOKENS);
      const cited = [...new Set([...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])))];
      const numbers = new Set(passages.map((p) => p.number));
      const html = esc(text).split(/\n{2,}/).map((para) => `<p>${para.replace(/\n/g, "<br>").replace(/\[(\d+)\]/g, (m, n) =>
        numbers.has(Number(n)) ? `<button type="button" class="cite" data-n="${n}" aria-label="${t.sources} ${n}">${n}</button>` : m)}</p>`).join("");
      bot.innerHTML = `<div class="answer">${html}</div>${this.renderSources(passages, cited, t)}`;
      this.wire(bot);
      this.history.push({ question, answer: text });
      this.failures = 0;
    } catch (e) {
      console.error(e);
      const quota = /quota/i.test(String(e?.code || e?.message));
      if (!quota && ++this.failures >= BREAKER_FAILURES) this.pausedUntil = Date.now() + BREAKER_MS;
      if (quota && !passages.length) passages = this.retrieve(question, question);
      bot.innerHTML = `<div class="answer muted"><p>${quota ? t.quota : t.error}</p></div>${quota && passages.length ? this.renderSources(passages, [], t) : ""}`;
      this.wire(bot);
    } finally {
      if (usedAI) {
        if (this.spent > 0) {
          this.costs = [...this.costs, this.spent].slice(-10);
          this.store.set("energy-per-question", this.costs);
        }
        if (this.remaining !== null) this.remaining = Math.max(0, this.remaining - this.spent);
        this.renderCost(this.spent);
      }
      this.busy = false;
      document.querySelector("#send").disabled = false;
      userEl.scrollIntoView({ block: "start" });
    }
  }

  reset() {
    if (this.busy) return;
    this.history.length = 0;
    document.querySelector("#reset").hidden = true;
    document.querySelector("#thread").innerHTML = `<div id="empty" class="empty"><p class="hint"></p><div class="chips" id="chips"></div></div>`;
  }
}
