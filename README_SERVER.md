# Run the door model as a local server

This turns the trained model (`crnn_gru_door.pt`) into a small web API that your
OpenDoor site can talk to. Everything runs on **your own computer** for now
(Cloudflare comes later).

## 1. Install (one time)

```bash
cd ai
pip install -r requirements.txt
```

> `torch` is a few hundred MB — that's normal. For webm/mp3 clips you also need
> **ffmpeg** (`brew install ffmpeg` on Mac; on Windows download it and add to PATH).
> Plain `.wav` needs nothing extra.

## 2. Start the server

```bash
python server.py
```

You'll see:

```
loading model...
ready. labels=['other', 'open', 'close']  threshold=0.50
 * Running on http://127.0.0.1:8000
```

Leave this terminal open. The endpoint is **http://localhost:8000/decide**.

## 3. Test it without the website (optional)

In another terminal:

```bash
curl -X POST http://localhost:8000/decide -F "audio=@test.wav"
```

Response:

```json
{"action":"OPEN","label":"open","probabilities":{"other":0.02,"open":0.95,"close":0.03}}
```

Check it's alive any time: open **http://localhost:8000/health** in a browser.

## 4. Connect your OpenDoor site

1. Start your site locally (`python3 -m http.server 8080` in the project root folder).
2. Open it, go to **Settings → Server mode**:
   - IP: `127.0.0.1`
   - Port: `8000`
   - Path: `/decide`
3. Hold Space, say "open the door" — the site sends the clip to this server and
   uses the real model's answer. 🎉

## What it returns

| Model decision | API `action` | Door |
|---|---|---|
| open  | `OPEN` | opens |
| close | `NO` | stays closed |
| other | `NO` | stays closed |

So "don't open the door" and "close the door" both give **NO**.

## Note on the threshold
The model only says "open/close" when it's confident enough (above a *threshold*).
This server uses **0.5** unless you drop your friends' `config.json` (with
`{"labels":[...], "threshold":0.xx}`) next to `server.py` — then it's used
automatically.
