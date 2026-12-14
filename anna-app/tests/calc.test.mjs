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
