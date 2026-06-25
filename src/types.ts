// Running Practice — core types.
//
// The single seam the whole product hangs off is `Activity`: every data
// source (screenshot, Intervals.icu, an import) maps to this one shape, so the
// coaching read never sees a source's raw form. Fewer fields just means the
// read degrades gracefully. See STORAGE.md for the on-disk contract.

/** Where an Activity came from. Screenshot is the zero-setup floor. */
export type ActivitySource =
  | "screenshot"
  | "intervals"
  | "strava"
  | "apple"
  | "garmin"
  | "manual";

/** The single normalized record every data source maps to. */
export interface Activity {
  /** Stable, source-independent identity (date + distance + duration hash),
   * stamped on save. Used to dedup the same run arriving from two tiers and as
   * the filename stem. Computed by the store — you don't set it by hand. */
  id?: string;
  /** The originating source's own id (e.g. the Intervals.icu numeric id), kept
   * for traceability. Not the dedup key — `id` is. */
  sourceId?: string;
  /** ISO date (YYYY-MM-DD) the activity started, athlete-local. */
  date: string;
  /** ISO datetime (YYYY-MM-DDTHH:MM:SS) athlete-local, when known — used to pick
   * the run's hour for the weather join. Screenshots often won't have it. */
  startTimeLocal?: string;
  /** Free-form sport/run type, e.g. "run", "long run", "workout", "race". */
  type: string;
  source: ActivitySource;

  distanceKm?: number;
  movingTimeSec?: number;

  avgHr?: number;
  maxHr?: number;

  /** Flat pace, seconds per km. */
  paceSecPerKm?: number;
  /** Grade-adjusted pace, seconds per km (preferred for fitness trend). */
  gapSecPerKm?: number;

  /** Seconds spent in each HR zone, index 0 = Z1. Only richer sources have it. */
  hrZoneTimesSec?: number[];
  /** Training load for the session (e.g. HRSS). Only richer sources have it. */
  load?: number;
  /** Average cadence, steps per minute. */
  cadenceSpm?: number;

  /** Conditions at run time. Added by the OPT-IN weather join (src/weather.ts);
   * absent unless the athlete enabled it at onboarding. Dew point is the
   * heat-stress metric the coaching read uses. */
  weather?: {
    dewPointF?: number;
    tempF?: number;
    source?: "open-meteo";
  };

  /** Anything the source exposed that we don't model yet. */
  notes?: string;
}

/**
 * Daily wellness context (RHR, HRV, sleep, training-load state). Like Activity,
 * it's normalized to one shape behind the source seam — a second wellness source
 * maps into this rather than leaking its own field names into the read. Stored
 * keyed by date in month files under data/wellness/.
 */
export interface Wellness {
  /** YYYY-MM-DD. */
  date: string;
  restingHr?: number;
  hrv?: number;
  sleepSecs?: number;
  sleepScore?: number;
  readiness?: number;
  /** Fitness (chronic load). Form = ctl − atl. */
  ctl?: number;
  /** Fatigue (acute load). */
  atl?: number;
  rampRate?: number;
  source: ActivitySource;
}

// ---------------------------------------------------------------------------
// Zones
// ---------------------------------------------------------------------------

/** Zone-derivation method, chosen by the athlete at onboarding (not hardcoded). */
export type ZoneMethod = "maf" | "karvonen" | "pct_hrmax" | "lthr";

export interface ZoneInputs {
  method: ZoneMethod;
  age?: number; // MAF
  maxHr?: number; // karvonen, pct_hrmax
  restHr?: number; // karvonen
  lthr?: number; // lthr
  /**
   * MAF 180-formula health adjustment, in bpm:
   *  +5 advanced, 0 healthy/consistent, -5 returning/illness-prone, -10 recovering.
   */
  mafAdjustment?: number;
}

export interface ZoneBand {
  name: string;
  lowHr: number;
  highHr: number;
}

export interface Zones {
  /** Method name — a built-in ZoneMethod or a fork's registered string. */
  method: string;
  /** The ceiling for genuinely-easy aerobic running. The bulk of work stays under this. */
  easyCeilingHr: number;
  bands: ZoneBand[];
  /** Short human note on how these were derived, surfaced by the agent. */
  derivation: string;
}

