// Labour calculators based on the Workers' Statute. Pure functions (no AI, 0 Energy),
// tested in tests/calc.test.mjs. Dates are "YYYY-MM-DD" strings, handled in UTC.

const DAY = 86400000;
export const REFORM_2012 = "2012-02-12"; // Disposición transitoria undécima

export function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 ? d : null;
}
export const fmtISO = (d) => d.toISOString().slice(0, 10);
export const addDays = (d, n) => new Date(d.getTime() + n * DAY);

export function addMonths(d, n) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last)));
}

// Days between two dates, both included.
export const daysInclusive = (a, b) => Math.round((b - a) / DAY) + 1;

// Months of service from `start` to `end` (both included). The Statute prorates "por meses los
// periodos de tiempo inferiores a un año"; as courts do, an incomplete month counts as a whole one.
// The date `n` months after `d`; when that day doesn't exist (31 Jan + 1 month), the month runs
// to the end of the shorter month, so the next period starts on the 1st of the following one.
function anniversary(d, n) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return day > last ? new Date(Date.UTC(y, m + 1, 1)) : new Date(Date.UTC(y, m, day));
}

export function serviceMonths(start, end) {
  if (end < start) return 0;
  let months = 0;
  let cursor = start;
  while (true) {
    const next = anniversary(start, months + 1);
    if (addDays(next, -1) > end) break;
    months++;
    cursor = next;
  }
  return cursor <= end ? months + 1 : months;
}

const round2 = (x) => Math.round(x * 100) / 100;

/**
 * Severance pay.
 * type: "improcedente" (art. 56.1 and DT 11ª), "objetivo" (art. 53.1.b), "temporal" (art. 49.1.c)
 * annualSalary: gross yearly pay including extra payments.
 */
export function severance({ type, start, end, annualSalary }) {
  const s = parseDate(start), e = parseDate(end);
  if (!s || !e) return { error: "dates" };
  if (e < s) return { error: "order" };
  const salary = Number(annualSalary);
  if (!(salary > 0)) return { error: "salary" };
  const daily = salary / 365;
  const monthly = salary / 12;
  const rules = {
    improcedente: { days: 33, capMonths: 24, articles: ["art-56", "d-transitoria-undécima"] },
    objetivo: { days: 20, capMonths: 12, articles: ["art-53"] },
    temporal: { days: 12, capMonths: null, articles: ["art-49"] },
  };
  const r = rules[type];
  if (!r) return { error: "type" };

  const reform = parseDate(REFORM_2012);
  const parts = [];
  let capDays = r.capMonths ? (r.capMonths * monthly) / daily : null;
  let capNote = r.capMonths ? `${r.capMonths} mensualidades` : null;

  if (type === "improcedente" && s < reform) {
    const preEnd = e < reform ? e : addDays(reform, -1);
    const preMonths = serviceMonths(s, preEnd);
    const preDays = (45 * preMonths) / 12;
    parts.push({ label: "45 días por año antes del 12/02/2012", months: preMonths, days: preDays });
    if (e >= reform) {
      const postMonths = serviceMonths(reform, e);
      parts.push({ label: "33 días por año desde el 12/02/2012", months: postMonths, days: (33 * postMonths) / 12 });
    }
    if (preDays > 720) {
      capDays = Math.min(preDays, (42 * monthly) / daily);
      capNote = preDays >= (42 * monthly) / daily ? "42 mensualidades" : "lo generado antes del 12/02/2012";
    } else {
      capDays = 720;
      capNote = "720 días de salario";
    }
  } else {
    const months = serviceMonths(s, e);
    parts.push({ label: `${r.days} días por año de servicio`, months, days: (r.days * months) / 12 });
  }

  const rawDays = parts.reduce((x, p) => x + p.days, 0);
  const capped = capDays !== null && rawDays > capDays;
  const days = capped ? capDays : rawDays;
  return {
    type,
    dailySalary: round2(daily),
    months: parts.reduce((x, p) => x + p.months, 0),
    parts: parts.map((p) => ({ ...p, days: round2(p.days), amount: round2(p.days * daily) })),
    days: round2(days),
    amount: round2(days * daily),
    capped,
    capNote,
    articles: r.articles,
  };
}

