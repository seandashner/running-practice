// Generate synthetic Activity data for a worked example.
//
// Deterministic (seeded — no Math.random), so the committed example data is
// stable and reproducible. It walks the first N weeks of the example's generated
// plan and emits a plausible `Activity` per planned run: easy runs sit just under
// the easy ceiling, GAP improves gently week over week (the aerobic response),
// quality runs carry more load. The data is synthetic; the examples are the
// teaching core.
//
//   npm run gen-example -- --example marathon --weeks 3
//   npm run gen-example -- --all          # regenerate all three examples

import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { generatePlan, EXAMPLES } from "./plan-gen.ts";
import { deriveZones } from "./zones.ts";
import { addDays, activitiesDir, saveActivity } from "./lib.ts";
import { CliError, getFlag, hasFlag, runAsScript } from "./cli.ts";
import type { Activity, PlanInputs } from "./types.ts";

const WEEK_DAY_OFFSET: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** Tiny seeded RNG (mulberry32) → deterministic example data. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A plausible base easy pace (sec/km) for the example's starting fitness. */
function basePaceSecPerKm(inputs: PlanInputs): number {
  if (inputs.recentEffort) {
    return Math.round((inputs.recentEffort.timeSec / inputs.recentEffort.distanceKm) * 1.18);
  }
  return 400; // ~6:40/km ≈ 10:43/mi easy for a base-builder
}

function genExample(name: string, weeks: number): number {
  const inputs = EXAMPLES[name];
  if (!inputs) throw new CliError(`Unknown example "${name}". Options: ${Object.keys(EXAMPLES).join(", ")}`);

  const base = join(process.cwd(), "examples", name);
  const dir = activitiesDir(base);
  if (existsSync(dir)) {
    const existing = readdirSync(dir).filter((f) => f.endsWith(".json")).length;
    if (existing) console.log(`  ${name}: removing ${existing} existing example activity file(s) before regenerating`);
    rmSync(dir, { recursive: true, force: true });
  }

  const plan = generatePlan(inputs);
  const zones = deriveZones(inputs.zones);
  const ceiling = zones.easyCeilingHr;
  const rand = rng(seedFrom(name));
  const jitter = (spread: number) => (rand() - 0.5) * 2 * spread;
  const basePace = basePaceSecPerKm(inputs);

  let count = 0;
  const limit = Math.min(weeks, plan.weeks.length);

  for (let w = 0; w < limit; w++) {
    const week = plan.weeks[w]!;
    // Aerobic response: ~1.5%/wk faster GAP at the same HR, plus per-run noise.
    const fitnessFactor = 1 - 0.015 * w;

    for (const run of week.runs) {
      if (run.kind === "rest" || run.minutes <= 0) continue;
      const date = addDays(inputs.startDate, w * 7 + (WEEK_DAY_OFFSET[run.day] ?? 0));
      const durationSec = Math.round(run.minutes * 60 * (1 + jitter(0.02)));

      const isQuality = run.kind === "quality";
      const isLong = run.kind === "long";

      // HR: easy/long sit a touch under the ceiling; quality runs higher.
      const avgHr = isQuality
        ? Math.round(ceiling + 12 + jitter(4))
        : Math.round(ceiling - (isLong ? 4 : 6) + jitter(3));
      const maxHr = avgHr + Math.round(8 + rand() * 10);

      // Pace: long runs slightly slower at a capped HR; quality faster.
      const paceMult = (isQuality ? 0.82 : isLong ? 1.05 : 1.0) * (1 + jitter(0.025));
      const paceSecPerKm = Math.round(basePace * fitnessFactor * paceMult);
      const gapSecPerKm = Math.round(paceSecPerKm * (0.97 + jitter(0.01))); // grade-adjusted
      const distanceKm = Math.round((durationSec / paceSecPerKm) * 100) / 100;
      // Plausible winter-build dew point (these examples start in January). Present
      // so the read can speak to conditions; not wired to slow the synthetic pace.
      const dewPoint = Math.round(32 + w * 2 + jitter(8));

      const a: Activity = {
        date,
        startTimeLocal: `${date}T07:00:00`,
        type: isLong ? "long run" : isQuality ? "workout" : "run",
        source: "intervals",
        distanceKm,
        movingTimeSec: durationSec,
        avgHr,
        maxHr,
        paceSecPerKm,
        gapSecPerKm,
        cadenceSpm: Math.round((isQuality ? 166 : 156) + jitter(3)),
        load: Math.round((durationSec / 60) * (avgHr / ceiling) * (isQuality ? 1.3 : 0.95)),
        hrZoneTimesSec: zoneTimes(durationSec, isQuality, isLong),
        // Synthetic conditions, as if the weather opt-in were enabled — so the
        // examples demonstrate dew-point-aware reads. Real data only gets this
        // if the athlete turns the weather join on.
        weather: { dewPointF: dewPoint, tempF: dewPoint + Math.round(10 + jitter(6)), source: "open-meteo" },
      };
      saveActivity(a, base);
      count++;
    }
  }
  console.log(`${name}: ${count} synthetic activities across ${limit} week(s) → examples/${name}/data/activities/`);
  return count;
}

/** Coarse 5-bin HR-zone split [recovery, easy, moderate, threshold, vo2], seconds. */
function zoneTimes(durationSec: number, isQuality: boolean, isLong: boolean): number[] {
  const frac = isQuality
    ? [0.1, 0.25, 0.2, 0.35, 0.1]
    : isLong
      ? [0.1, 0.82, 0.08, 0, 0]
      : [0.15, 0.8, 0.05, 0, 0];
  const t = frac.map((f) => Math.round(f * durationSec));
  const drift = durationSec - t.reduce((s, x) => s + x, 0);
  const dom = isQuality ? 3 : 1;
  t[dom] = (t[dom] ?? 0) + drift;
  return t;
}

function main(): void {
  const weeks = Number(getFlag(process.argv.slice(2), "--weeks") ?? 3);
  if (hasFlag(process.argv, "--all")) {
    for (const name of Object.keys(EXAMPLES)) genExample(name, weeks);
    return;
  }
  const name = getFlag(process.argv.slice(2), "--example");
  if (!name) {
    throw new CliError("Usage: gen-example --example <base|5k|marathon> [--weeks N]  |  gen-example --all");
  }
  genExample(name, weeks);
}

export { genExample };
runAsScript(import.meta.url, main);
