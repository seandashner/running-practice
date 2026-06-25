// Shared helpers: env loading, the Intervals.icu client, JSON I/O, dates, and
// the on-disk Activity store. Every data source normalizes to `Activity`
// (see types.ts) before it lands here, so the coaching read is source-agnostic.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Activity } from "./types.ts";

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
  if (!v) {
    console.error(`Missing ${name} — copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return v;
}

/** Intervals.icu GET. HTTP Basic: username is literally "API_KEY", password is the key. */
export async function icuGet<T>(path: string): Promise<T> {
  const auth = Buffer.from(`API_KEY:${env("INTERVALS_API_KEY")}`).toString("base64");
  const res = await fetch(`https://intervals.icu${path}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}: ${await res.text()}`);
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

/** Stable filename for an activity: date + a short id, so sync is idempotent. */
export function activityFile(a: Activity, id: string, base: string = ROOT): string {
  return join(activitiesDir(base), `${a.date}-${id}.json`);
}

export function saveActivity(a: Activity, id: string, base: string = ROOT): string {
  const file = activityFile(a, id, base);
  writeJson(file, a);
  return file;
}

/** Load every stored Activity with its file path, oldest first. */
export function loadActivityEntries(base: string = ROOT): { activity: Activity; file: string }[] {
  const dir = activitiesDir(base);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const file = join(dir, f);
      return { activity: JSON.parse(readFileSync(file, "utf8")) as Activity, file };
    });
}

/** Load every stored Activity, oldest first. */
export function loadActivities(base: string = ROOT): Activity[] {
  return loadActivityEntries(base).map((e) => e.activity);
}

// --- Dates ----------------------------------------------------------------

export function isoDate(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T12:00:00`) - Date.parse(`${fromIso}T12:00:00`)) / 86_400_000,
  );
}

// --- Formatting -----------------------------------------------------------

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

export function fmtDuration(secs: number | undefined): string {
  if (!secs) return "–";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.round(secs % 60);
  const p = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}
