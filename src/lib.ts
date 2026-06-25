// Shared helpers: env loading, the Intervals.icu client, JSON I/O, dates, the
// on-disk Activity store (with a stable source-independent id + dedup), and the
// wellness store. Every data source normalizes to `Activity` (see types.ts)
// before it lands here, so the coaching read is source-agnostic.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CliError } from "./cli.ts";
import type { Activity, Wellness } from "./types.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Your personal data lives at <root>/data; examples ship their own under examples/<name>/data. */
export function activitiesDir(base: string = ROOT): string {
  return join(base, "data", "activities");
}
export function wellnessDir(base: string = ROOT): string {
  return join(base, "data", "wellness");
}

export function loadEnv(): void {
  const p = join(ROOT, ".env");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2];
  }
}

export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new CliError(`Missing ${name} — copy .env.example to .env and fill it in.`);
  return v;
}

/** Intervals.icu GET. HTTP Basic: username is literally "API_KEY", password is the key. */
export async function icuGet<T>(path: string): Promise<T> {
  const auth = Buffer.from(`API_KEY:${env("INTERVALS_API_KEY")}`).toString("base64");
  const res = await fetch(`https://intervals.icu${path}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) throw new CliError(`Intervals.icu GET ${path} -> ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

export function readJson<T>(path: string, fallback: T): T {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback;
}

export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

// --- Activity store -------------------------------------------------------

/**
 * Stable, source-independent identity for an Activity. Keyed on what physically
 * identifies a run — date + distance + duration — so the SAME run synced from
 * Intervals and pasted from a screenshot collapses to one id (and editing a
 * non-identity field like avgHr or notes does NOT spawn a duplicate file). When
 * distance/duration are absent (a sparse screenshot), fall back to a wider key
 * so two different runs the same day still get distinct ids.
 */
export function activityId(a: Activity): string {
  const key =
    a.distanceKm != null && a.movingTimeSec != null
      ? `${a.date}|${round(a.distanceKm, 2)}|${Math.round(a.movingTimeSec)}`
      : `${a.date}|${a.source}|${a.type}|${a.distanceKm ?? ""}|${a.movingTimeSec ?? ""}|${a.avgHr ?? ""}`;
  return djb2(key);
}

function djb2(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36).padStart(7, "0").slice(0, 8);
}

// Richer sources win when two records share an id. Field-count dominates; source
// is the tiebreaker.
const SOURCE_RANK: Record<string, number> = {
  intervals: 5,
  garmin: 4,
  strava: 3,
  apple: 2,
  manual: 1,
  screenshot: 0,
};
const RICHNESS_FIELDS: (keyof Activity)[] = [
  "distanceKm", "movingTimeSec", "avgHr", "maxHr", "paceSecPerKm",
  "gapSecPerKm", "hrZoneTimesSec", "load", "cadenceSpm", "weather",
];
function richness(a: Activity): number {
  const present = RICHNESS_FIELDS.filter((f) => a[f] != null).length;
  return present * 10 + (SOURCE_RANK[a.source] ?? 0);
}

export function activityFile(a: Activity, base: string = ROOT): string {
  return join(activitiesDir(base), `${a.date}-${activityId(a)}.json`);
}

/** Persist an Activity, stamping its stable id; the filename is date + id. */
export function saveActivity(a: Activity, base: string = ROOT): string {
  a.id = activityId(a);
  const file = activityFile(a, base);
  writeJson(file, a);
  return file;
}

/**
 * Load every stored Activity with its file path, oldest first, DEDUPED by stable
 * id (richer record wins). Dedup makes the same run from two tiers count once.
 */
export function loadActivityEntries(base: string = ROOT): { activity: Activity; file: string }[] {
  const dir = activitiesDir(base);
  if (!existsSync(dir)) return [];
  const best = new Map<string, { activity: Activity; file: string }>();
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const file = join(dir, f);
    const activity = JSON.parse(readFileSync(file, "utf8")) as Activity;
    const id = activityId(activity);
    const prev = best.get(id);
    if (!prev || richness(activity) > richness(prev.activity)) best.set(id, { activity, file });
  }
  return [...best.values()].sort((a, b) => a.activity.date.localeCompare(b.activity.date));
}

/** Load every stored Activity (deduped), oldest first. */
export function loadActivities(base: string = ROOT): Activity[] {
  return loadActivityEntries(base).map((e) => e.activity);
}

// --- Wellness store -------------------------------------------------------

/** Load normalized wellness keyed by date, merged across the month files. */
export function loadWellness(base: string = ROOT): Record<string, Wellness> {
  const dir = wellnessDir(base);
  if (!existsSync(dir)) return {};
  const out: Record<string, Wellness> = {};
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    Object.assign(out, JSON.parse(readFileSync(join(dir, f), "utf8")) as Record<string, Wellness>);
  }
  return out;
}

// --- Dates (UTC-noon anchored, so calendar math is DST-proof) -------------

/** Today as a local YYYY-MM-DD (the athlete's "today", not UTC's). */
export function isoDate(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Add n calendar days to a YYYY-MM-DD string. UTC-anchored: DST cannot shift it. */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

/** Calendar days from `fromIso` to `toIso`. UTC-anchored. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T12:00:00Z`) - Date.parse(`${fromIso}T12:00:00Z`)) / 86_400_000,
  );
}

// --- Numeric / formatting -------------------------------------------------

export function round(n: number, places = 0): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

const MI_PER_KM = 0.621371;

export function kmToMi(km: number | undefined): number {
  return km ? km * MI_PER_KM : 0;
}

/** sec/km → "m:ss/mi" (this project reports in miles; switch freely in a fork). */
export function paceMiFromSecPerKm(secPerKm: number | undefined): string {
  if (!secPerKm || secPerKm <= 0) return "–";
  const secPerMi = Math.round(secPerKm / MI_PER_KM);
  return `${Math.floor(secPerMi / 60)}:${String(secPerMi % 60).padStart(2, "0")}/mi`;
}

/** Seconds → "h:mm:ss" or "m:ss". The single duration formatter for the repo. */
export function fmtDuration(secs: number | undefined): string {
  if (!secs) return "–";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.round(secs % 60);
  const p = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}
