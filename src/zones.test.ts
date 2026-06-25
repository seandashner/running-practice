import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveZones, registerZoneStrategy, zoneMethods } from "./zones.ts";

test("MAF ceiling = 180 − age (+ adjustment)", () => {
  assert.equal(deriveZones({ method: "maf", age: 40 }).easyCeilingHr, 140);
  assert.equal(deriveZones({ method: "maf", age: 40, mafAdjustment: -10 }).easyCeilingHr, 130);
});

test("Karvonen easy ceiling = 75% of heart-rate reserve", () => {
  // rest 60, max 188 → 60 + 0.75*128 = 156
  assert.equal(deriveZones({ method: "karvonen", maxHr: 188, restHr: 60 }).easyCeilingHr, 156);
});

test("%HRmax easy ceiling = 78% of max", () => {
  assert.equal(deriveZones({ method: "pct_hrmax", maxHr: 190 }).easyCeilingHr, Math.round(0.78 * 190));
});

test("LTHR easy ceiling = 85% of threshold", () => {
  assert.equal(deriveZones({ method: "lthr", lthr: 168 }).easyCeilingHr, Math.round(0.85 * 168));
});

test("missing required params throw", () => {
  assert.throws(() => deriveZones({ method: "maf" }));
  assert.throws(() => deriveZones({ method: "karvonen", maxHr: 180 }));
  assert.throws(() => deriveZones({ method: "lthr" }));
});

test("unknown method throws", () => {
  // @ts-expect-error — exercising the runtime guard
  assert.throws(() => deriveZones({ method: "nonsense" }));
});

test("registry accepts a forked method", () => {
  registerZoneStrategy("flat150", () => ({
    method: "flat150",
    easyCeilingHr: 150,
    bands: [{ name: "easy", lowHr: 120, highHr: 150 }],
    derivation: "test",
  }));
  assert.ok(zoneMethods().includes("flat150"));
  // @ts-expect-error — method is a forked string, not in the built-in union
  assert.equal(deriveZones({ method: "flat150" }).easyCeilingHr, 150);
});
