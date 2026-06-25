// Tier 0 — screenshot / manual entry.
//
// The zero-setup data path. The agent reads a pasted run screenshot via vision,
// fills an `Activity` with whatever fields are visible, and persists it through
// this writer. The coaching read degrades gracefully — a screenshot has fewer
// fields than the API (no zone time-series, often no load), and that's fine.
//
// Also the manual-entry path for a run you just want to type in.
//
//   npm run add-activity -- --json '{"date":"2026-01-07","type":"run",
//     "distanceKm":8.0,"movingTimeSec":2760,"avgHr":138,"source":"screenshot"}'

import { saveActivity } from "./lib.ts";
import type { Activity, ActivitySource } from "./types.ts";

const VALID_SOURCES: ActivitySource[] = ["screenshot", "intervals", "strava", "apple", "garmin", "manual"];

function parse(): Activity {
  const i = process.argv.indexOf("--json");
  if (i < 0 || !process.argv[i + 1]) {
    console.error('Usage: add-activity --json \'{"date":"YYYY-MM-DD","type":"run","source":"screenshot",...}\'');
    process.exit(1);
  }
  const a = JSON.parse(process.argv[i + 1]!) as Activity;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date ?? "")) {
    console.error("Activity needs a date (YYYY-MM-DD). It's the one required field.");
    process.exit(1);
  }
  if (!a.type) a.type = "run";
  if (!a.source) a.source = "manual";
  if (!VALID_SOURCES.includes(a.source)) {
    console.error(`source must be one of: ${VALID_SOURCES.join(", ")}`);
    process.exit(1);
  }
  // Derive pace from distance + time when the screenshot showed both but no pace.
  if (a.distanceKm && a.movingTimeSec && a.paceSecPerKm == null) {
    a.paceSecPerKm = Math.round((a.movingTimeSec / a.distanceKm) * 10) / 10;
  }
  return a;
}

/** Small stable hash so two entries on the same day don't collide. */
function shortId(a: Activity): string {
  let h = 5381;
  const s = JSON.stringify(a);
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `${a.source}-${h.toString(36).slice(0, 6)}`;
}

const activity = parse();
const file = saveActivity(activity, shortId(activity));
const have = Object.keys(activity).filter((k) => k !== "date" && k !== "type" && k !== "source");
console.log(`Saved ${activity.date} ${activity.type} (${activity.source}) → ${file}`);
console.log(`Fields captured: ${have.join(", ") || "(none beyond date/type)"}`);
