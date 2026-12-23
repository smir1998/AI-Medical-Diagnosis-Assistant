import { adjustedFractureScore, type BoneRegion } from "./fractureScores";
import { runModel } from "./modelRunner";
import type { RunOptions } from "./modelTypes";
import { decodeImage, grayscale, normalizedRgb, resizeHorizontal, resizeVertical } from "./xrayPixels";
import { applyOrthoHead, type OrthoRegion } from "./orthoHeads";
import { wristBoxes, wristPixels, type WristBox } from "./wrist";

export const FRACTURE_MODEL_CARD = "https://huggingface.co/akinchanJain7/fracture-detection-model";
export const FRACTURE_CAM_SIZE = 12;
export const BONE_SIZE = 384;
export type Region = BoneRegion | "wrist" | OrthoRegion;

export type FractureModelResult = {
  modelId: string;
  summary: string;
} & (
  | { region: "wrist"; boxes: WristBox[] }
  | ReturnType<typeof applyOrthoHead>
  | { region: BoneRegion; score: number; camMap: number[] }
);

export function boneGeometry(width: number, height: number) {
  const scale = BONE_SIZE / Math.max(width, height);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  return { w, h, left: Math.floor((BONE_SIZE - w) / 2), top: Math.floor((BONE_SIZE - h) / 2) };
}

function bonePixels(rgba: Uint8ClampedArray, width: number, height: number) {
  const { w, h, left, top } = boneGeometry(width, height);
  const pixels = resizeVertical(resizeHorizontal(grayscale(rgba), width, height, w), w, height, h);
  const plane = BONE_SIZE ** 2;
  const square = new Uint8Array(plane);
  for (let y = 0; y < h; y++) {
    square.set(pixels.subarray(y * w, (y + 1) * w), (y + top) * BONE_SIZE + left);
  }
  return normalizedRgb(square);
}

export async function scoreOrthopedicXray(dataUrl: string, region: Region, options: RunOptions): Promise<FractureModelResult> {
  const { rgba, width, height } = await decodeImage(dataUrl);
  if (region === "adultWrist" || region === "hip" || region === "shoulder") {
    const rows = resizeHorizontal(grayscale(rgba), width, height, 224);
    const pixels = normalizedRgb(resizeVertical(rows, 224, height, 224));
    const output = await runModel("ortho", pixels, options);
    return applyOrthoHead(region, output.last_hidden_state);
  }
  if (region === "wrist") {
    const output = await runModel("wrist", wristPixels(rgba, width, height), options);
    const boxes = wristBoxes(output.detections);
    return {
      region,
      boxes,
      modelId: "YOLOv7-P6 · GRAZPEDWRI-DX",
      summary: boxes.length
        ? `The detector marked ${boxes.length} possible fracture ${boxes.length === 1 ? "region" : "regions"} for review. False alarms are possible.`
        : "No fracture region exceeded the display threshold. A fracture can still be present.",
    };
  }
  const output = await runModel("bones", bonePixels(rgba, width, height), options);
  const logit = output.logit?.data;
  const cam = output.cam?.data;
  if (logit?.length !== 1 || cam?.length !== FRACTURE_CAM_SIZE ** 2 || !cam.every(v => v >= 0 && v <= 1)) {
    throw new Error("Unexpected fracture model output. No result was recorded.");
  }
  return {
    region,
    ...adjustedFractureScore(logit[0], region),
    camMap: Array.from(cam),
    modelId: `ConvNeXt-Tiny · FracAtlas · ${region} adjustment v1`,
  };
}
