import heads from "../data/orthoHeads.json" with { type: "json" };

export type OrthoRegion = "adultWrist" | "hip" | "shoulder";
export const ORTHO_REPORT = "https://github.com/smir1998/AI-Medical-Diagnosis-Assistant/blob/main/docs/orthopedics.md";
export const GRID = 16;
export const WRIST_LIMIT = "At the 50/100 research cutoff, this model missed all five fracture-positive films in a small test of 18–19-year-olds.";
export const SHOULDER_LIMIT = "This model missed all 10 fracture-positive films in a separate dataset.";
const CHANNELS = 384;
const CELLS = GRID * GRID;

export function ageWarning(study: string, age?: number) {
  if (age === undefined) return "";
  if (study === "wrist" && age >= 18) return "The active chart is for an adult. Select Adult wrist to use the research classifier.";
  if (age < 18 && study === "adultWrist") return "The active chart is for a child. Select Pediatric wrist for the pediatric detector.";
  if (age < 18 && (study === "hip" || study === "shoulder")) return "This research mode is for adult studies only.";
  return "";
}

export function applyOrthoHead(region: OrthoRegion, tensor?: { data: Float32Array; dims: readonly number[] }) {
  const head = heads[region];
  if (!tensor || tensor.dims.join(",") !== "1,257,384" || tensor.data.length !== (CELLS + 1) * CHANNELS
    || !tensor.data.every(Number.isFinite) || head.weights.length !== (region === "shoulder" ? CHANNELS : CHANNELS * 2)
    || !head.weights.every(Number.isFinite) || !Number.isFinite(head.bias)) {
    throw new Error("Unexpected orthopedic model output. No result was recorded.");
  }
  const dot = (token: number, offset: number) => {
    let value = 0;
    for (let i = 0; i < CHANNELS; i++) {
      value += tensor.data[token * CHANNELS + i] * head.weights[offset + i];
    }
    return value;
  };
  if (region === "shoulder") {
    const { floor, ceiling } = heads.shoulder;
    if (!(ceiling > floor)) throw new Error("Invalid localization limits.");
    const values = Array.from({ length: CELLS }, (_, i) => dot(i + 1, 0) + head.bias);
    const shown = Math.max(...values) > floor;
    return {
      region,
      modelId: "DINOv2-S · Shoulder localization v1",
      camMap: values.map(v => v > floor ? Math.min(1, 0.25 + 0.75 * (v - floor) / (ceiling - floor)) : 0),
      summary: (shown ? "Experimental region map available." : "No region reached the map threshold.")
        + " " + SHOULDER_LIMIT + " It cannot determine whether a fracture is present.",
    } as const;
  }
  // The image head uses the global token and the mean of all patch tokens.
  // Only the patch contribution can be mapped back to the image grid.
  const patches = Array.from({ length: CELLS }, (_, i) => dot(i + 1, CHANNELS));
  const logit = head.bias + dot(0, 0) + patches.reduce((sum, v) => sum + v, 0) / CELLS;
  const score = 1 / (1 + Math.exp(-logit));
  const max = Math.max(...patches);
  const summary = region === "adultWrist"
    ? "Experimental wrist score. " + WRIST_LIMIT + " Most training ages were unavailable."
    : "Research score for femoral neck or intertrochanteric fracture on adult hip films. Other injuries are outside this model’s scope.";
  return {
    region,
    score,
    modelId: region === "adultWrist" ? "DINOv2-S · BoneFract + Graz 18+ v1" : "DINOv2-S · KAUH-HipFX v1",
    summary: summary + " A low score cannot exclude a fracture.",
    camMap: patches.map(v => max > 0 ? Math.max(0, v / max) : 0),
  } as const;
}
