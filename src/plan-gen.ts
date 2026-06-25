// Deterministic plan generator — the *floor*.
//
// Builds a periodized skeleton from the athlete's inputs using only public
// math: Riegel race prediction, the chosen zone method, and generic
// periodization (base/build/peak/taper, a recovery week every ~4th, ≤10%/week
// volume ramp, ≥2-week taper, a hard time cap, ≥1 rest day/week). No named
// program's schedule, no copyrighted table. A weak or non-Claude model cannot
// author junk on top of this — the agent only personalizes and explains, and its
// personalizations live in the plan's `overrides` block, preserved across regen.
//
// The tunable knobs live in a PeriodizationProfile (DEFAULT_PERIODIZATION here);
// a fork can pass a different one without touching the generator.
//
// Run it:
//   npm run plan-gen -- --example marathon            # print YAML to stdout
//   npm run plan-gen -- --example base --out plan.yaml
//   npm run plan-gen -- --inputs my-inputs.json --out plan.yaml

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parse, stringify } from "yaml";
import type {
  Plan,
  PlanInputs,
  PlanWeek,
  PlannedRun,
  PeriodizationProfile,
  Phase,
  RunKind,
} from "./types.ts";
import { deriveZones } from "./zones.ts";
import { predictTimeSec } from "./riegel.ts";
import { CliError, getFlag, parseJson, runAsScript } from "./cli.ts";
import { daysBetween, fmtDuration } from "./lib.ts";

const DISCLAIMER =
  "General training principles, not coaching or medical advice. " +
  "Build your practice; listen to your body; see a professional for pain or health concerns.";

// Days of the week, Monday-first.
const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** The built-in periodization. Reproduces the generator's default behavior exactly. */
export const DEFAULT_PERIODIZATION: PeriodizationProfile = {
  rampBase: 1.08,
  rampBuild: 1.1,
  recoveryEvery: 4,
  recoveryFactor: 0.72,
  runDayPatterns: {
    2: ["Thu", "Sat"],
    3: ["Tue", "Thu", "Sat"],
    4: ["Tue", "Thu", "Sat", "Sun"],
    5: ["Mon", "Tue", "Thu", "Sat", "Sun"],
    6: ["Mon", "Tue", "Wed", "Thu", "Sat", "Sun"],
  },
  longDay: "Sat",
  longRunGrowthPerWeekMin: 8,
  longRunCap: { marathon: 180, half: 120, short: 90 },
};

// ---------------------------------------------------------------------------
// The generator (pure)
// ---------------------------------------------------------------------------

