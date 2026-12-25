from io import BytesIO

import numpy as np
import soundfile

RATE = 44_100


def tone(seconds: float = 1.0, rate: int = RATE, frequency: float = 220.0) -> np.ndarray:
    time = np.arange(int(seconds * rate)) / rate
    return (0.5 * np.sin(2 * np.pi * frequency * time)).astype(np.float32)


def kick(rate: int = RATE, start: float = 140.0, decay: float = 9.0) -> np.ndarray:
    time = np.arange(rate) / rate
    frequency = 45 + (start - 45) * np.exp(-time * 30)
    phase = 2 * np.pi * np.cumsum(frequency) / rate
    return (0.9 * np.sin(phase) * np.exp(-time * decay)).astype(np.float32)


def hat(rate: int = RATE, decay: float = 45.0, seed: int = 0) -> np.ndarray:
    time = np.arange(rate) / rate
    noise = np.random.default_rng(seed).standard_normal(rate + 2)
    bright = np.diff(noise, n=2)
    return (0.2 * bright * np.exp(-time * decay)).clip(-1, 1).astype(np.float32)


def encode(
    samples: np.ndarray, rate: int = RATE, container: str = "WAV", subtype: str | None = None
) -> bytes:
    buffer = BytesIO()
    soundfile.write(buffer, samples, rate, format=container, subtype=subtype)
    return buffer.getvalue()
