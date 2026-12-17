// node --test anna-app/tests
import test from "node:test";
import assert from "node:assert/strict";
import { serviceMonths, parseDate, severance, holidays, trialPeriod, notice, leaveEnd } from "../bundle/calc.js";

const d = parseDate;

test("serviceMonths counts incomplete months as whole ones", () => {
  assert.equal(serviceMonths(d("2020-01-01"), d("2020-12-31")), 12);
  assert.equal(serviceMonths(d("2020-01-01"), d("2021-01-01")), 13);
  assert.equal(serviceMonths(d("2020-01-15"), d("2020-03-14")), 2);
  assert.equal(serviceMonths(d("2020-01-15"), d("2020-03-15")), 3);
  assert.equal(serviceMonths(d("2020-01-31"), d("2020-02-29")), 1);
});

test("unfair dismissal after 2012: 33 days per year", () => {
  const r = severance({ type: "improcedente", start: "2020-01-01", end: "2024-12-31", annualSalary: 36500 });
  assert.equal(r.months, 60);
  assert.equal(r.days, 165);
  assert.equal(r.amount, 16500);
  assert.equal(r.capped, false);
});

test("unfair dismissal is capped at 24 monthly payments", () => {
  const r = severance({ type: "improcedente", start: "2013-01-01", end: "2040-12-31", annualSalary: 36500 });
  assert.equal(r.capped, true);
  assert.equal(r.amount, 73000); // 2 × annual salary
});

test("unfair dismissal straddling 2012 uses 45 + 33 days and the 720-day cap", () => {
  const r = severance({ type: "improcedente", start: "2002-02-12", end: "2026-02-11", annualSalary: 36500 });
  assert.equal(r.parts.length, 2);
  assert.equal(r.parts[0].months, 120);
  assert.equal(r.parts[0].days, 450);
  assert.equal(r.parts[1].months, 168);
  assert.equal(r.parts[1].days, 462);
  assert.equal(r.capped, true);
  assert.equal(r.days, 720);
});

test("pre-2012 days above 720 become the cap, at most 42 monthly payments", () => {
  const r = severance({ type: "improcedente", start: "1992-02-12", end: "2026-02-11", annualSalary: 36500 });
  assert.equal(r.parts[0].days, 900);
  assert.equal(r.days, 900);
  const old = severance({ type: "improcedente", start: "1970-01-01", end: "2026-02-11", annualSalary: 36500 });
  assert.equal(old.amount, 127750); // 42 × 3041.67
});

test("objective dismissal: 20 days per year, max 12 monthly payments", () => {
  assert.equal(severance({ type: "objetivo", start: "2020-01-01", end: "2022-12-31", annualSalary: 36500 }).amount, 6000);
  assert.equal(severance({ type: "objetivo", start: "1990-01-01", end: "2022-12-31", annualSalary: 36500 }).amount, 36500);
});

test("end of temporary contract: 12 days per year", () => {
  assert.equal(severance({ type: "temporal", start: "2025-01-01", end: "2025-06-30", annualSalary: 36500 }).days, 6);
});

test("severance validates input", () => {
  assert.equal(severance({ type: "objetivo", start: "2025-02-30", end: "2025-06-30", annualSalary: 1 }).error, "dates");
  assert.equal(severance({ type: "objetivo", start: "2025-06-30", end: "2025-01-01", annualSalary: 1 }).error, "order");
  assert.equal(severance({ type: "objetivo", start: "2025-01-01", end: "2025-06-30", annualSalary: 0 }).error, "salary");
});

test("holidays are prorated over the calendar year", () => {
  assert.equal(holidays({ start: "2025-01-01", end: "2025-12-31" }).days, 30);
  const half = holidays({ start: "2025-07-01", end: "2025-12-31" });
  assert.equal(half.worked, 184);
  assert.equal(half.days, 15.12);
  assert.equal(half.roundedUp, 16);
  assert.equal(holidays({ start: "2025-01-01", end: "2025-12-31", daysPerYear: 20 }).error, "minimum");
});

test("trial period limits of art. 14", () => {
  assert.equal(trialPeriod({ qualified: true }).months, 6);
  assert.equal(trialPeriod({ smallCompany: true }).months, 3);
  assert.equal(trialPeriod({}).months, 2);
  assert.equal(trialPeriod({ qualified: true, shortTemporary: true }).months, 1);
  assert.equal(trialPeriod({ start: "2026-01-15" }).lastDay, "2026-03-14");
});

test("notice and leave dates", () => {
  assert.equal(notice({ type: "objetivo", date: "2026-03-01" }).lastDay, "2026-03-16");
  assert.equal(notice({ type: "dimision", date: "2026-03-01" }).days, null);
  assert.equal(leaveEnd({ id: "matrimonio", start: "2026-06-01" }), "2026-06-15");
  assert.equal(leaveEnd({ id: "nacimiento", start: "2026-06-01" }), "2026-10-11");
  assert.equal(leaveEnd({ id: "traslado", start: "2026-06-01" }), null);
});

// --- v0.3 tools ------------------------------------------------------------------------------
import { finiquito, deadline, addWorkingDays, checkWorkingTime, reducedHours, leaveOfAbsence } from "../bundle/calc.js";

