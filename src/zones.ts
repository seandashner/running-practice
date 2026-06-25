// Zone derivation — the athlete picks the method at onboarding; the ruleset does
// not hardcode one doctrine. Methods live in a registry keyed by name, so a fork
// can drop in a new one with `registerZoneStrategy` without editing this file.
//
// Every built-in is public math: Maffetone's 180-formula, Karvonen heart-rate
// reserve, simple %HRmax, and generic %-of-threshold bands. None reproduce a
// named author's copyrighted zone table — the band edges below are round,
// generic, and ours.

import { CliError } from "./cli.ts";
import type { Zones, ZoneInputs } from "./types.ts";

/** A pluggable zone-derivation strategy. */
export type ZoneStrategy = (z: ZoneInputs) => Zones;

const ZONE_METHODS: Record<string, ZoneStrategy> = {
  maf,
  karvonen,
  pct_hrmax: pctHrmax,
  lthr,
};

/** Register (or override) a zone method by name. The seam for forks. */
export function registerZoneStrategy(name: string, fn: ZoneStrategy): void {
  ZONE_METHODS[name] = fn;
}

/** Names of all registered methods. */
export function zoneMethods(): string[] {
  return Object.keys(ZONE_METHODS);
}

export function deriveZones(z: ZoneInputs): Zones {
  const fn = ZONE_METHODS[z.method];
  if (!fn) {
    throw new CliError(`Unknown zone method "${z.method}". Available: ${zoneMethods().join(", ")}`);
  }
  return fn(z);
}

/**
 * Maffetone 180-formula. Aerobic ceiling = (180 − age) + health adjustment.
 * The "MAF range" trains in the ~10 bpm band just under that ceiling. No HR
 * device math needed — the clueless-default method.
 */
function maf(z: ZoneInputs): Zones {
  if (z.age == null) throw new CliError("MAF needs age.");
  const adj = z.mafAdjustment ?? 0;
  const ceiling = 180 - z.age + adj;
  return {
    method: "maf",
    easyCeilingHr: ceiling,
    bands: [
      { name: "MAF range", lowHr: ceiling - 10, highHr: ceiling },
      { name: "Above MAF (not easy)", lowHr: ceiling + 1, highHr: ceiling + 25 },
    ],
    derivation: `MAF 180-formula: 180 − ${z.age}${fmtAdj(adj)} = ${ceiling} bpm aerobic ceiling.`,
  };
}

/**
 * Karvonen heart-rate reserve. target = restHr + frac·(maxHr − restHr).
 * Easy aerobic running stays at or below ~75% HRR.
 */
function karvonen(z: ZoneInputs): Zones {
  if (z.maxHr == null || z.restHr == null) throw new CliError("Karvonen needs maxHr and restHr.");
  const hrr = z.maxHr - z.restHr;
  const at = (frac: number) => Math.round(z.restHr! + frac * hrr);
  const easyCeiling = at(0.75);
  return {
    method: "karvonen",
    easyCeilingHr: easyCeiling,
    bands: [
      { name: "Recovery (<60% HRR)", lowHr: z.restHr, highHr: at(0.6) },
      { name: "Easy aerobic (60–75%)", lowHr: at(0.6), highHr: at(0.75) },
      { name: "Moderate (75–85%)", lowHr: at(0.75), highHr: at(0.85) },
      { name: "Threshold (85–92%)", lowHr: at(0.85), highHr: at(0.92) },
      { name: "VO2 (>92%)", lowHr: at(0.92), highHr: z.maxHr },
    ],
    derivation: `Karvonen HRR: rest ${z.restHr}, max ${z.maxHr}, reserve ${hrr}. Easy ceiling = 75% HRR.`,
  };
}

/** Simple percentage of max HR. Easy aerobic running stays under ~78% HRmax. */
function pctHrmax(z: ZoneInputs): Zones {
  if (z.maxHr == null) throw new CliError("%HRmax needs maxHr.");
  const at = (frac: number) => Math.round(frac * z.maxHr!);
  const easyCeiling = at(0.78);
  return {
    method: "pct_hrmax",
    easyCeilingHr: easyCeiling,
    bands: [
      { name: "Recovery (<70%)", lowHr: at(0.5), highHr: at(0.7) },
      { name: "Easy aerobic (70–78%)", lowHr: at(0.7), highHr: at(0.78) },
      { name: "Moderate (78–87%)", lowHr: at(0.78), highHr: at(0.87) },
      { name: "Threshold (87–92%)", lowHr: at(0.87), highHr: at(0.92) },
      { name: "VO2 (>92%)", lowHr: at(0.92), highHr: z.maxHr },
    ],
    derivation: `%HRmax: max ${z.maxHr}. Easy ceiling = 78% HRmax.`,
  };
}

/**
 * LTHR-anchored, %-of-threshold. Threshold HR = 100%. Easy aerobic running
 * stays under ~85% of LTHR. Band edges are generic round numbers, not a named
 * author's table.
 */
function lthr(z: ZoneInputs): Zones {
  if (z.lthr == null) throw new CliError("LTHR method needs lthr.");
  const at = (frac: number) => Math.round(frac * z.lthr!);
  const easyCeiling = at(0.85);
  return {
    method: "lthr",
    easyCeilingHr: easyCeiling,
    bands: [
      { name: "Recovery (<80% LTHR)", lowHr: at(0.6), highHr: at(0.8) },
      { name: "Easy aerobic (80–85%)", lowHr: at(0.8), highHr: at(0.85) },
      { name: "Moderate / gray (85–95%)", lowHr: at(0.85), highHr: at(0.95) },
      { name: "Threshold (95–102%)", lowHr: at(0.95), highHr: at(1.02) },
      { name: "Above threshold (>102%)", lowHr: at(1.02), highHr: at(1.1) },
    ],
    derivation: `LTHR-anchored: threshold ${z.lthr} = 100%. Easy ceiling = 85% LTHR.`,
  };
}

function fmtAdj(adj: number): string {
  if (adj === 0) return "";
  return adj > 0 ? ` + ${adj}` : ` − ${Math.abs(adj)}`;
}
