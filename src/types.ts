// Running Practice — core types.
//
// The single seam the whole product hangs off is `Activity`: every data
// source (screenshot, Intervals.icu, an import) maps to this one shape, so the
// coaching read never sees a source's raw form. Fewer fields just means the
// read degrades gracefully (see ADR-0004 in the design notes / README).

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
  method: ZoneMethod;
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

export interface Plan {
  meta: {
    generatedFrom: "running-practice plan-gen";
    startDate: string;
    goalRace: GoalRace | null;
    weeks: number;
    zoneMethod: ZoneMethod;
    easyCeilingHr: number;
    weeklyTimeCapHours: number;
    /** Riegel prediction for the goal race, if a recent effort was given. */
    predictedRaceTimeSec?: number;
    disclaimer: string;
  };
  weeks: PlanWeek[];
}
