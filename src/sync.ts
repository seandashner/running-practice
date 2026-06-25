// Tier 1 — Intervals.icu live sync.
//
// Pulls your activities and wellness and maps each to the normalized `Activity` /
// `Wellness` shapes before writing to data/. Idempotent: activities are keyed by
// a stable content id (so re-sync overwrites, and the same run from another tier
// dedups at read). HR-first by design — estimated running power is deliberately
// dropped (it's noise; load is the training-load measure, here HRSS).
//
//   npm run sync                 # last 14 days
//   npm run sync -- --since 2026-01-01
//   npm run sync -- --all        # from 2000 (everything the account has)

import { join } from "node:path";
import {
  activityFile,
  addDays,
  env,
  icuGet,
  isoDate,
  loadEnv,
  readJson,
  round,
  saveActivity,
  wellnessDir,
  writeJson,
} from "./lib.ts";
import { getFlag, hasFlag, runAsScript } from "./cli.ts";
import type { Activity, Wellness } from "./types.ts";

interface RawActivity {
  id: number | string;
  start_date_local?: string;
  type?: string;
  name?: string;
  distance?: number; // meters
  moving_time?: number; // sec
  average_heartrate?: number;
  max_heartrate?: number;
  gap?: number; // grade-adjusted speed, m/s
  icu_training_load?: number; // HRSS
  average_cadence?: number; // per-leg
  icu_hr_zone_times?: number[];
}

function toActivity(r: RawActivity): Activity | null {
  if (!r.start_date_local || r.id == null) return null;
  const date = r.start_date_local.slice(0, 10);
  const a: Activity = {
    date,
    type: String(r.type ?? "run").toLowerCase(),
    source: "intervals",
    sourceId: String(r.id),
  };
  if (/T\d{2}:\d{2}/.test(r.start_date_local)) a.startTimeLocal = r.start_date_local;

  if (r.distance) a.distanceKm = round(r.distance / 1000, 3);
  if (r.moving_time) a.movingTimeSec = r.moving_time;
  if (r.average_heartrate) a.avgHr = Math.round(r.average_heartrate);
  if (r.max_heartrate) a.maxHr = Math.round(r.max_heartrate);
  if (r.distance && r.moving_time) a.paceSecPerKm = round((r.moving_time * 1000) / r.distance, 1);
  if (r.gap && r.gap > 0) a.gapSecPerKm = round(1000 / r.gap, 1);
  if (r.icu_training_load) a.load = r.icu_training_load;
  if (r.average_cadence) a.cadenceSpm = Math.round(r.average_cadence * 2); // per-leg → spm
  if (r.icu_hr_zone_times) a.hrZoneTimesSec = r.icu_hr_zone_times;
  if (r.name) a.notes = r.name;

  return a;
}

/** Normalize Intervals' raw wellness field names into the typed Wellness shape. */
function toWellness(r: Record<string, unknown>): Wellness | null {
  const date = String(r.id ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const w: Wellness = { date, source: "intervals" };
  const num = (k: string) => (typeof r[k] === "number" ? (r[k] as number) : undefined);
  w.restingHr = num("restingHR");
  w.hrv = num("hrv");
  w.sleepSecs = num("sleepSecs");
  w.sleepScore = num("sleepScore");
  w.readiness = num("readiness");
  w.ctl = num("ctl");
  w.atl = num("atl");
  w.rampRate = num("rampRate");
  // Drop undefined keys so files stay tidy.
  for (const k of Object.keys(w) as (keyof Wellness)[]) if (w[k] === undefined) delete w[k];
  return w;
}

async function main(): Promise<void> {
  loadEnv();
  const athleteId = env("ATHLETE_ID");

  const oldest = hasFlag(process.argv, "--all")
    ? "2000-01-01"
    : (getFlag(process.argv.slice(2), "--since") ?? addDays(isoDate(), -14));

  // Activities
  const raw = await icuGet<RawActivity[]>(`/api/v1/athlete/${athleteId}/activities?oldest=${oldest}`);
  const byType: Record<string, number> = {};
  let written = 0;
  for (const r of raw) {
    const a = toActivity(r);
    if (!a) continue;
    // Preserve any weather annotation a prior weather.ts run added to this run.
    const existing = readJson<Activity | null>(activityFile(a), null);
    if (existing?.weather) a.weather = existing.weather;
    saveActivity(a);
    byType[a.type] = (byType[a.type] ?? 0) + 1;
    written++;
  }

  // Wellness, normalized and merged by month
  const wellness = await icuGet<Record<string, unknown>[]>(
    `/api/v1/athlete/${athleteId}/wellness?oldest=${oldest}`,
  );
  const byMonth = new Map<string, Record<string, Wellness>>();
  for (const r of wellness) {
    const w = toWellness(r);
    if (!w) continue;
    const month = w.date.slice(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, {});
    byMonth.get(month)![w.date] = w;
  }
  let wellnessDays = 0;
  for (const [month, records] of byMonth) {
    const file = join(wellnessDir(), `${month}.json`);
    const merged = readJson<Record<string, Wellness>>(file, {});
    Object.assign(merged, records);
    writeJson(file, Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b))));
    wellnessDays += Object.keys(records).length;
  }

  const summary = Object.entries(byType).map(([t, n]) => `${n} ${t}`).join(", ") || "none";
  console.log(`Synced since ${oldest}: ${written} activities (${summary}), ${wellnessDays} wellness days.`);
}

runAsScript(import.meta.url, main);