test("finiquito: last month, pending holidays and accrued extra payments", () => {
  // 1 800 €/month, 2 extra payments of 1 800 €, leaves on 15 Mar 2026 having taken no holidays.
  const r = finiquito({ monthlySalary: 1800, extraPays: 2, extraPayAmount: 1800, end: "2026-03-15", daysTaken: 0 });
  const byKey = Object.fromEntries(r.parts.map((p) => [p.key, p]));
  assert.equal(byKey.salary.days, 15);
  assert.equal(byKey.salary.amount, 900);
  assert.equal(byKey.holidays.days, 6.08); // 30 × 74 / 365
  assert.equal(byKey.xmas.days, 74);
  assert.equal(byKey.xmas.amount, 364.93); // 1800 × 74 / 365
  assert.equal(byKey.summer.days, 258); // 1 Jul 2025 → 15 Mar 2026
  assert.equal(r.dailySalary, 69.04); // 25 200 / 365
  assert.equal(r.total, Math.round(r.parts.reduce((a, p) => a + p.amount, 0) * 100) / 100);
});

test("finiquito with prorated extra payments and a start date this year", () => {
  const r = finiquito({ monthlySalary: 2000, extraPays: 0, start: "2026-02-10", end: "2026-02-28", daysTaken: 0 });
  assert.equal(r.parts.length, 2);
  assert.equal(r.parts[0].days, 19);
  assert.equal(r.parts[1].days, 1.56); // 30 × 19 / 365
  assert.equal(finiquito({ monthlySalary: 0, end: "2026-02-28" }).error, "salary");
  assert.equal(finiquito({ monthlySalary: 1000, end: "2026-02-28", daysPerYear: 22 }).error, "minimum");
});

test("taken holidays above the accrued ones leave nothing pending", () => {
  const r = finiquito({ monthlySalary: 1500, extraPays: 0, end: "2026-01-31", daysTaken: 10 });
  assert.equal(r.parts[1].days, 0);
  assert.equal(r.parts[1].amount, 0);
});

test("20 working days skip weekends", () => {
  // Fri 2026-03-06 → 20 working days → Fri 2026-04-03
  assert.equal(deadline({ type: "despido", date: "2026-03-06" }).lastDay, "2026-04-03");
  assert.equal(addWorkingDays(parseDate("2026-03-07"), 1).toISOString().slice(0, 10), "2026-03-09");
});

test("one-year claims and sanction limits", () => {
  assert.equal(deadline({ type: "cantidades", date: "2026-05-31" }).lastDay, "2027-05-31");
  assert.equal(deadline({ type: "falta-grave", date: "2026-05-01" }).lastDay, "2026-05-21");
  const capped = deadline({ type: "falta-muy-grave", date: "2026-06-20", committed: "2026-01-01" });
  assert.equal(capped.lastDay, "2026-07-01");
  assert.equal(capped.cappedBySixMonths, true);
});

test("working-time checks", () => {
  const ok = checkWorkingTime({ weeklyHours: 40, dailyHours: 8, restBetween: 12, weeklyRest: 1.5, overtimeYear: 20, continuousHours: 8, breakMinutes: 15 });
  assert.equal(ok.ok, true);
  const bad = checkWorkingTime({ weeklyHours: 45, dailyHours: 10, restBetween: 10, weeklyRest: 1, overtimeYear: 90, continuousHours: 7, breakMinutes: 0 });
  assert.deepEqual(bad.checks.filter((c) => !c.ok).map((c) => c.id), ["weekly", "daily", "rest", "weeklyRest", "overtime", "break"]);
  const minor = checkWorkingTime({ dailyHours: 8.5, overtimeYear: 2, minor: true });
  assert.deepEqual(minor.checks.map((c) => [c.id, c.ok]), [["dailyMinor", false], ["overtimeMinor", false]]);
  assert.equal(checkWorkingTime({}).error, "empty");
});

test("reduced hours between 1/8 and 1/2", () => {
  assert.deepEqual(reducedHours({ weeklyHours: 40, monthlySalary: 2000, percent: 25 }), { hours: 30, hoursOff: 10, salary: 1500, articles: ["art-37"] });
  assert.equal(reducedHours({ weeklyHours: 40, monthlySalary: 2000, percent: 10 }).error, "range");
  assert.equal(reducedHours({ weeklyHours: 40, monthlySalary: 2000, percent: 60 }).error, "range");
});

test("leaves of absence", () => {
  const v = leaveOfAbsence({ type: "voluntaria", start: "2026-01-01", months: 3, seniorityYears: 0.5 });
  assert.deepEqual(v.issues, ["seniority", "length"]);
  assert.equal(leaveOfAbsence({ type: "voluntaria", start: "2026-01-01", months: 12, seniorityYears: 2 }).end, "2026-12-31");
  const h = leaveOfAbsence({ type: "hijo", start: "2026-06-01", months: 36, birth: "2026-01-15" });
  assert.equal(h.ok, false);
  assert.equal(h.limit, "2029-01-14");
  assert.equal(h.reserveUntil, "2027-05-31");
  assert.equal(leaveOfAbsence({ type: "familiar", start: "2026-01-01", months: 30 }).ok, false);
});
