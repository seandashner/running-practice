import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { generatePlan, EXAMPLES } from "./plan-gen.ts";
import { ROOT } from "./lib.ts";
import type { Plan, PlanInputs } from "./types.ts";

const weekMinutes = (plan: Plan, i: number) =>
  plan.weeks[i]!.runs.reduce((s, r) => s + r.minutes, 0);

function longRunAbsCap(inputs: PlanInputs): number {
  const d = inputs.goalRace?.distanceKm ?? 0;
  if (d > 25) return 180;
  if (d > 12) return 120;
  if (d > 0) return 90;
  return Math.min(120, Math.round(inputs.weeklyTimeCapHours * 60 * 0.5));
}

// A spread of inputs beyond the three examples, to exercise edge shapes.
const CASES: Record<string, PlanInputs> = {
  ...EXAMPLES,
  "short-race": {
    startDate: "2026-01-05",
    goalRace: { distanceKm: 10, date: "2026-02-23", label: "7-wk 10k" }, // ~7 weeks
    weeklyTimeCapHours: 4,
    daysPerWeek: 3,
    currentWeeklyHours: 2,
    currentLongRunMin: 40,
    zones: { method: "pct_hrmax", maxHr: 190 },
  },
  "days-clamped": {
    startDate: "2026-01-05",
    goalRace: null,
    weeklyTimeCapHours: 8,
    daysPerWeek: 9, // must clamp to 6 → ≥1 rest day survives
    currentWeeklyHours: 5,
    currentLongRunMin: 90,
    zones: { method: "maf", age: 35 },
    blockWeeks: 8,
  },
};

for (const [name, inputs] of Object.entries(CASES)) {
  test(`invariants — ${name}`, () => {
    const plan = generatePlan(inputs);
    const capMin = Math.round(inputs.weeklyTimeCapHours * 60);
    const absCap = longRunAbsCap(inputs);

    assert.equal(plan.weeks.length, plan.meta.weeks, "week count matches meta");

    let lastBuild: number | null = null;
    for (let i = 0; i < plan.weeks.length; i++) {
      const w = plan.weeks[i]!;
      const total = weekMinutes(plan, i);

      // ≥1 rest day every week
      assert.ok(w.runs.some((r) => r.kind === "rest"), `wk${w.week}: has a rest day`);

      // hard time cap (allow small per-day rounding slack)
      assert.ok(total <= capMin + 5, `wk${w.week}: ${total}min within cap ${capMin}`);

      // long run within its absolute cap and within the week
      assert.ok(w.longRunMin <= absCap, `wk${w.week}: long ${w.longRunMin} ≤ cap ${absCap}`);
      assert.ok(w.longRunMin <= total, `wk${w.week}: long ≤ week total`);

      // recovery flag lands every 4th non-taper week
      if ((i + 1) % 4 === 0 && w.phase !== "taper") {
        assert.equal(w.recovery, true, `wk${w.week}: should be a recovery week`);
      }

      // ≤10%/week ramp between consecutive non-recovery, non-taper weeks
      if (!w.recovery && w.phase !== "taper") {
        if (lastBuild !== null) {
          assert.ok(total <= lastBuild * 1.1 + 5, `wk${w.week}: ramp ${lastBuild}→${total} ≤ 10%`);
        }
        lastBuild = total;
      }
    }

    if (inputs.goalRace) {
      const taperWeeks = plan.weeks.filter((w) => w.phase === "taper").length;
      if (plan.weeks.length >= 8) assert.ok(taperWeeks >= 2, "≥2-week taper for races ≥8 weeks");
      // taper sits at the end
      const lastPhase = plan.weeks[plan.weeks.length - 1]!.phase;
      assert.equal(lastPhase, "taper", "final week is taper");
    } else {
      assert.ok(plan.weeks.every((w) => w.phase === "base"), "no race → all base");
    }
  });
}

test("days-per-week clamps to ≤6 so a rest day always survives", () => {
  const plan = generatePlan(CASES["days-clamped"]!);
  for (const w of plan.weeks) {
    const restDays = w.runs.filter((r) => r.kind === "rest").length;
    assert.ok(restDays >= 1, `wk${w.week}: ${restDays} rest days`);
  }
});

test("marathon example is a 21-week build with a 3-week taper", () => {
  const plan = generatePlan(EXAMPLES["marathon"]!);
  assert.equal(plan.weeks.length, 21);
  assert.equal(plan.weeks.filter((w) => w.phase === "taper").length, 3);
});

// Golden snapshots: the committed example plans must equal a fresh generation.
for (const name of Object.keys(EXAMPLES)) {
  test(`golden plan — ${name}`, () => {
    const committed = parse(readFileSync(join(ROOT, "examples", name, "plan.yaml"), "utf8"));
    const fresh = JSON.parse(JSON.stringify(generatePlan(EXAMPLES[name]!)));
    assert.deepEqual(fresh, committed);
  });
}
