// Calculator cards. All math lives in calc.js; this only renders forms and results.
import { severance, holidays, trialPeriod, notice, LEAVES, leaveEnd, fmtISO } from "./calc.js";
import { CALC } from "./i18n.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const today = () => fmtISO(new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())));
const yearStart = () => `${new Date().getFullYear()}-01-01`;
const yearEnd = () => `${new Date().getFullYear()}-12-31`;

function money(x, lang) {
  return new Intl.NumberFormat(lang === "es" ? "es-ES" : "en-GB", { style: "currency", currency: "EUR" }).format(x);
}
function num(x, lang) {
  return new Intl.NumberFormat(lang === "es" ? "es-ES" : "en-GB", { maximumFractionDigits: 2 }).format(x);
}
function date(iso, lang) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(lang === "es" ? "es-ES" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function renderCalculators(root, { lang, labelOf, openItem, state }) {
  const t = CALC[lang];
  const links = (ids) => ids.map((id) => `<button type="button" class="link art-link" data-open="${id}">${esc(t.readArticle(labelOf(id)))}</button>`).join(" · ");
  const s = state; // remembered inputs, so switching language keeps what the user typed

  root.innerHTML = `
  <details class="calc" data-calc="severance" ${s.open === "severance" ? "open" : ""}>
    <summary><strong>${t.severance}</strong><span>${t.severanceDesc}</span></summary>
    <form class="calc-form">
      <label class="wide">${t.type}
        <select name="type">${Object.entries(t.types).map(([k, v]) => `<option value="${k}" ${s.type === k ? "selected" : ""}>${v}</option>`).join("")}</select>
      </label>
      <label>${t.start}<input type="date" name="start" required value="${esc(s.start || "")}"></label>
      <label>${t.end}<input type="date" name="end" required value="${esc(s.end || today())}"></label>
      <label class="wide">${t.salary}<input type="number" name="salary" min="1" step="any" inputmode="decimal" required value="${esc(s.salary || "")}"></label>
      <button class="send" type="submit">${t.calc}</button>
    </form>
    <div class="calc-out" aria-live="polite"></div>
  </details>

  <details class="calc" data-calc="holidays" ${s.open === "holidays" ? "open" : ""}>
    <summary><strong>${t.holidays}</strong><span>${t.holidaysDesc}</span></summary>
    <form class="calc-form">
      <label>${t.start}<input type="date" name="start" required value="${esc(s.hStart || yearStart())}"></label>
      <label>${t.end}<input type="date" name="end" required value="${esc(s.hEnd || yearEnd())}"></label>
      <label class="wide">${t.perYear}<input type="number" name="perYear" min="30" step="1" value="${esc(s.perYear || 30)}"></label>
      <button class="send" type="submit">${t.calc}</button>
    </form>
    <div class="calc-out" aria-live="polite"></div>
  </details>

  <details class="calc" data-calc="trial" ${s.open === "trial" ? "open" : ""}>
    <summary><strong>${t.trial}</strong><span>${t.trialDesc}</span></summary>
    <form class="calc-form">
      <label class="check wide"><input type="checkbox" name="qualified"> ${t.qualified}</label>
      <label class="check wide"><input type="checkbox" name="small"> ${t.small}</label>
      <label class="check wide"><input type="checkbox" name="shortTemp"> ${t.shortTemp}</label>
      <label>${t.start}<input type="date" name="start" value="${esc(s.tStart || "")}"></label>
      <button class="send" type="submit">${t.calc}</button>
    </form>
    <div class="calc-out" aria-live="polite"></div>
  </details>

  <details class="calc" data-calc="notice" ${s.open === "notice" ? "open" : ""}>
    <summary><strong>${t.notice}</strong><span>${t.noticeDesc}</span></summary>
    <form class="calc-form">
      <label class="wide">${t.type}
        <select name="type">${Object.entries(t.noticeTypes).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
      </label>
      <label>${t.noticeDate}<input type="date" name="date" value="${esc(s.nDate || today())}"></label>
      <button class="send" type="submit">${t.calc}</button>
    </form>
    <div class="calc-out" aria-live="polite"></div>
  </details>

  <details class="calc" data-calc="leaves" ${s.open === "leaves" ? "open" : ""}>
    <summary><strong>${t.leaves}</strong><span>${t.leavesDesc}</span></summary>
    <form class="calc-form">
      <label class="wide">${t.type}
        <select name="id">${LEAVES.map((l) => `<option value="${l.id}">${t.leaveNames[l.id]}</option>`).join("")}</select>
      </label>
      <label>${t.leaveStart}<input type="date" name="start" value="${esc(s.lStart || today())}"></label>
      <button class="send" type="submit">${t.calc}</button>
    </form>
    <div class="calc-out" aria-live="polite"></div>
  </details>`;

  const out = (card, html) => {
    const el = card.querySelector(".calc-out");
    el.innerHTML = html;
    el.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => openItem(b.dataset.open)));
  };
  const fail = (card, code) => out(card, `<p class="calc-error">${t.errors[code] || t.errors.dates}</p>`);

  const handlers = {
    severance(card, f) {
      Object.assign(s, { type: f.type.value, start: f.start.value, end: f.end.value, salary: f.salary.value });
      const r = severance({ type: f.type.value, start: f.start.value, end: f.end.value, annualSalary: f.salary.value });
      if (r.error) return fail(card, r.error);
      const rows = r.parts.length > 1
        ? `<ul class="breakdown">${r.parts.map((p) => `<li>${esc(lang === "es" ? p.label : p.label.replace(/(\d+) días por año antes del 12\/02\/2012/, "$1 days per year before 12 Feb 2012").replace(/(\d+) días por año desde el 12\/02\/2012/, "$1 days per year from 12 Feb 2012"))}: ${p.months} m → ${num(p.days, lang)} d · ${money(p.amount, lang)}</li>`).join("")}</ul>` : "";
      out(card, `<p class="big">${money(r.amount, lang)}</p>
        <p>${t.daysOf(num(r.days, lang))}${r.capped ? ` · ${t.capped(r.capNote)}` : ""}</p>
        ${rows}<p class="muted">${t.seniority(r.months)} ${t.daily(num(r.dailySalary, lang))}</p>
        <p>${links(r.articles)}</p>`);
    },
    holidays(card, f) {
      Object.assign(s, { hStart: f.start.value, hEnd: f.end.value, perYear: f.perYear.value });
      const r = holidays({ start: f.start.value, end: f.end.value, daysPerYear: f.perYear.value || 30 });
      if (r.error) return fail(card, r.error);
      out(card, `<p class="big">${num(r.days, lang)}</p><p>${t.holidaysResult(num(r.days, lang), r.worked, r.yearDays, r.roundedUp)}</p><p>${links(r.articles)}</p>`);
    },
    trial(card, f) {
      s.tStart = f.start.value;
      const r = trialPeriod({ start: f.start.value, qualified: f.qualified.checked, smallCompany: f.small.checked, shortTemporary: f.shortTemp.checked });
      out(card, `<p class="big">${r.months} ${lang === "es" ? (r.months === 1 ? "mes" : "meses") : r.months === 1 ? "month" : "months"}</p><p>${t.trialResult(r.months, r.lastDay && date(r.lastDay, lang))}</p><p>${links(r.articles)}</p>`);
    },
    notice(card, f) {
      s.nDate = f.date.value;
      const r = notice({ type: f.type.value, date: f.date.value });
      if (r.error) return fail(card, r.error);
      out(card, r.days === null
        ? `<p>${t.noticeNone}</p><p>${links(r.articles)}</p>`
        : `<p class="big">${r.days} ${lang === "es" ? "días" : "days"}</p><p>${t.noticeResult(r.days, date(r.lastDay, lang))}</p><p>${links(r.articles)}</p>`);
    },
    leaves(card, f) {
      s.lStart = f.start.value;
      const leave = LEAVES.find((l) => l.id === f.id.value);
      const end = leaveEnd({ id: leave.id, start: f.start.value });
      out(card, `<p class="big">${esc(t.leaveAmounts[leave.id])}</p>
        ${end ? `<p>${t.leaveEnd(date(end, lang))}</p>` : ""}
        <p>${links([leave.ref])} <span class="muted">(${lang === "es" ? "apartado" : "section"} ${esc(leave.apartado)})</span></p>`);
    },
  };

  root.querySelectorAll(".calc").forEach((card) => {
    card.addEventListener("toggle", () => { if (card.open) s.open = card.dataset.calc; });
    const form = card.querySelector("form");
    form.addEventListener("submit", (e) => { e.preventDefault(); handlers[card.dataset.calc](card, form); });
  });
}
