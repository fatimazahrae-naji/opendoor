# Test the door model locally (no website)

You have the trained model: **`crnn_gru_door.pt`**. Here's how to try it on your
own voice from the terminal.

## 1. Install the tools (one time)

You need Python 3.9+ and these packages:

```bash
pip install torch torchaudio librosa soundfile numpy
```

> `torch` is a big download (a few hundred MB). This is normal — it's the
> engine that runs the model. For mp3/webm files you also need **ffmpeg**
> (`brew install ffmpeg` on Mac, or download it on Windows). Plain `.wav`
> files work without ffmpeg.

## 2. Record a test clip

Say *"open the door"* (or in French / Arabic), and save it as `test.wav`
(any short clip, ~1–4 seconds). You can record with QuickTime, your phone,
or any voice recorder, then put the file next to `predict.py`.

## 3. Run it

```bash
python predict.py test.wav
```

You'll see something like:

```
test.wav
   probabilities : other 0.02  open 0.95  close 0.03
   decision      : open
   DOOR ACTION   : OPEN
```

Try several files at once:

```bash
python predict.py open_en.wav dont_open.wav close_fr.wav hello.wav
```

## What the answer means

- **`open`  → DOOR ACTION: OPEN**
- **`close` or `other` → DOOR ACTION: NO**

So "don't open the door" and "close the door" both give **NO** — exactly what
your web app wants.

## Note on the threshold

The model is confident only above a *threshold*. Your friends chose one during
testing and saved it in a `config.json`. That file wasn't included, so this
tester uses **0.5** by default. Ask them for their `config.json` (it has
`{"labels": [...], "threshold": 0.xx}`) and drop it next to `predict.py` — the
tester will pick it up automatically. Or override it: `--threshold 0.6`.
