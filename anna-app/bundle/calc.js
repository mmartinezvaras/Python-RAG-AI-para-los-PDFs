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
