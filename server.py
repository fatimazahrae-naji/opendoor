#!/usr/bin/env python3
"""
server.py — a tiny Flask API around the door model.

It exposes ONE endpoint that your web app already knows how to call:

    POST /decide
        body: multipart/form-data, field "audio" = a short clip (webm/opus/wav)
        returns JSON: {"action": "OPEN"}  or  {"action": "NO"}

Rule:  model says "open"  -> OPEN
       model says "close" or "other" -> NO

Run it locally:
    pip install flask flask-cors torch torchaudio librosa soundfile numpy
    python server.py
    # -> serving on http://localhost:8000/decide

In your web app's Settings, choose "Server" mode with:
    IP 127.0.0.1 , Port 8000 , Path /decide
(these are already the defaults in config.json).

Note: webm/mp3 clips need ffmpeg installed. Plain .wav needs nothing extra.
"""
import os, json, tempfile
import numpy as np
import torch
import librosa
from flask import Flask, request, jsonify
from flask_cors import CORS

# reuse the model + preprocessing from predict.py (single source of truth)
from predict import load_model, features, LABELS, SR, CONFIG_PATH

app = Flask(__name__)
CORS(app)                      # let the browser call us from GitHub Pages / localhost

# confidence threshold: from config.json if your friends sent it, else 0.5
THRESHOLD = 0.5
if os.path.exists(CONFIG_PATH):
    try:
        THRESHOLD = float(json.load(open(CONFIG_PATH)).get('threshold', 0.5))
    except Exception:
        pass

print('loading model...')
model = load_model()
print(f'ready. labels={LABELS}  threshold={THRESHOLD:.2f}')


def run_model(audio_bytes, filename):
    """Decode uploaded audio -> (probabilities, decided label id)."""
    suffix = os.path.splitext(filename)[1] or '.webm'
    tmp = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
    try:
        tmp.write(audio_bytes); tmp.close()
        y = librosa.load(tmp.name, sr=SR)[0]          # mono, 16 kHz (ffmpeg for webm/mp3)
    finally:
        os.unlink(tmp.name)
    x = features(y).unsqueeze(0)
    lens = torch.tensor([x.shape[1]])
    with torch.no_grad():
        prob = model(x, lens).softmax(1)[0].numpy()
    cmd = int(prob[1:].argmax()) + 1                  # best command (open/close)
    label_id = cmd if prob[cmd] >= THRESHOLD else 0   # ...only if confident enough
    return prob, label_id


@app.route('/decide', methods=['POST'])
def decide():
    if 'audio' not in request.files:
        return jsonify(error='missing "audio" file field'), 400
    f = request.files['audio']
    data = f.read()
    if not data:
        return jsonify(error='empty audio file'), 400
    # the app's "Test connection" sends a tiny dummy clip just to check we're
    # reachable — answer it cleanly (NO) instead of failing to decode it.
    if len(data) < 64:
        return jsonify(action='NO', label='other', ping=True)
    try:
        prob, label_id = run_model(data, f.filename or 'clip.webm')
    except Exception as e:
        msg = str(e) or e.__class__.__name__
        return jsonify(error=f'could not decode audio (is ffmpeg installed?): {msg}'), 500
    return jsonify(
        action='OPEN' if label_id == 1 else 'NO',
        label=LABELS[label_id],
        probabilities={n: round(float(p), 4) for n, p in zip(LABELS, prob)},
    )


@app.route('/health')
def health():
    return jsonify(status='ok', labels=LABELS, threshold=THRESHOLD)


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=8000)
