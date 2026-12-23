export const WRIST_MODEL_CARD = "https://github.com/mdciri/YOLOv7-Bone-Fracture-Detection";
export const WRIST_SIZE = 640;
export const BOX_THRESHOLD = 0.30;

export interface WristBox {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
}

// Match the reference OpenCV INTER_LINEAR resize, without letterboxing.
// Work on the original decoded pixels to avoid an extra canvas resampling pass.
export function wristPixels(rgba: Uint8ClampedArray, width: number, height: number) {
  const size = WRIST_SIZE;
  const plane = size * size;
  const output = new Float32Array(3 * plane);
  for (let y = 0; y < size; y++) {
    const sy = Math.max(0, (y + 0.5) * height / size - 0.5);
    const y0 = Math.floor(sy);
    const y1 = Math.min(y0 + 1, height - 1);
    const dy = sy - y0;
    for (let x = 0; x < size; x++) {
      const sx = Math.max(0, (x + 0.5) * width / size - 0.5);
      const x0 = Math.floor(sx);
      const x1 = Math.min(x0 + 1, width - 1);
      const dx = sx - x0;
      for (let c = 0; c < 3; c++) {
        const a = rgba[(y0 * width + x0) * 4 + c] * (1 - dx) + rgba[(y0 * width + x1) * 4 + c] * dx;
        const b = rgba[(y1 * width + x0) * 4 + c] * (1 - dx) + rgba[(y1 * width + x1) * 4 + c] * dx;
        output[c * plane + y * size + x] = Math.round(a * (1 - dy) + b * dy) / 255;
      }
    }
  }
  return output;
}

// The released graph has already run NMS. Rows are xyxy, score, class, then eight extra values.
export function wristBoxes(detections?: { dims: readonly number[]; data: Float32Array }) {
  const invalid = () => new Error("Unexpected wrist detector output. No result was recorded.");
  if (!detections) throw invalid();
  const { dims, data } = detections;
  if (dims.length !== 2 || dims[1] !== 14 || dims[0] * 14 !== data.length || !data.every(Number.isFinite)) {
    throw invalid();
  }
  const boxes: WristBox[] = [];
  const clip = (value: number) => Math.max(0, Math.min(1, value / WRIST_SIZE));
  for (let i = 0; i < data.length; i += 14) {
    const score = data[i + 4];
    const label = data[i + 5];
    if (!Number.isInteger(label) || label < 0 || label > 8 || score < 0 || score > 1) throw invalid();
    if (label !== 3 || score <= Math.fround(BOX_THRESHOLD)) continue;
    const x = clip(data[i]);
    const y = clip(data[i + 1]);
    const width = clip(data[i + 2]) - x;
    const height = clip(data[i + 3]) - y;
    if (width <= 0 || height <= 0) throw invalid();
    boxes.push({ x, y, width, height, score });
  }
  return boxes.sort((a, b) => b.score - a.score);
}
