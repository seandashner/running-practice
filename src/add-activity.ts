// Tier 0 — screenshot / manual entry.
//
// The zero-setup data path. The agent reads a pasted run screenshot via vision,
// fills an `Activity` with whatever fields are visible, and persists it here. The
// coaching read degrades gracefully — a screenshot has fewer fields than the API,
// and that's fine. Also the manual-entry path for a run you just want to type in.
//
//   npm run add-activity -- --json '{"date":"2026-01-07","type":"run",
//     "distanceKm":8.0,"movingTimeSec":2760,"avgHr":138,"source":"screenshot"}'

import { saveActivity } from "./lib.ts";
import { CliError, getFlag, parseJson, runAsScript } from "./cli.ts";
import type { Activity, ActivitySource } from "./types.ts";

const VALID_SOURCES: ActivitySource[] = ["screenshot", "intervals", "strava", "apple", "garmin", "manual"];

function buildActivity(raw: string): Activity {
  const a = parseJson<Activity>(raw, "--json");
  if (!a || typeof a !== "object") throw new CliError("--json must be an Activity object.");

  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date ?? "")) {
    throw new CliError("Activity needs a date (YYYY-MM-DD). It's the one required field.");
  }
  if (!a.type) a.type = "run";
  if (!a.source) a.source = "manual";
  if (!VALID_SOURCES.includes(a.source)) {
    throw new CliError(`source must be one of: ${VALID_SOURCES.join(", ")}`);
  }
  // Derive pace from distance + time when the screenshot showed both but no pace.
  if (a.distanceKm && a.movingTimeSec && a.paceSecPerKm == null) {
    a.paceSecPerKm = Math.round((a.movingTimeSec / a.distanceKm) * 10) / 10;
  }
  return a;
}

function main(): void {
  const raw = getFlag(process.argv.slice(2), "--json");
  if (!raw) {
    throw new CliError('Usage: add-activity --json \'{"date":"YYYY-MM-DD","type":"run","source":"screenshot",...}\'');
  }
  const activity = buildActivity(raw);
  const file = saveActivity(activity);
  const have = Object.keys(activity).filter((k) => !["id", "date", "type", "source"].includes(k));
  console.log(`Saved ${activity.date} ${activity.type} (${activity.source}) → ${file}`);
  console.log(`Fields captured: ${have.join(", ") || "(none beyond date/type)"}`);
}

export { buildActivity };
runAsScript(import.meta.url, main);
