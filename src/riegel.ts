// Riegel race-time prediction — a public formula, not anyone's copyrighted table.
//
//   T2 = T1 * (D2 / D1) ^ 1.06
//
// Predict the time for a target distance from a known recent effort. The 1.06
// fatigue exponent is Pete Riegel's published value (a fact/method, freely
// usable). Accurate-ish for efforts within a few-fold distance range; it
// flatters short→marathon extrapolations, which the coaching layer knows to
// discount — the engine is rarely the marathon limiter.

const RIEGEL_EXPONENT = 1.06;

export function predictTimeSec(
  knownDistanceKm: number,
  knownTimeSec: number,
  targetDistanceKm: number,
): number {
  if (knownDistanceKm <= 0 || knownTimeSec <= 0 || targetDistanceKm <= 0) {
    throw new Error("Riegel inputs must be positive.");
  }
  return knownTimeSec * (targetDistanceKm / knownDistanceKm) ** RIEGEL_EXPONENT;
}

/** Predicted average pace (sec/km) for a target distance from a known effort. */
export function predictPaceSecPerKm(
  knownDistanceKm: number,
  knownTimeSec: number,
  targetDistanceKm: number,
): number {
  return predictTimeSec(knownDistanceKm, knownTimeSec, targetDistanceKm) / targetDistanceKm;
}

export function formatDuration(totalSec: number): string {
  const sec = Math.round(totalSec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function formatPace(secPerKm: number): string {
  return `${formatDuration(secPerKm)}/km`;
}
