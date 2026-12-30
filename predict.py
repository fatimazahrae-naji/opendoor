#!/usr/bin/env python3
"""
predict.py — test the door model on an audio file, with NO website.

Usage:
    python predict.py my_recording.wav
    python predict.py clip1.wav clip2.mp3 clip3.webm

It prints, for each file:
    - the 3 class probabilities (other / open / close)
    - the raw decision (other / open / close)
    - the door action your web app would use:  OPEN  or  NO

Rule:  "open" -> OPEN   ;   "close" or "other" -> NO
(so "don't open the door" and "close the door" both give NO).

Model + preprocessing are copied EXACTLY from the training notebook, so the
answers match what the model learned.
"""
import sys, os, json, argparse
import numpy as np
import torch
import torch.nn as nn
import torchaudio
import librosa

# ---- must match the notebook ----
SR, MAX_SEC = 16000, 10
LABELS = ['other', 'open', 'close']
HERE = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(HERE, 'crnn_gru_door.pt')
if not os.path.exists(MODEL_PATH):                      # fall back to the .zip name
    MODEL_PATH = os.path.join(HERE, 'crnn_gru_door.pt.zip')
CONFIG_PATH = os.path.join(HERE, 'config.json')         # optional (labels + threshold)

mel_tf = torchaudio.transforms.MelSpectrogram(SR, n_fft=512, win_length=400, hop_length=160, n_mels=64)


def features(y):
    """Audio samples -> normalized log-mel spectrogram (exactly as in training)."""
    y = y[:SR * MAX_SEC]
    if len(y) < SR // 2:
        y = np.pad(y, (0, SR // 2 - len(y)))
    m = torch.log(mel_tf(torch.from_numpy(np.ascontiguousarray(y, dtype='float32'))) + 1e-6).T
    return (m - m.mean()) / (m.std() + 1e-5)


# ---- model, copied verbatim from the notebook ----
class Encoder(nn.Module):
    def __init__(self, hidden=128):
        super().__init__()
        def block(i, o, pool):
            return nn.Sequential(nn.Conv2d(i, o, 3, padding=1), nn.GroupNorm(8, o), nn.GELU(), nn.MaxPool2d(pool))
        self.cnn = nn.Sequential(block(1, 32, (2, 2)), block(32, 64, (2, 2)), block(64, 128, (1, 2)))
        self.gru = nn.GRU(128 * 8, hidden, num_layers=2, batch_first=True, bidirectional=True, dropout=.3)

    def forward(self, x, lens):
        h = self.cnn(x.unsqueeze(1)).permute(0, 2, 1, 3).flatten(2)
        l = (lens // 4).clamp(min=1)
        packed = nn.utils.rnn.pack_padded_sequence(h, l.cpu(), batch_first=True, enforce_sorted=False)
        o, _ = nn.utils.rnn.pad_packed_sequence(self.gru(packed)[0], batch_first=True, total_length=h.size(1))
        return o, l


class Classifier(nn.Module):
    def __init__(self, enc):
        super().__init__()
        self.enc = enc
        self.att = nn.Linear(256, 1)
        self.head = nn.Sequential(nn.Dropout(.3), nn.Linear(256, len(LABELS)))

    def forward(self, x, lens):
        o, l = self.enc(x, lens)
        mask = torch.arange(o.size(1), device=o.device)[None] < l.to(o.device)[:, None]
        w = self.att(o).squeeze(-1).masked_fill(~mask, -1e9).softmax(1)
        return self.head((o * w[..., None]).sum(1))


def load_model():
    model = Classifier(Encoder())
    state = torch.load(MODEL_PATH, map_location='cpu', weights_only=True)
    model.load_state_dict(state)
    model.eval()
    return model


def predict_one(model, path, threshold):
    y = librosa.load(path, sr=SR)[0]          # mono, 16 kHz (needs ffmpeg for mp3/webm)
    x = features(y).unsqueeze(0)
    lens = torch.tensor([x.shape[1]])
    with torch.no_grad():
        prob = model(x, lens).softmax(1)[0].numpy()
    # decision = best command (open/close) only if confident enough, else "other"
    cmd = int(prob[1:].argmax()) + 1
    label_id = cmd if prob[cmd] >= threshold else 0
    action = 'OPEN' if label_id == 1 else 'NO'
    return prob, label_id, action


def main():
    ap = argparse.ArgumentParser(description='Test the door model on audio files.')
    ap.add_argument('files', nargs='+', help='audio files (wav/mp3/webm...)')
    ap.add_argument('--threshold', type=float, default=None, help='confidence threshold (default: from config.json or 0.5)')
    args = ap.parse_args()

    # threshold: CLI > config.json > 0.5
    threshold = args.threshold
    if threshold is None and os.path.exists(CONFIG_PATH):
        try:
            threshold = float(json.load(open(CONFIG_PATH)).get('threshold', 0.5))
        except Exception:
            threshold = None
    if threshold is None:
        threshold = 0.5
        print('(no config.json threshold found — using 0.5; ask your friends for their config.json)\n')

    if not os.path.exists(MODEL_PATH):
        sys.exit(f'Model not found at {MODEL_PATH}')
    print(f'model: {os.path.basename(MODEL_PATH)}   threshold: {threshold:.2f}\n')
    model = load_model()

    for path in args.files:
        if not os.path.exists(path):
            print(f'{path}: NOT FOUND'); continue
        prob, label_id, action = predict_one(model, path, threshold)
        probs = '  '.join(f'{name} {p:.2f}' for name, p in zip(LABELS, prob))
        print(f'{os.path.basename(path)}')
        print(f'   probabilities : {probs}')
        print(f'   decision      : {LABELS[label_id]}')
        print(f'   DOOR ACTION   : {action}\n')


if __name__ == '__main__':
    main()
