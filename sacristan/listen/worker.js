// Sacristan's listener: writes down the words of a recording, on this computer. Nothing is uploaded.
// It runs in its own worker so the page stays quick. The engine beside it (transformers.min.js and the
// ort-wasm files) is kept here, unchanged, at the version named in README.md; only the speech model itself comes
// from Hugging Face, once, and Chrome keeps it (after that it works with no internet).
// The page asks: hello › load › words (as many times as it likes). Every answer has a type.
import { pipeline, env } from "./transformers.min.js";

env.allowLocalModels = false;
env.backends.onnx.wasm.wasmPaths = new URL("./", import.meta.url).href;   // the engine beside this file, never a CDN
env.backends.onnx.wasm.numThreads = 1;   // a page without cross-origin isolation runs the engine on one thread

// The best model this computer can run: the large one on the graphics chip, a small one on the processor otherwise.
const MODELS = {
  gpu: { id: "onnx-community/whisper-large-v3-turbo", device: "webgpu", dtype: "q4f16", name: "Whisper large-v3-turbo", mb: 560 },
  cpu: { id: "Xenova/whisper-base", device: "wasm", dtype: { encoder_model: "fp32", decoder_model_merged: "q8" }, name: "Whisper base", mb: 120 },
};
let asr = null, model = null;

async function gpuKind() {
  try {
    if (!navigator.gpu) return "";
    const a = await navigator.gpu.requestAdapter();
    return a && a.features && a.features.has("shader-f16") ? "gpu" : "";
  } catch (e) { return ""; }
}

self.onmessage = async (e) => {
  const m = e.data || {};
  try {
    if (m.type === "hello") {
      const kind = (await gpuKind()) || "cpu";
      self.postMessage({ type: "hello", kind, name: MODELS[kind].name, mb: MODELS[kind].mb });
    } else if (m.type === "load") {
      const kind = m.kind === "gpu" ? "gpu" : "cpu", M = MODELS[kind], files = {};
      asr = await pipeline("automatic-speech-recognition", M.id, {
        device: M.device, dtype: M.dtype,
        progress_callback: (p) => {
          if (p.status !== "progress" || !p.file) return;
          files[p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
          let loaded = 0, total = 0; for (const f of Object.values(files)) { loaded += f.loaded; total += f.total; }
          self.postMessage({ type: "progress", loaded, total });
        },
      });
      model = M;
      self.postMessage({ type: "ready", kind, name: M.name });
    } else if (m.type === "words") {
      if (!asr) throw new Error("The listener isn't loaded yet.");
      const out = await asr(m.audio, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: true, language: m.language || "en", task: "transcribe" });
      self.postMessage({ type: "words", id: m.id, chunks: (out && out.chunks) || [{ timestamp: [0, null], text: (out && out.text) || "" }] });
    }
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, during: m.type, message: (err && err.message) || String(err) });
  }
};
self.postMessage({ type: "up" });
