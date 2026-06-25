import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activityId, addDays, daysBetween, loadActivities } from "./lib.ts";
import type { Activity } from "./types.ts";

const base = (date: string, extra: Partial<Activity> = {}): Activity => ({
  date,
  type: "run",
  source: "intervals",
  distanceKm: 8,
  movingTimeSec: 2700,
  ...extra,
});

test("activityId is stable when a non-identity field changes", () => {
  const a = activityId(base("2026-01-05", { avgHr: 138 }));
  const b = activityId(base("2026-01-05", { avgHr: 150, notes: "windy" }));
  assert.equal(a, b);
});

test("activityId changes when an identity field (distance) changes", () => {
  assert.notEqual(activityId(base("2026-01-05", { distanceKm: 8 })), activityId(base("2026-01-05", { distanceKm: 9 })));
});

test("sparse activities the same day stay distinct", () => {
  const a: Activity = { date: "2026-01-05", type: "run", source: "screenshot", avgHr: 130 };
  const b: Activity = { date: "2026-01-05", type: "run", source: "screenshot", avgHr: 145 };
  assert.notEqual(activityId(a), activityId(b));
});

test("loadActivities dedups same-identity records, keeping the richer one", () => {
  const root = mkdtempSync(join(tmpdir(), "rp-"));
  const dir = join(root, "data", "activities");
  mkdirSync(dir, { recursive: true });

  const sparse: Activity = { date: "2026-01-05", type: "run", source: "screenshot", distanceKm: 8, movingTimeSec: 2700 };
  const rich: Activity = {
    date: "2026-01-05", type: "run", source: "intervals",
    distanceKm: 8, movingTimeSec: 2700, avgHr: 138, maxHr: 150, load: 40, cadenceSpm: 156,
  };
  // Different filenames, same content identity — simulates the same run from two tiers.
  writeFileSync(join(dir, "2026-01-05-aaa.json"), JSON.stringify(sparse));
  writeFileSync(join(dir, "2026-01-05-bbb.json"), JSON.stringify(rich));

  const loaded = loadActivities(root);
  assert.equal(loaded.length, 1, "the two records should collapse to one");
  assert.equal(loaded[0]!.source, "intervals", "the richer record should win");
});

test("addDays / daysBetween are UTC-anchored (DST cannot shift them)", () => {
  assert.equal(addDays("2026-01-05", 7), "2026-01-12");
  assert.equal(daysBetween("2026-01-05", "2026-01-12"), 7);
  // US spring-forward weekend (2026-03-08) — must still be exactly one calendar day.
  assert.equal(addDays("2026-03-07", 1), "2026-03-08");
  assert.equal(addDays("2026-03-08", 1), "2026-03-09");
});
