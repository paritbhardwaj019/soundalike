from dataclasses import dataclass
from io import BytesIO

import numpy as np
import soundfile
import soxr

from embedder.config import MAX_SECONDS, PEAK_COUNT, SAMPLE_RATE, WINDOW_SECONDS
from embedder.errors import unsupported_audio

FORMATS = {"WAV", "WAVEX", "FLAC", "OGG", "MP3"}
MAX_CHANNELS = 8
MAX_SOURCE_RATE = 384_000
BLOCK_FRAMES = 65_536
SILENCE_LEVEL = 1e-4
HEADER_SLACK_SECONDS = 1
TOO_LONG = f"Audio must be {MAX_SECONDS} seconds or shorter"


@dataclass(frozen=True)
class Audio:
    windows: list[np.ndarray]
    weights: list[float]
    peaks: list[float]
    duration_ms: int


def decode(data: bytes) -> tuple[np.ndarray, int]:
    if not data:
        raise unsupported_audio("Audio is empty")
    blocks = []
    try:
        with soundfile.SoundFile(BytesIO(data)) as file:
            rate = file.samplerate
            if file.format not in FORMATS:
                raise unsupported_audio("Only wav, mp3, flac and ogg audio is supported")
            if file.channels > MAX_CHANNELS or not 0 < rate <= MAX_SOURCE_RATE:
                raise unsupported_audio("Unsupported channel count or sample rate")
            if file.frames > (MAX_SECONDS + HEADER_SLACK_SECONDS) * rate:
                raise unsupported_audio(TOO_LONG)
            total = 0
            while len(block := file.read(BLOCK_FRAMES, dtype="float32", always_2d=True)):
                total += len(block)
                if total > MAX_SECONDS * rate:
                    raise unsupported_audio(TOO_LONG)
                if not np.isfinite(block).all():
                    raise unsupported_audio("Audio contains non-finite samples")
                blocks.append(block.mean(axis=1, dtype=np.float64).astype(np.float32))
    except soundfile.SoundFileError as error:
        raise unsupported_audio("Audio could not be decoded") from error
    if not blocks:
        raise unsupported_audio("Audio is empty")
    return np.concatenate(blocks), rate


def waveform_peaks(mono: np.ndarray) -> list[float]:
    starts = np.arange(PEAK_COUNT) * len(mono) // PEAK_COUNT
    peaks = np.maximum.reduceat(np.abs(mono), starts)
    return (peaks / peaks.max()).astype(np.float64).round(4).tolist()


def split_windows(mono: np.ndarray) -> tuple[list[np.ndarray], list[float]]:
    size = WINDOW_SECONDS * SAMPLE_RATE
    windows = [mono[start : start + size] for start in range(0, len(mono), size)]
    audible = [window for window in windows if np.sqrt(np.mean(window**2)) >= SILENCE_LEVEL]
    return audible, [len(window) / size for window in audible]


def prepare(data: bytes) -> Audio:
    mono, rate = decode(data)
    peak = float(np.abs(mono).max())
    if peak < SILENCE_LEVEL:
        raise unsupported_audio("Audio is silent")
    duration_ms = round(len(mono) * 1000 / rate)
    if peak > 1:
        mono = mono / peak
    resampled = mono if rate == SAMPLE_RATE else soxr.resample(mono, rate, SAMPLE_RATE)
    windows, weights = split_windows(resampled)
    if not windows:
        raise unsupported_audio("Audio is too short or silent")
    return Audio(windows, weights, waveform_peaks(mono), duration_ms)