export function generatePlan(inputs: PlanInputs, profile: PeriodizationProfile = DEFAULT_PERIODIZATION): Plan {
  const zones = deriveZones(inputs.zones);
  const easyCeiling = zones.easyCeilingHr;

  const weeks = totalWeeks(inputs);
  const phases = allocatePhases(weeks, !!inputs.goalRace);

  const runDays = profile.runDayPatterns[clamp(Math.round(inputs.daysPerWeek), 2, 6)]!;
  const otherDays = runDays.filter((d) => d !== profile.longDay);

  const startMin = Math.round(inputs.currentWeeklyHours * 60);
  const capMin = Math.round(inputs.weeklyTimeCapHours * 60);
  const absLongCap = longRunCapMin(inputs, profile);

  const weeklyMin = buildVolumeRamp(weeks, phases, startMin, capMin, profile);

  const planWeeks: PlanWeek[] = [];
  let trainingWeeksElapsed = 0; // counts non-recovery, non-taper weeks for long-run growth

  for (let i = 0; i < weeks; i++) {
    const phase = phases[i]!;
    const recovery = isRecoveryWeek(i, phase, profile);
    if (!recovery && phase !== "taper") trainingWeeksElapsed++;

    const total = weeklyMin[i]!;
    let longMin = round5(
      Math.min(
        absLongCap,
        inputs.currentLongRunMin + (trainingWeeksElapsed - 1) * profile.longRunGrowthPerWeekMin,
        total * 0.5,
      ),
    );
    longMin = Math.max(longMin, Math.min(inputs.currentLongRunMin, total)); // never below where they started
    if (recovery || phase === "taper") longMin = round5(longMin * 0.7);
    longMin = Math.min(longMin, total);

    const runs = distributeWeek({
      total,
      longMin,
      runDays,
      otherDays,
      longDay: profile.longDay,
      phase,
      recovery,
      easyCeiling,
      goalDistanceKm: inputs.goalRace?.distanceKm ?? null,
    });

    const sumMin = runs.reduce((s, r) => s + r.minutes, 0);
    planWeeks.push({
      week: i + 1,
      phase,
      recovery,
      targetHours: Math.round((sumMin / 60) * 10) / 10,
      longRunMin: longMin,
      runs,
    });
  }

  const predicted =
    inputs.recentEffort && inputs.goalRace
      ? predictTimeSec(
          inputs.recentEffort.distanceKm,
          inputs.recentEffort.timeSec,
          inputs.goalRace.distanceKm,
        )
      : undefined;

  return {
    meta: {
      generatedFrom: "running-practice plan-gen",
      startDate: inputs.startDate,
      goalRace: inputs.goalRace ?? null,
      weeks,
      zoneMethod: zones.method,
      easyCeilingHr: easyCeiling,
      weeklyTimeCapHours: inputs.weeklyTimeCapHours,
      ...(predicted ? { predictedRaceTimeSec: Math.round(predicted) } : {}),
      disclaimer: DISCLAIMER,
    },
    weeks: planWeeks,
  };
}

function isRecoveryWeek(i: number, phase: Phase, profile: PeriodizationProfile): boolean {
  return phase !== "taper" && (i + 1) % profile.recoveryEvery === 0;
}

// ---------------------------------------------------------------------------
// Periodization helpers
// ---------------------------------------------------------------------------

function totalWeeks(inputs: PlanInputs): number {
  if (!inputs.goalRace) return clamp(inputs.blockWeeks ?? 12, 4, 52);
  const days = daysBetween(inputs.startDate, inputs.goalRace.date);
  return clamp(Math.floor(days / 7), 4, 52);
}

/** Assign a phase to each week. No race → all base. */
function allocatePhases(weeks: number, hasRace: boolean): Phase[] {
  if (!hasRace) return Array.from({ length: weeks }, () => "base" as Phase);

  // ≥2-week taper once there's room; 3 for longer builds.
  const taper = weeks >= 12 ? 3 : weeks >= 8 ? 2 : 1;
  const remaining = weeks - taper;
  const peak = clamp(Math.round(remaining * 0.2), 1, 3);
  const base = Math.round((remaining - peak) * 0.55);
  const build = remaining - peak - base;

  const phases: Phase[] = [];
  for (let i = 0; i < base; i++) phases.push("base");
  for (let i = 0; i < build; i++) phases.push("build");
  for (let i = 0; i < peak; i++) phases.push("peak");
  for (let i = 0; i < taper; i++) phases.push("taper");
  return phases;
}

/**
 * Weekly total minutes: first week at the athlete's current volume, then
 * ≤10%/week ramp toward the cap, a ~28% drop on every recovery week, and a
 * progressive taper off the peak. Never exceeds the hard cap.
 */
function buildVolumeRamp(
  weeks: number,
  phases: Phase[],
  startMin: number,
  capMin: number,
  profile: PeriodizationProfile,
): number[] {
  const out: number[] = [];
  let prevBuild = startMin; // last non-recovery build volume
  let peakMin = startMin;
  let taperIndex = 0;
  const taperTotal = phases.filter((p) => p === "taper").length;

  for (let i = 0; i < weeks; i++) {
    const phase = phases[i]!;
    const recovery = isRecoveryWeek(i, phase, profile);

    let t: number;
    if (phase === "taper") {
      const factors = taperFactors(taperTotal);
      t = round5(peakMin * (factors[taperIndex] ?? factors[factors.length - 1]!));
      taperIndex++;
    } else if (recovery) {
      t = round5(prevBuild * profile.recoveryFactor);
    } else if (i === 0) {
      t = round5(Math.min(startMin, capMin));
      prevBuild = t;
    } else {
      const ramp = phase === "base" ? profile.rampBase : profile.rampBuild;
      t = round5(Math.min(capMin, prevBuild * ramp));
      prevBuild = t;
    }
    peakMin = Math.max(peakMin, t);
    out.push(Math.min(t, capMin));
  }
  return out;
}