/** Paid holidays accrued between two dates (art. 38: at least 30 calendar days a year). */
export function holidays({ start, end, daysPerYear = 30 }) {
  const s = parseDate(start), e = parseDate(end);
  if (!s || !e) return { error: "dates" };
  if (e < s) return { error: "order" };
  if (s.getUTCFullYear() !== e.getUTCFullYear()) return { error: "year" };
  const perYear = Number(daysPerYear);
  if (!(perYear >= 30)) return { error: "minimum" };
  const y = s.getUTCFullYear();
  const yearDays = daysInclusive(new Date(Date.UTC(y, 0, 1)), new Date(Date.UTC(y, 11, 31)));
  const worked = daysInclusive(s, e);
  const days = (perYear * worked) / yearDays;
  return { worked, yearDays, days: round2(days), roundedUp: Math.ceil(days), articles: ["art-38"] };
}

/** Maximum trial period without a collective-agreement rule (art. 14.1). */
export function trialPeriod({ start, qualified, smallCompany, shortTemporary }) {
  let months, reason;
  if (shortTemporary) { months = 1; reason = "temporal"; }
  else if (qualified) { months = 6; reason = "tecnico"; }
  else if (smallCompany) { months = 3; reason = "pequena"; }
  else { months = 2; reason = "general"; }
  const s = parseDate(start);
  return {
    months,
    reason,
    lastDay: s ? fmtISO(addDays(addMonths(s, months), -1)) : null,
    articles: ["art-14"],
  };
}

/** Notice periods set by the Statute itself. */
export const NOTICES = {
  objetivo: { days: 15, articles: ["art-53"] }, // 53.1.c: from the written notice to the end of the contract
  temporal: { days: 15, articles: ["art-49"] }, // 49.1.c: fixed-term contracts longer than one year
  dimision: { days: null, articles: ["art-49"] }, // 49.1.d: what the collective agreement or local custom says
};

export function notice({ type, date }) {
  const n = NOTICES[type];
  if (!n) return { error: "type" };
  const d = parseDate(date);
  if (n.days === null) return { days: null, articles: n.articles };
  if (!d) return { error: "dates" };
  // "Quince días" counted from the day after notice is given, calendar days.
  return { days: n.days, lastDay: fmtISO(addDays(d, n.days)), articles: n.articles };
}

/** Paid leave (art. 37 and 48.4). `natural` = calendar days, so an end date can be computed. */
export const LEAVES = [
  { id: "matrimonio", amount: 15, unit: "dias-naturales", natural: true, ref: "art-37", apartado: "3.a" },
  { id: "enfermedad", amount: 5, unit: "dias", ref: "art-37", apartado: "3.b" },
  { id: "fallecimiento", amount: 2, unit: "dias", extra: 2, ref: "art-37", apartado: "3.b bis" },
  { id: "traslado", amount: 1, unit: "dias", ref: "art-37", apartado: "3.c" },
  { id: "deber", amount: null, unit: "indispensable", ref: "art-37", apartado: "3.d" },
  { id: "fuerza-mayor", amount: 4, unit: "dias-ano", ref: "art-37", apartado: "9" },
  { id: "lactancia", amount: 1, unit: "hora-dia", ref: "art-37", apartado: "4" },
  { id: "nacimiento", amount: 19, unit: "semanas", natural: true, ref: "art-48", apartado: "4" },
  { id: "nacimiento-monoparental", amount: 32, unit: "semanas", natural: true, ref: "art-48", apartado: "4" },
];

export function leaveEnd({ id, start }) {
  const l = LEAVES.find((x) => x.id === id);
  const s = parseDate(start);
  if (!l || !l.natural || !s) return null;
  const days = l.unit === "semanas" ? l.amount * 7 : l.amount;
  return fmtISO(addDays(s, days - 1));
}

// --- v0.3 tools ------------------------------------------------------------------------------

const daysInYear = (y) => daysInclusive(new Date(Date.UTC(y, 0, 1)), new Date(Date.UTC(y, 11, 31)));

/**
 * Final settlement (finiquito), gross amounts. Assumptions shown to the user:
 * - the last month is unpaid: (monthly / 30) × days worked that month (max 30);
 * - two extra payments accrue over a year: Christmas from 1 Jan, the other from 1 Jul;
 * - pending holidays are paid at annual salary / 365 per day.
 */
