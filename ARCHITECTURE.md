# Architecture & technical notes

This document explains how OpenDoor fits together: the web app, the swappable AI
decision layer, the speech model, and the audio pipeline.

## 1. High-level

```
┌─────────────────────────── browser (static site) ───────────────────────────┐
│  3D scene (Three.js)      UI / Settings / Log                                 │
│        │                        │                                             │
│        │  press & hold mic      ▼                                             │
│        └──────────▶  recorder.js ──▶ audio Blob (webm/opus)                   │
│                                      │                                         │
│                                      ▼                                         │
│                         decider.decide(blob) ──▶ { action: 'OPEN' | 'NO' }    │
│                                      │                                         │
│                 ┌────────────────────┼─────────────────────┐                  │
│                 ▼                    ▼                      ▼                  │
│           Built-in (ONNX)        Server (HTTP)          Mock                   │
│        runs in the browser    POST /decide to API   random / fixed            │
└───────────────────────────────────────────────────────────────────────────────┘
```

The 3D world only ever calls `decider.decide(audioBlob)`. Everything about *how* the
decision is made is behind that one interface, so backends are fully swappable.

## 2. The decision layer

`src/decider/index.js` defines the interface and three backends:

```
interface DoorDecider { decide(audio: Blob | null): Promise<DoorDecision> }
type DoorDecision = { action: 'OPEN' | 'NO', confidence?, raw?, request?, response? }
```

| Backend | File | Notes |
|---|---|---|
| `BuiltinDoorDecider` | `decider/index.js` → `decider/onnx.js` | lazy-loads onnxruntime-web + the ONNX model on first use, so Mock/Server stay lightweight |
| `HttpDoorDecider` | `decider/index.js` | POSTs `multipart/form-data` (field `audio`); accepts many JSON shapes, all normalized to OPEN/NO |
| `MockDoorDecider` | `decider/index.js` | scripted/random; ignores audio |

Each backend also returns `request`/`response` metadata, which the **Log** panel shows
in an expandable "Details" view (where it ran, probabilities, threshold, timings).

## 3. The speech model

- **Type:** CRNN-GRU — a convolutional front-end, a 2-layer bidirectional GRU, attention
  pooling, and a linear classifier. ~1.27M parameters (~5 MB as `.pt`, ~6 MB as ONNX).
- **Output:** 3 classes — `other`, `open`, `close`.
- **Languages:** English, French, Modern Standard Arabic (+ some Moroccan Darija).
- **Decision rule:** take the stronger of `open`/`close`; accept it only if its
  probability clears the threshold (`0.46`), else `other`. Then `open → OPEN`, else `NO`.
  (So "close the door" and "don't open the door" both yield **NO**.)

Accuracy (notebook test set): ~97% overall, ~96.8% on real human voices. Trained on
public speech (pretraining), synthetic TTS commands, and real recordings — see
`ai/training_notebook.ipynb`.

## 4. Audio preprocessing (the important part)

The model does not take raw audio — it takes a **log-mel spectrogram**
(64 mels, FFT 512, window 400, hop 160, at 16 kHz mono). This preprocessing **must be
identical** at train time and run time, or predictions drift.

To guarantee that, the preprocessing is **baked into the ONNX graph**:

- `torch.stft` cannot be exported to ONNX, so the spectrogram is computed as a
  **Conv1d** — the "STFT-as-convolution" trick. The conv weights are the DFT basis
  multiplied by the model's exact analysis window; the mel step is a matmul with the
  model's exact mel filterbank. (See `ai/export_onnx.py`.)
- The result uses only ONNX-standard ops (Conv, MatMul, Pad, GRU, InstanceNormalization,
  Erf, Softmax, …), all supported by `onnxruntime-web`'s WebAssembly backend.

So in **Built-in** mode the browser only has to:

```
mic clip (webm/opus)
  → Web Audio decodeAudioData + OfflineAudioContext  → 16 kHz mono Float32 samples
  → onnxruntime-web runs door_model.onnx             → [other, open, close] probs
  → threshold + mapping                              → OPEN / NO
```

No `ffmpeg` and no JavaScript DSP are needed — the browser decodes the audio and the
model does the rest.

## 5. PyTorch → ONNX parity

`ai/export_onnx.py` verifies, on multiple clips, that:

1. the Conv1d spectrogram matches torchaudio's `MelSpectrogram`, and
2. the full ONNX pipeline matches the original PyTorch model.

Observed worst-case difference: ~`2.5e-08` (identical apart from float rounding).
**Converting to ONNX does not change accuracy.**

## 6. Hosting options

| Option | Free | Permanent | Notes |
|---|---|---|---|
| **GitHub Pages + Built-in model** | ✅ | ✅ | the whole app is static; the model runs client-side. No server. |
| **GitHub Pages + Server (local tunnel)** | ✅ | ❌ | run `ai/server.py`, expose it over HTTPS (e.g. a Cloudflare quick tunnel), point Settings → Server at that URL. Only up while the machine + tunnel run. |
| **Self-hosted server** | depends | depends | run `ai/server.py` behind any HTTPS host; enable CORS for the Pages origin. |

The Built-in path is the default because it needs no server, keeps audio on-device, and
works offline after the first load.

## 7. Regenerating the browser model

If the `.pt` changes, re-export the ONNX used by the site:

```bash
cd ai
pip install -r requirements.txt
python export_onnx.py          # writes door_model.onnx (copy it to ../assets/)
```