// ---------------------------------------------------------------------------
// Plan generation
// ---------------------------------------------------------------------------

export interface GoalRace {
  /** Race distance in km (5 = 5k, 21.0975 = half, 42.195 = marathon). */
  distanceKm: number;
  /** ISO race date (YYYY-MM-DD). */
  date: string;
  label?: string;
}

/** A recent hard effort used for Riegel race prediction (optional). */
export interface RecentEffort {
  distanceKm: number;
  timeSec: number;
}

export interface PlanInputs {
  /** ISO date the plan starts (first Monday). */
  startDate: string;
  /** Optional goal race. Omit/null for an open-ended rolling base. */
  goalRace?: GoalRace | null;

  /** Hard weekly time cap (running) in hours. Never exceeded. */
  weeklyTimeCapHours: number;
  /** Running days per week; clamped to [2, 6] so ≥1 rest day always remains. */
  daysPerWeek: number;

  /** Where the athlete is starting from. */
  currentWeeklyHours: number;
  currentLongRunMin: number;

  /** Optional, improves race-pace notes via Riegel. */
  recentEffort?: RecentEffort | null;

  zones: ZoneInputs;

  /** Rolling-base horizon when there is no goal race. Default 12. */
  blockWeeks?: number;
}

/**
 * The tunable knobs of the deterministic generator, factored out so a fork (or a
 * future premium layer) can supply a different periodization shape without
 * editing the generator. `DEFAULT_PERIODIZATION` in plan-gen.ts reproduces the
 * built-in behavior exactly; omit the arg to get it.
 */
export interface PeriodizationProfile {
  /** Per-week volume ramp ceilings (multipliers), e.g. 1.08 base / 1.10 build. */
  rampBase: number;
  rampBuild: number;
  /** A recovery week every Nth week; volume multiplied by recoveryFactor. */
  recoveryEvery: number;
  recoveryFactor: number;
  /** Running days by days-per-week (clamped to [2,6]); long run pinned to longDay. */
  runDayPatterns: Record<number, string[]>;
  longDay: string;
  /** Long-run growth per training week (min) and absolute caps by race distance (min). */
  longRunGrowthPerWeekMin: number;
  longRunCap: { marathon: number; half: number; short: number };
}

export type RunKind = "easy" | "long" | "quality" | "recovery" | "rest";
export type Phase = "base" | "build" | "peak" | "taper";

export interface PlannedRun {
  day: string; // Mon..Sun
  kind: RunKind;
  minutes: number;
  note?: string;
}

export interface PlanWeek {
  week: number;
  phase: Phase;
  recovery: boolean;
  /** Sum of planned run minutes / 60, rounded — the honest weekly hour label. */
  targetHours: number;
  longRunMin: number;
  runs: PlannedRun[];
}

/**
 * An agent- or athlete-authored change to the generated plan that must SURVIVE
 * regeneration. The deterministic generator owns the skeleton (the floor); these
 * are the personalizations the agent layers on top (the ceiling). `plan-gen`
 * carries any existing `overrides` block forward when it rewrites plan.yaml, so
 * regenerating never clobbers them. This is the contract between floor and ceiling.
 */
export interface PlanOverride {
  /** ISO date the override was made. */
  date: string;
  /** Optional targeting — a week, a day, or plan-wide if both omitted. */
  week?: number;
  day?: string;
  /** What changed and why (the agent writes this in plain language). */
  note: string;
}

export interface Plan {
  meta: {
    generatedFrom: "running-practice plan-gen";
    startDate: string;
    goalRace: GoalRace | null;
    weeks: number;
    zoneMethod: string;
    easyCeilingHr: number;
    weeklyTimeCapHours: number;
    /** Riegel prediction for the goal race, if a recent effort was given. */
    predictedRaceTimeSec?: number;
    disclaimer: string;
  };
  weeks: PlanWeek[];
  /** Personalizations preserved across regeneration. See PlanOverride. */
  overrides?: PlanOverride[];
}
