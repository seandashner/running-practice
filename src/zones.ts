// Zone derivation — the athlete picks the method at onboarding; the ruleset
// does not hardcode one doctrine (ADR-0001). Every method here is public math:
// Maffetone's 180-formula, Karvonen heart-rate reserve, simple %HRmax, and
// generic %-of-threshold bands. None reproduce a named author's copyrighted
// zone *table* — the band edges below are round, generic, and ours.

import type { Zones, ZoneInputs } from "./types.ts";

export function deriveZones(z: ZoneInputs): Zones {
  switch (z.method) {
    case "maf":
      return maf(z);
    case "karvonen":
      return karvonen(z);
    case "pct_hrmax":
      return pctHrmax(z);
    case "lthr":
      return lthr(z);
  }
}

/**
 * Maffetone 180-formula. Aerobic ceiling = (180 − age) + health adjustment.
 * The "MAF range" trains in the ~10 bpm band just under that ceiling. No HR
 * device math needed — the clueless-default method.
 */
function maf(z: ZoneInputs): Zones {
  if (z.age == null) throw new Error("MAF needs age.");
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
  if (z.maxHr == null || z.restHr == null) throw new Error("Karvonen needs maxHr and restHr.");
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
  if (z.maxHr == null) throw new Error("%HRmax needs maxHr.");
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
  if (z.lthr == null) throw new Error("LTHR method needs lthr.");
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
