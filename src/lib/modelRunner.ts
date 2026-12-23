import { assets, type ModelKey, type Prediction, type RunOptions, type WorkerReply, type WorkerRequest } from "./modelTypes";

let idle: { model: ModelKey; worker: Worker } | undefined;

export function runModel(model: ModelKey, pixels: Float32Array, options: RunOptions): Promise<Prediction> {
  return new Promise((resolve, reject) => {
    const { signal, progress } = options;
    signal.throwIfAborted();
    const url = new URL(`${import.meta.env.BASE_URL}models/${assets[model].file}`, document.baseURI).href;
    if (idle && idle.model !== model) {
      idle.worker.terminate();
      idle = undefined;
    }
    const worker = idle?.worker ?? new Worker(new URL("./model.worker.ts", import.meta.url), { type: "module" });
    idle = undefined;
    const cleanup = () => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
    };
    const fail = (error: Error) => {
      cleanup();
      worker.terminate();
      reject(error);
    };
    const cancel = () => fail(new DOMException("Analysis cancelled", "AbortError"));
    const timeout = setTimeout(() => fail(new Error("Analysis timed out. Check your connection and try again.")), 180_000);
    signal.addEventListener("abort", cancel, { once: true });
    worker.onerror = worker.onmessageerror = () => fail(new Error("The analysis worker stopped. Reload the page and try again."));
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if ("progress" in data) return progress(data.progress);
      if ("error" in data) return fail(new Error(data.error));
      cleanup();
      idle?.worker.terminate();
      idle = { model, worker };
      resolve(data.output);
    };
    worker.postMessage({ url, model, pixels } satisfies WorkerRequest, [pixels.buffer]);
  });
}
