#!/usr/bin/env python3
"""
export_onnx.py — convert crnn_gru_door.pt -> door_model.onnx, with ALL audio
preprocessing baked in, using ONNX-safe ops only.

torch.stft can't export to ONNX, so we compute the mel-spectrogram as a Conv1d
(the standard "STFT-as-convolution" trick): the conv weights are the DFT basis
multiplied by the model's exact analysis window, and the mel step is a matmul
with the model's exact filterbank. Result: Conv/MatMul/Pad only -> exports
cleanly and runs in onnxruntime-web.

Verifies at every stage, then runs a PyTorch-vs-ONNX parity check.
"""
import math
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
import torchaudio
import onnxruntime as ort

from predict import load_model, features, SR

N_FFT, WIN, HOP, N_MELS, MAX_SEC = 512, 400, 160, 64, 10
OUT = 'door_model.onnx'

# the reference transform (same params as predict.py / the notebook)
mel_tf = torchaudio.transforms.MelSpectrogram(SR, n_fft=N_FFT, win_length=WIN, hop_length=HOP, n_mels=N_MELS)
model = load_model()

# --- pull the EXACT window + filterbank out of the reference transform ---
win = mel_tf.spectrogram.window.detach().clone().float()        # length WIN (400)
fb = mel_tf.mel_scale.fb.detach().clone().float()               # [n_freqs=257, n_mels=64]
if win.numel() < N_FFT:                                          # torch.stft pads win->n_fft, centered
    pad = N_FFT - win.numel(); left = pad // 2
    win = F.pad(win, (left, pad - left))
assert win.numel() == N_FFT, win.numel()

# DFT basis (one-sided), folded with the window -> Conv1d weights [257, 1, 512]
n = torch.arange(N_FFT).float()
k = torch.arange(N_FFT // 2 + 1).float().unsqueeze(1)           # [257,1]
ang = 2 * math.pi * k * n / N_FFT                               # [257,512]
W_real = (torch.cos(ang) * win).unsqueeze(1)
W_imag = (-torch.sin(ang) * win).unsqueeze(1)


class ManualMel(nn.Module):
    """raw waveform [B, N] -> mel-spectrogram [B, frames, 64] (matches torchaudio)."""
    def __init__(self):
        super().__init__()
        self.register_buffer('Wr', W_real)
        self.register_buffer('Wi', W_imag)
        self.register_buffer('fb', fb)

    def forward(self, wav):
        x = F.pad(wav.unsqueeze(1), (N_FFT // 2, N_FFT // 2), mode='reflect')  # center
        re = F.conv1d(x, self.Wr, stride=HOP)
        im = F.conv1d(x, self.Wi, stride=HOP)
        power = (re * re + im * im).transpose(1, 2)              # [B, frames, 257]
        return power @ self.fb                                  # [B, frames, 64]


manual_mel = ManualMel().eval()


class Pipeline(nn.Module):
    """raw waveform [1, N] -> class probabilities [1, 3]."""
    def __init__(self, m):
        super().__init__()
        self.mel = manual_mel
        self.cnn, self.gru, self.att, self.head = m.enc.cnn, m.enc.gru, m.att, m.head

    def forward(self, wav):
        m = torch.log(self.mel(wav) + 1e-6)                     # [1, frames, 64]
        m = (m - m.mean()) / (m.std() + 1e-5)
        h = self.cnn(m.unsqueeze(1)).permute(0, 2, 1, 3).flatten(2)
        o, _ = self.gru(h)                                      # no packing (single clip)
        w = self.att(o).squeeze(-1).softmax(1)
        feat = (o * w.unsqueeze(-1)).sum(1)
        return self.head(feat).softmax(1)


pipe = Pipeline(model).eval()


def tref(wav):                                                  # reference: predict.py path
    with torch.no_grad():
        x = features(wav).unsqueeze(0); lens = torch.tensor([x.shape[1]])
        return model(x, lens).softmax(1)[0].numpy()


def tpipe(wav):
    with torch.no_grad():
        return pipe(torch.from_numpy(wav[None, :])).numpy()[0]


rng = np.random.default_rng(0)

# 0) ManualMel must match torchaudio's MelSpectrogram
print('0) ManualMel vs torchaudio mel:')
for dur in (1.0, 2.5):
    w = (rng.standard_normal(int(SR * dur)) * 0.05).astype('float32')
    ref = mel_tf(torch.from_numpy(w)).T                         # [frames, 64]
    man = manual_mel(torch.from_numpy(w[None, :]))[0]
    print(f'   dur {dur}s  max diff {(ref - man).abs().max().item():.2e}')

# 1) full Pipeline must match the predict.py path
print('1) Pipeline vs predict.py path:')
for dur in (1.0, 2.5, 4.0):
    w = (rng.standard_normal(int(SR * dur)) * 0.05).astype('float32')
    a, b = tref(w), tpipe(w)
    print(f'   dur {dur}s  max diff {np.abs(a - b).max():.2e}   ref={a.round(3)}  pipe={b.round(3)}')

# 2) export
print(f'\n2) exporting -> {OUT}')
torch.onnx.export(
    pipe, torch.randn(1, SR * 2), OUT,
    input_names=['waveform'], output_names=['probs'],
    dynamic_axes={'waveform': {1: 'samples'}, 'probs': {0: 'batch'}},
    opset_version=17,
)
print('   exported.')

# 3) parity: PyTorch vs ONNX Runtime
print('\n3) PARITY (PyTorch vs ONNX):')
sess = ort.InferenceSession(OUT, providers=['CPUExecutionProvider'])
worst = 0.0
for dur in (0.8, 1.5, 2.5, 4.0, 6.0):
    w = (rng.standard_normal(int(SR * dur)) * 0.05).astype('float32')
    t = tpipe(w)
    o = sess.run(['probs'], {'waveform': w[None, :]})[0][0]
    d = float(np.abs(t - o).max()); worst = max(worst, d)
    print(f'   dur {dur}s  max diff {d:.2e}   torch={t.round(3)}  onnx={o.round(3)}')

print(f'\nworst diff: {worst:.2e}')
print('RESULT:', 'PASS ✅  identical within tolerance' if worst < 1e-3 else 'FAIL ❌  answers differ')
