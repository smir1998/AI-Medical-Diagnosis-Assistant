export const assets = {
  ortho: { file: "dinov2-small.onnx", bytes: 88532934, sha256: "f22797eabf810a75e41de68d378541ebea372122b25c4ce3ef25ff618250c20a" },
  chest: { file: "xrv-densenet121-all.onnx", bytes: 28306349, sha256: "fd1335460549e020d9e4f07b8b6b868fc3c24ad928bf3f7eef047dd108a7494e" },
  bones: { file: "fracatlas-fracture-int8.onnx", bytes: 33948860, sha256: "01cd35e3efba5596e045c8cb28246cffd165b734933547d2e5aecc9c173565d8" },
  wrist: { file: "wrist-yolov7-fp16.onnx", bytes: 73220823, sha256: "7688d5b70057a12dc90e902924e37274187da338d8b684272ad7763d82b6e3e2" },
} as const;

export type ModelKey = keyof typeof assets;
export type Prediction = Record<string, { data: Float32Array; dims: readonly number[] }>;
export type RunOptions = { signal: AbortSignal; progress: (message: string) => void };
export type WorkerRequest = { url: string; model: ModelKey; pixels: Float32Array };
export type WorkerReply = { progress: string } | { error: string } | { output: Prediction };
