import calibration from "../data/fractureCalibration.json" with { type: "json" };

export type BoneRegion = "hand" | "leg";

export function adjustedFractureScore(logit: number, region: BoneRegion) {
  if (!Number.isFinite(logit)) throw new Error("The model returned an invalid fracture score.");
  const { slope, intercept } = calibration[region];
  const score = 1 / (1 + Math.exp(-(logit * slope + intercept)));
  const summary = score >= calibration.high
    ? "Strong fracture signal. The model can flag normal anatomy."
    : score >= calibration.low
      ? "Inconclusive. The score is in the middle range and cannot establish a finding."
      : "Low fracture signal. This cannot rule out a fracture.";
  return { score, summary };
}

// Keep the displayed value on the same side of each boundary as the full-precision score.
export function displayFractureScore(score: number) {
  const rounded = (score * 100).toFixed(1);
  for (const boundary of [calibration.low, calibration.high]) {
    if (score < boundary && Number(rounded) >= boundary * 100) return "<" + rounded;
  }
  return rounded;
}
