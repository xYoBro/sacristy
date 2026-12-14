# The listener (kept as is; never edit these files)

Sacristan's Inbox can write down the words of a recording, on the computer, with no upload. These files are the
engine that does it. They are kept here, unchanged, so Sacristan never fetches code from anywhere else. Only the
speech model itself is downloaded, once, the first time; Chrome keeps it after that.

| File | What it is | sha256 |
|---|---|---|
| `transformers.min.js` | Transformers.js 4.3.2 (`@huggingface/transformers`, `dist/transformers.min.js`), Apache-2.0, see `LICENSE-transformers.txt` | `8b5a3171f8876bab2b1820a7d65eb87628e3d30bb5ea85b9dd398e76eb34decb` |
| `ort-wasm-simd-threaded.asyncify.mjs` | ONNX Runtime Web 1.31.0-dev.20260914-8d85527a0 (`onnxruntime-web`, the version Transformers.js 4.3.2 asks for), MIT, by Microsoft | `0966b6105cd936744498aa60df7a22cbd47af3374dbc64a9ab561c08a71e3611` |
| `ort-wasm-simd-threaded.asyncify.wasm` | the same runtime's WebAssembly | `49871f5a4409519797e127440868a6d1923339d9185907f301a5b2a1d90af082` |
| `worker.js` | Sacristan's own small worker that runs it (MIT, like the rest of this repo) | |

The ONNX Runtime package carries no license file of its own; its `package.json` says MIT, and the full text is at
https://github.com/microsoft/onnxruntime/blob/main/LICENSE.

## The models

`worker.js` picks one:

- With WebGPU that can do 16-bit floats (most Macs from 2020 on, in Chrome): `onnx-community/whisper-large-v3-turbo`,
  4-bit weights (`q4f16`), about 560 MB.
- Otherwise: `Xenova/whisper-base` on WebAssembly, about 120 MB. Slower and less exact, but it runs anywhere.

Both are OpenAI's Whisper (MIT), converted to ONNX, fetched from Hugging Face the first time.

## What it makes

A plain text file beside the recording, with the same name (`First snow.m4a` → `First snow.txt`). That file is the
whole arrangement: words typed by hand, or written by any other program, count the same. Nothing depends on this
folder. If it stops working, filing by hand works exactly as before. Format and code: `audio/studio/listen.js`.

## To change the engine or the model

1. `npm pack @huggingface/transformers@<version>`; copy `dist/transformers.min.js` here.
2. Read the `onnxruntime-web` version it depends on; `npm pack` that and copy `dist/ort-wasm-simd-threaded.asyncify.mjs`
   and `.wasm` here.
3. To change the model, edit `MODELS` in `worker.js` (any Whisper in ONNX form on Hugging Face).
4. Update the table above, rebuild, and run `audio/studio/test/listen-chrome.test.js` (needs Chrome: `CHROME=<path>`).
