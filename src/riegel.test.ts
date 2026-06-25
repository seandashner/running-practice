import { test } from "node:test";
import assert from "node:assert/strict";
import { predictTimeSec, predictPaceSecPerKm } from "./riegel.ts";

test("same distance predicts the same time", () => {
  assert.equal(predictTimeSec(10, 2400, 10), 2400);
});

test("doubling distance scales by 2^1.06", () => {
  const t = predictTimeSec(10, 2400, 20);
  assert.ok(Math.abs(t - 2400 * 2 ** 1.06) < 1e-6, `got ${t}`);
});

test("longer target predicts a longer time (monotonic)", () => {
  assert.ok(predictTimeSec(5, 1500, 10) > 1500);
  assert.ok(predictTimeSec(5, 1500, 42.195) > predictTimeSec(5, 1500, 21.0975));
});

test("pace is time over distance", () => {
  const d = 21.0975;
  assert.equal(predictPaceSecPerKm(10, 2400, d), predictTimeSec(10, 2400, d) / d);
});

test("non-positive inputs throw", () => {
  assert.throws(() => predictTimeSec(0, 100, 10));
  assert.throws(() => predictTimeSec(10, -1, 10));
  assert.throws(() => predictTimeSec(10, 100, 0));
});