/** Progressive taper multipliers off peak volume, by taper length. */
function taperFactors(n: number): number[] {
  if (n <= 1) return [0.55];
  if (n === 2) return [0.65, 0.45];
  return [0.7, 0.55, 0.4];
}

function longRunCapMin(inputs: PlanInputs, profile: PeriodizationProfile): number {
  const d = inputs.goalRace?.distanceKm ?? 0;
  if (d > 25) return profile.longRunCap.marathon; // time on feet, walk breaks fine
  if (d > 12) return profile.longRunCap.half;
  if (d > 0) return profile.longRunCap.short; // 5k / 10k
  return Math.min(120, Math.round(inputs.weeklyTimeCapHours * 60 * 0.5)); // rolling base
}

// ---------------------------------------------------------------------------
// Weekly distribution
// ---------------------------------------------------------------------------

function distributeWeek(args: {
  total: number;
  longMin: number;
  runDays: string[];
  otherDays: string[];
  longDay: string;
  phase: Phase;
  recovery: boolean;
  easyCeiling: number;
  goalDistanceKm: number | null;
}): PlannedRun[] {
  const { total, longMin, runDays, otherDays, longDay, phase, recovery, easyCeiling, goalDistanceKm } = args;

  const remaining = Math.max(0, total - longMin);
  const per = otherDays.length > 0 ? round5(remaining / otherDays.length) : 0;

  // Build the easy/quality runs for the non-long days, then fix rounding drift.
  const easyRuns: Record<string, number> = {};
  for (const d of otherDays) easyRuns[d] = per;
  fixDrift(easyRuns, otherDays, remaining);

  // One quality day in build/peak when there's a race goal (Thursday by default).
  const qualityDay =
    goalDistanceKm != null && !recovery && (phase === "build" || phase === "peak")
      ? otherDays.includes("Thu")
        ? "Thu"
        : otherDays[otherDays.length - 1]
      : null;

  const easyKind: RunKind = recovery ? "recovery" : "easy";

  const runs: PlannedRun[] = [];
  for (const day of WEEK_DAYS) {
    if (day === longDay) {
      runs.push({ day, kind: "long", minutes: longMin, note: longRunNote(longMin, easyCeiling) });
    } else if (runDays.includes(day)) {
      const min = easyRuns[day] ?? 0;
      if (day === qualityDay) {
        runs.push({ day, kind: "quality", minutes: min, note: qualityNote(phase, goalDistanceKm) });
      } else {
        runs.push({ day, kind: easyKind, minutes: min, note: `Easy — keep HR under ${easyCeiling} bpm.` });
      }
    } else {
      runs.push({ day, kind: "rest", minutes: 0, note: "Rest." });
    }
  }
  return runs;
}

/** Distribute rounding remainder onto the first day so the week sums exactly. */
function fixDrift(map: Record<string, number>, days: string[], target: number): void {
  if (days.length === 0) return;
  const sum = days.reduce((s, d) => s + (map[d] ?? 0), 0);
  const drift = round5(target - sum);
  if (drift !== 0) map[days[0]!] = Math.max(0, (map[days[0]!] ?? 0) + drift);
}

function longRunNote(min: number, easyCeiling: number): string {
  const walk = min >= 150 ? " Walk breaks fine — it's time on feet, not a test." : "";
  return `Long run — easy, under ${easyCeiling} bpm.${walk}`;
}

