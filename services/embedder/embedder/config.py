import os
from collections.abc import Mapping
from dataclasses import dataclass

MODEL_ID = "laion/larger_clap_music_and_speech"
MODEL_REVISION = "195c3a3e68faebb3e2088b9a79e79b43ddbda76b"
PEAK_COUNT = 96
SAMPLE_RATE = 48_000
WINDOW_SECONDS = 10
MAX_SECONDS = 60
MAX_AUDIO_BYTES = 10 * 1024 * 1024
MAX_TEXT_BODY_BYTES = 8 * 1024
MAX_TEXT_CHARS = 200
MAX_PENDING_REQUESTS = 16


@dataclass(frozen=True)
class Settings:
    secret: str
    device: str | None
    host: str
    port: int


def load_settings(env: Mapping[str, str] = os.environ) -> Settings:
    secret = env.get("EMBEDDER_SECRET", "")
    if not secret:
        raise RuntimeError("EMBEDDER_SECRET must be set")
    return Settings(
        secret=secret,
        device=env.get("EMBEDDER_DEVICE") or None,
        host=env.get("EMBEDDER_HOST", "127.0.0.1"),
        port=int(env.get("EMBEDDER_PORT", "8100")),
    )
