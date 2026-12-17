// "Herramientas": ten calculators and checkers, all local (0 Energy). Math lives in calc.js.
import { severance, holidays, trialPeriod, notice, LEAVES, leaveEnd, fmtISO, finiquito, deadline, checkWorkingTime, reducedHours, leaveOfAbsence } from "./calc.js";
import { CALC } from "./i18n.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const today = () => fmtISO(new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())));
const yearStart = () => `${new Date().getFullYear()}-01-01`;
const yearEnd = () => `${new Date().getFullYear()}-12-31`;
const loc = (lang) => (lang === "es" ? "es-ES" : "en-GB");
const money = (x, lang) => new Intl.NumberFormat(loc(lang), { style: "currency", currency: "EUR" }).format(x);
const num = (x, lang) => new Intl.NumberFormat(loc(lang), { maximumFractionDigits: 2 }).format(x);
function date(iso, lang) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(loc(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

// Copies text even inside a sandboxed frame, where navigator.clipboard may be blocked.
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  ta.remove();
  return ok;
}

export const TOOL_IDS = ["severance", "finiquito", "holidays", "jornada", "reduccion", "plazos", "notice", "trial", "leaves", "excedencia"];
const GROUPS = { dinero: ["severance", "finiquito"], tiempo: ["holidays", "jornada", "reduccion"], plazos: ["plazos", "notice", "trial"], permisos: ["leaves", "excedencia"] };

export function renderTools(root, { lang, labelOf, openItem, state }) {
  const t = CALC[lang];
  const s = state;
  const v = (k, d = "") => esc(s[k] ?? d);
  const links = (ids) => ids.map((id) => `<button type="button" class="link art-link" data-open="${id}">${esc(t.readArticle(labelOf(id)))}</button>`).join(" · ");
  const opts = (obj, sel) => Object.entries(obj).map(([k, val]) => `<option value="${k}" ${sel === k ? "selected" : ""}>${esc(val)}</option>`).join("");
  const unit = (n, es1, esN, en1, enN) => (lang === "es" ? (n === 1 ? es1 : esN) : n === 1 ? en1 : enN);

  const forms = {
    severance: `
      <label class="wide">${t.type}<select name="type">${opts(t.types, s.type)}</select></label>
      <label>${t.start}<input type="date" name="start" required value="${v("start")}"></label>
      <label>${t.end}<input type="date" name="end" required value="${v("end", today())}"></label>
      <label class="wide">${t.salary}<input type="number" name="salary" min="1" step="any" inputmode="decimal" required value="${v("salary")}"></label>`,
    finiquito: `
      <label class="wide">${t.monthly}<input type="number" name="monthly" min="1" step="any" inputmode="decimal" required value="${v("fMonthly")}"></label>
      <label>${t.extraPays}<select name="extraPays">${opts(t.extraPaysOpts, s.fPays ?? "2")}</select></label>
      <label>${t.extraPayAmount}<input type="number" name="payAmount" min="0" step="any" inputmode="decimal" value="${v("fPayAmount")}"></label>
      <label>${t.startOptional}<input type="date" name="start" value="${v("fStart")}"></label>
      <label>${t.endDate}<input type="date" name="end" required value="${v("fEnd", today())}"></label>
      <label>${t.perYear}<input type="number" name="perYear" min="30" step="1" value="${v("fPerYear", 30)}"></label>
      <label>${t.daysTaken}<input type="number" name="taken" min="0" step="any" value="${v("fTaken", 0)}"></label>`,
    holidays: `
      <label>${t.start}<input type="date" name="start" required value="${v("hStart", yearStart())}"></label>
      <label>${t.end}<input type="date" name="end" required value="${v("hEnd", yearEnd())}"></label>
      <label class="wide">${t.perYear}<input type="number" name="perYear" min="30" step="1" value="${v("perYear", 30)}"></label>`,
    jornada: `
      <label>${t.weeklyHours}<input type="number" name="weeklyHours" min="0" step="any" value="${v("jWeekly")}"></label>
      <label>${t.dailyHours}<input type="number" name="dailyHours" min="0" step="any" value="${v("jDaily")}"></label>
      <label>${t.restBetween}<input type="number" name="restBetween" min="0" step="any" value="${v("jRest")}"></label>
      <label>${t.weeklyRest}<input type="number" name="weeklyRest" min="0" step="0.5" value="${v("jWeeklyRest")}"></label>
      <label>${t.overtimeYear}<input type="number" name="overtimeYear" min="0" step="any" value="${v("jOvertime")}"></label>
      <label>${t.continuousHours}<input type="number" name="continuousHours" min="0" step="any" value="${v("jCont")}"></label>
      <label>${t.breakMinutes}<input type="number" name="breakMinutes" min="0" step="1" value="${v("jBreak")}"></label>
      <label class="check wide"><input type="checkbox" name="minor" ${s.jMinor ? "checked" : ""}> ${t.minor}</label>
      <label class="check wide"><input type="checkbox" name="night" ${s.jNight ? "checked" : ""}> ${t.night}</label>`,
    reduccion: `
      <label>${t.weeklyHours}<input type="number" name="weeklyHours" min="1" step="any" value="${v("rWeekly", 40)}"></label>
      <label>${t.monthly}<input type="number" name="monthly" min="1" step="any" inputmode="decimal" value="${v("rMonthly")}"></label>
      <label class="wide">${t.percent}<input type="number" name="percent" min="12.5" max="50" step="0.5" value="${v("rPercent", 25)}"></label>`,
    plazos: `
      <label class="wide">${t.type}<select name="type">${opts(t.plazoTypes, s.pType)}</select></label>
      <label>${t.plazoDate.caducidad}<input type="date" name="date" required value="${v("pDate", today())}"></label>
      <label class="committed">${t.committed}<input type="date" name="committed" value="${v("pCommitted")}"></label>`,
    notice: `
      <label class="wide">${t.type}<select name="type">${opts(t.noticeTypes, s.nType)}</select></label>
      <label>${t.noticeDate}<input type="date" name="date" value="${v("nDate", today())}"></label>`,
    trial: `
      <label class="check wide"><input type="checkbox" name="qualified" ${s.tQualified ? "checked" : ""}> ${t.qualified}</label>
      <label class="check wide"><input type="checkbox" name="small" ${s.tSmall ? "checked" : ""}> ${t.small}</label>
      <label class="check wide"><input type="checkbox" name="shortTemp" ${s.tShort ? "checked" : ""}> ${t.shortTemp}</label>
      <label>${t.start}<input type="date" name="start" value="${v("tStart")}"></label>`,
    leaves: `
      <label class="wide">${t.type}<select name="id">${LEAVES.map((l) => `<option value="${l.id}" ${s.lId === l.id ? "selected" : ""}>${esc(t.leaveNames[l.id])}</option>`).join("")}</select></label>
      <label>${t.leaveStart}<input type="date" name="start" value="${v("lStart", today())}"></label>`,
    excedencia: `
      <label class="wide">${t.type}<select name="type">${opts(t.excTypes, s.eType)}</select></label>
      <label>${t.start}<input type="date" name="start" required value="${v("eStart", today())}"></label>
      <label>${t.months}<input type="number" name="months" min="1" step="1" value="${v("eMonths", 12)}"></label>
      <label class="exc-voluntaria">${t.seniorityYears}<input type="number" name="seniority" min="0" step="any" value="${v("eSeniority")}"></label>
      <label class="exc-hijo">${t.birth}<input type="date" name="birth" value="${v("eBirth")}"></label>`,
  };

  root.innerHTML = Object.entries(GROUPS).map(([g, ids]) => `
    <h2 class="group">${t.groups[g]}</h2>
    ${ids.map((id) => `
      <details class="calc" id="tool-${id}" data-calc="${id}" ${s.open === id ? "open" : ""}>
        <summary><strong>${esc(t[id === "trial" ? "trial" : id])}</strong><span>${esc(t[(id === "trial" ? "trial" : id) + "Desc"])}</span></summary>
        <form class="calc-form">${forms[id]}<button class="send" type="submit">${t.calc}</button></form>
        <div class="calc-out" aria-live="polite"></div>
      </details>`).join("")}`).join("");

  const out = (card, html) => {
    const el = card.querySelector(".calc-out");
    el.innerHTML = `${html}<p class="out-actions"><button type="button" class="clear small copy">${t.copy}</button></p>`;
    el.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => openItem(b.dataset.open)));
    el.querySelector(".copy").addEventListener("click", async (e) => {
      const title = card.querySelector("summary strong").textContent;
      const text = [...el.querySelectorAll("p:not(.out-actions), li")].map((n) => n.innerText.trim()).filter(Boolean).join("\n");
      if (await copyText(`${title}\n${text}`)) { e.target.textContent = t.copied; setTimeout(() => { e.target.textContent = t.copy; }, 1500); }
    });
  };
  const fail = (card, code) => {
    const el = card.querySelector(".calc-out");
    el.innerHTML = `<p class="calc-error">${t.errors[code] || t.errors.dates}</p>`;
  };

  const handlers = {
    severance(card, f) {
      Object.assign(s, { type: f.type.value, start: f.start.value, end: f.end.value, salary: f.salary.value });
      const r = severance({ type: f.type.value, start: f.start.value, end: f.end.value, annualSalary: f.salary.value });
      if (r.error) return fail(card, r.error);
      const label = (p) => (lang === "es" ? p.label : p.label.replace(/(\d+) días por año antes del 12\/02\/2012/, "$1 days per year before 12 Feb 2012").replace(/(\d+) días por año desde el 12\/02\/2012/, "$1 days per year from 12 Feb 2012"));
      const rows = r.parts.length > 1 ? `<ul class="breakdown">${r.parts.map((p) => `<li>${esc(label(p))}: ${p.months} m → ${num(p.days, lang)} d · ${money(p.amount, lang)}</li>`).join("")}</ul>` : "";
      out(card, `<p class="big">${money(r.amount, lang)}</p>
        <p>${t.daysOf(num(r.days, lang))}${r.capped ? ` · ${t.capped(r.capNote)}` : ""}</p>
        ${rows}<p class="muted">${t.seniority(r.months)} ${t.daily(num(r.dailySalary, lang))}</p>
        <p>${links(r.articles)}</p>`);
    },
    finiquito(card, f) {
      Object.assign(s, { fMonthly: f.monthly.value, fPays: f.extraPays.value, fPayAmount: f.payAmount.value, fStart: f.start.value, fEnd: f.end.value, fPerYear: f.perYear.value, fTaken: f.taken.value });
      const r = finiquito({ monthlySalary: f.monthly.value, extraPays: f.extraPays.value, extraPayAmount: f.payAmount.value, start: f.start.value || null, end: f.end.value, daysPerYear: f.perYear.value || 30, daysTaken: f.taken.value });
      if (r.error) return fail(card, r.error);
      out(card, `<p class="big">${money(r.total, lang)}</p>
        <ul class="breakdown">${r.parts.map((p) => `<li>${esc(t.finParts[p.key](num(p.days, lang)))}: ${money(p.amount, lang)}</li>`).join("")}</ul>
        <p class="muted">${t.daily(num(r.dailySalary, lang))} ${t.finNote}</p>
        <p>${links(r.articles)}</p>`);
    },
    holidays(card, f) {
      Object.assign(s, { hStart: f.start.value, hEnd: f.end.value, perYear: f.perYear.value });
      const r = holidays({ start: f.start.value, end: f.end.value, daysPerYear: f.perYear.value || 30 });
      if (r.error) return fail(card, r.error);
      out(card, `<p class="big">${num(r.days, lang)}</p><p>${t.holidaysResult(num(r.days, lang), r.worked, r.yearDays, r.roundedUp)}</p><p>${links(r.articles)}</p>`);
    },
    jornada(card, f) {
      Object.assign(s, { jWeekly: f.weeklyHours.value, jDaily: f.dailyHours.value, jRest: f.restBetween.value, jWeeklyRest: f.weeklyRest.value, jOvertime: f.overtimeYear.value, jCont: f.continuousHours.value, jBreak: f.breakMinutes.value, jMinor: f.minor.checked, jNight: f.night.checked });
      const r = checkWorkingTime({ weeklyHours: f.weeklyHours.value, dailyHours: f.dailyHours.value, restBetween: f.restBetween.value, weeklyRest: f.weeklyRest.value, overtimeYear: f.overtimeYear.value, continuousHours: f.continuousHours.value, breakMinutes: f.breakMinutes.value, minor: f.minor.checked, night: f.night.checked });
      if (r.error) return fail(card, r.error);
      const refs = [...new Set(r.checks.map((c) => c.ref))];
      out(card, `<p class="${r.ok ? "" : "warn"}"><strong>${r.ok ? t.allOk : t.someBad}</strong></p>
        <ul class="checks">${r.checks.map((c) => `<li class="${c.ok ? "ok" : "bad"}"><span aria-hidden="true">${c.ok ? "✓" : "✗"}</span> ${esc(t.checkLabels[c.id])}</li>`).join("")}</ul>
        <p>${links(refs)}</p>`);
    },
    reduccion(card, f) {
      Object.assign(s, { rWeekly: f.weeklyHours.value, rMonthly: f.monthly.value, rPercent: f.percent.value });
      const r = reducedHours({ weeklyHours: f.weeklyHours.value, monthlySalary: f.monthly.value, percent: f.percent.value });
      if (r.error) return fail(card, r.error);
      out(card, `<p class="big">${num(r.hours, lang)} h</p><p>${t.reduccionResult(num(r.hours, lang), num(r.hoursOff, lang), money(r.salary, lang))}</p><p>${links(r.articles)}</p>`);
    },
    plazos(card, f) {
      Object.assign(s, { pType: f.type.value, pDate: f.date.value, pCommitted: f.committed.value });
      const r = deadline({ type: f.type.value, date: f.date.value, committed: f.committed.value || null });
      if (r.error) return fail(card, r.error);
      const body = r.kind === "caducidad" ? `<p>${t.caducidadResult(date(r.lastDay, lang))}</p><p class="muted">${t.caducidadNote}</p>`
        : r.kind === "prescripcion" ? `<p>${t.prescripcionResult(date(r.lastDay, lang))}</p>`
        : `<p>${t.faltasResult(date(r.lastDay, lang), r.days, r.cappedBySixMonths)}</p>`;
      out(card, `<p class="big">${date(r.lastDay, lang)}</p>${body}<p>${links(r.articles)}</p>`);
    },
    notice(card, f) {
      Object.assign(s, { nType: f.type.value, nDate: f.date.value });
      const r = notice({ type: f.type.value, date: f.date.value });
      if (r.error) return fail(card, r.error);
      out(card, r.days === null
        ? `<p>${t.noticeNone}</p><p>${links(r.articles)}</p>`
        : `<p class="big">${r.days} ${unit(r.days, "día", "días", "day", "days")}</p><p>${t.noticeResult(r.days, date(r.lastDay, lang))}</p><p>${links(r.articles)}</p>`);
    },
    trial(card, f) {
      Object.assign(s, { tStart: f.start.value, tQualified: f.qualified.checked, tSmall: f.small.checked, tShort: f.shortTemp.checked });
      const r = trialPeriod({ start: f.start.value, qualified: f.qualified.checked, smallCompany: f.small.checked, shortTemporary: f.shortTemp.checked });
      out(card, `<p class="big">${r.months} ${unit(r.months, "mes", "meses", "month", "months")}</p><p>${t.trialResult(r.months, r.lastDay && date(r.lastDay, lang))}</p><p>${links(r.articles)}</p>`);
    },
    leaves(card, f) {
      Object.assign(s, { lId: f.id.value, lStart: f.start.value });
      const leave = LEAVES.find((l) => l.id === f.id.value);
      const end = leaveEnd({ id: leave.id, start: f.start.value });
      out(card, `<p class="big">${esc(t.leaveAmounts[leave.id])}</p>
        ${end ? `<p>${t.leaveEnd(date(end, lang))}</p>` : ""}
        <p>${links([leave.ref])} <span class="muted">(${lang === "es" ? "apartado" : "section"} ${esc(leave.apartado)})</span></p>`);
    },
    excedencia(card, f) {
      Object.assign(s, { eType: f.type.value, eStart: f.start.value, eMonths: f.months.value, eSeniority: f.seniority.value, eBirth: f.birth.value });
      const r = leaveOfAbsence({ type: f.type.value, start: f.start.value, months: f.months.value, seniorityYears: f.seniority.value, birth: f.birth.value || null });
      if (r.error) return fail(card, r.error);
      const reserve = r.reserve === "puesto" ? t.excReserve.puesto(date(r.reserveUntil, lang)) : t.excReserve[r.reserve];
      out(card, `<p class="${r.ok ? "" : "warn"}"><strong>${r.ok ? t.excEnd(date(r.end, lang)) : r.issues.map((i) => t.excIssues[i]).join(" ")}</strong></p>
        <p>${esc(t.excLimits[r.type])}</p><p>${esc(reserve)}</p><p>${links(r.articles)}</p>`);
    },
  };

  // Show only the fields that apply to the selected option.
  const sync = (card) => {
    const f = card.querySelector("form");
    if (card.dataset.calc === "plazos") {
      const kind = f.type.value.startsWith("falta") ? "faltas" : f.type.value === "cantidades" ? "prescripcion" : "caducidad";
      f.date.closest("label").firstChild.textContent = t.plazoDate[kind];
      f.querySelector(".committed").hidden = kind !== "faltas";
    }
    if (card.dataset.calc === "excedencia") {
      f.querySelector(".exc-voluntaria").hidden = f.type.value !== "voluntaria";
      f.querySelector(".exc-hijo").hidden = f.type.value !== "hijo";
    }
    if (card.dataset.calc === "finiquito") {
      f.payAmount.closest("label").hidden = f.extraPays.value === "0";
    }
  };

  root.querySelectorAll(".calc").forEach((card) => {
    card.addEventListener("toggle", () => { if (card.open) s.open = card.dataset.calc; });
    const form = card.querySelector("form");
    sync(card);
    form.addEventListener("change", () => sync(card));
    form.addEventListener("submit", (e) => { e.preventDefault(); handlers[card.dataset.calc](card, form); });
  });
}

export function openTool(root, id) {
  const card = root.querySelector(`#tool-${id}`);
  if (!card) return;
  card.open = true;
  card.scrollIntoView({ block: "start" });
  card.querySelector("input, select")?.focus({ preventScroll: true });
}