function qualityNote(phase: Phase, d: number | null): string {
  if (d == null) return "Optional strides.";
  if (d <= 12) return phase === "peak" ? "Short reps near 5k effort." : "Strides / short pickups.";
  if (d <= 25) return "Tempo / threshold segments by effort.";
  return phase === "peak"
    ? "Goal-pace segments — rehearse race rhythm and restraint."
    : "Steady / light tempo by effort.";
}

// ---------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------

function round5(n: number): number {
  return Math.round(n / 5) * 5;
}
function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

// ---------------------------------------------------------------------------
// Built-in example inputs (synthetic — also the seeds for the worked examples)
// ---------------------------------------------------------------------------

export const EXAMPLES: Record<string, PlanInputs> = {
  base: {
    startDate: "2026-01-05",
    goalRace: null,
    weeklyTimeCapHours: 5,
    daysPerWeek: 4,
    currentWeeklyHours: 2.5,
    currentLongRunMin: 50,
    zones: { method: "maf", age: 40 },
    blockWeeks: 12,
  },
  "5k": {
    startDate: "2026-01-05",
    goalRace: { distanceKm: 5, date: "2026-04-05", label: "Spring 5k" },
    weeklyTimeCapHours: 5,
    daysPerWeek: 4,
    currentWeeklyHours: 3,
    currentLongRunMin: 60,
    recentEffort: { distanceKm: 5, timeSec: 27 * 60 },
    zones: { method: "karvonen", maxHr: 188, restHr: 60 },
  },
  marathon: {
    startDate: "2026-01-05",
    goalRace: { distanceKm: 42.195, date: "2026-06-07", label: "Goal Marathon" },
    weeklyTimeCapHours: 7,
    daysPerWeek: 5,
    currentWeeklyHours: 3.5,
    currentLongRunMin: 70,
    recentEffort: { distanceKm: 21.0975, timeSec: 1 * 3600 + 58 * 60 },
    zones: { method: "lthr", lthr: 168 },
  },
};

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function isPlanInputs(v: unknown): v is PlanInputs {
  return !!v && typeof v === "object" && "zones" in v && "startDate" in v;
}

function main(): void {
  const argv = process.argv.slice(2);
  const exampleName = getFlag(argv, "--example");
  const inputsPath = getFlag(argv, "--inputs");
  const outPath = getFlag(argv, "--out");

  let inputs: PlanInputs;
  if (inputsPath) {
    inputs = parseJson<PlanInputs>(readFileSync(inputsPath, "utf8"), inputsPath, isPlanInputs);
  } else if (exampleName) {
    const ex = EXAMPLES[exampleName];
    if (!ex) {
      throw new CliError(`Unknown example "${exampleName}". Options: ${Object.keys(EXAMPLES).join(", ")}`);
    }
    inputs = ex;
  } else {
    throw new CliError(
      [
        "Usage:",
        "  plan-gen --example <base|5k|marathon> [--out plan.yaml]",
        "  plan-gen --inputs <inputs.json> [--out plan.yaml]",
      ].join("\n"),
    );
  }

  const plan = generatePlan(inputs);

  // Preserve any agent/athlete overrides already in the target file (floor/ceiling contract).
  let preserved = 0;
  if (outPath && existsSync(outPath)) {
    const prev = parse(readFileSync(outPath, "utf8")) as Plan | undefined;
    if (prev?.overrides?.length) {
      plan.overrides = prev.overrides;
      preserved = prev.overrides.length;
    }
  }

  const yaml = stringify(plan, { lineWidth: 0 });

  if (outPath) {
    writeFileSync(outPath, yaml);
    const r = plan.meta.predictedRaceTimeSec
      ? ` · Riegel race prediction ${fmtDuration(plan.meta.predictedRaceTimeSec)}`
      : "";
    const o = preserved ? ` · preserved ${preserved} override(s)` : "";
    console.error(`Wrote ${outPath} — ${plan.weeks.length} weeks${r}${o}.`);
  } else {
    process.stdout.write(yaml);
  }
}

runAsScript(import.meta.url, main);