export function finiquito({ monthlySalary, extraPays = 2, extraPayAmount, start, end, daysPerYear = 30, daysTaken = 0 }) {
  const e = parseDate(end);
  if (!e) return { error: "dates" };
  const s = start ? parseDate(start) : null;
  if (start && !s) return { error: "dates" };
  if (s && e < s) return { error: "order" };
  const monthly = Number(monthlySalary);
  if (!(monthly > 0)) return { error: "salary" };
  const pays = Number(extraPays) === 0 ? 0 : 2;
  const payAmount = extraPayAmount === "" || extraPayAmount == null ? monthly : Number(extraPayAmount);
  if (pays && !(payAmount >= 0)) return { error: "salary" };
  const perYear = Number(daysPerYear);
  if (!(perYear >= 30)) return { error: "minimum" };
  const taken = Number(daysTaken) || 0;
  if (taken < 0) return { error: "dates" };

  const y = e.getUTCFullYear();
  const yd = daysInYear(y);
  const annual = monthly * 12 + pays * payAmount;
  const parts = [];

  // 1. Salary of the last month.
  const monthStart = new Date(Date.UTC(y, e.getUTCMonth(), 1));
  const from = s && s > monthStart ? s : monthStart;
  const workedMonthDays = Math.min(30, daysInclusive(from, e));
  parts.push({ key: "salary", days: workedMonthDays, amount: round2((monthly / 30) * workedMonthDays) });

  // 2. Pending holidays of the current year.
  const yearStartDate = new Date(Date.UTC(y, 0, 1));
  const hFrom = s && s > yearStartDate ? s : yearStartDate;
  const accrued = (perYear * daysInclusive(hFrom, e)) / yd;
  const pending = Math.max(0, accrued - taken);
  parts.push({ key: "holidays", days: round2(pending), accrued: round2(accrued), amount: round2(pending * (annual / 365)) });

  // 3. Accrued extra payments.
  if (pays) {
    const xmasFrom = hFrom;
    const july = new Date(Date.UTC(e.getUTCMonth() >= 6 ? y : y - 1, 6, 1));
    const summerFrom = s && s > july ? s : july;
    const xmasDays = daysInclusive(xmasFrom, e);
    const summerDays = daysInclusive(summerFrom, e);
    parts.push({ key: "xmas", days: xmasDays, amount: round2((payAmount * xmasDays) / yd) });
    parts.push({ key: "summer", days: summerDays, amount: round2((payAmount * summerDays) / 365) });
  }
  return { parts, total: round2(parts.reduce((a, p) => a + p.amount, 0)), dailySalary: round2(annual / 365), articles: ["art-49", "art-38", "art-31"] };
}

// Working days (Monday to Friday) after `from`: the earliest possible deadline. Holidays and,
// for some actions, August are not working days either, so the real deadline can only be later.
export function addWorkingDays(from, n) {
  let d = from, count = 0;
  while (count < n) {
    d = addDays(d, 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) count++;
  }
  return d;
}

/**
 * Deadlines of art. 59 and 60.
 * type: "despido" | "temporal" | "traslado" | "modificacion" (20 working days, 59.3/59.4),
 *       "cantidades" (1 year, 59.1/59.2), "falta-leve" | "falta-grave" | "falta-muy-grave" (60.2)
 */
export function deadline({ type, date, committed }) {
  const d = parseDate(date);
  if (!d) return { error: "dates" };
  if (["despido", "temporal", "traslado", "modificacion"].includes(type)) {
    return { kind: "caducidad", days: 20, lastDay: fmtISO(addWorkingDays(d, 20)), articles: ["art-59"] };
  }
  if (type === "cantidades") {
    return { kind: "prescripcion", lastDay: fmtISO(addMonths(d, 12)), articles: ["art-59"] };
  }
  const faltas = { "falta-leve": 10, "falta-grave": 20, "falta-muy-grave": 60 };
  if (faltas[type]) {
    const c = committed ? parseDate(committed) : null;
    if (committed && !c) return { error: "dates" };
    if (c && d < c) return { error: "order" };
    const byKnowledge = addDays(d, faltas[type]);
    const byCommission = c ? addMonths(c, 6) : null;
    const last = byCommission && byCommission < byKnowledge ? byCommission : byKnowledge;
    return { kind: "faltas", days: faltas[type], lastDay: fmtISO(last), cappedBySixMonths: !!(byCommission && byCommission < byKnowledge), articles: ["art-60"] };
  }
  return { error: "type" };
}

