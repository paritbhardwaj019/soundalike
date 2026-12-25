# Embedder

FastAPI service that turns text or audio into 512-long L2-normalised CLAP embeddings and waveform peaks. The API contract is in `docs/ARCHITECTURE.md`.

> **Do not use `laion/larger_clap_music`.** Its published weights are untrained, so its embeddings carry almost no meaning (see "Quality").

## Run

Requires [uv](https://docs.astral.sh/uv/). Python 3.13 is pinned in `.python-version`. From this directory:

```sh
uv sync
uv run --env-file ../../.env python -m embedder
```

The second command serves `http://127.0.0.1:8100`. The model (about 780 MB) is downloaded to the Hugging Face cache on first start. `GET /health` returns 503 until it is ready.

```sh
curl -s localhost:8100/embed/text -H "authorization: Bearer $EMBEDDER_SECRET" -d '{"text":"kick drum"}'
curl -s localhost:8100/embed/audio -H "authorization: Bearer $EMBEDDER_SECRET" --data-binary @sound.wav
```

## Environment

| Variable          | Default     | Meaning                                             |
| ----------------- | ----------- | --------------------------------------------------- |
| `EMBEDDER_SECRET` | required    | Bearer secret. The service refuses to start without |
| `EMBEDDER_DEVICE` | auto        | `mps`, `cuda` or `cpu`. Auto prefers in that order  |
| `EMBEDDER_HOST`   | `127.0.0.1` | Set `0.0.0.0` in a container                        |
| `EMBEDDER_PORT`   | `8100`      | Listen port                                         |
| `HF_HOME`         | Hugging Face default | Model cache location                       |
| `HF_HUB_OFFLINE`  | unset       | `1` skips network checks once the model is cached   |

## Limits

10 MB and 60 seconds per file; wav, mp3, flac or ogg; up to 8 channels and 384 kHz. Text is 1 to 200 characters. One request is processed at a time and at most 16 are admitted; further ones get 503.

## Test

```sh
uv run pytest
uv run pytest -m model -s
uv run python -m tests.evaluate
uv run ruff check . && uv run ruff format --check .
```

`-m model` needs the model. `tests.evaluate` also needs `data/downloads/`.

## Quality

Text precision at 5 and nearest-neighbour agreement on 131 CC0 one-shots (24 each of kick, snare, hat, tom and cymbal, and 11 claps), using the prompt `the sound of {}`.

| Model | Revision | Text P@5 | 5 nearest, same category |
| --- | --- | --- | --- |
| `laion/larger_clap_music_and_speech` (used) | `195c3a3e` | 0.97 | 0.74 |
| `laion/larger_clap_general` | `ada0c23a` | 0.90 | 0.75 |
| `laion/larger_clap_music` (untrained) | `a0b4534a` | 0.13 | 0.56 |

The two trained models are close and the set is small, so treat the difference as slight. Hi-hats are the weakest text query in both. Compare another model with `uv run python -m tests.evaluate <model id> <full revision>`.

To change model, edit `MODEL_ID` and `MODEL_REVISION` in `embedder/config.py`, change `EMBEDDING_MODEL` in `packages/contracts`, and re-embed every stored sound.
