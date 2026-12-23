import { decodeImage, grayscale, resizeHorizontal, resizeVertical } from "./xrayPixels";
import { runModel } from "./modelRunner";
import type { RunOptions } from "./modelTypes";

export const CXR_MODEL_ID = "TorchXRayVision densenet121-res224-all";
export const CXR_MODEL_CARD = "https://mlmed.org/torchxrayvision/models.html";
const MODEL_REVISION = "TorchXRayVision 1.4.0 / upstream v1 weights";
const INPUT_SIZE = 224;
const CAM_SIZE = 7;

export const CHEST_FINDINGS = [
  "Atelectasis",
  "Consolidation",
  "Infiltration",
  "Pneumothorax",
  "Edema",
  "Emphysema",
  "Fibrosis",
  "Effusion",
  "Pneumonia",
  "Pleural thickening",
  "Cardiomegaly",
  "Nodule",
  "Mass",
  "Hernia",
  "Lung lesion",
  "Fracture",
  "Lung opacity",
  "Enlarged cardiomediastinum",
] as const;

export interface CxrFinding {
  name: (typeof CHEST_FINDINGS)[number];
  score: number;
  modelIndex: number;
}

export interface CxrModelResult {
  findings: CxrFinding[];
  camMaps: number[][];
  modelId: string;
  modelRevision: string;
}

/** Center crop to the square framing used for chest radiographs, then bilinear resize. */
function centerCropAndResize(source: Uint8Array, width: number, height: number) {
  const side = Math.min(width, height);
  const left = Math.floor((width - side) / 2);
  const top = Math.floor((height - side) / 2);
  const square = new Uint8Array(side * side);
  for (let y = 0; y < side; y++) {
    square.set(source.subarray((top + y) * width + left, (top + y) * width + left + side), y * side);
  }
  const horizontal = side === INPUT_SIZE ? square : resizeHorizontal(square, side, side, INPUT_SIZE);
  return side === INPUT_SIZE ? horizontal : resizeVertical(horizontal, INPUT_SIZE, side, INPUT_SIZE);
}

/** Score the central square of a frontal chest X-ray. */
export async function scoreFrontalChestXray(dataUrl: string, options: RunOptions): Promise<CxrModelResult> {
  const { rgba, width, height } = await decodeImage(dataUrl);
  const resized = centerCropAndResize(grayscale(rgba), width, height);
  const input = Float32Array.from(resized, (value) => (value / 255) * 2 - 1);
  const output = await runModel("chest", input, options);
  const rawScores = output.scores?.data as ArrayLike<number> | undefined;
  const rawCams = output.cams?.data as ArrayLike<number> | undefined;
  const expectedCams = CHEST_FINDINGS.length * CAM_SIZE * CAM_SIZE;
  if (!rawScores || rawScores.length !== CHEST_FINDINGS.length || !output.scores.data.every(v => v >= 0 && v <= 1) || !rawCams || rawCams.length !== expectedCams) {
    throw new Error("The chest X-ray model returned an unexpected result.");
  }

  const findings = CHEST_FINDINGS.map((name, index) => ({
    name,
    score: Number(rawScores[index]),
    modelIndex: index,
  })).sort((a, b) => b.score - a.score);
  const camMaps = CHEST_FINDINGS.map((_, findingIndex) =>
    Array.from({ length: CAM_SIZE * CAM_SIZE }, (_, cellIndex) =>
      Number(rawCams[findingIndex * CAM_SIZE * CAM_SIZE + cellIndex]),
    ),
  );

  return {
    findings,
    camMaps,
    modelId: CXR_MODEL_ID,
    modelRevision: MODEL_REVISION,
  };
}

export function activationMapDataUrl(cam: number[], camSize = CAM_SIZE, targetSize = INPUT_SIZE) {
  const source = document.createElement("canvas");
  source.width = camSize;
  source.height = camSize;
  const sourceContext = source.getContext("2d");
  if (!sourceContext) throw new Error("This browser could not render the heatmap.");
  const sourcePixels = sourceContext.createImageData(camSize, camSize);
  for (let i = 0; i < camSize * camSize; i++) {
    const strength = Math.max(0, Math.min(1, cam[i] ?? 0));
    const base = i * 4;
    sourcePixels.data[base] = Math.round(255 * Math.min(1, Math.max(0, 1.5 * strength - 0.25)));
    sourcePixels.data[base + 1] = Math.round(255 * Math.min(1, Math.max(0, 1.5 - Math.abs(2 * strength - 1) * 1.5)));
    sourcePixels.data[base + 2] = Math.round(255 * Math.min(1, Math.max(0, 1.1 - 1.7 * strength)));
    sourcePixels.data[base + 3] = Math.round(255 * Math.min(1, Math.max(0, (strength - 0.15) / 0.85)) ** 0.8);
  }
  sourceContext.putImageData(sourcePixels, 0, 0);

  const output = document.createElement("canvas");
  output.width = targetSize;
  output.height = targetSize;
  const context = output.getContext("2d");
  if (!context) throw new Error("This browser could not render the heatmap.");
  context.imageSmoothingEnabled = true;
  context.drawImage(source, 0, 0, targetSize, targetSize);
  return output.toDataURL("image/png");
}
