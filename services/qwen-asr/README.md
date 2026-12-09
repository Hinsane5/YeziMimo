# Local Qwen ASR service

This service handles transcription-only requests for the B0.10 trial. It binds to `127.0.0.1:8765`, requires a service bearer token, and loads the existing Qwen3-ASR-0.6B files from `/Volumes/HowSSD/Model/qwen3`. Model loading runs in offline mode and never downloads weights. The service does not log audio or transcript contents.

## Setup

Use Python 3.11 or newer in an isolated environment. The Qwen package provides the model API and its audio/runtime dependencies.

```sh
cd services/qwen-asr
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
```

From the repository root, start the service with the **same** `QWEN_ASR_SERVICE_TOKEN` stored privately in `.env.local` for the worker. Do not generate a second token or print it:

```sh
node --env-file=.env.local -e 'const { spawn } = require("node:child_process"); const child = spawn("services/qwen-asr/.venv/bin/python", ["services/qwen-asr/service.py"], { env: process.env, stdio: "inherit" }); child.on("exit", code => process.exit(code ?? 1));'
```

The service exits safely if the token or local model files are unavailable. It has no host override: the listener is always bound to IPv4 loopback. Keep the token private.

## HTTP contract

`POST /transcribe` accepts the raw audio bytes. Set `Authorization: Bearer <token>` and preserve the file's original MIME type in `Content-Type`.

| Audio | Accepted MIME types | Temporary suffix |
| --- | --- | --- |
| MP3 | `audio/mpeg` | `.mp3` |
| M4A | `audio/mp4`, `audio/x-m4a` | `.m4a` |
| WAV | `audio/wav`, `audio/x-wav`, `audio/vnd.wave` | `.wav` |
| WebM | `audio/webm` | `.webm` |

The raw request is limited to 25 MiB. The service checks the container signature, streams the body into a private temporary file, and removes it after inference; after a timeout, cleanup waits for the in-flight inference to finish. Inference times out after five minutes. Success returns exactly:

```json
{"text":"<transcribed text>","model":"Qwen3-ASR-0.6B"}
```

Errors return a short JSON `error` message. Authentication, unsupported MIME/body, size, timeout, and model failures use HTTP status codes 401, 415, 413, 504, and 500 respectively. No error includes exception details, model paths, audio bytes, or transcript text.

For each inference attempt, the service writes one JSON log record with the fixed event name, outcome (`succeeded`, `failed`, or `timeout`), model ID, and elapsed milliseconds. It never logs the request, audio, transcript, token, or model exception.

## Tests

The tests use synthetic container headers and a fake model; they verify the HTTP contract and do not count as real inference evidence.

```sh
cd services/qwen-asr
python -m unittest discover -s tests -v
```

For a real inference check, send a synthetic audio file to the local service using the configured token. Do not use patient recordings or store audio/transcripts in the repository or logs.
