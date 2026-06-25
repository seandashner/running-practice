// Tier 1 — Intervals.icu live sync.
//
// Pulls your activities (and wellness, for context) and maps each to the
// normalized `Activity` shape before writing it to data/activities/. Idempotent:
// files are keyed by date + id and rewritten, never duplicated. HR-first by
// design — estimated running power is deliberately dropped (it's noise; load is
// the training-load measure, here HRSS via icu_training_load).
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
  saveActivity,
  wellnessDir,
  writeJson,
} from "./lib.ts";
import type { Activity } from "./types.ts";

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

function toActivity(r: RawActivity): { activity: Activity; id: string } | null {
  if (!r.start_date_local || r.id == null) return null;
  const date = r.start_date_local.slice(0, 10);
  const a: Activity = { date, type: String(r.type ?? "run").toLowerCase(), source: "intervals" };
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

  return { activity: a, id: String(r.id) };
}

const round = (n: number, p: number) => Math.round(n * 10 ** p) / 10 ** p;

// --- Wellness (optional read context: RHR, HRV, sleep, form) --------------

const WELLNESS_FIELDS = [
  "restingHR",
  "hrv",
  "sleepSecs",
  "sleepScore",
  "readiness",
  "ctl", // fitness
  "atl", // fatigue (form = ctl − atl)
  "rampRate",
] as const;

function pick(obj: Record<string, unknown>, fields: readonly string[]) {
  const out: Record<string, unknown> = {};
  for (const f of fields) if (obj[f] != null) out[f] = obj[f];
  return out;
}

async function main(): Promise<void> {
  loadEnv();
  const athleteId = env("ATHLETE_ID");

  const sinceArg = argValue("--since");
  const oldest = process.argv.includes("--all")
    ? "2000-01-01"
    : (sinceArg ?? addDays(isoDate(), -14));

  // Activities
  const raw = await icuGet<RawActivity[]>(`/api/v1/athlete/${athleteId}/activities?oldest=${oldest}`);
  const byType: Record<string, number> = {};
  let written = 0;
  for (const r of raw) {
    const mapped = toActivity(r);
    if (!mapped) continue;
    // Preserve any weather annotation a prior weather.ts run added.
    const file = activityFile(mapped.activity, mapped.id);
    const existing = readJson<Activity | null>(file, null);
    if (existing?.weather) mapped.activity.weather = existing.weather;
    saveActivity(mapped.activity, mapped.id);
    byType[mapped.activity.type] = (byType[mapped.activity.type] ?? 0) + 1;
    written++;
  }

  // Wellness, merged by month
  const wellness = await icuGet<Record<string, unknown>[]>(
    `/api/v1/athlete/${athleteId}/wellness?oldest=${oldest}`,
  );
  const byMonth = new Map<string, Record<string, Record<string, unknown>>>();
  for (const w of wellness) {
    const date = String(w.id ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const month = date.slice(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, {});
    byMonth.get(month)![date] = pick(w, WELLNESS_FIELDS);
  }
  let wellnessDays = 0;
  for (const [month, records] of byMonth) {
    const file = join(wellnessDir(), `${month}.json`);
    const merged = readJson<Record<string, unknown>>(file, {});
    Object.assign(merged, records);
    writeJson(
      file,
      Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b))),
    );
    wellnessDays += Object.keys(records).length;
  }

  const summary = Object.entries(byType).map(([t, n]) => `${n} ${t}`).join(", ") || "none";
  console.log(`Synced since ${oldest}: ${written} activities (${summary}), ${wellnessDays} wellness days.`);
}

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