/** Checks a working pattern against the Statute's minimums (art. 34, 35, 36, 37.1, 6). */
export function checkWorkingTime({ weeklyHours, dailyHours, restBetween, weeklyRest, overtimeYear, continuousHours = 0, breakMinutes = 0, minor = false, night = false }) {
  const n = (x) => (x === "" || x == null ? null : Number(x));
  const checks = [];
  const add = (id, ok, ref, limit) => { if (ok !== null) checks.push({ id, ok, ref, limit }); };
  const w = n(weeklyHours), dd = n(dailyHours), r = n(restBetween), wr = n(weeklyRest), ot = n(overtimeYear);
  const ch = n(continuousHours) || 0, br = n(breakMinutes) || 0;
  add("weekly", w === null ? null : w <= 40, "art-34", 40);
  const dailyMax = minor ? 8 : night ? 8 : 9;
  add(minor ? "dailyMinor" : night ? "dailyNight" : "daily", dd === null ? null : dd <= dailyMax, minor ? "art-34" : night ? "art-36" : "art-34", dailyMax);
  add("rest", r === null ? null : r >= 12, "art-34", 12);
  const wrMin = minor ? 2 : 1.5;
  add(minor ? "weeklyRestMinor" : "weeklyRest", wr === null ? null : wr >= wrMin, "art-37", wrMin);
  if (minor || night) add(minor ? "overtimeMinor" : "overtimeNight", ot === null ? null : ot === 0, minor ? "art-6" : "art-36", 0);
  else add("overtime", ot === null ? null : ot <= 80, "art-35", 80);
  const breakFrom = minor ? 4.5 : 6, breakMin = minor ? 30 : 15;
  if (ch > breakFrom) add(minor ? "breakMinor" : "break", br >= breakMin, "art-34", breakMin);
  if (!checks.length) return { error: "empty" };
  return { checks, ok: checks.every((c) => c.ok) };
}

/** Reduced hours for care (art. 37.6): between 1/8 and 1/2 of the working day, salary in proportion. */
export function reducedHours({ weeklyHours, monthlySalary, percent }) {
  const w = Number(weeklyHours), m = Number(monthlySalary), p = Number(percent);
  if (!(w > 0) || !(m > 0)) return { error: "salary" };
  if (!(p >= 12.5 && p <= 50)) return { error: "range" };
  return {
    hours: round2(w * (1 - p / 100)),
    hoursOff: round2(w * (p / 100)),
    salary: round2(m * (1 - p / 100)),
    articles: ["art-37"],
  };
}

/** Leaves of absence (art. 46). months: requested length. */
export function leaveOfAbsence({ type, start, months, seniorityYears, birth }) {
  const s = parseDate(start);
  if (!s) return { error: "dates" };
  const m = Number(months);
  if (!(m > 0)) return { error: "months" };
  const end = fmtISO(addDays(addMonths(s, m), -1));
  const reserveUntil = fmtISO(addDays(addMonths(s, Math.min(m, 12)), -1));
  if (type === "voluntaria") {
    const issues = [];
    if (Number(seniorityYears) < 1) issues.push("seniority");
    if (m < 4 || m > 60) issues.push("length");
    return { type, end, ok: !issues.length, issues, reserve: "preferente", articles: ["art-46"] };
  }
  if (type === "hijo") {
    const b = birth ? parseDate(birth) : null;
    if (birth && !b) return { error: "dates" };
    const limit = b ? addDays(addMonths(b, 36), -1) : null;
    const endDate = parseDate(end);
    const issues = limit && endDate > limit ? ["length"] : [];
    return { type, end, limit: limit ? fmtISO(limit) : null, ok: !issues.length, issues, reserve: "puesto", reserveUntil, articles: ["art-46"] };
  }
  if (type === "familiar") {
    const issues = m > 24 ? ["length"] : [];
    return { type, end, ok: !issues.length, issues, reserve: "puesto", reserveUntil, articles: ["art-46"] };
  }
  if (type === "forzosa") {
    return { type, end, ok: true, issues: [], reserve: "forzosa", articles: ["art-46"] };
  }
  return { error: "type" };
}
