// Weather join — OPT-IN, off unless you enabled it.
//
// Annotates each stored Activity with the dew point (and temperature) at the
// run's hour, from the free Open-Meteo archive. Dew point is the heat-stress
// metric the coaching read uses — see COACHING.md. Without this, the read still
// works; it just judges conditions from what you report instead of measuring them.
//
// Privacy: enabling this sends your approximate coordinates and your run dates to
// Open-Meteo (a third-party API). That's the trade you opt into at onboarding.
// Set it knowingly: add `LOCATION=lat,lon` to .env. No location → this no-ops.
//
// Note: the archive dataset lags real time by a few days, so very recent runs may
// get annotated on a later run of this script. Idempotent — safe to re-run.
//
//   npm run weather

import { loadActivityEntries, loadEnv, writeJson } from "./lib.ts";
import { CliError, runAsScript } from "./cli.ts";
import type { Activity } from "./types.ts";

interface ArchiveResponse {
  hourly?: { time: string[]; dew_point_2m: number[]; temperature_2m: number[] };
}

async function main(): Promise<void> {
  loadEnv();
  const loc = process.env.LOCATION?.trim();
  if (!loc) {
    console.log(
      "Weather join is opt-in and currently off. To enable: add LOCATION=lat,lon to .env\n" +
        "(this sends your coordinates + run dates to Open-Meteo; the coaching read works fine without it).",
    );
    return;
  }
  const [latS, lonS] = loc.split(",");
  const lat = Number(latS);
  const lon = Number(lonS);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new CliError(`LOCATION must be "lat,lon" (e.g. 42.95,-71.46). Got: ${loc}`);
  }

  const entries = loadActivityEntries();
  if (entries.length === 0) {
    console.log("No activities to annotate yet.");
    return;
  }

  const dates = entries.map((e) => e.activity.date).sort();
  const start = dates[0]!;
  const end = dates[dates.length - 1]!;

  const url =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
    `&start_date=${start}&end_date=${end}` +
    `&hourly=dew_point_2m,temperature_2m&temperature_unit=fahrenheit&timezone=auto`;

  const res = await fetch(url);
  if (!res.ok) throw new CliError(`Open-Meteo ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as ArchiveResponse;
  const hourly = data.hourly;
  if (!hourly) {
    console.log("Open-Meteo returned no hourly data for that range (archive lags a few days).");
    return;
  }

  // Map "YYYY-MM-DDTHH" → {dew, temp}
  const byHour = new Map<string, { dew: number; temp: number }>();
  for (let i = 0; i < hourly.time.length; i++) {
    const key = hourly.time[i]!.slice(0, 13); // "YYYY-MM-DDTHH"
    byHour.set(key, { dew: hourly.dew_point_2m[i]!, temp: hourly.temperature_2m[i]! });
  }

  let annotated = 0;
  let missing = 0;
  for (const { activity: a, file } of entries) {
    const w = byHour.get(activityHourKey(a));
    if (!w) {
      missing++;
      continue;
    }
    a.weather = { dewPointF: Math.round(w.dew), tempF: Math.round(w.temp), source: "open-meteo" };
    writeJson(file, a); // overwrite in place — preserves the filename's id
    annotated++;
  }

  console.log(
    `Weather: annotated ${annotated}/${entries.length} activities with dew point` +
      (missing ? `, ${missing} not yet in the archive (re-run in a few days).` : "."),
  );
}

/** The hour to look up: the run's start hour, or 07:00 when only a date is known. */
function activityHourKey(a: Activity): string {
  if (a.startTimeLocal && /T\d{2}/.test(a.startTimeLocal)) return a.startTimeLocal.slice(0, 13);
  return `${a.date}T07`;
}

runAsScript(import.meta.url, main);
