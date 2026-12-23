import * as ort from "onnxruntime-web/wasm";
import { assets, type ModelKey, type Prediction, type WorkerReply, type WorkerRequest } from "./modelTypes";

ort.env.wasm.numThreads = 1;
ort.env.logLevel = "error";
let session: ort.InferenceSession | undefined;
const send = (reply: WorkerReply) => self.postMessage(reply);

async function load(model: ModelKey, url: string) {
  const asset = assets[model];
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Model download failed (HTTP ${response.status}). Please retry.`);
  const reader = response.body.getReader();
  const bytes = new Uint8Array(asset.bytes);
  let offset = 0;
  let percent = -1;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (offset + value.length > bytes.length) throw new Error("Unexpected model size. Refresh the page and retry.");
    bytes.set(value, offset);
    offset += value.length;
    const next = Math.floor(100 * offset / bytes.length);
    if (next !== percent) send({ progress: `Downloading model ${next}%` });
    percent = next;
  }
  send({ progress: "Checking model file…" });
  if (offset !== bytes.length) throw new Error("The model download was incomplete. Please retry.");
  if (!self.crypto.subtle) throw new Error("Model verification requires HTTPS or localhost.");
  const digest = new Uint8Array(await self.crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(digest, n => n.toString(16).padStart(2, "0")).join("") !== asset.sha256) {
    throw new Error("Model verification failed. Refresh the page and retry.");
  }
  return ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
}

// A worker only handles one model. Terminating it also cancels a download or running WASM call.
self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const { model, url, pixels } = data;
  try {
    session ??= await load(model, url);
    send({ progress: "Analyzing pixels…" });
    const size = model === "wrist" ? 640 : model === "bones" ? 384 : 224;
    const tensor = new ort.Tensor("float32", pixels, [1, model === "chest" ? 1 : 3, size, size]);
    const input = model === "wrist" ? "images" : model === "ortho" ? "pixel_values" : "image";
    const result = await session.run({ [input]: tensor });
    const output: Prediction = {};
    for (const [name, value] of Object.entries(result)) {
      if (value.type !== "float32" || !(value.data instanceof Float32Array) || !value.data.every(Number.isFinite)) {
        throw new Error("The model returned invalid values. No result was recorded.");
      }
      output[name] = { data: value.data, dims: value.dims };
    }
    send({ output });
    tensor.dispose();
    for (const value of Object.values(result)) value.dispose();
  } catch (error) {
    send({ error: error instanceof Error ? error.message : "Model execution failed. Please retry." });
  }
};
